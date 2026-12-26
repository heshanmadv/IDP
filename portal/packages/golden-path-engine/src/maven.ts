import { XMLParser } from 'fast-xml-parser';
import path from 'path';
import { parseAllDocuments } from 'yaml';
import { FileMap } from './types';

export interface Dependency {
  groupId: string;
  artifactId: string;
  version?: string;
  type?: string;
  scope?: string;
}

interface Pom {
  folder: string;
  artifactId: string;
  /** The parent can be a file in the same repository. */
  parent?: Dependency & { relativePath?: string };
  properties: Record<string, string>;
  dependencies: Dependency[];
  managed: Dependency[];
  plugins: Dependency[];
  modules: string[];
}

/** One Spring Boot application in a repository. */
export interface MavenApplication {
  /** Its folder, seen from the root of the repository. */
  path: string;
  /** Where the build starts. */
  folder: string;
  module?: string;
  javaVersion?: number;
  springBoot?: string;
  /** Without the ones that only tests use. */
  dependencies: Set<string>;
  hasPlugin: boolean;
  /** Settings of the application, such as "server.port". */
  settings: Map<string, string>;
}

const { join } = path.posix;
const POM = /(^|\/)pom\.xml$/;
/** Files of tests and results of a build are not part of the project. */
const IGNORED = /(^|\/)(src|target|node_modules)\//;
const BOOT = 'org.springframework.boot';

const parser = new XMLParser({ parseTagValue: false, processEntities: false });

/** Finds every application by its class with @SpringBootApplication. */
export function findApplications(files: FileMap): MavenApplication[] {
  const poms = new Map<string, Pom>();
  for (const [name, text] of files) {
    if (POM.test(name) && !IGNORED.test(name)) {
      const pom = parsePom(path.posix.dirname(name), text);
      if (pom) poms.set(pom.folder, pom);
    }
  }
  return [...poms.values()]
    .filter(({ folder }) => hasApplication(files, folder))
    .sort((a, b) => (a.folder < b.folder ? -1 : 1))
    .map(pom => describeApplication(pom, poms, files));
}

function hasApplication(files: FileMap, folder: string) {
  const code = join(folder, 'src/main/');
  return [...files].some(
    ([name, text]) =>
      name.startsWith(code) &&
      /\.(java|kt)$/.test(name) &&
      /^\s*@(\w+\.)*SpringBootApplication\b/m.test(text),
  );
}

function describeApplication(
  pom: Pom,
  poms: Map<string, Pom>,
  files: FileMap,
): MavenApplication {
  const parents = withParents(pom, poms);
  const read = (text: string | undefined, depth = 0): string | undefined =>
    text?.replace(/\$\{([^}]+)\}/g, (whole, key) => {
      const value = parents.find(p => p.properties[key])?.properties[key];
      return (depth < 5 && read(value, depth + 1)) || whole;
    });

  const springBoot =
    parents.find(p => p.parent?.artifactId === 'spring-boot-starter-parent')
      ?.parent?.version ??
    parents
      .flatMap(p => [...p.managed, ...p.plugins])
      .find(
        d =>
          d.groupId === BOOT &&
          d.version &&
          ['spring-boot-dependencies', 'spring-boot-maven-plugin'].includes(
            d.artifactId,
          ),
      )?.version;
  const java = read(
    [
      'maven.compiler.release',
      'java.version',
      'maven.compiler.source',
      'maven.compiler.target',
    ]
      .map(key => parents.find(p => p.properties[key])?.properties[key])
      .find(Boolean),
  );
  const javaVersion = Number(java?.replace(/^1\./, ''));

  const folder = buildFolder(pom.folder, poms);
  const module = path.posix.relative(folder, pom.folder);
  return {
    path: pom.folder,
    folder,
    module: module || undefined,
    javaVersion: Number.isInteger(javaVersion) ? javaVersion : undefined,
    springBoot: read(springBoot),
    dependencies: dependenciesOf(pom, poms),
    hasPlugin: parents.some(p =>
      p.plugins.some(
        ({ artifactId }) => artifactId === 'spring-boot-maven-plugin',
      ),
    ),
    settings: readSettings(files, join(pom.folder, 'src/main/resources')),
  };
}

function parsePom(folder: string, text: string): Pom | undefined {
  let project: any;
  try {
    project = parser.parse(text)?.project;
  } catch {
    return undefined;
  }
  if (!project) return undefined;
  const list = (parent: any, name: string): any[] =>
    [parent?.[name] ?? []].flat();
  return {
    folder,
    artifactId: `${project.artifactId}`,
    parent: project.parent,
    properties: project.properties || {},
    dependencies: list(project.dependencies, 'dependency'),
    managed: list(project.dependencyManagement?.dependencies, 'dependency'),
    plugins: list(project.build?.plugins, 'plugin'),
    modules: list(project.modules, 'module').map(String),
  };
}

/** The file itself, then its parents in the same repository. */
function withParents(pom: Pom, poms: Map<string, Pom>): Pom[] {
  const chain: Pom[] = [];
  for (
    let current: Pom | undefined = pom;
    current && !chain.includes(current);

  ) {
    chain.push(current);
    const { folder, parent }: Pom = current;
    if (!parent) break;
    const place = join(folder, parent.relativePath ?? '../pom.xml');
    const next = poms.get(POM.test(place) ? path.posix.dirname(place) : place);
    current = next?.artifactId === parent.artifactId ? next : undefined;
  }
  return chain;
}

/** Also what a module gets from other modules of the same repository. */
function dependenciesOf(
  pom: Pom,
  poms: Map<string, Pom>,
  seen = new Set<Pom>(),
): Set<string> {
  const result = new Set<string>();
  if (seen.has(pom)) return result;
  seen.add(pom);
  for (const { dependencies } of withParents(pom, poms)) {
    for (const { artifactId, scope } of dependencies) {
      if (scope === 'test') continue;
      result.add(artifactId);
      const own = [...poms.values()].find(p => p.artifactId === artifactId);
      if (own) {
        for (const more of dependenciesOf(own, poms, seen)) result.add(more);
      }
    }
  }
  return result;
}

/** The highest folder whose build includes this one. */
function buildFolder(folder: string, poms: Map<string, Pom>): string {
  const above = [...poms.values()].find(p =>
    p.modules.some(module => {
      const place = join(p.folder, module);
      return folder === (POM.test(place) ? path.posix.dirname(place) : place);
    }),
  );
  return above && above.folder !== folder
    ? buildFolder(above.folder, poms)
    : folder;
}

function readSettings(files: FileMap, folder: string): Map<string, string> {
  const settings = new Map<string, string>();
  const add = (value: unknown, name: string) => {
    if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        add(inner, name ? `${name}.${key}` : key);
      }
    } else if (value !== null && value !== undefined) {
      settings.set(name, `${value}`);
    }
  };
  for (const name of ['application.yaml', 'application.yml']) {
    const text = files.get(join(folder, name));
    if (!text) continue;
    try {
      // The next documents are usually for one profile only.
      add(parseAllDocuments(text)[0]?.toJS(), '');
    } catch {
      // Not needed: these settings only improve the advice.
    }
  }
  // Spring Boot lets this file win.
  const properties = files.get(join(folder, 'application.properties')) ?? '';
  for (const line of properties.split(/\r?\n/)) {
    const [, key, value] =
      /^\s*([^#!\s=:]+)\s*[=:]\s*(.*?)\s*$/.exec(line) ?? [];
    if (key) settings.set(key, value);
  }
  return settings;
}
