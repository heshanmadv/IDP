import path from 'path';
import { parse, stringify } from 'yaml';
import {
  changeProject,
  checkProject,
  createProject,
  FileMap,
  loadPlatform,
  LOCK_FILE,
  readFolder,
  updateProject,
} from '.';

const platformFiles = readFolder(
  path.resolve(__dirname, '../../../../platform'),
);
const COMPANY = 'standards/company.yaml';
const JAVA_PATH = 'golden-paths/java-microservices-kubernetes.yaml';
const DOCKERFILE = 'services/orders/Dockerfile';
const WORKFLOW = '.github/workflows/idp-build.yaml';
const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);

/** The platform with other content in one YAML file. */
function platformWith(
  change: (data: any) => void,
  file = COMPANY,
  files = platformFiles,
) {
  const data = parse(files.get(file)!);
  change(data);
  return new Map(files).set(file, stringify(data));
}
const java = (version: number, allowed = [11, 12]) =>
  platformWith(data => {
    data.settings.javaVersion = { default: version, allowed };
  });
const previous = loadPlatform(java(11), OLD);
const current = loadPlatform(java(12), NEW);

const create = (language = 'java', using = previous) =>
  createProject(
    {
      name: 'shop',
      owner: 'team-orders',
      requirements: { language, architecture: 'microservices' },
      options: {},
      services: [{ name: 'orders' }, { name: 'stock' }],
    },
    using,
  );
const shop = create();
const edit = (files: FileMap, name: string, from: string, to: string) => {
  expect(files.get(name)).toContain(from);
  return new Map(files).set(name, files.get(name)!.split(from).join(to));
};
const update = (files: FileMap, to = current, from = previous) => {
  const answer = updateProject(files, to, from);
  const actions = Object.fromEntries(
    answer.files.map(f => [f.path, f.action] as const),
  );
  return { ...answer, actions };
};

it('brings a new company version to the project, and then stops', () => {
  const updated = update(shop);
  expect(updated.needed).toBe(true);
  expect(updated.summary).toEqual(['javaVersion: 11 -> 12']);
  expect(updated.actions).toEqual({
    [LOCK_FILE]: 'update',
    'pom.xml': 'update',
    'services/orders/Dockerfile': 'update',
    'services/stock/Dockerfile': 'update',
  });
  expect(updated.byHand).toEqual([]);
  expect(updated.problems).toEqual([]);
  // The same files as in a project that is created today.
  const today = create('java', current);
  expect(updated.result).toEqual(today);
  expect(update(updated.result).needed).toBe(false);
});

it('does not concern a project without Java', () => {
  expect(update(create('nodejs')).needed).toBe(false);
});

