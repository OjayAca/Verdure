import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const MAX_BASE64_CHARS = 12 * 1024 * 1024; // ~9 MB raw image

const diagnosisResponseSchema = {
  type: Type.OBJECT,
  properties: {
    isPlantPhoto: {
      type: Type.BOOLEAN,
      description: 'True if the photo clearly depicts a houseplant, leaf, stem, or potted plant.',
    },
    commonName: {
      type: Type.STRING,
      description: 'Common houseplant name (e.g., Swiss Cheese Plant, Fiddle Leaf Fig).',
    },
    botanicalName: {
      type: Type.STRING,
      description: 'Scientific Latin binomial name (e.g., Monstera deliciosa).',
    },
    family: {
      type: Type.STRING,
      description: 'Botanical family (e.g., Araceae, Moraceae).',
    },
    confidenceLabel: {
      type: Type.STRING,
      description: 'Identification confidence expressed as High, Medium, or Low.',
    },
    healthStatus: {
      type: Type.STRING,
      description: 'One of: healthy, needs_attention, critical.',
    },
    healthHeadline: {
      type: Type.STRING,
      description: 'Concise 4-8 word summary of the plant condition.',
    },
    diagnosisSummary: {
      type: Type.STRING,
      description: 'Two to three clear sentences diagnosing leaf color, turgor, edges, pests, or pot/soil cues.',
    },
    observedSigns: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'List of 2 to 5 concrete visual observations seen in the uploaded photo.',
    },
    actionPlan: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'List of 3 to 5 prioritized, practical care or recovery actions.',
    },
    lightLevel: {
      type: Type.STRING,
      description: 'One of: direct, bright_indirect, medium, low.',
    },
    lightGuidance: {
      type: Type.STRING,
      description: 'Specific window placement, distance, and duration advice.',
    },
    wateringIntervalDays: {
      type: Type.INTEGER,
      description: 'Recommended days between waterings in average indoor conditions (integer between 2 and 30).',
    },
    wateringCue: {
      type: Type.STRING,
      description: 'Soil moisture tactile check before watering (e.g., Top 2 inches dry to touch).',
    },
    wateringMethod: {
      type: Type.STRING,
      description: 'How thoroughly to water and drainage instructions.',
    },
    humidityRange: {
      type: Type.STRING,
      description: 'Recommended relative humidity percentage range (e.g., 50-65%).',
    },
    soilMix: {
      type: Type.STRING,
      description: 'Recommended potting medium and drainage notes.',
    },
    fertilizingSchedule: {
      type: Type.STRING,
      description: 'Seasonal fertilizing frequency and strength.',
    },
    petSafety: {
      type: Type.STRING,
      description: 'Clear pet toxicity note for cats and dogs (e.g., Toxic to cats and dogs if ingested, or Pet-safe).',
    },
  },
  required: [
    'isPlantPhoto',
    'commonName',
    'botanicalName',
    'family',
    'confidenceLabel',
    'healthStatus',
    'healthHeadline',
    'diagnosisSummary',
    'observedSigns',
    'actionPlan',
    'lightLevel',
    'lightGuidance',
    'wateringIntervalDays',
    'wateringCue',
    'wateringMethod',
    'humidityRange',
    'soilMix',
    'fertilizingSchedule',
    'petSafety',
  ],
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(error: unknown): { status: number; code: string; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (raw === 'MISSING_API_KEY') {
    return {
      status: 503,
      code: 'MISSING_API_KEY',
      message:
        'A Gemini API key is not configured yet. Add a GEMINI_API_KEY in Settings > Secrets to analyze plant photos.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'The free-tier Gemini request limit was reached temporarily. Please wait a moment and try scanning again.',
    };
  }
  if (
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('403') ||
    lower.includes('unauthenticated')
  ) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message:
        'The configured Gemini API key was rejected or lacks access to this model. Please verify your API key in Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message:
        'The plant analysis model could not be reached for this key. Verify your API key configuration in Settings > Secrets.',
    };
  }
  return {
    status: 502,
    code: 'ANALYSIS_FAILED',
    message: 'Plant photo analysis failed due to an upstream error. Please try again shortly.',
  };
}

