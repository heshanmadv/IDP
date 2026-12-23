import { hash, readLock, sameText } from './lock';
import { FileMap, GeneratedFile } from './types';

export type Action =
  /** new file, or an unedited file with a new version */
  | 'create'
  | 'update'
  | 'unchanged'
  /** edited or deleted by the team, so it is left alone */
  | 'keep-edited'
  | 'keep-deleted'
  /** protected file that was edited or deleted */
  | 'restore';

export interface PlannedFile {
  file: GeneratedFile;
  action: Action;
}

/**
 * Files from an earlier run that are no longer needed, for example after a
 * service was removed. An edited one is reported, not deleted.
 */
export function planRemovals(
  existing: FileMap,
  generated: GeneratedFile[],
): { path: string; edited: boolean }[] {
  const needed = new Set(generated.map(file => file.path));
  return Object.entries(readLock(existing)?.files ?? {})
    .filter(([path]) => !needed.has(path) && existing.has(path))
    .map(([path, recorded]) => ({
      path,
      edited: hash(existing.get(path)!) !== recorded,
    }));
}

/** Decides what to do with each generated file. A team's edit is never lost. */
export function planChanges(
  existing: FileMap,
  generated: GeneratedFile[],
): PlannedFile[] {
  const lock = readLock(existing);
  // A project, or a service in it, is new when the lock does not know it.
  const known = Object.keys(lock?.files ?? {});
  const isNew = ({ path }: GeneratedFile) => {
    const service = /^services\/[^/]+\//.exec(path)?.[0];
    return service ? !known.some(k => k.startsWith(service)) : !lock;
  };
  return generated.map(file => {
    const current = existing.get(file.path);
    const recorded = lock?.files[file.path];
    let action: Action;
    if (current !== undefined && sameText(current, file.content)) {
      action = 'unchanged';
    } else if (file.mode === 'once') {
      // Created with the project; later it belongs to the team.
      if (current !== undefined) action = 'unchanged';
      else action = isNew(file) ? 'create' : 'keep-deleted';
    } else if (file.mode === 'recorded') {
      // The content already contains what the build recorded.
      action = current === undefined ? 'create' : 'update';
    } else if (current === undefined) {
      if (recorded === undefined) action = 'create';
      else action = file.mode === 'protected' ? 'restore' : 'keep-deleted';
    } else if (recorded === hash(current)) {
      action = 'update';
    } else {
      action = file.mode === 'protected' ? 'restore' : 'keep-edited';
    }
    return { file, action };
  });
}
