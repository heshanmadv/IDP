// Single source of the portal's colors, shape and font. Both UI kits read from
// here: Material UI (themes.ts) and Backstage UI (buiVariables.ts).
// Plan: docs/design/ui-modernization-plan.md

export const fontFamily =
  '"Inter Variable", "Segoe UI", system-ui, -apple-system, sans-serif';

export const radius = {
  control: 8,
  card: 10,
};

export type ColorTokens = {
  mode: 'light' | 'dark';
  appBackground: string;
  surface: string;
  surfaceHover: string;
  border: string;
  text: string;
  textSecondary: string;
  accent: string;
  accentHover: string;
  accentContrast: string;
  accentSubtle: string;
  // A second accent that stands apart from `accent`: the focused node in
  // relation graphs, and Material UI's `secondary` color.
  accentStrong: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  sidebar: {
    background: string;
    hover: string;
    selected: string;
    text: string;
    selectedText: string;
    indicator: string;
  };
};

export const lightTokens: ColorTokens = {
  mode: 'light',
  appBackground: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceHover: '#F1F5F9',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#475569',
  accent: '#4F46E5',
  accentHover: '#4338CA',
  accentContrast: '#FFFFFF',
  accentSubtle: '#EEF2FF',
  accentStrong: '#312E81',
  success: '#15803D',
  warning: '#B45309',
  danger: '#B91C1C',
  info: '#1D4ED8',
  sidebar: {
    background: '#0F172A',
    hover: '#1E293B',
    selected: '#273449',
    text: '#CBD5E1',
    selectedText: '#FFFFFF',
    indicator: '#818CF8',
  },
};

export const darkTokens: ColorTokens = {
  mode: 'dark',
  appBackground: '#0B1120',
  surface: '#111827',
  surfaceHover: '#1A2436',
  border: '#243044',
  text: '#F1F5F9',
  textSecondary: '#94A3B8',
  accent: '#818CF8',
  accentHover: '#A5B4FC',
  accentContrast: '#0B1120',
  accentSubtle: '#1E1F45',
  accentStrong: '#E0E7FF',
  success: '#4ADE80',
  warning: '#FBBF24',
  danger: '#F87171',
  info: '#60A5FA',
  sidebar: {
    background: '#070C18',
    hover: '#131C2E',
    selected: '#1C2740',
    text: '#CBD5E1',
    selectedText: '#FFFFFF',
    indicator: '#818CF8',
  },
};
