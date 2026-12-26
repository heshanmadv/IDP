import {
  InfoCard,
  Link,
  Progress,
  StatusOK,
  StatusPending,
} from '@backstage/core-components';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import useInterval from 'react-use/esm/useInterval';
import { Approval } from './types';

const useStyles = makeStyles((theme: Theme) => ({
  goldenPath: {
    marginBottom: theme.spacing(1),
    wordBreak: 'break-word',
  },
  reasons: {
    margin: theme.spacing(1, 0),
    paddingLeft: theme.spacing(2.5),
    wordBreak: 'break-word',
  },
}));

/** Shows the golden path, if the newest version of a project is deployed, and why not. */
export const ApprovalCard = () => {
  const classes = useStyles();
  const { entity } = useEntity();
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  const slug = entity.metadata.annotations?.['github.com/project-slug'] ?? '';
  const project = slug.split('/')[1];
  const form = encodeURIComponent(JSON.stringify({ project }));
  const goldenPath = entity.metadata.annotations?.['idp.io/golden-path'];

  const { value, error, retry } = useAsyncRetry(async () => {
    const response = await fetch(
      `${await discoveryApi.getBaseUrl('golden-path')}/approvals/${project}`,
    );
    if (response.status === 404) return 'none';
    if (!response.ok) throw new Error(`The portal answered ${response.status}`);
    return (await response.json()) as Approval;
  }, [discoveryApi, fetch, project]);
  useInterval(retry, 30_000);

  const commitLink = (commit: string) => (
    <Link to={`https://github.com/${slug}/commit/${commit}`}>
      {commit.slice(0, 7)}
    </Link>
  );

  const content = () => {
    if (value === 'none') {
      return (
        <Typography>
          No result yet. New projects are checked every 2 minutes. An older
          project must first be registered by the platform team.
        </Typography>
      );
    }
    if (!value) {
      return error ? (
        <Typography color="error">{error.message}</Typography>
      ) : (
        <Progress />
      );
    }
    const { commit, approvedCommit, problems, checkedAt } = value;
    return (
      <>
        {problems.length === 0 ? (
          <Typography component="div">
            <StatusOK />
            Newest version {commit && commitLink(commit)} is approved
          </Typography>
        ) : (
          <>
            <Typography component="div">
              <StatusPending />
              Newest version {commit && commitLink(commit)} is not deployed
            </Typography>
            <ul className={classes.reasons}>
              {problems.map(problem => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
            <Typography variant="body2">
              {approvedCommit ? (
                <>Version {commitLink(approvedCommit)} keeps running.</>
              ) : (
                'Nothing is deployed yet.'
              )}
            </Typography>
          </>
        )}
        <Typography variant="body2" color="textSecondary">
          Checked at {new Date(checkedAt).toLocaleTimeString()}
        </Typography>
      </>
    );
  };

  return (
    <InfoCard title="Approval">
      <Typography className={classes.goldenPath}>
        Golden path: <b>{goldenPath}</b>
      </Typography>
      {content()}
      <Link to={`/create/templates/default/change-project?formData=${form}`}>
        Change this project
      </Link>
    </InfoCard>
  );
};
