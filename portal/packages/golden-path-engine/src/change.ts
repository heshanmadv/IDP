import { createTwoFilesPatch } from 'diff';
import { parseDocument, stringify } from 'yaml';
import { checkProject } from './check';
import { offeredOptions, Todo } from './adopt';
import { NewProject, workload } from './create';
import { IdpError } from './errors';
import {
  createLock,
  hash,
  LOCK_FILE,
  readLock,
  sameText,
  writeLock,
} from './lock';
import { planChanges, planRemovals } from './plan';
import { memoryOf } from './preview';
import { goldenPathId } from './recommend';
import { render } from './render';
import { resolveProject } from './resolve';
import { createPasswords } from './secrets';
import { FileMap, GeneratedFile, Platform, ResolvedProject } from './types';

/** The choices of an existing project, and what else its golden path offers. */
export interface CurrentProject {
  name: string;
  goldenPath: { id: string; title: string };
  /** Without "database": that is chosen for each service. */
  options: { name: string; value: string; allowed: string[] }[];
  services: { name: string; database: boolean }[];
  canAddServices: boolean;
  canAddDatabases: boolean;
  /** Only for a project on a VM, where the port must be free. */
  port?: number;
}

/** Only what should become different. */
export interface ProjectChange {
  options?: Record<string, string>;
  newServices?: NewProject['services'];
  /** Existing services that get a database. */
  newDatabases?: string[];
  port?: number;
}

export interface ChangedFile {
  path: string;
  /** restore: a protected file that the team had edited or deleted. */
  action: 'add' | 'update' | 'remove' | 'restore';
  /** The new file. Missing for passwords and removed files. */
  content?: string;
  /** Only for update and restore. */
  diff?: string;
}

/** A file that belongs to the team now, so the platform does not touch it. */
export interface ByHand {
  path: string;
  /** existing: it was there before the project joined the platform. */
  reason: 'edited' | 'deleted' | 'not-needed' | 'existing';
  /** What the platform would have changed in its own version of the file. */
  diff?: string;
}

export interface ChangeResult {
  /** The same change of the same files always has the same id. */
  id: string;
  summary: string[];
  files: ChangedFile[];
  byHand: ByHand[];
  /** Only for a project that joins: what the team must do before it merges. */
  todo?: Todo[];
  notes?: string[];
  /** Company rules that the result breaks. It would not be deployed. */
  problems: string[];
  /** The most memory that the project may use, in MiB. */
  memory: { before: number; after: number };
}

export function currentProject(
  files: FileMap,
  platform: Platform,
): CurrentProject {
  const resolved = resolveProject(files, platform);
  const goldenPath = platform.goldenPaths.get(resolved.goldenPath.name)!;
  const { architecture, target } = resolved.requirements;
  const ownCode = resolved.services.some(s => s.code);
  const offered = ownCode
    ? offeredOptions(goldenPath, platform) ?? []
    : Object.entries(goldenPath.options).map(([name, { allowed }]) => ({
        name,
        allowed,
      }));
  return {
    name: resolved.project.name,
    goldenPath: {
      id: goldenPathId(goldenPath),
      title: goldenPath.metadata.title,
    },
    options: offered
      .filter(({ name }) => name !== 'database')
      .map(({ name, allowed }) => ({
        name,
        value: resolved.options[name],
        allowed,
      })),
    services: resolved.services.map(({ name, database }) => ({
      name,
      database,
    })),
    // Its code must exist first, so that is a change by hand.
    canAddServices: architecture !== 'monolith' && !ownCode,
    canAddDatabases: Boolean(goldenPath.options.database),
    port: target === 'vm' ? resolved.services[0].port : undefined,
  };
}

/**
 * Applies new choices to an existing project. Only idp.yaml and score/ say what
 * a project wants, so these change first, and the rest follows from them.
 * The result has every file of the project.
 */
export function changeProject(
  existing: FileMap,
  change: ProjectChange,
  platform: Platform,
): ChangeResult & { result: FileMap } {
  const before = resolveProject(existing, platform);
  const { files: wanted, summary } = applyChoices(
    existing,
    change,
    before,
    platform,
  );
  const after = resolveProject(wanted, platform);
  const oldFiles = render(before, platform);
  const newFiles = render(after, platform);

  const { result, restored, byHand } = replaceFiles(wanted, newFiles, oldFiles);
  const finished = finish(
    existing,
    result,
    after,
    newFiles,
    platform,
    restored,
  );
  return {
    ...finished,
    summary,
    byHand,
    memory: { ...finished.memory, before: memoryOf(before, oldFiles) },
    result,
  };
}

/**
 * Puts the new files into a project, but never over an edit of the team.
 * "oldFiles" is what the platform made before, when that is known.
 */
