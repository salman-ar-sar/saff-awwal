-- The app's database (SQLite) after every migration. A test compares this file with the real one.
-- Conventions
--  * id: UUIDv4 text. created_at/updated_at/deleted_at: UTC epoch ms. deleted_at NULL = live.
--  * service_date: 'YYYY-MM-DD' in the MASJID timezone.
--  * *_min: whole minutes after 00:00 of service_date on the masjid's wall clock. Isha and Isha
--    iqama may exceed 1439. 1460 means 00:20 on the clock on the NEXT date, not 1460 elapsed minutes.
--    A wall time becomes an instant only in core/zone, using the IANA zone.
--  * Uniqueness on soft-deleted tables is a partial index on live rows, so a deleted row never blocks
--    re-adding. Upserts must repeat the index's WHERE clause.
--  * A deleted date is kept as a hidden row. Deleting a masjid erases its rows. Resetting a preference writes the default value, so a
--    later sync sees it. adhan_offset, scheduled_alert, scan_draft are local-only and never synced.
PRAGMA foreign_keys = ON;     -- per connection: the DB opener must run it every time
PRAGMA user_version = 2;

CREATE TABLE masjid (
  id TEXT PRIMARY KEY, name TEXT CHECK (length(trim(name)) > 0), name_ar TEXT,
  city TEXT, country TEXT, timezone TEXT,
  latitude REAL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL CHECK (longitude BETWEEN -180 AND 180),
  location_source TEXT CHECK (location_source IN ('gps','manual','city','maps')),
  notes TEXT,
  hijri_offset INTEGER NOT NULL DEFAULT 0 CHECK (hijri_offset BETWEEN -3 AND 3),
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

-- The active masjid is ONE pointer in app_state, not a flag per masjid: two can never be active.
CREATE TABLE app_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active_masjid_id TEXT REFERENCES masjid(id),
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  time_format TEXT NOT NULL DEFAULT 'system' CHECK (time_format IN ('system','12h','24h')),
  language TEXT NOT NULL DEFAULT 'system' CHECK (language IN ('system','en','ar')),
  ramadan_preview INTEGER NOT NULL DEFAULT 0 CHECK (ramadan_preview IN (0,1)),
  updated_at INTEGER NOT NULL,
  home_view TEXT NOT NULL DEFAULT 'front_row' CHECK (home_view IN ('front_row','day_line'))
);
CREATE TRIGGER active_must_be_live BEFORE UPDATE OF active_masjid_id ON app_state
WHEN NEW.active_masjid_id IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM masjid WHERE id = NEW.active_masjid_id AND deleted_at IS NULL)
BEGIN SELECT RAISE(ABORT, 'active masjid is not live'); END;
CREATE TRIGGER active_cannot_be_deleted BEFORE UPDATE OF deleted_at ON masjid
WHEN NEW.deleted_at IS NOT NULL AND EXISTS (SELECT 1 FROM app_state WHERE active_masjid_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'choose another active masjid first'); END;

-- user_* = explicitly chosen (NULL = automatic). fitted_* = derived, rebuilt after each save.
-- Separate columns are what guarantees that a refit cannot overwrite a user's choice.
CREATE TABLE calc_profile (
  masjid_id TEXT PRIMARY KEY REFERENCES masjid(id),
  user_method TEXT, user_fajr_angle REAL,
  user_isha_mode TEXT CHECK (user_isha_mode IN ('angle','interval')),   -- set = Isha fully the user's
  user_isha_angle REAL, user_isha_interval INTEGER,
  user_asr TEXT CHECK (user_asr IN ('standard','hanafi')),
  user_high_lat TEXT CHECK (user_high_lat IN ('middle_of_night','seventh_of_night','twilight_angle')),
  user_polar TEXT CHECK (user_polar IN ('aqrab_balad','aqrab_yaum','unresolved')),
  fitted_method TEXT, fitted_fajr_angle REAL, fitted_isha_angle REAL, fitted_isha_interval INTEGER,
  fitted_asr TEXT CHECK (fitted_asr IN ('standard','hanafi')),
  fitted_high_lat TEXT CHECK (fitted_high_lat IN ('middle_of_night','seventh_of_night','twilight_angle')),
  fitted_polar TEXT CHECK (fitted_polar IN ('aqrab_balad','aqrab_yaum','unresolved')),
  fitted_at INTEGER, fit_version INTEGER, updated_at INTEGER NOT NULL,
  user_ramadan_isha INTEGER CHECK (user_ramadan_isha IN (0,1)),  -- NULL = automatic (migration 5)
  follows TEXT CHECK (json_valid(follows)),  -- the method the masjid was confirmed to follow, or NULL (migration 8)
  CHECK ((user_isha_mode IS NULL AND user_isha_angle IS NULL AND user_isha_interval IS NULL)
      OR (user_isha_mode IS 'angle' AND user_isha_angle IS NOT NULL AND user_isha_interval IS NULL)
      OR (user_isha_mode IS 'interval' AND user_isha_interval IS NOT NULL AND user_isha_angle IS NULL)),
  CHECK (fitted_at IS NULL OR (fitted_method IS NOT NULL AND fitted_fajr_angle IS NOT NULL
      AND (fitted_isha_angle IS NULL) <> (fitted_isha_interval IS NULL) AND fitted_asr IS NOT NULL
      AND fitted_high_lat IS NOT NULL AND fitted_polar IS NOT NULL AND fit_version IS NOT NULL))
);

