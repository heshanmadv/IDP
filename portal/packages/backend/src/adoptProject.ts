import {
  BackstageCredentials,
  UrlReaderService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
} from '@backstage/errors';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  adoptProject,
  FoundProject,
  inspectProject,
  newEntry,
} from '@internal/golden-path-engine';
import { z } from 'zod/v3';
import { describe } from './changeProject';
import { checkTeam, readFiles, readPlatform, TEAM } from './newProject';
import { ProjectRegistry } from './projectRegistry';
import { checkNoOpenChange, openPullRequest } from './pullRequest';

export const existingSchema = z.object({
  repository: z.string().describe('Its name or its address on GitHub'),
  owner: z.string().describe('For example group:default/team-orders'),
});

/** What the team fills in: portal/packages/app/src/modules/goldenPath/ExistingProjectField.tsx */
export const adoptionSchema = existingSchema.extend({
  system: z.string().optional(),
  goldenPath: z.string(),
  options: z.record(z.string()).optional(),
  services: z
    .array(
      z.object({
        path: z.string(),
        name: z.string(),
        database: z.boolean().optional(),
      }),
    )
    .max(20),
  port: z.number().int().min(1024).max(65535).optional(),
});
export type Adoption = z.infer<typeof adoptionSchema>;

export interface AdoptProjectOptions {
  platformUrl: string;
  reader: Pick<UrlReaderService, 'readTree'>;
  registry: ProjectRegistry;
  userInfo: UserInfoService;
}

/** "https://github.com/Adaptive-idp/old-shop.git" -> "old-shop" */
function nameOf(repository: string, organization: string) {
  const text = repository
    .trim()
    .replace(/\/+$/, '')
    .replace(/\.git$/, '');
  const [, owner = organization, name] =
    /^(?:https:\/\/github\.com\/)?(?:([\w-]+)\/)?([\w.-]+)$/.exec(text) ?? [];
  if (!name || /^\.+$/.test(name)) {
    throw new InputError(`"${repository}" is not a repository on GitHub`);
  }
  if (owner.toLowerCase() !== organization.toLowerCase()) {
    throw new InputError(
      `${owner}/${name} is not in the organization ${organization}. Transfer or import it on GitHub first.`,
    );
  }
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
    throw new InputError(
      `The name "${name}" cannot be used for images and deployments. Rename the repository on GitHub first: lowercase letters, digits and dashes.`,
    );
  }
  return name;
}

/**
 * The portal can read every repository of the organization, but a user cannot.
 * So GitHub decides: only a person who may write there can let it join.
 */
async function checkRepository(
  { organization, request }: ProjectRegistry,
  name: string,
  userRef: string,
) {
  const repository = `/repos/${organization}/${name}`;
  // Same name on GitHub and in the catalog: catalog/org/users.yaml
  const login = userRef.split('/').pop()!;
  const { status, body } = await request(
    `${repository}/collaborators/${encodeURIComponent(login)}/permission`,
  );
  // "maintain" is also reported as "write".
  if (status !== 200 || !['admin', 'write'].includes(body?.permission)) {
    // The same answer when it does not exist, because its name can be a secret.
    throw new NotAllowedError(
      `There is no repository ${organization}/${name} that ${login} may write to`,
    );
  }
  const { status: found, body: details } = await request(repository);
  if (found !== 200) throw new Error(`GitHub answered ${found} for ${name}`);
  if (details.archived) throw new InputError(`${name} is archived on GitHub`);
  if (details.default_branch !== 'main') {
    throw new InputError(
      `The platform uses the branch "main", but ${name} uses "${details.default_branch}". Rename the branch on GitHub first: Settings, Default branch.`,
    );
  }
  return details as { description: string | null };
}

