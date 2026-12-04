import {
  Link,
  sidebarConfig,
  useSidebarOpenState,
} from '@backstage/core-components';
import { makeStyles, Theme } from '@material-ui/core/styles';
import { LogoFull } from './LogoFull';
import { LogoIcon } from './LogoIcon';

const useSidebarLogoStyles = makeStyles((theme: Theme) => ({
  root: {
    width: sidebarConfig.drawerWidthClosed,
    height: 2.5 * sidebarConfig.logoHeight,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
  },
  link: {
    display: 'inline-flex',
    marginLeft: 20,
    color: theme.palette.navigation.selectedColor,
  },
}));

export const SidebarLogo = () => {
  const classes = useSidebarLogoStyles();
  const { isOpen } = useSidebarOpenState();

  return (
    <div className={classes.root}>
      <Link to="/" underline="none" className={classes.link} aria-label="Home">
        {isOpen ? <LogoFull /> : <LogoIcon />}
      </Link>
    </div>
  );
};
