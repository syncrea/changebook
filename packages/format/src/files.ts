/** A bundle as a map of its file paths (relative, `/`-separated, no folders) to their bytes. */
export type BundleFiles = ReadonlyMap<string, Uint8Array>;

const decoder = new TextDecoder('utf-8');
const encoder = new TextEncoder();

/** The text of a file's bytes (UTF-8; invalid sequences become U+FFFD). */
export const textOf = (bytes: Uint8Array): string => decoder.decode(bytes);

/** The UTF-8 bytes of a text. */
export const bytesOf = (text: string): Uint8Array => encoder.encode(text);

/** A file map from texts, for specs and tools that build bundles in memory. */
export const filesFromTexts = (
  texts: Readonly<Record<string, string | Uint8Array>>,
): BundleFiles =>
  new Map(
    Object.entries(texts).map(([path, content]) => [
      path,
      typeof content === 'string' ? bytesOf(content) : content,
    ]),
  );

/** Why a path cannot be part of a bundle, or `undefined` when it can. */
export const unsafePathReason = (path: string): string | undefined => {
  if (path === '') return 'empty path';
  if (path.startsWith('/')) return 'absolute path';
  if (path.includes('\\')) return 'backslash in path';
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused here
  if (/[\u0000-\u001f\u007f]/.test(path)) return 'control character in path';
  const segments = path.split('/');
  if (segments.some((segment) => segment === '..')) return '".." in path';
  if (segments.some((segment) => segment === '.' || segment === ''))
    return 'empty or "." segment in path';
  return undefined;
};

/** The length of a path in UTF-8 bytes. */
export const pathBytes = (path: string): number => encoder.encode(path).length;
