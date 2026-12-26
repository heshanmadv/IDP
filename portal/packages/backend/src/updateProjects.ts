import {
  BackstageCredentials,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { ConflictError, NotAllowedError } from '@backstage/errors';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  ChangeResult,
  Platform,
  readLock,
  updateProject,
} from '@internal/golden-path-engine';
import { z } from 'zod/v3';
import { checkJoined } from './adoptProject';
import { ChangeProjectOptions, describe, previewOf } from './changeProject';
import { readFiles, readPlatform } from './newProject';
import { PLATFORM_ADMIN_GROUP } from './permissionPolicy';
import { ProjectRegistry } from './projectRegistry';
import { findOpenChange, openPullRequest } from './pullRequest';

/** What the platform team fills in: templates/update-projects/template.yaml */
export const updateSchema = z.object({
  title: z.string().min(3).max(100),
  reason: z.string().max(5000).optional(),
  projects: z
    .record(z.string())
    .describe('The id of the preview, for the name of each project'),
});

/** One project in the list of the form. */
export interface ProjectUpdate {
  name: string;
  team: string;
  /** open: it has a pull request that must be merged or closed first. */
  state: 'needed' | 'current' | 'open' | 'problem';
  /** Only when it is needed. */
  change?: ChangeResult;
  /** Address of the open pull request. */
  url?: string;
  /** Why the project cannot be updated. */
  message?: string;
}

/** So many projects are read at the same time. */
const AT_ONCE = 4;

/** An update concerns every team, so a team cannot start one. */
async function checkPlatformTeam(
  credentials: BackstageCredentials,
  userInfo: UserInfoService,
) {
  const { userEntityRef, ownershipEntityRefs } = await userInfo.getUserInfo(
    credentials,
  );
  if (!ownershipEntityRefs.includes(PLATFORM_ADMIN_GROUP)) {
    throw new NotAllowedError('Only the platform team may update projects');
  }
  return userEntityRef;
}

/** Reads the current platform once, and older ones when a project needs them. */
async function openPlatforms({
  platformUrl,
  reader,
  registry,
}: ChangeProjectOptions) {
  const older = new Map<string, Promise<Platform | undefined>>();
  const [, owner, repository, , branch] = new URL(platformUrl).pathname.split(
    '/',
  );

  const readOlder = async (commit: string) => {
    try {
      // A team can write any commit into idp.lock. GitHub also finds commits of
      // strangers that copied the repository, so only our own history counts.
      const { body } = await registry.request(
        `/repos/${owner}/${repository}/compare/${commit}...${branch}?per_page=1&page=2`,
      );
      if (!['ahead', 'identical'].includes(body?.status)) return undefined;
      return await readPlatform(
        platformUrl.replace(`/tree/${branch}/`, `/tree/${commit}/`),
        reader,
      );
    } catch {
      return undefined; // it only makes the description better
    }
  };
  return {
    platform: await readPlatform(platformUrl, reader),
    previous(files: Map<string, string>) {
      const commit = readLock(files)?.platformCommit ?? '';
      if (!/^[0-9a-f]{40}$/.test(commit)) return undefined;
      if (!older.has(commit)) older.set(commit, readOlder(commit));
      return older.get(commit);
    },
  };
}

async function prepareUpdate(
  name: string,
  platforms: Awaited<ReturnType<typeof openPlatforms>>,
  { reader, registry }: ChangeProjectOptions,
) {
  const { files, commit } = await readFiles(
    `https://github.com/${registry.organization}/${name}/tree/main`,
    reader,
  );
  checkJoined(files, name);
  const previous = await platforms.previous(files);
  return { ...updateProject(files, platforms.platform, previous), commit };
}

/** What the current platform would change in each registered project. */
export async function listUpdates(
  credentials: BackstageCredentials,
  options: ChangeProjectOptions,
): Promise<ProjectUpdate[]> {
  const { registry, userInfo } = options;
  await checkPlatformTeam(credentials, userInfo);
  const platforms = await openPlatforms(options);

  const look = async (name: string): Promise<Omit<ProjectUpdate, 'team'>> => {
    try {
      const url = await findOpenChange(registry, name);
      if (url) return { name, state: 'open', url };
      const update = await prepareUpdate(name, platforms, options);
      return update.needed
        ? { name, state: 'needed', change: previewOf(update) }
        : { name, state: 'current' };
    } catch (error) {
      // One project with a problem must not stop the others.
      return { name, state: 'problem', message: (error as Error).message };
    }
  };
  const projects = (await registry.list()).map(({ entry }) => entry);
  const updates: ProjectUpdate[] = [];
  for (let i = 0; i < projects.length; i += AT_ONCE) {
    updates.push(
      ...(await Promise.all(
        projects
          .slice(i, i + AT_ONCE)
          .map(async ({ name, team }) => ({ ...(await look(name)), team })),
      )),
    );
  }
  return updates;
}

/** Opens a pull request in each chosen project. */
export function updateProjectsAction(
  options: Omit<ChangeProjectOptions, 'registry'> & {
    registry: () => ProjectRegistry;
  },
) {
  return createTemplateAction({
    id: 'idp:update-projects',
    description: 'Opens a pull request in each project that needs an update',
    supportsDryRun: true,
    schema: {
      input: () => updateSchema,
      output: {
        result: () => z.string().describe('One line for each project'),
      },
    },
    async handler(ctx) {
      const { title, reason, projects } = ctx.input;
      const registry = options.registry();
      const all = { ...options, registry };
      const user = await checkPlatformTeam(
        await ctx.getInitiatorCredentials(),
        options.userInfo,
      );
      const platforms = await openPlatforms(all);
      // The names become a part of addresses, so only known ones are used.
      const known = new Set((await registry.list()).map(p => p.entry.name));

      const update = async (name: string, preview: string) => {
        if (!known.has(name)) throw new Error('is not a registered project');
        const open = await findOpenChange(registry, name);
        if (open)
          throw new ConflictError(`already has an open change: ${open}`);
        const prepared = await prepareUpdate(name, platforms, all);
        if (prepared.id !== preview) {
          throw new ConflictError(
            'was changed after the preview. Open the form again.',
          );
        }
        if (ctx.isDryRun) return 'would get a pull request';
        return await openPullRequest(registry, name, {
          title: `Platform update: ${title}`,
          body: describe(prepared, user, reason),
          base: prepared.commit,
          files: prepared.files.map(({ path, action }) => ({
            path,
            content:
              action === 'remove' ? undefined : prepared.result.get(path)!,
          })),
        });
      };

      const lines: string[] = [];
      let failed = 0;
      // One after the other: GitHub does not like many new things at once.
      for (const [name, preview] of Object.entries(projects)) {
        try {
          const answer = await update(name, preview);
          ctx.logger.info(`${name}: ${answer}`);
          lines.push(`- **${name}:** ${answer}`);
        } catch (error) {
          failed++;
          const { message } = error as Error;
          ctx.logger.error(`${name}: ${message}`);
          lines.push(`- **${name}:** no pull request. ${message}`);
        }
      }
      ctx.output('result', lines.join('\n'));
      if (failed && failed === lines.length) {
        throw new Error('No pull request was opened. The log says why.');
      }
    },
  });
}
