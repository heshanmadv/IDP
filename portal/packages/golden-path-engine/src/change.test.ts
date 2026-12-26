import path from 'path';
import {
  changeProject,
  checkProject,
  createProject,
  currentProject,
  FileMap,
  loadPlatform,
  ProjectChange,
  readFolder,
  resolveProject,
} from '.';

const root = path.resolve(__dirname, '../../../../platform');
const platform = loadPlatform(readFolder(root), 'c'.repeat(40));
const BUILT = 'a'.repeat(40);
const IMAGES = 'deploy/k8s/images/kustomization.yaml';
const ORDERS = 'deploy/k8s/base/orders.yaml';

const edit = (files: FileMap, name: string, from: string, to: string) => {
  expect(files.get(name)).toContain(from);
  return new Map(files).set(name, files.get(name)!.split(from).join(to));
};
/** Two services without a database, already built once. */
const shop = edit(
  createProject(
    {
      name: 'shop',
      owner: 'team-orders',
      requirements: { language: 'java', architecture: 'microservices' },
      options: {},
      services: [{ name: 'orders' }, { name: 'stock' }],
    },
    platform,
  ),
  IMAGES,
  'not-built-yet',
  BUILT,
);
const invoices = createProject(
  {
    name: 'invoices',
    owner: 'team-billing',
    requirements: { language: 'java', architecture: 'monolith' },
    options: {},
    services: [{ name: 'app', port: 18101 }],
  },
  platform,
);

const change = (files: FileMap, wanted: ProjectChange) => {
  const answer = changeProject(files, wanted, platform);
  const actions = Object.fromEntries(
    answer.files.map(f => [f.path, f.action] as const),
  );
  return { ...answer, actions };
};

describe('currentProject', () => {
  it('shows the choices and what else is possible', () => {
    expect(currentProject(shop, platform)).toMatchObject({
      name: 'shop',
      options: [
        { name: 'registry', value: 'ghcr' },
        { name: 'discovery', value: 'none', allowed: ['none', 'consul'] },
        { name: 'monitoring', value: 'basic' },
      ],
      services: [
        { name: 'orders', database: false },
        { name: 'stock', database: false },
      ],
      canAddServices: true,
      canAddDatabases: true,
      port: undefined,
    });
    expect(currentProject(invoices, platform)).toMatchObject({
      canAddServices: false,
      canAddDatabases: false,
      port: 18101,
    });
  });
});

