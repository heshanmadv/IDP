import { Content, Link } from '@backstage/core-components';
import { identityApiRef, useApi } from '@backstage/core-plugin-api';
import type { HomePageLayoutProps } from '@backstage/plugin-home-react/alpha';
import { HomePageSearchBar } from '@backstage/plugin-search';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import AddIcon from '@material-ui/icons/AddCircleOutline';
import CatalogIcon from '@material-ui/icons/Category';
import DocsIcon from '@material-ui/icons/Description';
import GitHubIcon from '@material-ui/icons/GitHub';
import useAsync from 'react-use/esm/useAsync';
import { TeamSoftwareCard } from './TeamSoftwareCard';

const quickActions = [
  {
    title: 'Create a service',
    text: 'Start from a template',
    to: '/create',
    Icon: AddIcon,
  },
  {
    title: 'Browse the catalog',
    text: 'Find owners and APIs',
    to: '/catalog',
    Icon: CatalogIcon,
  },
  {
    title: 'Read the docs',
    text: 'Guides next to the code',
    to: '/docs',
    Icon: DocsIcon,
  },
  {
    title: 'GitHub organization',
    text: 'Repositories and CI',
    to: 'https://github.com/Adaptive-idp',
    Icon: GitHubIcon,
  },
];

const useStyles = makeStyles((theme: Theme) => ({
  page: {
    maxWidth: 1200,
    margin: '0 auto',
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(3),
  },
  greeting: { fontSize: 28, fontWeight: 700, margin: 0 },
  search: {
    backgroundColor: theme.palette.background.paper,
    borderRadius: 10,
  },
  searchOutline: { borderColor: theme.palette.divider },
  actions: {
    display: 'grid',
    gap: theme.spacing(2),
    // Four across on a desktop, two across on a phone.
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  },
  action: {
    display: 'block',
    padding: theme.spacing(2.5),
    borderRadius: 10,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.paper,
    color: theme.palette.text.primary,
    transition: 'border-color 150ms ease',
    '&:hover, &:focus-visible': {
      borderColor: theme.palette.primary.main,
      textDecoration: 'none',
    },
  },
  actionIcon: { color: theme.palette.primary.main, fontSize: 28 },
  actionTitle: { fontWeight: 600, marginTop: theme.spacing(1) },
  columns: {
    display: 'grid',
    gap: theme.spacing(2),
    gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)',
    alignItems: 'start',
    [theme.breakpoints.down('sm')]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
    },
  },
  side: { display: 'flex', flexDirection: 'column', gap: theme.spacing(2) },
  tips: {
    display: 'grid',
    gap: theme.spacing(2),
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    padding: theme.spacing(2, 0, 0),
    borderTop: `1px solid ${theme.palette.divider}`,
    color: theme.palette.text.secondary,
  },
}));

export const HomeLayout = ({ widgets }: HomePageLayoutProps) => {
  const classes = useStyles();
  const identityApi = useApi(identityApiRef);
  const { value: profile } = useAsync(
    () => identityApi.getProfileInfo(),
    [identityApi],
  );
  const widget = (name: string) =>
    widgets.find(item => item.name === name)?.component;

  return (
    <Content>
      <div className={classes.page}>
        <header>
          <h1 className={classes.greeting}>
            {profile?.displayName
              ? `Welcome, ${profile.displayName}`
              : 'Welcome'}
          </h1>
          <Typography color="textSecondary">
            Your services, docs and templates in one place.
          </Typography>
        </header>

        <HomePageSearchBar
          placeholder="Search services, APIs and docs"
          classes={{ root: classes.search }}
          InputProps={{ classes: { notchedOutline: classes.searchOutline } }}
        />

        <nav className={classes.actions} aria-label="Quick actions">
          {quickActions.map(({ title, text, to, Icon }) => (
            <Link key={to} to={to} className={classes.action} underline="none">
              <Icon className={classes.actionIcon} />
              <Typography className={classes.actionTitle}>{title}</Typography>
              <Typography variant="body2" color="textSecondary">
                {text}
              </Typography>
            </Link>
          ))}
        </nav>

        <div className={classes.columns}>
          <TeamSoftwareCard />
          <div className={classes.side}>
            {widget('HomePageRecentlyVisited')}
            {widget('HomePageStarredEntities')}
          </div>
        </div>

        <footer className={classes.tips}>
          <Typography variant="body2">
            Every service has an owner (a team) and belongs to a system.
          </Typography>
          <Typography variant="body2">
            Docs are Markdown in each repository's docs folder.
          </Typography>
          <Typography variant="body2">
            Platform questions? Ask the platform-team, or see{' '}
            <Link to="https://github.com/heshanmadv/IDP">
              this platform's repository
            </Link>
            .
          </Typography>
        </footer>
      </div>
    </Content>
  );
};
