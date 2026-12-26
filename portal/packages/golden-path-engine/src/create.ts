import { stringify } from 'yaml';
import { checkProject } from './check';
import { IdpError, throwIfAny } from './errors';
import { createLock, LOCK_FILE, writeLock } from './lock';
import { selectModules } from './modules';
import {
  describeRecommendation,
  goldenPathId,
  Match,
  Needs,
  recommend,
  Recommendation,
} from './recommend';
import { render } from './render';
import { resolveProject } from './resolve';
import { createPasswords } from './secrets';
import { FileMap, GoldenPath, Platform, Project } from './types';

export interface NewProject {
  name: string;
  description?: string;
  owner: string;
  system?: string;
  requirements: Needs['requirements'];
  /** The developer's choice, such as "java-monolith-vm@1.0.0". Default: the best match. */
  goldenPath?: string;
  /** Only what the developer chose. The golden path has a default for the rest. */
  options: Record<string, string | undefined>;
  services: { name: string; port?: number; database?: boolean }[];
}

/** Every file of a new project, ready for the first commit. */
export function createProject(
  project: NewProject,
  platform: Platform,
): FileMap {
  const answer = findGoldenPaths(project, platform);
  const { best, others } = answer;
  if (!project.goldenPath) {
    if (best.length !== 1) {
      throw new IdpError([describeRecommendation(answer, platform)]);
    }
    return createFiles(project, best[0], platform).files;
  }
  const chosen = [...best, ...others].find(
    match => goldenPathId(match.goldenPath) === project.goldenPath,
  );
  if (!chosen) {
    throw new IdpError([
      `${project.goldenPath} does not fit these needs, or it was changed. Go back and look at the golden path again.`,
    ]);
  }
  return createFiles(project, chosen, platform).files;
}

export function findGoldenPaths(
  { requirements, options, services }: NewProject,
  platform: Platform,
): Recommendation {
  const wanted: Record<string, string> = {};
  for (const [option, value] of Object.entries(options)) {
    if (value) wanted[option] = value;
  }
  if (services.some(s => s.database)) wanted.database = 'postgres';
  return recommend({ requirements, options: wanted }, platform);
}

/** The preview uses this too, so it always shows what is really created. */
export function createFiles(
  project: NewProject,
  { goldenPath, options }: Match,
  platform: Platform,
) {
  const { services } = project;
  const files: FileMap = new Map();
  files.set('idp.yaml', projectFile({ ...project, goldenPath, options }));
  // Each language has its own usual amount of memory.
  const values = Object.assign(
    {},
    ...selectModules(goldenPath, options, platform).map(m => m.values),
  );
  for (const service of services) {
    files.set(
      `score/${service.name}.yaml`,
      stringify(workload(service, values)),
    );
  }

  const resolved = resolveProject(files, platform);
  const generated = render(resolved, platform);
  for (const file of generated) files.set(file.path, file.content);
  files.set(LOCK_FILE, writeLock(createLock(resolved, generated, platform)));
  const passwords = createPasswords(resolved, files, platform);
  for (const [path, content] of passwords) files.set(path, content);
  throwIfAny(checkProject(files, platform));
  return { files, resolved, generated, passwords };
}

/** The first idp.yaml. Later, the team owns it. */
export function projectFile(project: {
  name: string;
  description?: string;
  owner: string;
  system?: string;
  goldenPath: GoldenPath;
  options: Record<string, string>;
  settings?: Project['settings'];
  services: { name: string }[];
  existingCode?: Project['existingCode'];
}) {
  const { name, description, owner, system, goldenPath } = project;
  return `# What this project needs. After a change: idp.sh render <this folder>\n${stringify(
    {
      apiVersion: 'idp/v1',
      kind: 'Project',
      metadata: { name, description, owner, system },
      requirements: goldenPath.fits,
      goldenPath: goldenPathId(goldenPath),
      options: project.options,
      settings: project.settings,
      services: project.services.map(s => s.name),
      existingCode: project.existingCode,
      environments: ['dev'],
    },
  )}`;
}

export function workload(
  { name, port = 8080, database }: NewProject['services'][0],
  values: Record<string, string>,
) {
  return {
    apiVersion: 'score.dev/v1b1',
    metadata: { name },
    service: { ports: { http: { port, targetPort: 8080 } } },
    containers: {
      app: {
        image: '.',
        resources: {
          requests: { cpu: '50m', memory: values['runtime.memoryRequest'] },
          limits: { cpu: '500m', memory: values['runtime.memoryLimit'] },
        },
      },
    },
    ...(database ? { resources: { db: { type: 'postgres' } } } : {}),
  };
}
