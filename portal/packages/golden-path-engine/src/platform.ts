import { IdpError, throwIfAny } from './errors';
import { parseChecked } from './schema';
import { FileMap, GoldenPath, Module, Platform, Standards } from './types';

/** Reads the platform folder and refuses data that cannot work. */
export function loadPlatform(files: FileMap, commit: string): Platform {
  const problems: string[] = [];
  const schema = (name: string): object => {
    const text = files.get(`schema/${name}.json`);
    if (!text) throw new IdpError([`schema/${name}.json: file is missing`]);
    return JSON.parse(text);
  };
  const read = <T extends { metadata: { name: string } }>(
    pattern: RegExp,
    schemaName: string,
  ) => {
    const found = new Map<string, T>();
    for (const path of [...files.keys()].sort()) {
      const name = pattern.exec(path)?.[1];
      if (!name) continue;
      const item = parseChecked<T>(files, path, schema(schemaName));
      if (item.metadata.name !== name) {
        problems.push(`${path}: metadata.name must be "${name}"`);
      }
      found.set(name, item);
    }
    return found;
  };

  const goldenPaths = read<GoldenPath>(
    /^golden-paths\/([^/]+)\.yaml$/,
    'golden-path',
  );
  const modules = read<Module>(/^modules\/([^/]+)\/module\.yaml$/, 'module');
  const standards = parseChecked<Standards>(
    files,
    'standards/company.yaml',
    schema('standards'),
  );
  const templates: FileMap = new Map(
    [...files].filter(([path]) => /^modules\/[^/]+\/templates\//.test(path)),
  );

  const allModules = [...modules.values()];
  const slots = new Set(allModules.flatMap(m => Object.keys(m.slots ?? {})));
  for (const m of allModules) {
    const where = `modules/${m.metadata.name}/module.yaml`;
    for (const other of [...(m.requires ?? [])]) {
      if (!modules.has(other)) {
        problems.push(`${where}: requires unknown module "${other}"`);
      }
    }
    for (const slot of Object.keys(m.contributes ?? {})) {
      if (!slots.has(slot)) problems.push(`${where}: unknown slot "${slot}"`);
    }
    for (const file of m.files ?? []) {
      if (!templates.has(templatePath(m, file.template))) {
        problems.push(`${where}: template "${file.template}" is missing`);
      }
    }
  }
  for (const item of standards.required) {
    if (!allModules.some(m => m.provides?.includes(item))) {
      problems.push(`standards/company.yaml: no module provides "${item}"`);
    }
  }
  for (const gp of goldenPaths.values()) {
    const where = `golden-paths/${gp.metadata.name}.yaml`;
    for (const name of gp.modules) {
      if (!modules.has(name)) {
        problems.push(`${where}: unknown module "${name}"`);
      }
    }
    for (const [option, { default: value, allowed }] of Object.entries(
      gp.options,
    )) {
      if (!allowed.includes(value)) {
        problems.push(`${where}: default of "${option}" is not in "allowed"`);
      }
      // Never offer something that the platform cannot create.
      for (const v of allowed.filter(a => a !== 'none')) {
        const supports = ({ appliesWhen: when }: Module) =>
          when?.[option]?.includes(v) &&
          (when.target?.includes(gp.fits.target) ?? true);
        if (!allModules.some(supports)) {
          problems.push(`${where}: no module supports ${option} "${v}"`);
        }
      }
    }
  }
  throwIfAny(problems);

  return {
    commit,
    goldenPaths,
    modules,
    standards,
    templates,
    sealCertificate: files.get('cluster/sealed-secrets.pem'),
    scoreSchema: schema('score-v1b1'),
    projectSchema: schema('project'),
  };
}

export function templatePath(module: Module, template: string) {
  return `modules/${module.metadata.name}/templates/${template}`;
}
