/** The name of a service. */
export const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** "discovery" -> "Service discovery" */
export const LABELS: Record<string, string> = {
  registry: 'Image registry',
  discovery: 'Service discovery',
  monitoring: 'Monitoring',
};
const VALUES: Record<string, string> = {
  ghcr: 'GitHub (GHCR)',
  jfrog: 'JFrog Artifactory',
};
export const capital = (text: string) =>
  VALUES[text] ?? text[0].toUpperCase() + text.slice(1);
