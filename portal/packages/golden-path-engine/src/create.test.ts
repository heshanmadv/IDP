import fs from 'fs';
import nunjucks from 'nunjucks';
import path from 'path';
import { parse } from 'yaml';
import {
  checkProject,
  createProject,
  GoldenPath,
  loadPlatform,
  NewProject,
  Platform,
  previewProject,
  readFolder,
  readLock,
  resolveProject,
} from '.';

const repository = path.resolve(__dirname, '../../../..');
const platform = loadPlatform(
  readFolder(path.join(repository, 'platform')),
  'c'.repeat(40),
);

const shop: NewProject = {
  name: 'web-shop',
  description: 'Sells: "everything" # really',
  owner: 'team-orders',
  requirements: { language: 'java', architecture: 'microservices' },
  options: { discovery: 'consul', monitoring: undefined },
  services: [{ name: 'cart' }, { name: 'stock', database: true }],
};
const invoices: NewProject = {
  name: 'invoices',
  owner: 'team-billing',
  requirements: { language: 'java', architecture: 'monolith' },
  options: {},
  services: [{ name: 'app', port: 18101 }],
};

const helpDesk: NewProject = {
  name: 'help-desk',
  owner: 'team-orders',
  requirements: { language: 'nodejs', architecture: 'microservices' },
  options: {},
  services: [{ name: 'tickets' }],
};

describe('createProject', () => {
  it('creates a complete project on Kubernetes', () => {
    const files = createProject(shop, platform);
    expect(checkProject(files, platform)).toEqual([]);

    const resolved = resolveProject(files, platform);
    expect(resolved.project.description).toBe(shop.description);
    expect(resolved.options).toEqual({
      registry: 'ghcr',
      discovery: 'consul',
      database: 'postgres',
      monitoring: 'basic',
    });
    expect(resolved.services.map(s => s.database)).toEqual([false, true]);
    expect([...files.keys()]).toEqual(
      expect.arrayContaining([
        '.github/workflows/idp-build.yaml',
        'services/cart/src/main/java/com/example/webshop/cart/Application.java',
        'deploy/k8s/database/stock-password.yaml',
      ]),
    );
    expect(readLock(files)?.platformCommit).toBe(platform.commit);
  });

  it('chooses the VM for a monolith', () => {
    const files = createProject(invoices, platform);
    const resolved = resolveProject(files, platform);
    expect(resolved.goldenPath.name).toBe('java-monolith-vm');
    expect(resolved.requirements.target).toBe('vm');
    expect(resolved.services[0].port).toBe(18101);
  });

  it('creates a Node.js project, which needs less memory', () => {
    const files = createProject(helpDesk, platform);
    expect(checkProject(files, platform)).toEqual([]);
    const resolved = resolveProject(files, platform);
    expect(resolved.goldenPath.name).toBe('nodejs-microservices-kubernetes');
    expect(resolved.services[0].resources.limits.memory).toBe('256Mi');
    expect(files.get('catalog-info.yaml')).toContain('tags: [nodejs,');
  });

  it('says what Node.js does not have yet', () => {
    const services = [{ name: 'tickets', database: true }];
    expect(() => createProject({ ...helpDesk, services }, platform)).toThrow(
      'it has no option "database"',
    );
  });

  it.each([
    [{ requirements: { ...shop.requirements, target: 'vm' } }, 'fits'],
    [{ options: { registry: 'nexus' } }, 'you asked for nexus'],
    [{ name: '../secrets' }, 'metadata.name'],
    [{ owner: 'Team Orders' }, 'metadata.owner'],
    [{ services: [{ name: 'a' }] }, 'services'],
    [{ goldenPath: 'java-monolith-vm@1.0.0' }, 'does not fit'],
    [{ goldenPath: 'java-microservices-kubernetes@0.0.1' }, 'was changed'],
  ])('refuses %j', (change, message) => {
    expect(() => createProject({ ...shop, ...change }, platform)).toThrow(
      message,
    );
  });
});

