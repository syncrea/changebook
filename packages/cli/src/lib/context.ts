/** The exit codes of every command (add-cli D11). */
export const EXIT = {
  ok: 0,
  /** Findings, a refusal by the server, a conflict. */
  refused: 1,
  /** Wrong use: arguments, a missing bundle, outside a repository. */
  usage: 2,
  /** The server is unreachable, or refused the credentials (401). */
  server: 3,
} as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** What a command runs with: the folder, the environment and the two output streams. Specs pass their own. */
export interface Context {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Writes the command's output (stdout). */
  readonly out: (text: string) => void;
  /** Writes progress and warnings (stderr). */
  readonly err: (text: string) => void;
  /** Where hidden input is read from (`login`), and the key shortcuts of `serve` in a terminal. */
  readonly stdin: NodeJS.ReadableStream & {
    isTTY?: boolean;
    setRawMode?: (mode: boolean) => unknown;
  };
  /** Whether stdout is a terminal (`serve` prints a login link only then, never into a log or a file). */
  readonly stdoutIsTTY?: boolean;
  /** Where a prompt's question goes. */
  readonly stderr: NodeJS.WritableStream;
  /** Mermaid's parser file (default: `changebook-mermaid.mjs` next to the CLI; add-plan-phase D8). */
  readonly mermaid?: string;
  /** Opens a URL in the default browser; false when none could be opened (default: the system's opener). */
  readonly openBrowser?: (url: string) => Promise<boolean>;
  /** The server's module for `serve` (default: `../server/server.mjs` from the CLI, in the npm package). */
  readonly serverModule?: string;
  /** The built web for `serve` (default: `../web` from the CLI, in the npm package). */
  readonly webDir?: string;
  /** Ends `serve` (default: SIGINT or SIGTERM). */
  readonly stop?: AbortSignal;
  /** The CLI's own file, for `self-update` (default: this file as it runs). */
  readonly cliFile?: string;
}

/** An expected failure that ends a command with its exit code and a message on stderr. */
export class CliFailure extends Error {
  constructor(
    readonly exitCode: ExitCode,
    message: string,
  ) {
    super(message);
    this.name = 'CliFailure';
  }
}

/** Ends the command with an exit code and a message. */
export const fail = (exitCode: ExitCode, message: string): never => {
  throw new CliFailure(exitCode, message);
};
