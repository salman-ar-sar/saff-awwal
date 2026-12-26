// The calculation method a masjid was confirmed to follow, such as
// {"method":"karachi","asr":"standard","minutes":{"fajr":1,"sunrise":0,"dhuhr":1,"asr":1,"maghrib":1,"isha":2}}.
// Null: its times come from saved days and estimates.
// Never edit after release: add a new migration.
export const FOLLOWS = `
ALTER TABLE calc_profile ADD COLUMN follows TEXT CHECK (json_valid(follows));
`;
