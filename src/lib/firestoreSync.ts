import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { CareLogEntry, LightLevel, Plant } from '../types/plant';
import { compressDataUrlToThumbnail } from '../utils/imageUtils';
import { clampWateringDays } from '../utils/plantLogic';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface UserReminderPrefs {
  remindersEnabled: boolean;
  reminderHour: number;
  seededDefaults: boolean;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  if (cleaned && VALID_ID_RE.test(cleaned)) return cleaned;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function truncateStr(val: string | undefined, max: number, fallback = ''): string {
  const cleaned = (val ?? '').trim();
  if (!cleaned) return fallback.slice(0, max);
  return cleaned.slice(0, max);
}

function sanitizeBoundedList(list: string[] | undefined, maxItems = 8): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => String(item ?? '').trim().slice(0, 280))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeDateKey(val: string | undefined, fallback: string): string {
  if (val && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(val)) return val;
  return fallback;
}

function timestampToIso(ts: unknown): string {
  if (ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string' && ts) return ts;
  return new Date().toISOString();
}

export async function ensureUserProfile(user: User): Promise<UserReminderPrefs> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        remindersEnabled: Boolean(data.remindersEnabled),
        reminderHour: typeof data.reminderHour === 'number' ? data.reminderHour : 9,
        seededDefaults: Boolean(data.seededDefaults),
      };
    }
    await setDoc(ref, {
      uid: user.uid,
      displayName: truncateStr(user.displayName || 'Plant Keeper', 120, 'Plant Keeper'),
      remindersEnabled: false,
      reminderHour: 9,
      seededDefaults: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { remindersEnabled: false, reminderHour: 9, seededDefaults: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateReminderPrefsInCloud(
  uid: string,
  prefs: { remindersEnabled: boolean; reminderHour: number }
): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      remindersEnabled: Boolean(prefs.remindersEnabled),
      reminderHour: Math.min(23, Math.max(0, Math.round(prefs.reminderHour))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

async function preparePhotoForCloud(
  uid: string,
  rawPhotoUrl: string | undefined
): Promise<{ photoUrl: string; photoId: string }> {
  const src = (rawPhotoUrl || '').trim();
  if (!src) return { photoUrl: '', photoId: '' };
  if (!src.startsWith('data:')) {
    return { photoUrl: src.slice(0, 512), photoId: '' };
  }

  const photoId = sanitizeId(`photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, 'photo');
  const compressed = await compressDataUrlToThumbnail(src);
  const photoPath = `users/${uid}/photos/${photoId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'photos', photoId), {
      ownerId: uid,
      mimeType: compressed.mimeType,
      dataUrl: compressed.dataUrl.slice(0, 140000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, photoPath);
  }
  return { photoUrl: '', photoId };
}

function buildPlantFirestorePayload(
  uid: string,
  plant: Plant,
  photoUrl: string,
  photoId: string,
  todayKey: string
) {
  return {
    ownerId: uid,
    nickname: truncateStr(plant.nickname || plant.commonName, 100, 'Houseplant'),
    commonName: truncateStr(plant.commonName, 100, 'Houseplant'),
    botanicalName: truncateStr(plant.botanicalName || plant.commonName, 120, 'Indoor specimen'),
    family: truncateStr(plant.family, 80, 'Indoor Specimen'),
    room: truncateStr(plant.room, 60, 'Living Room'),
    photoUrl: truncateStr(photoUrl, 512, ''),
    photoId: photoId && VALID_ID_RE.test(photoId) ? photoId.slice(0, 128) : '',
    healthStatus: ['healthy', 'needs_attention', 'critical'].includes(plant.healthStatus)
      ? plant.healthStatus
      : 'healthy',
    healthHeadline: truncateStr(plant.healthHeadline, 200, 'Care journal specimen'),
    latestDiagnosisSummary: truncateStr(plant.latestDiagnosisSummary, 1200, ''),
    observedSigns: sanitizeBoundedList(plant.observedSigns, 8),
    actionPlan: sanitizeBoundedList(plant.actionPlan, 8),
    lightLevel: ['direct', 'bright_indirect', 'medium', 'low'].includes(plant.lightLevel)
      ? plant.lightLevel
      : 'bright_indirect',
    lightGuidance: truncateStr(plant.lightGuidance, 400, ''),
    wateringIntervalDays: clampWateringDays(plant.wateringIntervalDays),
    wateringCue: truncateStr(plant.wateringCue, 240, 'Top 2 inches dry'),
    wateringMethod: truncateStr(plant.wateringMethod, 400, 'Water thoroughly until draining.'),
    humidityRange: truncateStr(plant.humidityRange, 40, '45-60%'),
    soilMix: truncateStr(plant.soilMix, 240, 'Well-draining indoor potting mix'),
    fertilizingSchedule: truncateStr(plant.fertilizingSchedule, 240, 'Monthly in spring/summer'),
    petSafety: truncateStr(plant.petSafety, 240, 'Check species toxicity near pets.'),
    lastWateredDate: sanitizeDateKey(plant.lastWateredDate, todayKey),
    acquiredDate: sanitizeDateKey(plant.acquiredDate, todayKey),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildLogFirestorePayload(
  uid: string,
  entry: CareLogEntry,
  photoUrl: string,
  photoId: string,
  todayKey: string
) {
  const validAction = [
    'watered',
    'misted',
    'fertilized',
    'pruned',
    'repotted',
    'diagnosed',
    'note',
  ].includes(entry.action)
    ? entry.action
    : 'note';

  const validHealth =
    entry.healthStatus && ['healthy', 'needs_attention', 'critical'].includes(entry.healthStatus)
      ? entry.healthStatus
      : '';

  return {
    ownerId: uid,
    plantId: sanitizeId(entry.plantId, 'plant'),
    action: validAction,
    date: sanitizeDateKey(entry.date, todayKey),
    note: truncateStr(entry.note, 1000, ''),
    photoUrl: truncateStr(photoUrl, 512, ''),
    photoId: photoId && VALID_ID_RE.test(photoId) ? photoId.slice(0, 128) : '',
    healthStatus: validHealth,
    createdAt: serverTimestamp(),
  };
}

export async function migrateLocalJournalToCloud(
  uid: string,
  plants: Plant[],
  logs: CareLogEntry[],
  todayKey: string
): Promise<void> {
  const batchPath = `users/${uid}/plants`;
  try {
    const batch = writeBatch(db);
    const validPlantIds = new Set<string>();

    // Cap initial migration to 10 plants + 25 recent logs for quota efficiency
    for (const plant of plants.slice(0, 10)) {
      const plantId = sanitizeId(plant.id, 'plant');
      validPlantIds.add(plantId);
      const { photoUrl, photoId } = await preparePhotoForCloud(uid, plant.photoUrl);
      batch.set(
        doc(db, 'users', uid, 'plants', plantId),
        buildPlantFirestorePayload(uid, plant, photoUrl, photoId, todayKey)
      );
    }

    for (const entry of logs.slice(0, 25)) {
      const plantId = sanitizeId(entry.plantId, 'plant');
      if (!validPlantIds.has(plantId)) continue;
      const logId = sanitizeId(entry.id, 'log');
      const { photoUrl, photoId } = await preparePhotoForCloud(uid, entry.photoUrl);
      batch.set(
        doc(db, 'users', uid, 'careLogs', logId),
        buildLogFirestorePayload(uid, { ...entry, plantId }, photoUrl, photoId, todayKey)
      );
    }

    batch.update(doc(db, 'users', uid), {
      seededDefaults: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, batchPath);
  }
}

export async function createPlantWithLogInCloud(
  uid: string,
  plant: Plant,
  initialLog: CareLogEntry,
  todayKey: string
): Promise<void> {
  const plantId = sanitizeId(plant.id, 'plant');
  const logId = sanitizeId(initialLog.id, 'log');
  const path = `users/${uid}/plants/${plantId}`;
  try {
    const { photoUrl, photoId } = await preparePhotoForCloud(uid, plant.photoUrl);
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'users', uid, 'plants', plantId),
      buildPlantFirestorePayload(uid, { ...plant, id: plantId }, photoUrl, photoId, todayKey)
    );
    batch.set(
      doc(db, 'users', uid, 'careLogs', logId),
      buildLogFirestorePayload(uid, { ...initialLog, id: logId, plantId }, photoUrl, photoId, todayKey)
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createCareLogInCloud(
  uid: string,
  entry: CareLogEntry,
  todayKey: string,
  updateLastWatered?: string
): Promise<void> {
  const logId = sanitizeId(entry.id, 'log');
  const plantId = sanitizeId(entry.plantId, 'plant');
  const path = `users/${uid}/careLogs/${logId}`;
  try {
    const { photoUrl, photoId } = await preparePhotoForCloud(uid, entry.photoUrl);
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'users', uid, 'careLogs', logId),
      buildLogFirestorePayload(uid, { ...entry, id: logId, plantId }, photoUrl, photoId, todayKey)
    );
    if (updateLastWatered) {
      batch.update(doc(db, 'users', uid, 'plants', plantId), {
        lastWateredDate: sanitizeDateKey(updateLastWatered, todayKey),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePlantScheduleInCloud(
  uid: string,
  plantId: string,
  updates: {
    nickname: string;
    room: string;
    lightLevel: LightLevel;
    wateringIntervalDays: number;
    wateringCue: string;
  }
): Promise<void> {
  const safeId = sanitizeId(plantId, 'plant');
  const path = `users/${uid}/plants/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'plants', safeId), {
      nickname: truncateStr(updates.nickname, 100, 'Houseplant'),
      room: truncateStr(updates.room, 60, 'Living Room'),
      lightLevel: updates.lightLevel,
      wateringIntervalDays: clampWateringDays(updates.wateringIntervalDays),
      wateringCue: truncateStr(updates.wateringCue, 240, 'Top 2 inches dry'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function applyDiagnosisInCloud(
  uid: string,
  plantId: string,
  diagnosisUpdate: {
    healthStatus: Plant['healthStatus'];
    healthHeadline: string;
    latestDiagnosisSummary: string;
    observedSigns: string[];
    actionPlan: string[];
    wateringIntervalDays: number;
    lightLevel: LightLevel;
    lightGuidance: string;
    photoUrl?: string;
  },
  logEntry: CareLogEntry,
  todayKey: string
): Promise<void> {
  const safePlantId = sanitizeId(plantId, 'plant');
  const safeLogId = sanitizeId(logEntry.id, 'log');
  const path = `users/${uid}/plants/${safePlantId}`;
  try {
    const { photoUrl, photoId } = await preparePhotoForCloud(uid, diagnosisUpdate.photoUrl);
    const batch = writeBatch(db);
    const plantPatch: Record<string, unknown> = {
      healthStatus: diagnosisUpdate.healthStatus,
      healthHeadline: truncateStr(diagnosisUpdate.healthHeadline, 200, 'Health scan completed'),
      latestDiagnosisSummary: truncateStr(diagnosisUpdate.latestDiagnosisSummary, 1200, ''),
      observedSigns: sanitizeBoundedList(diagnosisUpdate.observedSigns, 8),
      actionPlan: sanitizeBoundedList(diagnosisUpdate.actionPlan, 8),
      wateringIntervalDays: clampWateringDays(diagnosisUpdate.wateringIntervalDays),
      lightLevel: diagnosisUpdate.lightLevel,
      lightGuidance: truncateStr(diagnosisUpdate.lightGuidance, 400, ''),
      updatedAt: serverTimestamp(),
    };
    if (photoUrl || photoId) {
      plantPatch.photoUrl = photoUrl;
      plantPatch.photoId = photoId;
    }
    batch.update(doc(db, 'users', uid, 'plants', safePlantId), plantPatch);
    batch.set(
      doc(db, 'users', uid, 'careLogs', safeLogId),
      buildLogFirestorePayload(
        uid,
        { ...logEntry, id: safeLogId, plantId: safePlantId },
        photoUrl,
        photoId,
        todayKey
      )
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePlantInCloud(
  uid: string,
  plantId: string,
  relatedLogIds: string[]
): Promise<void> {
  const safePlantId = sanitizeId(plantId, 'plant');
  const path = `users/${uid}/plants/${safePlantId}`;
  try {
    const batch = writeBatch(db);
    for (const logId of relatedLogIds.slice(0, 100)) {
      batch.delete(doc(db, 'users', uid, 'careLogs', sanitizeId(logId, 'log')));
    }
    batch.delete(doc(db, 'users', uid, 'plants', safePlantId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCareLogInCloud(uid: string, logId: string): Promise<void> {
  const safeId = sanitizeId(logId, 'log');
  const path = `users/${uid}/careLogs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'careLogs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserJournal(
  uid: string,
  handlers: {
    onPlants: (plants: Plant[]) => void;
    onLogs: (logs: CareLogEntry[]) => void;
    onPhotos: (photosById: Record<string, string>) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const plantsPath = `users/${uid}/plants`;
  const logsPath = `users/${uid}/careLogs`;
  const photosPath = `users/${uid}/photos`;

  const unsubPlants = onSnapshot(
    query(collection(db, 'users', uid, 'plants'), where('ownerId', '==', uid), limit(100)),
    (snapshot) => {
      const items: Plant[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          nickname: String(data.nickname || data.commonName || 'Houseplant'),
          commonName: String(data.commonName || 'Houseplant'),
          botanicalName: String(data.botanicalName || ''),
          family: String(data.family || 'Indoor Specimen'),
          room: String(data.room || 'Living Room'),
          photoUrl: String(data.photoUrl || ''),
          photoId: typeof data.photoId === 'string' && data.photoId ? data.photoId : undefined,
          healthStatus: (data.healthStatus as Plant['healthStatus']) || 'healthy',
          healthHeadline: String(data.healthHeadline || ''),
          latestDiagnosisSummary: String(data.latestDiagnosisSummary || ''),
          observedSigns: Array.isArray(data.observedSigns) ? data.observedSigns.map(String) : [],
          actionPlan: Array.isArray(data.actionPlan) ? data.actionPlan.map(String) : [],
          lightLevel: (data.lightLevel as LightLevel) || 'bright_indirect',
          lightGuidance: String(data.lightGuidance || ''),
          wateringIntervalDays: Number(data.wateringIntervalDays) || 7,
          wateringCue: String(data.wateringCue || 'Top 2 inches dry'),
          wateringMethod: String(data.wateringMethod || ''),
          humidityRange: String(data.humidityRange || '45–60%'),
          soilMix: String(data.soilMix || ''),
          fertilizingSchedule: String(data.fertilizingSchedule || ''),
          petSafety: String(data.petSafety || ''),
          lastWateredDate: String(data.lastWateredDate || ''),
          acquiredDate: String(data.acquiredDate || ''),
        };
      });
      handlers.onPlants(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, plantsPath);
      } catch (wrapped) {
        handlers.onError(wrapped as Error);
      }
    }
  );

  const unsubLogs = onSnapshot(
    query(collection(db, 'users', uid, 'careLogs'), where('ownerId', '==', uid), limit(250)),
    (snapshot) => {
      const items: CareLogEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          plantId: String(data.plantId || ''),
          action: (data.action as CareLogEntry['action']) || 'note',
          date: String(data.date || ''),
          note: String(data.note || ''),
          photoUrl: typeof data.photoUrl === 'string' && data.photoUrl ? data.photoUrl : undefined,
          photoId: typeof data.photoId === 'string' && data.photoId ? data.photoId : undefined,
          healthStatus:
            typeof data.healthStatus === 'string' && data.healthStatus
              ? (data.healthStatus as CareLogEntry['healthStatus'])
              : undefined,
          createdAt: timestampToIso(data.createdAt),
        };
      });
      items.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
      handlers.onLogs(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, logsPath);
      } catch (wrapped) {
        handlers.onError(wrapped as Error);
      }
    }
  );

  const unsubPhotos = onSnapshot(
    query(collection(db, 'users', uid, 'photos'), where('ownerId', '==', uid), limit(150)),
    (snapshot) => {
      const map: Record<string, string> = {};
      for (const d of snapshot.docs) {
        const data = d.data();
        if (typeof data.dataUrl === 'string' && data.dataUrl) {
          map[d.id] = data.dataUrl;
        }
      }
      handlers.onPhotos(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, photosPath);
      } catch (wrapped) {
        handlers.onError(wrapped as Error);
      }
    }
  );

  return () => {
    unsubPlants();
    unsubLogs();
    unsubPhotos();
  };
}
