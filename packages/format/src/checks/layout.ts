import { pathBytes, unsafePathReason, type BundleFiles } from '../files.js';
import type { Limits } from '../limits.js';
import type { Finding } from '../schema/finding.js';
import { error, size } from './finding.js';

/** The files every bundle has. */
export const REQUIRED_FILES = [
  'bundle.json',
  'walkthrough.md',
  'changes.patch',
] as const;

const DOCUMENTS =
  /^(walkthrough\.md|openspec\/(proposal|design|tasks)\.md|openspec\/specs\/[^/]+\/spec\.md)$/;

/** Whether a path has a place in a bundle's layout (add-bundle-format D3; `files/context/`: add-plan-phase D4). */
export const isLayoutPath = (path: string): boolean =>
  (REQUIRED_FILES as readonly string[]).includes(path) ||
  /^files\/(before|after|context)\/.+/.test(path) ||
  DOCUMENTS.test(path) ||
  /^assets\/.+/.test(path);

type ImageType = 'png' | 'jpeg' | 'gif' | 'webp';

const startsWith = (
  bytes: Uint8Array,
  prefix: readonly number[],
  at = 0,
): boolean => prefix.every((byte, i) => bytes[at + i] === byte);

const ascii = (text: string): readonly number[] =>
  [...text].map((c) => c.charCodeAt(0));

/** The image type of an asset by its first bytes, or `undefined` when it is none of png, jpeg, gif, webp. */
export const imageType = (bytes: Uint8Array): ImageType | undefined => {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a')))
    return 'gif';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8))
    return 'webp';
  return undefined;
};

const EXTENSIONS: Readonly<Record<ImageType, readonly string[]>> = {
  png: ['png'],
  jpeg: ['jpg', 'jpeg'],
  gif: ['gif'],
  webp: ['webp'],
};

const checkAsset = (
  path: string,
  bytes: Uint8Array,
  limits: Limits,
): readonly Finding[] => {
  const type = imageType(bytes);
  const extension = path.split('.').at(-1)?.toLowerCase() ?? '';
  const findings: Finding[] = [];
  if (type === undefined || !EXTENSIONS[type].includes(extension))
    findings.push(
      error(
        'asset-type',
        `${path} is not a png, jpeg, gif or webp image matching its name`,
        { file: path },
      ),
    );
  if (bytes.length > limits.assetBytes)
    findings.push(
      error(
        'too-large',
        `${path} is ${size(bytes.length)}, over the asset limit of ${size(limits.assetBytes)}`,
        { file: path, details: { limit: limits.assetBytes } },
      ),
    );
  return findings;
};

/** Checks the layout: paths, required and unexpected files, sizes, assets. */
export const checkLayout = (
  files: BundleFiles,
  limits: Limits,
): readonly Finding[] => {
  const findings: Finding[] = [];
  let total = 0;
  for (const [path, bytes] of files) {
    total += bytes.length;
    const unsafe = unsafePathReason(path);
    if (unsafe !== undefined) {
      findings.push(
        error('bad-path', `${JSON.stringify(path)}: ${unsafe}`, { file: path }),
      );
      continue;
    }
    if (pathBytes(path) > limits.pathBytes)
      findings.push(
        error(
          'path-too-long',
          `${path} is longer than ${limits.pathBytes} bytes`,
          { file: path },
        ),
      );
    if (!isLayoutPath(path)) {
      findings.push(
        error('unexpected-file', `${path} has no place in a bundle`, {
          file: path,
        }),
      );
      continue;
    }
    if (path.startsWith('assets/'))
      findings.push(...checkAsset(path, bytes, limits));
    if (DOCUMENTS.test(path) && bytes.length > limits.documentBytes)
      findings.push(
        error(
          'too-large',
          `${path} is ${size(bytes.length)}, over the limit of ${size(limits.documentBytes)}`,
          { file: path, details: { limit: limits.documentBytes } },
        ),
      );
    if (path === 'changes.patch' && bytes.length > limits.patchBytes)
      findings.push(
        error(
          'too-large',
          `the patch is ${size(bytes.length)}, over the limit of ${size(limits.patchBytes)}`,
          { file: path, details: { limit: limits.patchBytes } },
        ),
      );
    if (path.startsWith('files/') && bytes.length > limits.fileBytes)
      findings.push(
        error(
          'too-large',
          `${path} is ${size(bytes.length)}: leave it out as omitted "too-large"`,
          { file: path, details: { limit: limits.fileBytes } },
        ),
      );
  }
  for (const required of REQUIRED_FILES)
    if (!files.has(required))
      findings.push(
        error('missing-file', `the bundle has no ${required}`, {
          file: required,
        }),
      );
  if (total > limits.unpackedBytes)
    findings.push(
      error(
        'too-large',
        `the bundle is ${size(total)}, over the limit of ${size(limits.unpackedBytes)}`,
        { details: { limit: limits.unpackedBytes } },
      ),
    );
  if (files.size > limits.entries)
    findings.push(
      error(
        'too-many-entries',
        `the bundle has ${files.size} files, over the limit of ${limits.entries}`,
      ),
    );
  return findings;
};
