// Backstage UI is styled with CSS variables. They are generated from the same
// tokens as the Material UI themes, so the two kits cannot drift apart.
import { ColorTokens, fontFamily } from './tokens';

export function createBuiCss(t: ColorTokens) {
  const variables: Record<string, string> = {
    '--bui-font-regular': fontFamily,
    '--bui-bg-app': t.appBackground,
    '--bui-bg-neutral-1': t.surface,
    '--bui-bg-neutral-2': t.surfaceHover,
    '--bui-bg-solid': t.accent,
    '--bui-bg-solid-hover': t.accentHover,
    '--bui-fg-solid': t.accentContrast,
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

  return `[data-theme-mode='${t.mode}'] { ${body} }`;
}
