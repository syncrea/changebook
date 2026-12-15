const MIB = 1024 * 1024;

/**
 * The limits of a bundle (add-bundle-format D11). The CLI's checks and the server's reading use the same
 * values; the server may lower them through its configuration, never raise them.
 */
export interface Limits {
  /** The archive, compressed, in bytes. */
  readonly archiveBytes: number;
  /** The bundle unpacked, in bytes. */
  readonly unpackedBytes: number;
  /** Entries in an archive (files and folders). */
  readonly entries: number;
  /** Touched files in the patch. */
  readonly touchedFiles: number;
  /** Files under `files/context/` (add-plan-phase D4). */
  readonly contextFiles: number;
  /** `changes.patch`, in bytes. */
  readonly patchBytes: number;
  /** One file under `files/`, in bytes; a larger one is left out as `omitted: "too-large"`. */
  readonly fileBytes: number;
  /** `walkthrough.md` and each OpenSpec document, in bytes. */
  readonly documentBytes: number;
  /** One asset, in bytes. */
  readonly assetBytes: number;
  /** One Mermaid diagram's source, in characters. */
  readonly diagramChars: number;
  /** References made in one bundle. */
  readonly references: number;
  /** A path in an archive, in UTF-8 bytes. */
  readonly pathBytes: number;
}

/** The default limits. */
export const LIMITS: Limits = {
  archiveBytes: 25 * MIB,
  unpackedBytes: 100 * MIB,
  entries: 5000,
  touchedFiles: 2000,
  contextFiles: 200,
  patchBytes: 20 * MIB,
  fileBytes: 2 * MIB,
  documentBytes: 1 * MIB,
  assetBytes: 5 * MIB,
  diagramChars: 50_000,
  references: 5000,
  pathBytes: 255,
};
