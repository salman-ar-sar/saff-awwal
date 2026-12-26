/** Shared contracts. The copy in docs/m0 is the approved original; this file is the live one. */
export type Uuid = string;
export type ServiceDate = string; // YYYY-MM-DD in the masjid's zone
export type WallMinutes = number; // minutes after 00:00 of the service date; may exceed 1439
export type EpochMs = number;

export type Prayer = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type AdhanEvent = Prayer | 'sunrise';
export type IqamaTarget = Prayer | 'khutbah' | 'jumuahSalah';

/** Where one displayed value came from. The UI must label everything except override/confirmed. */
export type Provenance =
  | { kind: 'override' }
  | { kind: 'confirmed' }
  | { kind: 'estimate'; from: ServiceDate[]; confidence: number; low: boolean }
  | { kind: 'calculated' }
  /** By the method, or the Iqama rule, the user has confirmed for this masjid. Not an estimate. See Follows. */
  | { kind: 'rule' };
/** `instant` decides order, countdowns and alerts; `at` is only for display. They differ on clock-change nights. */
export interface Timed { at: WallMinutes; instant: EpochMs; from: Provenance }

/** The one shape consumed by home, reminders, Ramadan and widgets. */
export interface ResolvedDay {
  masjidId: Uuid; date: ServiceDate; timezone: string;
  /** The Hijri date of the daytime part of this service date, with the masjid's offset. Null past the bundled table (1500 AH, 2077). */
  hijri: HijriDate | null;
  adhan: Record<AdhanEvent, Timed | null>; // null: no location and nothing saved, or the sun gives no time
  iqama: Record<Prayer, Timed | null>;
  jumuah: { khutbah: Timed | null; salah: Timed | null } | null; // null unless Friday
  ramadan: { suhoorEnds: Timed | null; iftar: Timed | null; taraweeh: Timed | null } | null;
  // ^ suhoorEnds and iftar belong to a Ramadan date; taraweeh to the evening before one, so the last of Sha'ban has only
  // it and the last of Ramadan has none. Null when neither applies. The preview gives the times outside Ramadan too.
  issues: Issue[];
}

export interface Zone { // the only module allowed to touch timezones
  today(tz: string, now: EpochMs): ServiceDate;
  addDays(date: ServiceDate, days: number): ServiceDate;
  /** at >= 1440 is clock time (at - 1440) on the next date. DST gap: moves forward; overlap: first. Throws on an unknown zone. */
  toInstant(date: ServiceDate, at: WallMinutes, tz: string): EpochMs;
  toWall(date: ServiceDate, instant: EpochMs, tz: string): WallMinutes;
  isFriday(date: ServiceDate): boolean;
}

export interface CalcSettings {
  method: string; fajrAngle: number;
  isha: { mode: 'angle'; angle: number } | { mode: 'interval'; minutes: number };
  asr: 'standard' | 'hanafi';
  highLatitude: 'middle_of_night' | 'seventh_of_night' | 'twilight_angle';
  polar: 'aqrab_balad' | 'aqrab_yaum' | 'unresolved';
}
/** Key present = explicit, never refitted. ramadanIsha: Umm al-Qura's Isha is 30 min later in Ramadan; absent = on in Saudi Arabia only. */
export type UserCalcChoices = Partial<CalcSettings> & { ramadanIsha?: boolean };

/**
 * The user confirmed that the masjid's printed timetable is a published method, plus the same whole minutes every day.
 * Its Adhans then come from the method for every date, and nothing is fitted.
 */
export interface Follows { method: string; asr: CalcSettings['asr']; minutes: Record<AdhanEvent, number> }

