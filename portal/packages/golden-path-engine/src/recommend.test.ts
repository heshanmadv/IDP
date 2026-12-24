import path from 'path';
import {
  describeRecommendation,
  GoldenPath,
  loadPlatform,
  Module,
  Platform,
  readFolder,
  recommend,
} from '.';

const real = loadPlatform(
  readFolder(path.resolve(__dirname, '../../../../platform')),
  'test',
);

const KUBERNETES = {
  language: 'java',
  architecture: 'microservices',
  target: 'kubernetes',
};
const VM = { language: 'java', architecture: 'monolith', target: 'vm' };

function goldenPath(
  name: string,
  fits: GoldenPath['fits'],
  options: GoldenPath['options'],
): GoldenPath {
  return {
    metadata: { name, version: '1.0.0', title: name, description: name },
    fits,
    modules: ['base'],
    options,
  };
}

function module(name: string, rest: Partial<Module> = {}): Module {
  return { metadata: { name, version: '1.0.0', description: name }, ...rest };
}

/** Invented data, so these tests stay the same when golden paths are added. */
function platformWith(...paths: GoldenPath[]): Platform {
  const modules = [
    module('base', { provides: ['image-scan', 'health-checks'] }),
    module('consul', { appliesWhen: { discovery: ['consul'] } }),
    module('jfrog', { appliesWhen: { registry: ['jfrog'] } }),
    module('istio', {
      appliesWhen: { mesh: ['istio'] },
      conflicts: ['consul'],
    }),
  ];
  return {
    ...real,
    goldenPaths: new Map(paths.map(p => [p.metadata.name, p])),
    modules: new Map(modules.map(m => [m.metadata.name, m])),
  };
}

const registry = { default: 'ghcr', allowed: ['ghcr', 'jfrog'] };
const discovery = { default: 'none', allowed: ['none', 'consul'] };
const mesh = { default: 'none', allowed: ['none', 'istio'] };
const micro = goldenPath('micro', KUBERNETES, { registry, discovery, mesh });
const mono = goldenPath('mono', VM, { registry });
const platform = platformWith(mono, micro);

const names = (list: { goldenPath: GoldenPath }[]) =>
  list.map(m => m.goldenPath.metadata.name);

describe('recommend', () => {
  it.each([
    [
      'Orders',
      KUBERNETES,
      { registry: 'jfrog', discovery: 'consul' },
      'micro',
      ['registry', 'discovery'],
    ],
    ['Payments', KUBERNETES, { registry: 'ghcr' }, 'micro', []],
    ['Billing', VM, {}, 'mono', []],
  ])('%s gets the right path', (_, requirements, options, name, changed) => {
    const { best } = recommend({ requirements, options }, platform);
    expect(names(best)).toEqual([name]);
    expect(best[0].changes.map(c => c.option)).toEqual(changed);
  });

  it('prefers the path that already has the wanted value as default', () => {
    const consul = goldenPath('z-consul', KUBERNETES, {
      registry,
      discovery: { ...discovery, default: 'consul' },
    });
    const { best, others } = recommend(
      { requirements: KUBERNETES, options: { discovery: 'consul' } },
      platformWith(micro, consul),
    );
    expect(names(best)).toEqual(['z-consul']);
    expect(names(others)).toEqual(['micro']);
  });

  it('shows both on a tie, always in the same order', () => {
    const twin = goldenPath('a-twin', KUBERNETES, { registry });
    const needs = { requirements: KUBERNETES, options: {} };
    for (const p of [platformWith(micro, twin), platformWith(twin, micro)]) {
      const answer = recommend(needs, p);
      expect(names(answer.best)).toEqual(['a-twin', 'micro']);
      expect(describeRecommendation(answer, p)).toContain('You decide');
    }
  });

  it('says exactly what is missing when nothing fits', () => {
    const answer = recommend(
      { requirements: KUBERNETES, options: { registry: 'nexus' } },
      platform,
    );
    expect(answer.best).toEqual([]);
    expect(names(answer.notSuitable)).toEqual(['micro', 'mono']);
    const text = describeRecommendation(answer, platform);
    expect(text).toContain('No golden path fits.');
    expect(text).toContain(
      'Closest: micro@1.0.0\n  registry can be ghcr or jfrog, you asked for nexus',
    );
    expect(text).toContain('Not suitable: mono@1.0.0');
  });

  it('accepts "none" for something that a path does not have', () => {
    const none = { requirements: VM, options: { discovery: 'none' } };
    expect(names(recommend(none, platform).best)).toEqual(['mono']);
    const consul = { requirements: VM, options: { discovery: 'consul' } };
    expect(recommend(consul, platform).notSuitable[0].reasons).toEqual([
      'it has no option "discovery", you asked for consul',
    ]);
  });

  it('never recommends options that cannot be combined', () => {
    const { best, notSuitable } = recommend(
      {
        requirements: KUBERNETES,
        options: { mesh: 'istio', discovery: 'consul' },
      },
      platform,
    );
    expect(best).toEqual([]);
    expect(notSuitable[0].reasons.join()).toContain('cannot be combined');
  });

  it('finds the real golden path', () => {
    const answer = recommend({ requirements: KUBERNETES, options: {} }, real);
    expect(names(answer.best)).toEqual(['java-microservices-kubernetes']);
    expect(describeRecommendation(answer, real)).toContain(
      'included  image-scan, health-checks',
    );
    const vm = recommend({ requirements: VM, options: {} }, real);
    expect(names(vm.best)).toEqual(['java-monolith-vm']);
    const full = { requirements: VM, options: { monitoring: 'full' } };
    expect(recommend(full, real).best).toEqual([]);
  });
});
