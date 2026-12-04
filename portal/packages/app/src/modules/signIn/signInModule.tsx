import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import { IdpSignInPage } from './IdpSignInPage';

const signInPage = SignInPageBlueprint.make({
  params: {
    loader: async () => props => <IdpSignInPage {...props} />,
  },
});

export const signInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [signInPage],
});
