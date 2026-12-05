import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { coreExtensionData } from '@backstage/frontend-plugin-api';

// The catalog table's columns cannot be set in app-config, so the catalog page
// is overridden. Path, filters and pagination still come from the plugin.
const catalogPage = catalogPlugin.getExtension('page:catalog').override({
  factory(originalFactory, { inputs, config }) {
    return originalFactory({
      params: {
        loader: async () => {
          const { IdpCatalogPage } = await import('./CatalogPage');
          const filters = inputs.filters.map(filter =>
            filter.get(coreExtensionData.reactElement),
          );
          return (
            <IdpCatalogPage
              filters={<>{filters}</>}
              pagination={config.pagination}
              exportSettings={
                config.exportSettings?.enabled
                  ? config.exportSettings
                  : undefined
              }
            />
          );
        },
      },
    });
  },
});

export const idpCatalogPlugin = catalogPlugin.withOverrides({
  extensions: [catalogPage],
});
