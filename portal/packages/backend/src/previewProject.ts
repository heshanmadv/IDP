import {
  coreServices,
  createBackendPlugin,
  HttpAuthService,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { previewProject } from '@internal/golden-path-engine';
import express from 'express';
import Router from 'express-promise-router';
import { answersSchema, NewProjectOptions, prepareProject } from './newProject';

/** Shows the golden path of a new project before anything is created. */
export function createRouter(
  options: NewProjectOptions & { httpAuth: HttpAuthService },
) {
  const router = Router();
  router.use(express.json());
  router.post('/preview', async (req, res) => {
    const credentials = await options.httpAuth.credentials(req, {
      allow: ['user'],
    });
    const answers = answersSchema.safeParse(req.body);
    if (!answers.success) {
      throw new InputError(
        answers.error.issues
          .map(({ path, message }) => `${path.join('.')}: ${message}`)
          .join('\n'),
      );
    }
    const { project, platform } = await prepareProject(
      answers.data,
      credentials,
      options,
    );
    try {
      res.json(previewProject(project, platform));
    } catch (error) {
      // The answers cannot be used, for example a service name that is too long.
      if ((error as Error).name !== 'IdpError') throw error;
      throw new InputError((error as Error).message);
    }
  });
  return router;
}

export default createBackendPlugin({
  pluginId: 'golden-path',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        reader: coreServices.urlReader,
        userInfo: coreServices.userInfo,
      },
      async init({ config, httpAuth, httpRouter, reader, userInfo }) {
        const platformUrl = config.getString('idp.platform');
        httpRouter.use(
          createRouter({ platformUrl, httpAuth, reader, userInfo }),
        );
      },
    });
  },
});
