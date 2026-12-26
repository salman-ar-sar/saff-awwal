import { ConstraintError, StoreError } from './errors';

export type SqlValue = string | number | null;

export interface SqlConnection {
  /** One or more statements, no parameters. */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
}
/** What a platform adapter provides: a single open connection, already configured. */
export interface RawConnection extends SqlConnection {
  close(): Promise<void>;
}
/**
 * All access goes through one queue, so overlapping async calls never interleave with a transaction.
 * Do not call read() or transaction() from inside a callback: use the connection you were given.
 */
export interface SqlDriver {
  read<T>(fn: (c: SqlConnection) => Promise<T>): Promise<T>;
  transaction<T>(fn: (c: SqlConnection) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Run on every new connection. secure_delete zeroes wiped text instead of leaving it in free pages. */
export const CONNECTION_PRAGMAS = 'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;';

// SQLite result code 19. Trigger messages from schema.sql carry no "constraint failed" text.
const CONSTRAINT = /constraint failed|error code 19\b|active masjid is not live|choose another active masjid/i;

function typed(error: unknown): unknown {
  if (error instanceof StoreError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return CONSTRAINT.test(message) ? new ConstraintError(message) : error;
}

export function createDriver(raw: RawConnection): SqlDriver {
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const result = tail.then(job).catch((error: unknown) => {
      throw typed(error);
    });
    tail = result.catch(() => undefined);
    return result;
  };
  return {
    read: (fn) => enqueue(() => fn(raw)),
    transaction: (fn) =>
      enqueue(async () => {
        await raw.exec('BEGIN IMMEDIATE');
        try {
          const value = await fn(raw);
          await raw.exec('COMMIT');
          return value;
        } catch (error) {
          // SQLite may already have rolled back; the original error is the one that matters.
          await raw.exec('ROLLBACK').catch(() => undefined);
          throw error;
        }
      }),
    close: () => enqueue(() => raw.close()),
  };
}
