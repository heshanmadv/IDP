import {
  constants,
  createDecipheriv,
  generateKeyPairSync,
  privateDecrypt,
} from 'crypto';
import path from 'path';
import { parse } from 'yaml';
import {
  approve,
  checkProject,
  createLock,
  createPasswords,
  FileMap,
  IdpError,
  loadPlatform,
  LOCK_FILE,
  planChanges,
  planRemovals,
  ProjectSource,
  readFolder,
  recommend,
  render,
  resolveProject,
  writeLock,
  newEntry,
  readEntry,
  writeEntry,
  selectFiles,
} from '.';

const root = path.resolve(__dirname, '../../../../platform');
const platformFiles = readFolder(root);
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
platformFiles.set('cluster/sealed-secrets.pem', publicKey);
const platform = loadPlatform(platformFiles, 'test');

const PASSWORD = 'deploy/k8s/database/payments-password.yaml';
const example = readFolder(path.join(root, 'examples/online-orders/input'));
const passwords = createPasswords(
  resolveProject(example, platform),
  example,
  platform,
);
/** The example after "idp secrets". */
const input: FileMap = new Map([...example, ...passwords]);

const BUILT = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);
const VERSIONS = 'deploy/k8s/images/kustomization.yaml';
const WORKFLOW = '.github/workflows/idp-build.yaml';
const ORDERS = 'deploy/k8s/base/orders.yaml';

/** A copy with some text replaced. Fails when the text is not there. */
function edit(files: FileMap, name: string, from: string, to: string): FileMap {
  const text = files.get(name) ?? '';
  expect(text).toContain(from);
  return new Map(files).set(name, text.split(from).join(to));
}

/** What "idp render" leaves on disk. */
function create(files: FileMap, using = platform): FileMap {
  const resolved = resolveProject(files, using);
  const generated = render(resolved, using);
  const result: FileMap = new Map(files);
  for (const { file, action } of planChanges(files, generated)) {
    if (['create', 'update', 'restore'].includes(action)) {
      result.set(file.path, file.content);
    }
  }
  for (const { path: name, edited } of planRemovals(files, generated)) {
    if (!edited) result.delete(name);
  }
  return result.set(
    LOCK_FILE,
    writeLock(createLock(resolved, generated, using)),
  );
}

function actions(files: FileMap, using = platform) {
  const generated = render(resolveProject(files, using), using);
  return Object.fromEntries(
    planChanges(files, generated).map(p => [p.file.path, p.action]),
  );
}

function problems(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof IdpError) return error.problems.join('\n');
    throw error;
  }
  return '';
}

const project = create(input);

describe('render', () => {
  it('creates exactly the expected example files', () => {
    const expected = readFolder(
      path.join(root, 'examples/online-orders/expected'),
    );
    const result = new Map([...project].filter(([name]) => !input.has(name)));
    result.delete(LOCK_FILE); // contains the platform commit
    expect(Object.fromEntries(result)).toEqual(Object.fromEntries(expected));
  });

  it('gives identical files for the same input', () => {
    expect(create(input)).toEqual(project);
    expect(create(project)).toEqual(project);
  });

  it('starts every name in the cluster with the project name', () => {
    expect(project.get(ORDERS)).toContain('name: online-orders-orders');
  });

  it('runs two copies in production', () => {
    const files = create(
      edit(input, 'idp.yaml', 'environments: [dev]', 'environments: [prod]'),
    );
    expect(files.get('deploy/k8s/env/prod/kustomization.yaml')).toContain(
      'name: online-orders-orders, count: 2',
    );
  });
});

