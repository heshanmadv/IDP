import path from 'path';
import {
  createProject,
  FileMap,
  loadPlatform,
  newEntry,
  readEntry,
  readFolder,
  writeEntry,
} from '@internal/golden-path-engine';
import { Approval, approvalKey, runApprovalGate } from './approvalGate';
import { GithubRequest, ProjectRegistry } from './projectRegistry';

const platform = loadPlatform(
  readFolder(path.resolve(__dirname, '../../../../platform')),
  'c'.repeat(40),
);
const VERSIONS = 'deploy/k8s/images/kustomization.yaml';
const WORKFLOW = '.github/workflows/idp-build.yaml';
const BUILT = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);

const projectOf = (owner: string) =>
  createProject(
    {
      name: 'web-shop',
      owner,
      requirements: { language: 'java', architecture: 'microservices' },
      options: {},
      services: [{ name: 'cart' }],
    },
    platform,
  );
const created = projectOf('team-orders');
const change = (files: FileMap, name: string, from: string, to: string) =>
  new Map(files).set(name, files.get(name)!.split(from).join(to));
const record = (files: FileMap) =>
  change(files, VERSIONS, 'not-built-yet', BUILT);
const recorded = record(created);

/** Answers like GitHub, for one project with two commits. */
function fakeGithub(options: {
  head?: FileMap;
  mode?: (file: string) => string;
  conclusion?: string;
  approvedCommit?: string;
  changed?: object[];
}) {
  const { head = recorded, conclusion = 'success', approvedCommit } = options;
  const commits: Record<string, FileMap> = { [BUILT]: created, [HEAD]: head };
  const blobs: string[] = [];
  const written: { message: string; content: string; sha?: string }[] = [];
  const entry = { ...newEntry(created, platform), approvedCommit };
  if (!approvedCommit) delete entry.approvedCommit;

  const request: GithubRequest = async (url, { body: input } = {}) => {
    const answer = (body: unknown, status = 200) => ({ status, body });
    if (url === '/graphql') {
      const { query } = input as { query: string };
      if (query.includes('main:projects')) {
        const text = writeEntry(entry);
        return answer({
          data: {
            repository: {
              object: {
                entries: [
                  { name: 'web-shop.yaml', oid: 'file-1', object: { text } },
                  { name: 'other.yaml', oid: 'file-2', object: { text } },
                ],
              },
            },
          },
        });
      }
      if (query.includes('refs/heads/main')) {
        return answer({ data: { p0: { ref: { target: { oid: HEAD } } } } });
      }
      const repository = Object.fromEntries(
        [...query.matchAll(/(f\d+): object\(oid: "(\d+)"\)/g)].map(
          ([, field, id]) => [
            field,
            { text: blobs[Number(id)], isTruncated: false },
          ],
        ),
      );
      return answer({ data: { repository } });
    }
    const commit = /\/git\/trees\/(\w+)\?/.exec(url)?.[1];
    if (commit) {
      const tree = [...commits[commit]].map(([file, text]) => ({
        path: file,
        mode: options.mode?.(file) ?? '100644',
        sha: `${blobs.push(text) - 1}`,
      }));
      return answer({ tree: [{ path: 'deploy', mode: '040000' }, ...tree] });
    }
    if (url.includes('/compare/')) {
      const files = options.changed ?? [{ filename: VERSIONS }];
      return answer({ status: 'ahead', files });
    }
    if (url.includes('/runs?')) {
      expect(url).toContain(`event=push&head_sha=${BUILT}`);
      return answer({ workflow_runs: [{ conclusion }] });
    }
    if (url.includes('/contents/projects/web-shop.yaml')) {
      written.push(input as any);
      return answer({});
    }
    return answer(undefined, 500);
  };
  return { request, written };
}

async function run(options: Parameters<typeof fakeGithub>[0]) {
  const { request, written } = fakeGithub(options);
  const cache = new Map<string, any>();
  const logger: any = { info: jest.fn(), warn: jest.fn() };
  await runApprovalGate({
    registry: new ProjectRegistry(
      'https://github.com/Adaptive-idp/idp-projects',
      request,
    ),
    cache: { set: async (k: string, v: any) => cache.set(k, v) } as any,
    logger,
    platform: async () => platform,
  });
  const approval: Approval = cache.get(approvalKey('web-shop'));
  expect(cache.size).toBe(1); // a file with the wrong name does not count
  return { approval, written, logger };
}

describe('approval gate', () => {
  it('approves a commit that follows the rules', async () => {
    const { approval, written } = await run({});
    expect(approval).toMatchObject({
      commit: HEAD,
      approvedCommit: HEAD,
      problems: [],
    });
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      message: `Approve web-shop ${HEAD.slice(0, 7)}`,
      sha: 'file-1',
    });
    const text = Buffer.from(written[0].content, 'base64').toString();
    expect(readEntry(text)).toMatchObject({
      team: 'team-orders',
      approvedCommit: HEAD,
    });
  });

  it('writes nothing when the newest commit is already approved', async () => {
    const { approval, written } = await run({ approvedCommit: HEAD });
    expect(written).toEqual([]);
    expect(approval.problems).toEqual([]);
  });

  it.each<[string, Parameters<typeof fakeGithub>[0], string]>([
    ['the image was not built', { head: created }, 'not every image was built'],
    ['the build failed', { conclusion: 'failure' }, 'has not passed'],
    [
      'the scan was removed',
      { head: change(recorded, WORKFLOW, 'Scan the image', 'Nothing') },
      'protected file was changed',
    ],
    [
      'it was moved to another team',
      { head: record(projectOf('team-payments')) },
      'registered for team-orders, but idp.yaml says team-payments',
    ],
    [
      'code was moved to a folder without a build',
      {
        changed: [{ filename: 'docs/A.java', previous_filename: 'src/A.java' }],
      },
      'src/A.java changed after',
    ],
    [
      'a file is a link',
      { mode: file => (file.includes('/extra/') ? '120000' : '100644') },
      'not a link',
    ],
  ])('keeps the old version when %s', async (_, options, reason) => {
    const { approval, written } = await run({
      approvedCommit: BUILT,
      ...options,
    });
    expect(approval.problems.join('\n')).toContain(reason);
    expect(approval).toMatchObject({ commit: HEAD, approvedCommit: BUILT });
    expect(written).toEqual([]);
  });
});

describe('project registry', () => {
  const registry = (status: number) =>
    new ProjectRegistry('https://github.com/Adaptive-idp/idp-projects', (async (
      url: string,
    ) => {
      expect(url).toBe(
        '/repos/Adaptive-idp/idp-projects/contents/projects/web-shop.yaml',
      );
      return { status, body: undefined };
    }) as GithubRequest);
  const entry = newEntry(created, platform);

  it('never replaces a project when registering', async () => {
    await expect(registry(201).write(entry)).resolves.toBeUndefined();
    await expect(registry(422).write(entry)).rejects.toThrow(
      'already registered',
    );
    await expect(registry(409).write(entry, 'old')).rejects.toThrow('409');
  });
});
