import nunjucks from 'nunjucks';
import { stringify } from 'yaml';

/**
 * Templates use << value >> and <% if %>, because GitHub Actions, Helm and
 * Argo CD already use curly brackets. A missing value is an error.
 */
const environment = new nunjucks.Environment(null, {
  autoescape: false,
  throwOnUndefined: true,
  trimBlocks: true,
  lstripBlocks: true,
  tags: {
    variableStart: '<<',
    variableEnd: '>>',
    blockStart: '<%',
    blockEnd: '%>',
    commentStart: '<#',
    commentEnd: '#>',
  },
});

/** Writes a value as YAML, moved to the right by the given number of spaces. */
environment.addFilter('yaml', (value: unknown, indent: number) =>
  stringify(value, { lineWidth: 0 })
    .trimEnd()
    .split('\n')
    .map(line => (line ? ' '.repeat(indent) + line : line))
    .join('\n'),
);

export function renderString(text: string, context: object): string {
  return environment.renderString(text, context);
}
