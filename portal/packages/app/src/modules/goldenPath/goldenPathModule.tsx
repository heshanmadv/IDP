import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { FormFieldBlueprint } from '@backstage/plugin-scaffolder-react/alpha';

// The names after "ui:field" in the forms of the folder templates
const formFields = [
  FormFieldBlueprint.make({
    name: 'golden-path',
    params: {
      field: () => import('./GoldenPathField').then(m => m.goldenPathFormField),
    },
  }),
  FormFieldBlueprint.make({
    name: 'project-to-change',
    params: {
      field: () =>
        import('./ProjectToChangeField').then(m => m.projectToChangeFormField),
    },
  }),
  FormFieldBlueprint.make({
    name: 'project-changes',
    params: {
      field: () => import('./ChangesField').then(m => m.changesFormField),
    },
  }),
  FormFieldBlueprint.make({
    name: 'change-preview',
    params: {
      field: () =>
        import('./ChangePreviewField').then(m => m.changePreviewFormField),
    },
  }),
  FormFieldBlueprint.make({
    name: 'existing-project',
    params: {
      field: () =>
        import('./ExistingProjectField').then(m => m.existingProjectFormField),
    },
  }),
  FormFieldBlueprint.make({
    name: 'adoption-preview',
    params: {
      field: () =>
        import('./ChangePreviewField').then(m => m.adoptionPreviewFormField),
    },
  }),
  FormFieldBlueprint.make({
    name: 'project-updates',
    params: {
      field: () => import('./UpdatesField').then(m => m.updatesFormField),
    },
  }),
];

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
    extensions: formFields,
  }),
  createFrontendModule({ pluginId: 'catalog', extensions: [approvalCard] }),
];
