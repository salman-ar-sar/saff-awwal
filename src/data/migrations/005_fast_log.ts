// Which Ramadan days were fasted (the person's own record, not tied to any masjid), and the choice of
// Ramadan Isha (NULL = automatic).
// Never edit after release: add a new migration.
export const FAST_LOG = `
ALTER TABLE calc_profile ADD COLUMN user_ramadan_isha INTEGER CHECK (user_ramadan_isha IN (0,1));
CREATE TABLE fast_log (
  service_date TEXT PRIMARY KEY CHECK (service_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  completed INTEGER NOT NULL CHECK (completed IN (0,1)),
  updated_at INTEGER NOT NULL
);
`;
