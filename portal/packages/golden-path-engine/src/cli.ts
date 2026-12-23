import fs from 'fs';
import path from 'path';
import { parseArgs } from 'util';
import { approve, readEntry, writeEntry } from './approve';
import { checkProject } from './check';
import { IdpError } from './errors';
import { readFolder } from './files';
import { git, localSource } from './git';
import { createLock, LOCK_FILE, writeLock } from './lock';
import { loadPlatform } from './platform';
import { planChanges, planRemovals } from './plan';
import { render } from './render';
import { resolveProject } from './resolve';
import { ResolvedProject } from './types';

const HELP = `Usage: idp <command> <project folder> [options]

  validate   Check idp.yaml and score/*.yaml, and show what would be created
  render     Create or update the project files. Edited files are kept.
  check      Test the project against the company rules
  approve    Check the pushed commit and record it for deployment
               --registry <folder>   clone of the idp-projects repository
               --environment <name>  default: the first one in idp.yaml
             Set GITHUB_TOKEN to a token that can read Actions.

  --platform <folder>   default: the platform folder of this repository
`;

const print = (text: string) => process.stdout.write(`${text}\n`);

/** Entry point of the "idp" command. */
export async function main(args: string[], repository: string) {
  try {
    await run(args, repository);
  } catch (error) {
    const problems =
      error instanceof IdpError ? error.problems : [(error as Error).message];
    process.stderr.write(
      `Not OK (${problems.length}):\n${problems
        .map(p => `  - ${p}\n`)
        .join('')}`,
    );
    process.exitCode = 1;
  }
}

async function run(args: string[], repository: string) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      platform: { type: 'string' },
      registry: { type: 'string' },
      environment: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, folder, ...rest] = positionals;
  if (values.help || !command) {
    print(HELP);
    return;
  }
  if (!folder || rest.length) throw new IdpError(['give one project folder']);

  const platformFolder = path.resolve(
    values.platform ?? path.join(repository, 'platform'),
  );
  const { commit, modified } = platformVersion([
    platformFolder,
    path.join(repository, 'portal/packages/golden-path-engine'),
  ]);
  const platform = loadPlatform(readFolder(platformFolder), commit);

  if (command === 'validate') {
    const resolved = resolveProject(readFolder(folder), platform);
    render(resolved, platform);
    summarize(resolved);
  } else if (command === 'render') {
    const existing = readFolder(folder);
    const resolved = resolveProject(existing, platform);
    const generated = render(resolved, platform);
    const target = (name: string) => path.join(folder, name);

    for (const { file, action } of planChanges(existing, generated)) {
      if (['create', 'update', 'restore'].includes(action)) {
        fs.mkdirSync(path.dirname(target(file.path)), { recursive: true });
        fs.writeFileSync(target(file.path), file.content);
      }
      if (action !== 'unchanged') print(`  ${action.padEnd(13)} ${file.path}`);
    }
    for (const { path: name, edited } of planRemovals(existing, generated)) {
      if (!edited) fs.rmSync(target(name));
      print(`  ${edited ? 'not needed   ' : 'remove       '} ${name}`);
    }
    fs.writeFileSync(
      target(LOCK_FILE),
      writeLock(createLock(resolved, generated, platform)),
    );
    summarize(resolved);
  } else if (command === 'check') {
    const problems = checkProject(readFolder(folder), platform);
    if (problems.length) throw new IdpError(problems);
    print('OK: the project follows the company rules.');
  } else if (command === 'approve') {
    if (!values.registry) throw new IdpError(['--registry is needed']);
    if (modified) {
      throw new IdpError([
        'the platform folder has changes that are not in Git',
      ]);
    }
    git(folder, 'fetch', '--quiet', 'origin', 'main');
    const head = git(folder, 'rev-parse', 'origin/main');
    const name = resolveProject(
      await localSource(folder).filesAt(head),
      platform,
    ).project.name;
    const file = path.join(values.registry, 'projects', `${name}.yaml`);
    const entry = await approve({
      commit: head,
      environment: values.environment,
      current: fs.existsSync(file)
        ? readEntry(fs.readFileSync(file, 'utf8'))
        : undefined,
      platform,
      source: localSource(folder, process.env.GITHUB_TOKEN),
    });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, writeEntry(entry));
    print(
      `Approved ${head.slice(0, 7)}. Commit and push ${file} to deploy it.`,
    );
  } else {
    throw new IdpError([`unknown command "${command}"`]);
  }
}

/** The last commit that changed the platform data or this engine. */
function platformVersion(paths: string[]) {
  const [folder] = paths;
  const commit = git(folder, 'log', '-1', '--format=%H', '--', ...paths);
  const modified =
    !commit || git(folder, 'status', '--porcelain', '--', ...paths) !== '';
  return {
    commit: modified ? `${commit || 'none'}-modified` : commit,
    modified,
  };
}

function summarize(resolved: ResolvedProject) {
  const { project, goldenPath, options, modules, services } = resolved;
  const chosen = Object.entries(options).map(([k, v]) => `${k}=${v}`);
  print(`
Project      ${project.name} (${project.owner})
Golden path  ${goldenPath.name}@${goldenPath.version}
Options      ${chosen.join(', ') || 'none'}
Modules      ${modules.map(m => m.metadata.name).join(', ')}
Services     ${services
    .map(s => `${s.name} (memory limit ${s.resources.limits.memory})`)
    .join(', ')}
Copies       ${resolved.environments
    .map(e => `${e.name}: ${e.replicas}`)
    .join(', ')}`);
}
