import {
  BackstageCredentials,
  UrlReaderService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  changeProject,
  ChangeResult,
  currentProject,
  CurrentProject,
} from '@internal/golden-path-engine';
import { z } from 'zod/v3';
import { checkJoined } from './adoptProject';
import { checkTeam, readFiles, readPlatform } from './newProject';
import { PLATFORM_ADMIN_GROUP } from './permissionPolicy';
import { ProjectRegistry } from './projectRegistry';
import { checkNoOpenChange, openPullRequest } from './pullRequest';

/** What the team fills in: portal/packages/app/src/modules/goldenPath/ChangesField.tsx */
export const changeSchema = z.object({
  project: z.string(),
  options: z.record(z.string()).optional(),
  newServices: z
    .array(z.object({ name: z.string(), database: z.boolean().optional() }))
    .max(5)
    .optional(),
  newDatabases: z.array(z.string()).optional(),
  port: z.number().int().min(1024).max(65535).optional(),
});
export type Change = z.infer<typeof changeSchema>;

export interface ChangeProjectOptions {
  platformUrl: string;
  reader: Pick<UrlReaderService, 'readTree'>;
  registry: ProjectRegistry;
  userInfo: UserInfoService;
}

/** The projects that this user may change. */
export async function listProjects(
  credentials: BackstageCredentials,
  { registry, userInfo }: ChangeProjectOptions,
) {
  const { ownershipEntityRefs: groups } = await userInfo.getUserInfo(
    credentials,
  );
  return (await registry.list())
    .map(({ entry: { name, team } }) => ({ name, team }))
    .filter(
      ({ team }) =>
        groups.includes(PLATFORM_ADMIN_GROUP) ||
        groups.includes(`group:default/${team}`),
    );
}

/**
 * The project and the platform as they are now. The team comes from the list of
 * projects, which a team cannot change, and never from the form.
 */
async function readProject(
  name: string,
  credentials: BackstageCredentials,
  { platformUrl, reader, registry, userInfo }: ChangeProjectOptions,
) {
  const entry = (await registry.list()).find(p => p.entry.name === name)?.entry;
  if (!entry) {
    throw new NotFoundError(`"${name}" is not a registered project`);
  }
  const user = await checkTeam(
    `group:default/${entry.team}`,
    credentials,
    userInfo,
  );
  const [{ files, commit }, platform] = await Promise.all([
    readFiles(
      `https://github.com/${registry.organization}/${name}/tree/main`,
      reader,
    ),
    readPlatform(platformUrl, reader),
    checkNoOpenChange(registry, name),
  ]);
  return { files, commit, platform, user };
}

export async function getProject(
  name: string,
  credentials: BackstageCredentials,
  options: ChangeProjectOptions,
): Promise<CurrentProject> {
  const { files, platform } = await readProject(name, credentials, options);
  checkJoined(files, name);
  return currentProject(files, platform);
}

/** The preview and the pull request both use this, so they are the same. */
export async function prepareChange(
  { project, ...change }: Change,
  credentials: BackstageCredentials,
  options: ChangeProjectOptions,
) {
  const { files, commit, platform, user } = await readProject(
    project,
    credentials,
    options,
  );
  return { ...changeProject(files, change, platform), commit, user };
}

/** Opens a pull request with the change that the team saw in the preview. */
export function changeProjectAction(
  options: Omit<ChangeProjectOptions, 'registry'> & {
    registry: () => ProjectRegistry;
  },
) {
  return createTemplateAction({
    id: 'idp:change-project',
    description: 'Opens a pull request that changes a project',
    supportsDryRun: true,
    schema: {
      input: {
        change: () => changeSchema,
        preview: () => z.string().describe('The id of the preview'),
      },
      output: {
        url: () => z.string().describe('Address of the pull request'),
        summary: () => z.string(),
      },
    },
    async handler(ctx) {
      const { change, preview } = ctx.input;
      const registry = options.registry();
      const prepared = await prepareChange(
        change,
        await ctx.getInitiatorCredentials(),
        { ...options, registry },
      );
      if (prepared.id !== preview) {
        throw new ConflictError(
          'The project was changed after your preview. Go back and look at the preview again.',
        );
      }
      const summary = prepared.summary.join(', ');
      ctx.logger.info(`Changing ${change.project}: ${summary}`);
      ctx.output('summary', summary);
      if (ctx.isDryRun) return;

      const url = await openPullRequest(registry, change.project, {
        title: title(prepared.summary),
        body: describe(prepared, prepared.user),
        base: prepared.commit,
        files: prepared.files.map(({ path, action }) => ({
          path,
          content: action === 'remove' ? undefined : prepared.result.get(path)!,
        })),
      });
      ctx.logger.info(`Opened ${url}`);
      ctx.output('url', url);
    },
  });
}