async function readExisting(
  { repository, owner }: z.infer<typeof existingSchema>,
  credentials: BackstageCredentials,
  { platformUrl, reader, registry, userInfo }: AdoptProjectOptions,
) {
  const user = await checkTeam(owner, credentials, userInfo);
  const name = nameOf(repository, registry.organization);
  const details = await checkRepository(registry, name, user);
  const team = owner.slice(TEAM.length);
  const entry = (await registry.list()).find(p => p.entry.name === name)?.entry;
  if (entry && entry.team !== team) {
    throw new ConflictError(`${name} already belongs to ${entry.team}`);
  }
  const [{ files, commit }, platform] = await Promise.all([
    readFiles(
      `https://github.com/${registry.organization}/${name}/tree/main`,
      reader,
    ),
    readPlatform(platformUrl, reader),
    checkNoOpenChange(registry, name),
  ]);
  return {
    name,
    team,
    description: details.description ?? undefined,
    // True after a pull request that was closed, for example.
    registered: Boolean(entry),
    files,
    commit,
    platform,
    user,
  };
}

/** What is in the repository, and what fits. */
export async function inspectExisting(
  input: z.infer<typeof existingSchema>,
  credentials: BackstageCredentials,
  options: AdoptProjectOptions,
): Promise<FoundProject> {
  const { files, platform } = await readExisting(input, credentials, options);
  return inspectProject(files, platform);
}

/** The preview and the pull request both use this, so they are the same. */
export async function prepareAdoption(
  { goldenPath, options: chosen, services, system, port, ...input }: Adoption,
  credentials: BackstageCredentials,
  options: AdoptProjectOptions,
) {
  const existing = await readExisting(input, credentials, options);
  const { files, platform, name, team, description } = existing;
  const adopted = adoptProject(
    files,
    {
      name,
      description,
      owner: team,
      system: system?.split('/').pop(),
      goldenPath,
      options: chosen,
      services,
      port,
    },
    platform,
  );
  return { ...existing, ...adopted };
}

/** Registers the project and opens the pull request that the team saw. */
export function adoptProjectAction(
  options: Omit<AdoptProjectOptions, 'registry'> & {
    registry: () => ProjectRegistry;
  },
) {
  return createTemplateAction({
    id: 'idp:adopt-project',
    description: 'Opens a pull request that adds the platform to a project',
    supportsDryRun: true,
    schema: {
      input: {
        adoption: () => adoptionSchema,
        preview: () => z.string().describe('The id of the preview'),
      },
      output: {
        url: () => z.string().describe('Address of the pull request'),
        todo: () => z.string().describe('What the team must do first'),
      },
    },
    async handler(ctx) {
      const { adoption, preview } = ctx.input;
      const registry = options.registry();
      const prepared = await prepareAdoption(
        adoption,
        await ctx.getInitiatorCredentials(),
        { ...options, registry },
      );
      if (prepared.id !== preview) {
        throw new ConflictError(
          'The project was changed after your preview. Go back and look at the preview again.',
        );
      }
      const { name, result, registered, todo = [] } = prepared;
      ctx.logger.info(`Adding the platform to ${name}`);
      ctx.output(
        'todo',
        todo.length
          ? `The build fails until you add this to the pull request: ${todo
              .map(({ title }) => title)
              .join('; ')}. Its text has the lines to copy.`
          : 'Nothing is missing in your code.',
      );
      if (ctx.isDryRun) return;

      // First, because after the merge nothing would register it. Nothing is
      // deployed before its first approval, so it is safe when nobody merges.
      if (!registered) {
        await registry.write(newEntry(result, prepared.platform));
      }
      const url = await openPullRequest(registry, name, {
        title: 'Join the platform',
        body: describe(prepared, prepared.user),
        base: prepared.commit,
        files: prepared.files.map(({ path }) => ({
          path,
          content: result.get(path)!,
        })),
      });
      ctx.logger.info(`Opened ${url}`);
      ctx.output('url', url);
    },
  });
}

/** For the page of the form that shows a project: helps instead of an error. */
export function checkJoined(files: Map<string, string>, name: string) {
  if (files.has('idp.yaml')) return;
  throw new NotFoundError(
    `${name} has not joined the platform yet. Merge its pull request "Join the platform" first.`,
  );
}
