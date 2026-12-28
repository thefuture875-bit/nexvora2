/**
 * Why the console could not read its database, said plainly.
 *
 * The console used to throw when a query failed, which the owner saw as an
 * opaque 500 with a Next.js digest and nothing else. A page that throws tells
 * nobody which of several very different problems it hit: a connection string
 * that is not a URL, a host that does not answer, a password the server
 * rejects, a database that exists but has no `world_` tables, or tables that
 * are behind the code. They have different fixes and only one of them is about
 * the code at all, so the page names the one it hit, in both languages, and
 * keeps the full error in the deployment log.
 *
 * This file is deliberately dependency-free: it classifies a thrown value and
 * reads a connection string, nothing else. `loadConsoleState` in `console.ts`
 * is what turns a failed read into a page state.
 */

import { databaseUrlFromEnv } from './env.ts';

export type ConsoleFailureKind =
  | 'bad_url'
  | 'unreachable'
  | 'auth'
  | 'missing_database'
  | 'missing_tables'
  | 'outdated_schema'
  | 'invalid_id'
  | 'unknown';

/** What the page needs to say: the kind, the driver's code, and the target it tried. */
export type ConsoleFailure = {
  kind: ConsoleFailureKind;
  code: string | null;
  target: string | null;
  detail: string;
};

/**
 * Driver and socket codes, mapped to the one thing the owner can act on.
 *
 * Postgres SQLSTATE first: 3D000 is the database itself missing, 42P01 a table,
 * 42703 a column (the migrations are behind the code), 28P01/28000 the
 * credentials. Then the libuv/Node codes a failed connection raises before any
 * SQL runs at all.
 */
const KIND_BY_CODE: Record<string, ConsoleFailureKind> = {
  '3D000': 'missing_database',
  '42P01': 'missing_tables',
  '42703': 'outdated_schema',
  // A malformed uuid reaches the driver as 22P02; it is a bad id, not a database fault.
  '22P02': 'invalid_id',
  '28P01': 'auth',
  '28000': 'auth',
  ENOTFOUND: 'unreachable',
  EAI_AGAIN: 'unreachable',
  ECONNREFUSED: 'unreachable',
  ECONNRESET: 'unreachable',
  ETIMEDOUT: 'unreachable',
  EHOSTUNREACH: 'unreachable',
  ENETUNREACH: 'unreachable',
  EPIPE: 'unreachable',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'unreachable',
  SELF_SIGNED_CERT_IN_CHAIN: 'unreachable',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'unreachable',
  ERR_TLS_CERT_ALTNAME_INVALID: 'unreachable',
  ERR_INVALID_URL: 'bad_url',
};

/** `scheme://user:password@host` -> `scheme://***@host`, so a message can be shown and logged. */
const USERINFO = /(\b[a-z][a-z0-9+.-]*:\/\/)([^/\s@]+)@/gi;
const PASSWORD_PARAM = /(password=)[^&\s]+/gi;

export function redactCredentials(text: string): string {
  return text.replace(USERINFO, '$1***@').replace(PASSWORD_PARAM, '$1***');
}

/** The host and database the console is configured to read, never the user or the password. */
export function databaseTarget(env: Record<string, string | undefined> = process.env): string | null {
  const url = databaseUrlFromEnv(env);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const database = parsed.pathname.replace(/^\//, '');
    return database ? `${parsed.hostname}/${database}` : parsed.hostname;
  } catch {
    return null;
  }
}

function errorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return null;
}

/** The failure a thrown value represents, with the code kept for the log and the page. */
export function classifyDatabaseError(error: unknown, target: string | null = null): ConsoleFailure {
  const code = errorCode(error);
  const kind = (code ? KIND_BY_CODE[code] : undefined) ?? 'unknown';
  const message = error instanceof Error ? error.message : String(error ?? '');
  return { kind, code, target, detail: redactCredentials(message) };
}
