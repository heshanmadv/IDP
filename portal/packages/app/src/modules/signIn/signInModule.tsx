import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  SignInPageBlueprint,
  SignInPageProps,
} from '@backstage/plugin-app-react';
import { SignInPage } from '@backstage/core-components';
import {
  configApiRef,
  githubAuthApiRef,
  useApi,
} from '@backstage/core-plugin-api';

const githubProvider = {
  id: 'github-auth-provider',
  title: 'GitHub',
  message: 'Sign in using GitHub',
  apiRef: githubAuthApiRef,
};

// GitHub sign-in everywhere. "guest" is offered only when auth.environment is
// "development" (local runs); a deployed portal sets another value.
function IdpSignInPage(props: SignInPageProps) {
  const config = useApi(configApiRef);
  const allowGuest =
    config.getOptionalString('auth.environment') === 'development';

  return (
    <SignInPage
      {...props}
      providers={allowGuest ? ['guest', githubProvider] : [githubProvider]}
    />
  );
}

const signInPage = SignInPageBlueprint.make({
  params: {
    loader: async () => props => <IdpSignInPage {...props} />,
  },
});

export const signInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [signInPage],
});
