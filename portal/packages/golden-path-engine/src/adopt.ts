import path from 'path';
import { stringify } from 'yaml';
import { ByHand, ChangeResult, diff, finish } from './change';
import { projectFile, workload } from './create';
import { IdpError, throwIfAny } from './errors';
import { LOCK_FILE } from './lock';
import { Dependency, findApplications, MavenApplication } from './maven';
import { selectModules } from './modules';
import { planChanges } from './plan';
import { goldenPathId } from './recommend';
import { render } from './render';
import { resolveProject } from './resolve';
import { FileMap, GoldenPath, Platform, ResolvedProject } from './types';

/** What the platform found in a repository, and what it suggests. */
export interface FoundProject {
  language: 'java';
  javaVersion?: number;
  springBoot?: string;
  services: { path: string; name: string; database: boolean; port: number }[];
  /** Files that stay, with what that means. */
  existing: { title: string; note: string; paths: string[] }[];
  /** The suggested golden path first. */
  goldenPaths: {
    id: string;
    title: string;
    description: string;
    fits: GoldenPath['fits'];
    options: { name: string; value: string; allowed: string[] }[];
    canAddDatabases: boolean;
  }[];
}

/** What the developer confirmed or corrected. */
export interface Adoption {
  name: string;
  description?: string;
  owner: string;
  system?: string;
  goldenPath: string;
  options?: Record<string, string>;
  /** "path" is one of the places that were found. */
  services: { path: string; name: string; database?: boolean }[];
  /** Only for a VM. */
  port?: number;
}

/** Something that only the team can do, because it changes its own code. */
export interface Todo {
  title: string;
  file?: string;
  /** Ready to copy into the file. */
  snippet?: string;
}

const OLDEST_SPRING_BOOT = [2, 7];
const IN_MEMORY = ['h2', 'hsqldb', 'derby'];
const DATABASES: Record<string, string> = {
  'mysql-connector-j': 'MySQL',
  'mysql-connector-java': 'MySQL',
  'mariadb-java-client': 'MariaDB',
  'mssql-jdbc': 'SQL Server',
  ojdbc8: 'Oracle',
  ojdbc11: 'Oracle',
};

const inTheWay = (file: string) =>
  `${file} exists already, but the platform needs this name. Rename or remove it first.`;

export function inspectProject(
  files: FileMap,
  platform: Platform,
): FoundProject {
  const applications = findOrExplain(files);
  const existing = findExisting(files);
  const services = nameServices(applications).map(({ name, app }) => ({
    path: app.path,
    name,
    // With several drivers, PostgreSQL is probably only one of the choices.
    database:
      app.dependencies.has('postgresql') &&
      ![...IN_MEMORY, ...Object.keys(DATABASES)].some(d =>
        app.dependencies.has(d),
      ),
    port: portOf(app),
  }));

  const preferred =
    services.length > 1 || existing.some(e => e.title === 'Kubernetes files')
      ? 'microservices'
      : 'monolith';
  const goldenPaths = [...platform.goldenPaths.values()]
    .filter(({ fits }) => fits.language === 'java')
    .flatMap(goldenPath => {
      const options = offeredOptions(goldenPath, platform);
      return options
        ? [
            {
              id: goldenPathId(goldenPath),
              title: goldenPath.metadata.title,
              description: goldenPath.metadata.description,
              fits: goldenPath.fits,
              options: options.filter(({ name }) => name !== 'database'),
              canAddDatabases: options.some(({ name }) => name === 'database'),
            },
          ]
        : [];
    })
    // A monolith has exactly one service.
    .filter(
      ({ fits }) => services.length === 1 || fits.architecture !== 'monolith',
    )
    .sort(
      (a, b) =>
        Number(b.fits.architecture === preferred) -
        Number(a.fits.architecture === preferred),
    );

  return {
    language: 'java',
    javaVersion:
      Math.max(...applications.map(a => a.javaVersion ?? 0)) || undefined,
    springBoot: applications.find(a => a.springBoot)?.springBoot,
    services,
    existing,
    goldenPaths,
  };
}

