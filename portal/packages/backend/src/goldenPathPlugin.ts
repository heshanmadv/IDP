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
  adoptionSchema,
  existingSchema,
  inspectExisting,
  prepareAdoption,
} from './adoptProject';
import {
  asInputError,
  changeSchema,
  getProject,
  listProjects,
  prepareChange,
  previewOf,
} from './changeProject';
import {
  answersSchema,
  NewProjectOptions,
  prepareProject,
  readPlatform,
} from './newProject';
import { ProjectRegistry } from './projectRegistry';
import { listUpdates } from './updateProjects';
import type { z } from 'zod/v3';

/**
 * POST /preview shows the golden path of a new project before it is created.
 * GET /projects lists the projects that the user may change, GET /projects/<name>
 * shows the choices of one, and POST /changes/preview shows what a change does.
 * POST /existing/inspect and /existing/preview do the same for a repository that
 * is not on the platform yet.
 * GET /updates shows the platform team which projects need an update.
 * GET /approvals/<project> shows why its newest commit is deployed, or not.
 */
export function createRouter(
  options: NewProjectOptions & {
    httpAuth: HttpAuthService;
    cache: CacheService;
    registry: ProjectRegistry;
  },
) {
  const router = Router();
  const user = (req: express.Request) =>
    options.httpAuth.credentials(req, { allow: ['user'] });
  router.use(express.json());
  router.post('/preview', async (req, res) => {
    const credentials = await user(req);
    const { project, platform } = await prepareProject(
      parseBody(answersSchema, req.body),
      credentials,
      options,
    );
    try {
      res.json(previewProject(project, platform));
    } catch (error) {
      asInputError(error); // for example a service name that is too long
    }
  });
  router.get('/projects', async (req, res) => {
    res.json(await listProjects(await user(req), options));
  });
  router.get('/projects/:project', async (req, res) => {
    const credentials = await user(req);
    res.json(
      await getProject(req.params.project, credentials, options).catch(
        asInputError,
      ),
    );
  });
  router.post('/changes/preview', async (req, res) => {
    const credentials = await user(req);
    const change = parseBody(changeSchema, req.body);
    res.json(
      previewOf(
        await prepareChange(change, credentials, options).catch(asInputError),
      ),
    );
  });
  router.post('/existing/inspect', async (req, res) => {
    const credentials = await user(req);
    const existing = parseBody(existingSchema, req.body);
    res.json(
      await inspectExisting(existing, credentials, options).catch(asInputError),
    );
  });
  router.post('/existing/preview', async (req, res) => {
    const credentials = await user(req);
    const adoption = parseBody(adoptionSchema, req.body);
    res.json(
      previewOf(
        await prepareAdoption(adoption, credentials, options).catch(
          asInputError,
        ),
      ),
    );
  });
  router.get('/updates', async (req, res) => {
    res.json(await listUpdates(await user(req), options));
  });
  router.get('/approvals/:project', async (req, res) => {
    await user(req);
    const { project } = req.params;
    const approval = await options.cache.get<Approval>(approvalKey(project));
    if (!approval) throw new NotFoundError(`no result for "${project}" yet`);
    res.json(approval);
  });
  return router;
}

function parseBody<T extends z.ZodTypeAny>(
  schema: T,
  body: unknown,
): z.infer<T> {
  const answer = schema.safeParse(body);
  if (answer.success) return answer.data;
  throw new InputError(
    answer.error.issues
      .map(({ path, message }) => `${path.join('.')}: ${message}`)
      .join('\n'),
  );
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
        const registry = ProjectRegistry.fromConfig(config);
        httpRouter.use(
          createRouter({
            platformUrl,
            cache,
            httpAuth,
            reader,
            registry,
            userInfo,
          }),
        );

        // Only in the cluster, so that a portal on a laptop approves nothing.
        if (config.getOptionalBoolean('idp.automaticApproval')) {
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
