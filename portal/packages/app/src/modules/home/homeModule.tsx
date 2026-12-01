import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import { MarkdownContent } from '@backstage/core-components';

const content = `
## Welcome to the IDP Portal 👋

One place for our software, services and documentation.

### Start here

- **Find something** — use the search bar above, or browse the
  [Software Catalog](/catalog)
- **Create a new service** — pick a template in
  [Create](/create): you get a GitHub repo with CI, Docker, docs and a
  catalog entry
- **Read the docs** — [Documentation](/docs) lives next to the code

### Good to know

- Every service has an **owner** (a team) and belongs to a **system**
- Docs are Markdown in each repo's \`docs/\` folder
- Platform questions? Ask the **platform-team**

### How to edit this card

It is defined in \`portal/packages/app/src/modules/home/homeModule.tsx\`.
`;

const gettingStartedWidget = HomePageWidgetBlueprint.make({
  name: 'getting-started',
  params: {
    name: 'GettingStarted',
    title: 'Getting Started',
    description: 'Tips and links to help you get started with the portal',
    components: async () => ({
      Content: () => <MarkdownContent content={content} />,
    }),
  },
});

export const homeModule = createFrontendModule({
  pluginId: 'home',
  extensions: [gettingStartedWidget],
});
