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

const UNITS = ['', 'K', 'M', 'G', 'T', 'P', 'E'];

/** "512Mi" -> 536870912, because Docker Compose has other units. */
export function bytes(value: string): number {
  const [, amount, unit, binary] = /^([\d.]+)([KMGTPE]?)(i?)$/.exec(value)!;
  return Math.round(
    Number(amount) * (binary ? 1024 : 1000) ** UNITS.indexOf(unit),
  );
}
environment.addFilter('bytes', bytes);

/** "500m" -> 0.5 processor cores. */
environment.addFilter('cores', (value: string) =>
  value.endsWith('m') ? Number(value.slice(0, -1)) / 1000 : Number(value),
);

export function renderString(text: string, context: object): string {
  return environment.renderString(text, context);
}
