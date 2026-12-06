import type {
  CareActionType,
  CareLogEntry,
  HealthStatus,
  LightLevel,
  Plant,
  PlantDiagnosis,
  PlantFilterState,
  WateringStatusInfo,
} from '../types/plant';

const MS_PER_DAY = 86_400_000;

export function toDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKeyToUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const utc = new Date(parseDateKeyToUtcMs(dateKey) + deltaDays * MS_PER_DAY);
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffDaysBetweenKeys(fromKey: string, toKey: string): number {
  const diff = parseDateKeyToUtcMs(toKey) - parseDateKeyToUtcMs(fromKey);
  return Math.round(diff / MS_PER_DAY);
}

export function formatReadableDate(dateKey: string, todayKey?: string): string {
  if (todayKey) {
    const diff = diffDaysBetweenKeys(todayKey, dateKey);
    if (diff === 0) return 'Today';
    if (diff === -1) return 'Yesterday';
    if (diff === 1) return 'Tomorrow';
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function getWateringStatus(
  plant: Plant,
  todayKey: string,
  overrideIntervalDays?: number
): WateringStatusInfo {
  const effectiveDays =
    typeof overrideIntervalDays === 'number' && Number.isFinite(overrideIntervalDays)
      ? overrideIntervalDays
      : plant.wateringIntervalDays;
  const interval = Math.max(1, Math.round(effectiveDays));
  const nextDueDate = addDaysToDateKey(plant.lastWateredDate, interval);
  const daysUntilDue = diffDaysBetweenKeys(todayKey, nextDueDate);

  if (daysUntilDue < 0) {
    const overdueDays = Math.abs(daysUntilDue);
    return {
      urgency: 'overdue',
      daysUntilDue,
      nextDueDate,
      label: overdueDays === 1 ? 'Overdue by 1 day' : `Overdue by ${overdueDays} days`,
    };
  }
  if (daysUntilDue === 0) {
    return {
      urgency: 'due_today',
      daysUntilDue: 0,
      nextDueDate,
      label: 'Due today',
    };
  }
  if (daysUntilDue <= 3) {
    return {
      urgency: 'upcoming',
      daysUntilDue,
      nextDueDate,
      label: daysUntilDue === 1 ? 'Water tomorrow' : `Water in ${daysUntilDue} days`,
    };
  }
  return {
    urgency: 'scheduled',
    daysUntilDue,
    nextDueDate,
    label: `Water in ${daysUntilDue} days`,
  };
}

export function isPlantDueForWater(
  plant: Plant,
  todayKey: string,
  overrideIntervalDays?: number
): boolean {
  const status = getWateringStatus(plant, todayKey, overrideIntervalDays);
  return status.urgency === 'overdue' || status.urgency === 'due_today';
}

export function sortPlantsForSchedule(
  plants: Plant[],
  todayKey: string,
  intervalOverrides?: Record<string, number>
): Plant[] {
  return [...plants].sort((a, b) => {
    const aStatus = getWateringStatus(a, todayKey, intervalOverrides?.[a.id]);
    const bStatus = getWateringStatus(b, todayKey, intervalOverrides?.[b.id]);
    if (aStatus.daysUntilDue !== bStatus.daysUntilDue) {
      return aStatus.daysUntilDue - bStatus.daysUntilDue;
    }
    return a.commonName.localeCompare(b.commonName);
  });
}

export function getCollectionSummary(
  plants: Plant[],
  todayKey: string,
  intervalOverrides?: Record<string, number>
) {
  let overdueCount = 0;
  let dueTodayCount = 0;
  let attentionCount = 0;
  let healthyCount = 0;

  for (const plant of plants) {
    const w = getWateringStatus(plant, todayKey, intervalOverrides?.[plant.id]);
    if (w.urgency === 'overdue') overdueCount += 1;
    if (w.urgency === 'due_today') dueTodayCount += 1;
    if (plant.healthStatus === 'healthy') {
      healthyCount += 1;
    } else {
      attentionCount += 1;
    }
  }

  return {
    total: plants.length,
    overdueCount,
    dueTodayCount,
    dueCount: overdueCount + dueTodayCount,
    attentionCount,
    healthyCount,
  };
}

export function filterPlants(
  plants: Plant[],
  filters: PlantFilterState,
  todayKey: string,
  intervalOverrides?: Record<string, number>
): Plant[] {
  const q = filters.query.trim().toLowerCase();
  return plants.filter((plant) => {
    if (filters.room !== 'all' && plant.room !== filters.room) {
      return false;
    }
    if (filters.status === 'due' && !isPlantDueForWater(plant, todayKey, intervalOverrides?.[plant.id])) {
      return false;
    }
    if (
      filters.status === 'attention' &&
      plant.healthStatus !== 'needs_attention' &&
      plant.healthStatus !== 'critical'
    ) {
      return false;
    }
    if (filters.status === 'healthy' && plant.healthStatus !== 'healthy') {
      return false;
    }
    if (!q) return true;
    const haystack = `${plant.commonName} ${plant.botanicalName} ${plant.nickname} ${plant.room} ${plant.family}`.toLowerCase();
    return haystack.includes(q);
  });
}

export interface CreateCareLogInput {
  plantId: string;
  action: CareActionType;
  date: string;
  note: string;
  photoUrl?: string;
  healthStatus?: HealthStatus;
  healthHeadline?: string;
  diagnosisSummary?: string;
  observedSigns?: string[];
  actionPlan?: string[];
  wateringIntervalDays?: number;
  lightLevel?: LightLevel;
  lightGuidance?: string;
}

export function applyCareLogEvent(
  plants: Plant[],
  logs: CareLogEntry[],
  input: CreateCareLogInput,
  idGenerator: () => string = () => `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
): { plants: Plant[]; logs: CareLogEntry[]; createdEntry: CareLogEntry } {
  const createdEntry: CareLogEntry = {
    id: idGenerator(),
    plantId: input.plantId,
    action: input.action,
    date: input.date,
    note: input.note.trim() || defaultNoteForAction(input.action),
    photoUrl: input.photoUrl,
    healthStatus: input.healthStatus,
    createdAt: new Date().toISOString(),
  };

  const nextPlants = plants.map((plant) => {
    if (plant.id !== input.plantId) return plant;

    let updated: Plant = { ...plant };
    if (input.action === 'watered') {
      if (diffDaysBetweenKeys(plant.lastWateredDate, input.date) >= 0) {
        updated.lastWateredDate = input.date;
      }
    }
    if (input.action === 'diagnosed') {
      if (input.healthStatus) updated.healthStatus = input.healthStatus;
      if (input.healthHeadline) updated.healthHeadline = input.healthHeadline;
      if (input.diagnosisSummary) updated.latestDiagnosisSummary = input.diagnosisSummary;
      if (input.observedSigns && input.observedSigns.length > 0) {
        updated.observedSigns = input.observedSigns;
      }
      if (input.actionPlan && input.actionPlan.length > 0) {
        updated.actionPlan = input.actionPlan;
      }
      if (input.wateringIntervalDays) {
        updated.wateringIntervalDays = clampWateringDays(input.wateringIntervalDays);
      }
      if (input.lightLevel) updated.lightLevel = input.lightLevel;
      if (input.lightGuidance) updated.lightGuidance = input.lightGuidance;
      if (input.photoUrl) updated.photoUrl = input.photoUrl;
    }
    return updated;
  });

  const nextLogs = [createdEntry, ...logs].sort((a, b) => {
    const dateDiff = diffDaysBetweenKeys(a.date, b.date);
    if (dateDiff !== 0) return dateDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return { plants: nextPlants, logs: nextLogs, createdEntry };
}

export function clampWateringDays(days: number): number {
  if (!Number.isFinite(days)) return 7;
  return Math.min(30, Math.max(2, Math.round(days)));
}

export function buildPlantFromDiagnosis(
  diagnosis: PlantDiagnosis,
  options: {
    nickname: string;
    room: string;
    photoUrl: string;
    todayKey: string;
    id?: string;
  }
): { ok: true; plant: Plant; initialLog: CareLogEntry } | { ok: false; error: string } {
  const room = options.room.trim();
  const commonName = diagnosis.commonName.trim();
  if (!commonName) {
    return { ok: false, error: 'A plant name is required before saving to your collection.' };
  }
  if (!room) {
    return { ok: false, error: 'Please choose or enter a room placement.' };
  }

  const id = options.id || `plant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const plant: Plant = {
    id,
    nickname: options.nickname.trim() || commonName,
    commonName,
    botanicalName: diagnosis.botanicalName.trim() || commonName,
    family: diagnosis.family.trim() || 'Indoor Specimen',
    room,
    photoUrl: options.photoUrl,
    healthStatus: diagnosis.healthStatus,
    healthHeadline: diagnosis.healthHeadline.trim() || 'Initial diagnostic scan completed',
    latestDiagnosisSummary: diagnosis.diagnosisSummary.trim(),
    observedSigns: diagnosis.observedSigns,
    actionPlan: diagnosis.actionPlan,
    lightLevel: diagnosis.lightLevel,
    lightGuidance: diagnosis.lightGuidance.trim(),
    wateringIntervalDays: clampWateringDays(diagnosis.wateringIntervalDays),
    wateringCue: diagnosis.wateringCue.trim() || 'Top 2 inches dry to touch',
    wateringMethod: diagnosis.wateringMethod.trim() || 'Water thoroughly until excess drains.',
    humidityRange: diagnosis.humidityRange.trim() || '45–60%',
    soilMix: diagnosis.soilMix.trim() || 'Well-draining indoor potting mix',
    fertilizingSchedule: diagnosis.fertilizingSchedule.trim() || 'Monthly during spring and summer',
    petSafety: diagnosis.petSafety.trim() || 'Check species toxicity before placing near pets.',
    lastWateredDate: options.todayKey,
    acquiredDate: options.todayKey,
  };

  const initialLog: CareLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    plantId: id,
    action: 'diagnosed',
    date: options.todayKey,
    note: `${plant.healthHeadline}. ${plant.latestDiagnosisSummary}`.trim(),
    photoUrl: options.photoUrl,
    healthStatus: plant.healthStatus,
    createdAt: new Date().toISOString(),
  };

  return { ok: true, plant, initialLog };
}

export function validateManualPlantInput(input: {
  commonName: string;
  botanicalName: string;
  room: string;
  wateringIntervalDays: number;
}): { ok: true } | { ok: false; error: string } {
  if (!input.commonName.trim()) {
    return { ok: false, error: 'Enter a common name for the plant.' };
  }
  if (!input.room.trim()) {
    return { ok: false, error: 'Select a room where this plant lives.' };
  }
  if (!Number.isFinite(input.wateringIntervalDays) || input.wateringIntervalDays < 2 || input.wateringIntervalDays > 30) {
    return { ok: false, error: 'Watering interval must be between 2 and 30 days.' };
  }
  return { ok: true };
}

export function defaultNoteForAction(action: CareActionType): string {
  switch (action) {
    case 'watered':
      return 'Watered thoroughly and checked drainage.';
    case 'misted':
      return 'Misted foliage to boost local humidity.';
    case 'fertilized':
      return 'Applied diluted liquid houseplant fertilizer.';
    case 'pruned':
      return 'Trimmed aged leaves and tidied growth.';
    case 'repotted':
      return 'Refreshed potting medium and inspected root health.';
    case 'diagnosed':
      return 'Logged visual leaf and soil health check.';
    case 'note':
      return 'Recorded routine observation.';
  }
}

export function formatLightLevel(level: LightLevel): string {
  switch (level) {
    case 'direct':
      return 'Direct sun';
    case 'bright_indirect':
      return 'Bright indirect';
    case 'medium':
      return 'Medium light';
    case 'low':
      return 'Low light';
  }
}

export function formatHealthStatus(status: HealthStatus): string {
  switch (status) {
    case 'healthy':
      return 'Healthy';
    case 'needs_attention':
      return 'Needs attention';
    case 'critical':
      return 'Critical';
  }
}

export function formatCareAction(action: CareActionType): string {
  switch (action) {
    case 'watered':
      return 'Watered';
    case 'misted':
      return 'Misted';
    case 'fertilized':
      return 'Fertilized';
    case 'pruned':
      return 'Pruned';
    case 'repotted':
      return 'Repotted';
    case 'diagnosed':
      return 'Health Scan';
    case 'note':
      return 'Journal Note';
  }
}

export interface WateringFrequencyPoint {
  date: string;
  label: string;
  count: number;
  plantIds: string[];
}

export function buildWateringFrequencySeries(
  logs: CareLogEntry[],
  todayKey: string,
  options: { plantId?: string; days?: number } = {}
): WateringFrequencyPoint[] {
  const days = Math.max(1, Math.round(options.days ?? 30));
  const targetPlantId = options.plantId && options.plantId !== 'all' ? options.plantId : null;
  const startKey = addDaysToDateKey(todayKey, -(days - 1));

  const bucketMap = new Map<string, { count: number; plantIds: string[] }>();
  for (let i = 0; i < days; i++) {
    const key = addDaysToDateKey(startKey, i);
    bucketMap.set(key, { count: 0, plantIds: [] });
  }

  for (const entry of logs) {
    if (entry.action !== 'watered') continue;
    if (targetPlantId && entry.plantId !== targetPlantId) continue;
    const bucket = bucketMap.get(entry.date);
    if (!bucket) continue;
    bucket.count += 1;
    if (!bucket.plantIds.includes(entry.plantId)) {
      bucket.plantIds.push(entry.plantId);
    }
  }

  const series: WateringFrequencyPoint[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysToDateKey(startKey, i);
    const bucket = bucketMap.get(date)!;
    series.push({
      date,
      label: formatReadableDate(date),
      count: bucket.count,
      plantIds: bucket.plantIds,
    });
  }

  return series;
}

export function getWateringFrequencySummary(
  series: WateringFrequencyPoint[],
  selectedPlant?: Plant | null
): {
  totalWaterings: number;
  activeDays: number;
  averageGapDays: number | null;
  targetPer30Days: number | null;
} {
  let totalWaterings = 0;
  const wateredDates: string[] = [];

  for (const point of series) {
    totalWaterings += point.count;
    if (point.count > 0) {
      wateredDates.push(point.date);
    }
  }

  let averageGapDays: number | null = null;
  if (wateredDates.length >= 2) {
    let totalGap = 0;
    for (let i = 1; i < wateredDates.length; i++) {
      totalGap += diffDaysBetweenKeys(wateredDates[i - 1], wateredDates[i]);
    }
    averageGapDays = Number((totalGap / (wateredDates.length - 1)).toFixed(1));
  }

  const targetPer30Days = selectedPlant
    ? Math.max(1, Math.round(30 / Math.max(1, selectedPlant.wateringIntervalDays)))
    : null;

  return {
    totalWaterings,
    activeDays: wateredDates.length,
    averageGapDays,
    targetPer30Days,
  };
}

export type PhotoGallerySortOrder = 'oldest' | 'newest';

export function getPlantCarePhotoLogs(
  logs: CareLogEntry[],
  plantId: string,
  order: PhotoGallerySortOrder = 'oldest'
): CareLogEntry[] {
  const withPhotos = logs.filter(
    (entry) => entry.plantId === plantId && Boolean(entry.photoUrl && entry.photoUrl.trim())
  );

  return withPhotos.sort((a, b) => {
    // diffDaysBetweenKeys(a.date, b.date) > 0 when b.date is later than a.date
    const dateDiff = diffDaysBetweenKeys(b.date, a.date);
    if (dateDiff !== 0) {
      return order === 'oldest' ? dateDiff : -dateDiff;
    }
    const createdDiff = a.createdAt.localeCompare(b.createdAt);
    return order === 'oldest' ? createdDiff : -createdDiff;
  });
}

export type PlantQuickTipId =
  | 'light'
  | 'watering'
  | 'soil'
  | 'humidity'
  | 'fertilizing'
  | 'pet_safety';

export interface PlantQuickTip {
  id: PlantQuickTipId;
  label: string;
  summary: string;
  detail: string;
  monoSummary?: boolean;
  tone: 'neutral' | 'safe' | 'caution';
}

function deriveHumidityGuidance(humidityRange: string): string {
  const numbers = humidityRange.match(/\d+/g)?.map(Number) ?? [];
  const high = numbers.length > 0 ? Math.max(...numbers) : 55;
  const low = numbers.length > 0 ? Math.min(...numbers) : 45;

  if (high >= 65 || low >= 55) {
    return 'Prefers elevated ambient humidity; group near other plants or run a humidifier away from dry vents.';
  }
  if (low <= 35 && high <= 50) {
    return 'Thrives in standard dry indoor air; skip misting so moisture does not sit in the crown.';
  }
  return 'Comfortable in average indoor humidity; keep clear of heating vents and cold drafts.';
}

function deriveSoilSummaryAndDetail(soilMix: string, wateringIntervalDays: number): {
  summary: string;
  detail: string;
} {
  const cleaned = soilMix.trim();
  const lower = cleaned.toLowerCase();

  if (lower.includes('cactus') || lower.includes('succulent') || lower.includes('pumice') || lower.includes('sand')) {
    return {
      summary: 'Fast-draining gritty mix',
      detail: cleaned || 'Use a fast-draining cactus and succulent blend with a drainage hole.',
    };
  }
  if (lower.includes('aroid') || lower.includes('bark') || lower.includes('chunky') || lower.includes('aerated')) {
    return {
      summary: 'Chunky aerated blend',
      detail: cleaned || 'Use an airy bark-and-perlite indoor blend so roots can breathe between soakings.',
    };
  }
  if (lower.includes('coir') || lower.includes('moisture-retentive') || lower.includes('peat')) {
    return {
      summary: 'Even-moisture organic mix',
      detail: cleaned || 'Use a light moisture-retentive blend amended with perlite to prevent compaction.',
    };
  }
  return {
    summary: wateringIntervalDays >= 12 ? 'Gritty fast-draining mix' : 'Well-draining indoor mix',
    detail: cleaned || 'Well-draining indoor potting mix in a pot with clear drainage.',
  };
}

function classifyPetSafety(petSafety: string): {
  summary: string;
  tone: 'neutral' | 'safe' | 'caution';
  detail: string;
} {
  const cleaned = petSafety.trim();
  const lower = cleaned.toLowerCase();
  if (lower.includes('non-toxic') || lower.includes('pet-safe') || lower.includes('pet safe')) {
    return {
      summary: 'Pet-safe',
      tone: 'safe',
      detail: cleaned,
    };
  }
  if (
    lower.includes('toxic') ||
    lower.includes('poison') ||
    lower.includes('oxalate') ||
    lower.includes('irritating')
  ) {
    return {
      summary: lower.includes('mildly') ? 'Mildly toxic to pets' : 'Toxic to pets',
      tone: 'caution',
      detail: cleaned,
    };
  }
  return {
    summary: 'Verify near pets',
    tone: 'neutral',
    detail: cleaned || 'Confirm species toxicity before placing within reach of cats or dogs.',
  };
}

function deriveFertilizingSummary(schedule: string): string {
  const lower = schedule.toLowerCase();
  if (lower.includes('twice a year') || lower.includes('spring and once')) {
    return 'Light seasonal feed';
  }
  if (lower.includes('quarter strength')) {
    return 'Monthly · Quarter strength';
  }
  if (lower.includes('half strength')) {
    return 'Every 4 weeks · Half strength';
  }
  if (lower.includes('every 3–4') || lower.includes('every 3-4')) {
    return 'Every 3–4 weeks (growing season)';
  }
  if (lower.includes('every 4–6') || lower.includes('every 4-6')) {
    return 'Every 4–6 weeks (active growth)';
  }
  return 'Monthly in spring & summer';
}

export function buildPlantCareQuickTips(plant: Plant, todayKey: string): PlantQuickTip[] {
  const soil = deriveSoilSummaryAndDetail(plant.soilMix, plant.wateringIntervalDays);
  const pet = classifyPetSafety(plant.petSafety);
  const humidityRange = plant.humidityRange.trim() || '45–60%';
  const wateringCueText = plant.wateringCue.trim().replace(/\.+$/, '');
  const wateringMethodText = plant.wateringMethod.trim();
  const wateringDetail = [wateringCueText ? `Check: ${wateringCueText}.` : '', wateringMethodText]
    .filter(Boolean)
    .join(' ');

  return [
    {
      id: 'light',
      label: 'Light',
      summary: formatLightLevel(plant.lightLevel),
      detail:
        plant.lightGuidance.trim() ||
        'Place in steady indoor light matching species preference.',
      tone: 'neutral',
    },
    {
      id: 'watering',
      label: 'Watering',
      summary: `Every ${plant.wateringIntervalDays} days · Last ${formatReadableDate(plant.lastWateredDate, todayKey)}`,
      detail: wateringDetail || 'Water thoroughly until excess drains from the pot.',
      monoSummary: true,
      tone: 'neutral',
    },
    {
      id: 'soil',
      label: 'Soil Mix',
      summary: soil.summary,
      detail: soil.detail,
      tone: 'neutral',
    },
    {
      id: 'humidity',
      label: 'Humidity',
      summary: humidityRange,
      detail: deriveHumidityGuidance(humidityRange),
      monoSummary: true,
      tone: 'neutral',
    },
    {
      id: 'fertilizing',
      label: 'Fertilizing',
      summary: deriveFertilizingSummary(plant.fertilizingSchedule),
      detail:
        plant.fertilizingSchedule.trim() ||
        'Feed monthly with diluted liquid houseplant fertilizer during spring and summer.',
      tone: 'neutral',
    },
    {
      id: 'pet_safety',
      label: 'Pet Safety',
      summary: pet.summary,
      detail: pet.detail,
      tone: pet.tone,
    },
  ];
}

