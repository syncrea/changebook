# changebook

Review what your coding agents changed the way you would like a colleague to show it to you: as a short story with
diagrams, the patch, the touched code and the spec behind it, in one place where you read, click through and comment.
Your agents pick up the comments, answer them and publish the next version.

The two biggest issues with AI-generated work are **ownership** and **verification**: by our estimate, around 70% of
the effort now goes into verifying what agents produced, and that is also how you come to own it. changebook is made
for that review, in place of a Markdown file in the repository and some code checked on your own: guided journeys
through a change (or through a plan, before it is built), feedback that goes back to the agent by itself, every version
with its feedback rounds, kept so you can come back to it, and exactly what changed between versions.

Do you often push changes just to see your diff? A draft pull request is a decent view, but it is made for others to
review your work, not for your own last look, and with agents that last look matters more and more. changebook is the
place for it, before anything goes to a pull request: a story instead of a description, linked to the code it explains.

Website: [changebook.syncrea.ch](https://changebook.syncrea.ch)

![The change view: a walkthrough step by step, a decision of the design open beside it](docs/design/look-and-feel/shots/e/1280x800.png)

## What it is

- **A changebook** describes one change of your product, as a bundle: `walkthrough.md` (the story, step by step,
  with Mermaid diagrams whose boxes link to the code), `changes.patch`, the touched files before and after, and the
  OpenSpec change if there is one. Every reference (`patch:src/a.ts#L10-L24`, `spec:auth#log-in-with-a-passphrase`)
  is checked and becomes a link, both ways.
- **The server** keeps every version of every changebook and your comments on them.
- **The web** lists the changes and shows one as a whole: story, diagrams, diff, specs, versions compared, with a
  comment mode for your feedback and a review (approve, ask for changes).
- **The `changebook` CLI and the agent skill** (`plugin/`) let a coding agent build, check and publish a changebook,
  wait for your review, answer each thread and publish the next version. A change usually starts as a plan you
  approve and continues as the build in the same changebook, so your threads on the plan carry over to the code.

## Who it is for

One person reviewing the work of their own coding agents, with the server on their machine or their private network.
There is one passphrase (for you and your agents) and no user accounts; it is not built to face the internet
([SECURITY.md](SECURITY.md)). Several people and collaboration may come later.

## Quick start

You need Node 24 and a coding agent.

1. **Run the server** on your machine (it listens on `127.0.0.1:4380` and keeps its data in
   `~/.local/share/changebook`; it makes its own passphrase, so there is nothing to set up):

   ```bash
   npm i -g @syncrea/changebook
   changebook serve
   ```

2. **Open the web**: `serve` prints a login link that logs you in once, within 10 minutes. In its terminal, `l`
   prints a new link, `o` opens the browser logged in and `q` stops (Ctrl+C too). From another terminal,
   `changebook open` does the same:

   ```bash
   changebook open
   ```

   `serve` prints the link only to a terminal: started from a script or into a log, it prints none.

3. **Install changebook for your agent** (below). On the same machine the agent needs no settings: the CLI finds the
   local server by itself. An agent elsewhere (in a container, on another machine) needs a token: start `serve` with
   `--host` on an address it can reach, run `changebook token --name <agent>` and give the agent the two lines it
   prints, `CHANGEBOOK_URL` (set to the address the agent reaches) and `CHANGEBOOK_TOKEN`. `changebook token list`
   shows the tokens, `changebook token revoke <name>` ends one.

4. **Ask your agent for a changebook** of the change it just made ("publish this for my review"). Comment in the web,
   finish the review, and the agent answers with the next version.

Prefer a container? The image `ghcr.io/syncrea/changebook` runs the same server; [docs/self-hosting.md](docs/self-hosting.md)
has `docker run`, Compose, the variables, backups and updates. Give your agent the server with `CHANGEBOOK_URL` and a
token from `changebook token --name <agent> --server <url>` as `CHANGEBOOK_TOKEN` (or `CHANGEBOOK_PASSPHRASE`), or run
`changebook login` once.

## Install for your agent

How to install the skill and the CLI for Claude Code, Codex, Copilot, Cursor and other agents, and what works with
each of them, is in [docs/agents.md](docs/agents.md).

## Documentation

- [docs/self-hosting.md](docs/self-hosting.md): running the image, its variables, data, backups and updates.
- [docs/agents.md](docs/agents.md): the supported agents and how to install changebook for each.
- [plugin/skills/changebook/SKILL.md](plugin/skills/changebook/SKILL.md): what the agent does, step by step.
- [openspec/](openspec/): how changebook is specified; every change starts as an OpenSpec proposal.
- [docs/design/DESIGN.md](docs/design/DESIGN.md): the look of the web.

## Building from source

```bash
npm ci --ignore-scripts
npm run build && npm test
npx nx serve api   # the server on 127.0.0.1:3000 (CHANGEBOOK_DATA and CHANGEBOOK_PASSPHRASE in the environment)
npx nx serve web   # the web's dev server, passing /api on to the server
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the rest: the checks, the OpenSpec flow and the commit conventions.

## Licence

Apache-2.0, copyright syncrea GmbH; see [LICENSE](LICENSE) and [NOTICE](NOTICE). What each artifact ships from
others comes with its notices ([plugin/THIRD_PARTY_NOTICES.md](plugin/THIRD_PARTY_NOTICES.md) for the CLI).