describe('wrong input is refused with a clear message', () => {
  it.each([
    ['idp.yaml', 'name: online-orders', 'name: Online_Orders', 'metadata.name'],
    ['idp.yaml', 'target: kubernetes', 'target: vm', 'you asked for "vm"'],
    ['idp.yaml', 'registry: ghcr', 'registry: nexus', 'not offered'],
    ['idp.yaml', 'registry: ghcr', 'cache: redis', 'no option "cache"'],
    ['idp.yaml', 'database: postgres', 'database: none', 'asks for a database'],
    ['idp.yaml', '@1.2.0', '@1.1.0', 'now version 1.2.0'],
    ['idp.yaml', 'java-micro', 'go-micro', 'unknown golden path'],
    ['idp.yaml', '[orders, payments]', '[orders]', 'not in the services'],
    ['idp.yaml', 'payments]', 'payments, new]', 'new.yaml: file is missing'],
    [
      'idp.yaml',
      'services:',
      'settings: { javaVersion: 8 }\nservices:',
      'not allowed by the company standards',
    ],
    ['score/orders.yaml', 'image: .', 'image: nginx', 'image must be "."'],
    ['score/orders.yaml', 'cpu: 50m', 'cpu: lots', 'cpu'],
    [
      'score/orders.yaml',
      'containers:',
      'resources: { db: { type: redis } }\ncontainers:',
      '"redis" is not supported yet',
    ],
    [
      'score/payments.yaml',
      'type: postgres',
      'type: postgres, class: large',
      '"class" of resource "db" is not supported yet',
    ],
    [
      'score/payments.yaml',
      '  db: { type: postgres }',
      '  {}',
      'no service asks for it',
    ],
  ])('%s: %s -> %s', (file, from, to, message) => {
    const changed = edit(input, file, from, to);
    expect(problems(() => resolveProject(changed, platform))).toContain(
      message,
    );
  });

  it('refuses names that are too long for Kubernetes', () => {
    const long = `a${'b'.repeat(39)}`;
    const files = edit(
      edit(input, 'idp.yaml', 'name: online-orders', `name: ${long}`),
      'idp.yaml',
      'payments]',
      `payments, ${long}]`,
    );
    files.set(
      `score/${long}.yaml`,
      input
        .get('score/payments.yaml')!
        .replace('name: payments', `name: ${long}`),
    );
    expect(problems(() => resolveProject(files, platform))).toContain(
      'Kubernetes allows 63',
    );
  });
});

describe('updates', () => {
  const newer = loadPlatform(
    edit(platformFiles, 'modules/spring-boot/templates/Dockerfile', '70', '75'),
    'newer',
  );
  const dockerfile = 'services/orders/Dockerfile';

  it('updates a file that nobody edited', () => {
    expect(actions(project, newer)[dockerfile]).toBe('update');
  });

  it('keeps files that the team edited or deleted', () => {
    const edited = edit(project, dockerfile, 'EXPOSE', '# ours\nEXPOSE');
    expect(actions(edited, newer)[dockerfile]).toBe('keep-edited');
    // still kept after an update was recorded
    expect(actions(create(edited, newer), newer)[dockerfile]).toBe(
      'keep-edited',
    );
    const deleted = new Map(project);
    deleted.delete(dockerfile);
    expect(actions(deleted, newer)[dockerfile]).toBe('keep-deleted');
  });

  it('restores a protected file', () => {
    const edited = edit(
      project,
      WORKFLOW,
      'severity: CRITICAL',
      'severity: LOW',
    );
    expect(create(edited).get(WORKFLOW)).toBe(project.get(WORKFLOW));
  });

  it('does not see Windows line endings as an edit', () => {
    const windows = new Map(
      [...project].map(([k, v]) => [k, v.replace(/\n/g, '\r\n')]),
    );
    expect(new Set(Object.values(actions(windows, newer)))).toEqual(
      new Set(['update', 'unchanged']),
    );
  });

  it('adds a service and keeps the recorded image versions', () => {
    const files = edit(project, VERSIONS, 'not-built-yet', BUILT);
    files.set(
      'idp.yaml',
      input.get('idp.yaml')!.replace('payments]', 'payments, stock]'),
    );
    files.set(
      'score/stock.yaml',
      input.get('score/orders.yaml')!.replace('name: orders', 'name: stock'),
    );
    const result = create(files);
    expect(
      [...result.keys()].filter(k => k.startsWith('services/stock/')),
    ).toHaveLength(7);
    expect(result.get(VERSIONS)!.split(BUILT)).toHaveLength(3);
    expect(result.get(VERSIONS)).toContain('not-built-yet');
    expect(checkProject(result, platform)).toEqual([]);
  });

  it('removes the unedited files of a removed service, but not its code', () => {
    const files = edit(
      edit(project, 'idp.yaml', '[orders, payments]', '[orders]'),
      'idp.yaml',
      'database: postgres',
      'database: none',
    );
    files.delete('score/payments.yaml');
    const result = create(files);
    expect(result.has('deploy/k8s/base/payments.yaml')).toBe(false);
    expect(
      [...result.keys()].some(k => /payments\/.*Controller.java$/.test(k)),
    ).toBe(true);
    expect(checkProject(result, platform)).toEqual([]);
  });
});

