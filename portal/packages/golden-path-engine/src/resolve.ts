import { posix } from 'path';
import { IdpError, throwIfAny } from './errors';
import { selectModules } from './modules';
import { parseChecked } from './schema';
import {
  FileMap,
  Platform,
  Project,
  ResolvedProject,
  ResolvedService,
  ScoreWorkload,
} from './types';
import { renderString } from './template';
import { NOT_BUILT, readVersions, readVmVersion } from './versions';

/** Longest name that Kubernetes accepts for a Service. */
const MAX_NAME = 63;
/** A StatefulSet adds a hash to its name, and the result must fit in a label. */
const MAX_DATABASE_NAME = 52;

const JAVA_WORDS = new Set(
  (
    'abstract assert boolean break byte case catch char class const continue default do double ' +
    'else enum extends false final finally float for goto if implements import instanceof int ' +
    'interface long native new null package private protected public return short static strictfp ' +
    'super switch synchronized this throw throws transient true try void volatile while'
  ).split(' '),
);

/** Reads idp.yaml and score/*.yaml, then applies defaults and company standards. */
export function resolveProject(
  files: FileMap,
  platform: Platform,
): ResolvedProject {
  const project = parseChecked<Project>(
    files,
    'idp.yaml',
    platform.projectSchema,
  );
  const { standards } = platform;
  const problems: string[] = [];

  // ---- golden path
  const [pathName, version] = project.goldenPath.split('@');
  const goldenPath = platform.goldenPaths.get(pathName);
  if (!goldenPath) {
    throw new IdpError([
      `idp.yaml: unknown golden path "${pathName}". Available: ${[
        ...platform.goldenPaths.keys(),
      ].join(', ')}`,
    ]);
  }
  if (goldenPath.metadata.version !== version) {
    problems.push(
      `idp.yaml: golden path ${pathName} is now version ${goldenPath.metadata.version}, not ${version}. The platform team can update the project: Create -> Update projects.`,
    );
  }
  for (const [key, wanted] of Object.entries(project.requirements)) {
    const offered = goldenPath.fits[key as keyof typeof goldenPath.fits];
    if (offered !== wanted) {
      problems.push(
        `idp.yaml: ${pathName} is for ${key} "${offered}", you asked for "${wanted}"`,
      );
    }
  }

  if (
    project.requirements.architecture === 'monolith' &&
    project.services.length > 1
  ) {
    problems.push('idp.yaml: a monolith has exactly one service');
  }

  for (const name of project.services) {
    if (project.existingCode && !project.existingCode[name]) {
      problems.push(
        `idp.yaml: existingCode does not say where the code of "${name}" is`,
      );
    }
  }
  for (const name of Object.keys(project.existingCode ?? {})) {
    if (!project.services.includes(name)) {
      problems.push(`idp.yaml: existingCode has an unknown service "${name}"`);
    }
  }

  // ---- options: project choice, then golden path default
  const options: Record<string, string> = {};
  for (const [name, { default: value, allowed }] of Object.entries(
    goldenPath.options,
  )) {
    options[name] = project.options?.[name] ?? value;
    if (!allowed.includes(options[name])) {
      problems.push(
        `idp.yaml: options.${name} "${
          options[name]
        }" is not offered by ${pathName}. Choose: ${allowed.join(', ')}`,
      );
    }
  }
  for (const name of Object.keys(project.options ?? {})) {
    if (!goldenPath.options[name]) {
      problems.push(`idp.yaml: ${pathName} has no option "${name}"`);
    }
  }

  // ---- settings: project choice, then company default
  const settings: Record<string, string | number> = {};
  for (const [name, { default: value, allowed }] of Object.entries(
    standards.settings,
  )) {
    settings[name] = project.settings?.[name] ?? value;
    if (allowed && !allowed.includes(settings[name])) {
      problems.push(
        `idp.yaml: settings.${name} "${
          settings[name]
        }" is not allowed by the company standards. Choose: ${allowed.join(
          ', ',
        )}`,
      );
    }
  }
  for (const name of Object.keys(project.settings ?? {})) {
    if (!standards.settings[name]) {
      problems.push(`idp.yaml: unknown setting "${name}"`);
    }
  }
  if (
    !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)*$/.test(`${settings.javaBasePackage}`)
  ) {
    problems.push(
      `idp.yaml: settings.javaBasePackage "${settings.javaBasePackage}" is not a Java package name`,
    );
  }
  throwIfAny(problems);

  // ---- modules, and the values that they set
  const modules = selectModules(
    goldenPath,
    options,
    platform,
    Boolean(project.existingCode),
  );
  const base = {
    project: { ...project.metadata, description: describe(project) },
    requirements: project.requirements,
    goldenPath: goldenPath.metadata,
    options,
    settings,
    github: standards.github,
    jfrog: standards.jfrog,
  };
  const values: Record<string, string> = {};
  for (const m of modules) {
    for (const [key, text] of Object.entries(m.values ?? {})) {
      if (values[key] !== undefined) {
        problems.push(`two selected modules set "${key}"`);
      }
      values[key] = renderString(text, base);
    }
  }

  // ---- services
  const services: ResolvedService[] = [];
  for (const name of project.services) {
    try {
      const service = resolveService(name, files, platform, base, values, {
        ownCode: Boolean(project.existingCode),
      });
      const code = project.existingCode?.[name];
      if (code) {
        const { folder, module = '' } = code;
        service.code = { ...code, path: posix.join(folder, module) };
      }
      services.push(service);
    } catch (error) {
      if (!(error instanceof IdpError)) throw error;
      problems.push(...error.problems);
    }
  }
  // A service with a problem is missing here, so it may ask for one.
  const complete = services.length === project.services.length;
  if (
    options.database === 'postgres' &&
    complete &&
    !services.some(s => s.database)
  ) {
    problems.push(
      'idp.yaml: options.database is "postgres", but no service asks for it. Add this to its file in score/: resources: { db: { type: postgres } }',
    );
  }
  for (const path of files.keys()) {
    const name = /^score\/([^/]+)\.ya?ml$/.exec(path)?.[1];
    if (name && !project.services.includes(name)) {
      problems.push(`${path}: "${name}" is not in the services of idp.yaml`);
    }
  }

  const environments = project.environments.map(name => ({
    name,
    replicas: Math.max(
      1,
      ...standards.rules
        .filter(rule => rule.when.environment === name)
        .map(rule => rule.require.minReplicas),
    ),
  }));

  // Refused, because the rule would silently not be followed.
  for (const { name, replicas } of environments) {
    if (project.requirements.target === 'vm' && replicas > 1) {
      problems.push(
        `idp.yaml: "${name}" needs ${replicas} copies, but a VM runs one. Use a golden path for Kubernetes.`,
      );
    }
  }
  throwIfAny(problems);

  const context = { ...base, services, environments, values };
  return { ...context, modules, slots: fillSlots(modules, context) };
}

