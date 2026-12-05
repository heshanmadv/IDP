// Backstage UI is styled with CSS variables. They are generated from the same
// tokens as the Material UI themes, so the two kits cannot drift apart.
import { ColorTokens, fontFamily } from './tokens';

export function createBuiCss(t: ColorTokens) {
  const variables: Record<string, string> = {
    '--bui-font-regular': fontFamily,
    '--bui-bg-app': t.appBackground,
    '--bui-bg-neutral-1': t.surface,
    '--bui-bg-neutral-2': t.surfaceHover,
    // Marked deprecated by the lint rule, but the installed Backstage UI still
    // colors its primary buttons with them. Check again when upgrading.
    /* eslint-disable @backstage/no-deprecated-bui-tokens */
    '--bui-bg-solid': t.accent,
    '--bui-bg-solid-hover': t.accentHover,
    '--bui-fg-solid': t.accentContrast,
    /* eslint-enable @backstage/no-deprecated-bui-tokens */
    '--bui-fg-primary': t.text,
    '--bui-fg-secondary': t.textSecondary,
    '--bui-border-1': t.border,
    '--bui-accent-bg': t.accent,
    '--bui-accent-bg-hover': t.accentHover,
    '--bui-accent-fg': t.accentContrast,
    '--bui-ring': t.accent,
    '--bui-radius-3': '8px',
    '--bui-radius-4': '10px',
  };

  const body = Object.entries(variables)
    .map(([name, value]) => `${name}: ${value};`)
    .join(' ');

  const scope = `[data-theme-mode='${t.mode}']`;

  // Make Backstage UI cards look like the Material UI cards next to them: same
  // border, and a normal-sized heading instead of a very large one (seen on
  // "Recent Workflow Runs").
  const cards = [
    `${scope} .bui-Card { border: 1px solid ${t.border}; border-radius: 10px; }`,
    `${scope} .bui-CardHeader .bui-Text[data-variant='title-medium'] { font-size: 1rem; font-weight: 600; }`,
  ];

  return [`${scope} { ${body} }`, ...cards].join('\n');
}