describe('check', () => {
  const EXTRA = 'deploy/k8s/extra/kustomization.yaml';

  it('accepts a new project and allowed edits', () => {
    expect(checkProject(project, platform)).toEqual([]);
    const tuned = edit(project, ORDERS, 'memory: 512Mi', 'memory: 768Mi');
    expect(checkProject(tuned, platform)).toEqual([]);
  });

  it.each([
    [
      'a removed image scan',
      WORKFLOW,
      'uses: aquasecurity/trivy-action@',
      'uses: other/action@',
      'protected file was changed',
    ],
    ['a removed health check', ORDERS, 'readinessProbe', 'x', 'readinessProbe'],
    [
      'another image',
      ORDERS,
      'image: ghcr.io/',
      'image: evil.io/',
      'not scanned',
    ],
    [
      'access to the server',
      ORDERS,
      'automountServiceAccountToken: false',
      'hostNetwork: true',
      'must not use the network',
    ],
    ['a changed image name', VERSIONS, 'newTag', 'newName', 'not valid'],
    ['a moving tag', VERSIONS, 'not-built-yet', 'latest', 'not valid'],
    ['a patch', EXTRA, 'resources: []', 'patches: []', 'only a list'],
    [
      'files from elsewhere',
      EXTRA,
      'resources: []',
      'resources: [https://example.com/x.yaml]',
      'not a file in this folder',
    ],
  ])('refuses %s', (_, file, from, to, message) => {
    const changed = edit(project, file, from, to);
    expect(checkProject(changed, platform).join('\n')).toContain(message);
  });

  it('checks the files that a team adds', () => {
    const files = edit(
      project,
      EXTRA,
      'resources: []',
      'resources: [job.yaml]',
    );
    files.set(
      'deploy/k8s/extra/job.yaml',
      'kind: CronJob\nmetadata: { name: x }\nspec: { jobTemplate: { spec: { template: { spec: { containers: [{ name: c, image: busybox }] } } } } }\n',
    );
    const found = checkProject(files, platform).join('\n');
    expect(found).toContain('uses image "busybox"');
    expect(found).toContain('needs a memory limit');
  });

  it('refuses a ServiceMonitor of a team, but accepts its alerts', () => {
    const files = edit(project, EXTRA, 'resources: []', 'resources: [x.yaml]');
    files.set('deploy/k8s/extra/x.yaml', 'kind: ServiceMonitor\n');
    expect(checkProject(files, platform).join()).toContain('only by the IDP');
    files.set('deploy/k8s/extra/x.yaml', 'kind: PrometheusRule\n');
    expect(checkProject(files, platform)).toEqual([]);
  });
});

describe('monitoring', () => {
  const FOLDER = 'deploy/k8s/monitoring/';
  const SETTINGS = 'services/orders/src/main/resources/idp.properties';
  const choose = (level: string, from = input) =>
    create(edit(from, 'idp.yaml', 'monitoring: full', `monitoring: ${level}`));
  const created = (files: FileMap) =>
    [...files.keys()]
      .filter(name => name.startsWith(FOLDER))
      .map(name => name.slice(FOLDER.length))
      .sort();

  it('creates nothing for "none"', () => {
    const files = choose('none');
    expect(created(files)).toEqual([]);
    expect(files.get('pom.xml')).not.toContain('prometheus');
    expect(files.get(SETTINGS)).toContain('exposure.include=health\n');
    expect(files.get('deploy/k8s/base/kustomization.yaml')).not.toContain(
      'monitoring',
    );
  });

  it('collects metrics and has one alert per service for "basic"', () => {
    const files = choose('basic');
    expect(created(files)).toEqual([
      'alerts.yaml',
      'kustomization.yaml',
      'metrics.yaml',
    ]);
    expect(files.get('pom.xml')).toContain('micrometer-registry-prometheus');
    expect(files.get(SETTINGS)).toContain('include=health,prometheus\n');
    expect(
      files.get(`${FOLDER}alerts.yaml`)!.split('ServiceDown'),
    ).toHaveLength(3);
  });

  it('adds a dashboard that is valid JSON for "full"', () => {
    expect(created(project)).toContain('more-alerts.yaml');
    const dashboard = parse(project.get(`${FOLDER}dashboard.yaml`)!);
    const { uid, panels } = JSON.parse(dashboard.data['online-orders.json']);
    expect(uid).toBe('online-orders');
    expect(panels[0].targets[0].expr).toContain(
      'deployment=~"online-orders-orders|online-orders-payments"',
    );
  });

  it('is the default, and removes its files when it is switched off', () => {
    const options = edit(input, 'idp.yaml', ', monitoring: full', '');
    expect(created(create(options))).toHaveLength(3);
    expect(created(choose('none', project))).toEqual([]);
  });

  it('cannot be switched off when the company requires it', () => {
    const strict = loadPlatform(
      edit(
        platformFiles,
        'standards/company.yaml',
        'health-checks]',
        'health-checks, monitoring]',
      ),
      'test',
    );
    const none = edit(
      input,
      'idp.yaml',
      'monitoring: full',
      'monitoring: none',
    );
    expect(problems(() => resolveProject(none, strict))).toContain(
      'require "monitoring"',
    );
    expect(problems(() => resolveProject(input, strict))).toBe('');
  });
});

