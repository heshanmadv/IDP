import { execFileSync } from 'child_process';
import { IdpError } from './errors';
import { ProjectSource, selectFiles } from './approve';
import { FileMap } from './types';

export function git(folder: string, ...args: string[]): string {
  try {
    return execFileSync('git', ['-C', folder, ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch (error) {
    const reason = `${(error as { stderr?: string }).stderr ?? error}`.trim();
    throw new IdpError([`git ${args[0]} failed in ${folder}: ${reason}`]);
  }
}

/** Reads a project from a local clone, and build results from GitHub. */
export function localSource(folder: string, token?: string): ProjectSource {
  return {
    async filesAt(commit) {
      const files: FileMap = new Map();
      const list = git(folder, 'ls-tree', '-r', '-z', commit).split('\0');
      const entries = list.filter(Boolean).map(line => {
        // <mode> <type> <id> TAB <path>
        const [facts, path] = line.split('\t');
        return { path, mode: facts.split(' ')[0] };
      });
      for (const { path } of selectFiles(entries)) {
        files.set(path, `${git(folder, 'show', `${commit}:${path}`)}\n`);
      }
      return files;
    },
    async isAncestor(commit, of) {
      try {
        git(folder, 'merge-base', '--is-ancestor', commit, of);
        return true;
      } catch {
        return false;
      }
    },
    async changedFiles(from, to) {
      const names = git(folder, 'diff', '--name-only', '-z', from, to);
      return names.split('\0').filter(Boolean);
    },
    async buildPassed(repository, commit) {
      const url = `https://api.github.com/repos/${repository}/actions/workflows/idp-build.yaml/runs?event=push&head_sha=${commit}`;
      const response = await fetch(url, {
        headers: {
          accept: 'application/vnd.github+json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!response.ok) {
        throw new IdpError([
          `GitHub answered ${response.status} for the builds of ${repository}. Is GITHUB_TOKEN set, and may it read Actions?`,
        ]);
      }
      const { workflow_runs: runs } = (await response.json()) as {
        workflow_runs: { conclusion: string | null }[];
      };
      return runs.some(run => run.conclusion === 'success');
    },
  };
}
