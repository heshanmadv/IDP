import Button from '@material-ui/core/Button';
import Typography from '@material-ui/core/Typography';

/** Shown instead of a page of the form that cannot be used. */
export const Problem = (props: {
  title: string;
  message?: string;
  onRetry: () => void;
}) => (
  <div role="alert">
    <Typography variant="h6">{props.title}</Typography>
    {/* One line for each problem. */}
    <Typography color="error" style={{ whiteSpace: 'pre-line' }} paragraph>
      {props.message}
    </Typography>
    <Typography paragraph>
      Go back and change your answers, or try again.
    </Typography>
    <Button variant="outlined" onClick={props.onRetry}>
      Try again
    </Button>
  </div>
);
