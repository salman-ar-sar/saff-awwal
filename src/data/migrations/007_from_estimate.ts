// Times the person confirmed all at once from the app's own estimate, such as ["fajrIqama","khutbah"]. They are shown
// as confirmed, but the app never learns from them: that would be learning from itself.
// Never edit after release: add a new migration.
export const FROM_ESTIMATE = `
ALTER TABLE timetable_day ADD COLUMN from_estimate TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(from_estimate));
`;
