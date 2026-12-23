import { createHash } from 'crypto';
import { parse, stringify } from 'yaml';
import {
  FileMap,
  GeneratedFile,
  Lock,
  Platform,
  ResolvedProject,
} from './types';

export const LOCK_FILE = 'idp.lock';

/** Windows line endings do not count as an edit. */
export function sameText(a: string, b: string) {
  return normalize(a) === normalize(b);
}

export function hash(content: string) {
  return createHash('sha256').update(normalize(content)).digest('hex');
}

function normalize(text: string) {
  return text.replace(/\r\n/g, '\n');
}

export function createLock(
  resolved: ResolvedProject,
  generated: GeneratedFile[],
  platform: Platform,
): Lock {
  return {
    apiVersion: 'idp/v1',
    kind: 'Lock',
    goldenPath: `${resolved.goldenPath.name}@${resolved.goldenPath.version}`,
    platformCommit: platform.commit,
    modules: Object.fromEntries(
      resolved.modules.map(m => [m.metadata.name, m.metadata.version]),
    ),
    files: Object.fromEntries(
      generated
        .filter(file => file.mode === 'normal' || file.mode === 'protected')
        .map(file => [file.path, hash(file.content)]),
    ),
  };
}

export function writeLock(lock: Lock) {
  return `# Written by the IDP. Do not edit.\n${stringify(lock, {
    lineWidth: 0,
  })}`;
}

export function readLock(files: FileMap): Lock | undefined {
  const text = files.get(LOCK_FILE);
  return text ? (parse(text) as Lock) : undefined;
}