export interface DayTimes {
  adhan: Record<AdhanEvent, WallMinutes>;
  iqama: Partial<Record<Prayer, WallMinutes>>;
  khutbah?: WallMinutes; jumuahSalah?: WallMinutes;
}
/** Times that may have holes: a half-typed draft, or a calculation the sun gives no answer for. DayTimes fits it. */
export interface PartialTimes {
  adhan?: Partial<Record<AdhanEvent, WallMinutes | null>>;
  iqama?: Partial<Record<Prayer, WallMinutes | null>>;
  khutbah?: WallMinutes | null; jumuahSalah?: WallMinutes | null;
}
export type TimetableSource = 'manual' | 'daily_scan' | 'monthly_scan' | 'copy' | 'estimate_confirmed';
/** 'estimate_confirmed' days are shown as confirmed but skipped by fit() and suggestFixedIqama(). */
export interface ConfirmedDay extends DayTimes {
  date: ServiceDate; source: TimetableSource;
  estimatedAdhans: AdhanEvent[]; // filled from the estimate because the board was blank; resolved as 'estimate', skipped by fit()
  /**
   * Confirmed all at once from the app's own estimate. Resolved as 'confirmed', and never learned from: the gap or offset
   * in them is one the app worked out itself.
   */
  fromEstimate?: DayField[];
}
/** A time a saved day can hold. */
export type DayField = AdhanEvent | `${Prayer}Iqama` | 'khutbah' | 'jumuahSalah';
export interface SaveDay extends ConfirmedDay {
  importId?: Uuid; acceptedWarnings: IssueCode[];
  /** File name of the board's photo, already in the app's own folder. Saved, replaced and erased with the day. */
  photo?: string | null;
  /** The day goes on belonging to the photo it was read from. Only for one that is being replaced. */
  keepPhoto?: true;
  ifExists: 'replace' | 'skip' | 'stop'; // 'stop': the whole save writes nothing if this date is taken
}
export type IqamaRule = { kind: 'gap'; minutes: number | null } | { kind: 'fixed'; at: WallMinutes };
export type OverrideField = AdhanEvent | `${Prayer}Iqama` | 'khutbah' | 'jumuahSalah' | 'taraweeh';

export interface RamadanPrefs {
  suhoorBeforeFajr: number; // minutes
  /** fixed: clock minutes of the service date. after_isha: minutes after Isha Adhan. */
  taraweeh: { kind: 'fixed' | 'after_isha'; minutes: number } | null;
  /** Show the Ramadan times outside Ramadan too. */
  preview: boolean;
}
export interface HijriDate { year: number; month: number; day: number }

export interface MasjidFacts { // pure input: no database, no clock
  id: Uuid; timezone: string;
  /** Both or neither. Without them nothing is calculated or estimated: only saved times and overrides resolve. */
  lat: number | null; lon: number | null;
  /** ISO country, used only to pick a starting method when nothing is fitted or chosen. */
  country: string | null;
  hijri: { offset: number; advanceAtMaghrib: boolean };
  ramadan: RamadanPrefs;
  choices: UserCalcChoices; history: ConfirmedDay[];
  follows: Follows | null;
  overrides: { date: ServiceDate; field: OverrideField; at: WallMinutes }[];
  iqamaRules: Partial<Record<IqamaTarget, IqamaRule & { suggestionDismissedAt?: EpochMs }>>;
}
export interface Fit {
  settings: CalcSettings; version: number;
  offsetsSec: { date: ServiceDate; prayer: AdhanEvent; sec: number }[];
  consistent: Record<AdhanEvent, boolean>; // spread <= 2 min
}
export interface PrayerEngine { // pure and synchronous
  fit(m: MasjidFacts): Fit;
  resolve(m: MasjidFacts, fit: Fit, date: ServiceDate): ResolvedDay;
  suggestFixedIqama(m: MasjidFacts): { prayer: Prayer; at: WallMinutes; dates: ServiceDate[] }[];
}

export type IssueCode =
  | 'missing_adhan' | 'out_of_order' | 'iqama_before_adhan' | 'salah_before_khutbah'
  | 'gap_over_90' | 'iqama_after_next_adhan' | 'jump_over_15';
export interface Issue { code: IssueCode; severity: 'block' | 'warn'; field: string; params?: Record<string, number | string> }
export interface ValidationInput {
  date: ServiceDate; tz: string; draft: PartialTimes;
  /** Jump check compares offsets from calculation, so seasonal drift and clock changes don't raise it. */
  nearest: ConfirmedDay | null; calculated: { draftDate: PartialTimes; nearestDate: PartialTimes | null };
  nextFajr: WallMinutes | null; // next date's Fajr + 1440, for the Isha Iqama check
}
/** Used for typed days, imported rows, and the whole resulting day after any override. */
export interface Validator { check(input: ValidationInput): Issue[] }

