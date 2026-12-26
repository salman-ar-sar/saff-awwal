// Deleting a masjid used to leave its days behind as hidden rows. Deleting now erases; this erases what was left.
// Children go before parents. Never edit after release: add a new migration.
const DELETED = 'masjid_id IN (SELECT id FROM masjid WHERE deleted_at IS NOT NULL)';
const IMPORTS = `import_id IN (SELECT id FROM scan_import WHERE ${DELETED})`;
export const ERASE_DELETED = `
DELETE FROM timetable_day WHERE ${DELETED};
DELETE FROM day_override WHERE ${DELETED};
DELETE FROM iqama_rule WHERE ${DELETED};
DELETE FROM adhan_offset WHERE ${DELETED};
DELETE FROM scan_draft WHERE ${IMPORTS};
DELETE FROM scan_photo WHERE ${IMPORTS};
DELETE FROM scan_import WHERE ${DELETED};
DELETE FROM reminder_pref WHERE ${DELETED};
DELETE FROM scheduled_alert WHERE ${DELETED};
DELETE FROM ramadan_pref WHERE ${DELETED};
DELETE FROM calc_profile WHERE ${DELETED};
DELETE FROM masjid WHERE deleted_at IS NOT NULL;
`;
