import { parseAllDocuments } from 'yaml';
import { IdpError } from './errors';
import { hash, readLock, sameText } from './lock';
import { render } from './render';
import { resolveProject } from './resolve';
import { checkPasswords } from './secrets';
import { FileMap, GeneratedFile, Platform, ResolvedProject } from './types';
import {
  parseYaml,
  readVersions,
  readVmVersion,
  VERSIONS_FILE,
} from './versions';

const LONG_RUNNING = ['Deployment', 'StatefulSet', 'DaemonSet', 'ReplicaSet'];
const K8S = 'deploy/k8s';

/**
 * Tests a project against the current platform. An empty list means that it
 * follows the company rules. The standards come from the platform, never from
 * a copy in the project.
 */
export function checkProject(files: FileMap, platform: Platform): string[] {
  let resolved: ResolvedProject;
  let generated: GeneratedFile[];
  try {
    resolved = resolveProject(files, platform);
    generated = render(resolved, platform);
  } catch (error) {
    if (error instanceof IdpError) return error.problems;
    throw error;
  }

  const problems: string[] = [];
  for (const file of generated.filter(f => f.mode === 'protected')) {
    const current = files.get(file.path);
    if (current === undefined) {
      problems.push(`${file.path}: protected file is missing`);
    } else if (!sameText(current, file.content)) {
      // Also refused when only the platform changed, because of the new rule.
      const unedited = readLock(files)?.files[file.path] === hash(current);
      problems.push(
        unedited
          ? `${file.path}: the platform has a newer version. Merge its update, or ask the platform team for one.`
          : `${file.path}: protected file was changed. Run "idp render" to restore it.`,
      );
    }
  }
  if (resolved.requirements.target === 'kubernetes') {
    // Argo CD reads more settings from this folder, such as other images.
    const known = new Set(generated.map(f => f.path));
    for (const path of files.keys()) {
      if (path.startsWith(`${K8S}/env/`) && !known.has(path)) {
        problems.push(`${path}: only the IDP may add files here`);
      }
    }
    problems.push(...checkKubernetes(files, resolved, platform));
    problems.push(...checkPasswords(resolved, files));
  } else if (readVmVersion(files) === undefined) {
    // Everything else on a VM comes from protected files.
    problems.push(`${VERSIONS_FILE.vm}: missing or not valid`);
  }
  return problems;
}

function checkKubernetes(
  files: FileMap,
  resolved: ResolvedProject,
  platform: Platform,
): string[] {
  const problems: string[] = [];
  const ownImages = resolved.services.map(s => s.image);

  // Versions written by the build: only our images, and only a version.
  const versions = readVersions(files);
  if (!versions) {
    problems.push(`${K8S}/images/kustomization.yaml: missing or not valid`);
  } else {
    for (const image of ownImages.filter(i => !versions.has(i))) {
      problems.push(`${K8S}/images/kustomization.yaml: no entry for ${image}`);
    }
    for (const image of versions.keys()) {
      if (!ownImages.includes(image)) {
        problems.push(
          `${K8S}/images/kustomization.yaml: unknown image ${image}`,
        );
      }
    }
  }

  // The team's folder may add files, but not patch the generated ones.
  const extraPath = `${K8S}/extra/kustomization.yaml`;
  const extra = parseYaml(files.get(extraPath));
  const extraFiles: string[] = [];
  const extraResources = extra?.resources ?? [];
  if (
    !extra ||
    !Array.isArray(extraResources) ||
    Object.keys(extra).some(
      k => !['apiVersion', 'kind', 'resources'].includes(k),
    )
  ) {
    problems.push(`${extraPath}: may contain only a list of "resources"`);
  } else {
    for (const name of extraResources) {
      if (!/^[\w-][\w.-]*\.ya?ml$/.test(`${name}`)) {
        problems.push(`${extraPath}: "${name}" is not a file in this folder`);
      } else extraFiles.push(`${K8S}/extra/${name}`);
    }
  }

  const deployed = new Set<string>();
  const serviceFiles = resolved.services.map(s => `${K8S}/base/${s.name}.yaml`);
  for (const path of [...serviceFiles, ...extraFiles]) {
    const text = files.get(path);
    if (text === undefined) {
      problems.push(`${path}: file is missing`);
      continue;
    }
    for (const doc of parseAllDocuments(text)) {
      if (doc.errors.length) {
        problems.push(`${path}: not valid YAML`);
        continue;
      }
      const object = doc.toJS() as any;
      if (!object) continue;
      if (object.kind === 'Deployment') deployed.add(object.metadata?.name);
      problems.push(
        ...checkConsul(object, resolved).map(problem => `${path}: ${problem}`),
      );
      problems.push(
        ...checkWorkload(
          object,
          ownImages,
          platform.standards.allowedImages ?? [],
        ).map(problem => `${path}: ${problem}`),
      );
    }
  }
  for (const service of resolved.services) {
    if (!deployed.has(service.fullName)) {
      problems.push(`no Deployment named ${service.fullName}`);
    }
  }
  return problems;
}

/** Otherwise a team could publish itself in Consul as the service of another. */
function checkConsul(object: any, resolved: ResolvedProject): string[] {
  const { name, annotations } = object.metadata ?? {};
  const allowed =
    resolved.options.discovery === 'consul' &&
    resolved.services.some(s => s.fullName === name);
  return Object.keys(annotations ?? {})
    .filter(key => key.startsWith('consul.hashicorp.com/'))
    .filter(key => !allowed || key !== 'consul.hashicorp.com/service-sync')
    .map(key => `${object.kind} ${name} must not set "${key}"`);
}

function checkWorkload(
  object: any,
  own: string[],
  allowed: string[],
): string[] {
  const kind = object.kind;
  if (kind === 'List' || kind === 'Kustomization' || kind === 'Component') {
    return [`kind ${kind} is not allowed here`];
  }
  // It could make Prometheus read, or send its own token to, any address.
  if (kind === 'ServiceMonitor') {
    return [
      'a ServiceMonitor is created only by the IDP. Set "monitoring" in idp.yaml.',
    ];
  }
  const pod =
    kind === 'Pod'
      ? object.spec
      : object.spec?.jobTemplate?.spec?.template?.spec ??
        object.spec?.template?.spec;
  if (!pod) return [];

  const problems: string[] = [];
  const name = `${kind} ${object.metadata?.name}`;
  if (pod.hostNetwork || pod.hostPID || pod.hostIPC) {
    problems.push(
      `${name} must not use the network or processes of the server`,
    );
  }
  if ((pod.volumes ?? []).some((v: any) => v.hostPath)) {
    problems.push(`${name} must not use folders of the server (hostPath)`);
  }
  const all = [...(pod.containers ?? []), ...(pod.initContainers ?? [])];
  for (const c of all) {
    const isAllowed =
      own.includes(c.image) ||
      allowed.some(a => c.image === a || `${c.image}`.startsWith(`${a}:`));
    if (!isAllowed) {
      problems.push(
        `${name} uses image "${c.image}", which was not scanned here`,
      );
    }
    if (c.securityContext?.privileged) {
      problems.push(`${name} must not be privileged`);
    }
    if (!c.resources?.limits?.memory) {
      problems.push(`${name} needs a memory limit for container "${c.name}"`);
    }
  }
  if (LONG_RUNNING.includes(kind)) {
    for (const c of pod.containers ?? []) {
      for (const probe of ['readinessProbe', 'livenessProbe']) {
        if (!c[probe]) {
          problems.push(`${name} needs a ${probe} for container "${c.name}"`);
        }
      }
    }
  }
  return problems;
}
