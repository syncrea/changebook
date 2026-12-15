# Greet someone by name

`hello` greeted only the world. Now `--name Ada` greets Ada; without it, nothing changes.

## First the greeting takes a name

[`greet`](patch:src/greet.ts#L1-L2) gets an optional `name` and falls back to `world`, so every caller
that passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

An empty name (`--name ""`) falls back as well, as asked ([the fallback](patch:src/greet.ts#L2)).

## Then the command line passes it on

```mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "patch:src/greet.ts#L4-L8"
  click greet "patch:src/greet.ts#L1-L2"
```

[`main`](patch:src/greet.ts#L4-L8) looks for `--name` and hands the next argument on. A missing value
after `--name` gives `undefined`, so `greet` still says "Hello, world" (see
[the decision](openspec:design#d1)).
