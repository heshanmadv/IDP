import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { FormFieldBlueprint } from '@backstage/plugin-scaffolder-react/alpha';

// "ui:field: GoldenPath" in templates/adaptive-project/template.yaml
const goldenPathField = FormFieldBlueprint.make({
  name: 'golden-path',
  params: {
    field: () => import('./GoldenPathField').then(m => m.goldenPathFormField),
  },
});

export const goldenPathModule = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [goldenPathField],
});
