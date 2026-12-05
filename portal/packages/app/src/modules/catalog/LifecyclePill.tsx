import { makeStyles, Theme } from '@material-ui/core/styles';

const useStyles = makeStyles((theme: Theme) => ({
  pill: {
    display: 'inline-block',
    borderRadius: 999,
    border: '1px solid currentColor',
    padding: '0 10px',
    fontSize: 12,
    whiteSpace: 'nowrap',
    color: theme.palette.text.secondary,
  },
  production: { color: theme.palette.status.ok },
  experimental: { color: theme.palette.status.warning },
}));

// spec.lifecycle as a colored label. The text carries the meaning; the color
// only helps the eye.
export const LifecyclePill = ({ lifecycle }: { lifecycle: string }) => {
  const classes = useStyles();
  let tone = '';
  if (lifecycle === 'production') tone = classes.production;
  if (lifecycle === 'experimental') tone = classes.experimental;
  return <span className={`${classes.pill} ${tone}`}>{lifecycle}</span>;
};