export function replaceFiles(
  wanted: FileMap,
  newFiles: GeneratedFile[],
  oldFiles?: GeneratedFile[],
) {
  const recorded = readLock(wanted)?.files ?? {};
  const result: FileMap = new Map(wanted);
  const restored = new Set<string>();
  const byHand: ByHand[] = [];
  for (const { file, action } of planChanges(wanted, newFiles)) {
    const { path, content, mode } = file;
    if (action === 'keep-edited' || action === 'keep-deleted') {
      const old = oldFiles?.find(f => f.path === path)?.content;
      if (mode === 'once') {
        // The team did not delete a file that it never had.
        if (oldFiles && old === undefined) result.set(path, content);
        continue;
      }
      const known = recorded[path];
      // Nothing to do by hand when the platform's own version is the same.
      if (known === hash(content)) continue;
      const base = old !== undefined && hash(old) === known ? old : undefined;
      let reason: ByHand['reason'] = 'existing';
      if (known) reason = action === 'keep-edited' ? 'edited' : 'deleted';
      byHand.push({
        path,
        reason,
        diff: diff(path, base ?? wanted.get(path) ?? '', content),
      });
    } else if (action !== 'unchanged') {
      result.set(path, content);
      if (action === 'restore') restored.add(path);
    }
  }
  for (const { path, edited } of planRemovals(wanted, newFiles)) {
    if (edited) byHand.push({ path, reason: 'not-needed' });
    else result.delete(path);
  }
  return { result, restored, byHand };
}

/** Adds the passwords and idp.lock to the result, and compares it. */
export function finish(
  existing: FileMap,
  result: FileMap,
  after: ResolvedProject,
  newFiles: GeneratedFile[],
  platform: Platform,
  restored = new Set<string>(),
) {
  const passwords = createPasswords(after, result, platform);
  for (const [path, content] of passwords) result.set(path, content);
  result.set(LOCK_FILE, writeLock(createLock(after, newFiles, platform)));

  const files = compareFiles(existing, result).map(file => ({
    ...file,
    action: restored.has(file.path) ? ('restore' as const) : file.action,
    content: passwords.has(file.path) ? undefined : file.content,
  }));
  return {
    // The lock has the platform commit, which also changes for other reasons.
    id: hash(JSON.stringify(files.filter(f => f.path !== LOCK_FILE))),
    files,
    problems: checkProject(result, platform),
    memory: { before: 0, after: memoryOf(after, newFiles) },
  };
}

type YamlChange = [key: (string | number)[], value: unknown];

/** Keeps the comments and the order of the team. */
export function editYaml(text: string, changes: YamlChange[]) {
  const document = parseDocument(text);
  for (const [key, value] of changes) {
    document.setIn(key, document.createNode(value));
  }
  const changed = document.toString({ lineWidth: 0 });
  // The library writes "[ a, b ]". Most people write "[a, b]".
  return text.includes('[ ')
    ? changed
    : changed.replace(/\[ ([\w, -]*) \]/g, '[$1]');
}

function applyChoices(
  existing: FileMap,
  { options = {}, newServices = [], newDatabases = [], port }: ProjectChange,
  current: ResolvedProject,
  platform: Platform,
) {
  const files: FileMap = new Map(existing);
  const summary: string[] = [];
  const edit = (path: string, changes: YamlChange[]) =>
    files.set(path, editYaml(files.get(path)!, changes));

  const wanted: [string[], string][] = [];
  for (const [name, value] of Object.entries(options)) {
    if (value === current.options[name]) continue;
    wanted.push([['options', name], value]);
    summary.push(`${name}: ${current.options[name] ?? 'none'} -> ${value}`);
  }

  for (const name of new Set(newDatabases)) {
    const service = current.services.find(s => s.name === name);
    if (!service) throw new IdpError([`there is no service "${name}"`]);
    if (service.database) continue;
    edit(`score/${name}.yaml`, [[['resources', 'db'], { type: 'postgres' }]]);
    summary.push(`database for ${name}`);
  }

  const names = current.services.map(s => s.name);
  for (const service of newServices) {
    if (names.includes(service.name)) {
      throw new IdpError([`there is already a service "${service.name}"`]);
    }
    names.push(service.name);
    files.set(
      `score/${service.name}.yaml`,
      stringify(workload(service, current.values)),
    );
    summary.push(
      `new service ${service.name}${
        service.database ? ' with a database' : ''
      }`,
    );
  }

  const offersDatabase = platform.goldenPaths.get(current.goldenPath.name)!
    .options.database;
  if (
    offersDatabase &&
    current.options.database === 'none' &&
    (newDatabases.length || newServices.some(s => s.database))
  ) {
    wanted.push([['options', 'database'], 'postgres']);
  }

  const [service] = current.services;
  if (port && port !== service.port) {
    const path = `score/${service.name}.yaml`;
    const [key] = Object.keys(
      parseDocument(files.get(path)!).toJS().service.ports,
    );
    edit(path, [[['service', 'ports', key, 'port'], port]]);
    summary.push(`port: ${service.port} -> ${port}`);
  }

  if (!summary.length) throw new IdpError(['nothing is different yet']);
  const added = names
    .slice(current.services.length)
    .map(
      (name, i): YamlChange => [
        ['services', current.services.length + i],
        name,
      ],
    );
  if (wanted.length || added.length) edit('idp.yaml', [...wanted, ...added]);
  return { files, summary };
}

function compareFiles(before: FileMap, after: FileMap): ChangedFile[] {
  return [...new Set([...before.keys(), ...after.keys()])]
    .sort()
    .flatMap((path): ChangedFile[] => {
      const old = before.get(path);
      const content = after.get(path);
      if (content === undefined) return [{ path, action: 'remove' }];
      if (old === undefined) return [{ path, action: 'add', content }];
      if (sameText(old, content)) return [];
      return [
        { path, action: 'update', content, diff: diff(path, old, content) },
      ];
    });
}

export function diff(path: string, before: string, after: string) {
  const patch = createTwoFilesPatch(path, path, before, after);
  // Without the header, which only repeats the name.
  return patch.slice(patch.indexOf('@@'));
}
