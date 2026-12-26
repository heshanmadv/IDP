import path from 'path';
import {
  adoptProject,
  Adoption,
  changeProject,
  checkProject,
  currentProject,
  FileMap,
  inspectProject,
  loadPlatform,
  LOCK_FILE,
  readFolder,
  render,
  resolveProject,
  selectFiles,
} from '.';

const root = path.resolve(__dirname, '../../../../platform');
const platform = loadPlatform(readFolder(root), 'test');
const oldShop = readFolder(path.join(root, 'examples/old-shop/input'));

const adoption: Adoption = {
  name: 'old-shop',
  owner: 'team-orders',
  goldenPath: 'java-microservices-kubernetes@1.2.0',
  services: [{ path: '.', name: 'app' }],
};
const onVm: Adoption = {
  ...adoption,
  goldenPath: 'java-monolith-vm@1.0.0',
  port: 9090,
};
const adopt = (files: FileMap, change: Partial<Adoption> = {}) =>
  adoptProject(files, { ...adoption, ...change }, platform);

const APP = '@SpringBootApplication\nclass App {}';
const dependency = (artifactId: string, scope = 'compile') =>
  `<dependency><groupId>x</groupId><artifactId>${artifactId}</artifactId><scope>${scope}</scope></dependency>`;
/** Several modules: shop and stock are applications, common is a library. */
const modules: FileMap = new Map([
  [
    'pom.xml',
    `<project><artifactId>all</artifactId>
      <parent><artifactId>spring-boot-starter-parent</artifactId><version>3.5.9</version><relativePath/></parent>
      <properties><java.version>\${jdk}</java.version><jdk>17</jdk></properties>
      <modules><module>apps/Shop_Front</module><module>apps/stock</module><module>common</module></modules>
      <build><plugins><plugin><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build>
    </project>`,
  ],
  [
    'common/pom.xml',
    `<project><artifactId>common</artifactId>
      <dependencies>${dependency('spring-boot-starter-actuator')}${dependency(
      'postgresql',
      'test',
    )}</dependencies></project>`,
  ],
  [
    'apps/Shop_Front/pom.xml',
    `<project><artifactId>front</artifactId>
      <parent><artifactId>all</artifactId><relativePath>../..</relativePath></parent>
      <dependencies>${dependency('common')}${dependency(
      'postgresql',
    )}</dependencies></project>`,
  ],
  ['apps/Shop_Front/src/main/java/App.java', APP],
  [
    'apps/Shop_Front/src/main/resources/application.yml',
    'server:\n  port: ${PORT:9000}\n  servlet: { context-path: /shop }\n---\nserver: { port: 1 }\n',
  ],
  [
    'apps/stock/pom.xml',
    `<project><artifactId>stock</artifactId>
      <parent><artifactId>all</artifactId><relativePath>../../pom.xml</relativePath></parent>
      <dependencies>${dependency('mysql-connector-j')}${dependency(
      'spring-boot-starter-security',
    )}</dependencies></project>`,
  ],
  ['apps/stock/src/main/kotlin/App.kt', APP],
  ['common/src/test/resources/demo/pom.xml', '<project/>'],
]);

