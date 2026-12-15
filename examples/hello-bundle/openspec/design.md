# Design: greet someone by name

## Decisions

### D1 A missing value falls back

`--name` without a value greets the world, as if no name was given.

## Open Questions

- Should an empty name (`--name ""`) fall back to the world too?
  - ( ) Yes, fall back
  - ( ) No, greet the empty name
