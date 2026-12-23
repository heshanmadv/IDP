import { parse } from 'yaml';
import { FileMap } from './types';

export const VERSIONS_FILE = 'deploy/k8s/images/kustomization.yaml';
export const NOT_BUILT = 'not-built-yet';

/** Image versions that the build recorded, or undefined if the file is wrong. */
export function readVersions(files: FileMap): Map<string, string> | undefined {
  const data = parseYaml(files.get(VERSIONS_FILE));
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