function describe(project: Project) {
  return project.metadata.description ?? `The ${project.metadata.name} project`;
}

function resolveService(
  name: string,
  files: FileMap,
  platform: Platform,
  base: {
    project: { name: string };
    requirements: { language: string; target: string };
    options: Record<string, string>;
    settings: Record<string, string | number>;
  },
  values: Record<string, string>,
  { ownCode }: { ownCode: boolean },
): ResolvedService {
  const file = `score/${name}.yaml`;
  const score = parseChecked<ScoreWorkload>(files, file, platform.scoreSchema);
  const problems: string[] = [];

  if (score.metadata.name !== name) {
    problems.push(`${file}: metadata.name must be "${name}"`);
  }
  const fullName = `${base.project.name}-${name}`;
  if (fullName.length > MAX_NAME) {
    problems.push(
      `${file}: "${fullName}" is ${fullName.length} characters, Kubernetes allows ${MAX_NAME}`,
    );
  }
  const packages = [base.project.name, name].map(n => n.replace(/-/g, ''));
  const reserved =
    base.requirements.language === 'java' && !ownCode
      ? packages.filter(p => JAVA_WORDS.has(p))
      : [];
  for (const word of reserved) {
    problems.push(`${file}: "${word}" is a reserved word in Java`);
  }

  // Parts of Score that we do not support yet are refused, never ignored.
  const ports = Object.values(score.service?.ports ?? {});
  if (ports.length !== 1) problems.push(`${file}: exactly one port is needed`);
  const containers = Object.values(score.containers);
  if (containers.length !== 1) {
    problems.push(`${file}: exactly one container is supported`);
  }
  const resources = Object.entries(score.resources ?? {});
  for (const [key, { type, ...rest }] of resources) {
    const more = Object.keys(rest);
    if (type !== 'postgres') {
      problems.push(
        `${file}: resource "${key}" of type "${type}" is not supported yet, only postgres`,
      );
    } else if (more.length) {
      problems.push(
        `${file}: "${more[0]}" of resource "${key}" is not supported yet`,
      );
    } else if (base.options.database === undefined) {
      problems.push(
        `${file}: asks for a database, but this golden path does not offer one`,
      );
    } else if (base.options.database !== 'postgres') {
      problems.push(
        `${file}: asks for a database. Set "database: postgres" in the options of idp.yaml`,
      );
    }
  }
  if (resources.length > 1) {
    problems.push(`${file}: only one database per service is supported`);
  }
  if (resources.length && `${fullName}-db`.length > MAX_DATABASE_NAME) {
    problems.push(
      `${file}: "${fullName}-db" is too long for a database, at most ${MAX_DATABASE_NAME} characters`,
    );
  }
  const container = containers[0];
  for (const key of Object.keys(container)) {
    if (!['image', 'variables', 'resources'].includes(key)) {
      problems.push(`${file}: "${key}" of a container is not supported yet`);
    }
  }
  if (container.image !== '.') {
    problems.push(`${file}: image must be "." because the platform builds it`);
  }
  for (const [key, value] of Object.entries(container.variables ?? {})) {
    // eslint-disable-next-line no-template-curly-in-string
    if (value.includes('${')) {
      problems.push(
        `${file}: placeholders in variable ${key} are not supported yet`,
      );
    }
  }
  throwIfAny(problems);

  const [port] = ports;
  const image = `${values['image.prefix']}/${fullName}`;
  const version =
    base.requirements.target === 'vm'
      ? readVmVersion(files)
      : readVersions(files)?.get(image);
  return {
    name,
    fullName,
    javaPackage: [base.settings.javaBasePackage, ...packages].join('.'),
    port: port.port,
    targetPort: port.targetPort ?? port.port,
    image,
    version: version ?? NOT_BUILT,
    variables: Object.entries(container.variables ?? {}).map(([n, value]) => ({
      name: n,
      value,
    })),
    database: resources.length > 0,
    resources: {
      requests: {
        cpu: '50m',
        memory: '256Mi',
        ...container.resources?.requests,
      },
      limits: { cpu: '500m', memory: '512Mi', ...container.resources?.limits },
    },
  };
}

