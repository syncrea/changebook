# Design: greet someone by name

## Decisions

### D1 A missing value falls back

`--name` without a value greets the world, as if no name was given: a script that passes an unset variable
keeps working.

## Open Questions

- Decided: an empty name falls back to the world too.
