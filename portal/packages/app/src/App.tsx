import { createApp } from '@backstage/frontend-defaults';
import { idpCatalogPlugin } from './modules/catalog/catalogOverride';
import { navModule } from './modules/nav';
import { homeModule } from './modules/home';
import { signInModule } from './modules/signIn';
import { themeModule } from './theme/themeModule';

export default createApp({
  features: [
    idpCatalogPlugin,
    themeModule,
    navModule,
    homeModule,
    signInModule,
  ],
});
