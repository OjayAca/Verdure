import { createSeedData } from '../data/seedPlants';
import type { CareLogEntry, Plant } from '../types/plant';
import type { LocalWeatherSnapshot, WeatherPreferences } from './weatherLogic';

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

const WEATHER_PREFS_KEY = 'verdure_weather_prefs_v1';
const WEATHER_CACHE_KEY = 'verdure_weather_cache_v1';
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

const DEFAULT_WEATHER_PREFS: WeatherPreferences = {
  autoAdjustEnabled: true,
  unit: 'F',
  savedLocation: null,
};

export function loadWeatherPrefs(): WeatherPreferences {
  if (typeof window === 'undefined') return DEFAULT_WEATHER_PREFS;
  try {
    const raw = window.localStorage.getItem(WEATHER_PREFS_KEY);
    if (!raw) return DEFAULT_WEATHER_PREFS;
    const parsed = JSON.parse(raw) as Partial<WeatherPreferences>;
    const savedLoc =
      parsed.savedLocation &&
      typeof parsed.savedLocation.label === 'string' &&
      typeof parsed.savedLocation.latitude === 'number' &&
      typeof parsed.savedLocation.longitude === 'number'
        ? {
            label: parsed.savedLocation.label,
            latitude: parsed.savedLocation.latitude,
            longitude: parsed.savedLocation.longitude,
          }
        : null;
    return {
      autoAdjustEnabled:
        typeof parsed.autoAdjustEnabled === 'boolean' ? parsed.autoAdjustEnabled : true,
      unit: parsed.unit === 'C' ? 'C' : 'F',
      savedLocation: savedLoc,
    };
  } catch {
    return DEFAULT_WEATHER_PREFS;
  }
}

export function saveWeatherPrefs(prefs: WeatherPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WEATHER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCachedWeather(): LocalWeatherSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalWeatherSnapshot;
    if (!parsed || typeof parsed.fetchedAt !== 'string' || typeof parsed.temperatureC !== 'number') {
      return null;
    }
    const ageMs = Date.now() - Date.parse(parsed.fetchedAt);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > WEATHER_CACHE_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedWeather(snapshot: LocalWeatherSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearCachedWeather(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WEATHER_CACHE_KEY);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetJournalState(todayKey: string): JournalStorageState {
  const fresh = createSeedData(todayKey);
  saveJournalState(fresh);
  return fresh;
}
