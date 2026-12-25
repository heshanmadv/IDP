import { IdpError } from './errors';
import { selectModules } from './modules';
import { GoldenPath, Platform, Project } from './types';

export interface Needs {
  /** Without a target, the golden path decides where the project runs. */
  requirements: Omit<Project['requirements'], 'target'> & { target?: string };
  /** Only the options that matter to the developer, such as registry. */
  options: Record<string, string>;
}

export interface Match {
  goldenPath: GoldenPath;
  /** Every option of the golden path, with the requested values applied. */
  options: Record<string, string>;
  /** Requested values that differ from the default. */
  changes: { option: string; from: string; to: string }[];
}

export interface Mismatch {
  goldenPath: GoldenPath;
  reasons: string[];
}

export interface Recommendation {
  /** More than one on a tie: then the developer decides. */
  best: Match[];
  /** These fit too, but need more changes. */
  others: Match[];
  /** The closest ones first. */
  notSuitable: Mismatch[];
}

/** How idp.yaml names a golden path. */
export const goldenPathId = ({ metadata }: GoldenPath) =>
  `${metadata.name}@${metadata.version}`;

/**
 * Finds the golden paths for a list of needs. Uses rules only, so the same
 * needs always give the same answer.
 */
export function recommend(needs: Needs, platform: Platform): Recommendation {
  const matches: Match[] = [];
  const notSuitable: Mismatch[] = [];

  const goldenPaths = [...platform.goldenPaths.values()].sort((a, b) =>
    a.metadata.name < b.metadata.name ? -1 : 1,
  );
  for (const goldenPath of goldenPaths) {
    const result = compare(needs, goldenPath, platform);
    if ('reasons' in result) notSuitable.push(result);
    else matches.push(result);
  }

  // Sorting keeps the order by name when two are equal.
  notSuitable.sort((a, b) => a.reasons.length - b.reasons.length);
  matches.sort((a, b) => a.changes.length - b.changes.length);
  const fewest = matches[0]?.changes.length;
  return {
    best: matches.filter(m => m.changes.length === fewest),
    others: matches.filter(m => m.changes.length !== fewest),
    notSuitable,
  };
}

function compare(
  { requirements, options: wanted }: Needs,
  goldenPath: GoldenPath,
  platform: Platform,
): Match | Mismatch {
  const reasons: string[] = [];
  for (const [key, value] of Object.entries(requirements)) {
    const offered = goldenPath.fits[key as keyof typeof goldenPath.fits];
    if (value !== undefined && offered !== value) {
      reasons.push(`${key} is ${offered}, you asked for ${value}`);
    }
  }

  const options = Object.fromEntries(
    Object.entries(goldenPath.options).map(([k, v]) => [k, v.default]),
  );
  const changes: Match['changes'] = [];
  for (const [option, value] of Object.entries(wanted)) {
    const offer = goldenPath.options[option];
    if (!offer) {
      // Not having something is also what "none" asks for.
      if (value !== 'none') {
        reasons.push(`it has no option "${option}", you asked for ${value}`);
      }
    } else if (!offer.allowed.includes(value)) {
      reasons.push(
        `${option} can be ${offer.allowed.join(
          ' or ',
        )}, you asked for ${value}`,
      );
    } else if (value !== offer.default) {
      changes.push({ option, from: offer.default, to: value });
      options[option] = value;
    }
  }

  // Never recommend a combination that "idp render" would refuse.
  if (!reasons.length) {
    try {
      selectModules(goldenPath, options, platform);
    } catch (error) {
      if (!(error instanceof IdpError)) throw error;
      reasons.push(...error.problems);
    }
  }
  return reasons.length
    ? { goldenPath, reasons }
    : { goldenPath, options, changes };
}

/** The answer as text for people. */
export function describeRecommendation(
  { best, others, notSuitable }: Recommendation,
  platform: Platform,
): string {
  const blocks: string[] = [];

  if (best.length > 1) {
    blocks.push(`${best.length} golden paths fit equally well. You decide.`);
  }
  for (const { goldenPath, options, changes } of best) {
    const open = Object.entries(goldenPath.options)
      .filter(
        ([name, { allowed }]) =>
          allowed.length > 1 && !changes.some(c => c.option === name),
      )
      .map(
        ([name, { allowed }]) =>
          `${name}: ${options[name]} (choices: ${allowed.join(', ')})`,
      );
    const chosen = Object.entries(options).map(([k, v]) => `${k}: ${v}`);
    blocks.push(
      [
        `${best.length > 1 ? 'Match' : 'Best match'}: ${goldenPathId(
          goldenPath,
        )}`,
        `  ${goldenPath.metadata.description}`,
        `  fits      ${Object.keys(goldenPath.fits).join(', ')}`,
        ...changes.map(c => `  change    ${c.option}: ${c.from} -> ${c.to}`),
        ...open.map(line => `  default   ${line}`),
        `  included  ${platform.standards.required.join(', ')}`,
        '  Write this in idp.yaml:',
        `    goldenPath: ${goldenPathId(goldenPath)}`,
        ...(chosen.length ? [`    options: { ${chosen.join(', ')} }`] : []),
      ].join('\n'),
    );
  }
  for (const { goldenPath, changes } of others) {
    blocks.push(
      `Also fits: ${goldenPathId(goldenPath)}, with ${changes.length} change${
        changes.length === 1 ? '' : 's'
      } to its defaults (${changes
        .map(c => `${c.option}: ${c.from} -> ${c.to}`)
        .join(', ')})`,
    );
  }

  const closest = notSuitable[0]?.reasons.length;
  if (!best.length) blocks.push('No golden path fits.');
  for (const { goldenPath, reasons } of notSuitable) {
    const label =
      !best.length && reasons.length === closest ? 'Closest' : 'Not suitable';
    blocks.push(
      [
        `${label}: ${goldenPathId(goldenPath)}`,
        ...reasons.map(r => `  ${r}`),
      ].join('\n'),
    );
  }
  return blocks.join('\n\n');
}
