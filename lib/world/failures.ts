/**
 * One heading and one plain sentence per reason a database read can fail.
 *
 * Both world screens draw the same seven failures, so the mapping lives here
 * rather than in either page: a reason added to `diagnostics.ts` fails the type
 * check until both screens have words for it.
 */

import type { ConsoleFailureKind } from './diagnostics.ts';
import type { WorldKey } from './i18n.ts';

export const FAILURE_COPY: Record<ConsoleFailureKind, { title: WorldKey; body: WorldKey }> = {
  bad_url: { title: 'dbBadUrlTitle', body: 'dbBadUrlBody' },
  unreachable: { title: 'dbUnreachableTitle', body: 'dbUnreachableBody' },
  auth: { title: 'dbAuthTitle', body: 'dbAuthBody' },
  missing_database: { title: 'dbMissingDatabaseTitle', body: 'dbMissingDatabaseBody' },
  missing_tables: { title: 'dbMissingTablesTitle', body: 'dbMissingTablesBody' },
  outdated_schema: { title: 'dbOutdatedSchemaTitle', body: 'dbOutdatedSchemaBody' },
  invalid_id: { title: 'dbInvalidIdTitle', body: 'dbInvalidIdBody' },
  unknown: { title: 'dbUnknownTitle', body: 'dbUnknownBody' },
};
