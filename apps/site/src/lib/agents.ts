/**
 * How the skill reaches each agent harness, as docs/agents.md documents it (its "Per agent" section): the same
 * commands, the same caveats. Change both together.
 */
export interface AgentHarness {
  /** A stable id, for the tab's and the panel's ids. */
  readonly id: string;
  /** The tab's label. */
  readonly label: string;
  /** One sentence before the commands; `backticks` mark code. */
  readonly intro: string;
  /** The commands to run, one per line; none where the install happens in the agent's own interface. */
  readonly commands?: string;
  /** After the commands: where the CLI comes from, what is not yet verified; `backticks` mark code. */
  readonly note: string;
}

/** The CLI for every agent but Claude Code, whose plugin brings it. */
const CLI_FROM_NPM =
  'The `changebook` command comes from npm: `npm i -g @syncrea/changebook` (Node 24).';

const skillsAdd = (agent: string): string =>
  `npx skills add syncrea/changebook --skill changebook -a ${agent}`;

/** The same command, set as code inside a sentence. */
const skillsAddInline = (agent: string): string => `\`${skillsAdd(agent)}\``;

export const AGENT_HARNESSES: readonly AgentHarness[] = [
  {
    id: 'claude-code',
    label: 'Claude Code',
    intro: 'In a session, add the marketplace and install the plugin:',
    commands:
      '/plugin marketplace add syncrea/changebook\n/plugin install changebook@changebook',
    note: 'The plugin brings the skill and the `changebook` command; nothing else to install.',
  },
  {
    id: 'codex',
    label: 'Codex CLI',
    intro:
      'Add the marketplace, then install `changebook` from `/plugins` and start a new session:',
    commands: 'codex plugin marketplace add syncrea/changebook',
    note: `Without the plugin: ${skillsAddInline('codex')}. ${CLI_FROM_NPM}`,
  },
  {
    id: 'copilot',
    label: 'Copilot CLI',
    intro: 'Add the marketplace and install the plugin:',
    commands:
      'copilot plugin marketplace add syncrea/changebook\ncopilot plugin install changebook@changebook',
    note: CLI_FROM_NPM,
  },
  {
    id: 'vscode',
    label: 'VS Code',
    intro:
      'Add syncrea/changebook as a plugin marketplace (in the Agent Customizations editor, or with the `chat.plugins.marketplaces` setting), then install `changebook` from the Plugins view.',
    note: `Not yet verified by hand. ${CLI_FROM_NPM}`,
  },
  {
    id: 'cursor',
    label: 'Cursor',
    intro: 'Install the skill into the project (add `-g` for every project):',
    commands: skillsAdd('cursor'),
    note: CLI_FROM_NPM,
  },
  {
    id: 'antigravity',
    label: 'Antigravity',
    intro: 'Install the plugin from its folder of the repository:',
    commands: 'agy plugin install https://github.com/syncrea/changebook/plugin',
    note: `Not yet verified; otherwise ${skillsAddInline('antigravity')}. ${CLI_FROM_NPM}`,
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    intro: 'Install the skill into the project (add `-g` for every project):',
    commands: skillsAdd('opencode'),
    note: CLI_FROM_NPM,
  },
  {
    id: 'pi',
    label: 'Pi',
    intro: 'Install the skill into the project (add `-g` for every project):',
    commands: skillsAdd('pi'),
    note: `With the \`pi-bg-bash\` extension, Pi is woken when your review arrives. ${CLI_FROM_NPM}`,
  },
  {
    id: 'other',
    label: 'Other agents',
    intro:
      'Amp, Cline, Goose, Kiro, Windsurf, Gemini CLI and the others that read Agent Skills should work with:',
    commands: 'npx skills add syncrea/changebook --skill changebook',
    note: `Not yet confirmed for each. ${CLI_FROM_NPM}`,
  },
];
