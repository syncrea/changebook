import { Command, CommanderError, InvalidArgumentError } from 'commander';

import { addOpenSpec } from './commands/add-openspec.js';
import { addPatch } from './commands/add-patch.js';
import { check, pack } from './commands/check.js';
import { comments } from './commands/comments.js';
import { init } from './commands/init.js';
import { phase } from './commands/phase.js';
import { login, logout } from './commands/login.js';
import { publish } from './commands/publish.js';
import { pull } from './commands/pull.js';
import { refs } from './commands/refs.js';
import { selfUpdate } from './commands/self-update.js';
import { openWeb } from './commands/open.js';
import { serve } from './commands/serve.js';
import { setStatus } from './commands/status.js';
import { listTokens, makeToken, revokeToken } from './commands/token.js';
import {
  actOnThread,
  address,
  replyText,
  type ThreadAction,
} from './commands/threads.js';
import { findBundle, serverBundle } from './lib/bundle-folder.js';
import { CLI_VERSION, ServerError } from './lib/client.js';
import { CliFailure, EXIT, type Context } from './lib/context.js';
import { repositoryRoot } from './lib/git.js';

const positive = (value: string): number => {
  const n = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(n))
    throw new InvalidArgumentError('a positive whole number');
  return n;
};

interface BundleFlag {
  readonly bundle?: string;
}
interface ServerFlag extends BundleFlag {
  readonly server?: string;
  readonly reply?: string;
}

/** The commands that start a bundle and set its phase (cli-bundles). */
const startCommands = (program: Command, ctx: Context): void => {
  const local = async (flags: BundleFlag) =>
    findBundle(await repositoryRoot(ctx), flags.bundle);
  program
    .command('init [id]')
    .description(
      'start a bundle in .changebook/<id>/ from the repository (git, OpenSpec)',
    )
    .option(
      '--base <ref>',
      'where the change starts (default: the merge base with the default branch)',
    )
    .option(
      '--openspec <change>',
      'the OpenSpec change to add (also the default id)',
    )
    .option(
      '--author <text>',
      'who publishes (default: CHANGEBOOK_AUTHOR, else the token name)',
    )
    .option('--plan', 'start a plan (phase: plan; default: build)')
    .action(
      (
        id: string | undefined,
        flags: {
          base?: string;
          openspec?: string;
          author?: string;
          plan?: boolean;
        },
      ) => init(ctx, id, flags),
    );
  program
    .command('phase [phase]')
    .description(
      'print the phase, or set what the next version is: plan or build',
    )
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .action(async (wanted: string | undefined, flags: BundleFlag) =>
      phase(ctx, await local(flags), wanted),
    );
};

/** The commands that build and check a bundle (cli-bundles). */
const bundleCommands = (
  program: Command,
  ctx: Context,
  done: (code: number) => void,
): void => {
  const local = async (flags: BundleFlag) =>
    findBundle(await repositoryRoot(ctx), flags.bundle);
  program
    .command('add-patch')
    .description(
      'write changes.patch, files/ and the file list from base..head',
    )
    .option(
      '--base <ref>',
      'where the change starts (default: the bundle’s base)',
    )
    .option('--head <ref>', 'where it ends (default: HEAD)')
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .action(async (flags: BundleFlag & { base?: string; head?: string }) =>
      addPatch(ctx, await local(flags), flags),
    );
  program
    .command('add-openspec <change>')
    .description(
      'copy an OpenSpec change (or its newest archived copy) into the bundle',
    )
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .action(async (change: string, flags: BundleFlag) =>
      addOpenSpec(ctx, await local(flags), change),
    );
  program
    .command('refs [kind]')
    .description(
      'list every target that can be linked, with its reference (kind: patch, code, spec, openspec, walk)',
    )
    .option(
      '--file <path>',
      'only the targets of this touched file; with code: every line of any file at the bundle’s head',
    )
    .option(
      '--match <text>',
      'with code --file: only the lines that contain the text',
    )
    .option('--old', 'also the runs of deleted lines')
    .option(
      '--items',
      'also the list items (with the options of decisions), table rows, and the messages and notes of sequence diagrams',
    )
    .option('--json', 'as JSON')
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .action(
      async (
        kind: string | undefined,
        flags: BundleFlag & {
          file?: string;
          match?: string;
          old?: boolean;
          items?: boolean;
          json?: boolean;
        },
      ) => refs(ctx, await local(flags), kind, flags),
    );
  program
    .command('check')
    .description(
      'run the format’s checks and Mermaid’s parser; exit 1 on any error',
    )
    .option('--json', 'as JSON')
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .action(async (flags: BundleFlag & { json?: boolean }) =>
      done(await check(ctx, await local(flags), flags)),
    );
  program
    .command('pack')
    .description('check, then write <id>-v<version>.tar.gz')
    .option('--out <file>', 'where to write the archive')
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .action(async (flags: BundleFlag & { out?: string }) =>
      pack(ctx, await local(flags), flags),
    );
  program
    .command('address <thread> [reply]')
    .description('answer a thread with the next publish')
    .option('--reply-file <file>', 'the reply from a file')
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .action(
      async (
        thread: string,
        reply: string | undefined,
        flags: BundleFlag & { replyFile?: string },
      ) =>
        address(
          ctx,
          await local(flags),
          thread,
          await replyText(ctx, reply, flags.replyFile),
        ),
    );
};

