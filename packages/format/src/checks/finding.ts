import type { Finding, Severity } from '../schema/finding.js';

/** Where a finding is. */
export interface Where {
  readonly file?: string;
  readonly line?: number;
  readonly details?: Readonly<Record<string, unknown>>;
}

/** Makes a finding. */
export const finding = (
  severity: Severity,
  code: string,
  message: string,
  where: Where = {},
): Finding => ({
  severity,
  code,
  message,
  ...(where.file === undefined ? {} : { file: where.file }),
  ...(where.line === undefined ? {} : { line: where.line }),
  ...(where.details === undefined ? {} : { details: { ...where.details } }),
});

/** Makes an error. */
export const error = (code: string, message: string, where?: Where): Finding =>
  finding('error', code, message, where);

/** Makes a warning. */
export const warning = (
  code: string,
  message: string,
  where?: Where,
): Finding => finding('warning', code, message, where);

const KIB = 1024;

/** A size for people: `2 MiB`, `512 KiB`, `300 bytes`. */
export const size = (bytes: number): string =>
  bytes >= KIB * KIB
    ? `${+(bytes / KIB / KIB).toFixed(1)} MiB`
    : bytes >= KIB
      ? `${+(bytes / KIB).toFixed(1)} KiB`
      : `${bytes} bytes`;
