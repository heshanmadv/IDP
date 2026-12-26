import { CacheService, LoggerService } from '@backstage/backend-plugin-api';
import {
  approve,
  IdpError,
  Platform,
  ProjectSource,
  selectFiles,
} from '@internal/golden-path-engine';
import { ProjectRegistry } from './projectRegistry';

/** What the page of a service shows. */
export type Approval = {
  /** The newest commit on main. */
  commit?: string;
  approvedCommit?: string;
  /** Why the newest commit is not approved. Empty when it is. */
  problems: string[];
  checkedAt: string;
};

export const approvalKey = (project: string) => `approval:${project}`;

/** More files than this are not in the answer of GitHub. */
const MAX_FILES = 300;

export interface ApprovalGateOptions {
  registry: ProjectRegistry;
  platform: () => Promise<Platform>;
  /** Default: GitHub */
  source?: (project: string) => ProjectSource;
  cache: CacheService;
  logger: LoggerService;
}

/**
 * Approves the newest commit of each registered project when it follows the
 * company rules and its build passed. Argo CD and the VMs then deploy it.
 */
export async function runApprovalGate(options: ApprovalGateOptions) {
  const {
    registry,
    cache,
    logger,
    source = name => githubSource(registry, name),
  } = options;
  const projects = await registry.list();
  const commits = await registry.newestCommits(projects.map(p => p.entry.name));
  let platform: Promise<Platform> | undefined;

  for (const { entry, sha } of projects) {
    const { name } = entry;
    const commit = commits.get(name);
    let { approvedCommit } = entry;
    let problems: string[] = [];
    try {
      if (!commit) {
        throw new IdpError([
          'the repository or its branch main cannot be read',
        ]);
      }
      if (commit !== approvedCommit) {
        platform ??= options.platform();
        const approved = await approve({
          commit,
          current: entry,
          platform: await platform,
          source: source(name),
        });
        await registry.write(approved, sha);
        approvedCommit = commit;
        logger.info(`Approved ${name} ${commit.slice(0, 7)}`);
      }
    } catch (error) {
      if (error instanceof IdpError) problems = error.problems;
      else {
        logger.warn(`Cannot check ${name}: ${(error as Error).message}`);
        problems = ['the check did not finish: it runs again in a few minutes'];
      }
    }
    const result: Approval = {
      commit,
      approvedCommit,
      problems,
      checkedAt: new Date().toISOString(),
    };
    // Old results disappear when the gate does not run any more.
    await cache.set(approvalKey(name), result, { ttl: { minutes: 15 } });
  }
}

/**
 * Reads a project from GitHub without a clone. Not with "readTree": that is an
 * archive, and a .gitattributes file can make it differ from the real files.
 */
export function githubSource(
  { organization, request, graphql }: ProjectRegistry,
  name: string,
): ProjectSource {
  const repository = `/repos/${organization}/${name}`;

  const get = async (path: string) => {
    const { status, body } = await request(`${repository}${path}`);
    if (status === 404) return undefined;
    if (status !== 200) throw new Error(`GitHub answered ${status}`);
    return body;
  };

  return {
    async filesAt(commit) {
      const tree = await get(`/git/trees/${commit}?recursive=1`);
      if (!tree || tree.truncated) {
        throw new IdpError(['the files of the project cannot be read']);
      }
      const entries: { path: string; mode: string; sha: string }[] = tree.tree;
      // Folders have no content of their own.
      const selected = selectFiles(entries.filter(e => e.mode !== '040000'));
      const fields = selected.map(
        ({ sha }, i) =>
          `f${i}: object(oid: "${sha}") { ... on Blob { text isTruncated } }`,
      );
      const data = await graphql(
        `query ($owner: String!, $name: String!) {
          repository(owner: $owner, name: $name) { id ${fields.join('\n')} }
        }`,
        { owner: organization, name },
      );
      return new Map(
        selected.map(({ path }, i) => {
          const blob = data.repository?.[`f${i}`];
          if (typeof blob?.text !== 'string' || blob.isTruncated) {
            throw new IdpError([`${path}: not a text file, or too large`]);
          }
          return [path, blob.text as string] as const;
        }),
      );
    },
    async isAncestor(commit, of) {
      const result = await get(`/compare/${commit}...${of}`);
      return ['ahead', 'identical'].includes(result?.status);
    },
    async changedFiles(from, to) {
      const result = await get(`/compare/${from}...${to}`);
      const changed: { filename: string; previous_filename?: string }[] =
        result?.files ?? [];
      if (changed.length >= MAX_FILES) {
        throw new IdpError([
          `${MAX_FILES} or more files changed after the build: push a change to the code to build again`,
        ]);
      }
      return changed.flatMap(({ filename, previous_filename: old }) =>
        old ? [old, filename] : [filename],
      );
    },
    async buildPassed(_repository, commit) {
      const result = await get(
        `/actions/workflows/idp-build.yaml/runs?event=push&head_sha=${commit}`,
      );
      const runs: { conclusion: string | null }[] = result?.workflow_runs ?? [];
      return runs.some(run => run.conclusion === 'success');
    },
  };
}
