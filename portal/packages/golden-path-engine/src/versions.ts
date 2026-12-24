import { parse } from 'yaml';
import { FileMap } from './types';

/** Where the build records the image versions of each deployment target. */
export const VERSIONS_FILE: Record<string, string> = {
  kubernetes: 'deploy/k8s/images/kustomization.yaml',
  vm: 'deploy/vm/version.env',
};
export const NOT_BUILT = 'not-built-yet';

/** The version on a VM, or undefined if the file contains anything else. */
export function readVmVersion(files: FileMap): string | undefined {
  const text = files.get(VERSIONS_FILE.vm)?.replace(/\r\n/g, '\n') ?? '';
  return /^(?:#.*\n)*IDP_VERSION=(not-built-yet|[0-9a-f]{40})\n*$/.exec(
    text,
  )?.[1];
}

/** Image versions in Kubernetes, or undefined if the file is wrong. */
export function readVersions(files: FileMap): Map<string, string> | undefined {
  const data = parseYaml(files.get(VERSIONS_FILE.kubernetes));
  if (
    data?.kind !== 'Component' ||
    !Array.isArray(data.images) ||
    Object.keys(data).some(k => !['apiVersion', 'kind', 'images'].includes(k))
  ) {
    return undefined;
  }
  const versions = new Map<string, string>();
  for (const image of data.images) {
    const known = Object.keys(image ?? {}).every(k =>
      ['name', 'newTag'].includes(k),
    );
    const tag = `${image?.newTag}`;
    if (!known || !(tag === NOT_BUILT || /^[0-9a-f]{40}$/.test(tag))) {
      return undefined;
    }
    versions.set(image.name, tag);
  }
  return versions;
}

/** Parses YAML, or returns undefined when it is missing or not valid. */
export function parseYaml(text: string | undefined): any {
  if (text === undefined) return undefined;
  try {
    return parse(text);
  } catch {
    return undefined;
  }
}
