import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  InfoCard,
  Link,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { identityApiRef, useApi } from '@backstage/core-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import { makeStyles, Theme } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import useAsync from 'react-use/esm/useAsync';

const MAX_ROWS = 6;

const useStyles = makeStyles((theme: Theme) => ({
  list: { listStyle: 'none', margin: 0, padding: 0 },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(2),
    padding: theme.spacing(1.25, 0),
    borderBottom: `1px solid ${theme.palette.divider}`,
  },
  name: { flex: 1, minWidth: 0 },
  type: {
    color: theme.palette.text.secondary,
    // Leave the width for the name on a phone.
    [theme.breakpoints.down('xs')]: { display: 'none' },
  },
  lifecycle: {
    borderRadius: 999,
    border: '1px solid currentColor',
    padding: '0 10px',
    fontSize: 12,
    color: theme.palette.text.secondary,
  },
  production: { color: theme.palette.status.ok },
  experimental: { color: theme.palette.status.warning },
  footer: { marginTop: theme.spacing(1.5) },
}));

// The user's own components; if they own none (for example Guest), show the
// catalog's components instead and say so in the title.
export const TeamSoftwareCard = () => {
  const classes = useStyles();
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);

  const { value, loading, error } = useAsync(async () => {
    const { ownershipEntityRefs } = await identityApi.getBackstageIdentity();
    const owned = await catalogApi.getEntities({
      filter: { kind: 'Component', 'relations.ownedBy': ownershipEntityRefs },
    });
    if (owned.items.length > 0) {
      return { title: "Your team's software", items: owned.items };
    }
    const all = await catalogApi.getEntities({
      filter: { kind: 'Component' },
    });
    return { title: 'Software in the catalog', items: all.items };
  }, [catalogApi, identityApi]);

  const items: Entity[] = [...(value?.items ?? [])].sort((a, b) =>
    a.metadata.name.localeCompare(b.metadata.name),
  );
  const lifecycleClass = (lifecycle: string) => {
    if (lifecycle === 'production') return classes.production;
    if (lifecycle === 'experimental') return classes.experimental;
    return '';
  };

  return (
    <InfoCard title={value?.title ?? "Your team's software"}>
      {loading && <Progress />}
      {error && <ResponseErrorPanel error={error} />}
      {value && items.length === 0 && (
        <Typography>
          Nothing registered yet. <Link to="/create">Create a service</Link>.
        </Typography>
      )}
      <ul className={classes.list}>
        {items.slice(0, MAX_ROWS).map(entity => {
          const lifecycle = entity.spec?.lifecycle?.toString();
          return (
            <li key={stringifyEntityRef(entity)} className={classes.row}>
              <span className={classes.name}>
                <EntityRefLink entityRef={entity} defaultKind="component" />
              </span>
              <span className={classes.type}>
                {entity.spec?.type?.toString()}
              </span>
              {lifecycle && (
                <span
                  className={`${classes.lifecycle} ${lifecycleClass(
                    lifecycle,
                  )}`}
                >
                  {lifecycle}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {items.length > MAX_ROWS && (
        <div className={classes.footer}>
          <Link to="/catalog">View all {items.length} in the catalog</Link>
        </div>
      )}
    </InfoCard>
  );
};
