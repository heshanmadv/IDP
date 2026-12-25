import { Progress } from '@backstage/core-components';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import type { FieldExtensionComponentProps } from '@backstage/plugin-scaffolder-react';
import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import Button from '@material-ui/core/Button';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import Radio from '@material-ui/core/Radio';
import RadioGroup from '@material-ui/core/RadioGroup';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import { useEffect, useState } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { OfferDetails } from './OfferDetails';
import { Preview } from './types';

const useStyles = makeStyles((theme: Theme) => ({
  // One line for each problem.
  problem: { whiteSpace: 'pre-line', marginBottom: theme.spacing(1) },
  others: { marginTop: theme.spacing(3) },
}));

/**
 * The page "Golden path" of the form: shows what the platform would create
 * from the earlier answers. Its value is the chosen golden path.
 */
export const GoldenPathField = ({
  formContext,
  formData: chosen,
  onChange,
}: FieldExtensionComponentProps<string>) => {
  const classes = useStyles();
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  const { goldenPath: _, ...answers } = formContext?.formData ?? {};
  const body = JSON.stringify(answers);
  // Coming back from the next page keeps the choice, if it still fits.
  const [earlier] = useState(chosen);

  const {
    value: preview,
    loading,
    error,
    retry,
  } = useAsyncRetry(async (): Promise<Preview> => {
    const response = await fetch(
      `${await discoveryApi.getBaseUrl('golden-path')}/preview`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      },
    );
    const result = await response.json().catch(() => undefined);
    if (!response.ok || !result) {
      throw new Error(
        result?.error?.message ?? `The portal answered ${response.status}`,
      );
    }
    return result;
  }, [body, discoveryApi, fetch]);

  // Without a value, the form does not continue to the next page.
  useEffect(() => {
    if (loading || !preview) onChange(undefined);
    else if (preview.offers.some(offer => offer.id === earlier)) {
      onChange(earlier);
    } else onChange(preview.recommended);
    // onChange is a new function after each change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, preview, earlier]);

  if (loading) return <Progress />;
  if (error || !preview) {
    return (
      <div role="alert">
        <Typography variant="h6">This project cannot be created yet</Typography>
        <Typography color="error" className={classes.problem}>
          {error?.message}
        </Typography>
        <Typography paragraph>
          Go back and change your answers, or try again.
        </Typography>
        <Button variant="outlined" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }

  const { offers, recommended, notSuitable } = preview;
  const selected = offers.find(offer => offer.id === chosen);
  return (
    <>
      {offers.length === 0 && (
        <Typography variant="h6" role="alert">
          No golden path fits. Go back and change your needs.
        </Typography>
      )}
      {offers.length > 1 && (
        <>
          <Typography variant="h6">
            {offers.length} golden paths fit. You decide.
          </Typography>
          <RadioGroup
            aria-label="Golden path"
            value={chosen ?? ''}
            onChange={(_event, id) => onChange(id)}
          >
            {offers.map(({ id, title }) => (
              <FormControlLabel
                key={id}
                value={id}
                control={<Radio color="primary" />}
                label={id === recommended ? `${title} (best match)` : title}
              />
            ))}
          </RadioGroup>
        </>
      )}
      {selected && <OfferDetails key={selected.id} offer={selected} />}
      {notSuitable.length > 0 && (
        <div className={classes.others}>
          <Typography variant="subtitle2">Does not fit your needs</Typography>
          {notSuitable.map(({ title, reasons }) => (
            <Typography key={title} variant="body2" color="textSecondary">
              {title}: {reasons.join('; ')}
            </Typography>
          ))}
        </div>
      )}
    </>
  );
};

export const goldenPathFormField = createFormField({
  name: 'GoldenPath',
  component: GoldenPathField,
});
