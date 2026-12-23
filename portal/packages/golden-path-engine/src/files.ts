import fs from 'fs';
import path from 'path';
import { FileMap } from './types';

const SKIP = new Set(['.git', 'node_modules', 'target']);

/** Reads every text file below a folder. */
export function readFolder(root: string): FileMap {
  const files: FileMap = new Map();
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(root, dir), {
      withFileTypes: true,
    })) {
      const name = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP.has(entry.name)) walk(name);
      } else if (entry.isFile()) {
        files.set(name, fs.readFileSync(path.join(root, name), 'utf8'));
      }
    }
  };
  walk('');
  return files;
}