describe('inspectProject', () => {
  it('finds an application and suggests a golden path', () => {
    const found = inspectProject(oldShop, platform);
    expect(found).toMatchObject({
      javaVersion: 11,
      springBoot: '2.7.18',
      services: [{ path: '.', name: 'app', database: false, port: 9090 }],
    });
    expect(found.existing.map(e => [e.title, e.paths])).toEqual([
      ['Dockerfile', ['Dockerfile']],
      ['Build files', ['Jenkinsfile']],
      ['Docker Compose files', ['docker-compose.yml']],
    ]);
    expect(found.goldenPaths.map(g => g.fits.architecture)).toEqual([
      'monolith',
      'microservices',
    ]);
    // Consul would need Java code from the platform.
    const [, kubernetes] = found.goldenPaths;
    const choices = Object.fromEntries(
      kubernetes.options.map(o => [o.name, o.allowed]),
    );
    expect(choices).toMatchObject({
      discovery: ['none'],
      monitoring: ['none', 'basic', 'full'],
    });
    expect(kubernetes.canAddDatabases).toBe(true);
  });

  it('suggests Kubernetes when the project already uses it', () => {
    const files = new Map(oldShop).set('k8s/shop.yaml', 'kind: Deployment\n');
    const { goldenPaths } = inspectProject(files, platform);
    expect(goldenPaths[0].fits.target).toBe('kubernetes');
  });

  it('understands several modules', () => {
    const found = inspectProject(modules, platform);
    expect(found.javaVersion).toBe(17);
    expect(found.springBoot).toBe('3.5.9');
    expect(found.services).toEqual([
      {
        path: 'apps/Shop_Front',
        name: 'shop-front',
        database: true,
        port: 9000,
      },
      { path: 'apps/stock', name: 'stock', database: false, port: 8080 },
    ]);
    expect(found.goldenPaths.map(g => g.fits.target)).toEqual(['kubernetes']);
  });

  it.each([
    ['uses Gradle', [['build.gradle.kts', '']]],
    ['no class with @SpringBootApplication', [['pom.xml', '<project/>']]],
    ['Only Java projects with Maven', [['package.json', '{}']]],
    ['Use "Change project"', [...oldShop, ['idp.yaml', '']]],
  ])('explains: %s', (text, files) => {
    expect(() =>
      inspectProject(new Map(files as [string, string][]), platform),
    ).toThrow(text);
  });

  it('suggests no database when PostgreSQL is only one of the choices', () => {
    const files = new Map(oldShop).set(
      'pom.xml',
      oldShop
        .get('pom.xml')!
        .replace(
          '<dependencies>',
          `<dependencies>${dependency('postgresql')}${dependency('h2')}`,
        ),
    );
    expect(inspectProject(files, platform).services[0].database).toBe(false);
  });

  it('survives files that are not valid', () => {
    const files = new Map(oldShop)
      .set('broken/pom.xml', '<project><')
      .set('src/main/resources/application.yml', 'a: [');
    expect(inspectProject(files, platform).services).toHaveLength(1);
  });
});

describe('adoptProject', () => {
  it('creates exactly the expected example files', () => {
    const { files, problems, byHand } = adopt(oldShop);
    const created = Object.fromEntries(
      files.filter(f => f.path !== LOCK_FILE).map(f => [f.path, f.content]),
    );
    const expected = readFolder(path.join(root, 'examples/old-shop/expected'));
    expect(created).toEqual(Object.fromEntries(expected));
    expect(problems).toEqual([]);
    expect(byHand).toEqual([]);
  });

  it.each([
    ['Kubernetes', adoption],
    ['a VM', onVm],
    ['full monitoring', { ...adoption, options: { monitoring: 'full' } }],
  ])('only adds files, for %s', (_, choice) => {
    const { files, result, problems } = adoptProject(oldShop, choice, platform);
    expect(problems).toEqual([]);
    expect(new Set(files.map(f => f.action))).toEqual(new Set(['add']));
    for (const [name, text] of oldShop) expect(result.get(name)).toBe(text);
    // No code of the platform, and nothing that would build it.
    expect(files.filter(f => /\.(java|xml)$/.test(f.path))).toEqual([]);
  });

  it('uses the port of the project on a VM', () => {
    const { result } = adoptProject(oldShop, onVm, platform);
    expect(result.get('deploy/vm/compose.yaml')).toContain(':9090:8080');
  });

  it('says what to add to the code', () => {
    const { todo, notes } = adopt(oldShop);
    expect(todo).toEqual([
      expect.objectContaining({
        title:
          'app: add spring-boot-starter-actuator and micrometer-registry-prometheus',
        file: 'pom.xml',
        snippet: expect.stringContaining('<scope>runtime</scope>'),
      }),
    ]);
    expect(notes!.join()).toContain('written for Java 11');

    const pom = oldShop.get('pom.xml')!;
    const ready = new Map(oldShop).set(
      'pom.xml',
      pom.replace('<dependencies>', `<dependencies>${todo![0].snippet}`),
    );
    expect(adopt(ready).todo).toEqual([]);
    expect(
      adopt(oldShop, { options: { monitoring: 'none' } }).todo![0].title,
    ).toBe('app: add spring-boot-starter-actuator');
  });

  it('builds the right modules and gives fitting advice', () => {
    const { result, todo, notes, problems } = adopt(modules, {
      services: [
        { path: 'apps/Shop_Front', name: 'front', database: true },
        { path: 'apps/stock', name: 'stock' },
      ],
    });
    expect(result.get('services/front/Dockerfile')).toContain(
      '-f . -pl apps/Shop_Front -am package',
    );
    expect(result.get('services/front/Dockerfile')).toContain(
      'apps/Shop_Front/target/*.jar',
    );
    expect(result.get('deploy/k8s/base/front.yaml')).toContain(
      'SPRING_DATASOURCE_URL',
    );
    const titles = todo!.map(t => t.title).join('\n');
    // "front" gets the actuator from the module "common".
    expect(titles).toContain('front: add micrometer-registry-prometheus');
    expect(titles).toContain('not at /shop/actuator');
    expect(titles).toContain('stock: let Spring Security allow');
    expect(notes!.join()).toContain('stock can use MySQL');
    // Passwords need the certificate of the cluster, which this test has not.
    expect(problems.every(p => /password/i.test(p))).toBe(true);
  });

  it('keeps a file with the same name, and shows the difference', () => {
    const files = new Map(oldShop).set(
      'catalog-info.yaml',
      'kind: Component\n',
    );
    const { byHand, result } = adopt(files);
    expect(result.get('catalog-info.yaml')).toBe('kind: Component\n');
    expect(byHand).toEqual([
      {
        path: 'catalog-info.yaml',
        reason: 'existing',
        diff: expect.stringContaining('+  name: old-shop-app'),
      },
    ]);
  });

  it('adds no second file that differs only in capital letters', () => {
    const files = new Map(oldShop).set('readme.md', '# Ours');
    files.delete('README.md');
    expect(adopt(files).result.has('README.md')).toBe(false);
  });

  it.each([
    '.github/workflows/idp-build.yaml',
    'deploy/k8s/base/kustomization.yaml',
    'deploy/k8s/images/kustomization.yaml',
    'score/app.yaml',
  ])('never replaces %s', name => {
    expect(() => adopt(new Map(oldShop).set(name, 'ours: 1\n'))).toThrow(
      `${name} exists already`,
    );
  });

  it('chooses a Java version that can build the code', () => {
    const java = (version: string) =>
      new Map(oldShop).set(
        'pom.xml',
        oldShop.get('pom.xml')!.replace('>11<', `>${version}<`),
      );
    expect(adopt(java('1.8')).result.get('idp.yaml')).not.toContain('settings');
    expect(adopt(java('24')).result.get('services/app/Dockerfile')).toContain(
      'temurin-25',
    );
    expect(() => adopt(java('26'))).toThrow(
      'the company allows only 21 and 25',
    );
  });

  it('refuses a choice that was not offered', () => {
    expect(() => adopt(oldShop, { options: { discovery: 'consul' } })).toThrow(
      'cannot be combined',
    );
    expect(() =>
      adopt(oldShop, { goldenPath: 'nodejs-microservices-kubernetes@1.0.0' }),
    ).toThrow('cannot use existing code yet');
    expect(() =>
      adopt(oldShop, { services: [{ path: '../x', name: 'app' }] }),
    ).toThrow('no application in "../x"');
  });
});

