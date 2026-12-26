import { stringify } from 'yaml';
import { checkProject } from './check';
import { throwIfAny } from './errors';
import { sameText } from './lock';
import { render } from './render';
import { resolveProject } from './resolve';
import { FileMap, Platform, ResolvedProject } from './types';
import { NOT_BUILT, parseYaml } from './versions';

const WORKFLOW = '.github/workflows/idp-build.yaml';

/** A change to these files needs no new image: "paths-ignore" of the build. */
const NOT_IN_IMAGE = /^(deploy|docs)\/|\.md$/;

/** Not the other files: an older project can have very many, or large ones. */
const CHECKED =
  /^(idp\.(yaml|lock)|(score|deploy|\.github\/workflows)\/.*\.(ya?ml|env)|services\/[^/]+\/src\/test\/resources\/idp-[^/]+\.properties)$/;

/** One file in the registry repository. Argo CD or the VM deploys what it says. */
export interface RegistryEntry {
  name: string;
  repository: string;
  team: string;
  target: string;
  environment: string;
  /** Missing until the first approval: then nothing is deployed. */
  approvedCommit?: string;
}

/** What the approval needs from Git and GitHub. */
export interface ProjectSource {
  /** Files of a commit, not of the working folder. */
  filesAt(commit: string): Promise<FileMap>;
  /** True when the first commit is part of the history of the second one. */
  isAncestor(commit: string, of: string): Promise<boolean>;
  /** Paths that differ between two commits. */
  changedFiles(from: string, to: string): Promise<string[]>;
  /** True when the workflow passed for this commit after a push. */
  buildPassed(repository: string, commit: string): Promise<boolean>;
}

/** Registers a new project. Its team can be changed only by the platform team. */
export function newEntry(files: FileMap, platform: Platform): RegistryEntry {
  const resolved = resolveProject(files, platform);
  return entryOf(resolved, resolved.environments[0].name);
}

function entryOf(
  { project, requirements, github }: ResolvedProject,
  environment: string,
): RegistryEntry {
  return {
    name: project.name,
    repository: `https://github.com/${github.organization}/${project.name}`,
    team: project.owner,
    target: requirements.target,
    environment,
  };
}

/**
 * The approval gate: returns the registry entry for a commit, or throws an
 * IdpError with every reason why it must not be deployed.
 */
export async function approve(options: {
  commit: string;
  environment?: string;
  current?: RegistryEntry;
  platform: Platform;
  source: ProjectSource;
}): Promise<RegistryEntry> {
  const { commit, current, platform, source } = options;
  const files = await source.filesAt(commit);
  throwIfAny(checkProject(files, platform));

  const resolved = resolveProject(files, platform);
  const environment =
    options.environment ??
    current?.environment ??
    resolved.environments[0].name;
  const entry = { ...entryOf(resolved, environment), approvedCommit: commit };

  const problems: string[] = [];
  if (!resolved.environments.some(e => e.name === environment)) {
    problems.push(`idp.yaml has no environment "${environment}"`);
  }
  // Otherwise one project could approve itself in the place of another.
  if (current && current.name !== entry.name) {
    problems.push(
      `the project is registered as ${current.name}, but idp.yaml says ${entry.name}`,
    );
  }
  // Moving a project to another team is a decision for the platform team.
  if (current && current.team !== entry.team) {
    problems.push(
      `the project is registered for ${current.team}, but idp.yaml says ${entry.team}`,
    );
  }
  problems.push(...(await checkBuilds(resolved, commit, platform, source)));
  throwIfAny(problems);
  return entry;
}

/**
 * The images must come from a build that passed and that used the protected
 * workflow. Otherwise a team could remove the scan for a single commit.
 */
async function checkBuilds(
  resolved: ResolvedProject,
  commit: string,
  platform: Platform,
  source: ProjectSource,
): Promise<string[]> {
  const expected = render(resolved, platform).find(f => f.path === WORKFLOW);
  const problems: string[] = [];
  for (const version of new Set(resolved.services.map(s => s.version))) {
    const short = version.slice(0, 7);
    if (version === NOT_BUILT) {
      problems.push('not every image was built yet: wait for the GitHub build');
    } else if (!(await source.isAncestor(version, commit))) {
      problems.push(`image version ${short} is not a commit of this project`);
    } else {
      // Otherwise new settings would be deployed together with old code.
      const newer = (await source.changedFiles(version, commit)).filter(
        path => !NOT_IN_IMAGE.test(path),
      );
      if (newer.length) {
        problems.push(
          `the images are older than the code (${newer[0]} changed after ${short}): wait until idp-build is green`,
        );
      }
      const workflow = (await source.filesAt(version)).get(WORKFLOW);
      if (!expected || !workflow || !sameText(workflow, expected.content)) {
        problems.push(
          `image version ${short} was built with another workflow file: build again`,
        );
      }
      const repository = `${resolved.github.organization}/${resolved.project.name}`;
      if (!(await source.buildPassed(repository, version))) {
        problems.push(`the GitHub build of ${short} has not passed`);
      }
    }
  }
  return problems;
}

/**
 * The files of a commit that the checks read. A link in "deploy" is refused:
 * the check would see its address, but the deployment would follow it.
 */
export function selectFiles<T extends { path: string; mode: string }>(
  entries: T[],
): T[] {
  throwIfAny(
    entries
      .filter(e => e.path.startsWith('deploy/') && !e.mode.startsWith('100'))
      .map(e => `${e.path}: must be a normal file, not a link`),
  );
  return entries.filter(e => e.mode.startsWith('100') && CHECKED.test(e.path));
}

export function readEntry(text: string | undefined): RegistryEntry | undefined {
  return parseYaml(text);
}

export function writeEntry(entry: RegistryEntry) {
  return `# Written by the approval gate. Only the approved commit is deployed.\n${stringify(
    entry,
  )}`;
}
