import { parseAllDocuments } from 'yaml';
import { createFiles, findGoldenPaths, NewProject } from './create';
import { LOCK_FILE } from './lock';
import { goldenPathId, Match } from './recommend';
import { bytes } from './template';
import {
  FileMode,
  GeneratedFile,
  GoldenPath,
  Platform,
  ResolvedProject,
} from './types';

export interface PreviewFile {
  path: string;
  /** Missing for encrypted passwords: they are new each time. */
  content?: string;
  /**
   * team: belongs to the team. shared: the team may edit it, and the platform
   * updates it until then. platform: must stay as created.
   */
  owner: 'team' | 'shared' | 'platform';
}

export interface Offer {
  /** Name and version, for "goldenPath" of a new project. */
  id: string;
  title: string;
  description: string;
  fits: GoldenPath['fits'];
  options: Record<string, string>;
  /** Choices of the developer that differ from the default. */
  changes: Match['changes'];
  includes: { name: string; description: string }[];
  /** Company rules that cannot be switched off. */
  required: string[];
  /** The most memory that the project may use, in MiB. */
  memory: number;
  files: PreviewFile[];
}

export interface Preview {
  /** Missing on a tie: then the developer decides. */
  recommended?: string;
  offers: Offer[];
  notSuitable: { title: string; reasons: string[] }[];
}

const OWNERS: Record<FileMode, PreviewFile['owner']> = {
  once: 'team',
  normal: 'shared',
  protected: 'platform',
  recorded: 'platform',
};

/** What createProject would do, without creating anything. */
export function previewProject(
  project: NewProject,
  platform: Platform,
): Preview {
  const { best, others, notSuitable } = findGoldenPaths(project, platform);
  return {
    recommended:
      best.length === 1 ? goldenPathId(best[0].goldenPath) : undefined,
    offers: [...best, ...others].map(match => offer(project, match, platform)),
    notSuitable: notSuitable.map(({ goldenPath, reasons }) => ({
      title: goldenPath.metadata.title,
      reasons,
    })),
  };
}

function offer(project: NewProject, match: Match, platform: Platform): Offer {
  const { files, resolved, generated, passwords } = createFiles(
    project,
    match,
    platform,
  );
  const modes = new Map(generated.map(file => [file.path, file.mode]));
  const ownerOf = (path: string) => {
    const mode = modes.get(path);
    if (mode) return OWNERS[mode];
    return path === LOCK_FILE || passwords.has(path) ? 'platform' : 'team';
  };
  const { goldenPath, options, changes } = match;
  return {
    id: goldenPathId(goldenPath),
    title: goldenPath.metadata.title,
    description: goldenPath.metadata.description,
    fits: goldenPath.fits,
    options,
    changes,
    includes: resolved.modules.map(({ metadata: { name, description } }) => ({
      name,
      description,
    })),
    required: platform.standards.required,
    memory: memoryOf(resolved, generated),
    files: [...files]
      .map(([path, content]) => ({
        path,
        content: passwords.has(path) ? undefined : content,
        owner: ownerOf(path),
      }))
      .sort((a, b) => (a.path < b.path ? -1 : 1)),
  };
}

/** Services come from the Score files, databases from the generated files. */
export function memoryOf(
  { services, environments: [{ replicas }] }: ResolvedProject,
  generated: GeneratedFile[],
): number {
  const limits = services.flatMap(s =>
    Array<string>(replicas).fill(s.resources.limits.memory),
  );
  for (const { content } of generated) {
    if (!content.includes('kind: StatefulSet')) continue;
    for (const document of parseAllDocuments(content)) {
      const { kind, spec } = document.toJS();
      if (kind !== 'StatefulSet') continue;
      for (const { resources } of spec.template.spec.containers) {
        limits.push(resources.limits.memory);
      }
    }
  }
  const total = limits.reduce((sum, limit) => sum + bytes(limit), 0);
  return Math.round(total / 1024 ** 2);
}
