import { CodeSnippet } from '@backstage/core-components';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';

const LANGUAGES: Record<string, string> = {
  yaml: 'yaml',
  yml: 'yaml',
  java: 'java',
  js: 'javascript',
  json: 'json',
  xml: 'xml',
  md: 'markdown',
  properties: 'properties',
};

const useStyles = makeStyles((theme: Theme) => ({
  diff: { margin: 0, overflowX: 'auto', fontSize: 13, lineHeight: 1.5 },
  added: { color: theme.palette.success.main },
  removed: { color: theme.palette.error.main },
  position: { color: theme.palette.text.secondary },
}));

/** The code viewer of Backstage shows added lines in red, so not that one. */
const Diff = ({ text }: { text: string }) => {
  const classes = useStyles();
  const colors: Record<string, string> = {
    '+': classes.added,
    '-': classes.removed,
    '@': classes.position,
  };
  return (
    <pre className={classes.diff}>
      {text.split('\n').map((line, index) => (
        <div key={index} className={colors[line[0]]}>
          {line || ' '}
        </div>
      ))}
    </pre>
  );
};

export interface OpenFile {
  path: string;
  content?: string;
  /** Shown instead of the content. */
  diff?: string;
}

/** Shows one file of a preview. */
export const FileDialog = (props: {
  file?: OpenFile;
  /** Shown when the file has no content. */
  empty: string;
  onClose: () => void;
}) => {
  const { file, empty, onClose } = props;
  const language = LANGUAGES[file?.path.split('.').pop() ?? ''] ?? 'text';
  return (
    <Dialog
      open={Boolean(file)}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      aria-labelledby="golden-path-file"
    >
      <DialogTitle id="golden-path-file">{file?.path}</DialogTitle>
      <DialogContent dividers>
        {file?.diff && <Diff text={file.diff} />}
        {!file?.diff && file?.content === undefined && (
          <Typography>{empty}</Typography>
        )}
        {!file?.diff && file?.content !== undefined && (
          <CodeSnippet
            text={file.content}
            language={language}
            customStyle={{ background: 'transparent', margin: 0 }}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
};
