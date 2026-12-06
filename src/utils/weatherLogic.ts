import type { Plant } from '../types/plant';

export type ClimateConditionTier = 'heatwave' | 'warm_dry' | 'dry_air' | 'balanced' | 'cool_humid';

export type TemperatureUnit = 'F' | 'C';

export interface DailyForecastSummary {
  date: string; // YYYY-MM-DD
  maxTempC: number;
  minTempC: number;
  daytimeHumidity: number;
  conditionText: string;
}

export interface PublicWeatherAlert {
  alertId: string;
  title: string;
  eventType: string;
  severity: string;
  areaName: string;
  description: string;
  dataSource: {
    name: string;
    publisher: string;
    authorityUri: string;
  };
}

export interface LocalWeatherSnapshot {
  locationName: string;
  latitude: number;
  longitude: number;
  fetchedAt: string; // ISO timestamp
  conditionText: string;
  temperatureC: number;
  feelsLikeC: number;
  relativeHumidity: number; // 0-100
  forecastMaxTempC: number;
  forecastMinHumidity: number;
  forecastDays: DailyForecastSummary[];
  publicAlerts: PublicWeatherAlert[];
}

export interface WeatherPreferences {
  autoAdjustEnabled: boolean;
  unit: TemperatureUnit;
  savedLocation: {
    label: string;
    latitude: number;
    longitude: number;
  } | null;
}

export interface ClimateAssessment {
  tier: ClimateConditionTier;
  label: string;
  headline: string;
  guidance: string;
  heatwaveActive: boolean;
  hasHeatAlert: boolean;
  peakTempC: number;
  lowestHumidity: number;
}

export interface PlantWeatherAdjustment {
  plantId: string;
  baseIntervalDays: number;
  adjustedIntervalDays: number;
  deltaDays: number; // negative = water more frequently, positive = water less frequently
  tier: ClimateConditionTier;
  reason: string;
}

export function celsiusToFahrenheit(tempC: number): number {
  return Math.round((tempC * 9) / 5 + 32);
}

export function formatTemperature(tempC: number, unit: TemperatureUnit): string {
  if (unit === 'F') {
    return `${celsiusToFahrenheit(tempC)}°F`;
  }
  return `${Math.round(tempC)}°C`;
}

export function parseHumidityPreference(humidityRange: string): { low: number; high: number } {
  const matches = humidityRange.match(/\d+/g)?.map(Number) ?? [];
  if (matches.length === 0) return { low: 45, high: 60 };
  if (matches.length === 1) return { low: matches[0], high: matches[0] };
  return {
    low: Math.min(...matches),
    high: Math.max(...matches),
  };
}

function isHeatPublicAlert(alert: PublicWeatherAlert): boolean {
  const combined = `${alert.eventType} ${alert.title}`.toLowerCase();
  return (
    combined.includes('heat') ||
    combined.includes('excessive_heat') ||
    combined.includes('hot')
  );
}

/**
 * Classifies local temperature, humidity, 3-day peak forecast, and active public alerts
 * into an actionable indoor-plant climate tier.
 */
export function assessLocalClimate(weather: LocalWeatherSnapshot): ClimateAssessment {
  const peakTempC = Math.max(weather.temperatureC, weather.forecastMaxTempC);
  const lowestHumidity = Math.min(weather.relativeHumidity, weather.forecastMinHumidity);
  const hasHeatAlert = weather.publicAlerts.some(isHeatPublicAlert);

  const heatwaveActive =
    hasHeatAlert ||
    weather.temperatureC >= 33 ||
    weather.forecastMaxTempC >= 34 ||
    (peakTempC >= 31 && lowestHumidity <= 35);

  if (heatwaveActive) {
    return {
      tier: 'heatwave',
      label: 'Heatwave',
      headline: 'Heatwave conditions detected — faster soil drying expected',
      guidance:
        'Potting mix loses moisture rapidly during extreme heat. Water intervals are shortened and topsoil should be checked 1–3 days earlier than usual.',
      heatwaveActive: true,
      hasHeatAlert,
      peakTempC,
      lowestHumidity,
    };
  }

  if ((peakTempC >= 27 && lowestHumidity <= 42) || peakTempC >= 29) {
    return {
      tier: 'warm_dry',
      label: 'Warm & Dry',
      headline: 'Warm, low-humidity weather increases evaporation',
      guidance:
        'Higher temperatures and drier air pull water from foliage and soil faster. Shortening watering intervals helps prevent crispy leaf margins.',
      heatwaveActive: false,
      hasHeatAlert: false,
      peakTempC,
      lowestHumidity,
    };
  }

  if (lowestHumidity <= 30 && peakTempC >= 16) {
    return {
      tier: 'dry_air',
      label: 'Dry Air',
      headline: 'Low ambient humidity accelerates topsoil drying',
      guidance:
        'Very dry local air increases transpiration, especially for tropical foliage. Check moisture earlier and group humidity-loving plants together.',
      heatwaveActive: false,
      hasHeatAlert: false,
      peakTempC,
      lowestHumidity,
    };
  }

  if (peakTempC <= 15 && weather.relativeHumidity >= 72) {
    return {
      tier: 'cool_humid',
      label: 'Cool & Humid',
      headline: 'Cool, humid weather slows soil evaporation',
      guidance:
        'Potting soil stays damp longer in cool, high-humidity conditions. Slightly extending watering intervals helps guard against root rot.',
      heatwaveActive: false,
      hasHeatAlert: false,
      peakTempC,
      lowestHumidity,
    };
  }

  return {
    tier: 'balanced',
    label: 'Balanced',
    headline: 'Mild local conditions — standard watering cadence applies',
    guidance:
      'Current temperature and humidity are well within normal indoor plant ranges. Keep your baseline watering intervals and standard soil checks.',
    heatwaveActive: false,
    hasHeatAlert: false,
    peakTempC,
    lowestHumidity,
  };
}

