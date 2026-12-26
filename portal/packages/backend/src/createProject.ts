import fs from 'fs/promises';
import {
  coreServices,
  createBackendModule,
  UserInfoService,
  resolveSafeChildPath,
} from '@backstage/backend-plugin-api';
import {
  createTemplateAction,
  scaffolderActionsExtensionPoint,
} from '@backstage/plugin-scaffolder-node';
import {
  createProject,
  newEntry,
  readLock,
} from '@internal/golden-path-engine';
import path from 'path';
import { z } from 'zod/v3';
import {
  answersSchema,
  checkTeam,
  NewProjectOptions,
  prepareProject,
} from './newProject';
import { adoptProjectAction } from './adoptProject';
import { changeProjectAction } from './changeProject';
import { ProjectRegistry } from './projectRegistry';
import { updateProjectsAction } from './updateProjects';

const entrySchema = z.object({
  name: z.string(),
  repository: z.string(),
  team: z.string(),
  target: z.string(),
  environment: z.string(),
});

/** Creates the files of a new project from the golden path that fits. */
export function createProjectAction(options: NewProjectOptions) {
  return createTemplateAction({
    id: 'idp:create-project',
    description: 'Creates a project from the golden path that fits its needs',
    supportsDryRun: true,
    schema: {
      input: () => answersSchema,
      output: {
        goldenPath: () => z.string(),
        entry: () => entrySchema.describe('Input of idp:register-project'),
      },
    },
    async handler(ctx) {
      const { input, logger, workspacePath } = ctx;
      const { project, platform } = await prepareProject(
        input,
        await ctx.getInitiatorCredentials(),
        options,
      );
      const files = createProject(project, platform);
      for (const [name, content] of files) {
        const file = resolveSafeChildPath(workspacePath, name);
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, content);
      }

      const { goldenPath } = readLock(files)!;
      logger.info(`Golden path ${goldenPath}: created ${files.size} files`);
      ctx.output('goldenPath', goldenPath);
      ctx.output('entry', newEntry(files, platform));
    },
  });
}

/**
 * Adds a new project to the list of projects, so that its versions are approved
 * and deployed. Comes after the creation of the repository: that step fails
 * when the name is taken, so nobody can register the project of another team.
 */
export function registerProjectAction(options: {
  registry: () => Pick<ProjectRegistry, 'write'>;
  userInfo: UserInfoService;
}) {
  return createTemplateAction({
    id: 'idp:register-project',
    description: 'Adds a new project to the list of projects',
    supportsDryRun: true,
    schema: { input: { entry: () => entrySchema } },
    async handler(ctx) {
      const { entry } = ctx.input;
      await checkTeam(
        `group:default/${entry.team}`,
        await ctx.getInitiatorCredentials(),
        options.userInfo,
      );
      if (ctx.isDryRun) return;
      await options.registry().write(entry);
      ctx.logger.info(`Registered ${entry.name} for ${entry.team}`);
    },
  });
}

export default createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'idp-projects',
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
        const registry = () => ProjectRegistry.fromConfig(config);
        actions.addActions(
          createProjectAction({ platformUrl, reader, userInfo }),
          registerProjectAction({ registry, userInfo }),
          changeProjectAction({ platformUrl, reader, registry, userInfo }),
          adoptProjectAction({ platformUrl, reader, registry, userInfo }),
          updateProjectsAction({ platformUrl, reader, registry, userInfo }),
        );
      },
    });
  },
});
