import { IdpError, throwIfAny } from './errors';
import { GoldenPath, Module, Platform } from './types';

/**
 * Golden path modules first, then the ones that options or company standards
 * add, by name. The order is always the same, so the result is too.
 * A module's conditions can also use "target", for example for monitoring.
 * Existing code needs a module that takes the place of the one that creates code.
 */
export function selectModules(
  goldenPath: GoldenPath,
  options: Record<string, string>,
  platform: Platform,
  existingCode = false,
): Module[] {
  const others = [...platform.modules.values()].sort((a, b) =>
    a.metadata.name < b.metadata.name ? -1 : 1,
  );
  const replacement = (name: string) =>
    others.find(m => m.replaces === name)?.metadata.name;
  if (existingCode && !goldenPath.modules.some(replacement)) {
    throw new IdpError([
      `${goldenPath.metadata.name} cannot use existing code yet`,
    ]);
  }
  const selected = new Set(
    goldenPath.modules.map(name => (existingCode && replacement(name)) || name),
  );
  const problems: string[] = [];
  const facts: Record<string, string> = {
    ...options,
    target: goldenPath.fits.target,
  };

  for (const m of others) {
    const conditions = Object.entries(m.appliesWhen ?? {});
    if (
      conditions.length &&
      conditions.every(([option, values]) => values.includes(facts[option]))
    ) {
      selected.add(m.metadata.name);
    }
  }

  const get = (name: string) => platform.modules.get(name)!;
  const available = new Set(selected);
  for (const name of selected) {
    const { replaces } = get(name);
    if (replaces) available.add(replaces);
  }
  for (const item of platform.standards.required) {
    if ([...selected].some(name => get(name).provides?.includes(item)))
      continue;
    // Modules without appliesWhen can be added for a company standard.
    const provider = others.find(
      m => !m.appliesWhen && m.provides?.includes(item) && fits(m, selected),
    );
    if (provider) selected.add(provider.metadata.name);
    else {
      problems.push(
        `the company standards require "${item}", but no module can add it here`,
      );
    }
  }

  for (const name of selected) {
    for (const other of get(name).requires ?? []) {
      if (!selected.has(other) && !available.has(other)) {
        problems.push(`module "${name}" needs module "${other}"`);
      }
    }
    for (const other of get(name).conflicts ?? []) {
      if (selected.has(other)) {
        problems.push(`modules "${name}" and "${other}" cannot be combined`);
      }
    }
  }
  throwIfAny(problems);
  return [...selected].map(get);
}

function fits(m: Module, selected: Set<string>) {
  return (
    (m.requires ?? []).every(name => selected.has(name)) &&
    !(m.conflicts ?? []).some(name => selected.has(name))
  );
}
