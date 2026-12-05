import { ReactNode } from 'react';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { ThemeBlueprint } from '@backstage/plugin-app-react';
import { UnifiedTheme, UnifiedThemeProvider } from '@backstage/theme';
import LightIcon from '@material-ui/icons/WbSunny';
import DarkIcon from '@material-ui/icons/Brightness2';
import { darkTheme, lightTheme } from './themes';
import { createBuiCss } from './buiVariables';
import { globalCss } from './globalCss';
import { ColorTokens, darkTokens, lightTokens } from './tokens';

function createProvider(theme: UnifiedTheme, tokens: ColorTokens) {
  const css = `${globalCss}\n${createBuiCss(tokens)}`;
  return ({ children }: { children: ReactNode }) => (
    <UnifiedThemeProvider theme={theme}>
      <style>{css}</style>
      {children}
    </UnifiedThemeProvider>
  );
}

// The names "light" and "dark" replace Backstage's built-in themes, so a theme
// a user already selected in Settings keeps working.
const light = ThemeBlueprint.make({
  name: 'light',
  params: {
    theme: {
      id: 'light',
      title: 'Light',
      variant: 'light',
      icon: <LightIcon />,
      Provider: createProvider(lightTheme, lightTokens),
    },
  },
});

const dark = ThemeBlueprint.make({
  name: 'dark',
  params: {
    theme: {
      id: 'dark',
      title: 'Dark',
      variant: 'dark',
      icon: <DarkIcon />,
      Provider: createProvider(darkTheme, darkTokens),
    },
  },
});

export const themeModule = createFrontendModule({
  pluginId: 'app',
  extensions: [light, dark],
});
