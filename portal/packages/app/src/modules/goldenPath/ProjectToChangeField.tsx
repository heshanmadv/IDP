import { Progress } from '@backstage/core-components';
import type { FieldExtensionComponentProps } from '@backstage/plugin-scaffolder-react';
import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import MenuItem from '@material-ui/core/MenuItem';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { useEffect } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { Problem } from './Problem';
import { useBackend } from './useBackend';

/** Page 1 of "Change project": one of the projects of your teams. */
export const ProjectToChangeField = ({
  formData: chosen,
  onChange,
}: FieldExtensionComponentProps<string>) => {
  const ask = useBackend();
  const {
    value: projects,
    loading,
    error,
    retry,
  } = useAsyncRetry(
    () => ask<{ name: string; team: string }[]>('/projects'),
    [ask],
  );
  const known = projects?.some(({ name }) => name === chosen);

  // The name can come from a link.
  useEffect(() => {
    if (projects && chosen && !known) onChange(undefined);
    // onChange is a new function after each change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, chosen, known]);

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
  if (!projects.length) {
    return (
      <Typography role="alert">
        Your teams have no project yet. Create one with <i>New project</i>.
      </Typography>
    );
  }
  return (
    <TextField
      select
      required
      fullWidth
      id="project-to-change"
      label="Project"
      helperText="The projects of your teams"
      value={known ? chosen : ''}
      onChange={event => onChange(event.target.value)}
    >
      {projects.map(({ name, team }) => (
        <MenuItem key={name} value={name}>
          {name} ({team})
        </MenuItem>
      ))}
    </TextField>
  );
};

export const projectToChangeFormField = createFormField({
  name: 'ProjectToChange',
  component: ProjectToChangeField,
});