function title([first, ...more]: string[]) {
  const rest = more.length ? ` and ${more.length} more` : '';
  return `Change project: ${first}${rest}`;
}

const REASONS = {
  edited: 'your team edited it. Add this change by hand if you need it:',
  deleted: 'your team deleted it. The platform would change it like this:',
  'not-needed':
    'not needed any more, but your team edited it. Remove it by hand.',
  existing:
    'it was here before, so it stays. The platform would have made it like this:',
};
/** GitHub refuses a longer text. */
const MAX_TEXT = 60_000;

/** The text of the pull request. */
export function describe(
  result: Pick<
    ChangeResult,
    'summary' | 'files' | 'byHand' | 'problems' | 'todo' | 'notes'
  >,
  user: string,
  /** Why the platform team changes the project. */
  reason?: string,
  withDiffs = true,
): string {
  const { summary, files, byHand, problems, todo = [], notes = [] } = result;
  const count = (action: string) =>
    files.filter(file => file.action === action).length;
  const restored = files.filter(file => file.action === 'restore');
  const lines = [
    ...(reason ? [reason, ''] : []),
    ...summary.map(line => `- ${line}`),
    '',
    `${count('add')} files added, ${count('update')} updated, ${count(
      'remove',
    )} removed. Requested in the portal by \`${user}\`.`,
  ];
  if (todo.length) {
    lines.push('', '### Before you merge', 'Add this to the pull request:');
    for (const { title: task, file, snippet } of todo) {
      lines.push(`- [ ] ${task}${file ? ` (\`${file}\`)` : ''}`);
      if (snippet) lines.push('', '```xml', snippet, '```', '');
    }
  }
  if (problems.length) {
    lines.push(
      '',
      '### This will not be deployed yet',
      'It breaks a company rule. Correct this in the pull request:',
      ...problems.map(problem => `- ${problem}`),
    );
  }
  if (restored.length) {
    lines.push(
      '',
      '### Restored',
      'Only the platform may change these files, so your edits are removed:',
      ...restored.map(({ path }) => `- \`${path}\``),
    );
  }
  if (byHand.length) {
    lines.push('', '### Not changed, please look at these files');
    for (const { path, reason: why, diff } of byHand) {
      lines.push(`- \`${path}\`: ${REASONS[why]}`);
      if (diff && withDiffs)
        lines.push('', '````diff', diff.trimEnd(), '````', '');
    }
  }
  if (notes.length) {
    lines.push('', '### Good to know', ...notes.map(note => `- ${note}`));
  }
  lines.push(
    '',
    '### Next',
    'The build tests this pull request. After you merge it, the platform checks the new version and deploys it.',
  );
  const text = lines.join('\n');
  return text.length > MAX_TEXT && withDiffs
    ? describe(result, user, reason, false)
    : text;
}

/** The answer for the preview page. */
export function previewOf(prepared: ChangeResult): ChangeResult {
  const { id, summary, files, byHand, problems, memory, todo, notes } =
    prepared;
  return { id, summary, files, byHand, problems, memory, todo, notes };
}

/** For the preview page: wrong input is an answer, not an error of the portal. */
export function asInputError(error: unknown): never {
  if ((error as Error).name !== 'IdpError') throw error;
  throw new InputError((error as Error).message);
}