/**
 * Computes a weather-adjusted watering interval for a specific plant based on
 * local temperature, humidity, heatwave status, and the plant's humidity needs.
 */
export function computePlantWeatherAdjustment(
  plant: Plant,
  weather: LocalWeatherSnapshot
): PlantWeatherAdjustment {
  const base = Math.max(2, Math.min(30, Math.round(plant.wateringIntervalDays)));
  const climate = assessLocalClimate(weather);
  const humidityPref = parseHumidityPreference(plant.humidityRange);
  const isHighHumidityPlant = humidityPref.low >= 55 || humidityPref.high >= 65;
  const isDroughtTolerant = base >= 14 && humidityPref.low <= 40;

  let adjusted = base;
  let reason = 'Standard cadence matches current mild weather';

  if (climate.tier === 'heatwave') {
    const multiplier =
      climate.lowestHumidity <= 35 || isHighHumidityPlant
        ? 0.65
        : isDroughtTolerant
        ? 0.78
        : 0.72;
    adjusted = Math.round(base * multiplier);
    // Guarantee at least 1 day earlier watering during a heatwave for plants with base >= 4d
    if (base >= 4 && adjusted >= base) {
      adjusted = base - 1;
    }
    adjusted = Math.max(2, Math.min(30, adjusted));
    const savedDays = base - adjusted;
    reason =
      savedDays > 0
        ? `Heatwave: water ${savedDays} ${savedDays === 1 ? 'day' : 'days'} sooner`
        : 'Heatwave: monitor topsoil closely';
  } else if (climate.tier === 'warm_dry') {
    const multiplier = isHighHumidityPlant ? 0.76 : isDroughtTolerant ? 0.88 : 0.82;
    adjusted = Math.round(base * multiplier);
    if (base >= 5 && adjusted >= base) {
      adjusted = base - 1;
    }
    adjusted = Math.max(2, Math.min(30, adjusted));
    const savedDays = base - adjusted;
    reason =
      savedDays > 0
        ? `Warm & dry: ${savedDays}d more frequent`
        : 'Warm & dry: check topsoil earlier';
  } else if (climate.tier === 'dry_air') {
    if (isHighHumidityPlant || base <= 9) {
      const multiplier = isHighHumidityPlant ? 0.8 : 0.88;
      adjusted = Math.round(base * multiplier);
      if (isHighHumidityPlant && base >= 4 && adjusted >= base) {
        adjusted = base - 1;
      }
      adjusted = Math.max(2, Math.min(30, adjusted));
      const savedDays = base - adjusted;
      reason =
        savedDays > 0
          ? `Dry air (${climate.lowestHumidity}% RH): ${savedDays}d sooner`
          : `Dry air (${climate.lowestHumidity}% RH): watch leaf tips`;
    } else {
      reason = `Dry air tolerated well by ${plant.commonName}`;
    }
  } else if (climate.tier === 'cool_humid') {
    const multiplier = isHighHumidityPlant ? 1.12 : 1.2;
    adjusted = Math.round(base * multiplier);
    if (base >= 5 && adjusted <= base) {
      adjusted = base + 1;
    }
    adjusted = Math.max(2, Math.min(30, adjusted));
    const addedDays = adjusted - base;
    reason =
      addedDays > 0
        ? `Cool & humid: allow +${addedDays}d between waterings`
        : 'Cool & humid: confirm soil is dry before watering';
  }

  return {
    plantId: plant.id,
    baseIntervalDays: base,
    adjustedIntervalDays: adjusted,
    deltaDays: adjusted - base,
    tier: climate.tier,
    reason,
  };
}

/**
 * Builds a plantId -> adjustedIntervalDays map for all plants when weather adjustments are active.
 */
export function buildWeatherIntervalOverrides(
  plants: Plant[],
  weather: LocalWeatherSnapshot | null,
  autoAdjustEnabled: boolean
): Record<string, number> {
  if (!weather || !autoAdjustEnabled) return {};
  const overrides: Record<string, number> = {};
  for (const plant of plants) {
    const adj = computePlantWeatherAdjustment(plant, weather);
    if (adj.adjustedIntervalDays !== adj.baseIntervalDays) {
      overrides[plant.id] = adj.adjustedIntervalDays;
    }
  }
  return overrides;
}