async function analyzeWithRetry(
  ai: GoogleGenAI,
  imageBase64: string,
  mimeType: string,
  notes: string,
  roomLight: string
) {
  const promptText = [
    'You are an expert indoor horticulturist and plant pathologist.',
    'Carefully inspect the uploaded leaf, stem, or potted plant photo.',
    '1) Identify the houseplant species accurately (common name, Latin botanical name, family).',
    '2) Diagnose plant health from visible signs: leaf yellowing (chlorosis), crispy brown margins, spotting, drooping, pests, etiolation, soil crusting, or pot crowding.',
    '3) Provide a realistic indoor watering interval in days, tactile soil check cue, light placement guidance, humidity range, soil mix, fertilizing cadence, and pet safety.',
    '4) If the image does not contain a plant, set isPlantPhoto to false and explain clearly in diagnosisSummary.',
    notes ? `User observation notes: ${notes}` : '',
    roomLight ? `Current room / light context: ${roomLight}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction:
            'Provide grounded, practical indoor plant diagnostics in clean, plain botanical prose. Keep schedules conservative and safe against root rot. Output valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: diagnosisResponseSchema,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty response returned from Gemini.');
      }
      return JSON.parse(rawText);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const isTransient = msg.includes('503') || msg.includes('unavailable') || msg.includes('timeout');
      if (!isTransient || attempt === 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  throw lastError;
}

const GMP_ATTRIBUTION_HEADER = 'gmp_mcp_codeassist_v1_aistudio';

class MapsQuotaError extends Error {
  constructor(message = 'Google Maps Platform quota reached.') {
    super(message);
    this.name = 'MapsQuotaError';
  }
}

function getMapsApiKey(): string {
  const key = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
  if (!key || key === 'MY_GOOGLE_MAPS_API_KEY') {
    throw new Error('MISSING_MAPS_API_KEY');
  }
  return key;
}

function isQuotaExceededResponse(status: number, payload: unknown): boolean {
  if (status === 429) return true;
  if (!payload || typeof payload !== 'object') return false;
  const obj = payload as Record<string, unknown>;
  if (obj.status === 'OVER_QUERY_LIMIT' || obj.status === 'RESOURCE_EXHAUSTED') return true;
  const err = obj.error as Record<string, unknown> | undefined;
  if (err && (err.status === 'RESOURCE_EXHAUSTED' || err.code === 429)) return true;
  return false;
}

function formatShortLocationName(
  formattedAddress: string | undefined,
  postalAddress?: { locality?: string; administrativeArea?: string; regionCode?: string },
  addressComponents?: Array<{ longText?: string; shortText?: string; long_name?: string; short_name?: string; types?: string[] }>
): string {
  if (postalAddress?.locality) {
    const parts = [postalAddress.locality, postalAddress.administrativeArea || postalAddress.regionCode].filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
  }
  if (Array.isArray(addressComponents) && addressComponents.length > 0) {
    const pick = (type: string) => {
      const found = addressComponents.find((c) => Array.isArray(c.types) && c.types.includes(type));
      return found ? found.shortText || found.short_name || found.longText || found.long_name : '';
    };
    const city = pick('locality') || pick('postal_town') || pick('administrative_area_level_2');
    const state = pick('administrative_area_level_1') || pick('country');
    if (city && state && city !== state) return `${city}, ${state}`;
    if (city) return city;
  }
  return (formattedAddress || '').split(',').slice(0, 2).join(',').trim();
}

async function geocodeAddressQuery(
  query: string,
  apiKey: string
): Promise<{ latitude: number; longitude: number; locationName: string } | null> {
  // Primary: Geocoding API v4 (per Google Maps Platform Geocoding REST guidance)
  const v4Url = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(query)}`;
  const v4Res = await fetch(v4Url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'results.placeId,results.location,results.formattedAddress,results.postalAddress',
      'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
    },
  });

  const v4Data = (await v4Res.json().catch(() => null)) as {
    results?: Array<{
      location?: { latitude?: number; longitude?: number };
      formattedAddress?: string;
      postalAddress?: { locality?: string; administrativeArea?: string; regionCode?: string };
    }>;
    error?: { status?: string; code?: number; message?: string };
  } | null;

  if (isQuotaExceededResponse(v4Res.status, v4Data)) {
    throw new MapsQuotaError();
  }

  if (v4Res.ok && v4Data?.results && v4Data.results.length > 0) {
    const first = v4Data.results[0];
    if (
      typeof first.location?.latitude === 'number' &&
      typeof first.location?.longitude === 'number'
    ) {
      return {
        latitude: first.location.latitude,
        longitude: first.location.longitude,
        locationName:
          formatShortLocationName(first.formattedAddress, first.postalAddress) || query,
      };
    }
  }

  if (v4Res.ok && (!v4Data?.results || v4Data.results.length === 0)) {
    return null;
  }

  // Fallback: standard Geocoding REST JSON endpoint
  const restUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  restUrl.searchParams.set('address', query);
  restUrl.searchParams.set('key', apiKey);
  const restRes = await fetch(restUrl.toString(), {
    method: 'GET',
    headers: {
      'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
    },
  });
  const restData = (await restRes.json().catch(() => null)) as {
    status?: string;
    results?: Array<{
      formatted_address?: string;
      address_components?: Array<{ long_name?: string; short_name?: string; types?: string[] }>;
      geometry?: { location?: { lat?: number; lng?: number } };
    }>;
  } | null;

  if (isQuotaExceededResponse(restRes.status, restData)) {
    throw new MapsQuotaError();
  }
  if (!restRes.ok || restData?.status === 'ZERO_RESULTS' || !restData?.results?.length) {
    return null;
  }

  const first = restData.results[0];
  const lat = first.geometry?.location?.lat;
  const lng = first.geometry?.location?.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return null;
  }
  return {
    latitude: lat,
    longitude: lng,
    locationName:
      formatShortLocationName(first.formatted_address, undefined, first.address_components) ||
      query,
  };
}

