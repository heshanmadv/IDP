import fs from 'fs';
import nunjucks from 'nunjucks';
import path from 'path';
import { parse } from 'yaml';
import {
  checkProject,
  createProject,
  loadPlatform,
  NewProject,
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
  requirements: {
    language: 'java',
    architecture: 'microservices',
    target: 'kubernetes',
  },
  options: { discovery: 'consul', monitoring: undefined },
  services: [{ name: 'cart' }, { name: 'stock', database: true }],
};
const invoices: NewProject = {
  name: 'invoices',
  owner: 'team-billing',
  requirements: { language: 'java', architecture: 'monolith', target: 'vm' },
  options: {},
  services: [{ name: 'app', port: 18101 }],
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
    expect(resolved.services[0].port).toBe(18101);
  });

  it.each([
    [{ requirements: { ...shop.requirements, target: 'vm' } }, 'fits'],
    [{ options: { registry: 'nexus' } }, 'you asked for nexus'],
    [{ name: '../secrets' }, 'metadata.name'],
    [{ owner: 'Team Orders' }, 'metadata.owner'],
    [{ services: [{ name: 'a' }] }, 'services'],
  ])('refuses %j', (change, message) => {
    expect(() => createProject({ ...shop, ...change }, platform)).toThrow(
      message,
    );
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
  const needs = template.spec.parameters.find(
    (page: any) => page.properties.architecture,
  );
  const branches: any[] = needs.dependencies.architecture.oneOf;

  /** The first step works out where an architecture runs. */
  const targetOf = (architecture: string) =>
    new nunjucks.Environment(null, {
      tags: { variableStart: '${{', variableEnd: '}}' },
    }).renderString(template.spec.steps[0].input.target, {
      parameters: { architecture },
    });

  it('has a branch for each golden path', () => {
    const fits = [...platform.goldenPaths.values()].map(({ fits: f }) => f);
    expect(
      branches.map(({ properties: p }) => ({
        language: needs.properties.language.enum[0],
        architecture: p.architecture.const,
        target: targetOf(p.architecture.const),
      })),
    ).toEqual(expect.arrayContaining(fits));
    expect(branches).toHaveLength(fits.length);
  });

  it('offers exactly the options of each golden path', () => {
    for (const { metadata, fits, options } of platform.goldenPaths.values()) {
      const { properties } = branches.find(
        b => b.properties.architecture.const === fits.architecture,
      );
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
