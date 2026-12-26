import path from 'path';
import {
  createProject,
  FileMap,
  loadPlatform,
  readFolder,
} from '@internal/golden-path-engine';
import {
  Change,
  changeProjectAction,
  ChangeProjectOptions,
  describe as describeChange,
  getProject,
  prepareChange,
} from './changeProject';
import { GithubRequest, ProjectRegistry } from './projectRegistry';

const platformFiles = readFolder(
  path.resolve(__dirname, '../../../../platform'),
);
const HEAD = 'b'.repeat(40);
const project = createProject(
  {
    name: 'web-shop',
    owner: 'team-orders',
    requirements: { language: 'java', architecture: 'microservices' },
    options: {},
    services: [{ name: 'cart' }],
  },
  loadPlatform(platformFiles, 'c'.repeat(40)),
);
const consul: Change = {
  project: 'web-shop',
  options: { discovery: 'consul' },
};

function setup(
  options: { groups?: string[]; files?: FileMap; open?: string[] } = {},
) {
  const {
    groups = ['group:default/team-orders'],
    files = project,
    open = ['feature'],
  } = options;
  const sent: { path: string; body: any }[] = [];
  const request: GithubRequest = async (url, { body } = {}) => {
    const answer = (value: unknown, status = 200) => ({ status, body: value });
    if (body) sent.push({ path: url, body });
    if (url.includes('/pulls?')) {
      return answer(
        open.map(ref => ({ head: { ref }, html_url: `https://pr/${ref}` })),
      );
    }
    if (url.endsWith(`/git/commits/${HEAD}`)) {
      return answer({ tree: { sha: 'old-tree' } });
    }
    if (url.endsWith('/git/trees')) return answer({ sha: 'new-tree' }, 201);
    if (url.endsWith('/git/commits')) {
      return answer({ sha: '1234567890abcdef' }, 201);
    }
    if (url.endsWith('/git/refs')) return answer({}, 201);
    if (url.endsWith('/pulls'))
      return answer({ html_url: 'https://pr/1' }, 201);
    return answer(undefined, 500);
  };
  const registry = new ProjectRegistry(
    'https://github.com/Adaptive-idp/idp-projects',
    request,
  );
  registry.list = async () => [
    { entry: { name: 'web-shop', team: 'team-orders' } as any, sha: '1' },
  ];
  const deps: ChangeProjectOptions = {
    platformUrl: 'https://github.com/example/idp/tree/main/platform',
    registry,
    reader: {
      readTree: async (url: string) => {
        const own =
          url === 'https://github.com/Adaptive-idp/web-shop/tree/main';
        return {
          etag: own ? HEAD : 'c'.repeat(40),
          files: async () =>
            [...(own ? files : platformFiles)].map(([name, text]) => ({
              path: name,
              content: async () => Buffer.from(text),
            })),
        } as any;
      },
    },
    userInfo: {
      getUserInfo: async () => ({
        userEntityRef: 'user:default/someone',
        ownershipEntityRefs: groups,
      }),
    },
  };
  const run = async (change: Change, preview: string, isDryRun = false) => {
    const output = jest.fn();
    await changeProjectAction({ ...deps, registry: () => registry }).handler({
      input: { change, preview },
      output,
      isDryRun,
      logger: { info: jest.fn() },
      getInitiatorCredentials: async () => ({}),
    } as any);
    return Object.fromEntries(output.mock.calls);
  };
  const prepare = (change: Change) => prepareChange(change, {} as any, deps);
  return { deps, prepare, run, sent };
}

it('opens a pull request with exactly the files of the preview', async () => {
  const { prepare, run, sent } = setup();
  const preview = await prepare(consul);
  expect(await run(consul, preview.id)).toEqual({
    summary: 'discovery: none -> consul',
    url: 'https://pr/1',
  });

  const [tree, commit, ref, pull] = sent.map(s => s.body);
  expect(tree.base_tree).toBe('old-tree');
  expect(tree.tree.map((f: any) => [f.path, f.content])).toEqual(
    preview.files.map(f => [f.path, f.content]),
  );
  expect(commit).toMatchObject({ tree: 'new-tree', parents: [HEAD] });
  expect(ref).toEqual({
    ref: 'refs/heads/idp-change-1234567890',
    sha: '1234567890abcdef',
  });
  expect(pull).toMatchObject({
    title: 'Change project: discovery: none -> consul',
    head: 'idp-change-1234567890',
    base: 'main',
  });
  expect(pull.body).toContain('`user:default/someone`');
});

it('removes files, and sends new passwords', async () => {
  const files = (await setup().prepare(consul)).result;
  const { prepare, run, sent } = setup({ files });
  const change: Change = {
    project: 'web-shop',
    options: { discovery: 'none' },
    newServices: [{ name: 'stock', database: true }],
  };
  // Passwords are new each time, but the change is still the same one.
  await run(change, (await prepare(change)).id);
  const tree: any[] = sent[0].body.tree;
  const removed = tree.filter(f => f.sha === null).map(f => f.path);
  expect(removed).toEqual([expect.stringContaining('ServiceClient.java')]);
  expect(
    tree.find(f => f.path.endsWith('stock-password.yaml')).content,
  ).toContain('kind: SealedSecret');
});

it('sends nothing when the project changed after the preview', async () => {
  const { prepare } = setup();
  const { id } = await prepare(consul);
  const files = new Map(project).set(
    'pom.xml',
    `${project.get('pom.xml')}<!-- ours -->`,
  );
  const { run, sent } = setup({ files });
  await expect(run(consul, id)).rejects.toThrow('look at the preview again');
  expect(sent).toEqual([]);
});

it('sends nothing in a dry run', async () => {
  const { prepare, run, sent } = setup();
  await run(consul, (await prepare(consul)).id, true);
  expect(sent).toEqual([]);
});

it('allows only the team and the platform team', async () => {
  const other = setup({ groups: ['group:default/team-billing'] });
  await expect(other.prepare(consul)).rejects.toThrow('not a member');
  await expect(other.run(consul, 'x')).rejects.toThrow('not a member');
  const admin = setup({ groups: ['group:default/platform-team'] });
  await expect(admin.prepare(consul)).resolves.toBeDefined();
});

it('allows one open change at a time', async () => {
  const { deps } = setup({ open: ['idp-change-123'] });
  await expect(getProject('web-shop', {} as any, deps)).rejects.toThrow(
    'already has an open change. Merge or close it first: https://pr/idp-change-123',
  );
});

it('explains in the pull request what the team must do by hand', async () => {
  const name = 'deploy/k8s/base/cart.yaml';
  const files = new Map(project).set(
    name,
    project.get(name)!.replace('cpu: 500m', 'cpu: 600m'),
  );
  const prepared = await setup({ files }).prepare(consul);
  const text = describeChange(prepared, prepared.user);
  expect(text).toContain(`\`${name}\`: your team edited it`);
  expect(text).toContain('+            - name: SPRING_CLOUD_CONSUL_ENABLED');
  expect(text).not.toContain('will not be deployed');

  const [file] = prepared.byHand;
  const long = { ...file, diff: '+ line\n'.repeat(20_000) };
  const short = describeChange({ ...prepared, byHand: [long] }, prepared.user);
  expect(short.length).toBeLessThan(60_000);
  expect(short).toContain(name);
});
