import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { makeStyles } from '@material-ui/core/styles';
import { LogoIcon } from './LogoIcon';

const useStyles = makeStyles({
  root: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 10,
    whiteSpace: 'nowrap',
  },
  name: { fontSize: 17, fontWeight: 700, lineHeight: 1 },
});

// Mark plus the product name from app.title, so the name is set in one place.
export const LogoFull = () => {
  const classes = useStyles();
  const title = useApi(configApiRef).getString('app.title');

  return (
    <span className={classes.root}>
      <LogoIcon />
      <span className={classes.name}>{title}</span>
    </span>
  );
};