describe('approve', () => {
  const built = edit(project, VERSIONS, 'not-built-yet', BUILT);
  const source = (changes: Partial<ProjectSource> = {}): ProjectSource => ({
    filesAt: async commit => (commit === HEAD ? built : project),
    isAncestor: async () => true,
    changedFiles: async () => [VERSIONS],
    buildPassed: async () => true,
    ...changes,
  });
  const reasons = async (
    changes: Partial<ProjectSource>,
    options: Partial<Parameters<typeof approve>[0]> = {},
  ) =>
    approve({
      commit: HEAD,
      platform,
      source: source(changes),
      ...options,
    }).then(
      () => '',
      (error: IdpError) => error.problems.join('\n'),
    );

  it('records the commit when everything passed', async () => {
    expect(await approve({ commit: HEAD, platform, source: source() })).toEqual(
      {
        name: 'online-orders',
        repository: 'https://github.com/Adaptive-idp/online-orders',
        team: 'team-orders',
        target: 'kubernetes',
        environment: 'dev',
        approvedCommit: HEAD,
      },
    );
  });

  it('refuses images that were not built, or whose build failed', async () => {
    expect(await reasons({ filesAt: async () => project })).toContain(
      'not every image was built',
    );
    expect(await reasons({ buildPassed: async () => false })).toContain(
      'has not passed',
    );
    expect(await reasons({ isAncestor: async () => false })).toContain(
      'not a commit of this project',
    );
  });

  it('refuses images that are older than the code', async () => {
    const changed = (...files: string[]) =>
      reasons({ changedFiles: async () => files });
    expect(await changed(VERSIONS, 'pom.xml')).toContain('older than the code');
    expect(await changed(VERSIONS, 'docs/index.md', 'README.md')).toBe('');
    // The same files that start no build.
    expect(parse(project.get(WORKFLOW)!).on.push['paths-ignore']).toEqual([
      'deploy/**',
      'docs/**',
      '**.md',
    ]);
  });

  it('refuses an image that was built without the scan', async () => {
    const withoutScan = edit(project, WORKFLOW, 'Scan the image', 'Nothing');
    expect(
      await reasons({
        filesAt: async commit => (commit === HEAD ? built : withoutScan),
      }),
    ).toContain('built with another workflow');
  });

  it('refuses to move a project to another team', async () => {
    const current = await approve({ commit: HEAD, platform, source: source() });
    expect(
      await reasons({}, { current: { ...current, team: 'team-payments' } }),
    ).toContain('registered for team-payments');
  });

  it('refuses links, which the check cannot follow', () => {
    const file = { path: 'deploy/k8s/extra/a.yaml', mode: '100644' };
    const code = { path: 'services/orders/App.java', mode: '100644' };
    expect(selectFiles([file, code])).toEqual([file]);
    expect(() => selectFiles([{ ...file, mode: '120000' }])).toThrow(
      'not a link',
    );
  });

  it('refuses settings for Argo CD', () => {
    const file = 'deploy/k8s/env/dev/.argocd-source.yaml';
    expect(checkProject(new Map(built).set(file, 'a: 1'), platform)).toEqual([
      `${file}: only the IDP may add files here`,
    ]);
  });

  it('refuses a project that calls itself like another one', async () => {
    const current = await approve({ commit: HEAD, platform, source: source() });
    expect(
      await reasons({}, { current: { ...current, name: 'billing' } }),
    ).toContain('registered as billing');
  });

  it('registers a new project without approving anything', async () => {
    const entry = newEntry(project, platform);
    expect(entry.approvedCommit).toBeUndefined();
    expect(writeEntry(entry)).not.toContain('approvedCommit');
    expect(
      await approve({
        commit: HEAD,
        platform,
        source: source(),
        current: readEntry(writeEntry(entry)),
      }),
    ).toEqual({ ...entry, approvedCommit: HEAD });
  });

  it('refuses an environment that the project does not have', async () => {
    expect(await reasons({}, { environment: 'prod' })).toContain(
      'no environment "prod"',
    );
  });
});

