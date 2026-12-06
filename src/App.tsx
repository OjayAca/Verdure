import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Cloud, CloudOff, LogIn, LogOut, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CollectionView } from './components/CollectionView';
import { HistoryView } from './components/HistoryView';
import { IdentifyView } from './components/IdentifyView';
import { PlantDetailModal } from './components/PlantDetailModal';
import { ScheduleView } from './components/ScheduleView';
import { TopBar } from './components/TopBar';
import { WateringAlertBanner } from './components/WateringAlertBanner';
import { useLocalWeather } from './hooks/useLocalWeather';
import { useWateringNotifications } from './hooks/useWateringNotifications';
import { auth, googleProvider } from './lib/firebase';
import {
  applyDiagnosisInCloud,
  createCareLogInCloud,
  createPlantWithLogInCloud,
  deleteCareLogInCloud,
  deletePlantInCloud,
  ensureUserProfile,
  migrateLocalJournalToCloud,
  subscribeUserJournal,
  updatePlantScheduleInCloud,
  updateReminderPrefsInCloud,
} from './lib/firestoreSync';
import type {
  ActiveView,
  CareActionType,
  CareLogEntry,
  LightLevel,
  Plant,
  PlantDiagnosis,
} from './types/plant';
import {
  applyCareLogEvent,
  buildPlantFromDiagnosis,
  diffDaysBetweenKeys,
  formatCareAction,
  toDateKey,
} from './utils/plantLogic';
import {
  loadJournalState,
  loadReminderPrefs,
  saveJournalState,
  saveReminderPrefs,
  type ReminderPrefsState,
} from './utils/storage';

