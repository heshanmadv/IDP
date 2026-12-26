import { Progress } from '@backstage/core-components';
import type { FieldExtensionComponentProps } from '@backstage/plugin-scaffolder-react';
import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import Checkbox from '@material-ui/core/Checkbox';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import MenuItem from '@material-ui/core/MenuItem';
import { makeStyles, Theme } from '@material-ui/core/styles';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { useEffect } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { capital, LABELS, NAME } from './labels';
import { Problem } from './Problem';
import { Adoption, FoundProject } from './types';
import { useBackend } from './useBackend';

const useStyles = makeStyles((theme: Theme) => ({
  section: { marginTop: theme.spacing(3) },
  list: { margin: theme.spacing(0.5, 0), paddingLeft: theme.spacing(2.5) },
  service: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1, 3),
    marginTop: theme.spacing(1),
  },
  path: { minWidth: 160, wordBreak: 'break-all' },
}));

/** What is still missing before the next page, or undefined. */
export function problemOf(adoption: Adoption | undefined): string | undefined {
  const names = adoption?.services?.map(({ name }) => name) ?? [];
  if (!names.length) return 'Choose at least one service.';
  if (names.some(name => !NAME.test(name) || name.length < 2)) {
    return 'The name of a service needs lowercase letters, digits and dashes.';
  }
  if (new Set(names).size < names.length) {
    return 'Two services have the same name.';
  }
  return undefined;
}

const place = (path: string) => (path === '.' ? 'root folder' : path);

/**
 * Page 2 of "Add existing project": what the platform found in the repository,
 * and its suggestion. The developer can correct everything here.
 */
