import type {
  AdhanEvent, AlertPref, ConfirmedDay, DayField, DayTimes, EpochMs, Follows, IqamaRule, IqamaTarget, IssueCode, MasjidFacts, OverrideField,
  RamadanPrefs, SaveDay, ServiceDate, TimetableSource, UserCalcChoices, Uuid,
} from '@/core/types';

/** What screens may use from the data layer. Screens never import SQL or the SQLite package. */
/** Where the coordinates came from. 'city' is a town centre; the others are the user's exact spot. */
export type LocationSource = 'gps' | 'manual' | 'city' | 'maps';
export interface MasjidDetails {
  name: string;
  nameAr: string | null;
  city: string | null;
  country: string | null;
  timezone: string; // IANA, already checked with zone.isValid
  /** Optional, needed only for estimates and Qibla. Both or neither, and the source with them. */
  latitude: number | null;
  longitude: number | null;
  locationSource: LocationSource | null;
  notes: string | null;
}
export interface Masjid extends MasjidDetails {
  id: Uuid;
  hijriOffset: number;
  hijriAdvanceAtMaghrib: boolean;
}
export interface AppSettings {
  activeMasjidId: Uuid | null;
  theme: 'system' | 'light' | 'dark';
  timeFormat: 'system' | '12h' | '24h';
  language: 'system' | 'en' | 'ar';
  homeView: 'front_row' | 'day_line';
  /** Show Ramadan times outside Ramadan, for every masjid. The store always fills it in. */
  ramadanPreview?: boolean;
}

/** A key left out stays as it is; null goes back to automatic. */
export type CalcPatch = { [K in keyof UserCalcChoices]?: UserCalcChoices[K] | null };
export interface RamadanSettings {
  suhoorBeforeFajr: number; // minutes, 0 to 60
  taraweeh: RamadanPrefs['taraweeh'];
  rakats: 8 | 20 | null;
  notes: string | null;
}
export interface NewSound {
  title: string;
  fileName: string;
  durationMs: number;
  licence?: string | null;
  source?: string | null;
  bundled?: boolean;
}
export interface Sound extends Required<NewSound> { id: Uuid }
/** An alert the phone is believed to hold. */
export interface ScheduledAlert {
  id: string; // masjid|service_date|alert
  masjidId: Uuid;
  fireAt: EpochMs;
  hash: string;
  state: 'pending' | 'cancel_failed';
}
export interface FastDay { date: ServiceDate; completed: boolean }
export interface ImportDraft {
  importId: Uuid;
  month: string | null; // YYYY-MM
  photos: string[]; // file names, in page order
  payload: unknown;
  updatedAt: EpochMs;
}
export interface BackupProblem { path: string; code: string }
export interface MissingSound { masjid: string; alert: string; title: string | null }
export type RestoreResult = { ok: true; missingSounds: MissingSound[] } | { ok: false; problems: BackupProblem[] };
export interface StoredDay extends ConfirmedDay {
  id: Uuid;
  confirmedAt: number;
  /** File name of the photo it was read from. */
  photo: string | null;
  acceptedWarnings: IssueCode[];
}
export interface DayConflict {
  date: ServiceDate;
  source: TimetableSource;
}

export interface MasjidStore {
  settings(): Promise<AppSettings>;
  updateSettings(patch: Partial<Omit<AppSettings, 'activeMasjidId'>>): Promise<AppSettings>;

  listMasjids(): Promise<Masjid[]>; // active first, then by name
  getMasjid(id: Uuid): Promise<Masjid | null>;
  createMasjid(details: MasjidDetails): Promise<Masjid>; // the first one becomes active
  updateMasjid(id: Uuid, patch: Partial<MasjidDetails>): Promise<Masjid>;
  setActive(id: Uuid): Promise<void>;
  /** Erases the masjid and everything saved for it, for good. nextActive is required when deleting the active masjid and others remain. */
  deleteMasjid(id: Uuid, nextActive: Uuid | null): Promise<void>;
  calcChoices(id: Uuid): Promise<UserCalcChoices>;

