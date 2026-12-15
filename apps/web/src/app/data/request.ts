import { inject, Injectable } from '@angular/core';
import {
  apiErrorSchema,
  CSRF_HEADER,
  err,
  ok,
  type Result,
} from '@changebook/format/contract';
import { Subject } from 'rxjs';
import type { z } from 'zod';

import { API_FETCH } from './transport';

/** Why a request failed, in the API's error shape (`{ code, message }`) plus what the web needs. */
export interface RequestFailure {
  /**
   * `unauthorized`: no or an ended session (401). `refused`: the server said no (another 4xx or 5xx, with its
   * code). `unreachable`: no answer at all. `invalid`: an answer that does not fit the contract.
   */
  readonly kind: 'unauthorized' | 'refused' | 'unreachable' | 'invalid';
  readonly status: number;
  readonly code: string;
  readonly message: string;
  /** From `Retry-After` on a 429 or 503, in seconds. */
  readonly retryAfterSeconds?: number;
  readonly details?: unknown;
}

/** Query parameters; `undefined` and `''` are left out. */
export type Query = Readonly<Record<string, string | number | undefined>>;

/** The methods that change something and carry the CSRF header. */
export type Method = 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** A path with its query string. */
export const urlOf = (path: string, query?: Query): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {}))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const search = params.toString();
  return search === '' ? path : `${path}?${search}`;
};

/** `Retry-After` in seconds: a number of seconds or an HTTP date. */
export const retryAfterOf = (
  header: string | null,
  now: number = Date.now(),
): number | undefined => {
  if (header === null || header.trim() === '') return undefined;
  if (/^\d+$/.test(header.trim())) return Number(header.trim());
  const at = Date.parse(header);
  return Number.isNaN(at)
    ? undefined
    : Math.max(0, Math.ceil((at - now) / 1000));
};

/** The failure of an answer that is not OK, from its status, its body and its `Retry-After`. */
export const failureOf = (
  status: number,
  body: unknown,
  retryAfterSeconds?: number,
): RequestFailure => {
  const parsed = apiErrorSchema.safeParse(body);
  const code = parsed.success ? parsed.data.code : `http-${status}`;
  const message = parsed.success
    ? parsed.data.message
    : `The server answered ${status}.`;
  return {
    kind: status === 401 ? 'unauthorized' : 'refused',
    status,
    code,
    message,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    ...(parsed.success && parsed.data.details !== undefined
      ? { details: parsed.data.details }
      : {}),
  };
};

const readJson = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  if (text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

/**
 * The one way the web talks to the API (add-web D2): `fetch` with the session cookie, the CSRF header on every
 * change, answers checked against the contract's schemas (`@changebook/format/contract`), failures as a
 * {@link RequestFailure}. A 401 outside `/api/session` is announced on {@link ApiClient.unauthorized}; the session
 * store sends the person to the login page and back afterwards.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  readonly #fetch = inject(API_FETCH);
  readonly #unauthorized = new Subject<void>();

  /** A request other than the session's own answered 401. */
  readonly unauthorized = this.#unauthorized.asObservable();

  /** `GET path?query`, the answer checked with `schema`. */
  get<T>(
    path: string,
    schema: z.ZodType<T>,
    query?: Query,
  ): Promise<Result<T, RequestFailure>> {
    return this.#run(urlOf(path, query), { method: 'GET' }, schema);
  }

  /** `GET path` of a file served as text (a version's file under `files/`), its body as it is. */
  getText(path: string): Promise<Result<string, RequestFailure>> {
    return this.#run<string>(urlOf(path), { method: 'GET' }, 'text');
  }

  /** A change (`POST`, `PATCH`, `PUT`, `DELETE`) whose answer is checked with `schema`. */
  send<T>(
    method: Method,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
    query?: Query,
  ): Promise<Result<T, RequestFailure>> {
    return this.#run(urlOf(path, query), this.#init(method, body), schema);
  }

  /** A change whose answer has no body (204). */
  act(
    method: Method,
    path: string,
    body?: unknown,
    query?: Query,
  ): Promise<Result<void, RequestFailure>> {
    return this.#run(urlOf(path, query), this.#init(method, body), undefined);
  }

  #init(method: Method, body: unknown): RequestInit {
    const headers: Record<string, string> = { [CSRF_HEADER]: '1' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    };
  }

  async #run<T>(
    url: string,
    init: RequestInit,
    schema: z.ZodType<T> | 'text' | undefined,
  ): Promise<Result<T, RequestFailure>> {
    let response: Response;
    try {
      response = await this.#fetch(url, {
        ...init,
        credentials: 'same-origin',
        headers: {
          Accept: schema === 'text' ? '*/*' : 'application/json',
          ...init.headers,
        },
      });
    } catch {
      return err({
        kind: 'unreachable',
        status: 0,
        code: 'unreachable',
        message: 'The server cannot be reached.',
      });
    }
    if (schema === 'text' && response.ok) {
      try {
        return ok((await response.text()) as T);
      } catch {
        return err({
          kind: 'unreachable',
          status: 0,
          code: 'unreachable',
          message: 'The server cannot be reached.',
        });
      }
    }
    const body = await readJson(response);
    if (!response.ok) {
      const failure = failureOf(
        response.status,
        body,
        retryAfterOf(response.headers.get('Retry-After')),
      );
      if (failure.kind === 'unauthorized' && !url.startsWith('/api/session'))
        this.#unauthorized.next();
      return err(failure);
    }
    if (schema === undefined || schema === 'text') return ok(undefined as T);
    const parsed = schema.safeParse(body);
    return parsed.success
      ? ok(parsed.data)
      : err({
          kind: 'invalid',
          status: response.status,
          code: 'invalid-answer',
          message: 'The server answered in a shape the web does not know.',
        });
  }
}