export const ExistingProjectField = ({
  formContext,
  formData,
  onChange,
}: FieldExtensionComponentProps<Adoption>) => {
  const classes = useStyles();
  const ask = useBackend();
  const { repository = '', owner = '', system } = formContext?.formData ?? {};
  const body = JSON.stringify({ repository, owner });
  const {
    value: found,
    loading,
    error,
    retry,
  } = useAsyncRetry(
    () => ask<FoundProject>('/existing/inspect', body),
    [ask, body],
  );

  // Answers for another repository or team do not count.
  const current =
    formData?.goldenPath &&
    formData.repository === repository &&
    formData.owner === owner &&
    formData.system === system
      ? formData
      : undefined;

  const suggest = (
    { id, options, fits, canAddDatabases }: FoundProject['goldenPaths'][0],
    services: FoundProject['services'],
  ): Adoption => ({
    repository,
    owner,
    system,
    goldenPath: id,
    options: Object.fromEntries(options.map(o => [o.name, o.value])),
    services: services.map(({ path, name, database }) => ({
      path,
      name,
      database: canAddDatabases && database,
    })),
    port: fits.target === 'vm' ? services[0].port : undefined,
  });

  useEffect(() => {
    if (loading || !found?.goldenPaths.length) {
      // Without a value, the form does not continue to the next page.
      if (!loading && formData) onChange(undefined);
    } else if (!current) {
      onChange(suggest(found.goldenPaths[0], found.services));
    }
    // onChange is a new function after each change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, found, current]);

  if (loading) return <Progress />;
  if (error || !found?.goldenPaths.length) {
    return (
      <Problem
        title="This project cannot join yet"
        message={error?.message ?? 'No golden path can use this code.'}
        onRetry={retry}
      />
    );
  }
  if (!current) return <Progress />;

  const goldenPath =
    found.goldenPaths.find(({ id }) => id === current.goldenPath) ??
    found.goldenPaths[0];
  const update = (part: Partial<Adoption>) => onChange({ ...current, ...part });
  const setService = (path: string, part: Partial<Adoption['services'][0]>) =>
    update({
      services: current.services.map(s =>
        s.path === path ? { ...s, ...part } : s,
      ),
    });
  const facts = [
    found.springBoot ? `Spring Boot ${found.springBoot}` : 'Spring Boot',
    found.javaVersion && `Java ${found.javaVersion}`,
    `${found.services.length} ${
      found.services.length === 1 ? 'application' : 'applications'
    }`,
  ].filter(Boolean);

  return (
    <>
      <Typography variant="h6">Found in the repository</Typography>
      <Typography>{facts.join(', ')}</Typography>
      <ul className={classes.list}>
        {found.existing.map(({ title, note, paths }) => (
          <li key={title}>
            {title} ({paths.slice(0, 3).join(', ')}
            {paths.length > 3 && ` and ${paths.length - 3} more`}): {note}
          </li>
        ))}
      </ul>

      <TextField
        select
        fullWidth
        margin="normal"
        id="existing-golden-path"
        label="Golden path"
        helperText={goldenPath.description}
        disabled={found.goldenPaths.length === 1}
        value={goldenPath.id}
        onChange={event =>
          onChange(
            suggest(
              found.goldenPaths.find(({ id }) => id === event.target.value)!,
              found.services,
            ),
          )
        }
      >
        {found.goldenPaths.map(({ id, title }, index) => (
          <MenuItem key={id} value={id}>
            {title}
            {index === 0 && found.goldenPaths.length > 1 && ' (suggested)'}
          </MenuItem>
        ))}
      </TextField>

      {goldenPath.options
        .filter(({ allowed }) => allowed.length > 1)
        .map(({ name, allowed }) => (
          <TextField
            key={name}
            select
            fullWidth
            margin="normal"
            id={`existing-${name}`}
            label={LABELS[name] ?? capital(name)}
            value={current.options[name]}
            onChange={event =>
              update({
                options: { ...current.options, [name]: event.target.value },
              })
            }
          >
            {allowed.map(choice => (
              <MenuItem key={choice} value={choice}>
                {capital(choice)}
              </MenuItem>
            ))}
          </TextField>
        ))}

      {goldenPath.fits.target === 'vm' && (
        <TextField
          type="number"
          fullWidth
          margin="normal"
          id="existing-port"
          label="Port"
          helperText="Must be free on the virtual machine"
          inputProps={{ min: 1024, max: 65535 }}
          value={current.port ?? ''}
          onChange={event =>
            update({ port: Number(event.target.value) || undefined })
          }
        />
      )}

      <section className={classes.section} aria-label="Services">
        <Typography variant="h6">Services</Typography>
        {found.services.map(service => {
          const chosen = current.services.find(s => s.path === service.path);
          return (
            <div key={service.path} className={classes.service}>
              <FormControlLabel
                className={classes.path}
                label={place(service.path)}
                control={
                  <Checkbox
                    color="primary"
                    checked={Boolean(chosen)}
                    onChange={(_, checked) =>
                      update({
                        services: checked
                          ? [
                              ...current.services,
                              { path: service.path, name: service.name },
                            ]
                          : current.services.filter(
                              s => s.path !== service.path,
                            ),
                      })
                    }
                  />
                }
              />
              {chosen && (
                <TextField
                  id={`existing-service-${service.path}`}
                  label="Service name"
                  value={chosen.name}
                  error={!NAME.test(chosen.name)}
                  inputProps={{ maxLength: 40 }}
                  onChange={event =>
                    setService(service.path, { name: event.target.value })
                  }
                />
              )}
              {chosen && goldenPath.canAddDatabases && (
                <FormControlLabel
                  label="New PostgreSQL database"
                  control={
                    <Checkbox
                      color="primary"
                      checked={Boolean(chosen.database)}
                      onChange={(_, checked) =>
                        setService(service.path, { database: checked })
                      }
                    />
                  }
                />
              )}
            </div>
          );
        })}
      </section>
    </>
  );
};

export const existingProjectFormField = createFormField({
  name: 'ExistingProject',
  component: ExistingProjectField,
  validation: (adoption, field) => {
    const problem = problemOf(adoption);
    if (problem) field.addError(problem);
  },
});