describe('changeProject', () => {
  it('adds Consul, and the same way back gives the same files', () => {
    const added = change(shop, { options: { discovery: 'consul' } });
    expect(added.summary).toEqual(['discovery: none -> consul']);
    expect(added.problems).toEqual([]);
    expect(added.byHand).toEqual([]);
    expect(added.actions).toMatchObject({
      'idp.yaml': 'update',
      'pom.xml': 'update',
      'services/orders/src/main/java/com/example/shop/orders/ServiceClient.java':
        'add',
    });
    // The image versions of the build stay.
    expect(added.actions).not.toHaveProperty([IMAGES]);

    const back = change(added.result, { options: { discovery: 'none' } });
    expect(Object.values(back.actions)).toContain('remove');
    expect(back.result).toEqual(shop);
  });

  it('adds a service and databases', () => {
    const { result, summary, actions, files, problems, memory } = change(shop, {
      newServices: [{ name: 'cart', database: true }],
      newDatabases: ['stock'],
    });
    expect(summary).toEqual([
      'database for stock',
      'new service cart with a database',
    ]);
    expect(problems).toEqual([]);
    expect(checkProject(result, platform)).toEqual([]);
    const resolved = resolveProject(result, platform);
    expect(resolved.options.database).toBe('postgres');
    expect(resolved.services.map(s => [s.name, s.database, s.version])).toEqual(
      [
        ['orders', false, BUILT],
        ['stock', true, BUILT],
        ['cart', true, 'not-built-yet'],
      ],
    );
    expect(actions['services/cart/pom.xml']).toBe('add');
    expect(actions).not.toHaveProperty(['services/stock/pom.xml']);
    const password = files.find(f => f.path.endsWith('cart-password.yaml'))!;
    expect(password).toEqual({ path: password.path, action: 'add' });
    expect(memory).toEqual({ before: 1024, after: 1024 + 512 + 256 + 256 });
  });

  it('changes the port of a monolith', () => {
    const { result, summary } = change(invoices, { port: 18102 });
    expect(summary).toEqual(['port: 18101 -> 18102']);
    expect(resolveProject(result, platform).services[0].port).toBe(18102);
  });

  it('keeps the comments and the style of idp.yaml', () => {
    const text = [
      'apiVersion: idp/v1',
      'kind: Project',
      'metadata: { name: shop, owner: team-orders }',
      'requirements: { language: java, architecture: microservices, target: kubernetes }',
      `goldenPath: ${currentProject(shop, platform).goldenPath.id}`,
      '# Ask the team before you change this.',
      'options: { registry: ghcr }',
      'services: [orders, stock]',
      'environments: [dev]',
      '',
    ].join('\n');
    const { result } = change(new Map(shop).set('idp.yaml', text), {
      options: { discovery: 'consul' },
      newServices: [{ name: 'cart' }],
    });
    expect(result.get('idp.yaml')).toBe(
      text
        .replace('registry: ghcr', 'registry: ghcr, discovery: consul')
        .replace('stock]', 'stock, cart]'),
    );
  });

  it('never touches a file that the team edited', () => {
    const edited = edit(shop, ORDERS, 'cpu: 500m', 'cpu: 600m');
    const { result, byHand, actions } = change(edited, {
      options: { discovery: 'consul' },
    });
    expect(result.get(ORDERS)).toBe(edited.get(ORDERS));
    expect(actions).not.toHaveProperty([ORDERS]);
    expect(byHand).toEqual([
      {
        path: ORDERS,
        reason: 'edited',
        diff: expect.stringContaining(
          '+            - name: SPRING_CLOUD_CONSUL',
        ),
      },
    ]);
    // This change does not concern the file, so there is nothing to say.
    expect(change(edited, { options: { monitoring: 'full' } }).byHand).toEqual(
      [],
    );
  });

  it('reports an edited file that is not needed any more', () => {
    const client =
      'services/orders/src/main/java/com/example/shop/orders/ServiceClient.java';
    const consul = change(shop, { options: { discovery: 'consul' } }).result;
    const edited = new Map(consul).set(client, '// ours');
    const { result, byHand } = change(edited, {
      options: { discovery: 'none' },
    });
    expect(result.get(client)).toBe('// ours');
    expect(byHand).toEqual([{ path: client, reason: 'not-needed' }]);
  });

  it('restores a protected file', () => {
    const workflow = '.github/workflows/idp-build.yaml';
    const edited = edit(shop, workflow, 'Scan the image', 'Nothing');
    const { actions } = change(edited, { options: { monitoring: 'full' } });
    expect(actions[workflow]).toBe('restore');
  });

  it('has the same id only for the same change', () => {
    const newer = loadPlatform(readFolder(root), 'd'.repeat(40));
    const wanted = { newServices: [{ name: 'cart', database: true }] };
    const { id } = changeProject(shop, wanted, platform);
    expect(changeProject(shop, wanted, newer).id).toBe(id);
    expect(changeProject(shop, { newDatabases: ['stock'] }, newer).id).not.toBe(
      id,
    );
  });

  it.each<[string, FileMap, ProjectChange, string]>([
    ['no change', shop, { options: { monitoring: 'basic' } }, 'nothing is'],
    ['a wrong value', shop, { options: { registry: 'nexus' } }, 'not offered'],
    ['a wrong option', shop, { options: { cache: 'redis' } }, 'no option'],
    [
      'a service that exists',
      shop,
      { newServices: [{ name: 'orders' }] },
      'already a service',
    ],
    ['a bad name', shop, { newServices: [{ name: '../x' }] }, 'services'],
    ['an unknown service', shop, { newDatabases: ['cart'] }, 'no service'],
    [
      'a second service in a monolith',
      invoices,
      { newServices: [{ name: 'cart' }] },
      'exactly one service',
    ],
    [
      'a database without an offer',
      invoices,
      { newDatabases: ['app'] },
      'does not offer one',
    ],
    [
      'an older golden path',
      new Map(shop).set(
        'idp.yaml',
        shop.get('idp.yaml')!.replace(/@[\d.]+/, '@0.0.1'),
      ),
      { options: { discovery: 'consul' } },
      'is now version',
    ],
  ])('refuses %s', (_, files, wanted, message) => {
    expect(() => changeProject(files, wanted, platform)).toThrow(message);
  });
});
