import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Droplets,
  ImagePlus,
  Leaf,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { CareActionType, CareLogEntry, LightLevel, Plant } from '../types/plant';
import { compressImageFile } from '../utils/imageUtils';
import {
  clampWateringDays,
  formatCareAction,
  formatHealthStatus,
  formatReadableDate,
  getWateringStatus,
} from '../utils/plantLogic';
import type { PlantWeatherAdjustment } from '../utils/weatherLogic';
import { PlantCareQuickTips } from './PlantCareQuickTips';
import { PlantImage } from './PlantImage';
import { PlantPhotoGallery } from './PlantPhotoGallery';

interface PlantDetailModalProps {
  plant: Plant | null;
  logs: CareLogEntry[];
  todayKey: string;
  weatherAdjustment?: PlantWeatherAdjustment | null;
  onClose: () => void;
  onLogCare: (plantId: string, action: CareActionType, note: string, photoUrl?: string) => void;
  onUpdateSchedule: (
    plantId: string,
    updates: {
      nickname: string;
      room: string;
      lightLevel: LightLevel;
      wateringIntervalDays: number;
      wateringCue: string;
    }
  ) => void;
  onRediagnose: (plantId: string) => void;
  onDeletePlant: (plantId: string) => void;
}

const QUICK_ACTIONS: { action: CareActionType; label: string }[] = [
  { action: 'watered', label: 'Watered' },
  { action: 'misted', label: 'Misted' },
  { action: 'fertilized', label: 'Fertilized' },
  { action: 'pruned', label: 'Pruned' },
  { action: 'repotted', label: 'Repotted' },
];

