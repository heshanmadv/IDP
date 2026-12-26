export * from './types';
export { IdpError } from './errors';
export { loadPlatform } from './platform';
export { resolveProject } from './resolve';
export { render } from './render';
export { createLock, readLock, writeLock, LOCK_FILE } from './lock';
export {
  planChanges,
  planRemovals,
  type Action,
  type PlannedFile,
} from './plan';
export { checkProject } from './check';
export { createProject, type NewProject } from './create';
export {
  adoptProject,
  inspectProject,
  type Adoption,
  type FoundProject,
  type Todo,
} from './adopt';
export {
  changeProject,
  currentProject,
  type ChangeResult,
  type CurrentProject,
  type ProjectChange,
} from './change';
export { updateProject, type UpdateResult } from './update';
export {
  previewProject,
  type Offer,
  type Preview,
  type PreviewFile,
} from './preview';
export { createPasswords, passwordFile } from './secrets';
export {
  recommend,
  describeRecommendation,
  type Match,
  type Mismatch,
  type Needs,
  type Recommendation,
} from './recommend';
export { readVersions, NOT_BUILT } from './versions';
export { readFolder } from './files';
export {
  approve,
  newEntry,
  readEntry,
  selectFiles,
  writeEntry,
  type ProjectSource,
  type RegistryEntry,
} from './approve';
