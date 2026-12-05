export type HealthStatus = 'healthy' | 'needs_attention' | 'critical';

export type LightLevel = 'direct' | 'bright_indirect' | 'medium' | 'low';

export type CareActionType =
  | 'watered'
  | 'misted'
  | 'fertilized'
  | 'pruned'
  | 'repotted'
  | 'diagnosed'
  | 'note';

export type WateringUrgency = 'overdue' | 'due_today' | 'upcoming' | 'scheduled';

export type ActiveView = 'collection' | 'identify' | 'schedule' | 'history';

export interface PlantDiagnosis {
  isPlantPhoto: boolean;
  commonName: string;
  botanicalName: string;
  family: string;
  confidenceLabel: string;
  healthStatus: HealthStatus;
  healthHeadline: string;
  diagnosisSummary: string;
  observedSigns: string[];
  actionPlan: string[];
  lightLevel: LightLevel;
  lightGuidance: string;
  wateringIntervalDays: number;
  wateringCue: string;
  wateringMethod: string;
  humidityRange: string;
  soilMix: string;
  fertilizingSchedule: string;
  petSafety: string;
}

export interface Plant {
  id: string;
  nickname: string;
  commonName: string;
  botanicalName: string;
  family: string;
  room: string;
  photoUrl: string;
  photoId?: string;
  healthStatus: HealthStatus;
  healthHeadline: string;
  latestDiagnosisSummary: string;
  observedSigns: string[];
  actionPlan: string[];
  lightLevel: LightLevel;
  lightGuidance: string;
  wateringIntervalDays: number;
  wateringCue: string;
  wateringMethod: string;
  humidityRange: string;
  soilMix: string;
  fertilizingSchedule: string;
  petSafety: string;
  lastWateredDate: string; // YYYY-MM-DD
  acquiredDate: string; // YYYY-MM-DD
}

export interface CareLogEntry {
  id: string;
  plantId: string;
  action: CareActionType;
  date: string; // YYYY-MM-DD
  note: string;
  photoUrl?: string;
  photoId?: string;
  healthStatus?: HealthStatus;
  createdAt: string;
}

export interface WateringStatusInfo {
  urgency: WateringUrgency;
  daysUntilDue: number;
  nextDueDate: string;
  label: string;
}

export interface PlantFilterState {
  query: string;
  room: string;
  status: 'all' | 'due' | 'attention' | 'healthy';
}