-- Confirmed day. Nothing unconfirmed is ever stored here (scan drafts live in scan_draft).
CREATE TABLE timetable_day (
  id TEXT PRIMARY KEY, masjid_id TEXT NOT NULL REFERENCES masjid(id), service_date TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual','daily_scan','monthly_scan','copy','estimate_confirmed')),
  import_id TEXT REFERENCES scan_import(id),
  fajr_min INTEGER NOT NULL, sunrise_min INTEGER NOT NULL, dhuhr_min INTEGER NOT NULL,
  asr_min INTEGER NOT NULL, maghrib_min INTEGER NOT NULL, isha_min INTEGER NOT NULL,
  fajr_iqama_min INTEGER, dhuhr_iqama_min INTEGER, asr_iqama_min INTEGER,
  maghrib_iqama_min INTEGER, isha_iqama_min INTEGER,
  khutbah_min INTEGER, jumuah_salah_min INTEGER,
  accepted_warnings TEXT,                      -- JSON list of warning codes the user accepted
  -- Adhans the board did not show, filled with the app's estimate, e.g. ["fajr"]. Always shown as
  -- estimates and never used for fitting or offsets.
  estimated_adhans TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(estimated_adhans)),
  confirmed_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  -- Times confirmed all at once from the app's own estimate, e.g. ["fajrIqama"]. Shown as confirmed, never
  -- learned from. (Added by migration 7.)
  from_estimate TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(from_estimate)),
  CHECK (service_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  CHECK (0 <= fajr_min AND fajr_min < sunrise_min AND sunrise_min < dhuhr_min AND dhuhr_min < asr_min
         AND asr_min < maghrib_min AND maghrib_min < isha_min AND isha_min < 2160),
  CHECK (fajr_iqama_min >= fajr_min), CHECK (dhuhr_iqama_min >= dhuhr_min), CHECK (asr_iqama_min >= asr_min),
  CHECK (maghrib_iqama_min >= maghrib_min), CHECK (isha_iqama_min >= isha_min),
  CHECK (jumuah_salah_min >= khutbah_min)
);
CREATE UNIQUE INDEX timetable_day_live ON timetable_day(masjid_id, service_date) WHERE deleted_at IS NULL;

