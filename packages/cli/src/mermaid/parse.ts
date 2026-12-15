import type { DiagramParse } from '@changebook/format';
import mermaid from 'mermaid';

/** The longest first line of a message `check` prints; Mermaid lists every token it expected. */
const MESSAGE = 200;

/** The line a Mermaid parse error is at, 1-based: the failing token's, else the one the message names. */
const lineOf = (error: unknown, message: string): number | undefined => {
  const loc = (error as { hash?: { loc?: { first_line?: unknown } } } | null)
    ?.hash?.loc?.first_line;
  if (typeof loc === 'number' && Number.isInteger(loc) && loc > 0) return loc;
  const match = /\bon line (\d+)/i.exec(message);
  return match === null ? undefined : Number(match[1]);
};

/**
 * The message for people: a parse error's "Expecting …, got …" first (its "on line N" counts lines Mermaid
 * itself added), shortened, then Mermaid's whole message.
 */
const messageOf = (message: string): string => {
  const expecting = /^Parse error on line \d+:\n.*\n-*\^\n(.+)/.exec(message);
  if (expecting === null) return message;
  const first = expecting[1] ?? '';
  return `${first.length > MESSAGE ? `${first.slice(0, MESSAGE - 1)}…` : first}\n${message}`;
};

/**
 * Parses one diagram with Mermaid's own parser (add-plan-phase D8). Bundled with Mermaid, and with a stub in place
 * of DOMPurify, into `plugin/bin/changebook-mermaid.mjs`, which `check`, `publish` and `pack` load on demand.
 */
export const parseDiagram = async (source: string): Promise<DiagramParse> => {
  try {
    await mermaid.parse(source);
    return { ok: true };
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    const line = lineOf(error, raw);
    const message = messageOf(raw);
    return line === undefined
      ? { ok: false, message }
      : { ok: false, message, line };
  }
};
