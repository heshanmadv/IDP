import type { Config } from '@backstage/config';
import {
  DefaultGithubCredentialsProvider,
  GithubCredentialsProvider,
  ScmIntegrations,
} from '@backstage/integration';
import {
  readEntry,
  RegistryEntry,
  writeEntry,
} from '@internal/golden-path-engine';

const NAME = /^[a-z][a-z0-9-]*$/;

/** One request to GitHub. The token never appears in an error. */
export type GithubRequest = (
  path: string,
  init?: { method?: string; body?: object },
) => Promise<{ status: number; body: any }>;

export function githubRequest(
  credentials: GithubCredentialsProvider,
  organizationUrl: string,
  api = 'https://api.github.com',
): GithubRequest {
  return async (path, { method = 'GET', body } = {}) => {
    const { headers } = await credentials.getCredentials({
      url: organizationUrl,
    });
    const response = await fetch(`${api}${path}`, {
      method,
      headers: { ...headers, accept: 'application/vnd.github+json' },
      body: body && JSON.stringify(body),
    });
    return {
      status: response.status,
      body: await response.json().catch(() => undefined),
    };
  };
}

export interface RegisteredProject {
  entry: RegistryEntry;
  /** Version of the file. GitHub refuses a change that is based on an older one. */
  sha: string;
}

/**
 * The list of projects in the private repository idp-projects. Argo CD and the
 * VMs deploy what it says. Its organization also owns the projects.
 */
export class ProjectRegistry {
  readonly organization: string;
  private readonly repository: string;

  constructor(url: string, readonly request: GithubRequest) {
    [this.organization, this.repository] = new URL(url).pathname
      .slice(1)
      .split('/');
  }

  static fromConfig(config: Config) {
    const url = config.getString('idp.registry');
    const integrations = ScmIntegrations.fromConfig(config);
    const credentials =
      DefaultGithubCredentialsProvider.fromIntegrations(integrations);
    const api = integrations.github.byUrl(url)?.config.apiBaseUrl;
    return new ProjectRegistry(url, githubRequest(credentials, url, api));
  }

  async list(): Promise<RegisteredProject[]> {
    const { repository } = await this.graphql(
      `query ($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          object(expression: "main:projects") {
            ... on Tree { entries { name oid object { ... on Blob { text } } } }
          }
        }
      }`,
      { owner: this.organization, name: this.repository },
    );
    if (!repository) throw new Error('cannot read the list of projects');
    const files: { name: string; oid: string; object: { text: string } }[] =
      repository.object?.entries ?? [];
    return files.flatMap(({ name, oid, object }) => {
      const entry = readEntry(object?.text);
      // The file name counts: it is unique, and a team cannot change it.
      return entry && NAME.test(entry.name) && name === `${entry.name}.yaml`
        ? [{ entry, sha: oid }]
        : [];
    });
  }

  /** The newest commit on main of each project, in one request. */
  async newestCommits(names: string[]): Promise<Map<string, string>> {
    if (!names.length) return new Map();
    const fields = names.map(
      (name, i) =>
        `p${i}: repository(owner: $owner, name: "${name}") {
          ref(qualifiedName: "refs/heads/main") { target { oid } }
        }`,
    );
    const data = await this.graphql(
      `query ($owner: String!) { ${fields.join('\n')} }`,
      { owner: this.organization },
    );
    return new Map(
      names.flatMap((name, i) => {
        const commit = data[`p${i}`]?.ref?.target?.oid;
        return commit ? [[name, commit] as const] : [];
      }),
    );
  }

  /** Without "sha", the project must be new. */
  async write(entry: RegistryEntry, sha?: string) {
    const { name, approvedCommit } = entry;
    const { status } = await this.request(
      `/repos/${this.organization}/${this.repository}/contents/projects/${name}.yaml`,
      {
        method: 'PUT',
        body: {
          message: approvedCommit
            ? `Approve ${name} ${approvedCommit.slice(0, 7)}`
            : `Register ${name}`,
          content: Buffer.from(writeEntry(entry)).toString('base64'),
          branch: 'main',
          sha,
        },
      },
    );
    if (status === 422 && !sha) {
      throw new Error(`a project "${name}" is already registered`);
    }
    if (status !== 200 && status !== 201) {
      throw new Error(`GitHub answered ${status} when writing ${name}.yaml`);
    }
  }

  readonly graphql = async (query: string, variables: object) => {
    const { status, body } = await this.request('/graphql', {
      method: 'POST',
      body: { query, variables },
    });
    // A project that does not exist is an error next to the other answers.
    if (status !== 200 || !body?.data) {
      throw new Error(`GitHub answered ${status} for the list of projects`);
    }
    return body.data;
  };
}
