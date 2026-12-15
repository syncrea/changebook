/** Result of an operation that can fail in an expected way. Unexpected failures still throw. */
export type Result<T, E = string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/** A successful {@link Result}. */
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

/** A failed {@link Result}. */
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** The message of a caught value: its `message` when it is an Error, its text otherwise. */
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