/** The options that also work with existing code, or undefined if none does. */
export function offeredOptions(goldenPath: GoldenPath, platform: Platform) {
  const defaults = Object.fromEntries(
    Object.entries(goldenPath.options).map(([k, v]) => [k, v.default]),
  );
  const works = (options: Record<string, string>) => {
    try {
      return Boolean(selectModules(goldenPath, options, platform, true));
    } catch (error) {
      if (error instanceof IdpError) return false;
      throw error;
    }
  };
  if (!works(defaults)) return undefined;
  return Object.entries(goldenPath.options).map(([name, option]) => ({
    name,
    value: option.default,
    allowed: option.allowed.filter(v => works({ ...defaults, [name]: v })),
  }));
}

/**
 * Adds the platform to an existing project. Files that are there already are
 * never changed: the result says what the team should look at.
 */
export function adoptProject(
  existing: FileMap,
  adoption: Adoption,
  platform: Platform,
): ChangeResult & { result: FileMap } {
  const applications = findOrExplain(existing);
  const goldenPath = [...platform.goldenPaths.values()].find(
    gp => goldenPathId(gp) === adoption.goldenPath,
  );
  if (!goldenPath) {
    throw new IdpError([
      `there is no golden path ${adoption.goldenPath} any more. Go back and choose again.`,
    ]);
  }
  if (!adoption.services.length) throw new IdpError(['choose a service']);
  const chosen = adoption.services.map(service => {
    const app = applications.find(a => a.path === service.path);
    if (!app) {
      throw new IdpError([`there is no application in "${service.path}"`]);
    }
    return { ...service, app };
  });

  const options = Object.fromEntries(
    Object.entries(goldenPath.options).map(([name, option]) => [
      name,
      adoption.options?.[name] ?? option.default,
    ]),
  );
  if (chosen.some(s => s.database)) options.database = 'postgres';
  const wanted: FileMap = new Map(existing);
  const settings = chooseJava(
    chosen.map(s => s.app),
    platform,
  );
  wanted.set(
    'idp.yaml',
    projectFile({
      ...adoption,
      description:
        adoption.description?.replace(/\s+/g, ' ').trim().slice(0, 200) ||
        undefined,
      goldenPath,
      options,
      settings,
      existingCode: Object.fromEntries(
        chosen.map(({ name, app: { folder, module } }) => [
          name,
          { folder, module },
        ]),
      ),
    }),
  );
  const values = Object.assign(
    {},
    ...selectModules(goldenPath, options, platform, true).map(m => m.values),
  );
  for (const { name, database } of chosen) {
    const file = `score/${name}.yaml`;
    if (existing.has(file)) throw new IdpError([inTheWay(file)]);
    const port = goldenPath.fits.target === 'vm' ? adoption.port : undefined;
    wanted.set(file, stringify(workload({ name, database, port }, values)));
  }

  const after = resolveProject(wanted, platform);
  const generated = render(after, platform);
  const byHand: ByHand[] = [];
  const problems: string[] = [];
  const result: FileMap = new Map(wanted);
  // "readme.md" and "README.md" are the same file on Windows and macOS.
  const names = new Map([...existing.keys()].map(n => [n.toLowerCase(), n]));
  for (const { file, action } of planChanges(wanted, generated)) {
    const similar = names.get(file.path.toLowerCase());
    if (action === 'create' && !similar) result.set(file.path, file.content);
    else if (action === 'create' && similar) {
      if (file.mode !== 'once') problems.push(inTheWay(similar));
    } else if (action === 'keep-edited') {
      byHand.push({
        path: file.path,
        reason: 'existing',
        diff: diff(file.path, existing.get(file.path)!, file.content),
      });
    } else if (action !== 'unchanged') problems.push(inTheWay(file.path));
  }
  throwIfAny(problems);

  const { notes, todo } = advise(chosen, after, platform);
  return {
    ...finish(existing, result, after, generated, platform),
    summary: [
      `golden path: ${goldenPath.metadata.title}`,
      ...chosen.map(
        ({ name, path: folder, database }) =>
          `${name}: the code in ${folder === '.' ? 'the root folder' : folder}${
            database ? ', with a new empty database' : ''
          }`,
      ),
    ],
    byHand,
    notes,
    todo,
    result,
  };
}

