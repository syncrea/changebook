// What Mermaid's parser needs of DOMPurify, without a DOM (add-plan-phase D8): the CLI only parses diagrams and never
// renders them, so nothing is sanitized here. Bundled in place of `dompurify` into plugin/bin/changebook-mermaid.mjs.

const identity = <T>(value: T): T => value;
const nothing = (): void => undefined;

/** The DOMPurify surface Mermaid touches while parsing: hooks are ignored, `sanitize` answers its input. */
const purify = {
  addHook: nothing,
  removeHook: nothing,
  removeHooks: nothing,
  removeAllHooks: nothing,
  sanitize: identity,
  setConfig: nothing,
  clearConfig: nothing,
  isSupported: false,
};

// eslint-disable-next-line no-restricted-exports -- it stands in for `dompurify`, whose default export Mermaid imports
export default purify;
