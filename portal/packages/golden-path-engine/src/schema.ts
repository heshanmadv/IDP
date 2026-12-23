import Ajv2020 from 'ajv/dist/2020';
import { parse } from 'yaml';
import { IdpError } from './errors';
import { FileMap } from './types';

// The platform can be loaded more than once, so schemas are not kept by id.
const ajv = new Ajv2020({
  allErrors: true,
  strict: false,
  addUsedSchema: false,
});

/** Parses a YAML file and checks it. Throws an IdpError that names the file. */
export function parseChecked<T>(
  files: FileMap,
  path: string,
  schema: object,
): T {
  const text = files.get(path);
  if (text === undefined) throw new IdpError([`${path}: file is missing`]);

  let data: unknown;
  try {
    data = parse(text);
  } catch (error) {
    throw new IdpError([
      `${path}: not valid YAML: ${(error as Error).message}`,
    ]);
  }

  const validate = ajv.compile(schema);
  if (!validate(data)) {
    throw new IdpError(
      (validate.errors ?? []).map(e => {
        const where = e.instancePath.slice(1).replace(/\//g, '.');
        const extra =
          e.params.additionalProperty ??
          e.params.allowedValues?.join(', ') ??
          e.params.allowedValue;
        return `${path}: ${where ? `${where} ` : ''}${e.message}${
          extra === undefined ? '' : ` (${extra})`
        }`;
      }),
    );
  }
  return data as T;
}
