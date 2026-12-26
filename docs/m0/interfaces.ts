/** MasjidTimes M0 module contracts. Proposal only: types, no behaviour. */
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
  | { kind: 'calculated' };
/** `instant` decides order, countdowns and alerts; `at` is only for display. They differ on clock-change nights. */
export interface Timed { at: WallMinutes; instant: EpochMs; from: Provenance }

/** The one shape consumed by home, reminders, Ramadan and widgets. */
export interface ResolvedDay {
  masjidId: Uuid; date: ServiceDate; timezone: string;
  adhan: Record<AdhanEvent, Timed | null>; // null only where a polar rule yields no time
  iqama: Record<Prayer, Timed | null>;
  jumuah: { khutbah: Timed | null; salah: Timed | null } | null; // null unless Friday
  ramadan: { suhoorEnds: Timed | null; iftar: Timed | null; taraweeh: Timed | null } | null; // null outside Ramadan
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
export type UserCalcChoices = Partial<CalcSettings>; // key present = explicit, never refitted

export interface DayTimes {
  adhan: Record<AdhanEvent, WallMinutes>;
  iqama: Partial<Record<Prayer, WallMinutes>>;
  khutbah?: WallMinutes; jumuahSalah?: WallMinutes;
}
export type TimetableSource = 'manual' | 'daily_scan' | 'monthly_scan' | 'copy' | 'estimate_confirmed';
/** 'estimate_confirmed' days are shown as confirmed but skipped by fit() and suggestFixedIqama(). */
export interface ConfirmedDay extends DayTimes {
  date: ServiceDate; source: TimetableSource;
  estimatedAdhans: AdhanEvent[]; // filled from the estimate because the board was blank; resolved as 'estimate', skipped by fit()
}
export interface SaveDay extends ConfirmedDay {
  importId?: Uuid; acceptedWarnings: IssueCode[];
  ifExists: 'replace' | 'skip' | 'stop'; // 'stop': the whole save writes nothing if this date is taken
}
export type IqamaRule = { kind: 'gap'; minutes: number | null } | { kind: 'fixed'; at: WallMinutes };
export type OverrideField = AdhanEvent | `${Prayer}Iqama` | 'khutbah' | 'jumuahSalah' | 'taraweeh';

export interface MasjidFacts { // pure input: no database, no clock
  id: Uuid; timezone: string; lat: number; lon: number;
  choices: UserCalcChoices; history: ConfirmedDay[];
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
  date: ServiceDate; tz: string; draft: Partial<DayTimes>;
  /** Jump check compares offsets from calculation, so seasonal drift and clock changes don't raise it. */
  nearest: ConfirmedDay | null; calculated: { draftDate: DayTimes; nearestDate: DayTimes | null };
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
export interface MonthlyScan {
  kind: 'monthly'; month: string | null;
  rows: { date: ServiceDate | null; page: number; cells: Record<string, ReadCell>; issues: Issue[] }[];
  columns: { key: string; meaning: string | null; confidence: number }[];
}
export interface Scanner { // on-device; returns a draft and can never save
  scan(photoUris: string[], hint: 'auto' | 'daily' | 'monthly'): Promise<DailyScan | MonthlyScan>;
}

export interface PlannedAlert { id: string; fireAt: EpochMs; title: string; body: string; soundKey: string; hash: string }
export interface AlertPlan { alerts: PlannedAlert[]; coverageEnds: EpochMs | null; dropped: number }
export interface AlertPref { alert: string; enabled: boolean; leadMin: number; soundKey: string; vibrate: boolean }
export interface AlertPlanner { // pure
  /** limit excludes slots still held by alerts that could not be cancelled. */
  plan(days: ResolvedDay[], prefs: AlertPref[], now: EpochMs, limit: number): AlertPlan;
}
export interface AlertPort { // thin native edge
  pending(): Promise<{ id: string; hash: string | null }[]>; // hash travels in the notification's data
  put(a: PlannedAlert): Promise<void>; // same id replaces in place
  cancel(ids: string[]): Promise<{ failed: string[] }>;
  capability(): Promise<{ permission: 'granted' | 'denied' | 'unasked'; exact: boolean }>;
}

/** Versioned JSON shared with both widgets: instants plus preformatted text, so no prayer logic is duplicated natively. */
export interface WidgetSnapshot {
  v: 1; masjid: string; rtl: boolean; staleAfter: EpochMs;
  /** nextTimeText is already in the masjid's timezone; native code must never format nextAt as a clock time. */
  entries: {
    from: EpochMs; gregorian: string; hijri: string; nextLabel: string; nextAt: EpochMs; nextTimeText: string;
    iqamaText: string | null; adhanEstimated: boolean; iqamaEstimated: boolean;
  }[];
}
export interface WidgetPort { publish(s: WidgetSnapshot | null): Promise<void>; canPin(): Promise<boolean>; pin(): Promise<void> }