export interface TimetableStore {
  facts(masjidId: Uuid): Promise<MasjidFacts>; // confirmed rows only, never drafts
  conflicts(masjidId: Uuid, dates: ServiceDate[]): Promise<{ date: ServiceDate; source: TimetableSource; overrides: OverrideField[] }[]>;
  saveDays(masjidId: Uuid, days: SaveDay[]): Promise<{ saved: ServiceDate[]; skipped: ServiceDate[] }>; // one transaction; overrides untouched
  exportBackup(): Promise<string>;
  /** Validates everything first, then swaps in one transaction. The coordinator then cancels old alerts and refreshes. */
  restoreBackup(json: string): Promise<{ ok: true } | { ok: false; problems: { path: string; code: string }[] }>;
  setActive(masjidId: Uuid): Promise<void>;
  deleteMasjid(masjidId: Uuid, nextActive: Uuid | null): Promise<void>;
}
/** Runs after any committed change, in order: refit, then reminders, then widget. One at a time, latest wins. */
export interface RefreshCoordinator { request(reason: 'save' | 'switch' | 'settings' | 'open' | 'background' | 'boot' | 'zone'): Promise<void> }

export interface Box { x: number; y: number; w: number; h: number } // 0..1 of the original photo
export interface ReadCell {
  text: string | null; status: 'read' | 'unsure' | 'blank' | 'placeholder' | 'unreadable';
  confidence: number; box: Box;
}
/** A board's single 'jumuah' time is the Khutbah. Salah is optional and hidden until the user adds it. */
export interface DailyScan {
  kind: 'daily'; layout: 'standard' | 'chronological' | 'unknown'; usedPositions: boolean;
  cells: Partial<Record<AdhanEvent | `${Prayer}Iqama` | 'jumuah' | 'eid' | 'taraweeh', ReadCell>>;
  date: { value: ServiceDate | null; confidence: number }; issues: Issue[];
}
export type MonthlyField = Exclude<OverrideField, 'taraweeh'>;
/** Only a 'read' cell has a time. Every other status is shown empty beside the photo, never prefilled. */
export interface MonthlyCell extends ReadCell {
  at: WallMinutes | null; page: number;
  /** Not printed on this day: taken from a ditto mark, a cell spanning several days, a blank below a time, or a change line. `box` is where it is printed. */
  carried: 'ditto' | 'merged' | 'blank' | 'change' | null;
  /** Printed as minutes after the Adhan, such as "+5". */
  offset: number | null;
  /** A minute or so off its neighbours: fine to show, but worth a second look by the reader. */
  recheck: boolean;
}
export type MonthlyIssueCode =
  | 'dates_unclear' | 'weekdays_disagree' | 'rows_missing' | 'pages_disagree' | 'unsupported_digits' | 'no_table' // the page or the month
  | 'jump' | 'out_of_order' | 'iqama_before_adhan' | 'not_this_prayer' | 'odd_iqama' | 'spans_unclear' | 'clock_change'; // a row or a column
export interface MonthlyIssue { code: MonthlyIssueCode; page?: number; field?: MonthlyField; date?: ServiceDate }
export interface MonthlyScan {
  kind: 'monthly'; month: string; // YYYY-MM, as the user confirmed it
  /** In date order, one per date. A null date means the page did not settle it: not usable until the user does. */
  rows: { date: ServiceDate | null; page: number; box: Box; cells: Partial<Record<MonthlyField, MonthlyCell>>; issues: MonthlyIssue[] }[];
  columns: { key: string; meaning: MonthlyField | null }[]; // as the user confirmed them
  /** Iqamas printed at one clock time all month, for the "use a fixed time" suggestion. */
  fixedIqama: { field: `${Prayer}Iqama`; at: WallMinutes }[];
  /** Lines about Jumu'ah or Iqama outside the days. Shown to the user, never turned into times. */
  notes: { about: 'jumuah' | 'iqama'; text: string; page: number; box: Box }[];
  issues: MonthlyIssue[];
}
export interface Scanner { // on-device; returns a draft and can never save
  scan(photoUris: string[], hint: 'auto' | 'daily' | 'monthly'): Promise<DailyScan | MonthlyScan>;
}