describe('after it joined', () => {
  const { result } = adopt(oldShop);

  it('can be changed like every other project', () => {
    const current = currentProject(result, platform);
    expect(current.canAddServices).toBe(false);
    expect(current.options.find(o => o.name === 'discovery')?.allowed).toEqual([
      'none',
    ]);
    const changed = changeProject(
      result,
      { options: { monitoring: 'full' } },
      platform,
    );
    expect(changed.problems).toEqual([]);
    expect(changed.byHand).toEqual([]);
  });

  it('gives the gate every file that it checks, and not the rest', () => {
    for (const name of ['old-shop', 'online-orders', 'billing', 'help-desk']) {
      const files: FileMap =
        name === 'old-shop'
          ? result
          : new Map([
              ...readFolder(path.join(root, `examples/${name}/expected`)),
              ...readFolder(path.join(root, `examples/${name}/input`)),
            ]);
      const entries = [...files.keys()].map(p => ({ path: p, mode: '100644' }));
      const selected = selectFiles(entries).map(e => e.path);
      const seen = new Map(selected.map(p => [p, files.get(p)!]));
      const generated = render(resolveProject(seen, platform), platform);
      const checked = generated
        .filter(f => ['protected', 'recorded'].includes(f.mode))
        .map(f => f.path);
      expect(selected).toEqual(expect.arrayContaining(checked));
      expect(checkProject(seen, platform)).toEqual(
        checkProject(files, platform),
      );
      expect(selected).not.toContain('pom.xml');
    }
  });

  it('says where the code of each service is', () => {
    const edit = (from: string, to: string) =>
      new Map(result).set(
        'idp.yaml',
        result.get('idp.yaml')!.replace(from, to),
      );
    expect(
      checkProject(
        edit('  app:\n    folder', '  web:\n    folder'),
        platform,
      ).join(),
    ).toContain('does not say where the code of "app" is');
    expect(
      checkProject(edit('folder: .', 'folder: ../other'), platform).join(),
    ).toContain('existingCode');
  });
});
