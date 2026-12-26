// The answer of POST /api/golden-path/preview.
// Same as portal/packages/golden-path-engine/src/preview.ts, which runs only in the backend.

export interface PreviewFile {
  path: string;
  /** Missing for encrypted passwords. */
  content?: string;
  owner: 'team' | 'shared' | 'platform';
}

export interface Offer {
  id: string;
  title: string;
  description: string;
  fits: { language: string; architecture: string; target: string };
  options: Record<string, string>;
  changes: { option: string; from: string; to: string }[];
  includes: { name: string; description: string }[];
  required: string[];
  /** MiB */
  memory: number;
  files: PreviewFile[];
}

export interface Preview {
  recommended?: string;
  offers: Offer[];
  notSuitable: { title: string; reasons: string[] }[];
}

/** The answer of GET /api/golden-path/approvals/<project>. */
export interface Approval {
  commit?: string;
  approvedCommit?: string;
  problems: string[];
  checkedAt: string;
}

/** The answer of GET /api/golden-path/projects/<project>. */
export interface CurrentProject {
  name: string;
  goldenPath: { id: string; title: string };
  options: { name: string; value: string; allowed: string[] }[];
  services: { name: string; database: boolean }[];
  canAddServices: boolean;
  canAddDatabases: boolean;
  /** Only for a project on a VM. */
  port?: number;
}

/** What the team wants to change. */
export interface Change {
  project: string;
  options?: Record<string, string>;
  newServices?: { name: string; database?: boolean }[];
  newDatabases?: string[];
  port?: number;
}

/** The answer of POST /api/golden-path/existing/inspect. */
export interface FoundProject {
  javaVersion?: number;
  springBoot?: string;
  services: { path: string; name: string; database: boolean; port: number }[];
  existing: { title: string; note: string; paths: string[] }[];
  /** The suggested one first. */
  goldenPaths: {
    id: string;
    title: string;
    description: string;
    fits: Offer['fits'];
    options: { name: string; value: string; allowed: string[] }[];
    canAddDatabases: boolean;
  }[];
}

/** How an existing project joins the platform. */
export interface Adoption {
  repository: string;
  owner: string;
  system?: string;
  goldenPath: string;
  options: Record<string, string>;
  services: { path: string; name: string; database?: boolean }[];
  /** Only for a VM. */
  port?: number;
}

/** The answer of POST /api/golden-path/changes/preview and /existing/preview. */
export interface ChangePreview {
  id: string;
  summary: string[];
  files: {
    path: string;
    action: 'add' | 'update' | 'remove' | 'restore';
    content?: string;
    diff?: string;
  }[];
  byHand: {
    path: string;
    reason: 'edited' | 'deleted' | 'not-needed' | 'existing';
    diff?: string;
  }[];
  /** Only for a project that joins the platform. */
  todo?: { title: string; file?: string; snippet?: string }[];
  notes?: string[];
  problems: string[];
  memory: { before: number; after: number };
}

/** One project in the answer of GET /api/golden-path/updates. */
export interface ProjectUpdate {
  name: string;
  team: string;
  state: 'needed' | 'current' | 'open' | 'problem';
  change?: ChangePreview;
  url?: string;
  message?: string;
}
