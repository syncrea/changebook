import { stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { DiagramParser } from '@changebook/format';

import type { Context } from './context.js';

/** The file next to the CLI that holds Mermaid's parser (add-plan-phase D8). */
export const MERMAID_FILE = 'changebook-mermaid.mjs';

/** Where the parser is: the context's file, else {@link MERMAID_FILE} next to this module (the bundled CLI). */
export const mermaidFile = (ctx: Pick<Context, 'mermaid'>): string =>
  ctx.mermaid ?? fileURLToPath(new URL(`./${MERMAID_FILE}`, import.meta.url));

const loaded = new Map<string, Promise<DiagramParser>>();

/**
 * Loads Mermaid's parser on demand (only `check`, `publish` and `pack` need it), or answers `undefined` when its
 * file is missing (the CLI run from source without a build).
 */
export const loadDiagramParser = async (
  ctx: Pick<Context, 'mermaid'>,
): Promise<DiagramParser | undefined> => {
  const file = mermaidFile(ctx);
  try {
    if (!(await stat(file)).isFile()) return undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  let parser = loaded.get(file);
  if (parser === undefined) {
    parser = import(pathToFileURL(file).href).then((module: unknown) => {
      const parse = (module as { parseDiagram?: unknown }).parseDiagram;
      if (typeof parse !== 'function')
        throw new Error(`${file} exports no parseDiagram`);
      return parse as DiagramParser;
    });
    loaded.set(file, parser);
  }
  return parser;
};
