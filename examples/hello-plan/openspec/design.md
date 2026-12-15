# Design: greet someone by name

## Decisions

### D1 A missing value falls back

`--name` without a value greets the world, as if no name was given: a script that passes an unset variable
keeps working.

## Open Questions

- Should an empty name (`--name ""`) fall back to the world too? I'd fall back: an empty value is almost always a
  script passing an unset variable.
  - (\*) Yes, fall back
  - ( ) No, greet the empty name
