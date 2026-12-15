/** A set with `key` switched: removed when present, added when not (or always added with `on`). */
export const toggled = <T>(
  set: ReadonlySet<T>,
  key: T,
  on?: boolean,
): ReadonlySet<T> => {
  const next = new Set(set);
  if (on === true || (on === undefined && !next.has(key))) next.add(key);
  else next.delete(key);
  return next;
};
