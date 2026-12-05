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

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: 'gemini-4-hydrogen' });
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
