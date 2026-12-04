import { useSidebarOpenState } from '@backstage/core-components';
import { makeStyles, Theme } from '@material-ui/core/styles';

const useStyles = makeStyles((theme: Theme) => ({
  root: {
    // Fixed height, so items do not jump when the sidebar opens or closes.
    height: 36,
    flexShrink: 0,
    boxSizing: 'border-box',
    padding: theme.spacing(2, 0, 0, 3),
    color: theme.palette.navigation.color,
    opacity: 0.65,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    whiteSpace: 'nowrap',
  },
}));

// A group heading in the sidebar. The text is hidden when the sidebar is narrow.
export const SidebarSection = ({ title }: { title: string }) => {
  const classes = useStyles();
  const { isOpen } = useSidebarOpenState();
  return <div className={classes.root}>{isOpen ? title : null}</div>;
};
