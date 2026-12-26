// Which of its two views Home uses. A setting of the phone, not of a masjid.
// Never edit after release: add a new migration.
export const HOME_VIEW = `
ALTER TABLE app_state ADD COLUMN home_view TEXT NOT NULL DEFAULT 'front_row' CHECK (home_view IN ('front_row','day_line'));
`;
