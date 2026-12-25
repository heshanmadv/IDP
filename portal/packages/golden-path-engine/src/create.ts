import { stringify } from 'yaml';
import { checkProject } from './check';
import { IdpError, throwIfAny } from './errors';
import { createLock, LOCK_FILE, writeLock } from './lock';
import { describeRecommendation, recommend } from './recommend';
import { render } from './render';
import { resolveProject } from './resolve';
import { createPasswords } from './secrets';
import { FileMap, Platform, Project } from './types';

export interface NewProject {
  name: string;
  description?: string;
  owner: string;
  system?: string;
  requirements: Project['requirements'];
  /** Only what the developer chose. The golden path has a default for the rest. */
  options: Record<string, string | undefined>;
  services: { name: string; port?: number; database?: boolean }[];
}

/** Every file of a new project, ready for the first commit. */
export function createProject(
  project: NewProject,
  platform: Platform,
): FileMap {
  const { name, description, owner, system, requirements, services } = project;
  const options: Record<string, string> = {};
  for (const [option, value] of Object.entries(project.options)) {
    if (value) options[option] = value;
  }
  if (services.some(s => s.database)) options.database = 'postgres';

  const answer = recommend({ requirements, options }, platform);
  if (answer.best.length !== 1) {
    throw new IdpError([describeRecommendation(answer, platform)]);
  }
  const [{ goldenPath, options: allOptions }] = answer.best;

  const files: FileMap = new Map();
  files.set(
    'idp.yaml',
    `# What this project needs. After a change: idp.sh render <this folder>\n${stringify(
      {
        apiVersion: 'idp/v1',
        kind: 'Project',
        metadata: { name, description, owner, system },
        requirements,
        goldenPath: `${goldenPath.metadata.name}@${goldenPath.metadata.version}`,
        options: allOptions,
        services: services.map(s => s.name),
        environments: ['dev'],
      },
    )}`,
  );
  for (const service of services) {
    files.set(`score/${service.name}.yaml`, stringify(workload(service)));
  }

  const resolved = resolveProject(files, platform);
  const generated = render(resolved, platform);
  for (const file of generated) files.set(file.path, file.content);
  files.set(LOCK_FILE, writeLock(createLock(resolved, generated, platform)));
  for (const [path, content] of createPasswords(resolved, files, platform)) {
    files.set(path, content);
  }
  throwIfAny(checkProject(files, platform));
  return files;
}

function workload({ name, port = 8080, database }: NewProject['services'][0]) {
  return {
    apiVersion: 'score.dev/v1b1',
    metadata: { name },
    service: { ports: { http: { port, targetPort: 8080 } } },
    containers: {
      app: {
        image: '.',
        resources: {
          requests: { cpu: '50m', memory: '256Mi' },
          limits: { cpu: '500m', memory: '512Mi' },
        },
      },
    },
    ...(database ? { resources: { db: { type: 'postgres' } } } : {}),
  };
}