  getDay(masjidId: Uuid, date: ServiceDate): Promise<StoredDay | null>;
  /** Newest date first. */
  history(masjidId: Uuid, opts?: { excludeDate?: ServiceDate; limit?: number }): Promise<StoredDay[]>;
  nearestDay(masjidId: Uuid, date: ServiceDate): Promise<StoredDay | null>; // excludes `date` itself
  conflicts(masjidId: Uuid, dates: ServiceDate[]): Promise<DayConflict[]>;
  saveDays(masjidId: Uuid, days: SaveDay[]): Promise<{ saved: ServiceDate[]; skipped: ServiceDate[] }>;
  deleteDay(masjidId: Uuid, date: ServiceDate): Promise<void>;
  /** Every board photo still wanted. Any other file in the photo folder can go. */
  photoFiles(): Promise<string[]>;

  /** Everything saved for one masjid, as the prayer engine wants it. */
  facts(masjidId: Uuid): Promise<MasjidFacts>;
  setCalcChoices(masjidId: Uuid, patch: CalcPatch): Promise<UserCalcChoices>;
  setHijri(masjidId: Uuid, hijri: MasjidFacts['hijri']): Promise<void>;
  overridesFor(masjidId: Uuid, date: ServiceDate): Promise<Partial<Record<OverrideField, number>>>;
  /** null removes. All or nothing. */
  setOverrides(masjidId: Uuid, date: ServiceDate, patch: Partial<Record<OverrideField, number | null>>): Promise<void>;
  setIqamaRule(masjidId: Uuid, target: IqamaTarget, rule: IqamaRule | null): Promise<void>;
  /**
   * From now on every Adhan comes from this method, except on saved dates. The Iqamas come with it, all or nothing:
   * rules, and times for one date each.
   */
  follow(masjidId: Uuid, follows: Follows, iqamas: {
    rules: Partial<Record<IqamaTarget, IqamaRule>>; days: Record<ServiceDate, Partial<Record<OverrideField, number>>>;
  }): Promise<void>;
  /** Back to saved days and estimates. The Iqama rules stay. */
  unfollow(masjidId: Uuid): Promise<void>;
  dismissIqamaSuggestion(masjidId: Uuid, target: IqamaTarget): Promise<void>;
  ramadanPrefs(masjidId: Uuid): Promise<RamadanSettings>;
  setRamadanPrefs(masjidId: Uuid, patch: Partial<RamadanSettings>): Promise<RamadanSettings>;

  /** Every alert kind, with its default where nothing was chosen. */
  alertPrefs(masjidId: Uuid): Promise<AlertPref[]>;
  setAlertPref(masjidId: Uuid, pref: AlertPref): Promise<void>;
  listSounds(): Promise<Sound[]>;
  addSound(sound: NewSound): Promise<Sound>;
  /** Alerts that used it go back to the beep. Returns the file to delete, or null if there was no such sound. */
  deleteSound(id: Uuid): Promise<string | null>;
  scheduledAlerts(): Promise<ScheduledAlert[]>;
  /** Does not notify subscribers: every change reschedules, so this would loop. */
  replaceScheduled(rows: ScheduledAlert[]): Promise<void>;

  /** Both ends included, oldest first. */
  getFasts(from: ServiceDate, to: ServiceDate): Promise<FastDay[]>;
  setFast(date: ServiceDate, completed: boolean): Promise<void>;

  /** For a scan under review. An import no day or draft refers to is erased with its photos. */
  createImport(masjidId: Uuid, kind: 'daily' | 'monthly', month: string | null, photos: string[]): Promise<Uuid>;
  /** Does not notify subscribers: nothing outside the review screen reads drafts. */
  saveDraft(importId: Uuid, payload: unknown): Promise<void>;
  getDraft(masjidId: Uuid): Promise<ImportDraft | null>; // the latest
  deleteDraft(importId: Uuid): Promise<void>;

  exportBackup(): Promise<string>;
  /** Validates everything first, then swaps in one transaction. */
  restoreBackup(json: string): Promise<RestoreResult>;

  /** Called after every committed change. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** A draft in the editor. Empty fields are absent, never defaulted. */
export interface DayDraft {
  date: ServiceDate;
  times: Partial<DayTimes['adhan']> & { [K in keyof DayTimes['iqama'] as `${K}Iqama`]?: number } & { khutbah?: number; jumuahSalah?: number };
  estimatedAdhans: AdhanEvent[];
  /** See ConfirmedDay. */
  fromEstimate?: DayField[];
}
