import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Plant } from '../types/plant';
import {
  clearCachedWeather,
  loadCachedWeather,
  loadWeatherPrefs,
  saveCachedWeather,
  saveWeatherPrefs,
} from '../utils/storage';
import {
  assessLocalClimate,
  buildWeatherIntervalOverrides,
  computePlantWeatherAdjustment,
  type ClimateAssessment,
  type LocalWeatherSnapshot,
  type PlantWeatherAdjustment,
  type TemperatureUnit,
  type WeatherPreferences,
} from '../utils/weatherLogic';

export interface LocalWeatherController {
  weather: LocalWeatherSnapshot | null;
  prefs: WeatherPreferences;
  climate: ClimateAssessment | null;
  intervalOverrides: Record<string, number>;
  adjustmentsByPlantId: Record<string, PlantWeatherAdjustment>;
  adjustedCount: number;
  loading: boolean;
  locating: boolean;
  error: string;
  fetchByQuery: (query: string) => Promise<void>;
  fetchByGeolocation: () => void;
  refreshWeather: () => Promise<void>;
  setAutoAdjustEnabled: (enabled: boolean) => void;
  setUnit: (unit: TemperatureUnit) => void;
  clearLocation: () => void;
}

export function useLocalWeather(
  plants: Plant[],
  onNotifyToast?: (msg: string) => void
): LocalWeatherController {
  const [prefs, setPrefs] = useState<WeatherPreferences>(() => loadWeatherPrefs());
  const [weather, setWeather] = useState<LocalWeatherSnapshot | null>(() => loadCachedWeather());
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    saveWeatherPrefs(prefs);
  }, [prefs]);

  const requestWeatherEndpoint = useCallback(
    async (params: URLSearchParams, silent = false) => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/weather?${params.toString()}`);
        const payload = (await res.json().catch(() => null)) as {
          weather?: LocalWeatherSnapshot;
          code?: string;
          status?: string;
          error?: string;
        } | null;

        if (
          res.status === 429 ||
          payload?.code === 'RESOURCE_EXHAUSTED' ||
          payload?.status === 'RESOURCE_EXHAUSTED'
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setError('Weather service quota limit reached. Showing your baseline schedules.');
          return;
        }

        if (!res.ok || !payload?.weather) {
          setError(payload?.error || 'Unable to load local weather right now.');
          return;
        }

        const snapshot = payload.weather;
        setWeather(snapshot);
        saveCachedWeather(snapshot);
        setPrefs((prev) => ({
          ...prev,
          savedLocation: {
            label: snapshot.locationName,
            latitude: snapshot.latitude,
            longitude: snapshot.longitude,
          },
        }));

        if (!silent && onNotifyToast) {
          const assessment = assessLocalClimate(snapshot);
          if (assessment.heatwaveActive) {
            onNotifyToast(
              `Heatwave detected in ${snapshot.locationName} — watering schedules shortened.`
            );
          } else {
            onNotifyToast(`Updated local weather for ${snapshot.locationName}.`);
          }
        }
      } catch {
        setError('Network error while checking local weather. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [onNotifyToast]
  );

  // Auto-refresh saved location on mount if cache expired
  useEffect(() => {
    if (!weather && prefs.savedLocation) {
      const params = new URLSearchParams({
        lat: String(prefs.savedLocation.latitude),
        lng: String(prefs.savedLocation.longitude),
        label: prefs.savedLocation.label,
      });
      void requestWeatherEndpoint(params, true);
    }
  }, [weather, prefs.savedLocation, requestWeatherEndpoint]);

  const fetchByQuery = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) {
        setError('Enter a city name or postal code first.');
        return;
      }
      const params = new URLSearchParams({ query: trimmed });
      await requestWeatherEndpoint(params, false);
    },
    [requestWeatherEndpoint]
  );

  const fetchByGeolocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Browser geolocation is unavailable here. Enter your city or postal code instead.');
      return;
    }
    setError('');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const params = new URLSearchParams({
          lat: String(position.coords.latitude),
          lng: String(position.coords.longitude),
        });
        void requestWeatherEndpoint(params, false);
      },
      (geoErr) => {
        setLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setError('Location access was denied. Enter your city or postal code instead.');
        } else {
          setError('Could not determine your current position. Enter your city or postal code.');
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 }
    );
  }, [requestWeatherEndpoint]);

  const refreshWeather = useCallback(async () => {
    if (!prefs.savedLocation) return;
    const params = new URLSearchParams({
      lat: String(prefs.savedLocation.latitude),
      lng: String(prefs.savedLocation.longitude),
      label: prefs.savedLocation.label,
    });
    await requestWeatherEndpoint(params, false);
  }, [prefs.savedLocation, requestWeatherEndpoint]);

  const setAutoAdjustEnabled = useCallback(
    (enabled: boolean) => {
      setPrefs((prev) => ({ ...prev, autoAdjustEnabled: enabled }));
      if (onNotifyToast) {
        onNotifyToast(
          enabled
            ? 'Weather-adaptive watering adjustments enabled.'
            : 'Weather adjustments paused — using baseline watering schedules.'
        );
      }
    },
    [onNotifyToast]
  );

  const setUnit = useCallback((unit: TemperatureUnit) => {
    setPrefs((prev) => ({ ...prev, unit }));
  }, []);

  const clearLocation = useCallback(() => {
    setWeather(null);
    setError('');
    clearCachedWeather();
    setPrefs((prev) => ({ ...prev, savedLocation: null }));
    if (onNotifyToast) {
      onNotifyToast('Cleared local weather location. Restored baseline watering schedules.');
    }
  }, [onNotifyToast]);

  const climate = useMemo(() => (weather ? assessLocalClimate(weather) : null), [weather]);

  const adjustmentsByPlantId = useMemo(() => {
    if (!weather) return {};
    const map: Record<string, PlantWeatherAdjustment> = {};
    for (const plant of plants) {
      map[plant.id] = computePlantWeatherAdjustment(plant, weather);
    }
    return map;
  }, [plants, weather]);

  const intervalOverrides = useMemo(
    () => buildWeatherIntervalOverrides(plants, weather, prefs.autoAdjustEnabled),
    [plants, weather, prefs.autoAdjustEnabled]
  );

  const adjustedCount = useMemo(() => Object.keys(intervalOverrides).length, [intervalOverrides]);

  return {
    weather,
    prefs,
    climate,
    intervalOverrides,
    adjustmentsByPlantId,
    adjustedCount,
    loading,
    locating,
    error,
    fetchByQuery,
    fetchByGeolocation,
    refreshWeather,
    setAutoAdjustEnabled,
    setUnit,
    clearLocation,
  };
}
