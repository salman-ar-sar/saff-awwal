import type { ServiceDate } from '@/core/types';

export type StoreErrorCode =
  | 'schema_too_new'
  | 'constraint'
  | 'corrupt_data'
  | 'dates_exist'
  | 'not_found'
  | 'next_active_required'
  | 'invalid_input';

/** Every failure the data layer raises on purpose. Switch on `code`. */
export class StoreError extends Error {
  constructor(readonly code: StoreErrorCode, message: string) {
    super(message);
    this.name = new.target.name;
  }
}
/** The file was written by a newer app. It is left untouched. */
export class SchemaTooNewError extends StoreError {
  constructor(readonly found: number, readonly supported: number) {
    super('schema_too_new', `Database version ${found} is newer than this app supports (${supported})`);
  }
}
/** SQLite refused a write (check, unique, foreign key, not null or trigger). Nothing was written. */
export class ConstraintError extends StoreError {
  constructor(message: string) {
    super('constraint', message);
  }
}
/** A stored value cannot be read back. It is never replaced by a default. */
export class CorruptDataError extends StoreError {
  constructor(message: string) {
    super('corrupt_data', message);
  }
}
/** A save with ifExists 'stop' hit dates that are taken. Nothing was written. */
export class DatesExistError extends StoreError {
  constructor(readonly dates: ServiceDate[]) {
    super('dates_exist', `Already saved: ${dates.join(', ')}`);
  }
}
export class NotFoundError extends StoreError {
  constructor(readonly id: string, what = 'masjid') {
    super('not_found', `No such ${what}: ${id}`);
  }
}
export class NextActiveRequiredError extends StoreError {
  constructor() {
    super('next_active_required', 'Choose which masjid becomes active before deleting this one');
  }
}
export class InvalidInputError extends StoreError {
  constructor(message: string) {
    super('invalid_input', message);
  }
}
