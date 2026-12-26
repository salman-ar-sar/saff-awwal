import { INITIAL_SCHEMA } from './001_initial';
import { OPTIONAL_LOCATION } from './002_optional_location';
import { HOME_VIEW } from './003_home_view';
import { ERASE_DELETED } from './004_erase_deleted';
import { FAST_LOG } from './005_fast_log';
import { HIJRI_THREE_DAYS } from './006_hijri_three_days';
import { FROM_ESTIMATE } from './007_from_estimate';
import { FOLLOWS } from './008_follows';

export interface Migration {
  version: number; // consecutive from 1
  sql: string;
  /** Rows the schema needs to exist. Runs once, in the same transaction. */
  seed?: string;
}

export const MIGRATIONS: readonly Migration[] = [
  // updated_at 0: the settings row has never been changed by the user.
  { version: 1, sql: INITIAL_SCHEMA, seed: 'INSERT INTO app_state (id, updated_at) VALUES (1, 0)' },
  { version: 2, sql: OPTIONAL_LOCATION },
  { version: 3, sql: HOME_VIEW },
  { version: 4, sql: ERASE_DELETED },
  { version: 5, sql: FAST_LOG },
  { version: 6, sql: HIJRI_THREE_DAYS },
  { version: 7, sql: FROM_ESTIMATE },
  { version: 8, sql: FOLLOWS },
];