describe('monolith on a VM', () => {
  const COMPOSE = 'deploy/vm/compose.yaml';
  const VERSION = 'deploy/vm/version.env';
  const SCORE = 'score/app.yaml';
  const start = readFolder(path.join(root, 'examples/billing/input'));
  const billing = create(start);
  const service = (files: FileMap) =>
    parse(files.get(COMPOSE)!, { merge: true }).services.app;

  it('creates exactly the expected example files', () => {
    const expected = readFolder(path.join(root, 'examples/billing/expected'));
    const result = new Map([...billing].filter(([name]) => !start.has(name)));
    result.delete(LOCK_FILE);
    expect(Object.fromEntries(result)).toEqual(Object.fromEntries(expected));
    expect(create(billing)).toEqual(billing);
  });

  it('contains nothing for Kubernetes and follows the company rules', () => {
    expect([...billing.keys()].filter(k => /k8s/.test(k))).toEqual([]);
    for (const text of billing.values()) {
      expect(text).not.toMatch(/k8s|kubernetes/i);
    }
    expect(checkProject(billing, platform)).toEqual([]);
  });

  it('translates the Score file for Docker Compose', () => {
    const files = create(
      edit(
        start,
        SCORE,
        'limits: { cpu: 500m, memory: 512Mi }',
        'limits: { cpu: "1.5", memory: 1.5Gi }\n    variables: { PRICE: "a $5 \\"b\\"", ON: "true" }',
      ),
    );
    expect(service(billing)).toMatchObject({
      mem_limit: 512 * 1024 ** 2,
      cpus: 0.5,
    });
    expect(service(files)).toMatchObject({
      mem_limit: 1.5 * 1024 ** 3,
      cpus: 1.5,
      // Compose reads "$$" as one "$".
      environment: { PRICE: 'a $$5 "b"', ON: 'true' },
    });
  });

  it('has a metrics address for "basic", and none for "none"', () => {
    const SETTINGS = 'services/app/src/main/resources/idp.properties';
    expect(billing.get(SETTINGS)).toContain('include=health,prometheus\n');
    const none = create(
      edit(start, 'idp.yaml', 'monitoring: basic', 'monitoring: none'),
    );
    expect(none.get(SETTINGS)).toContain('include=health\n');
  });

  it('keeps the version that the build recorded', () => {
    const step = parse(billing.get(WORKFLOW)!).jobs['record-version'].steps[1];
    expect(step.run).toContain(`file=${VERSION}\n`);
    expect(step.run).toContain('s|IDP_VERSION=.*|IDP_VERSION=${GITHUB_SHA}|');
    const built = edit(billing, VERSION, 'not-built-yet', BUILT);
    expect(create(built).get(VERSION)).toBe(built.get(VERSION));
    expect(resolveProject(built, platform).services[0].version).toBe(BUILT);
  });

  it.each([
    ['idp.yaml', '[dev]', '[prod]', 'needs 2 copies, but a VM runs one'],
    ['idp.yaml', '[app]', '[app, web]', 'monolith has exactly one service'],
    ['idp.yaml', 'basic', 'full', 'Choose: none, basic'],
    [
      SCORE,
      'containers:',
      'resources: { db: { type: postgres } }\ncontainers:',
      'does not offer one',
    ],
  ])('refuses %s: %s -> %s', (file, from, to, message) => {
    const changed = edit(start, file, from, to);
    changed.set('score/web.yaml', start.get(SCORE)!.replace('app }', 'web }'));
    expect(problems(() => resolveProject(changed, platform))).toContain(
      message,
    );
  });

  it.each([
    [COMPOSE, 'read_only: true', 'privileged: true', 'protected file'],
    [VERSION, 'not-built-yet', 'latest', 'not valid'],
    [VERSION, 'not-built-yet', `${BUILT}\nVM_ADDRESS=0.0.0.0`, 'not valid'],
  ])('check refuses a changed %s: %s -> %s', (file, from, to, message) => {
    expect(
      checkProject(edit(billing, file, from, to), platform).join('\n'),
    ).toContain(message);
  });

  it('is approved like any other project', async () => {
    const built = edit(billing, VERSION, 'not-built-yet', BUILT);
    const entry = await approve({
      commit: HEAD,
      platform,
      source: {
        filesAt: async commit => (commit === HEAD ? built : billing),
        isAncestor: async () => true,
        changedFiles: async () => [VERSION],
        buildPassed: async () => true,
      },
    });
    expect(entry).toMatchObject({ name: 'billing', target: 'vm' });
  });
});

