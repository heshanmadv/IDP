import fs from 'fs/promises';
import {
  coreServices,
  createBackendModule,
  resolveSafeChildPath,
} from '@backstage/backend-plugin-api';
import {
  createTemplateAction,
  scaffolderActionsExtensionPoint,
} from '@backstage/plugin-scaffolder-node';
import { createProject, readLock } from '@internal/golden-path-engine';
import path from 'path';
import { answersSchema, NewProjectOptions, prepareProject } from './newProject';

/** Creates the files of a new project from the golden path that fits. */
export function createProjectAction(options: NewProjectOptions) {
  return createTemplateAction({
    id: 'idp:create-project',
    description: 'Creates a project from the golden path that fits its needs',
    supportsDryRun: true,
    schema: {
      input: () => answersSchema,
      output: { goldenPath: z => z.string() },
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
