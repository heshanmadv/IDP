import {
  BackstageCredentials,
  UrlReaderService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import { loadPlatform, NewProject } from '@internal/golden-path-engine';
import { z } from 'zod/v3';
import { PLATFORM_ADMIN_GROUP } from './permissionPolicy';

export const TEAM = 'group:default/';

/** What the developer fills in: templates/adaptive-project/template.yaml */
export const answersSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  owner: z.string().describe('For example group:default/team-orders'),
  system: z.string().optional(),
  language: z.string(),
  architecture: z.string(),
  registry: z.string().optional(),
  discovery: z.string().optional(),
  monitoring: z.string().optional(),
  services: z
    .array(z.object({ name: z.string(), database: z.boolean().optional() }))
    .optional()
    .describe('Not needed for a monolith'),
  port: z.number().optional().describe('Port of a monolith'),
  goldenPath: z
    .string()
    .optional()
    .describe('Name and version. Default: the best match'),
});
export type Answers = z.infer<typeof answersSchema>;

/** Golden paths, modules and company standards from the branch in the address. */
export async function readPlatform(
  platformUrl: string,
  reader: Pick<UrlReaderService, 'readTree'>,
) {
  const { files, commit } = await readFiles(platformUrl, reader);
  return loadPlatform(files, commit);
}

/** Every file of a folder in Git, and the commit. */
export async function readFiles(
  url: string,
  reader: Pick<UrlReaderService, 'readTree'>,
) {
  const tree = await reader.readTree(url);
  const files = await Promise.all(
    (
      await tree.files()
    ).map(
      async file =>
        [file.path, (await file.content()).toString('utf8')] as const,
    ),
  );
  return { files: new Map(files), commit: tree.etag };
}

/** Only a member of the team, or of the platform team, may do this. */
export async function checkTeam(
  owner: string,
  credentials: BackstageCredentials,
  userInfo: UserInfoService,
) {
  const { userEntityRef, ownershipEntityRefs } = await userInfo.getUserInfo(
    credentials,
  );
  if (!owner.startsWith(TEAM)) throw new InputError(`${owner} is not a team`);
  if (
    !ownershipEntityRefs.includes(owner) &&
    !ownershipEntityRefs.includes(PLATFORM_ADMIN_GROUP)
  ) {
    throw new NotAllowedError(
      `${userEntityRef} is not a member of ${owner}, and cannot create or change its projects`,
    );
  }
  return userEntityRef;
}

export interface NewProjectOptions {
  /** Address of the platform folder in Git. */
  platformUrl: string;
  reader: Pick<UrlReaderService, 'readTree'>;
  userInfo: UserInfoService;
}

/**
 * Turns the form into input for the engine. The preview and the creation both
 * use this. The team is checked here, because a form can be bypassed.
 */
export async function prepareProject(
  answers: Answers,
  credentials: BackstageCredentials,
  { platformUrl, reader, userInfo }: NewProjectOptions,
) {
  const { owner, language, architecture, registry, monitoring } = answers;
  await checkTeam(owner, credentials, userInfo);
  const platform = await readPlatform(platformUrl, reader);

  // The preview also gets answers from before a change of the architecture.
  const monolith = architecture === 'monolith';
  const project: NewProject = {
    name: answers.name,
    description: answers.description,
    owner: owner.slice(TEAM.length),
    system: answers.system?.split('/').pop(),
    requirements: { language, architecture },
    goldenPath: answers.goldenPath,
    options: {
      registry,
      monitoring,
      discovery: monolith ? undefined : answers.discovery,
    },
    services: monolith
      ? [{ name: 'app', port: answers.port }]
      : answers.services ?? [],
  };
  return { project, platform };
}
