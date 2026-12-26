import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { FormFieldBlueprint } from '@backstage/plugin-scaffolder-react/alpha';

// "ui:field: GoldenPath" in templates/adaptive-project/template.yaml
const goldenPathField = FormFieldBlueprint.make({
  name: 'golden-path',
  params: {
    field: () => import('./GoldenPathField').then(m => m.goldenPathFormField),
  },
});

// On the page of each service that was created from a golden path.
const approvalCard = EntityCardBlueprint.make({
  name: 'approval',
  params: {
    type: 'info',
    filter: ({ metadata }) =>
      Boolean(metadata.annotations?.['idp.io/golden-path']),
    loader: () => import('./ApprovalCard').then(m => <m.ApprovalCard />),
  },
});

export const goldenPathModules = [
  createFrontendModule({
    pluginId: 'scaffolder',
    extensions: [goldenPathField],
  }),
  createFrontendModule({ pluginId: 'catalog', extensions: [approvalCard] }),
];
