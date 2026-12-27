import { databaseUrlFromEnv } from './env.ts';
import { createPostgresRepository } from './repository-postgres.ts';
import type { WorldRepository } from './repository.ts';

type Pool = ReturnType<typeof createPostgresRepository>;
type Holder = { repository?: Pool; url?: string };

// One pool per server process. Next reloads modules in development, so it hangs
// off globalThis rather than a module variable, which would leak a pool per reload.
const KEY = Symbol.for('nexvora.world.repository');

function holder(): Holder {
  const store = globalThis as unknown as Record<symbol, Holder>;
  store[KEY] ??= {};
  return store[KEY];
}

/**
 * The server's repository, or null when no database is configured.
 *
 * Null is not an error here: the console renders what is missing instead of
 * failing, because "no database yet" is the normal state of this project today.
 */
export function sharedRepository(env: Record<string, string | undefined> = process.env): (WorldRepository & { close(): Promise<void> }) | null {
  const url = databaseUrlFromEnv(env);
  if (!url) return null;
  const state = holder();
  if (!state.repository || state.url !== url) {
    state.repository = createPostgresRepository(url);
    state.url = url;
  }
  return state.repository;
}