describe('Node.js', () => {
  const start = readFolder(path.join(root, 'examples/help-desk/input'));
  const nodejs = create(start);
  const IDP = 'services/tickets/src/idp.js';

  it('creates exactly the expected example files', () => {
    const expected = readFolder(path.join(root, 'examples/help-desk/expected'));
    const result = new Map([...nodejs].filter(([name]) => !start.has(name)));
    result.delete(LOCK_FILE);
    expect(Object.fromEntries(result)).toEqual(Object.fromEntries(expected));
    expect(checkProject(nodejs, platform)).toEqual([]);
  });

  it('contains nothing from Java', () => {
    const text = [...nodejs.values()].join('\n');
    expect(text).not.toMatch(/java\b|spring|maven|actuator|jvm_/i);
  });

  it('has metrics only when they are collected', () => {
    const none = create(
      edit(start, 'idp.yaml', 'monitoring: full', 'monitoring: none'),
    );
    expect(nodejs.get(IDP)).toContain('/metrics');
    expect(none.get(IDP)).not.toContain('prom-client');
    // The libraries stay, so the team can switch monitoring on later.
    expect(none.get('services/tickets/package.json')).toBe(
      nodejs.get('services/tickets/package.json'),
    );
  });

  it('accepts a name that is reserved only in Java', () => {
    let files = edit(start, 'idp.yaml', '[tickets]', '[class]');
    const score = files.get('score/tickets.yaml')!;
    files = new Map(files).set(
      'score/class.yaml',
      score.replace('tickets', 'class'),
    );
    files.delete('score/tickets.yaml');
    expect(problems(() => resolveProject(files, platform))).toBe('');
  });
});

describe('JFrog', () => {
  const COMPANY = 'standards/company.yaml';
  const JFROG =
    'jfrog: { host: acme.jfrog.io, repository: docker-local, provider: github }';
  /** Independent of what the real company file says. */
  const company = (jfrog: string) => {
    const text = platformFiles.get(COMPANY)!.replace(/^jfrog:.*\n/m, '');
    return loadPlatform(
      new Map(platformFiles).set(COMPANY, `${text}${jfrog}\n`),
      'test',
    );
  };
  const acme = company(JFROG);
  const orders = create(
    edit(input, 'idp.yaml', 'registry: ghcr', 'registry: jfrog'),
    acme,
  );
  const IMAGE = 'acme.jfrog.io/docker-local/online-orders-orders';

  it('is offered only when the company has one', () => {
    const none = company('');
    expect(
      problems(() =>
        resolveProject(
          edit(input, 'idp.yaml', 'registry: ghcr', 'registry: jfrog'),
          none,
        ),
      ),
    ).toContain('"jfrog" is not offered');
    const needs = {
      requirements: {
        language: 'java',
        architecture: 'monolith',
        target: 'vm',
      },
      options: { registry: 'jfrog' },
    };
    expect(recommend(needs, none).best).toEqual([]);
    expect(recommend(needs, acme).best[0].options.registry).toBe('jfrog');
  });

  it('is not the default when the company has none', () => {
    const files = edit(
      platformFiles,
      'golden-paths/java-monolith-vm.yaml',
      'default: ghcr',
      'default: jfrog',
    );
    files.set(COMPANY, files.get(COMPANY)!.replace(/^jfrog:.*\n/m, ''));
    expect(problems(() => loadPlatform(files, 'x'))).toContain(
      'default of "registry" needs more',
    );
  });

  it.each(['https://acme.jfrog.io', 'acme.jfrog.io/docker', 'acme'])(
    'refuses the address %s',
    host => {
      expect(
        problems(() => company(JFROG.replace('acme.jfrog.io', host))),
      ).toContain('host');
    },
  );

  it('is used everywhere, and GHCR nowhere', () => {
    expect(orders.get(ORDERS)).toContain(`image: ${IMAGE}\n`);
    expect(orders.get(ORDERS)).toContain('- name: idp-registry-jfrog\n');
    expect(orders.get(VERSIONS)).toContain(`name: ${IMAGE}\n`);
    const withGhcr = [...orders].filter(
      ([name, text]) => name !== LOCK_FILE && /ghcr|GITHUB_TOKEN/.test(text),
    );
    expect(withGhcr).toEqual([]);
    expect(checkProject(orders, acme)).toEqual([]);
  });

  it('signs in without a stored password, after the scan', () => {
    const { permissions, env, steps } = parse(orders.get(WORKFLOW)!).jobs.image;
    expect(permissions).toEqual({ contents: 'read', 'id-token': 'write' });
    expect(env.IMAGE).toMatch(/^acme\.jfrog\.io\/docker-local\/online-orders-/);
    expect(steps.slice(2).map((s: { name: string }) => s.name)).toEqual([
      'Scan the image',
      'Get a short-lived JFrog token',
      'Sign in to the registry',
      'Publish the image',
    ]);
    // A pull request only builds and scans.
    for (const step of steps.slice(3)) {
      expect(step.if).toBe("github.event_name == 'push'");
    }
    expect(steps[3].env.JF_URL).toBe('https://acme.jfrog.io');
    expect(orders.get(WORKFLOW)).not.toContain('secrets.');
  });

  it('needs a new build after a project moves to it', () => {
    const built = edit(project, VERSIONS, 'not-built-yet', BUILT);
    const moved = create(
      edit(built, 'idp.yaml', 'registry: ghcr', 'registry: jfrog'),
      acme,
    );
    expect(moved.get(VERSIONS)).toContain('not-built-yet');
    expect(moved.get(VERSIONS)).not.toContain(BUILT);
  });

  it('works on a VM too', () => {
    const files = create(
      edit(
        readFolder(path.join(root, 'examples/billing/input')),
        'idp.yaml',
        'registry: ghcr',
        'registry: jfrog',
      ),
      acme,
    );
    expect(files.get('deploy/vm/compose.yaml')).toContain(
      'image: acme.jfrog.io/docker-local/billing-app:${IDP_VERSION:?}',
    );
    expect(checkProject(files, acme)).toEqual([]);
  });
});

