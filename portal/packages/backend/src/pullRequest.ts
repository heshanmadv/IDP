import { ConflictError } from '@backstage/errors';
import { ProjectRegistry } from './projectRegistry';

/** Branches of the portal start with this. */
const BRANCH = 'idp-change-';

export interface PullRequest {
  title: string;
  body: string;
  /** The commit on main that the change was made from. */
  base: string;
  /** Without content, the file is removed. */
  files: { path: string; content?: string }[];
}

/**
 * Two open changes of the same project would conflict in idp.lock, so the team
 * finishes the first one before the next.
 */
export async function checkNoOpenChange(
  registry: ProjectRegistry,
  project: string,
) {
  const url = await findOpenChange(registry, project);
  if (url) {
    throw new ConflictError(
      `${project} already has an open change. Merge or close it first: ${url}`,
    );
  }
}

/** The address of a pull request of the portal that is still open. */
export async function findOpenChange(
  { organization, request }: ProjectRegistry,
  project: string,
): Promise<string | undefined> {
  const { status, body } = await request(
    `/repos/${organization}/${project}/pulls?state=open&per_page=100`,
  );
  if (status !== 200) {
    throw new Error(`GitHub answered ${status} for the pull requests`);
  }
  return (body as any[]).find(pr => pr.head.ref.startsWith(BRANCH))?.html_url;
}

/** Creates one commit on a new branch, exactly on top of "base". */
export async function openPullRequest(
  { organization, request }: ProjectRegistry,
  project: string,
  { title, body, base, files }: PullRequest,
): Promise<string> {
  const repository = `/repos/${organization}/${project}`;
  const send = async (path: string, content?: object) => {
    const { status, body: answer } = await request(
      `${repository}${path}`,
      content && { method: 'POST', body: content },
    );
    if (status !== 200 && status !== 201) {
      throw new Error(
        `GitHub answered ${status} for ${project}: ${
          answer?.message ?? 'no reason'
        }`,
      );
    }
    return answer;
  };

  const parent = await send(`/git/commits/${base}`);
  const tree = await send('/git/trees', {
    base_tree: parent.tree.sha,
    tree: files.map(({ path, content }) => ({
      path,
      mode: '100644',
      type: 'blob',
      ...(content === undefined ? { sha: null } : { content }),
    })),
  });
  const commit = await send('/git/commits', {
    message: title,
    tree: tree.sha,
    parents: [base],
  });
  const branch = `${BRANCH}${commit.sha.slice(0, 10)}`;
  await send('/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
  const pull = await send('/pulls', {
    title,
    body,
    head: branch,
    base: 'main',
  });
  return pull.html_url;
}
