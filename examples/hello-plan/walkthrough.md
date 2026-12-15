# Greet someone by name: the plan

`hello` greets only the world. The plan: `hello --name Ada` greets Ada, and without `--name` nothing changes.

## The greeting takes an optional name

[`greet`](code:src/greet.ts#L1) takes no argument today. It will take an optional `name` and fall back to
`world`, so every caller that passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

What this rejects: a second function `greetName`. Two ways to greet, and every caller would have to pick one.

## The command line passes it on

```mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "code:src/greet.ts#L3-L5"
  click greet "code:src/greet.ts#L1"
```

[`main`](code:src/greet.ts#L3-L5) will take `argv`, look for `--name` and hand the next argument to `greet`.

What this rejects: an argument parser library. One flag does not need a dependency.

## A missing value falls back

`--name` without a value greets the world, as if no name was given ([the decision](openspec:design#d1)): a
script that passes an unset variable keeps working.

What this rejects: an error for a missing value. It would break such scripts for a greeting.

## Open questions

- Should an empty name (`--name ""`) fall back to the world too ([in the design](openspec:design#open-questions))?
  I'd fall back: an empty value is almost always a script passing an unset variable, as in the step before.
  - (\*) Yes, fall back
  - ( ) No, greet the empty name

## How it will be verified

- By hand: `hello`, `hello --name Ada`, `hello --name` and `hello --name ""`.
- The [tasks](openspec:tasks) are ticked when both parts are built.