describe('previewProject', () => {
  it.each([
    ['Kubernetes', shop],
    ['Kubernetes with Node.js', helpDesk],
    ['a VM', invoices],
  ])('shows exactly the files that are created on %s', (_, project) => {
    const { recommended, offers } = previewProject(project, platform);
    expect(offers.map(o => o.id)).toEqual([recommended]);
    const created = createProject(
      { ...project, goldenPath: recommended },
      platform,
    );
    expect(offers[0].files.map(f => [f.path, f.content])).toEqual(
      [...created.keys()]
        .sort()
        .map(file => [
          file,
          file.endsWith('-password.yaml') ? undefined : created.get(file),
        ]),
    );
  });

  it('explains the golden path', () => {
    const [offer] = previewProject(shop, platform).offers;
    expect(offer.changes.map(c => c.option)).toEqual(['discovery', 'database']);
    expect(offer.includes.map(m => m.name)).toEqual(
      expect.arrayContaining(['consul', 'postgres', 'image-scan']),
    );
    expect(offer.required).toContain('image-scan');
    expect(offer.memory).toBe(512 + 512 + 256);

    const ownerOf = (file: string) =>
      offer.files.find(f => f.path === file)?.owner;
    expect(ownerOf('idp.yaml')).toBe('team');
    expect(ownerOf('services/cart/pom.xml')).toBe('team');
    expect(ownerOf('services/cart/Dockerfile')).toBe('shared');
    expect(ownerOf('.github/workflows/idp-build.yaml')).toBe('platform');
    expect(ownerOf('deploy/k8s/database/stock-password.yaml')).toBe('platform');
  });

  it('says why the others do not fit', () => {
    const { offers, notSuitable } = previewProject(
      { ...shop, options: { registry: 'nexus' } },
      platform,
    );
    expect(offers).toEqual([]);
    expect(notSuitable[0].reasons.join()).toContain('you asked for nexus');
    expect(previewProject(shop, platform).notSuitable).toContainEqual(
      expect.objectContaining({
        title: 'Java monolith on a VM',
        reasons: expect.arrayContaining([
          'architecture is monolith, you asked for microservices',
        ]),
      }),
    );
  });

  it('names only the real problem', () => {
    const services = [{ name: 'switch', database: true }];
    expect(() => previewProject({ ...shop, services }, platform)).toThrow(
      /^score\/switch.yaml: "switch" is a reserved word in Java$/,
    );
  });

  it('lets the developer decide when two fit equally well', () => {
    const [first] = platform.goldenPaths.values();
    const twin: GoldenPath = {
      ...first,
      metadata: { ...first.metadata, name: 'twin' },
    };
    const both: Platform = {
      ...platform,
      goldenPaths: new Map([...platform.goldenPaths, ['twin', twin]]),
    };
    const project = first.fits.target === 'vm' ? invoices : shop;
    const { recommended, offers } = previewProject(project, both);
    expect(recommended).toBeUndefined();
    expect(offers).toHaveLength(2);
    expect(() => createProject(project, both)).toThrow('You decide');
    const files = createProject({ ...project, goldenPath: offers[1].id }, both);
    expect(files.get('idp.yaml')).toContain(offers[1].id);
  });
});

/** The form is a plain file, so it cannot read the golden paths itself. */
describe('the form in the portal', () => {
  const template = parse(
    fs.readFileSync(
      path.join(repository, 'templates/adaptive-project/template.yaml'),
      'utf8',
    ),
  );
  const pages: any[] = template.spec.parameters;
  const needs = pages.find(page => page.properties.architecture).properties;
  /** The pages with options that a developer sees after these needs. */
  const optionsOf = (parameters: GoldenPath['fits']) =>
    pages.filter(
      ({ when }) =>
        when && nunjucks.renderString(when.slice(1), { parameters }) === 'true',
    );

  it('has a page for each golden path', () => {
    const fits = [...platform.goldenPaths.values()].map(g => g.fits);
    expect(needs.language.enum).toEqual([
      ...new Set(fits.map(f => f.language)),
    ]);
    expect(new Set(needs.architecture.enum)).toEqual(
      new Set(fits.map(f => f.architecture)),
    );
    for (const wanted of fits) {
      expect(optionsOf(wanted)).toHaveLength(1);
    }
  });

  it('offers exactly the options of each golden path', () => {
    for (const { metadata, fits, options } of platform.goldenPaths.values()) {
      const [{ properties }] = optionsOf(fits);
      const offered = Object.fromEntries(
        Object.keys(options)
          // A database is chosen for each service.
          .filter(name => name !== 'database')
          .map(name => [
            name,
            {
              default: properties[name]?.default,
              allowed: properties[name]?.enum,
            },
          ]),
      );
      const { database, ...expected } = options;
      expect({ [metadata.name]: offered }).toEqual({
        [metadata.name]: expected,
      });
      expect(Boolean(properties.services?.items.properties.database)).toBe(
        Boolean(database),
      );
    }
  });
});