async function reverseGeocodeCoords(
  latitude: number,
  longitude: number,
  apiKey: string
): Promise<string> {
  const fallback = `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`;
  try {
    const v4Url = new URL('https://geocode.googleapis.com/v4/geocode/location');
    v4Url.searchParams.set('location.latitude', String(latitude));
    v4Url.searchParams.set('location.longitude', String(longitude));
    v4Url.searchParams.set('languageCode', 'en');
    const v4Res = await fetch(v4Url.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'results.formattedAddress,results.addressComponents',
        'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
      },
    });
    const v4Data = (await v4Res.json().catch(() => null)) as {
      results?: Array<{
        formattedAddress?: string;
        addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
      }>;
    } | null;

    if (isQuotaExceededResponse(v4Res.status, v4Data)) {
      throw new MapsQuotaError();
    }
    if (v4Res.ok && v4Data?.results?.length) {
      const name = formatShortLocationName(
        v4Data.results[0].formattedAddress,
        undefined,
        v4Data.results[0].addressComponents
      );
      if (name) return name;
    }

    const restUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    restUrl.searchParams.set('latlng', `${latitude},${longitude}`);
    restUrl.searchParams.set('key', apiKey);
    const restRes = await fetch(restUrl.toString(), {
      method: 'GET',
      headers: { 'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER },
    });
    const restData = (await restRes.json().catch(() => null)) as {
      status?: string;
      results?: Array<{
        formatted_address?: string;
        address_components?: Array<{ long_name?: string; short_name?: string; types?: string[] }>;
      }>;
    } | null;
    if (isQuotaExceededResponse(restRes.status, restData)) {
      throw new MapsQuotaError();
    }
    if (restRes.ok && restData?.results?.length) {
      const name = formatShortLocationName(
        restData.results[0].formatted_address,
        undefined,
        restData.results[0].address_components
      );
      if (name) return name;
    }
  } catch (err) {
    if (err instanceof MapsQuotaError) throw err;
  }
  return fallback;
}