const serverOptions = (command: Command): Command =>
  command
    .option('--bundle <id>', 'the bundle (default: the only one)')
    .option(
      '--server <url>',
      'the server (default: CHANGEBOOK_URL, else the local one)',
    );

/** The commands that talk to the server (cli-server). */
const serverCommands = (program: Command, ctx: Context): void => {
  serverOptions(program.command('publish'))
    .description('check, pack and upload the next version with its answers')
    .option(
      '--note <text>',
      'what changed since the last version (required from version 2 on)',
    )
    .option('--note-file <file>', 'the note from a file')
    .option('--draft', 'publish as a draft')
    .option('--json', 'as JSON')
    .action(
      async (
        flags: ServerFlag & {
          note?: string;
          noteFile?: string;
          draft?: boolean;
          json?: boolean;
        },
      ) =>
        publish(
          ctx,
          await findBundle(await repositoryRoot(ctx), flags.bundle),
          flags,
        ),
    );
  program
    .command('pull [id]')
    .description('unpack a published version into .changebook/<id>/')
    .option('--version <n>', 'the version (default: the latest)', positive)
    .option('--force', 'overwrite changes since the last publish')
    .option('--server <url>', 'the server (default: CHANGEBOOK_URL)')
    .action(
      (
        id: string | undefined,
        flags: { version?: number; force?: boolean; server?: string },
      ) => pull(ctx, id, flags),
    );
  serverOptions(program.command('comments'))
    .description(
      'the latest reviews and the threads where they sit; --wait for the next review',
    )
    .option('--state <state>', 'open, resolved or all', 'open')
    .option(
      '--version <n>',
      'place them into this version (default: the latest)',
      positive,
    )
    .option(
      '--wait [seconds]',
      'wait for the next review (default 600 s)',
      positive,
    )
    .option('--json', 'as JSON')
    .action(
      async (
        flags: ServerFlag & {
          state?: string;
          version?: number;
          wait?: number | true;
          json?: boolean;
        },
      ) => comments(ctx, await serverBundle(ctx, flags.bundle), flags),
    );
  for (const [action, text] of [
    ['reply', 'reply to a thread now'],
    ['resolve', 'resolve a thread now, optionally with a reply'],
    ['reopen', 'reopen a thread now, optionally with a reply'],
  ] as const) {
    const command = serverOptions(
      program.command(
        action === 'reply' ? `reply <thread> <text>` : `${action} <thread>`,
      ),
    ).description(text);
    if (action !== 'reply')
      command.option('--reply <text>', 'a reply to add first');
    command.action(async (thread: string, ...rest: unknown[]) => {
      const flags = (action === 'reply' ? rest[1] : rest[0]) as ServerFlag;
      const body = action === 'reply' ? (rest[0] as string) : flags.reply;
      await actOnThread(
        ctx,
        (await serverBundle(ctx, flags.bundle)).id,
        action as ThreadAction,
        thread,
        body,
        flags.server,
      );
    });
  }
  serverOptions(program.command('status <status>'))
    .description('set the change’s status: draft, in-review, merged or closed')
    .action(async (status: string, flags: ServerFlag) =>
      setStatus(
        ctx,
        (await serverBundle(ctx, flags.bundle)).id,
        status,
        flags.server,
      ),
    );
};

