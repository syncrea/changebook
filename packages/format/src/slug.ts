/** The slug of a text (add-bundle-format D8): `Größe & Grenzen prüfen` → `grosse-grenzen-prufen`. */
export const slug = (text: string): string => {
  const plain = text
    .replace(/ß/g, 'ss')
    .replace(/ẞ/g, 'SS')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return plain === '' ? 'section' : plain;
};

/**
 * A slugger for one document: the second equal slug gets `-2`, the third `-3`, in the order asked. `reserved`
 * slugs count as taken from the start (the walkthrough reserves `intro`).
 */
export const uniqueSlugs = (
  reserved: readonly string[] = [],
): ((text: string) => string) => {
  const taken = new Set(reserved);
  return (text) => {
    const base = slug(text);
    let candidate = base;
    for (let n = 2; taken.has(candidate); n++) candidate = `${base}-${n}`;
    taken.add(candidate);
    return candidate;
  };
};

/** The short anchor of a design heading that starts with `D<number>` (`D3 Our own tar` → `d3`). */
export const designShortAnchor = (heading: string): string | undefined => {
  const match = /^D(\d+)(?![\w])/.exec(heading.trim());
  return match === null ? undefined : `d${Number(match[1])}`;
};
