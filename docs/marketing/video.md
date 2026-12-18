# Product video: plan and shot list

Status (2026-12-18): first full version with sound (`edit/out/changebook-16x9-{1080p,720p}.mp4`, 104.5 s), waiting for the owner's listen. Decided: about 100 s, no plan or OpenSpec in the film, music, the voice Bram (Higgsfield, ElevenLabs preset). Made so far: the demo project `tmp/marketing/video/demo/timesheet-api` (before the change), the theme
(`graphics/theme.js`) and a first G2 (`graphics/g2.js`, preview `g2-preview.mp4`), the voice samples. Work files go to
`tmp/marketing/video/` (git-ignored), like origami's film "Unfolded" (`origami/docs/marketing/video-unfolded.md`).

## Brief

- Audience: developers and leads who work with coding agents. Calm, exact and a little dry. No hype, no
  stock-footage people.
- Length about 100 s. 16:9 master at 1080p (also 720p for the website). A 9:16 cut can come later.
- Story: agents write code faster than anyone can own it. The tools we review with were made for something else,
  so problems pile up. changebook is made for this review, and the film shows one full round of it, for real. The
  basics only: a code change with its narrative, versions and feedback. No plan, no OpenSpec.
- Every screen is the real product, recorded with Playwright, and every terminal line comes from a real run. No
  generated UI.
- English voice-over, a male voice. Short on-screen keywords, never a caption that only repeats the voice.

## Decisions

### Real UI, recorded, not redrawn

The product is the proof, and developers notice fake UI right away. So the web is recorded, origami's way:

- A demo instance from `npm run local` (its own data folder), seeded through the CLI.
- `tmp/marketing/video/demo/record.mjs`, adapted from origami's: Chromium at 1920×1080, page zoom about 1.6 so
  type is large and sharp, a fixed clock, a visible cursor that eases to its targets, one scripted scene per shot
  (`scenes.mjs`). `apps/e2e` already has the selectors and the flow (`review-round.e2e.ts`, `shots.ts`).
- In the cut, every recording gets a slow push-in of 5 to 8 % (`compositing.md`). Labels and keywords go on top as
  PNGs from `labels.mjs`.
- The content is one of changebook's own changes, reviewed in changebook, like the website's screenshots. It is
  honest and it shows dogfooding. The change has to be small enough to read in two seconds: one diagram, one
  clear thing to comment on (for example a missing case the agent then adds in v2).

The web picks up new versions by itself (`apps/web/src/app/data/events.ts`), so v2 can arrive live on screen
without a reload.

### The agent's terminal: a coded scene built from a real run

Recording a live Claude Code session gives the right content but poor timing: it takes minutes, the output wraps,
and the moment of "I see your review" is easy to miss. So:

1. Do the round for real once (`npm run local:claude` against the demo instance): the agent publishes v1, waits
   in the background with `changebook comments --wait`, the owner sends the review, the agent answers and publishes
   v2. Keep the transcript, and the real v1 and v2 bundles for the web recordings.
2. Draw the terminal as a motion-graphics scene from that transcript: the same lines, cut short, typed in time with
   the voice, at a readable size, and shown split-screen beside the web for the hero moment.

### The motion-graphics skill: yes, with a changebook theme

The skill fits: Geist and Geist Mono, the `#ededed` ground and ink, shadows, grain, a moving camera, and rendering
with real motion blur. changebook follows origami's look by reference (DESIGN.md, add-web D14). Some points are
origami's own and are changed for this film, in a local `theme.js` loaded after `kit.js` (the skill stays as it
is):

| Skill says (origami)                                                 | For changebook                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Accents only the verdict colors (runs green, asks blue, refused red) | The accent is the pencil purple `#5b3fa6` (text `#4a3290`, tint `#ece8f7`): changebook's own color and the color of commenting. Status colors keep their meaning only as status: in review `#2c4e8c`, changes requested `#7a4c0f`, approved `#24553e`. |
| Danger and "the hard way" in refused red `#a1352a`                   | The problem pile uses the diff's red (`#8e2e24`, tint `#faecea`). It already means "something removed / wrong" in the product.                                                                                                                         |
| Paper `#f7f7f5`                                                      | Paper `#ffffff`, inset `#f2f2ef`, hairline `#e2e2de` (DESIGN.md)                                                                                                                                                                                       |
| The swan, and the origami lockup                                     | No mark: the wordmark set in type (`apps/site/src/components/Wordmark.astro`). The brand animation is our own: a page turns from v1 to v2 and the wordmark settles.                                                                                    |
| "Not too technical": code and terminals only as texture              | The opposite audience. Code, diffs and the terminal are content here. The size rule still holds: at least 40 px for captions, and code zoomed until it can be read.                                                                                    |
| Mail, calendar, stamps as objects                                    | Our objects: a diff page, a Markdown file, a pull request, a chat with copied feedback, the notebook sheet, the purple pencil.                                                                                                                         |

