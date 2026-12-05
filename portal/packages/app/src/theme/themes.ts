// Material UI themes built from the tokens.
// Note: a component key listed here REPLACES Backstage's default for that
// component, so the useful parts of those defaults are repeated below.
import {
  createUnifiedTheme,
  genPageTheme,
  palettes,
  shapes,
  UnifiedThemeOptions,
} from '@backstage/theme';
import {
  ColorTokens,
  darkTokens,
  fontFamily,
  lightTokens,
  radius,
} from './tokens';

const pageThemeIds = [
  'home',
  'documentation',
  'tool',
  'service',
  'website',
  'library',
  'other',
  'app',
  'apis',
  'card',
];

// Template cards use these as their header color: one flat accent, no waves.
function createPageThemes() {
  const flat = genPageTheme({
    colors: ['#4F46E5', '#4F46E5'],
    shape: shapes.round,
    options: { fontColor: '#FFFFFF' },
  });
  const solid = {
    ...flat,
    backgroundImage: 'linear-gradient(90deg, #4338CA, #4F46E5)',
  };
  return Object.fromEntries(pageThemeIds.map(id => [id, solid]));
}

function createPalette(t: ColorTokens) {
  const base = t.mode === 'light' ? palettes.light : palettes.dark;

  return {
    ...base,
    primary: { main: t.accent, contrastText: t.accentContrast },
    background: { default: t.appBackground, paper: t.surface },
    text: { primary: t.text, secondary: t.textSecondary },
    divider: t.border,
    border: t.border,
    textContrast: t.text,
    textSubtle: t.textSecondary,
    textVerySubtle: t.mode === 'light' ? '#CBD5E1' : '#334155',
    link: t.accent,
    linkHover: t.accentHover,
    status: {
      ok: t.success,
      warning: t.warning,
      error: t.danger,
      running: t.info,
      pending: t.warning,
      aborted: t.textSecondary,
    },
    navigation: {
      background: t.sidebar.background,
      indicator: t.sidebar.indicator,
      color: t.sidebar.text,
      selectedColor: t.sidebar.selectedText,
      navItem: { hoverBackground: t.sidebar.hover },
      submenu: { background: t.sidebar.hover },
    },
    tabbar: { indicator: t.accent },
    pinSidebarButton: {
      icon: t.sidebar.background,
      background: t.sidebar.text,
    },
  };
}

function createTypography() {
  const heading = (fontSize: number, fontWeight: number) => ({
    fontSize,
    fontWeight,
    marginBottom: 4,
  });
  return {
    htmlFontSize: 16,
    fontFamily,
    h1: heading(32, 700),
    h2: heading(26, 700),
    h3: heading(22, 600),
    h4: heading(20, 600),
    h5: heading(18, 600),
    h6: heading(16, 600),
  };
}

function createComponents(t: ColorTokens) {
  const cardBorder = `1px solid ${t.border}`;

  return {
    MuiCssBaseline: {
      styleOverrides: {
        // TechDocs pages (a shadow DOM) read their body font from this variable.
        ':root': { '--md-text-font': '"Inter Variable"' },
        html: { height: '100%', fontFamily },
        body: {
          height: '100%',
          fontFamily,
          fontSize: '0.875rem',
          lineHeight: 1.5,
          overscrollBehaviorY: 'none',
          '& *': { scrollbarWidth: 'thin' },
        },
        a: { color: 'inherit', textDecoration: 'none' },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'unset' },
        rounded: { borderRadius: radius.card },
        elevation1: { boxShadow: 'none', border: cardBorder },
        elevation2: { boxShadow: 'none', border: cardBorder },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: { display: 'flex', flexDirection: 'column' as const },
      },
    },
    MuiCardHeader: {
      styleOverrides: {
        root: { padding: '16px 20px 12px' },
        title: { fontSize: '1rem', fontWeight: 600 },
      },
    },
    MuiCardContent: {
      styleOverrides: {
        root: { flexGrow: 1, padding: 20 },
      },
    },
    MuiCardActions: {
      styleOverrides: { root: { justifyContent: 'flex-end' } },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          textTransform: 'none' as const,
          fontWeight: 600,
          borderRadius: radius.control,
        },
      },
    },
    // Text fields are boxed everywhere, so a form does not mix underlined and
    // boxed inputs (seen in the Create form).
    MuiTextField: { defaultProps: { variant: 'outlined' as const } },
    MuiOutlinedInput: {
      styleOverrides: { root: { borderRadius: radius.control } },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          marginRight: 6,
          marginBottom: 4,
          borderRadius: 999,
          backgroundColor: t.accentSubtle,
          color: t.text,
        },
        label: { lineHeight: '20px', fontWeight: 500, fontSize: 13 },
        labelSmall: { fontSize: 12 },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        hover: { '&:hover': { cursor: 'pointer' } },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          verticalAlign: 'middle',
          lineHeight: 1.4,
          padding: '12px 16px',
          borderBottom: cardBorder,
          overflow: 'hidden',
        },
        // Tighter on a phone, so three columns fit without sideways scrolling.
        sizeSmall: {
          padding: '8px 16px',
          '@media (max-width: 599.95px)': { padding: '8px' },
        },
        head: {
          color: t.textSecondary,
          fontWeight: 600,
          lineHeight: 1.4,
          whiteSpace: 'nowrap' as const,
        },
      },
    },
    MuiTabs: { styleOverrides: { root: { minHeight: 36 } } },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 36,
          textTransform: 'none' as const,
          fontWeight: 500,
        },
      },
    },
    // On a phone the catalog's search box drops below the table title instead
    // of cutting the title off.
    PluginCatalogTableToolbar: {
      styleOverrides: { root: { flexWrap: 'wrap' as const, rowGap: 8 } },
    },
    // Flat page header (sign-in and older pages) instead of the wave banner.
    BackstageHeader: {
      styleOverrides: {
        header: {
          backgroundImage: 'none',
          backgroundColor: t.surface,
          boxShadow: 'none',
          borderBottom: cardBorder,
        },
        title: { color: t.text },
        subtitle: { color: t.textSecondary },
        type: { color: t.textSecondary },
      },
    },
    BackstageSidebarItem: {
      styleOverrides: {
        selected: { backgroundColor: t.sidebar.selected },
      },
    },
  };
}

function createTheme(t: ColorTokens) {
  return createUnifiedTheme({
    palette: createPalette(t),
    fontFamily,
    typography: createTypography(),
    pageTheme: createPageThemes(),
    defaultPageTheme: 'home',
    // Backstage component keys (BackstageHeader, ...) are not in MUI's types.
    components: createComponents(t) as UnifiedThemeOptions['components'],
  });
}

export const lightTheme = createTheme(lightTokens);
export const darkTheme = createTheme(darkTokens);
