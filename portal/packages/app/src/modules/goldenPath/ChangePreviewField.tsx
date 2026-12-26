import { CodeSnippet, Progress } from '@backstage/core-components';
import type { FieldExtensionComponentProps } from '@backstage/plugin-scaffolder-react';
import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import MuiLink from '@material-ui/core/Link';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import { useEffect, useState } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { FileDialog, OpenFile } from './FileDialog';
import { size } from './OfferDetails';
import { Problem } from './Problem';
import { ChangePreview } from './types';
import { useBackend } from './useBackend';

const ACTIONS: [ChangePreview['files'][0]['action'], string][] = [
  ['add', 'New files'],
  ['update', 'Updated files'],
  ['remove', 'Removed files'],
  ['restore', 'Restored files: only the platform may change them'],
];
const REASONS = {
  edited: 'your team edited it. Click to see what to add by hand',
  deleted: 'your team deleted it. Click to see what is new',
  'not-needed': 'not needed any more. Remove it by hand',
  existing: 'yours stays. Click to see what the platform would change',
};

const useStyles = makeStyles((theme: Theme) => ({
  section: { marginTop: theme.spacing(2) },
  list: { margin: theme.spacing(0.5, 0), paddingLeft: theme.spacing(2.5) },
  files: {
    listStyle: 'none',
    margin: theme.spacing(0.5, 0),
    padding: 0,
    wordBreak: 'break-all',
  },
  file: { fontFamily: 'monospace', fontSize: 13, textAlign: 'left' },
}));

/** Everything that one pull request changes. */
export const ChangeDetails = ({ preview }: { preview: ChangePreview }) => {
  const classes = useStyles();
  const [open, setOpen] = useState<OpenFile>();
  const { summary, files, byHand, problems, memory, todo, notes } = preview;
  const fileLink = (file: OpenFile) => (
    <MuiLink
      component="button"
      type="button" // not "submit": this is inside a form
      className={classes.file}
      onClick={() => setOpen(file)}
    >
      {file.path}
    </MuiLink>
  );
  return (
    <>
      <Typography variant="h6">What changes</Typography>
      <ul className={classes.list}>
        {summary.map(line => (
          <li key={line}>{line}</li>
        ))}
        {memory.before !== memory.after && (
          <li>
            memory: up to {size(memory.after)}
            {memory.before > 0 && `, before ${size(memory.before)}`}
          </li>
        )}
      </ul>

      {Boolean(todo?.length) && (
        <section className={classes.section} aria-label="Before you merge">
          <Typography variant="subtitle2">
            Before you merge the pull request, add this to it:
          </Typography>
          <ul className={classes.list}>
            {todo!.map(({ title, file, snippet }) => (
              <li key={title}>
                {title}
                {file && ` (${file})`}
                {snippet && (
                  <CodeSnippet
                    text={snippet}
                    language="xml"
                    customStyle={{ background: 'transparent', margin: 0 }}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {problems.length > 0 && (
        <section className={classes.section} role="alert">
          <Typography variant="subtitle2" color="error">
            This will not be deployed yet. Correct it in the pull request:
          </Typography>
          <ul className={classes.list}>
            {problems.map(problem => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </section>
      )}

      {byHand.length > 0 && (
        <section className={classes.section}>
          <Typography variant="subtitle2">
            Not changed, please look at them
          </Typography>
          <ul className={classes.files}>
            {byHand.map(file => (
              <li key={file.path}>
                {file.diff ? fileLink(file) : file.path}: {REASONS[file.reason]}
              </li>
            ))}
          </ul>
        </section>
      )}

      {ACTIONS.map(([action, title]) => {
        const some = files.filter(file => file.action === action);
        if (!some.length) return null;
        return (
          <section key={action} className={classes.section}>
            <Typography variant="subtitle2">
              {title} ({some.length})
            </Typography>
            <ul className={classes.files}>
              {some.map(file => (
                <li key={file.path}>
                  {action === 'remove' ? file.path : fileLink(file)}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {Boolean(notes?.length) && (
        <section className={classes.section}>
          <Typography variant="subtitle2">Good to know</Typography>
          <ul className={classes.list}>
            {notes!.map(note => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}

      <FileDialog
        file={open}
        empty="Encrypted passwords. New ones are made for the pull request."
        onClose={() => setOpen(undefined)}
      />
    </>
  );
};

/**
 * The last page of "Change project" and "Add existing project". Its value stands
 * for this result, so the pull request cannot have another one.
 */
const PullRequestPreview = ({
  path,
  body,
  onChange,
}: {
  path: string;
  body: string;
  onChange: (id: string | undefined) => void;
}) => {
  const classes = useStyles();
  const ask = useBackend();
  const {
    value: preview,
    loading,
    error,
    retry,
  } = useAsyncRetry(() => ask<ChangePreview>(path, body), [ask, path, body]);

  // Without a value, the form does not continue to the next page.
  useEffect(() => {
    onChange(loading ? undefined : preview?.id);
    // onChange is a new function after each change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, preview]);

  if (loading) return <Progress />;
  if (error || !preview) {
    return (
      <Problem
        title="This change is not possible yet"
        message={error?.message}
        onRetry={retry}
      />
    );
  }
  return (
    <>
      <ChangeDetails preview={preview} />
      <Typography className={classes.section} color="textSecondary">
        The portal opens a pull request. Nothing is deployed before your team
        merges it.
      </Typography>
    </>
  );
};

export const ChangePreviewField = ({
  formContext,
  onChange,
}: FieldExtensionComponentProps<string>) => (
  <PullRequestPreview
    path="/changes/preview"
    body={JSON.stringify(formContext?.formData?.changes ?? {})}
    onChange={onChange}
  />
);

export const AdoptionPreviewField = ({
  formContext,
  onChange,
}: FieldExtensionComponentProps<string>) => (
  <PullRequestPreview
    path="/existing/preview"
    body={JSON.stringify(formContext?.formData?.adoption ?? {})}
    onChange={onChange}
  />
);

export const changePreviewFormField = createFormField({
  name: 'ChangePreview',
  component: ChangePreviewField,
});

export const adoptionPreviewFormField = createFormField({
  name: 'AdoptionPreview',
  component: AdoptionPreviewField,
});
