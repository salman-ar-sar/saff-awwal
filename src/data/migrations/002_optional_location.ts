// Latitude and longitude become optional (both or neither), and can come from the city list or a map.
// SQLite cannot alter a CHECK, so masjid is rebuilt; migrate() runs this with foreign keys off and checks
// them before committing. The trigger on app_state names masjid, so it has to go before the table does.
// Never edit after release: add a new migration.
export const OPTIONAL_LOCATION = `
DROP TRIGGER active_must_be_live;
CREATE TABLE masjid_new (
  id TEXT PRIMARY KEY, name TEXT CHECK (length(trim(name)) > 0), name_ar TEXT,
  city TEXT, country TEXT, timezone TEXT,
  latitude REAL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL CHECK (longitude BETWEEN -180 AND 180),
  location_source TEXT CHECK (location_source IN ('gps','manual','city','maps')),
  notes TEXT,
  hijri_offset INTEGER NOT NULL DEFAULT 0 CHECK (hijri_offset BETWEEN -2 AND 2),
  hijri_advance_at_maghrib INTEGER NOT NULL DEFAULT 1 CHECK (hijri_advance_at_maghrib IN (0,1)),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  -- A live masjid has a name and timezone; a deleted one is wiped to an empty tombstone.
  CHECK (deleted_at IS NOT NULL OR (name IS NOT NULL AND timezone IS NOT NULL)),
  CHECK (deleted_at IS NULL OR (name IS NULL AND name_ar IS NULL AND city IS NULL AND country IS NULL
         AND latitude IS NULL AND longitude IS NULL AND notes IS NULL)),
  -- A location is both coordinates and where they came from, or nothing.
  CHECK ((latitude IS NULL) = (longitude IS NULL)),
  CHECK (deleted_at IS NOT NULL OR (latitude IS NULL) = (location_source IS NULL))
);
INSERT INTO masjid_new (id, name, name_ar, city, country, timezone, latitude, longitude, location_source, notes,
    hijri_offset, hijri_advance_at_maghrib, created_at, updated_at, deleted_at)
  SELECT id, name, name_ar, city, country, timezone, latitude, longitude, location_source, notes,
    hijri_offset, hijri_advance_at_maghrib, created_at, updated_at, deleted_at
  FROM masjid ORDER BY rowid;
DROP TABLE masjid;
ALTER TABLE masjid_new RENAME TO masjid;
CREATE TRIGGER active_must_be_live BEFORE UPDATE OF active_masjid_id ON app_state
WHEN NEW.active_masjid_id IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM masjid WHERE id = NEW.active_masjid_id AND deleted_at IS NULL)
BEGIN SELECT RAISE(ABORT, 'active masjid is not live'); END;
CREATE TRIGGER active_cannot_be_deleted BEFORE UPDATE OF deleted_at ON masjid
WHEN NEW.deleted_at IS NOT NULL AND EXISTS (SELECT 1 FROM app_state WHERE active_masjid_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'choose another active masjid first'); END;
`;
