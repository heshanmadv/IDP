// The sign-in screen. The sign-in logic is Backstage's own SignInPage (popup,
// remembered session, sign out); only its layout is changed from here.
import { SignInPage } from '@backstage/core-components';
import {
  configApiRef,
  githubAuthApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import type { SignInPageProps } from '@backstage/plugin-app-react';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import { useEffect } from 'react';
import { LogoIcon } from '../nav/LogoIcon';

const githubProvider = {
  id: 'github-auth-provider',
  title: 'GitHub',
  message: 'Use your GitHub account.',
  apiRef: githubAuthApiRef,
};

const useStyles = makeStyles((theme: Theme) => ({
  // "&&" raises specificity above the grid spacing styles it replaces.
  root: {
    '&& main': {
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100vh',
    },
    // The page banner repeats the product name; the brand block replaces it.
    '&& main > header': { display: 'none' },
    '&& main > *:not(header)': {
      width: '100%',
      maxWidth: 400,
      margin: 'auto',
      flexGrow: 0,
      boxSizing: 'border-box',
    },
    '&& ul': {
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(2),
      width: '100%',
      margin: 0,
    },
    '&& ul > li': { padding: 0, maxWidth: 'none' },
    '&& li button': { width: '100%' },
    // The first provider is GitHub: the main action.
    '&& li:first-child button': {
      backgroundColor: theme.palette.primary.main,
      color: theme.palette.primary.contrastText,
    },
    '&& li:first-child button:hover': { filter: 'brightness(0.92)' },
  },
  brand: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: theme.spacing(1.5),
    marginBottom: theme.spacing(1),
    textAlign: 'center',
  },
  name: { fontSize: 28, fontWeight: 700, margin: 0 },
}));

// GitHub sign-in everywhere. "guest" is offered only when auth.environment is
// "development" (local runs); a deployed portal sets another value.
export function IdpSignInPage(props: SignInPageProps) {
  const classes = useStyles();
  const config = useApi(configApiRef);
  const allowGuest =
    config.getOptionalString('auth.environment') === 'development';
  const appTitle = config.getString('app.title');

  // The Home page sets no tab title of its own, so put the app's name back
  // when this screen closes. Otherwise the tab keeps saying "Sign in".
  useEffect(
    () => () => {
      document.title = appTitle;
    },
    [appTitle],
  );

  return (
    <div className={classes.root}>
      <SignInPage
        {...props}
        align="center"
        // Only names the browser tab; titleComponent is what is shown.
        title="Sign in"
        providers={allowGuest ? [githubProvider, 'guest'] : [githubProvider]}
        titleComponent={
          <div className={classes.brand}>
            <LogoIcon size={56} />
            <h1 className={classes.name}>{appTitle}</h1>
            <Typography color="textSecondary">
              Create services, find owners and read docs in one place.
            </Typography>
          </div>
        }
      />
    </div>
  );
}
