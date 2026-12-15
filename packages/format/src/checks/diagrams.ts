import type { VersionIndex } from '../index/types.js';
import type { Finding } from '../schema/finding.js';
import { error } from './finding.js';

/** What a Mermaid parser answers for one diagram: it parses, or why not (its `line` 1-based in the source given). */
export type DiagramParse =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string; readonly line?: number };

/**
 * A Mermaid parser the caller provides (add-plan-phase D8): the CLI hands in Mermaid's own `parse`, so the format
 * stays free of Mermaid and browser-safe.
 */
export type DiagramParser = (source: string) => Promise<DiagramParse>;

const WALK = 'walkthrough.md';

/** A parse error on a line is reported from its `Parse error on line N:` line on; the first line is the message. */
const firstLine = (message: string): string =>
  (message.split('\n').find((line) => line.trim() !== '') ?? message)
    .trim()
    .replace(/:$/, '');

/**
 * Checks the syntax of every Mermaid diagram of the walkthrough with the given parser (add-plan-phase D8): the
 * parser receives what the web renders (the source without `click` lines and directives), and a failure is the
 * error `mermaid-syntax` at the walkthrough line the parser names (else at the diagram's fence).
 */
export const checkDiagrams = async (
  index: Pick<VersionIndex, 'walkthrough'>,
  parse: DiagramParser,
): Promise<readonly Finding[]> => {
  const diagrams = (index.walkthrough?.steps ?? []).flatMap((step) =>
    step.blocks.flatMap((block) =>
      block.diagram === undefined
        ? []
        : [{ step, block, diagram: block.diagram }],
    ),
  );
  const answers = await Promise.all(
    diagrams.map(({ diagram }) => parse(diagram.source)),
  );
  return diagrams.flatMap(({ step, block, diagram }, i) => {
    const answer = answers[i];
    if (answer === undefined || answer.ok) return [];
    const offset =
      answer.line === undefined
        ? undefined
        : diagram.sourceLines[answer.line - 1];
    const place = `walk:${step.slug}/${block.n}`;
    return [
      error(
        'mermaid-syntax',
        `the ${diagram.type || 'diagram'} (block ${block.n} of step ${step.slug}) does not parse: ${firstLine(answer.message)}`,
        {
          file: WALK,
          line: offset === undefined ? block.line : block.line + 1 + offset,
          details: { place, message: answer.message },
        },
      ),
    ];
  });
};