export default function App() {
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const [localState, setLocalState] = useState<{ plants: Plant[]; logs: CareLogEntry[] }>(() =>
    loadJournalState(todayKey)
  );
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPrefsState>(() => loadReminderPrefs());

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudPlants, setCloudPlants] = useState<Plant[]>([]);
  const [cloudLogs, setCloudLogs] = useState<CareLogEntry[]>([]);
  const [cloudPhotos, setCloudPhotos] = useState<Record<string, string>>({});

  const localStateRef = useRef(localState);
  localStateRef.current = localState;

  const [activeView, setActiveView] = useState<ActiveView>('collection');
  const [selectedPlantId, setSelectedPlantId] = useState<string | null>(null);
  const [rediagnosePlantId, setRediagnosePlantId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string>('');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  useEffect(() => {
    saveJournalState(localState);
  }, [localState]);

  useEffect(() => {
    saveReminderPrefs(reminderPrefs);
  }, [reminderPrefs]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(''), 3800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setCloudReady(false);
        setCloudPlants([]);
        setCloudLogs([]);
        setCloudPhotos({});
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    let cancelled = false;
    let unsubscribeJournal: (() => void) | null = null;
    setCloudSyncing(true);

    async function initCloudJournal(activeUser: User) {
      try {
        const profile = await ensureUserProfile(activeUser);
        if (cancelled) return;

        setReminderPrefs({
          remindersEnabled: profile.remindersEnabled,
          reminderHour: profile.reminderHour,
        });

        if (!profile.seededDefaults && localStateRef.current.plants.length > 0) {
          await migrateLocalJournalToCloud(
            activeUser.uid,
            localStateRef.current.plants,
            localStateRef.current.logs,
            todayKey
          );
          if (cancelled) return;
        }

        unsubscribeJournal = subscribeUserJournal(activeUser.uid, {
          onPlants: (items) => {
            setCloudPlants(items);
            setCloudReady(true);
            setCloudSyncing(false);
          },
          onLogs: (items) => {
            setCloudLogs(items);
          },
          onPhotos: (map) => {
            setCloudPhotos(map);
          },
          onError: () => {
            setCloudSyncing(false);
            setToastMessage('Unable to sync with cloud right now. Please refresh or try again.');
          },
        });
      } catch {
        if (!cancelled) {
          setCloudSyncing(false);
          setToastMessage('Cloud sync setup encountered an error. Your local journal remains safe.');
        }
      }
    }

    void initCloudJournal(user);

    return () => {
      cancelled = true;
      if (unsubscribeJournal) unsubscribeJournal();
    };
  }, [authReady, user, todayKey]);

  const activePlants = useMemo(() => {
    if (!user || !cloudReady) return localState.plants;
    return cloudPlants.map((plant) => ({
      ...plant,
      photoUrl: plant.photoId && cloudPhotos[plant.photoId] ? cloudPhotos[plant.photoId] : plant.photoUrl,
    }));
  }, [user, cloudReady, localState.plants, cloudPlants, cloudPhotos]);

  const activeLogs = useMemo(() => {
    if (!user || !cloudReady) return localState.logs;
    return cloudLogs.map((entry) => ({
      ...entry,
      photoUrl: entry.photoId && cloudPhotos[entry.photoId] ? cloudPhotos[entry.photoId] : entry.photoUrl,
    }));
  }, [user, cloudReady, localState.logs, cloudLogs, cloudPhotos]);

  const selectedPlant = useMemo(
    () => activePlants.find((p) => p.id === selectedPlantId) || null,
    [activePlants, selectedPlantId]
  );

  function showToast(msg: string) {
    setToastMessage(msg);
  }

  async function handleGoogleSignIn() {
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google. Syncing your plant journal...');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        showToast('Sign-in popup closed.');
      } else {
        showToast('Could not complete Google sign-in. Allow popups for this site and try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    try {
      await signOut(auth);
      showToast('Signed out. Showing your local browser journal.');
    } catch {
      showToast('Unable to sign out right now.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleManualMigrateToCloud() {
    if (!user || localState.plants.length === 0) return;
    setCloudSyncing(true);
    try {
      await migrateLocalJournalToCloud(user.uid, localState.plants, localState.logs, todayKey);
      showToast('Synced local plants and history to your Google account.');
    } catch {
      showToast('Unable to sync local plants right now.');
    } finally {
      setCloudSyncing(false);
    }
  }

  function handleUpdateReminderPrefs(nextPrefs: ReminderPrefsState) {
    setReminderPrefs(nextPrefs);
    if (user) {
      void updateReminderPrefsInCloud(user.uid, nextPrefs).catch(() => {
        showToast('Saved reminder settings locally; cloud sync will retry later.');
      });
    }
  }

  const weatherController = useLocalWeather(activePlants, showToast);

  const notifications = useWateringNotifications({
    plants: activePlants,
    todayKey,
    remindersEnabled: reminderPrefs.remindersEnabled,
    reminderHour: reminderPrefs.reminderHour,
    intervalOverrides: weatherController.intervalOverrides,
    onUpdatePrefs: handleUpdateReminderPrefs,
    onSelectPlant: (id) => setSelectedPlantId(id),
    onNotifyToast: showToast,
  });

  function handleQuickWater(plantId: string) {
    const plant = activePlants.find((p) => p.id === plantId);
    if (!plant) return;

    const note = `Watered thoroughly (${plant.wateringCue.toLowerCase()}).`;
    const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (user) {
      const entry: CareLogEntry = {
        id: logId,
        plantId,
        action: 'watered',
        date: todayKey,
        note,
        createdAt: new Date().toISOString(),
      };
      const nextWaterDate =
        diffDaysBetweenKeys(plant.lastWateredDate, todayKey) >= 0 ? todayKey : undefined;
      void createCareLogInCloud(user.uid, entry, todayKey, nextWaterDate).catch(() => {
        showToast('Unable to save watering update to cloud.');
      });
    } else {
      setLocalState((prev) => {
        const next = applyCareLogEvent(
          prev.plants,
          prev.logs,
          { plantId, action: 'watered', date: todayKey, note },
          () => logId
        );
        return { plants: next.plants, logs: next.logs };
      });
    }
    showToast(`Marked ${plant.commonName} watered.`);
  }

  function handleLogCare(
    plantId: string,
    action: CareActionType,
    note: string,
    date = todayKey,
    photoUrl?: string
  ) {
    const plant = activePlants.find((p) => p.id === plantId);
    const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (user) {
      const preview = applyCareLogEvent(
        activePlants,
        activeLogs,
        { plantId, action, date, note, photoUrl },
        () => logId
      );
      const nextWaterDate =
        action === 'watered' && plant && diffDaysBetweenKeys(plant.lastWateredDate, date) >= 0
          ? date
          : undefined;
      void createCareLogInCloud(user.uid, preview.createdEntry, todayKey, nextWaterDate).catch(() => {
        showToast('Unable to save journal entry to cloud.');
      });
    } else {
      setLocalState((prev) => {
        const next = applyCareLogEvent(
          prev.plants,
          prev.logs,
          { plantId, action, date, note, photoUrl },
          () => logId
        );
        return { plants: next.plants, logs: next.logs };
      });
    }

    if (plant) {
      showToast(`Logged ${formatCareAction(action).toLowerCase()} for ${plant.commonName}.`);
    }
  }

  function handleUpdateSchedule(
    plantId: string,
    updates: {
      nickname: string;
      room: string;
      lightLevel: LightLevel;
      wateringIntervalDays: number;
      wateringCue: string;
    }
  ) {
    if (user) {
      void updatePlantScheduleInCloud(user.uid, plantId, updates).catch(() => {
        showToast('Unable to update care schedule in cloud.');
      });
    } else {
      setLocalState((prev) => ({
        ...prev,
        plants: prev.plants.map((plant) =>
          plant.id === plantId
            ? {
                ...plant,
                nickname: updates.nickname,
                room: updates.room,
                lightLevel: updates.lightLevel,
                wateringIntervalDays: updates.wateringIntervalDays,
                wateringCue: updates.wateringCue,
              }
            : plant
        ),
      }));
    }
    showToast('Care schedule saved.');
  }

  function handleAddManualPlant(input: {
    commonName: string;
    botanicalName: string;
    nickname: string;
    room: string;
    lightLevel: LightLevel;
    wateringIntervalDays: number;
    wateringCue: string;
    photoUrl?: string;
  }) {
    const id = `plant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newPlant: Plant = {
      id,
      nickname: input.nickname,
      commonName: input.commonName,
      botanicalName: input.botanicalName,
      family: 'Indoor Specimen',
      room: input.room,
      photoUrl: input.photoUrl || '',
      healthStatus: 'healthy',
      healthHeadline: 'Added to care journal',
      latestDiagnosisSummary:
        'Manually recorded specimen. Upload a leaf or pot photo anytime to run a visual health diagnosis.',
      observedSigns: ['Added manually — upload a photo for visual diagnostics'],
      actionPlan: [
        `Water roughly every ${input.wateringIntervalDays} days once ${input.wateringCue.toLowerCase()}.`,
        'Monitor new growth and leaf edges over the next two weeks.',
      ],
      lightLevel: input.lightLevel,
      lightGuidance: 'Place in steady indirect light matching species preference.',
      wateringIntervalDays: input.wateringIntervalDays,
      wateringCue: input.wateringCue,
      wateringMethod: 'Water thoroughly until excess drains from the pot.',
      humidityRange: '45–60%',
      soilMix: 'Well-draining indoor potting mix',
      fertilizingSchedule: 'Monthly during spring and summer',
      petSafety: 'Verify species toxicity if pets have access.',
      lastWateredDate: todayKey,
      acquiredDate: todayKey,
    };

    const initialLog: CareLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      plantId: id,
      action: 'note',
      date: todayKey,
      note: `Added ${newPlant.commonName} to ${newPlant.room} (${newPlant.wateringIntervalDays}-day watering rhythm).`,
      photoUrl: input.photoUrl || undefined,
      createdAt: new Date().toISOString(),
    };

    if (user) {
      void createPlantWithLogInCloud(user.uid, newPlant, initialLog, todayKey).catch(() => {
        showToast('Unable to save new plant to cloud.');
      });
    } else {
      setLocalState((prev) => ({
        plants: [newPlant, ...prev.plants],
        logs: [initialLog, ...prev.logs],
      }));
    }
    showToast(`Added ${newPlant.commonName} to ${newPlant.room}.`);
  }

  function handleSaveNewPlantFromDiagnosis(
    diagnosis: PlantDiagnosis,
    options: { nickname: string; room: string; photoUrl: string }
  ): { ok: true; plantId: string } | { ok: false; error: string } {
    const built = buildPlantFromDiagnosis(diagnosis, {
      ...options,
      todayKey,
    });
    if (!built.ok) {
      return built;
    }

    if (user) {
      void createPlantWithLogInCloud(user.uid, built.plant, built.initialLog, todayKey).catch(() => {
        showToast('Unable to save scanned plant to cloud.');
      });
    } else {
      setLocalState((prev) => ({
        plants: [built.plant, ...prev.plants],
        logs: [built.initialLog, ...prev.logs],
      }));
    }

    showToast(`Saved ${built.plant.commonName} to your collection.`);
    return { ok: true, plantId: built.plant.id };
  }

  function handleAttachDiagnosisToExisting(
    plantId: string,
    diagnosis: PlantDiagnosis,
    photoUrl: string
  ) {
    const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const note = `${diagnosis.healthHeadline}. ${diagnosis.diagnosisSummary}`;

    if (user) {
      const logEntry: CareLogEntry = {
        id: logId,
        plantId,
        action: 'diagnosed',
        date: todayKey,
        note,
        photoUrl: photoUrl || undefined,
        healthStatus: diagnosis.healthStatus,
        createdAt: new Date().toISOString(),
      };
      void applyDiagnosisInCloud(
        user.uid,
        plantId,
        {
          healthStatus: diagnosis.healthStatus,
          healthHeadline: diagnosis.healthHeadline,
          latestDiagnosisSummary: diagnosis.diagnosisSummary,
          observedSigns: diagnosis.observedSigns,
          actionPlan: diagnosis.actionPlan,
          wateringIntervalDays: diagnosis.wateringIntervalDays,
          lightLevel: diagnosis.lightLevel,
          lightGuidance: diagnosis.lightGuidance,
          photoUrl: photoUrl || undefined,
        },
        logEntry,
        todayKey
      ).catch(() => {
        showToast('Unable to save diagnosis scan to cloud.');
      });
    } else {
      setLocalState((prev) => {
        const next = applyCareLogEvent(
          prev.plants,
          prev.logs,
          {
            plantId,
            action: 'diagnosed',
            date: todayKey,
            note,
            photoUrl: photoUrl || undefined,
            healthStatus: diagnosis.healthStatus,
            healthHeadline: diagnosis.healthHeadline,
            diagnosisSummary: diagnosis.diagnosisSummary,
            observedSigns: diagnosis.observedSigns,
            actionPlan: diagnosis.actionPlan,
            wateringIntervalDays: diagnosis.wateringIntervalDays,
            lightLevel: diagnosis.lightLevel,
            lightGuidance: diagnosis.lightGuidance,
          },
          () => logId
        );
        return { plants: next.plants, logs: next.logs };
      });
    }
    showToast('Health scan saved to plant history.');
  }

  function handleDeletePlant(plantId: string) {
    const target = activePlants.find((p) => p.id === plantId);
    if (user) {
      const relatedLogIds = activeLogs.filter((l) => l.plantId === plantId).map((l) => l.id);
      void deletePlantInCloud(user.uid, plantId, relatedLogIds).catch(() => {
        showToast('Unable to remove plant from cloud.');
      });
    } else {
      setLocalState((prev) => ({
        plants: prev.plants.filter((p) => p.id !== plantId),
        logs: prev.logs.filter((l) => l.plantId !== plantId),
      }));
    }
    if (target) {
      showToast(`Removed ${target.commonName} from your collection.`);
    }
  }

  function handleDeleteLog(logId: string) {
    if (user) {
      void deleteCareLogInCloud(user.uid, logId).catch(() => {
        showToast('Unable to delete journal entry from cloud.');
      });
    } else {
      setLocalState((prev) => ({
        ...prev,
        logs: prev.logs.filter((entry) => entry.id !== logId),
      }));
    }
    showToast('Journal entry deleted.');
  }

  function handleOpenIdentify(targetPlantId: string | null = null) {
    setSelectedPlantId(null);
    setRediagnosePlantId(targetPlantId);
    setActiveView('identify');
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9F7] text-[#141A16]">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <TopBar
        activeView={activeView}
        onNavigate={(view) => {
          if (view !== 'identify') setRediagnosePlantId(null);
          setActiveView(view);
        }}
        onScanPlant={() => handleOpenIdentify(null)}
      />

      <main className="flex-1 max-w-[1240px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Quiet Account & Cloud Sync Strip (kept inside main to preserve strict 3-zone header) */}
        <section
          aria-label="Account and cloud sync"
          className="mb-6 pb-3.5 border-b border-[#E2E6DF] flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          {user ? (
            <>
              <div className="flex items-center gap-2 text-[#37423B]">
                <Cloud className="w-3.5 h-3.5 text-[#1F4E3D] shrink-0" aria-hidden="true" />
                <span>
                  {cloudSyncing
                    ? 'Syncing plant journal...'
                    : `Cloud sync active for ${user.displayName || user.email || 'Google account'}`}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                {cloudReady && cloudPlants.length === 0 && localState.plants.length > 0 && (
                  <button
                    type="button"
                    onClick={handleManualMigrateToCloud}
                    disabled={cloudSyncing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-md transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sync Local Plants</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium text-[#525E56] hover:text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#141A16] rounded-md transition-colors cursor-pointer disabled:opacity-60"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[#525E56]">
                <CloudOff className="w-3.5 h-3.5 text-[#7A877E] shrink-0" aria-hidden="true" />
                <span>Local browser journal · Sign in with Google to sync across devices</span>
              </div>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#1F4E3D] hover:text-[#1F4E3D] rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
                <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </>
          )}
        </section>

        {/* Active Watering Alerts Banner (surfaces when reminders are enabled and plants are due) */}
        <WateringAlertBanner
          alerts={notifications.activeBannerAlerts}
          onQuickWater={handleQuickWater}
          onSelectPlant={(id) => setSelectedPlantId(id)}
          onSnoozePlant={notifications.snoozePlantToday}
          onSnoozeAll={notifications.snoozeAllToday}
        />

        {activeView === 'collection' && (
          <CollectionView
            plants={activePlants}
            todayKey={todayKey}
            remindersEnabled={reminderPrefs.remindersEnabled}
            weatherController={weatherController}
            onEnableReminders={() => void notifications.enableReminders()}
            onOpenSchedule={() => setActiveView('schedule')}
            onSelectPlant={(id) => setSelectedPlantId(id)}
            onQuickWater={handleQuickWater}
            onOpenIdentify={() => handleOpenIdentify(null)}
            onAddManualPlant={handleAddManualPlant}
          />
        )}

        {activeView === 'identify' && (
          <IdentifyView
            plants={activePlants}
            initialTargetPlantId={rediagnosePlantId}
            onSaveNewPlant={handleSaveNewPlantFromDiagnosis}
            onAttachDiagnosisToExisting={handleAttachDiagnosisToExisting}
            onGoToCollection={() => {
              setRediagnosePlantId(null);
              setActiveView('collection');
            }}
          />
        )}

        {activeView === 'schedule' && (
          <ScheduleView
            plants={activePlants}
            todayKey={todayKey}
            reminderHour={reminderPrefs.reminderHour}
            remindersEnabled={reminderPrefs.remindersEnabled}
            notifications={notifications}
            weatherController={weatherController}
            onUpdateReminderPrefs={handleUpdateReminderPrefs}
            onNotifyUser={showToast}
            onQuickWater={handleQuickWater}
            onSelectPlant={(id) => setSelectedPlantId(id)}
          />
        )}

        {activeView === 'history' && (
          <HistoryView
            plants={activePlants}
            logs={activeLogs}
            todayKey={todayKey}
            onAddLog={(input) =>
              handleLogCare(input.plantId, input.action, input.note, input.date, input.photoUrl)
            }
            onDeleteLog={handleDeleteLog}
            onSelectPlant={(id) => setSelectedPlantId(id)}
          />
        )}
      </main>

      <footer className="border-t border-[#E2E6DF] mt-12">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6C7870]">
          <span>Verdure Botanical Care Journal</span>
          <span>
            {user ? 'Synced with your Google account' : 'Saved locally in this browser'}
          </span>
        </div>
      </footer>

      <PlantDetailModal
        plant={selectedPlant}
        logs={activeLogs}
        todayKey={todayKey}
        weatherAdjustment={
          selectedPlant && weatherController.prefs.autoAdjustEnabled
            ? weatherController.adjustmentsByPlantId[selectedPlant.id] || null
            : null
        }
        onClose={() => setSelectedPlantId(null)}
        onLogCare={(plantId, action, note, photoUrl) =>
          handleLogCare(plantId, action, note, todayKey, photoUrl)
        }
        onUpdateSchedule={handleUpdateSchedule}
        onRediagnose={(plantId) => handleOpenIdentify(plantId)}
        onDeletePlant={handleDeletePlant}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 bg-[#141A16] text-white text-sm font-medium rounded-lg shadow-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
