import { createSeedData } from '../data/seedPlants';
import type { CareLogEntry, Plant } from '../types/plant';

const STORAGE_KEY = 'verdure_journal_state_v1';

export interface JournalStorageState {
  plants: Plant[];
  logs: CareLogEntry[];
}

export function loadJournalState(todayKey: string): JournalStorageState {
  if (typeof window === 'undefined') {
    return createSeedData(todayKey);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createSeedData(todayKey);
    }
    const parsed = JSON.parse(raw) as Partial<JournalStorageState>;
    if (Array.isArray(parsed.plants) && Array.isArray(parsed.logs)) {
      return {
        plants: parsed.plants,
        logs: parsed.logs,
      };
    }
    return createSeedData(todayKey);
  } catch {
    return createSeedData(todayKey);
  }
}

export function saveJournalState(state: JournalStorageState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

const REMINDER_PREFS_KEY = 'verdure_reminder_prefs_v1';

export interface ReminderPrefsState {
  remindersEnabled: boolean;
  reminderHour: number;
}

export function loadReminderPrefs(): ReminderPrefsState {
  if (typeof window === 'undefined') {
    return { remindersEnabled: false, reminderHour: 9 };
  }
  try {
    const raw = window.localStorage.getItem(REMINDER_PREFS_KEY);
    if (!raw) return { remindersEnabled: false, reminderHour: 9 };
    const parsed = JSON.parse(raw) as Partial<ReminderPrefsState>;
    return {
      remindersEnabled: Boolean(parsed.remindersEnabled),
      reminderHour:
        typeof parsed.reminderHour === 'number' && parsed.reminderHour >= 0 && parsed.reminderHour <= 23
          ? Math.round(parsed.reminderHour)
          : 9,
    };
  } catch {
    return { remindersEnabled: false, reminderHour: 9 };
  }
}

export function saveReminderPrefs(prefs: ReminderPrefsState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMINDER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

const NOTIFIED_PLANTS_KEY = 'verdure_notified_plants_v1';
const SNOOZED_PLANTS_KEY = 'verdure_snoozed_plants_v1';

function loadDateScopedMap(storageKey: string, todayKey: string): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const pruned: Record<string, string> = {};
    for (const [plantId, dateVal] of Object.entries(parsed)) {
      if (typeof dateVal === 'string' && dateVal === todayKey) {
        pruned[plantId] = dateVal;
      }
    }
    return pruned;
  } catch {
    return {};
  }
}

function saveDateScopedMap(storageKey: string, map: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadNotifiedPlantsMap(todayKey: string): Record<string, string> {
  return loadDateScopedMap(NOTIFIED_PLANTS_KEY, todayKey);
}

export function saveNotifiedPlantsMap(map: Record<string, string>): void {
  saveDateScopedMap(NOTIFIED_PLANTS_KEY, map);
}

export function loadSnoozedPlantsMap(todayKey: string): Record<string, string> {
  return loadDateScopedMap(SNOOZED_PLANTS_KEY, todayKey);
}

export function saveSnoozedPlantsMap(map: Record<string, string>): void {
  saveDateScopedMap(SNOOZED_PLANTS_KEY, map);
}

export function resetJournalState(todayKey: string): JournalStorageState {
  const fresh = createSeedData(todayKey);
  saveJournalState(fresh);
  return fresh;
}