describe('Consul', () => {
  const CLIENT =
    'services/orders/src/main/java/com/example/onlineorders/orders/ServiceClient.java';
  const SYNC = 'consul.hashicorp.com/service-sync';
  const withConsul = create(
    edit(
      input,
      'idp.yaml',
      'database: postgres',
      'database: postgres, discovery: consul',
    ),
  );
  const [deployment, service] = (withConsul.get(ORDERS) ?? '')
    .split('\n---\n')
    .map(text => parse(text, { merge: true }));

  it('publishes the services and lets applications only read', () => {
    expect(service.metadata.annotations).toEqual({ [SYNC]: 'true' });
    const settings = withConsul.get(
      'services/orders/src/main/resources/idp.properties',
    );
    expect(settings).toContain('consul.discovery.register=false\n');
    // Off in tests and on a laptop, on in the cluster.
    expect(settings).toContain('spring.cloud.consul.enabled=false\n');
    expect(deployment.spec.template.spec.containers[0].env).toContainEqual({
      name: 'SPRING_CLOUD_CONSUL_ENABLED',
      value: 'true',
    });
    expect(checkProject(withConsul, platform)).toEqual([]);
  });

  it('stops a copy only after the callers know it', () => {
    const { spec } = deployment.spec.template;
    const [, seconds] = spec.containers[0].lifecycle.preStop.exec.command;
    // Spring Boot then needs up to 30 seconds to finish open requests.
    expect(spec.terminationGracePeriodSeconds).toBeGreaterThan(
      Number(seconds) + 30,
    );
  });

  it('leaves nothing behind when it is switched off', () => {
    expect(withConsul.has(CLIENT)).toBe(true);
    const off = create(
      edit(withConsul, 'idp.yaml', 'discovery: consul', 'discovery: none'),
    );
    const left = [...off].filter(
      ([name, text]) => name !== 'idp.yaml' && /consul/i.test(text),
    );
    expect(left).toEqual([]);
  });

  it.each([
    [
      'the name of another service',
      withConsul,
      `${SYNC}: "true"`,
      `${SYNC}: "true"\n    consul.hashicorp.com/service-name: billing`,
    ],
    [
      'a service of a project without Consul',
      project,
      'kind: Service\nmetadata:',
      `kind: Service\nmetadata:\n  annotations: { ${SYNC}: "true" }`,
    ],
  ])('check refuses %s', (_, files, from, to) => {
    expect(
      checkProject(edit(files, ORDERS, from, to), platform).join('\n'),
    ).toContain('must not set "consul.hashicorp.com/');
  });

  it('check refuses another service that a team adds', () => {
    const files = edit(
      withConsul,
      'deploy/k8s/extra/kustomization.yaml',
      'resources: []',
      'resources: [other.yaml]',
    );
    files.set(
      'deploy/k8s/extra/other.yaml',
      `kind: Service\nmetadata: { name: billing-app, annotations: { ${SYNC}: "true" } }\n`,
    );
    expect(checkProject(files, platform).join('\n')).toContain(
      'Service billing-app must not set',
    );
  });
});

