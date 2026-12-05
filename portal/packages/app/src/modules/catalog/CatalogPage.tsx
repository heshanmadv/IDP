import { CatalogTable, CatalogTableRow } from '@backstage/plugin-catalog';
import { CatalogIndexPage } from '@backstage/plugin-catalog/alpha';
import { TableColumn } from '@backstage/core-components';
import { useMediaQuery } from '@material-ui/core';
import { makeStyles, Theme } from '@material-ui/core/styles';
import { ComponentProps, ReactNode } from 'react';
import { LifecyclePill } from './LifecyclePill';

type PageProps = ComponentProps<typeof CatalogIndexPage>;
type ColumnsContext = Parameters<
  Extract<NonNullable<PageProps['columns']>, Function>
>[0];

const useStyles = makeStyles({
  clamp: {
    display: '-webkit-box',
    '-webkit-line-clamp': 2,
    '-webkit-box-orient': 'vertical',
    overflow: 'hidden',
    minWidth: 150,
  },
});

// Fewer columns than the default, so names are not broken mid-word. Tags are
// left out of the table; the Tags filter still works.
function catalogColumns(
  { filters, entities }: ColumnsContext,
  narrow: boolean,
  clampClass: string,
): TableColumn<CatalogTableRow>[] {
  const { columns } = CatalogTable;
  const kind = (entities[0]?.kind ?? filters.kind?.value)?.toLocaleLowerCase(
    'en-US',
  );

  const title = columns.createTitleColumn({ hidden: true });
  // On a wide screen only the name is kept on one line ("hello-service" would
  // break at the hyphen). A phone has no room for that.
  const name = {
    ...columns.createNameColumn({ defaultKind: kind }),
    cellStyle: {
      whiteSpace: narrow ? ('normal' as const) : ('nowrap' as const),
    },
  };
  const owner = columns.createOwnerColumn();
  const system = columns.createSystemColumn();
  const type = columns.createSpecTypeColumn({
    hidden: filters.type !== undefined,
  });
  const lifecycle: TableColumn<CatalogTableRow> = {
    ...columns.createSpecLifecycleColumn(),
    render: ({ entity }) => {
      const value = entity.spec?.lifecycle?.toString();
      return value ? <LifecyclePill lifecycle={value} /> : null;
    },
  };
  // Two lines of text instead of one line cut off after a few letters.
  const description: TableColumn<CatalogTableRow> = {
    ...columns.createMetadataDescriptionColumn(),
    render: ({ entity }) => (
      <span className={clampClass} title={entity.metadata.description}>
        {entity.metadata.description}
      </span>
    ),
  };

  switch (kind) {
    case 'user':
      return [title, name, description];
    case 'domain':
    case 'system':
      return narrow ? [title, name, owner] : [title, name, owner, description];
    case 'group':
    case 'template':
      return narrow ? [title, name, type] : [title, name, type, description];
    case 'location':
      return [title, name, type, columns.createSpecTargetsColumn()];
    default:
      // Components, APIs and resources. A phone has room for two columns
      // without sideways scrolling.
      return narrow
        ? [title, name, owner]
        : [title, name, owner, system, type, lifecycle, description];
  }
}

export const IdpCatalogPage = (props: {
  filters: ReactNode;
  pagination: PageProps['pagination'];
  exportSettings: PageProps['exportSettings'];
}) => {
  const classes = useStyles();
  const narrow = useMediaQuery((theme: Theme) => theme.breakpoints.down('xs'));

  return (
    <CatalogIndexPage
      {...props}
      columns={context => catalogColumns(context, narrow, classes.clamp)}
      // The row actions (view, edit, star) do not fit on a phone.
      actions={narrow ? [] : undefined}
    />
  );
};
