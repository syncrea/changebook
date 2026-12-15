// Spec helpers for every package (Node only): the example bundles and bundles made in memory.
export {
  buildBundle,
  numberedLines,
  PLAN_CONTEXT_FILE,
  planBundle,
  type BundleSpec,
  type FileChange,
} from './build-bundle.js';
export {
  loadExample,
  loadPatchFixture,
  text,
  withBundleJson,
  withFiles,
  type ExampleName,
} from './examples.js';
export {
  ITEM_FIXTURE,
  type ExpectedItem,
  type ItemFixtureCase,
} from './items-fixture.js';
