import path from 'path';
import {
  createProject,
  FileMap,
  loadPlatform,
  readFolder,
} from '@internal/golden-path-engine';
import { GithubRequest, ProjectRegistry } from './projectRegistry';
import { listUpdates, updateProjectsAction } from './updateProjects';

const oldFiles = readFolder(path.resolve(__dirname, '../../../../platform'));
const COMPANY = 'standards/company.yaml';
const newFiles = new Map(oldFiles).set(
  COMPANY,
  oldFiles
    .get(COMPANY)!
    .replace(/javaVersion: .*/, 'javaVersion: { default: 99 }'),
);
const OLD = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);
const DOCKERFILE = 'services/cart/Dockerfile';
const create = (name: string, language = 'java') =>
  createProject(
    {
      name,
      owner: 'team-orders',
      requirements: { language, architecture: 'microservices' },
      options: {},
      services: [{ name: 'cart' }],
    },
    loadPlatform(oldFiles, OLD),
  );
const edited = create('edited');
edited.set(DOCKERFILE, `${edited.get(DOCKERFILE)}# ours\n`);

function setup({
  groups = ['group:default/platform-team'],
  history = 'ahead',
} = {}) {
  const projects: Record<string, FileMap> = {
    'web-shop': create('web-shop'),
    edited,
    'help-desk': create('help-desk', 'nodejs'),
    waiting: create('waiting'),
    joining: new Map([['pom.xml', '<project/>']]),
  };
  const sent: { path: string; body: any }[] = [];
  const request: GithubRequest = async (url, { body } = {}) => {
    const answer = (value: unknown, status = 200) => ({ status, body: value });
    if (body) sent.push({ path: url, body });
    if (url.includes('/compare/')) return answer({ status: history });
    if (url.includes('/waiting/pulls?')) {
      const ref = 'idp-change-1';
      return answer([{ head: { ref }, html_url: 'https://pr/open' }]);
    }
    if (url.includes('/pulls?')) return answer([]);
    if (url.endsWith(`/git/commits/${HEAD}`)) {
      return answer({ tree: { sha: 'tree' } });
    }
    if (url.endsWith('/pulls')) {
      return answer({ html_url: `https://pr/${url.split('/')[3]}` }, 201);
    }
    return answer({ sha: '1234567890abcdef' }, 201);
  };
  const registry = new ProjectRegistry(
    'https://github.com/Adaptive-idp/idp-projects',
    request,
  );
  registry.list = async () =>
    Object.keys(projects).map(name => ({
      entry: { name, team: 'team-orders' } as any,
      sha: '1',
    }));
  const readTree = jest.fn(async (url: string) => {
    const [, owner, name, , ref] = new URL(url).pathname.split('/');
    let files = projects[name];
    if (owner === 'example') files = ref === OLD ? oldFiles : newFiles;
    return {
      etag: owner === 'example' ? 'c'.repeat(40) : HEAD,
      files: async () =>
        [...files].map(([file, text]) => ({
          path: file,
          content: async () => Buffer.from(text),
        })),
    } as any;
  });
  const deps = {
    platformUrl: 'https://github.com/example/idp/tree/main/platform',
    reader: { readTree },
    userInfo: {
      getUserInfo: async () => ({
        userEntityRef: 'user:default/engineer',
        ownershipEntityRefs: groups,
      }),
    },
  };
  const list = () => listUpdates({} as any, { ...deps, registry });
  const run = async (chosen: Record<string, string>, isDryRun = false) => {
    const output = jest.fn();
    await updateProjectsAction({ ...deps, registry: () => registry }).handler({
      input: { title: 'Java 99', reason: 'It is faster.', projects: chosen },
      output,
      isDryRun,
      logger: { info: jest.fn(), error: jest.fn() },
      getInitiatorCredentials: async () => ({}),
    } as any);
    return output.mock.calls[0][1] as string;
  };
  const ids = async () =>
    Object.fromEntries(
      (await list()).flatMap(p => (p.change ? [[p.name, p.change.id]] : [])),
    );
  return { ids, list, projects, readTree, run, sent };
}

it('shows which projects need the update', async () => {
  const { list, readTree } = setup();
  const updates = await list();
  expect(updates).toMatchObject([
    {
      name: 'web-shop',
      team: 'team-orders',
      state: 'needed',
      change: { summary: ['javaVersion: 21 -> 99'], byHand: [] },
    },
    {
      name: 'edited',
      state: 'needed',
      change: { byHand: [{ path: DOCKERFILE, reason: 'edited' }] },
    },
    { name: 'help-desk', state: 'current' },
    { name: 'waiting', state: 'open', url: 'https://pr/open' },
    {
      name: 'joining',
      state: 'problem',
      message: expect.stringContaining('has not joined the platform yet'),
    },
  ]);
  // The older platform is the same for all of them, so it is read once.
  const platforms = readTree.mock.calls.filter(([u]) => u.includes('example'));
  expect(platforms).toHaveLength(2);
});

it('never reads a platform that is not in our own history', async () => {
  const { list, readTree } = setup({ history: 'diverged' });
  const [first] = await list();
  expect(first).toMatchObject({
    state: 'needed',
    change: { summary: ['newer files of the platform'] },
  });
  expect(readTree.mock.calls.join()).not.toContain(OLD);
});

it('opens a pull request in each chosen project, with the reason', async () => {
  const { ids, run, sent } = setup();
  expect(await run(await ids())).toBe(
    '- **web-shop:** https://pr/web-shop\n- **edited:** https://pr/edited',
  );
  const pulls = sent.filter(s => s.path.endsWith('/pulls')).map(s => s.body);
  expect(pulls[0]).toMatchObject({
    title: 'Platform update: Java 99',
    base: 'main',
  });
  expect(pulls[0].body).toMatch(/^It is faster\.\n\n- javaVersion: 21 -> 99/);
  expect(pulls[1].body).toContain(`\`${DOCKERFILE}\`: your team edited it`);
  const [, tree] = sent.filter(s => s.path.endsWith('/git/trees'));
  const files = tree.body.tree.map((f: any) => f.path);
  expect(files).toEqual(['idp.lock', 'pom.xml']);
});

it('goes on when one project cannot be updated', async () => {
  const { ids, projects, run } = setup();
  const chosen = await ids();
  projects['web-shop'].set('services/cart/Dockerfile', 'FROM ours');
  const result = await run({ ...chosen, waiting: 'x', '../IDP': 'x' });
  expect(result.split('\n')).toEqual([
    expect.stringContaining('web-shop:** no pull request. was changed after'),
    '- **edited:** https://pr/edited',
    expect.stringContaining('already has an open change: https://pr/open'),
    expect.stringContaining('is not a registered project'),
  ]);
  await expect(run({ waiting: 'x' })).rejects.toThrow('No pull request');
});

it('sends nothing in a dry run', async () => {
  const { ids, run, sent } = setup();
  expect(await run(await ids(), true)).toContain('would get a pull request');
  expect(sent).toEqual([]);
});

it('allows only the platform team', async () => {
  const { list, run } = setup({ groups: ['group:default/team-orders'] });
  await expect(list()).rejects.toThrow('Only the platform team');
  await expect(run({ 'web-shop': 'x' })).rejects.toThrow(
    'Only the platform team',
  );
});
