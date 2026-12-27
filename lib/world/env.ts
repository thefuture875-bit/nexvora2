import { WorldError } from './errors.ts';
import { createPostgresRepository } from './repository-postgres.ts';
import type { WorldRepository } from './repository.ts';

/** The connection string to use, or null when the world has no database yet. */
export function databaseUrlFromEnv(env: Record<string, string | undefined> = process.env): string | null {
  const url = env.WORLD_DATABASE_URL?.trim() || env.DATABASE_URL?.trim();
  return url || null;
}

/**
 * A real repository when a connection string is configured. It throws rather
 * than silently falling back to memory: data that vanishes on restart is worse
 * than a clear error at startup.
 */
export function createRepositoryFromEnv(env: Record<string, string | undefined> = process.env): WorldRepository {
  const url = databaseUrlFromEnv(env);
  if (!url) throw new WorldError('no database configured: set WORLD_DATABASE_URL or DATABASE_URL');
  return createPostgresRepository(url);
}
