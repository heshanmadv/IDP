import { ChangeResult, editYaml, finish, replaceFiles } from './change';
import { IdpError } from './errors';
import { hash, LOCK_FILE, readLock } from './lock';
import { memoryOf } from './preview';
import { goldenPathId } from './recommend';
import { render } from './render';
import { resolveProject } from './resolve';
import { parseChecked } from './schema';
import { FileMap, Platform, Project, ResolvedProject } from './types';

export interface UpdateResult extends ChangeResult {
  /** False when the project already follows the current platform. */
  needed: boolean;
}

/**
 * Brings a project to the current golden path and company standards. What the
 * team chose stays. "previous" is the platform that made its files: with it, the
 * answer says which settings are different, and shows only the platform's part of
 * a change in an edited file.
 */
export function updateProject(
  existing: FileMap,
  platform: Platform,
  previous?: Platform,
): UpdateResult & { result: FileMap } {
  const { files: wanted, summary } = useCurrentVersions(existing, platform);
  const before = previous && resolveOld(existing, previous);
  const after = resolveProject(wanted, platform);
  const newFiles = render(after, platform);
  const { result, restored, byHand } = replaceFiles(
    wanted,
    newFiles,
    before?.files,
  );
  const finished = finish(
    existing,
    result,
    after,
    newFiles,
    platform,
    restored,
  );

  summary.push(...differentModules(existing, after));
  if (before) {
    summary.push(...differentSettings(before.resolved, after, platform));
  }
  if (!summary.length) summary.push('newer files of the platform');
  const { files, memory } = finished;
  return {
    ...finished,
    // A project can also have only something to do by hand. Short, because the
    // form shows it.
    id: hash(finished.id + JSON.stringify(byHand)).slice(0, 10),
    needed: byHand.length > 0 || files.some(f => f.path !== LOCK_FILE),
    summary,
    byHand,
    memory: {
      ...memory,
      before: before ? memoryOf(before.resolved, before.files) : memory.after,
    },
    result,
  };
}

/** Changes in idp.yaml only what the platform does not accept any more. */
export function useCurrentVersions(existing: FileMap, platform: Platform) {
  const project = parseChecked<Project>(
    existing,
    'idp.yaml',
    platform.projectSchema,
  );
  const files: FileMap = new Map(existing);
  const summary: string[] = [];
  const changes: [string[], unknown][] = [];

  const [name, version] = project.goldenPath.split('@');
  const goldenPath = platform.goldenPaths.get(name);
  if (goldenPath && goldenPath.metadata.version !== version) {
    changes.push([['goldenPath'], goldenPathId(goldenPath)]);
    summary.push(
      `golden path ${name}: ${version} -> ${goldenPath.metadata.version}`,
    );
  }
  for (const [key, value] of Object.entries(project.settings ?? {})) {
    const { allowed, default: wanted } = platform.standards.settings[key] ?? {};
    if (allowed && !allowed.includes(value)) {
      changes.push([['settings', key], wanted]);
      summary.push(
        `${key}: ${value} -> ${wanted}, because ${value} is not allowed any more`,
      );
    }
  }
  if (changes.length) {
    files.set('idp.yaml', editYaml(files.get('idp.yaml')!, changes));
  }
  return { files, summary };
}

/** The files as the platform made them, or nothing when it cannot read them. */
function resolveOld(existing: FileMap, previous: Platform) {
  try {
    const resolved = resolveProject(existing, previous);
    return { resolved, files: render(resolved, previous) };
  } catch (error) {
    if (error instanceof IdpError) return undefined;
    throw error;
  }
}

function differentModules(existing: FileMap, after: ResolvedProject) {
  const before = Object.keys(readLock(existing)?.modules ?? {});
  const now = after.modules.map(m => m.metadata);
  if (!before.length) return [];
  return [
    ...now
      .filter(({ name }) => !before.includes(name))
      .map(({ name, description }) => `new part ${name}: ${description}`),
    ...before
      .filter(name => !now.some(m => m.name === name))
      .map(name => `without the part ${name}`),
  ];
}

/** Not the settings of another language, for example. */
function differentSettings(
  before: ResolvedProject,
  after: ResolvedProject,
  platform: Platform,
) {
  const texts = after.modules.flatMap(m => [
    JSON.stringify(m),
    ...[...platform.templates]
      .filter(([path]) => path.startsWith(`modules/${m.metadata.name}/`))
      .map(([, text]) => text),
  ]);
  return Object.entries(after.settings)
    .filter(
      ([name, value]) =>
        before.settings[name] !== undefined &&
        before.settings[name] !== value &&
        texts.some(text => new RegExp(`settings\\.${name}\\b`).test(text)),
    )
    .map(([name, value]) => `${name}: ${before.settings[name]} -> ${value}`);
}