-- One-date exception to one field. Wins over timetable_day, never feeds estimation.
CREATE TABLE day_override (
  id TEXT PRIMARY KEY, masjid_id TEXT NOT NULL REFERENCES masjid(id), service_date TEXT NOT NULL,
  field TEXT NOT NULL CHECK (field IN ('fajr','sunrise','dhuhr','asr','maghrib','isha',
    'fajrIqama','dhuhrIqama','asrIqama','maghribIqama','ishaIqama','khutbah','jumuahSalah','taraweeh')),
  value_min INTEGER NOT NULL CHECK (value_min BETWEEN 0 AND 2159),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE UNIQUE INDEX day_override_live ON day_override(masjid_id, service_date, field) WHERE deleted_at IS NULL;

-- How to ESTIMATE iqama. gap: value_min NULL = take exact gap from the confirmed date used.
CREATE TABLE iqama_rule (
  id TEXT PRIMARY KEY, masjid_id TEXT NOT NULL REFERENCES masjid(id),
  prayer TEXT NOT NULL CHECK (prayer IN ('fajr','dhuhr','asr','maghrib','isha','khutbah','jumuahSalah')),
  kind TEXT NOT NULL CHECK (kind IN ('gap','fixed')),
  value_min INTEGER CHECK (value_min BETWEEN 0 AND 2159),
  suggestion_dismissed_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  CHECK (kind = 'gap' OR value_min IS NOT NULL)
);
CREATE UNIQUE INDEX iqama_rule_live ON iqama_rule(masjid_id, prayer) WHERE deleted_at IS NULL;

-- Derived cache: confirmed minus calculated, in the UTC domain so clock changes cancel out.
CREATE TABLE adhan_offset (
  masjid_id TEXT NOT NULL REFERENCES masjid(id), service_date TEXT NOT NULL,
  prayer TEXT NOT NULL CHECK (prayer IN ('fajr','sunrise','dhuhr','asr','maghrib','isha')),
  offset_sec INTEGER NOT NULL, fit_version INTEGER NOT NULL,
  PRIMARY KEY (masjid_id, service_date, prayer)
);

CREATE TABLE scan_import (
  id TEXT PRIMARY KEY, masjid_id TEXT NOT NULL REFERENCES masjid(id),
  kind TEXT NOT NULL CHECK (kind IN ('daily','monthly')), confirmed_month TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE TABLE scan_photo (
  id TEXT PRIMARY KEY, import_id TEXT NOT NULL REFERENCES scan_import(id),
  page INTEGER NOT NULL, file_name TEXT NOT NULL,          -- relative: iOS container paths change
  created_at INTEGER NOT NULL, deleted_at INTEGER
);
-- Unconfirmed review state, so a half-reviewed month survives an app kill.
-- The resolver, estimator, scheduler and widget have no read access to this table (enforced by a test).
CREATE TABLE scan_draft (
  import_id TEXT PRIMARY KEY REFERENCES scan_import(id),
  payload TEXT NOT NULL CHECK (json_valid(payload)), updated_at INTEGER NOT NULL
);

CREATE TABLE reminder_pref (
  masjid_id TEXT NOT NULL REFERENCES masjid(id),
  alert TEXT NOT NULL,                                     -- 'fajr.adhan', 'isha.iqama', 'suhoor', 'iftar'...
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  lead_min INTEGER NOT NULL DEFAULT 0 CHECK (lead_min BETWEEN 0 AND 30),
  sound TEXT NOT NULL DEFAULT 'beep' CHECK (sound IN ('silent','beep','adhan','custom')),
  sound_id TEXT REFERENCES sound(id), vibrate INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL, PRIMARY KEY (masjid_id, alert),
  CHECK (sound <> 'custom' OR sound_id IS NOT NULL)
);
CREATE TABLE sound (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, file_name TEXT NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms > 0),
  licence TEXT, source TEXT, bundled INTEGER NOT NULL, created_at INTEGER NOT NULL, deleted_at INTEGER
);

-- What we believe the OS holds; reconciled against the OS list at each refresh.
CREATE TABLE scheduled_alert (
  id TEXT PRIMARY KEY,                                     -- masjid|service_date|alert, stable
  masjid_id TEXT NOT NULL, fire_at INTEGER NOT NULL, content_hash TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','cancel_failed'))
);

CREATE TABLE ramadan_pref (
  masjid_id TEXT PRIMARY KEY REFERENCES masjid(id),
  suhoor_before_fajr_min INTEGER NOT NULL DEFAULT 0 CHECK (suhoor_before_fajr_min BETWEEN 0 AND 60),
  taraweeh_kind TEXT CHECK (taraweeh_kind IN ('fixed','after_isha')), taraweeh_min INTEGER,
  rakats INTEGER CHECK (rakats IN (8,20)), notes TEXT, updated_at INTEGER NOT NULL,
  -- fixed: clock minutes of the service date. after_isha: minutes after Isha Adhan.
  CHECK ((taraweeh_kind IS NULL AND taraweeh_min IS NULL)
      OR (taraweeh_kind IS 'fixed' AND taraweeh_min IS NOT NULL AND taraweeh_min BETWEEN 0 AND 2159)
      OR (taraweeh_kind IS 'after_isha' AND taraweeh_min IS NOT NULL AND taraweeh_min BETWEEN 0 AND 360))
);

-- Migration 5. Which Ramadan days were fasted: the person's own record, not tied to any masjid.
CREATE TABLE fast_log (
  service_date TEXT PRIMARY KEY CHECK (service_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  completed INTEGER NOT NULL CHECK (completed IN (0,1)),
  updated_at INTEGER NOT NULL
);
