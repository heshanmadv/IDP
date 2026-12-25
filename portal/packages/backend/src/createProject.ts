import fs from 'fs/promises';
import {
  coreServices,
  createBackendModule,
  resolveSafeChildPath,
  UrlReaderService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import {
  createTemplateAction,
  scaffolderActionsExtensionPoint,
} from '@backstage/plugin-scaffolder-node';
import {
  createProject,
  loadPlatform,
  readLock,
} from '@internal/golden-path-engine';
import path from 'path';
import { PLATFORM_ADMIN_GROUP } from './permissionPolicy';

const TEAM = 'group:default/';

/**
 * Creates the files of a new project from the golden path that fits. The team
 * is checked here and not only in the form, because a form can be bypassed.
 */
export function createProjectAction(options: {
  /** Address of the platform folder in Git. */
  platformUrl: string;
  reader: Pick<UrlReaderService, 'readTree'>;
  userInfo: UserInfoService;
}) {
  const { platformUrl, reader, userInfo } = options;
  return createTemplateAction({
    id: 'idp:create-project',
    description: 'Creates a project from the golden path that fits its needs',
    supportsDryRun: true,
    schema: {
      input: {
        name: z => z.string(),
        description: z => z.string().optional(),
        owner: z =>
          z.string().describe('For example group:default/team-orders'),
        system: z => z.string().optional(),
        language: z => z.string(),
        architecture: z => z.string(),
        target: z => z.string(),
        options: z => z.record(z.string(), z.string().optional()).optional(),
        services: z =>
          z
            .array(
              z.object({ name: z.string(), database: z.boolean().optional() }),
            )
            .optional()
            .describe('Not needed for a monolith'),
        port: z => z.number().optional().describe('Port of a monolith'),
      },
      output: { goldenPath: z => z.string() },
    },
    async handler(ctx) {
      const { input, logger, workspacePath } = ctx;
      const { language, architecture, target, port } = input;

      const { userEntityRef, ownershipEntityRefs } = await userInfo.getUserInfo(
        await ctx.getInitiatorCredentials(),
      );
      if (!input.owner.startsWith(TEAM)) {
        throw new Error(`${input.owner} is not a team`);
      }
      if (
        !ownershipEntityRefs.includes(input.owner) &&
        !ownershipEntityRefs.includes(PLATFORM_ADMIN_GROUP)
      ) {
        throw new Error(
          `${userEntityRef} is not a member of ${input.owner}, and cannot create a project for it`,
        );
      }

      const tree = await reader.readTree(platformUrl);
      const platform = loadPlatform(
        new Map(
          await Promise.all(
            (
              await tree.files()
            ).map(
              async file =>
                [file.path, (await file.content()).toString('utf8')] as const,
            ),
          ),
        ),
        tree.etag, // the commit
      );
      const files = createProject(
        {
          name: input.name,
          description: input.description,
          owner: input.owner.slice(TEAM.length),
          system: input.system?.split('/').pop(),
          requirements: { language, architecture, target },
          options: input.options ?? {},
          services:
            architecture === 'monolith'
              ? [{ name: 'app', port }]
              : input.services ?? [],
        },
        platform,
      );
      for (const [name, content] of files) {
        const file = resolveSafeChildPath(workspacePath, name);
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, content);
      }

      const { goldenPath } = readLock(files)!;
      logger.info(`Golden path ${goldenPath}: created ${files.size} files`);
      ctx.output('goldenPath', goldenPath);
    },
  });
}

export default createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'idp-create-project',
  register(env) {
    env.registerInit({
      deps: {
        actions: scaffolderActionsExtensionPoint,
        config: coreServices.rootConfig,
        reader: coreServices.urlReader,
        userInfo: coreServices.userInfo,
      },
      async init({ actions, config, reader, userInfo }) {
        const platformUrl = config.getString('idp.platform');
        actions.addActions(
          createProjectAction({ platformUrl, reader, userInfo }),
        );
      },
    });
  },
});
