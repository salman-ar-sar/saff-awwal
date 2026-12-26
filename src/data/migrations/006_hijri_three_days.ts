import { OPTIONAL_LOCATION } from './002_optional_location';

// The Hijri date can be moved by up to 3 days, for local moon sighting. SQLite cannot alter a CHECK, and nothing
// else about masjid changed since 002, so this is the same rebuild with the wider range.
// Never edit after release: add a new migration.
export const HIJRI_THREE_DAYS = OPTIONAL_LOCATION.replace('BETWEEN -2 AND 2', 'BETWEEN -3 AND 3');
