import {
  CacheService,
  coreServices,
  createBackendPlugin,
  HttpAuthService,
} from '@backstage/backend-plugin-api';
import { InputError, NotFoundError } from '@backstage/errors';
import { previewProject } from '@internal/golden-path-engine';
import express from 'express';
import Router from 'express-promise-router';
import { Approval, approvalKey, runApprovalGate } from './approvalGate';
import {
  answersSchema,
  NewProjectOptions,
  prepareProject,
  readPlatform,
} from './newProject';
import { ProjectRegistry } from './projectRegistry';

/**
 * POST /preview shows the golden path of a new project before it is created.
 * GET /approvals/<project> shows why its newest commit is deployed, or not.
 */
export function createRouter(
  options: NewProjectOptions & {
    httpAuth: HttpAuthService;
    cache: CacheService;
  },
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
  router.get('/approvals/:project', async (req, res) => {
    await options.httpAuth.credentials(req, { allow: ['user'] });
    const { project } = req.params;
    const approval = await options.cache.get<Approval>(approvalKey(project));
    if (!approval) throw new NotFoundError(`no result for "${project}" yet`);
    res.json(approval);
  });
  return router;
}

export default createBackendPlugin({
  pluginId: 'golden-path',
  register(env) {
    env.registerInit({
      deps: {
        cache: coreServices.cache,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        reader: coreServices.urlReader,
        scheduler: coreServices.scheduler,
        userInfo: coreServices.userInfo,
      },
      async init({
        cache,
        config,
        httpAuth,
        httpRouter,
        logger,
        reader,
        scheduler,
        userInfo,
      }) {
        const platformUrl = config.getString('idp.platform');
        httpRouter.use(
          createRouter({ platformUrl, cache, httpAuth, reader, userInfo }),
        );

        // Only in the cluster, so that a portal on a laptop approves nothing.
        if (config.getOptionalBoolean('idp.automaticApproval')) {
          const registry = ProjectRegistry.fromConfig(config);
          await scheduler.scheduleTask({
            id: 'approval-gate',
            frequency: { minutes: 2 },
            timeout: { minutes: 10 },
            initialDelay: { seconds: 20 },
            fn: () =>
              runApprovalGate({
                registry,
                cache,
                logger,
                platform: () => readPlatform(platformUrl, reader),
              }),
          });
        }
      },
    });
  },
});