function findOrExplain(files: FileMap): MavenApplication[] {
  if (files.has('idp.yaml') || files.has(LOCK_FILE)) {
    throw new IdpError([
      'this project already uses the platform. Use "Change project".',
    ]);
  }
  const applications = findApplications(files);
  if (applications.length) return applications;
  const has = (pattern: RegExp) => [...files.keys()].some(f => pattern.test(f));
  if (has(/(^|\/)pom\.xml$/)) {
    throw new IdpError([
      'there is a pom.xml, but no class with @SpringBootApplication. Only Spring Boot applications can join.',
    ]);
  }
  throw new IdpError([
    has(/(^|\/)build\.gradle(\.kts)?$/)
      ? 'this project uses Gradle. Only Maven projects can join until now.'
      : 'there is no pom.xml. Only Java projects with Maven and Spring Boot can join until now.',
  ]);
}

function nameServices(applications: MavenApplication[]) {
  const used = new Set<string>();
  return applications.map(app => {
    const slug = path.posix
      .basename(app.path)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^[^a-z]+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '');
    const base = app.path === '.' || slug.length < 2 ? 'app' : slug;
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base.slice(0, 36)}-${i}`;
    used.add(name);
    return { name, app };
  });
}

/** Also from "${PORT:9090}". */
function portOf({ settings }: MavenApplication) {
  const port = Number(
    /^(?:\$\{[^:}]+:)?(\d+)\}?$/.exec(settings.get('server.port') ?? '')?.[1],
  );
  return port >= 1024 && port <= 65535 ? port : 8080;
}

function findExisting(files: FileMap): FoundProject['existing'] {
  const names = [...files.keys()].sort();
  const some = (pattern: RegExp) => names.filter(name => pattern.test(name));
  return [
    {
      title: 'Dockerfile',
      note: 'stays. The platform adds its own Dockerfile in "services" and uses that one.',
      paths: some(/(^|\/)Dockerfile$/),
    },
    {
      title: 'Build files',
      note: 'stay, and keep running. Switch off what now happens twice, such as publishing or deploying.',
      paths: some(
        /^(\.github\/workflows\/[^/]+\.ya?ml|Jenkinsfile|\.gitlab-ci\.yml|azure-pipelines\.yml)$/,
      ),
    },
    {
      title: 'Docker Compose files',
      note: 'stay, for example to work on a laptop. The platform does not use them.',
      paths: some(/(^|\/)(docker-)?compose[\w.-]*\.ya?ml$/),
    },
    {
      title: 'Kubernetes files',
      note: 'stay, but only "deploy/k8s" is deployed. Copy what you still need to "deploy/k8s/extra".',
      paths: names.filter(
        name =>
          /(^|\/)Chart\.yaml$/.test(name) ||
          (/\.ya?ml$/.test(name) &&
            /^kind: (Deployment|StatefulSet)\s*$/m.test(files.get(name)!)),
      ),
    },
  ].filter(({ paths }) => paths.length);
}

/** The company default, or the first allowed version that can build the code. */
function chooseJava(applications: MavenApplication[], platform: Platform) {
  const { default: usual, allowed = [] } =
    platform.standards.settings.javaVersion;
  const needed = Math.max(...applications.map(a => a.javaVersion ?? 0));
  if (Number(usual) >= needed) return undefined;
  const version = allowed
    .map(Number)
    .sort((a, b) => a - b)
    .find(v => v >= needed);
  if (!version) {
    throw new IdpError([
      `the code needs Java ${needed}, but the company allows only ${allowed.join(
        ' and ',
      )}`,
    ]);
  }
  return { javaVersion: version };
}

const xml = ({ groupId, artifactId, scope }: Dependency) =>
  [
    '<dependency>',
    `  <groupId>${groupId}</groupId>`,
    `  <artifactId>${artifactId}</artifactId>`,
    ...(scope ? [`  <scope>${scope}</scope>`] : []),
    '</dependency>',
  ].join('\n');

/** What the platform cannot do itself, because it never changes the code. */
function advise(
  services: { name: string; database?: boolean; app: MavenApplication }[],
  resolved: ResolvedProject,
  platform: Platform,
) {
  const todo: Todo[] = [];
  const notes: string[] = [];
  const java = resolved.settings.javaVersion;
  for (const { name, database, app } of services) {
    const file = path.posix.join(app.path, 'pom.xml');
    const needed = resolved.slots['maven.dependencies'] as Dependency[];
    const missing = needed.filter(d => !app.dependencies.has(d.artifactId));
    if (database && !app.dependencies.has('postgresql')) {
      missing.push({
        groupId: 'org.postgresql',
        artifactId: 'postgresql',
        scope: 'runtime',
      });
    }
    if (missing.length) {
      todo.push({
        title: `${name}: add ${missing.map(d => d.artifactId).join(' and ')}`,
        file,
        snippet: missing.map(xml).join('\n'),
      });
    }
    if (!app.hasPlugin) {
      todo.push({
        title: `${name}: add the plugin that makes an executable file`,
        file,
        snippet: [
          '<plugin>',
          '  <groupId>org.springframework.boot</groupId>',
          '  <artifactId>spring-boot-maven-plugin</artifactId>',
          '</plugin>',
        ].join('\n'),
      });
    }

    const { springBoot, dependencies, settings, javaVersion } = app;
    const [major, minor] = (springBoot ?? '').split('.').map(Number);
    const [oldMajor, oldMinor] = OLDEST_SPRING_BOOT;
    if (major < oldMajor || (major === oldMajor && minor < oldMinor)) {
      todo.push({
        title: `${name}: update Spring Boot ${springBoot} to ${oldMajor}.${oldMinor}.18 or newer. Older versions do not work with Java ${java}`,
        file,
      });
    } else if (
      springBoot &&
      major <
        Number(
          `${platform.standards.settings.springBootVersion.default}`.split(
            '.',
          )[0],
        )
    ) {
      notes.push(
        `${name} uses Spring Boot ${springBoot}. The image scan stops the build when an old library has a critical problem. Then update Spring Boot first.`,
      );
    }
    if (javaVersion && javaVersion < Number(java)) {
      notes.push(
        `${name} is written for Java ${javaVersion}. The platform builds and runs it with Java ${java}.`,
      );
    }
    const context = settings.get('server.servlet.context-path');
    if (context && context !== '/') {
      todo.push({
        title: `${name}: remove server.servlet.context-path. The platform looks for the health checks at /actuator, not at ${context}/actuator`,
      });
    }
    if (dependencies.has('spring-boot-starter-security')) {
      todo.push({
        title: `${name}: let Spring Security allow /actuator/health/** and /actuator/prometheus without signing in, or the platform thinks that the service is down`,
      });
    }
    const other = Object.keys(DATABASES).find(d => dependencies.has(d));
    if (other) {
      notes.push(
        `${name} can use ${DATABASES[other]}. The platform creates only PostgreSQL. For a database of your own, set its address in "variables" of score/${name}.yaml.`,
      );
    } else if (dependencies.has('postgresql') && !database) {
      notes.push(
        `${name} can use PostgreSQL, but gets no new database here. For one of your own, set its address in "variables" of score/${name}.yaml.`,
      );
    }
    if (database) {
      notes.push(
        `The database of ${name} is new and empty. Copy your data yourself.`,
      );
    }
  }
  notes.push(
    'The build runs your tests. They cannot use a real database there.',
  );
  return { todo, notes };
}