/** `changebook token`: tokens for agents elsewhere (a container, another machine), listed and revoked. */
const tokenCommands = (program: Command, ctx: Context): void => {
  const server = (command: Command): Command =>
    command.option(
      '--server <url>',
      'the server (default: CHANGEBOOK_URL, else the local one)',
    );
  const token = server(
    program
      .command('token')
      .enablePositionalOptions()
      .description(
        'make a token for an agent elsewhere and print CHANGEBOOK_URL and CHANGEBOOK_TOKEN for it',
      )
      .option('--name <agent>', 'the agent the token is for (required)')
      .option('--json', 'as JSON'),
  ).action((flags: { name?: string; server?: string; json?: boolean }) =>
    makeToken(ctx, flags),
  );
  server(token.command('list'))
    .description('list the tokens: names, ids and times (never their values)')
    .option('--json', 'as JSON')
    .action((flags: { server?: string; json?: boolean }) =>
      listTokens(ctx, flags),
    );
  server(token.command('revoke <name-or-id>'))
    .description('revoke a token, by its id or by a name only one token has')
    .option('--json', 'as JSON')
    .action((which: string, flags: { server?: string; json?: boolean }) =>
      revokeToken(ctx, which, flags),
    );
};

/** The commands of the local server, the browser, the credentials and updates (cli-server, local-server). */
const machineCommands = (program: Command, ctx: Context): void => {
  program
    .command('open [bundle]')
    .description(
      'open the web logged in, on a change or the list (a one-time login link)',
    )
    .option('--bundle <id>', 'the change (the same as [bundle])')
    .option(
      '--server <url>',
      'the server (default: CHANGEBOOK_URL, else the local one)',
    )
    .option('--print', 'print the page’s URL instead of opening a browser')
    .action(
      (
        bundle: string | undefined,
        flags: { bundle?: string; server?: string; print?: boolean },
      ) => openWeb(ctx, { ...flags, bundle: bundle ?? flags.bundle }),
    );
  program
    .command('serve')
    .description(
      'run the server and the web on this machine (127.0.0.1:4380), until Ctrl+C',
    )
    .option('--port <n>', 'the port (default 4380)', positive)
    .option('--host <addr>', 'the address to listen on (default 127.0.0.1)')
    .option(
      '--data <dir>',
      'the data folder (default: CHANGEBOOK_DATA, else $XDG_DATA_HOME/changebook)',
    )
    .action((flags: { port?: number; host?: string; data?: string }) =>
      serve(ctx, flags),
    );
  program
    .command('login')
    .description('ask the passphrase (hidden) and store a token for the server')
    .option('--server <url>', 'the server (default: CHANGEBOOK_URL)')
    .option('--name <name>', 'the token’s name (default: <user>@<host>)')
    .action((flags: { server?: string; name?: string }) => login(ctx, flags));
  program
    .command('logout')
    .description('revoke the token in use (CHANGEBOOK_TOKEN or the stored one)')
    .option('--server <url>', 'the server (default: CHANGEBOOK_URL)')
    .action((flags: { server?: string }) => logout(ctx, flags));
  tokenCommands(program, ctx);
  program
    .command('self-update')
    .description('update the CLI the way it was installed (plugin, npm)')
    .action(() => selfUpdate(ctx));
};

/** The `changebook` program for a context. */
export const createProgram = (
  ctx: Context,
  done: (code: number) => void,
): Command => {
  const program = new Command()
    .name('changebook')
    .description(
      'Builds, checks and publishes change bundles, and works through their feedback.',
    )
    .version(CLI_VERSION)
    .enablePositionalOptions()
    .exitOverride()
    .configureOutput({
      writeOut: (text) => ctx.out(text.replace(/\n$/, '')),
      writeErr: (text) => ctx.err(text.replace(/\n$/, '')),
    });
  startCommands(program, ctx);
  bundleCommands(program, ctx, done);
  serverCommands(program, ctx);
  machineCommands(program, ctx);
  return program;
};

const QUIET_EXITS = new Set([
  'commander.helpDisplayed',
  'commander.version',
  'commander.help',
]);

/** Runs the CLI with arguments (without `node` and the script) and answers the exit code (add-cli D11). */
export const runCli = async (
  argv: readonly string[],
  ctx: Context,
): Promise<number> => {
  let code: number = EXIT.ok;
  const program = createProgram(ctx, (c) => (code = c));
  try {
    await program.parseAsync([...argv], { from: 'user' });
    return code;
  } catch (error) {
    if (error instanceof CommanderError)
      return QUIET_EXITS.has(error.code) ? EXIT.ok : EXIT.usage;
    if (error instanceof CliFailure) {
      ctx.err(`changebook: ${error.message}`);
      return error.exitCode;
    }
    if (error instanceof ServerError) {
      ctx.err(
        `changebook: the server refused: ${error.code}: ${error.message}`,
      );
      return EXIT.refused;
    }
    throw error;
  }
};
