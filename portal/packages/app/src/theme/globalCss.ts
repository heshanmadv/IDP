// Page-wide CSS, added by the theme provider with a <style> tag.
// Do not use `MuiCssBaseline` for this: Backstage's theme provider does not
// render CssBaseline, so rules written there are never applied.

// API definition page: Swagger UI puts white text on pale badges (contrast
// about 2:1). Dark text on the same colors is readable.
const swaggerBadges = [
  ...['get', 'post', 'put', 'delete', 'patch'].map(
    method =>
      `body .swagger-ui .opblock.opblock-${method} .opblock-summary-method`,
  ),
  'body .swagger-ui .info .title small',
  'body .swagger-ui .info .title small pre',
].join(', ');

export const globalCss = [
  // TechDocs pages (a shadow DOM) read their body font from this variable.
  `:root { --md-text-font: "Inter Variable"; }`,
  `${swaggerBadges} { color: #0B1120; text-shadow: none; }`,
].join('\n');