describe('platform data', () => {
  it.each([
    ['standards/company.yaml', 'image-scan,', 'audit,', 'provides "audit"'],
    [
      'golden-paths/java-microservices-kubernetes.yaml',
      'allowed: [ghcr, jfrog]',
      'allowed: [ghcr, jfrog, nexus]',
      'no module supports registry "nexus"',
    ],
    [
      'modules/image-scan/module.yaml',
      'ci.scan:',
      'ci.scna:',
      'unknown slot "ci.scna"',
    ],
    ['modules/backstage/module.yaml', 'index.md', 'home.md', 'is missing'],
    [
      'golden-paths/java-monolith-vm.yaml',
      '[none, basic]',
      '[none, basic, full]',
      'no module supports monitoring "full"',
    ],
  ])('refuses a mistake in %s', (file, from, to, message) => {
    expect(
      problems(() => loadPlatform(edit(platformFiles, file, from, to), 'x')),
    ).toContain(message);
  });
});

describe('database', () => {
  /** What the controller in the cluster does. */
  function unseal(sealed: string, label: string) {
    const data = Buffer.from(sealed, 'base64');
    const end = 2 + data.readUInt16BE(0);
    const key = privateDecrypt(
      {
        key: privateKey,
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
        oaepLabel: Buffer.from(label),
      },
      data.subarray(2, end),
    );
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.alloc(12));
    decipher.setAuthTag(data.subarray(-16));
    return `${decipher.update(data.subarray(end, -16))}${decipher.final()}`;
  }

  it('gives only the service that asks for it a database', () => {
    expect(project.has('deploy/k8s/database/payments.yaml')).toBe(true);
    expect(project.has('deploy/k8s/database/orders.yaml')).toBe(false);
    expect(project.get('deploy/k8s/base/payments.yaml')).toContain(
      'jdbc:postgresql://online-orders-payments-db:5432/app',
    );
    expect(project.get(ORDERS)).not.toContain('DATASOURCE');
  });

  it('creates different passwords that only the cluster can read', () => {
    const { spec, metadata } = parse(input.get(PASSWORD)!);
    expect(metadata.namespace).toBe('team-orders');
    const label = 'team-orders/online-orders-payments-db';
    const [admin, app] = ['admin-password', 'app-password'].map(key =>
      unseal(spec.encryptedData[key], label),
    );
    expect(admin).toMatch(/^[\w-]{32}$/);
    expect(app).toMatch(/^[\w-]{32}$/);
    expect(app).not.toBe(admin);
    // Copied to another team, the file is useless.
    expect(() =>
      unseal(spec.encryptedData['app-password'], 'team-payments/x'),
    ).toThrow();
  });

  it('never replaces an existing password', () => {
    const resolved = resolveProject(input, platform);
    expect(createPasswords(resolved, input, platform).size).toBe(0);
  });

  it('says what to do when the certificate is missing', () => {
    const files = new Map(platformFiles);
    files.delete('cluster/sealed-secrets.pem');
    const without = loadPlatform(files, 'test');
    expect(
      problems(() =>
        createPasswords(resolveProject(example, without), example, without),
      ),
    ).toContain('get-seal-certificate.sh');
  });

  it.each([
    ['a missing file', (f: FileMap) => f.delete(PASSWORD), 'is missing'],
    [
      'a readable password',
      (f: FileMap) => f.set(PASSWORD, 'kind: Secret\nstringData: { a: b }\n'),
      'not a password file',
    ],
    [
      'something added to it',
      (f: FileMap) =>
        f.set(PASSWORD, `${f.get(PASSWORD)}---\nkind: Deployment\n`),
      'not a password file',
    ],
    [
      'another name',
      (f: FileMap) =>
        f.set(PASSWORD, f.get(PASSWORD)!.replace('payments-db', 'x-db')),
      'not a password file',
    ],
    [
      'another database image',
      (f: FileMap) =>
        f.set(
          'deploy/k8s/database/payments.yaml',
          f
            .get('deploy/k8s/database/payments.yaml')!
            .replace('postgres:17', 'evil:17'),
        ),
      'protected file was changed',
    ],
  ])('check refuses %s', (_, change, message) => {
    const files = new Map(project);
    change(files);
    expect(checkProject(files, platform).join('\n')).toContain(message);
  });

  it('removes everything except the password when it is switched off', () => {
    const files = create(
      edit(
        edit(project, 'idp.yaml', 'database: postgres', 'database: none'),
        'score/payments.yaml',
        '  db: { type: postgres }',
        '  {}',
      ),
    );
    const left = [...files.keys()].filter(name => name.includes('database'));
    expect(left).toEqual([PASSWORD]);
    expect(files.get('pom.xml')).not.toContain('postgresql');
    expect(checkProject(files, platform)).toEqual([]);
  });
});
