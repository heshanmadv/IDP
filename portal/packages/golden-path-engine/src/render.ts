import { IdpError, throwIfAny } from './errors';
import { templatePath } from './platform';
import { renderString } from './template';
import { GeneratedFile, Platform, ResolvedProject } from './types';

/**
 * Creates every file of a project. The same input always gives the same files:
 * nothing here reads the clock, the network or random numbers.
 */
export function render(
  resolved: ResolvedProject,
  platform: Platform,
): GeneratedFile[] {
  const files = new Map<string, GeneratedFile>();
  const problems: string[] = [];

  for (const m of resolved.modules) {
    for (const file of m.files ?? []) {
      const template = platform.templates.get(templatePath(m, file.template))!;
      let contexts: object[] = [resolved];
      if (file.forEach === 'service') {
        contexts = resolved.services.map(service => ({ ...resolved, service }));
      } else if (file.forEach === 'database') {
        contexts = resolved.services
          .filter(service => service.database)
          .map(service => ({ ...resolved, service }));
      } else if (file.forEach === 'environment') {
        contexts = resolved.environments.map(environment => ({
          ...resolved,
          environment,
        }));
      }
      for (const context of contexts) {
        try {
          const path = renderString(file.path, context);
          if (!isSafePath(path)) problems.push(`unsafe path "${path}"`);
          const existing = files.get(path);
          if (existing) {
            problems.push(
              `modules "${existing.module}" and "${m.metadata.name}" both create ${path}`,
            );
          }
          files.set(path, {
            path,
            content: renderString(template, context),
            module: m.metadata.name,
            mode: file.mode ?? 'normal',
          });
        } catch (error) {
          throw new IdpError([
            `module "${m.metadata.name}", template ${file.template}: ${
              (error as Error).message
            }`,
          ]);
        }
      }
    }
  }
  throwIfAny(problems);
  return [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

function isSafePath(path: string) {
  return (
    /^[\w.][\w./-]*$/.test(path) &&
    !path.split('/').some(part => part === '..' || part === '.' || part === '')
  );
}