async function fetchGoogleWeatherSnapshot(
  latitude: number,
  longitude: number,
  locationName: string,
  apiKey: string
) {
  const headers = {
    'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
  };

  const currentUrl = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
  currentUrl.searchParams.set('key', apiKey);
  currentUrl.searchParams.set('location.latitude', String(latitude));
  currentUrl.searchParams.set('location.longitude', String(longitude));
  currentUrl.searchParams.set('unitsSystem', 'METRIC');

  const forecastUrl = new URL('https://weather.googleapis.com/v1/forecast/days:lookup');
  forecastUrl.searchParams.set('key', apiKey);
  forecastUrl.searchParams.set('location.latitude', String(latitude));
  forecastUrl.searchParams.set('location.longitude', String(longitude));
  forecastUrl.searchParams.set('days', '3');
  forecastUrl.searchParams.set('pageSize', '3');
  forecastUrl.searchParams.set('unitsSystem', 'METRIC');

  const alertsUrl = new URL('https://weather.googleapis.com/v1/publicAlerts:lookup');
  alertsUrl.searchParams.set('key', apiKey);
  alertsUrl.searchParams.set('location.latitude', String(latitude));
  alertsUrl.searchParams.set('location.longitude', String(longitude));
  alertsUrl.searchParams.set('languageCode', 'en');

  const [currentRes, forecastRes, alertsRes] = await Promise.all([
    fetch(currentUrl.toString(), { method: 'GET', headers }),
    fetch(forecastUrl.toString(), { method: 'GET', headers }),
    fetch(alertsUrl.toString(), { method: 'GET', headers }).catch(() => null),
  ]);

  const currentData = (await currentRes.json().catch(() => null)) as {
    currentTime?: string;
    weatherCondition?: { description?: { text?: string } };
    temperature?: { degrees?: number };
    feelsLikeTemperature?: { degrees?: number };
    relativeHumidity?: number;
    error?: { status?: string; code?: number; message?: string };
  } | null;

  const forecastData = (await forecastRes.json().catch(() => null)) as {
    forecastDays?: Array<{
      displayDate?: { year?: number; month?: number; day?: number };
      daytimeForecast?: {
        relativeHumidity?: number;
        weatherCondition?: { description?: { text?: string } };
      };
      maxTemperature?: { degrees?: number };
      minTemperature?: { degrees?: number };
    }>;
    error?: { status?: string; code?: number; message?: string };
  } | null;

  const alertsData = alertsRes
    ? ((await alertsRes.json().catch(() => null)) as {
        weatherAlerts?: Array<{
          alertId?: string;
          alertTitle?: { text?: string };
          eventType?: string;
          severity?: string;
          areaName?: string;
          description?: string;
          dataSource?: { name?: string; publisher?: string; authorityUri?: string };
        }>;
        error?: { status?: string; code?: number; message?: string };
      } | null)
    : null;

  if (
    isQuotaExceededResponse(currentRes.status, currentData) ||
    isQuotaExceededResponse(forecastRes.status, forecastData) ||
    (alertsRes && isQuotaExceededResponse(alertsRes.status, alertsData))
  ) {
    throw new MapsQuotaError();
  }

  if (!currentRes.ok || !currentData || typeof currentData.temperature?.degrees !== 'number') {
    const errMsg = currentData?.error?.message || `Weather lookup failed (${currentRes.status}).`;
    throw new Error(errMsg);
  }

  const temperatureC = currentData.temperature.degrees;
  const feelsLikeC =
    typeof currentData.feelsLikeTemperature?.degrees === 'number'
      ? currentData.feelsLikeTemperature.degrees
      : temperatureC;
  const relativeHumidity =
    typeof currentData.relativeHumidity === 'number'
      ? Math.min(100, Math.max(0, Math.round(currentData.relativeHumidity)))
      : 50;
  const conditionText = currentData.weatherCondition?.description?.text || 'Clear';

  const forecastDays =
    forecastRes.ok && Array.isArray(forecastData?.forecastDays)
      ? forecastData.forecastDays.slice(0, 3).map((day) => {
          const y = day.displayDate?.year ?? new Date().getUTCFullYear();
          const m = String(day.displayDate?.month ?? new Date().getUTCMonth() + 1).padStart(2, '0');
          const d = String(day.displayDate?.day ?? new Date().getUTCDate()).padStart(2, '0');
          return {
            date: `${y}-${m}-${d}`,
            maxTempC:
              typeof day.maxTemperature?.degrees === 'number'
                ? day.maxTemperature.degrees
                : temperatureC,
            minTempC:
              typeof day.minTemperature?.degrees === 'number'
                ? day.minTemperature.degrees
                : temperatureC,
            daytimeHumidity:
              typeof day.daytimeForecast?.relativeHumidity === 'number'
                ? Math.min(100, Math.max(0, Math.round(day.daytimeForecast.relativeHumidity)))
                : relativeHumidity,
            conditionText: day.daytimeForecast?.weatherCondition?.description?.text || conditionText,
          };
        })
      : [];

  const forecastMaxTempC =
    forecastDays.length > 0
      ? Math.max(temperatureC, ...forecastDays.map((d) => d.maxTempC))
      : temperatureC;
  const forecastMinHumidity =
    forecastDays.length > 0
      ? Math.min(relativeHumidity, ...forecastDays.map((d) => d.daytimeHumidity))
      : relativeHumidity;

  const publicAlerts =
    alertsRes?.ok && Array.isArray(alertsData?.weatherAlerts)
      ? alertsData.weatherAlerts
          .filter((a) => a.alertTitle?.text)
          .slice(0, 3)
          .map((a, idx) => ({
            alertId: a.alertId || `alert-${idx}`,
            title: a.alertTitle?.text || 'Weather Alert',
            eventType: a.eventType || 'WEATHER',
            severity: a.severity || 'MODERATE',
            areaName: a.areaName || locationName,
            description: (a.description || '').slice(0, 280),
            dataSource: {
              name: a.dataSource?.name || a.dataSource?.publisher || 'Local Weather Authority',
              publisher: a.dataSource?.publisher || '',
              authorityUri: a.dataSource?.authorityUri || 'https://www.weather.gov/',
            },
          }))
      : [];

  return {
    locationName,
    latitude,
    longitude,
    fetchedAt: new Date().toISOString(),
    conditionText,
    temperatureC,
    feelsLikeC,
    relativeHumidity,
    forecastMaxTempC,
    forecastMinHumidity,
    forecastDays,
    publicAlerts,
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: 'gemini-4-hydrogen' });
  });

  app.get('/api/weather', async (req, res) => {
    try {
      const apiKey = getMapsApiKey();
      const rawQuery = typeof req.query.query === 'string' ? req.query.query.trim().slice(0, 140) : '';
      const rawLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
      const rawLng = typeof req.query.lng === 'string' ? Number(req.query.lng) : NaN;
      const providedLabel =
        typeof req.query.label === 'string' ? req.query.label.trim().slice(0, 120) : '';

      let latitude: number;
      let longitude: number;
      let locationName: string;

      if (rawQuery) {
        const geocoded = await geocodeAddressQuery(rawQuery, apiKey);
        if (!geocoded) {
          res.status(404).json({
            code: 'LOCATION_NOT_FOUND',
            error: `Could not find "${rawQuery}". Try a city and state/country (e.g. Phoenix, AZ).`,
          });
          return;
        }
        latitude = geocoded.latitude;
        longitude = geocoded.longitude;
        locationName = geocoded.locationName;
      } else if (
        Number.isFinite(rawLat) &&
        Number.isFinite(rawLng) &&
        rawLat >= -90 &&
        rawLat <= 90 &&
        rawLng >= -180 &&
        rawLng <= 180
      ) {
        latitude = rawLat;
        longitude = rawLng;
        locationName = providedLabel || (await reverseGeocodeCoords(latitude, longitude, apiKey));
      } else {
        res.status(400).json({
          code: 'INVALID_LOCATION',
          error: 'Enter a city or postal code, or share your current location to load local weather.',
        });
        return;
      }

      const weather = await fetchGoogleWeatherSnapshot(latitude, longitude, locationName, apiKey);
      res.json({ weather });
    } catch (error) {
      if (error instanceof MapsQuotaError) {
        res.status(429).json({
          code: 'RESOURCE_EXHAUSTED',
          status: 'RESOURCE_EXHAUSTED',
          error: 'Google Maps Platform weather quota reached.',
        });
        return;
      }
      const message = error instanceof Error ? error.message : 'Unable to fetch local weather.';
      if (message === 'MISSING_MAPS_API_KEY') {
        res.status(503).json({
          code: 'MISSING_MAPS_API_KEY',
          error:
            'Google Maps Platform weather key is not configured yet. Enable Google Maps in Settings to fetch live local weather.',
        });
        return;
      }
      res.status(502).json({
        code: 'WEATHER_UNAVAILABLE',
        error: 'Unable to load local weather right now. Please try again in a moment.',
      });
    }
  });

  app.post('/api/analyze-plant', async (req, res) => {
    try {
      const body = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        notes?: unknown;
        roomLight?: unknown;
      };

      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const notes = typeof body.notes === 'string' ? body.notes.slice(0, 600).trim() : '';
      const roomLight = typeof body.roomLight === 'string' ? body.roomLight.slice(0, 120).trim() : '';

      if (!imageBase64) {
        res.status(400).json({
          code: 'INVALID_INPUT',
          error: 'Please upload a leaf or potted plant photo before running analysis.',
        });
        return;
      }

      if (!ALLOWED_MIME_TYPES.has(rawMime)) {
        res.status(400).json({
          code: 'UNSUPPORTED_FORMAT',
          error: 'Unsupported image format. Please upload a JPEG, PNG, or WebP photo.',
        });
        return;
      }

      if (imageBase64.length > MAX_BASE64_CHARS) {
        res.status(413).json({
          code: 'IMAGE_TOO_LARGE',
          error: 'Image file is too large. Please upload a photo smaller than 8 MB.',
        });
        return;
      }

      const ai = getGeminiClient();
      const parsed = await analyzeWithRetry(ai, imageBase64, mimeType, notes, roomLight);

      const safeInterval = Math.min(
        30,
        Math.max(2, Math.round(Number(parsed.wateringIntervalDays) || 7))
      );
      const validHealth = ['healthy', 'needs_attention', 'critical'].includes(parsed.healthStatus)
        ? parsed.healthStatus
        : 'needs_attention';
      const validLight = ['direct', 'bright_indirect', 'medium', 'low'].includes(parsed.lightLevel)
        ? parsed.lightLevel
        : 'bright_indirect';

      res.json({
        diagnosis: {
          ...parsed,
          healthStatus: validHealth,
          lightLevel: validLight,
          wateringIntervalDays: safeInterval,
          observedSigns: Array.isArray(parsed.observedSigns) ? parsed.observedSigns.slice(0, 6) : [],
          actionPlan: Array.isArray(parsed.actionPlan) ? parsed.actionPlan.slice(0, 6) : [],
        },
      });
    } catch (error) {
      const classified = classifyGeminiError(error);
      res.status(classified.status).json({
        code: classified.code,
        error: classified.message,
      });
    }
  });

  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        ...(disableHmr ? { hmr: false } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Verdure server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Verdure server:', err);
  process.exit(1);
});
