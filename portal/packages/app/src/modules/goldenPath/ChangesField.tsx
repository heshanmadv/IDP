import { Progress } from '@backstage/core-components';
import type { FieldExtensionComponentProps } from '@backstage/plugin-scaffolder-react';
import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import Button from '@material-ui/core/Button';
import Checkbox from '@material-ui/core/Checkbox';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import MenuItem from '@material-ui/core/MenuItem';
import { makeStyles, Theme } from '@material-ui/core/styles';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { useEffect } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { Problem } from './Problem';
import { Change, CurrentProject } from './types';
import { useBackend } from './useBackend';

const useStyles = makeStyles((theme: Theme) => ({
  section: { marginTop: theme.spacing(3) },
  service: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1, 3),
    marginTop: theme.spacing(1),
  },
  name: { minWidth: 200 },
}));

const MAX_NEW_SERVICES = 5;
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** "discovery" -> "Service discovery" */
const LABELS: Record<string, string> = {
  registry: 'Image registry',
  discovery: 'Service discovery',
  monitoring: 'Monitoring',
};
const VALUES: Record<string, string> = {
  ghcr: 'GitHub (GHCR)',
  jfrog: 'JFrog Artifactory',
};
const capital = (text: string) =>
  VALUES[text] ?? text[0].toUpperCase() + text.slice(1);

function helpOf(chosen: string | undefined, now: string, allowed: string[]) {
  if (allowed.length === 1) return 'The only choice in your company';
  return chosen ? `Now: ${capital(now)}` : 'As it is now';
}

/** What is still missing before the next page, or undefined. */
export function problemOf(change: Change | undefined): string | undefined {
  const {
    options = {},
    newServices = [],
    newDatabases = [],
    port,
  } = change ?? {};
  if (
    !Object.keys(options).length &&
    !newServices.length &&
    !newDatabases.length &&
    port === undefined
  ) {
    return 'Nothing is different yet. Change something first.';
  }
  if (newServices.some(({ name }) => !NAME.test(name))) {
    return 'The name of a service needs lowercase letters, digits and dashes.';
  }
  return undefined;
}

/**
 * Page 2 of "Change project": the choices of the project, ready to edit. They
 * come from its golden path. The value has only what should be different.
 */
export const ChangesField = ({
  formContext,
  formData,
  onChange,
}: FieldExtensionComponentProps<Change>) => {
  const classes = useStyles();
  const ask = useBackend();
  const project: string = formContext?.formData?.project ?? '';
  const {
    value: current,
    loading,
    error,
    retry,
  } = useAsyncRetry(
    () => ask<CurrentProject>(`/projects/${encodeURIComponent(project)}`),
    [ask, project],
  );

  // Answers for another project do not count.
  const change: Change = formData?.project === project ? formData : { project };
  useEffect(() => {
    if (formData?.project !== project) onChange({ project });
    // onChange is a new function after each change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, project]);

  if (loading) return <Progress />;
  if (error || !current) {
    return (
      <Problem
        title="This project cannot be changed now"
        message={error?.message}
        onRetry={retry}
      />
    );
  }

  const { options = {}, newServices = [], newDatabases = [] } = change;
  const update = (part: Partial<Change>) => onChange({ ...change, ...part });
  const setOption = (name: string, value: string, now: string) => {
    const { [name]: _, ...others } = options;
    update({ options: value === now ? others : { ...others, [name]: value } });
  };
  const setService = (
    index: number,
    part: Partial<{ name: string; database: boolean }>,
  ) =>
    update({
      newServices: newServices.map((s, i) =>
        i === index ? { ...s, ...part } : s,
      ),
    });

  return (
    <>
      <Typography color="textSecondary">
        {current.goldenPath.title} ({current.goldenPath.id})
      </Typography>

      {current.options.map(({ name, value, allowed }) => (
        <TextField
          key={name}
          select
          fullWidth
          margin="normal"
          id={`change-${name}`}
          label={LABELS[name] ?? capital(name)}
          helperText={helpOf(options[name], value, allowed)}
          disabled={allowed.length === 1}
          value={options[name] ?? value}
          onChange={event => setOption(name, event.target.value, value)}
        >
          {allowed.map(choice => (
            <MenuItem key={choice} value={choice}>
              {capital(choice)}
            </MenuItem>
          ))}
        </TextField>
      ))}

      {current.port !== undefined && (
        <TextField
          type="number"
          fullWidth
          margin="normal"
          id="change-port"
          label="Port"
          helperText={`Now: ${current.port}. Must be free on the virtual machine.`}
          inputProps={{ min: 1024, max: 65535 }}
          value={change.port ?? current.port}
          onChange={event => {
            const port = Number(event.target.value);
            update({ port: port === current.port ? undefined : port });
          }}
        />
      )}

      {(current.canAddServices || current.canAddDatabases) && (
        <section className={classes.section} aria-label="Services">
          <Typography variant="h6">Services</Typography>
          {current.services.map(({ name, database }) => (
            <div key={name} className={classes.service}>
              <Typography className={classes.name}>{name}</Typography>
              {current.canAddDatabases && (
                <FormControlLabel
                  label="PostgreSQL database"
                  control={
                    <Checkbox
                      color="primary"
                      inputProps={{ 'aria-label': `Database for ${name}` }}
                      disabled={database}
                      checked={database || newDatabases.includes(name)}
                      onChange={(_, checked) =>
                        update({
                          newDatabases: checked
                            ? [...newDatabases, name]
                            : newDatabases.filter(n => n !== name),
                        })
                      }
                    />
                  }
                />
              )}
            </div>
          ))}
          {newServices.map(({ name, database = false }, index) => (
            <div key={index} className={classes.service}>
              <TextField
                className={classes.name}
                id={`new-service-${index}`}
                label="New service"
                value={name}
                error={Boolean(name) && !NAME.test(name)}
                inputProps={{ maxLength: 40 }}
                onChange={event =>
                  setService(index, { name: event.target.value })
                }
              />
              {current.canAddDatabases && (
                <FormControlLabel
                  label="PostgreSQL database"
                  control={
                    <Checkbox
                      color="primary"
                      checked={database}
                      onChange={(_, checked) =>
                        setService(index, { database: checked })
                      }
                    />
                  }
                />
              )}
              <Button
                aria-label={`Remove new service ${name}`}
                onClick={() =>
                  update({
                    newServices: newServices.filter((_, i) => i !== index),
                  })
                }
              >
                Remove
              </Button>
            </div>
          ))}
          {current.canAddServices && (
            <Button
              className={classes.section}
              variant="outlined"
              disabled={newServices.length >= MAX_NEW_SERVICES}
              onClick={() =>
                update({ newServices: [...newServices, { name: '' }] })
              }
            >
              Add a service
            </Button>
          )}
        </section>
      )}

      <Typography
        className={classes.section}
        variant="body2"
        color="textSecondary"
      >
        A service or a database can be removed only by hand, because its data
        can be lost.
      </Typography>
    </>
  );
};

export const changesFormField = createFormField({
  name: 'ProjectChanges',
  component: ChangesField,
  validation: (change, field) => {
    const problem = problemOf(change);
    if (problem) field.addError(problem);
  },
});
