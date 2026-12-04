import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { navModule } from './modules/nav';
import { homeModule } from './modules/home';
import { signInModule } from './modules/signIn';
import { themeModule } from './theme/themeModule';

export default createApp({
  features: [catalogPlugin, themeModule, navModule, homeModule, signInModule],
});
