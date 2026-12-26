import path from 'path';
import { FileMap, readFolder } from '@internal/golden-path-engine';
import {
  Adoption,
  adoptProjectAction,
  AdoptProjectOptions,
  inspectExisting,
  prepareAdoption,
} from './adoptProject';
import { describe as describePullRequest, getProject } from './changeProject';
import { GithubRequest, ProjectRegistry } from './projectRegistry';

const platformFolder = path.resolve(__dirname, '../../../../platform');
const platformFiles = readFolder(platformFolder);
const oldShop = readFolder(
  path.join(platformFolder, 'examples/old-shop/input'),
);
const HEAD = 'b'.repeat(40);

const adoption: Adoption = {
  repository: 'old-shop',
  owner: 'group:default/team-orders',
  goldenPath: 'java-microservices-kubernetes@1.2.0',
  services: [{ path: '.', name: 'app' }],
};

function setup(
  options: {
    permission?: string;
    details?: object;
    files?: FileMap;
    registered?: string;
    open?: string[];
    groups?: string[];
  } = {},
) {
  const {
    permission = 'write',
    details = {},
    files = oldShop,
    registered,
    open = [],
    groups = ['group:default/team-orders', 'group:default/team-billing'],
  } = options;
  const sent: { path: string; body: any }[] = [];
  const request: GithubRequest = async (url, { body } = {}) => {
    const answer = (value: unknown, status = 200) => ({ status, body: value });
    if (body) sent.push({ path: url, body });
    if (url.endsWith('/collaborators/someone/permission')) {
      return permission ? answer({ permission }) : answer({}, 404);
    }
    if (url.endsWith('/repos/Adaptive-idp/old-shop')) {
      return answer({
        default_branch: 'main',
        archived: false,
        description: 'Sells books\nand lamps',
        ...details,
      });
    }
    if (url.includes('/pulls?')) {
      return answer(
        open.map(ref => ({ head: { ref }, html_url: `https://pr/${ref}` })),
      );
    }
    if (url.includes('/contents/projects/')) return answer({}, 201);
    if (url.includes('/git/commits/')) return answer({ tree: { sha: 'old' } });
    if (url.includes('/git/')) return answer({ sha: '1234567890abcdef' }, 201);
    if (url.endsWith('/pulls'))
      return answer({ html_url: 'https://pr/1' }, 201);
    return answer(undefined, 500);
  };
  const registry = new ProjectRegistry(
    'https://github.com/Adaptive-idp/idp-projects',
    request,
  );
  registry.list = async () =>
    registered
      ? [{ entry: { name: 'old-shop', team: registered } as any, sha: '1' }]
      : [];
  const readTree = jest.fn(async (url: string) => {
    const own = url === 'https://github.com/Adaptive-idp/old-shop/tree/main';
    return {
      etag: own ? HEAD : 'c'.repeat(40),
      files: async () =>
        [...(own ? files : platformFiles)].map(([name, text]) => ({
          path: name,
          content: async () => Buffer.from(text),
        })),
    } as any;
  });
  const deps: AdoptProjectOptions = {
    platformUrl: 'https://github.com/example/idp/tree/main/platform',
    registry,
    reader: { readTree },
    userInfo: {
      getUserInfo: async () => ({
        userEntityRef: 'user:default/someone',
        ownershipEntityRefs: groups,
      }),
    },
  };
  const run = async (preview: string, isDryRun = false) => {
    const output = jest.fn();
    await adoptProjectAction({ ...deps, registry: () => registry }).handler({
      input: { adoption, preview },
      output,
      isDryRun,
      logger: { info: jest.fn() },
      getInitiatorCredentials: async () => ({}),
    } as any);
    return Object.fromEntries(output.mock.calls);
  };
  const prepare = (change: Partial<Adoption> = {}) =>
    prepareAdoption({ ...adoption, ...change }, {} as any, deps);
  return { deps, prepare, readTree, run, sent };
}

