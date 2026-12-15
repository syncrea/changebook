# Greet someone by name

`hello` greeted only the world. Now `hello --name Ada` greets Ada, and without `--name` nothing changes. Built
as planned; the open question was decided as recommended.

## The greeting takes an optional name

[`greet`](patch:src/greet.ts#L1-L2) takes an optional `name` and falls back to `world`, so every caller that
passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

What this rejects: a second function `greetName`. Two ways to greet, and every caller would have to pick one.

## The command line passes it on

```mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "patch:src/greet.ts#L4-L8"
  click greet "patch:src/greet.ts#L1-L2"
```

[`main`](patch:src/greet.ts#L4-L8) takes `argv`, looks for `--name` and hands the next argument to `greet`.

What this rejects: an argument parser library. One flag does not need a dependency.

## A missing value falls back

`--name` without a value greets the world, as if no name was given ([the decision](openspec:design#d1)): the
next argument is `undefined`, and [`greet`](patch:src/greet.ts#L2) falls back.

What this rejects: an error for a missing value. It would break such scripts for a greeting.

## Open questions

- Decided: an empty name (`--name ""`) falls back to the world too, as recommended: `||` instead of `??` in
  [the fallback](patch:src/greet.ts#L2).

## How it was verified

- By hand: `hello`, `hello --name Ada`, `hello --name` and `hello --name ""` print what the
  [requirement](spec:greeting#greet-by-name) says.
- The [tasks](openspec:tasks) are ticked.
