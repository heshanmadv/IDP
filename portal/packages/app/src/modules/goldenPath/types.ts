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

/** The answer of POST /api/golden-path/changes/preview. */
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
    reason: 'edited' | 'deleted' | 'not-needed';
    diff?: string;
  }[];
  problems: string[];
  memory: { before: number; after: number };
}