export function PlantDetailModal({
  plant,
  logs,
  todayKey,
  weatherAdjustment,
  onClose,
  onLogCare,
  onUpdateSchedule,
  onRediagnose,
  onDeletePlant,
}: PlantDetailModalProps) {
  const [nickname, setNickname] = useState('');
  const [room, setRoom] = useState('');
  const [lightLevel, setLightLevel] = useState<LightLevel>('bright_indirect');
  const [intervalDays, setIntervalDays] = useState('7');
  const [wateringCue, setWateringCue] = useState('');
  const [scheduleSaved, setScheduleSaved] = useState(false);

  const notePhotoInputRef = useRef<HTMLInputElement>(null);
  const [noteAction, setNoteAction] = useState<CareActionType>('note');
  const [noteText, setNoteText] = useState('');
  const [notePhotoUrl, setNotePhotoUrl] = useState('');
  const [noteError, setNoteError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  useEffect(() => {
    if (!plant) return;
    setNickname(plant.nickname);
    setRoom(plant.room);
    setLightLevel(plant.lightLevel);
    setIntervalDays(String(plant.wateringIntervalDays));
    setWateringCue(plant.wateringCue);
    setScheduleSaved(false);
    setNoteText('');
    setNotePhotoUrl('');
    if (notePhotoInputRef.current) notePhotoInputRef.current.value = '';
    setNoteError('');
    setConfirmDelete(false);
    setIsLightboxOpen(false);
  }, [plant]);

  useEffect(() => {
    if (!plant) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isLightboxOpen) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [plant, isLightboxOpen, onClose]);

  if (!plant) return null;

  const plantLogs = logs.filter((entry) => entry.plantId === plant.id);
  const overrideInterval =
    weatherAdjustment && weatherAdjustment.deltaDays !== 0
      ? weatherAdjustment.adjustedIntervalDays
      : undefined;
  const watering = getWateringStatus(plant, todayKey, overrideInterval);
  const healthColor =
    plant.healthStatus === 'healthy'
      ? 'text-[#15803D]'
      : plant.healthStatus === 'needs_attention'
      ? 'text-[#B45309]'
      : 'text-[#B91C1C]';

  function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!plant) return;
    const clamped = clampWateringDays(Number(intervalDays));
    onUpdateSchedule(plant.id, {
      nickname: nickname.trim() || plant.commonName,
      room: room.trim() || plant.room,
      lightLevel,
      wateringIntervalDays: clamped,
      wateringCue: wateringCue.trim() || plant.wateringCue,
    });
    setIntervalDays(String(clamped));
    setScheduleSaved(true);
  }

  async function handleNotePhotoSelected(file: File | undefined) {
    if (!file) return;
    try {
      const processed = await compressImageFile(file, {
        maxEdge: 640,
        quality: 0.78,
        maxDataUrlChars: 128000,
      });
      setNotePhotoUrl(processed.dataUrl);
      setNoteError('');
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Unable to load that photo.');
    }
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!plant) return;
    if (!noteText.trim()) {
      setNoteError('Enter a brief observation or care note before saving.');
      return;
    }
    onLogCare(plant.id, noteAction, noteText.trim(), notePhotoUrl || undefined);
    setNoteText('');
    setNotePhotoUrl('');
    if (notePhotoInputRef.current) notePhotoInputRef.current.value = '';
    setNoteError('');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141A16]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plant-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-[#F8F9F7] h-full overflow-y-auto border-l border-[#E2E6DF] flex flex-col">
        {/* Sticky Drawer Header */}
        <div className="sticky top-0 z-10 bg-[#F8F9F7]/95 backdrop-blur-sm px-6 py-4 border-b border-[#E2E6DF] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="plant-detail-title"
              className="font-display text-2xl font-semibold text-[#141A16] truncate"
            >
              {plant.commonName}
            </h2>
            <p className="text-xs italic text-[#525E56] truncate">
              {plant.botanicalName} · {plant.family}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plant details"
            className="p-2 text-[#525E56] hover:text-[#141A16] hover:bg-[#ECEFE9] rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-8 flex-1">
          {/* Hero Photo & Primary Status */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
            <div className="sm:col-span-5 aspect-[4/3] rounded-xl overflow-hidden bg-[#ECEFE9] border border-[#E2E6DF]">
              <PlantImage
                src={plant.photoUrl}
                alt={`${plant.commonName} in ${plant.room}`}
                title={plant.commonName}
              />
            </div>

            <div className="sm:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className={`inline-flex items-center gap-1.5 font-semibold ${healthColor}`}>
                  {plant.healthStatus === 'healthy' ? (
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{formatHealthStatus(plant.healthStatus)}</span>
                </span>
                <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                <span className="font-medium text-[#141A16] tabular-nums">{watering.label}</span>
              </div>

              <p className="text-sm font-medium text-[#141A16]">{plant.healthHeadline}</p>
              <p className="text-sm text-[#525E56] leading-relaxed">
                {plant.latestDiagnosisSummary}
              </p>
              {weatherAdjustment && weatherAdjustment.deltaDays !== 0 && (
                <p className="text-xs font-medium text-[#B45309] bg-[#FDF9F1] border border-[#EFE1C6] rounded-lg px-3 py-2">
                  Weather-adjusted cadence: every {weatherAdjustment.adjustedIntervalDays} days (base{' '}
                  {weatherAdjustment.baseIntervalDays}d) — {weatherAdjustment.reason}.
                </p>
              )}

              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onRediagnose(plant.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Re-diagnose with Photo</span>
                </button>
              </div>
            </div>
          </div>

          {/* 1-Click Care Actions */}
          <section aria-label="Quick care actions" className="pt-6 border-t border-[#E2E6DF]">
            <h3 className="text-xs font-semibold text-[#525E56] tracking-wide mb-3">
              Quick Care Log
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {QUICK_ACTIONS.map(({ action, label }) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => onLogCare(plant.id, action, '')}
                  aria-label={`Log ${label}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#1F4E3D] hover:text-[#1F4E3D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {action === 'watered' && <Droplets className="w-3.5 h-3.5" aria-hidden="true" />}
                  {action === 'pruned' && <Scissors className="w-3.5 h-3.5" aria-hidden="true" />}
                  {action === 'fertilized' && <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />}
                  {(action === 'misted' || action === 'repotted') && (
                    <Leaf className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Care Prescription & Diagnostics */}
          <section className="pt-6 border-t border-[#E2E6DF] grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-semibold text-[#525E56] tracking-wide mb-2.5">
                Observed Signs
              </h3>
              <ul className="space-y-1.5 text-sm text-[#2A332D] list-disc pl-4">
                {plant.observedSigns.map((sign, idx) => (
                  <li key={idx}>{sign}</li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#525E56] tracking-wide mb-2.5">
                Care Action Plan
              </h3>
              <ol className="space-y-1.5 text-sm text-[#2A332D] list-decimal pl-4">
                {plant.actionPlan.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          </section>

          {/* Plant Care Quick-Tips Cards */}
          <PlantCareQuickTips plant={plant} todayKey={todayKey} />

          {/* Editable Schedule Settings */}
          <section className="pt-6 border-t border-[#E2E6DF]">
            <h3 className="font-display text-lg font-semibold text-[#141A16] mb-3">
              Adjust Care Schedule
            </h3>
            <form onSubmit={handleSaveSchedule} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="detail-nickname" className="block text-xs font-medium text-[#37423B] mb-1">
                  Nickname
                </label>
                <input
                  id="detail-nickname"
                  type="text"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    setScheduleSaved(false);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="detail-room" className="block text-xs font-medium text-[#37423B] mb-1">
                  Room
                </label>
                <input
                  id="detail-room"
                  type="text"
                  value={room}
                  onChange={(e) => {
                    setRoom(e.target.value);
                    setScheduleSaved(false);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="detail-interval" className="block text-xs font-medium text-[#37423B] mb-1">
                  Watering Interval (Days)
                </label>
                <input
                  id="detail-interval"
                  type="number"
                  min={2}
                  max={30}
                  value={intervalDays}
                  onChange={(e) => {
                    setIntervalDays(e.target.value);
                    setScheduleSaved(false);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="detail-light" className="block text-xs font-medium text-[#37423B] mb-1">
                  Light Placement
                </label>
                <select
                  id="detail-light"
                  value={lightLevel}
                  onChange={(e) => {
                    setLightLevel(e.target.value as LightLevel);
                    setScheduleSaved(false);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none"
                >
                  <option value="direct">Direct sun</option>
                  <option value="bright_indirect">Bright indirect</option>
                  <option value="medium">Medium light</option>
                  <option value="low">Low light</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="detail-cue" className="block text-xs font-medium text-[#37423B] mb-1">
                  Soil Moisture Cue
                </label>
                <input
                  id="detail-cue"
                  type="text"
                  value={wateringCue}
                  onChange={(e) => {
                    setWateringCue(e.target.value);
                    setScheduleSaved(false);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 flex items-center justify-between pt-1">
                <span className="text-xs text-[#15803D]" role="status">
                  {scheduleSaved ? 'Schedule updated.' : ''}
                </span>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Save Schedule
                </button>
              </div>
            </form>
          </section>

          {/* Chronological Care Photo Gallery */}
          <PlantPhotoGallery
            plantId={plant.id}
            plantName={plant.commonName}
            logs={logs}
            todayKey={todayKey}
            onRediagnose={() => onRediagnose(plant.id)}
            onLightboxOpenChange={setIsLightboxOpen}
          />

          {/* Plant Care History & Add Note */}
          <section className="pt-6 border-t border-[#E2E6DF] space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#141A16]">
              Care History ({plantLogs.length})
            </h3>

            <form onSubmit={handleAddNote} className="space-y-2.5" noValidate>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <label htmlFor="detail-note-action" className="sr-only">
                  Care action type
                </label>
                <select
                  id="detail-note-action"
                  value={noteAction}
                  onChange={(e) => setNoteAction(e.target.value as CareActionType)}
                  className="px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none sm:w-40"
                >
                  <option value="note">Journal Note</option>
                  <option value="watered">Watered</option>
                  <option value="fertilized">Fertilized</option>
                  <option value="misted">Misted</option>
                  <option value="pruned">Pruned</option>
                  <option value="repotted">Repotted</option>
                </select>
                <label htmlFor="detail-note-input" className="sr-only">
                  Care journal note
                </label>
                <input
                  id="detail-note-input"
                  type="text"
                  value={noteText}
                  onChange={(e) => {
                    setNoteText(e.target.value);
                    if (noteError) setNoteError('');
                  }}
                  placeholder="Add an observation, leaf update, or care note..."
                  className="flex-1 px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:border-[#1F4E3D] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Add Entry
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={notePhotoInputRef}
                  id="detail-note-photo-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleNotePhotoSelected(e.target.files?.[0])}
                  className="sr-only"
                />
                <label
                  htmlFor="detail-note-photo-input"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#37423B] bg-white hover:bg-[#EEF3F0] border border-[#D4DBD1] rounded-lg cursor-pointer transition-colors"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
                  <span>{notePhotoUrl ? 'Change Photo' : 'Attach Photo (Optional)'}</span>
                </label>

                {notePhotoUrl && (
                  <div className="inline-flex items-center gap-2">
                    <div className="w-12 h-9 rounded-md overflow-hidden border border-[#D4DBD1] bg-[#ECEFE9]">
                      <PlantImage src={notePhotoUrl} alt="Care note photo preview" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNotePhotoUrl('');
                        if (notePhotoInputRef.current) notePhotoInputRef.current.value = '';
                      }}
                      aria-label="Remove care note photo"
                      className="inline-flex items-center gap-1 text-xs text-[#525E56] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                )}
              </div>
              {noteError && (
                <p role="alert" className="text-xs text-[#B91C1C]">
                  {noteError}
                </p>
              )}
            </form>

            {plantLogs.length === 0 ? (
              <p className="text-sm text-[#525E56]">No care history logged for this plant yet.</p>
            ) : (
              <ul className="divide-y divide-[#E8ECE6] border-t border-[#E8ECE6]">
                {plantLogs.map((entry) => (
                  <li key={entry.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-[#141A16]">
                          {formatCareAction(entry.action)}
                        </span>
                        <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                        <span className="font-mono text-[#525E56] tabular-nums">
                          {formatReadableDate(entry.date, todayKey)} ({entry.date})
                        </span>
                      </div>
                      <p className="text-sm text-[#37423B] leading-relaxed">{entry.note}</p>
                      {entry.photoUrl && (
                        <div className="pt-1">
                          <div className="w-24 aspect-[4/3] rounded-md overflow-hidden border border-[#E2E6DF] bg-[#ECEFE9]">
                            <PlantImage
                              src={entry.photoUrl}
                              alt={`Care snapshot for ${plant.commonName} on ${entry.date}`}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Danger Zone: Inline 2-step Removal */}
          <section className="pt-6 border-t border-[#E2E6DF] flex items-center justify-between gap-4">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] hover:text-[#991B1B] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove plant from collection</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 w-full justify-between bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-3">
                <span className="text-xs font-medium text-[#991B1B]">
                  Remove {plant.commonName} and its care log?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 text-xs font-medium text-[#37423B] bg-white border border-[#D4DBD1] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePlant(plant.id);
                      onClose();
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md cursor-pointer"
                  >
                    Confirm Remove
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