export type AlertKind = `${Prayer}.adhan` | `${Prayer}.iqama` | 'suhoor' | 'iftar' | 'taraweeh';
/** Facts, not wording: the words are added by the app layer, which knows the language. */
export interface PlannedAlert {
  id: string; kind: AlertKind | 'openApp'; date: ServiceDate; fireAt: EpochMs;
  /** What it is about. For an Iqama on Friday Dhuhr this is the Khutbah. Null for openApp. */
  event: { field: AdhanEvent | `${Prayer}Iqama` | 'khutbah' | 'suhoor' | 'taraweeh'; at: WallMinutes; instant: EpochMs; estimated: boolean } | null;
  leadMin: number; soundKey: string; vibrate: boolean;
}
export interface AlertPlan { alerts: PlannedAlert[]; coverageEnds: EpochMs | null; dropped: number }
export interface AlertPref { alert: AlertKind; enabled: boolean; leadMin: number; soundKey: string; vibrate: boolean }
/** What the phone is given: an alert with its words. `hash` covers everything that would change what the user gets. */
export interface NativeAlert { id: string; fireAt: EpochMs; title: string; body: string; soundKey: string; vibrate: boolean; hash: string }
export interface AlertPlanner { // pure
  /** limit excludes slots still held by alerts that could not be cancelled. */
  plan(masjidId: Uuid, days: ResolvedDay[], prefs: AlertPref[], now: EpochMs, limit: number): AlertPlan;
}
export interface AlertPort { // thin native edge
  pending(): Promise<{ id: string; hash: string | null }[]>; // hash travels in the notification's data
  put(a: NativeAlert): Promise<void>; // same id replaces in place
  cancel(ids: string[]): Promise<{ failed: string[] }>;
  capability(): Promise<{ permission: 'granted' | 'denied' | 'unasked'; exact: boolean }>;
}

/** One time in the widget's table. A time that is missing is "–", never empty. */
export interface WidgetTime { text: string; /** AM or PM, only where a board would need it. */ note: string | null; estimated: boolean }
/** A null time is a column the row does not have, as for the Khutbah. `minor` rows go first when there is little room. */
export interface WidgetRow { name: string; adhan: WidgetTime | null; iqama: WidgetTime | null; minor: boolean; spoken: string }
export interface WidgetEntry {
  from: EpochMs; gregorian: string; /** Empty past the end of the Hijri table. */ hijri: string;
  nextLabel: string; nextAt: EpochMs; nextTimeText: string; nextNote: string | null; nextEstimated: boolean;
  /** "Iqama 4:05", while its Adhan is next. */
  iqamaText: string | null; iqamaEstimated: boolean;
  /** "Before that, no time for Isha". */
  skips: string | null;
  /** The table to show, an index into `days`, and its row for the next time. */
  day: number; row: number;
  /** "Tomorrow" or a weekday, when the table is not today's. */
  dayLabel: string | null;
  /** The next time in full, for a screen reader. */
  spoken: string;
}
/** Versioned JSON shared with both widgets: instants plus preformatted text, so no prayer logic is duplicated natively. */
export interface WidgetSnapshot {
  v: 1; masjid: string; rtl: boolean;
  /** From here on nothing is known: show `text.stale`. The same when there is no entry for the moment. */
  staleAfter: EpochMs;
  /** `in` and `inAbout` hold %s where the countdown goes; the second is for an estimated time. */
  text: { adhan: string; iqama: string; estimate: string; stale: string; in: string; inAbout: string };
  /** nextTimeText is already in the masjid's timezone; native code must never format nextAt as a clock time. */
  entries: WidgetEntry[];
  days: WidgetRow[][];
}
/** null: there is no masjid yet. */
export interface WidgetPort { publish(s: WidgetSnapshot | null): Promise<void>; canPin(): Promise<boolean>; pin(kind: WidgetKind): Promise<void> }
/** The widgets Android lists, under the names it knows them by in modules/widget. */
export type WidgetKind = 'next' | 'day' | 'slim' | 'table';
