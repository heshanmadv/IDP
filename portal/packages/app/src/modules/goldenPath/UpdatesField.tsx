import { Progress } from '@backstage/core-components';
import type { FieldExtensionComponentProps } from '@backstage/plugin-scaffolder-react';
import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import Button from '@material-ui/core/Button';
import Checkbox from '@material-ui/core/Checkbox';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import MuiLink from '@material-ui/core/Link';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import { useEffect, useState } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { ChangeDetails } from './ChangePreviewField';
import { Problem } from './Problem';
import { ProjectUpdate } from './types';
import { useBackend } from './useBackend';

const useStyles = makeStyles((theme: Theme) => ({
  project: {
    padding: theme.spacing(1, 0),
    borderBottom: `1px solid ${theme.palette.divider}`,
  },
  head: { display: 'flex', alignItems: 'center' },
  name: { flexGrow: 1 },
  text: { marginLeft: theme.spacing(4) },
  others: { marginTop: theme.spacing(2) },
  list: { margin: theme.spacing(0.5, 0), paddingLeft: theme.spacing(2.5) },
}));

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** Page 2 of "Update projects": the id of the preview for each chosen project. */
export const UpdatesField = ({
  formData: chosen,
  onChange,
}: FieldExtensionComponentProps<Record<string, string>>) => {
  const classes = useStyles();
  const ask = useBackend();
  const [open, setOpen] = useState<string>();
  const {
    value: projects,
    loading,
    error,
    retry,
  } = useAsyncRetry(() => ask<ProjectUpdate[]>('/updates'), [ask]);

  const choose = (names: string[]) => {
    const ids = (projects ?? [])
      .filter(({ name, change }) => change && names.includes(name))
      .map(({ name, change }) => [name, change!.id]);
    onChange(Object.fromEntries(ids));
  };
  // All at first. After "Back", the same choice with the newest ids.
  useEffect(() => {
    if (projects) {
      // The form starts with an empty object.
      const before = Object.keys(chosen ?? {});
      choose(before.length ? before : projects.map(({ name }) => name));
    }
    // Only for a new answer of the backend.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects]);

  if (loading) return <Progress />;
  if (error || !projects) {
    return (
      <Problem
        title="The projects cannot be read"
        message={error?.message}
        onRetry={retry}
      />
    );
  }
  const names = Object.keys(chosen ?? {});
  const having = (state: ProjectUpdate['state']) =>
    projects.filter(project => project.state === state);
  const needed = having('needed');
  const current = having('current');
  return (
    <>
      <Typography variant="h6">
        {needed.length
          ? `${count(needed.length, 'project')} can be updated`
          : 'Nothing to update now'}
      </Typography>
      {needed.map(({ name, team, change }) => {
        const { summary, files, byHand } = change!;
        const isOpen = open === name;
        // idp.lock always changes, and is nothing to look at.
        const changed = files.filter(({ path }) => path !== 'idp.lock');
        return (
          <section key={name} className={classes.project} aria-label={name}>
            <div className={classes.head}>
              <FormControlLabel
                className={classes.name}
                label={`${name} (${team})`}
                control={
                  <Checkbox
                    color="primary"
                    checked={names.includes(name)}
                    onChange={({ target }) =>
                      choose(
                        target.checked
                          ? [...names, name]
                          : names.filter(other => other !== name),
                      )
                    }
                  />
                }
              />
              <Button
                size="small"
                aria-expanded={isOpen}
                aria-label={`Changes of ${name}`}
                onClick={() => setOpen(isOpen ? undefined : name)}
              >
                {isOpen ? 'Hide changes' : 'Show changes'}
              </Button>
            </div>
            <div className={classes.text}>
              {isOpen ? (
                <ChangeDetails preview={change!} />
              ) : (
                <Typography variant="body2" color="textSecondary">
                  {[
                    ...summary,
                    count(changed.length, 'file'),
                    ...(byHand.length
                      ? [`${count(byHand.length, 'file')} to change by hand`]
                      : []),
                  ].join(' · ')}
                </Typography>
              )}
            </div>
          </section>
        );
      })}

      {current.length > 0 && (
        <Typography className={classes.others}>
          Up to date: {current.map(({ name }) => name).join(', ')}
        </Typography>
      )}
      {current.length + needed.length < projects.length && (
        <div className={classes.others}>
          <Typography>Not possible now:</Typography>
          <ul className={classes.list}>
            {having('open').map(({ name, url }) => (
              <li key={name}>
                {name}: merge or close its{' '}
                <MuiLink href={url} target="_blank" rel="noopener noreferrer">
                  open pull request
                </MuiLink>{' '}
                first
              </li>
            ))}
            {having('problem').map(({ name, message }) => (
              <li key={name} style={{ whiteSpace: 'pre-line' }}>
                {name}: {message}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Typography className={classes.others} color="textSecondary">
        Each project gets its own pull request. Its team tests and merges it.
      </Typography>
    </>
  );
};

export const updatesFormField = createFormField({
  name: 'ProjectUpdates',
  component: UpdatesField,
  validation: (value, errors) => {
    if (!Object.keys(value ?? {}).length) {
      errors.addError('Choose at least one project');
    }
  },
});
