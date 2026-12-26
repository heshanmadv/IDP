/** File contents by path. Paths use "/" and have no leading "./". */
export type FileMap = Map<string, string>;

/**
 * normal: updated by the platform until a team edits it.
 * protected: teams must not edit it.
 * once: created once, then owned by the team.
 * recorded: written by the build; the platform only adds or removes services.
 */
export type FileMode = 'normal' | 'protected' | 'once' | 'recorded';

export interface Project {
  metadata: {
    name: string;
    owner: string;
    description?: string;
    system?: string;
  };
  requirements: { language: string; architecture: string; target: string };
  goldenPath: string;
  options?: Record<string, string>;
  settings?: Record<string, string | number>;
  services: string[];
  /** Only when the team brought its own code: where it is, for each service. */
  existingCode?: Record<string, CodeLocation>;
  environments: string[];
}

export interface CodeLocation {
  /** Where the build starts. */
  folder: string;
  /** The folder of this service, when the build has several modules. */
  module?: string;
}

export interface ScoreWorkload {
  metadata: { name: string };
  service?: { ports?: Record<string, { port: number; targetPort?: number }> };
  containers: Record<
    string,
    {
      image: string;
      variables?: Record<string, string>;
      resources?: {
        requests?: Record<string, string>;
        limits?: Record<string, string>;
      };
      [key: string]: unknown;
    }
  >;
  resources?: Record<string, { type: string; [key: string]: unknown }>;
}

export interface GoldenPath {
  metadata: {
    name: string;
    version: string;
    title: string;
    description: string;
  };
  fits: { language: string; architecture: string; target: string };
  modules: string[];
  options: Record<string, { default: string; allowed: string[] }>;
}

export interface Module {
  metadata: { name: string; version: string; description: string };
  appliesWhen?: Record<string, string[]>;
  /** Optional parts of the company standards that must be filled in. */
  needs?: 'jfrog'[];
  /** Used in place of this module for a project that brings its own code. */
  replaces?: string;
  requires?: string[];
  conflicts?: string[];
  provides?: string[];
  slots?: Record<string, 'list' | 'map'>;
  contributes?: Record<string, unknown[] | Record<string, unknown>>;
  values?: Record<string, string>;
  files?: {
    template: string;
    path: string;
    forEach?: 'service' | 'database' | 'environment';
    mode?: FileMode;
  }[];
}

export interface Standards {
  metadata: { version: string };
  github: { organization: string };
  /** Missing when the company has no JFrog. */
  jfrog?: { host: string; repository: string; provider: string };
  required: string[];
  settings: Record<
    string,
    { default: string | number; allowed?: (string | number)[] }
  >;
  allowedImages?: string[];
  rules: {
    id: string;
    when: { environment: string };
    require: { minReplicas: number };
  }[];
}

export interface Platform {
  /** Git commit of the platform data. Recorded in idp.lock. */
  commit: string;
  goldenPaths: Map<string, GoldenPath>;
  modules: Map<string, Module>;
  standards: Standards;
  templates: FileMap;
  /** Public certificate that encrypts passwords for the cluster. */
  sealCertificate?: string;
  scoreSchema: object;
  projectSchema: object;
}

export interface ResolvedService {
  name: string;
  /** Name in the cluster: project name + service name. */
  fullName: string;
  javaPackage: string;
  port: number;
  targetPort: number;
  image: string;
  /** Commit that the image was built from, or "not-built-yet". */
  version: string;
  variables: { name: string; value: string }[];
  /** Only for code that the platform did not create. */
  code?: CodeLocation & { path: string };
  /** True when the Score file asks for a database. */
  database: boolean;
  resources: {
    requests: Record<string, string>;
    limits: Record<string, string>;
  };
}

/** A project after defaults, options and company standards are applied. */
export interface ResolvedProject {
  project: Project['metadata'] & { description: string };
  requirements: Project['requirements'];
  goldenPath: GoldenPath['metadata'];
  options: Record<string, string>;
  settings: Record<string, string | number>;
  services: ResolvedService[];
  environments: { name: string; replicas: number }[];
  github: Standards['github'];
  jfrog?: Standards['jfrog'];
  modules: Module[];
  slots: Record<string, unknown[] | Record<string, unknown>>;
  values: Record<string, string>;
}

export interface GeneratedFile {
  path: string;
  content: string;
  module: string;
  mode: FileMode;
}

export interface Lock {
  apiVersion: 'idp/v1';
  kind: 'Lock';
  goldenPath: string;
  platformCommit: string;
  modules: Record<string, string>;
  files: Record<string, string>;
}
