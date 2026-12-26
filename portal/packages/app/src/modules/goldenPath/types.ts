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
