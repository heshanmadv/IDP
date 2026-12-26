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
import { describeRecommendation, recommend } from './recommend';
import { render } from './render';
import { resolveProject } from './resolve';
import { createPasswords, passwordFile } from './secrets';
import { FileMap, ResolvedProject, ResolvedService } from './types';
import { useCurrentVersions } from './update';

const HELP = `Usage: idp <command> <project folder> [options]
       idp recommend --language <l> --architecture <a> --target <t> [--<option> <value>]

  recommend  Find the golden path for your needs, for example
               --language java --architecture microservices --target kubernetes --registry ghcr
  validate   Check idp.yaml and score/*.yaml, and show what would be created
  render     Create or update the project files. Edited files are kept.
  secrets    Create encrypted passwords for new databases
               --certificate <file>  default: platform/cluster/sealed-secrets.pem
  check      Test the project against the company rules
  approve    Check the pushed commit and record it for deployment
               --registry <folder>   clone of the idp-projects repository
               --environment <name>  default: the first one in idp.yaml
             Set GITHUB_TOKEN to a token that can read Actions.
  examples   After a change of the platform: create the expected files of
             platform/examples again. Needs no project folder.

  --platform <folder>   default: the platform folder of this repository
`;

const hasPassword = (folder: string, service: ResolvedService) =>
  fs.existsSync(path.join(folder, passwordFile(service)));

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
  if (
    args[0] === 'recommend' &&
    !args.some(a => a === '--help' || a === '-h')
  ) {
    runRecommend(args.slice(1), repository);
    return;
  }
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      platform: { type: 'string' },
      registry: { type: 'string' },
      environment: { type: 'string' },
      certificate: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, folder, ...rest] = positionals;
  if (values.help || !command) {
    print(HELP);
    return;
  }
  if (command === 'examples' && !folder) {
    updateExamples(repository);
    return;
  }
  if (!folder || rest.length) throw new IdpError(['give one project folder']);

  const { platform, modified } = openPlatform(repository, values.platform);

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
    if (resolved.services.some(s => s.database && !hasPassword(folder, s))) {
      print(`\nNow create the database passwords: idp secrets ${folder}`);
    }
  } else if (command === 'secrets') {
    const existing = readFolder(folder);
    const created = createPasswords(
      resolveProject(existing, platform),
      existing,
      values.certificate
        ? {
            ...platform,
            sealCertificate: fs.readFileSync(values.certificate, 'utf8'),
          }
        : platform,
    );
    for (const [name, content] of created) {
      const file = path.join(folder, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
      print(`  create        ${name}`);
    }
    if (!created.size) print('Nothing to do: no database needs a password.');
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

/** Look at the difference in Git: this is what every project gets. */
function updateExamples(repository: string) {
  const { platform } = openPlatform(repository);
  const examples = path.join(repository, 'platform/examples');
  for (const name of fs.readdirSync(examples).sort()) {
    const input = readFolder(path.join(examples, name, 'input'));
    const old = readFolder(path.join(examples, name, 'expected'));
    // An older project gets idp.yaml and score/ only when it joins.
    const own: FileMap = new Map(
      [...old].filter(([file]) => /^(idp\.yaml$|score\/)/.test(file)),
    );
    const { files } = useCurrentVersions(new Map([...own, ...input]), platform);
    const expected: FileMap = new Map([
      ...[...own.keys()].map(file => [file, files.get(file)!] as const),
      ...render(resolveProject(files, platform), platform)
        .filter(file => !input.has(file.path))
        .map(file => [file.path, file.content] as const),
    ]);
    let changed = 0;
    const write = (part: string, file: string, content?: string) => {
      const target = path.join(examples, name, part, file);
      if (content === undefined) fs.rmSync(target);
      else {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content);
      }
      changed++;
    };
    if (files.get('idp.yaml') !== input.get('idp.yaml') && !own.size) {
      write('input', 'idp.yaml', files.get('idp.yaml'));
    }
    for (const file of new Set([...old.keys(), ...expected.keys()])) {
      if (old.get(file) !== expected.get(file)) {
        write('expected', file, expected.get(file));
      }
    }
    print(`  ${name.padEnd(16)} ${changed} files changed`);
  }
}

function runRecommend(args: string[], repository: string) {
  // The options come from the golden paths, so any name is accepted here.
  const names = args
    .filter(a => a.startsWith('--'))
    .map(a => a.slice(2).split('=')[0]);
  const { values } = parseArgs({
    args,
    options: Object.fromEntries(
      names.map(name => [name, { type: 'string' as const }]),
    ),
  });
  const {
    platform: folder,
    language,
    architecture,
    target,
    ...options
  } = values as Record<string, string | undefined>;
  const missing = Object.entries({ language, architecture, target })
    .filter(([, value]) => !value)
    .map(([name]) => `--${name} is needed`);
  if (!language || !architecture || !target) throw new IdpError(missing);

  const { platform } = openPlatform(repository, folder);
  const answer = recommend(
    {
      requirements: { language, architecture, target },
      options: options as Record<string, string>,
    },
    platform,
  );
  print(describeRecommendation(answer, platform));
}

function openPlatform(repository: string, folder?: string) {
  const platformFolder = path.resolve(
    folder ?? path.join(repository, 'platform'),
  );
  const { commit, modified } = platformVersion([
    platformFolder,
    path.join(repository, 'portal/packages/golden-path-engine'),
  ]);
  return {
    platform: loadPlatform(readFolder(platformFolder), commit),
    modified,
  };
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