/** Collects what every selected module adds to the lists of other modules. */
function fillSlots(
  modules: ResolvedProject['modules'],
  context: object,
): ResolvedProject['slots'] {
  const slots: ResolvedProject['slots'] = {};
  const problems: string[] = [];
  for (const m of modules) {
    for (const [name, type] of Object.entries(m.slots ?? {})) {
      slots[name] = type === 'list' ? [] : {};
    }
  }
  for (const m of modules) {
    for (const [name, value] of Object.entries(m.contributes ?? {})) {
      const slot = slots[name];
      if (!slot) continue; // the module that reads this list is not selected
      const rendered = renderDeep(value, context);
      if (Array.isArray(slot) && Array.isArray(rendered)) {
        slot.push(...rendered);
      } else if (!Array.isArray(slot) && !Array.isArray(rendered)) {
        for (const [key, v] of Object.entries(rendered as object)) {
          if (key in slot) problems.push(`two modules set ${name} "${key}"`);
          slot[key] = v;
        }
      } else {
        problems.push(`module ${m.metadata.name}: ${name} has the wrong type`);
      }
    }
  }
  throwIfAny(problems);
  return slots;
}

function renderDeep(value: unknown, context: object): unknown {
  if (typeof value === 'string') return renderString(value, context);
  if (Array.isArray(value)) return value.map(v => renderDeep(v, context));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, renderDeep(v, context)]),
    );
  }
  return value;
}