it('registers the project, then opens a pull request that only adds files', async () => {
  const { prepare, run, sent } = setup();
  const preview = await prepare();
  const output = await run(preview.id);
  expect(output.url).toBe('https://pr/1');
  expect(output.todo).toContain(
    'until you add this to the pull request: app: add',
  );

  const [entry, tree, , , pull] = sent;
  expect(entry.path).toContain('idp-projects/contents/projects/old-shop.yaml');
  const text = Buffer.from(entry.body.content, 'base64').toString();
  expect(text).toContain('team: team-orders');
  expect(text).not.toContain('approvedCommit');

  const paths: string[] = tree.body.tree.map((f: any) => f.path);
  expect(paths).toContain('services/app/Dockerfile');
  expect(paths.filter(name => oldShop.has(name))).toEqual([]);
  expect(tree.body.tree.every((f: any) => f.content)).toBe(true);
  expect(
    tree.body.tree.find((f: any) => f.path === 'idp.yaml').content,
  ).toContain('description: Sells books and lamps');
  expect(pull.body.title).toBe('Join the platform');
  expect(pull.body.body).toContain('### Before you merge');
  expect(pull.body.body).toContain('spring-boot-starter-actuator');
});

it('can open it again after the first one was closed', async () => {
  const { prepare, run, sent } = setup({ registered: 'team-orders' });
  await run((await prepare()).id);
  expect(sent.some(s => s.path.includes('/contents/'))).toBe(false);
  expect(sent.some(s => s.path.endsWith('/pulls'))).toBe(true);
});

it.each([
  ['a reader of the repository', { permission: 'read' }],
  ['a person without access', { permission: '' }],
])('refuses %s before it reads any file', async (_, options) => {
  const { deps, prepare, readTree, run, sent } = setup(options);
  const input = { repository: 'old-shop', owner: adoption.owner };
  await expect(inspectExisting(input, {} as any, deps)).rejects.toThrow(
    'There is no repository Adaptive-idp/old-shop that someone may write to',
  );
  await expect(prepare()).rejects.toThrow('may write to');
  await expect(run('x')).rejects.toThrow('may write to');
  expect(readTree).not.toHaveBeenCalled();
  expect(sent).toEqual([]);
});

it('refuses another team, and a project of another team', async () => {
  const stranger = setup({ groups: ['group:default/team-payments'] });
  await expect(stranger.prepare()).rejects.toThrow('not a member');
  const taken = setup({ registered: 'team-billing' });
  await expect(taken.prepare()).rejects.toThrow('belongs to team-billing');
});

it.each([
  'https://github.com/Adaptive-idp/old-shop.git',
  'https://github.com/adaptive-idp/old-shop/',
  'Adaptive-idp/old-shop',
])('understands the address %s', async repository => {
  const { name } = await setup().prepare({ repository });
  expect(name).toBe('old-shop');
});

it.each([
  ['somebody/old-shop', 'not in the organization Adaptive-idp'],
  ['https://example.com/Adaptive-idp/old-shop', 'not a repository on GitHub'],
  ['..', 'not a repository on GitHub'],
  ['github.com', 'cannot be used for images'],
  ['Old_Shop', 'Rename the repository'],
])('refuses the address %s', async (repository, problem) => {
  await expect(setup().prepare({ repository })).rejects.toThrow(problem);
});

it.each([
  [
    { details: { default_branch: 'master' } },
    'uses "master". Rename the branch',
  ],
  [{ details: { archived: true } }, 'is archived'],
  [{ open: ['idp-change-1'] }, 'already has an open change'],
])('explains what is in the way: %j', async (options, problem) => {
  await expect(setup(options).prepare()).rejects.toThrow(problem);
});

it('sends nothing after a change of the code, or in a dry run', async () => {
  const { id } = await setup().prepare();
  const changed = setup({
    files: new Map(oldShop).set('catalog-info.yaml', 'kind: Component\n'),
  });
  await expect(changed.run(id)).rejects.toThrow('look at the preview again');
  expect(changed.sent).toEqual([]);
  const dry = setup();
  await dry.run(id, true);
  expect(dry.sent).toEqual([]);
});

it('shows existing files in the pull request', async () => {
  const files = new Map(oldShop).set('catalog-info.yaml', 'kind: Component\n');
  const text = describePullRequest(await setup({ files }).prepare(), 'user');
  expect(text).toContain(
    '`catalog-info.yaml`: it was here before, so it stays',
  );
});

it('explains when a project has not joined yet', async () => {
  const { deps } = setup({ registered: 'team-orders' });
  await expect(getProject('old-shop', {} as any, deps)).rejects.toThrow(
    'has not joined the platform yet',
  );
});