If the theme works, it can later become an option of the skill (a `brand` per project).

### Higgsfield: sound only

- **Voice-over:** yes, `text2speech_v2` with an ElevenLabs preset voice (origami's `say.sh`). Male voices
  only; samples of a short list to choose from (`tmp/marketing/video/voice/`): calm and dry, an engineer talking to engineers. Lines for tight beats are recorded
  phrase by phrase so each lands on its picture.
- **Sound:** a few quiet sounds: a key click when the review is sent, a soft notification tone when the background
  wait wakes up, a page turn for v1 to v2. Generated (Mirelo, high-passed like origami's).
- **Music:** yes, sparse and low, ducked under the voice: uneasy under the pile, opening at the turn, resolving at
  the end card.
- **Not used:** generated video. There are no people or places to show, and generated UI or text would hurt
  credibility with this audience. `higgsfield-faceless-video` is not used either: it is a generic pipeline and we
  need exact control of every frame.

## Beats and shots

Kinds: **G** motion graphics (coded), **D** recording of the web, **T** the coded terminal, **S** split-screen of
T and D. Timings are first guesses until the voice is recorded.

The problems are the ones a developer meets when reviewing an agent's change: the sheer amount, no narrative,
misalignment that goes unnoticed, giving feedback by describing places in a chat box, and agent reviews that check
but do not make the change yours. "Pushing just to see your diff" is one of them, mentioned in passing, not the
hook. The film's round pays them off: the story surfaces the one decision that was off, and the owner points at it.

### 1. The hook, 0:00–0:06

VO: "Your agent just changed forty-three files. In eleven minutes."

| Shot | Len | What                                                                                                                                       |
| ---- | --- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| G1   | 6.0 | On ink. A file tree fills line by line, faster and faster; a counter runs to "43 files · +2,318 −604" and a small clock stops at "11 min". |

### 2. The pile, 0:06–0:32

VO: "Now it's yours. The diff gives you files, not the story behind them. So the one decision you would never have
made sits in file twenty-three, unnoticed. When you do find something, you describe where: this file, that line,
the other function, all in a chat box. An agent review catches bugs. It doesn't make the change yours. And you push
it, just to see your diff."

| Shot | Len  | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G2   | 26.0 | On ink, one continuous scene. The 43 files fall into a stack of diff cards in alphabetical order ("files, not the story"). One card in the middle glows the diff red for a moment and is buried by the next ones ("unnoticed"). A chat box slides in and fills with typed feedback that overflows: "In src/api/versions.ts around line 120 … and in the second step … and the box that …" ("feedback by description"). An agent-review badge lands: "✓ 0 issues" ("checked, not owned"). A small draft pull request drops on top ("pushed to see the diff"). The stack leans under its weight; a red "LGTM" stamp lands crooked on it. |

### 3. What it costs, 0:32–0:38

VO: "With coding agents, most of the work is now verifying what they built. That is how you come to own it."

| Shot | Len | What                                                                                                                                                                                                                      |
| ---- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G3   | 6.0 | The pile drops away. Two words stay, large: **Ownership.** **Verification.** A bar fills to "~70 %" over "Effort spent verifying what agents built". The ink turns to the grey ground: the last frame is the first of G4. |

### 4. The turn, 0:38–0:41

VO: "changebook is made for this review."

| Shot | Len | What                                                                                                                 |
| ---- | --- | -------------------------------------------------------------------------------------------------------------------- |
| G4   | 3.0 | One sheet of notebook paper slides in, a pencil line underlines the wordmark. Keyword: "Own what your agents build." |

### 5. One round, for real, 0:41–1:33

The change is a code change with its narrative, no plan and no OpenSpec. It contains one decision that is off (the
"file twenty-three" of beat 2), and the story makes it visible in its second step.

| Shot | Len  | VO                                                                                                      | What                                                                                                                                                                                                                                                                                                            |
| ---- | ---- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T2   | 4.0  | "With changebook, your agent tells its change as a story."                                              | "publish this for my review", then `changebook publish`, the checks pass, the URL. The agent ends its turn: "Waiting for your review." A small "waiting" line stays (the background `comments --wait`).                                                                                                         |
| D1   | 7.0  | "Step by step. Click a box of the diagram, and you're on the code that does it."                        | The walkthrough, status "in review". `j` to step two; a diagram box is clicked and its code opens in the pane beside the story. There it is: the decision that is off. Keyword: "every step linked to its code".                                                                                                |
| D2   | 12.0 | "Something's off? Don't describe where. Point at it: a sentence, a box, a line. And say what you want." | The feedback mode is the hero of the film. `c`: the sheet turns into purple graph paper. Three comments in three places, each anchored where it is made: a sentence of the story, the diagram box, a diff line in another file. The pins stay. Keyword: "commenting is pointing", answering the chat box of G2. |
| D3   | 3.0  | "Send them as one review."                                                                              | Send review → Request changes. The chip turns amber: "changes requested".                                                                                                                                                                                                                                       |
| S1   | 7.0  | "Your agent was waiting. It has your review the moment you send it."                                    | Split-screen, the hero shot: the click on the left, and at the same moment on the right the background wait ends, "review: changes requested, 3 threads". A soft tone. Keyword: "no copy and paste".                                                                                                            |
| T3   | 5.0  | "It answers every thread, does the work,"                                                               | The agent reads the threads, each with its exact place, edits the files (a short diff flashes by), runs the tests. Time-compressed with a small clock.                                                                                                                                                          |
| S2   | 4.0  | "and publishes the next version."                                                                       | Right: `changebook publish`, v2. Left: the open page gets v2 by itself; the version chip turns, with a page-turn sound.                                                                                                                                                                                         |
| D4   | 7.0  | "You see exactly what changed, and what it did with each comment."                                      | Compare v1 → v2: the answered threads with the agent's answers, and only the lines that changed. Keyword: "only what changed".                                                                                                                                                                                  |
| D5   | 3.0  | "When it's right, you approve. And now it's yours."                                                     | Approve; the chip turns green.                                                                                                                                                                                                                                                                                  |

### 6. The close, 1:33–1:40

VO: "changebook. Own what your agents build. Open source, on your own machine."

| Shot | Len | What                                                                                                                    |
| ---- | --- | ----------------------------------------------------------------------------------------------------------------------- |
| G5   | 3.5 | The round as a loop: publish → review → next version, the three status colors on it, then it settles into the wordmark. |
| G6   | 3.5 | End card: the wordmark, "Own what your agents build.", `npx -y @syncrea/changebook serve`, changebook.syncrea.ch.       |

## Production

1. **Content:** pick or make the change (small, with one obvious thing to comment on) and run the round for real
   with `npm run local:claude`. Keep the transcript and the v1 and v2 bundles.
2. **Demo instance and recorder:** a fresh `npm run local` data folder seeded with v1, a reset script that puts
   it back before each take, `record.mjs` and `scenes.mjs` for D1 to D5 and for the web half of S1 and S2. v2 is
   published by a script at the right moment of the take, so it arrives live.
3. **Theme and stills:** `theme.js` (colors, paper, the wordmark), then G1 to G6 and T1 to T3 as scenes. Check stills
   first, approval before rendering.
4. **Voice:** the script above, tightened. 3 or 4 voice samples, the owner picks one. Then the timings come from
   the audio and the scenes are timed to it.
5. **Sound:** the three or four sounds, music optional.
6. **Edit:** `rough.sh` (push-ins, splits, joins), `callouts.mjs` (keywords, end card), `sound.sh` (voice, ducked
   music, sounds), `final.sh` (16:9 at 1080p and 720p).

## The change in the film

Invented, so the off decision reads in two seconds without knowing the codebase: a small TypeScript HTTP API (a
made-up project, no organization names) gets rate limiting. The agent quietly limits by client IP instead of by API
key, so every customer behind one office NAT shares one limit, and one key can dodge it from many IPs. The walkthrough's
second step shows it: the diagram box "limit key" opens `src/rate-limit/key.ts`, which reads `req.ip`. The owner's
three comments: on that box ("limit per API key, not per IP"), on a sentence of the story that claims "per client",
and on a diff line in the config (the window should come from config, not a constant). v2 keys by API key, falls back
to the IP only for unauthenticated routes, and moves the window to config.

The project is big enough to make the "43 files" of the hook plausible for the agent's whole session, but the change
in the round stays small.

## The real round (done 2026-12-18)

Run headless (`demo/run/agent.sh`, task in `demo/run/task.txt`; the agent waited in the foreground because a headless
session cannot be woken). The review went in through the API as the web sends it (`demo/run/review.mjs`); the
agent's wait ended at once with the three threads. v1 and v2 are in `demo/bundles/` with the threads and the review,
the whole session in `demo/run/stream.jsonl`, the server's state after the round in `demo/data-after-round/`. 12 min,
about $0.93.

For the recordings: the agent's replies carry the default token name `<user>@<host>`; the replay publishes with a
token of its own name ("Claude Code") so no private name is on screen. The change id is `main` (the agent worked on
main); the replay can publish under a better id.

## The web recordings

- `demo/replay/reset.sh`: a fresh server on 127.0.0.1:4383 (data in `demo/replay/data`), the agent's token named
  "Claude Code", v1 published as the change `rate-limit` (`publish.mjs` rewrites id, author and branch; for v2 it maps
  the answers onto the new threads by their targets).
- `demo/rec/record.mjs <take> <out.mp4>`: plays a take from `takes.mjs` in Chromium at 1280×720 CSS pixels drawn at 2×,
  keeps the browser's own screencast frames (JPEG 95) with their times and joins them at 24 fps into 2560×1440, so the
  edit can push in on the diagram without losing sharpness. Playwright's own video was too soft. Marks for the cut go
  to `<out>.marks.json`.
- Take `round` (about 70 s, one take): D1 the walkthrough and the diagram box "count it for the client IP" opening its
  code; D2 comment mode with three comments (the box, "each client IP" selected in the intro, line 2 of
  `rate-limit.ts` opened from step 1); D3 "Review and send" with Request changes; S2 v2 published by the replay while
  the page is open, which turns into v2 by itself with the notice "v2 by an agent"; D4 "What changed": the compare
  page with the note and the three answered threads; D5 Approve v2. Reset before every take.

## Terminal, close and rough cut

- `graphics/term.js`: the agent's terminal, drawn from the real session's lines (shortened), with typed commands, a
  drawn spinner while `comments --wait` runs, and a green-filled frame (`WEB`) that the edit lays the web clip into.
  Scenes `t2` (publish, 4 s), `s1` (the review lands at the moment of the click, 7 s), `t3` (the work, time
  compressed, 5 s), `s2` (address, publish v2, 4 s); the split scenes keep a still camera so the web fits its frame.
- `graphics/g5.js`: G5 and G6 in one scene (7 s): the loop "The agent publishes · You comment · The next version" with
  the three status chips, folding into the wordmark, the tagline, `npx -y @syncrea/changebook serve` and the site.
- `edit/rough.sh`: the rough cut (100 s, 1080p, no sound): the scenes in order, web shots cut from the one take,
  sped up to their slot and pushed in slowly (scale per frame, fixed crop). Timings follow the plan until the voice
  is recorded.

## Sound and the first full version

- The pile ends with the LGTM stamp landing and then cracking in two ("LG" and "TM" fall apart): "looks good" was
  not good after all.
- Voice: Bram (Higgsfield, ElevenLabs preset) reads the whole script in **one generation** (`voice/full.txt`, lines
  joined by 1.5 s breaks), so room, voice and intonation stay continuous; lines recorded one by one sounded stitched.
  `voice/cut.py` cuts the take at the pauses between lines, found from word timestamps (faster-whisper, local,
  `voice/words-a.jsonl`); each file keeps half of the take's pause on both sides, and `lead.json` says where its
  speech starts. Lines of one sentence keep the take's own pause between them.
- The picture follows the voice: the pile runs 29.4 s (its beats warped onto the voice in `g2.js`), G3 7 s.
  `edit/sound.sh` places each line relative to its scene's start.
- Music: ElevenLabs Music v2.5, instrumental, music from the first second (the first track opened with 40 s of
  hi-hats only and was dropped): `sound/music-2.mp3` (A) and `sound/music-3.mp3` (B), ducked under the voice with a
  sidechain. Sounds from Mirelo: the stamp, its crack, the click on "Request changes" with a soft chime as the review
  reaches the agent, a page turn as v2 arrives.
- `edit/final.sh <name>`: the 1080p master and a 720p copy in `edit/out/`, 109 s (2 s outro after the last line, music fading out), about −17 LUFS. Music A is the chosen one. `loudnorm` drops its last buffer at the end of a stream: the voice is padded before it and trimmed after.
