import { createInterface } from 'node:readline';

import { err, ok, type Result } from '@changebook/format';

/** A terminal input that can switch off its echo. */
type Input = NodeJS.ReadableStream & {
  readonly isTTY?: boolean;
  setRawMode?: (mode: boolean) => unknown;
};

const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const BACKSPACES = new Set(['\u007f', '\b']);

/** Reads characters without echo until Enter; Ctrl+C or Ctrl+D cancel. */
const readRaw = (
  input: Input,
  output: NodeJS.WritableStream,
): Promise<Result<string>> =>
  new Promise((resolve) => {
    let typed = '';
    const finish = (result: Result<string>): void => {
      input.removeListener('data', onData);
      input.setRawMode?.(false);
      input.pause();
      output.write('\n');
      resolve(result);
    };
    const onData = (chunk: Buffer | string): void => {
      for (const char of chunk.toString()) {
        if (char === CTRL_C || char === CTRL_D) return finish(err('cancelled'));
        if (char === '\r' || char === '\n') return finish(ok(typed));
        if (BACKSPACES.has(char)) typed = typed.slice(0, -1);
        else typed += char;
      }
    };
    input.setRawMode?.(true);
    input.resume();
    input.on('data', onData);
  });

/** Reads one line from a pipe (no terminal, so nothing is echoed). */
const readLine = (input: Input): Promise<Result<string>> =>
  new Promise((resolve) => {
    const lines = createInterface({ input, terminal: false });
    let answered = false;
    lines.once('line', (line) => {
      answered = true;
      lines.close();
      resolve(ok(line));
    });
    lines.once('close', () => {
      if (!answered) resolve(err('no input'));
    });
  });

/**
 * Asks a question on stderr and reads the answer without showing it, not even its length (add-cli `login`).
 * From a pipe it reads one line.
 */
export const promptHidden = async (
  question: string,
  input: Input,
  output: NodeJS.WritableStream,
): Promise<Result<string>> => {
  output.write(question);
  return input.isTTY === true && input.setRawMode !== undefined
    ? readRaw(input, output)
    : readLine(input);
};