it('keeps an edited Dockerfile, and tells it only once', () => {
  const edited = edit(shop, DOCKERFILE, 'EXPOSE', '# ours\nEXPOSE');
  const { result, byHand, actions } = update(edited);
  expect(result.get(DOCKERFILE)).toBe(edited.get(DOCKERFILE));
  expect(actions).not.toHaveProperty([DOCKERFILE]);
  expect(byHand).toEqual([
    { path: DOCKERFILE, reason: 'edited', diff: expect.any(String) },
  ]);
  // Only the change of the platform, not the one of the team.
  expect(byHand[0].diff).toContain('+FROM maven:3.9-eclipse-temurin-12');
  expect(byHand[0].diff).not.toMatch(/^[+-]# ours/m);
  expect(update(result).needed).toBe(false);

  // Without the previous platform, the difference includes the team's part.
  const [unknown] = updateProject(edited, current).byHand;
  expect(unknown.diff).toMatch(/^-# ours/m);
});

it('does not create a deleted file again', () => {
  const files = new Map(shop);
  files.delete(DOCKERFILE);
  files.delete('README.md'); // belongs to the team, so nothing to say
  const { result, byHand } = update(files);
  expect(result.has(DOCKERFILE)).toBe(false);
  expect(result.has('README.md')).toBe(false);
  expect(byHand.map(b => [b.path, b.reason])).toEqual([
    [DOCKERFILE, 'deleted'],
  ]);
});

it('also works when only an edited file is concerned', () => {
  const one = edit(shop, 'pom.xml', '</project>', '<!-- ours --></project>');
  const two = edit(one, DOCKERFILE, 'EXPOSE', '# ours\nEXPOSE');
  const all = edit(two, DOCKERFILE.replace('orders', 'stock'), 'EXPOSE', '#\n');
  const { needed, actions, byHand } = update(all);
  expect(needed).toBe(true);
  expect(actions).toEqual({ [LOCK_FILE]: 'update' });
  expect(byHand).toHaveLength(3);
});

it('restores a protected file', () => {
  const edited = edit(shop, WORKFLOW, 'Scan the image', 'Nothing');
  const { needed, actions, result } = update(edited, previous);
  expect(needed).toBe(true);
  expect(actions[WORKFLOW]).toBe('restore');
  expect(result.get(WORKFLOW)).toBe(shop.get(WORKFLOW));
});

describe('choices of the team', () => {
  const pinned = new Map(shop).set(
    'idp.yaml',
    `${shop.get('idp.yaml')}# our reason\nsettings: { javaVersion: 11 }\n`,
  );

  it('stay when they are allowed', () => {
    expect(update(pinned).needed).toBe(false);
  });

  it('change when they are not allowed any more', () => {
    const only12 = loadPlatform(java(12, [12]), NEW);
    expect(checkProject(pinned, only12).join()).toContain('not allowed');
    const { result, summary, problems } = update(pinned, only12);
    expect(summary).toContain(
      'javaVersion: 11 -> 12, because 11 is not allowed any more',
    );
    expect(result.get('idp.yaml')).toContain(
      '# our reason\nsettings: { javaVersion: 12 }',
    );
    expect(problems).toEqual([]);
  });
});

describe('a new version of the golden path', () => {
  const newVersion = (change: (files: FileMap) => void) => {
    const files = platformWith(
      data => {
        data.metadata.version = '9.0.0';
        data.modules.push('extra');
      },
      JAVA_PATH,
      java(11),
    );
    files.set(
      'modules/extra/module.yaml',
      stringify({
        apiVersion: 'idp/v1',
        kind: 'Module',
        metadata: { name: 'extra', version: '1.0.0', description: 'Tips' },
        files: [
          { template: 'tips.md', path: 'docs/tips.md', mode: 'once' },
          { template: 'tips.yaml', path: 'tips.yaml' },
        ],
      }),
    );
    files.set('modules/extra/templates/tips.md', 'Tips\n');
    files.set('modules/extra/templates/tips.yaml', 'tips: true\n');
    change(files);
    return loadPlatform(files, NEW);
  };
  const newer = newVersion(() => {});

  it('is refused by the check, and the update repairs it', () => {
    expect(checkProject(shop, newer).join()).toContain('Update projects');
    const { result, summary, actions } = update(shop, newer);
    expect(summary[0]).toMatch(
      /^golden path java-microservices-kubernetes: .* -> 9\.0\.0$/,
    );
    expect(summary).toContain('new part extra: Tips');
    expect(actions).toMatchObject({
      'docs/tips.md': 'add',
      'tips.yaml': 'add',
      'idp.yaml': 'update',
    });
    expect(checkProject(result, newer)).toEqual([]);

    // Deleted later, so it does not come back.
    result.delete('docs/tips.md');
    expect(update(result, newer, newer).needed).toBe(false);
  });

  it('never replaces a file of the team with the same name', () => {
    const files = new Map(shop).set('tips.yaml', 'ours: 1\n');
    const { result, byHand } = update(files, newer);
    expect(result.get('tips.yaml')).toBe('ours: 1\n');
    expect(byHand).toEqual([
      {
        path: 'tips.yaml',
        reason: 'existing',
        diff: expect.stringContaining('+tips: true'),
      },
    ]);
  });
});

it('explains why an unedited protected file is refused', () => {
  const files = new Map(java(11));
  const template = 'modules/github-actions/templates/idp-build.yaml';
  files.set(template, `${files.get(template)}# new\n`);
  const newer = loadPlatform(files, NEW);
  expect(checkProject(shop, newer)).toEqual([
    `${WORKFLOW}: the platform has a newer version. Merge its update, or ask the platform team for one.`,
  ]);
  const edited = new Map(shop).set(WORKFLOW, 'name: mine');
  expect(checkProject(edited, newer).join()).toContain('was changed');
});

it('says in "Change project" when an edited file misses a platform change', () => {
  const edited = edit(shop, DOCKERFILE, 'EXPOSE', '# ours\nEXPOSE');
  const { byHand } = changeProject(
    edited,
    { options: { monitoring: 'full' } },
    current,
  );
  expect(byHand.map(b => b.path)).toEqual([DOCKERFILE]);
});

it('has the same id for the same update', () => {
  const again = loadPlatform(java(12), 'c'.repeat(40));
  expect(update(shop, again).id).toBe(update(shop).id);
  const edited = edit(shop, DOCKERFILE, 'EXPOSE', '# ours\nEXPOSE');
  expect(update(edited).id).not.toBe(update(shop).id);
});
