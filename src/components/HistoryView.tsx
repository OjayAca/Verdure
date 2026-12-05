import { useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import type { CareActionType, CareLogEntry, Plant } from '../types/plant';
import { compressImageFile } from '../utils/imageUtils';
import { formatCareAction, formatReadableDate } from '../utils/plantLogic';
import { PlantImage } from './PlantImage';
import { WateringFrequencyChart } from './WateringFrequencyChart';

interface HistoryViewProps {
  plants: Plant[];
  logs: CareLogEntry[];
  todayKey: string;
  onAddLog: (input: {
    plantId: string;
    action: CareActionType;
    date: string;
    note: string;
    photoUrl?: string;
  }) => void;
  onDeleteLog: (logId: string) => void;
  onSelectPlant: (plantId: string) => void;
}

const ACTION_FILTERS: { id: 'all' | CareActionType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'watered', label: 'Watered' },
  { id: 'diagnosed', label: 'Health Scans' },
  { id: 'fertilized', label: 'Fertilized' },
  { id: 'pruned', label: 'Pruned' },
  { id: 'note', label: 'Notes' },
];

export function HistoryView({
  plants,
  logs,
  todayKey,
  onAddLog,
  onDeleteLog,
  onSelectPlant,
}: HistoryViewProps) {
  const logPhotoInputRef = useRef<HTMLInputElement>(null);
  const [plantFilter, setPlantFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<'all' | CareActionType>('all');

  const [newPlantId, setNewPlantId] = useState<string>(plants[0]?.id || '');
  const [newAction, setNewAction] = useState<CareActionType>('watered');
  const [newDate, setNewDate] = useState<string>(todayKey);
  const [newNote, setNewNote] = useState<string>('');
  const [newPhotoUrl, setNewPhotoUrl] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  const plantById = useMemo(
    () => Object.fromEntries(plants.map((p) => [p.id, p])),
    [plants]
  );

  const filteredLogs = useMemo(() => {
    return logs.filter((entry) => {
      if (plantFilter !== 'all' && entry.plantId !== plantFilter) return false;
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      return true;
    });
  }, [logs, plantFilter, actionFilter]);

  async function handleLogPhotoSelected(file: File | undefined) {
    if (!file) return;
    try {
      const processed = await compressImageFile(file, {
        maxEdge: 640,
        quality: 0.78,
        maxDataUrlChars: 128000,
      });
      setNewPhotoUrl(processed.dataUrl);
      setFormError('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to load that photo.');
    }
  }

  function handleSubmitEntry(e: React.FormEvent) {
    e.preventDefault();
    const selectedId = newPlantId || plants[0]?.id || '';
    if (!selectedId) {
      setFormError('Add a plant to your collection before logging care history.');
      return;
    }
    if (newAction === 'note' && !newNote.trim()) {
      setFormError('Please enter a journal observation for a note entry.');
      return;
    }
    if (!newDate) {
      setFormError('Please pick a date for this care entry.');
      return;
    }
    onAddLog({
      plantId: selectedId,
      action: newAction,
      date: newDate,
      note: newNote.trim(),
      photoUrl: newPhotoUrl || undefined,
    });
    setNewNote('');
    setNewPhotoUrl('');
    if (logPhotoInputRef.current) logPhotoInputRef.current.value = '';
    setFormError('');
  }

  return (
    <div className="space-y-8">
      <section className="pt-2">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#141A16] text-balance">
          Care History Journal
        </h1>
        <p className="mt-2 text-sm text-[#525E56] tabular-nums">
          {logs.length} recorded care {logs.length === 1 ? 'entry' : 'entries'} across{' '}
          {plants.length} {plants.length === 1 ? 'plant' : 'plants'}
        </p>
      </section>

      {/* 30-Day Watering Frequency Data Visualization */}
      <WateringFrequencyChart
        plants={plants}
        logs={logs}
        todayKey={todayKey}
        selectedPlantId={plantFilter}
        onSelectPlantId={(id) => {
          setPlantFilter(id);
          if (id !== 'all') {
            setNewPlantId(id);
          }
        }}
      />

      {/* Inline New Journal Entry Form */}
      {plants.length > 0 && (
        <section
          aria-label="Record a care journal entry"
          className="bg-white border border-[#E2E6DF] rounded-xl p-6"
        >
          <h2 className="font-display text-lg font-semibold text-[#141A16] mb-4">
            Log Care Event or Observation
          </h2>
          <form onSubmit={handleSubmitEntry} noValidate className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-3">
              <label htmlFor="history-plant" className="block text-xs font-medium text-[#37423B] mb-1">
                Plant
              </label>
              <select
                id="history-plant"
                value={newPlantId || plants[0]?.id || ''}
                onChange={(e) => setNewPlantId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              >
                {plants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.commonName} ({p.room})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="history-action" className="block text-xs font-medium text-[#37423B] mb-1">
                Care Action
              </label>
              <select
                id="history-action"
                value={newAction}
                onChange={(e) => {
                  setNewAction(e.target.value as CareActionType);
                  if (formError) setFormError('');
                }}
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              >
                <option value="watered">Watered</option>
                <option value="misted">Misted</option>
                <option value="fertilized">Fertilized</option>
                <option value="pruned">Pruned</option>
                <option value="repotted">Repotted</option>
                <option value="note">Journal Note</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="history-date" className="block text-xs font-medium text-[#37423B] mb-1">
                Date
              </label>
              <input
                id="history-date"
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="history-note" className="block text-xs font-medium text-[#37423B] mb-1">
                Notes {newAction === 'note' ? '*' : '(Optional)'}
              </label>
              <input
                id="history-note"
                type="text"
                value={newNote}
                onChange={(e) => {
                  setNewNote(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="e.g. Unfurled a new leaf, misted moss pole"
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Log Entry</span>
              </button>
            </div>

            <div className="md:col-span-12 flex flex-wrap items-center gap-3 pt-1">
              <input
                ref={logPhotoInputRef}
                id="history-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleLogPhotoSelected(e.target.files?.[0])}
                className="sr-only"
              />
              <label
                htmlFor="history-photo-input"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#37423B] bg-[#F8F9F7] hover:bg-[#EEF3F0] border border-[#D4DBD1] rounded-lg cursor-pointer transition-colors"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
                <span>{newPhotoUrl ? 'Change Entry Photo' : 'Attach Photo (Optional)'}</span>
              </label>

              {newPhotoUrl && (
                <div className="inline-flex items-center gap-2">
                  <div className="w-12 h-9 rounded-md overflow-hidden border border-[#D4DBD1] bg-[#ECEFE9]">
                    <PlantImage src={newPhotoUrl} alt="Journal entry photo preview" />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPhotoUrl('');
                      if (logPhotoInputRef.current) logPhotoInputRef.current.value = '';
                    }}
                    aria-label="Remove journal entry photo"
                    className="inline-flex items-center gap-1 text-xs text-[#525E56] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              )}
            </div>

            {formError && (
              <p role="alert" className="md:col-span-12 text-xs text-[#B91C1C]">
                {formError}
              </p>
            )}
          </form>
        </section>
      )}

      {/* Timeline Filters */}
      <section
        aria-label="Filter care history"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div>
          <label htmlFor="history-filter-plant" className="sr-only">
            Filter history by plant
          </label>
          <select
            id="history-filter-plant"
            value={plantFilter}
            onChange={(e) => setPlantFilter(e.target.value)}
            className="w-full sm:w-auto px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none"
          >
            <option value="all">All Plants</option>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.commonName}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Filter journal entries"
          className="inline-flex items-center p-1 bg-[#ECEFE9] rounded-lg overflow-x-auto max-w-full"
        >
          {ACTION_FILTERS.map((f) => {
            const active = actionFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setActionFilter(f.id)}
                aria-pressed={active}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#141A16] shadow-xs'
                    : 'text-[#525E56] hover:text-[#141A16]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Journal Timeline */}
      {filteredLogs.length === 0 ? (
        <section className="bg-white border border-[#E2E6DF] rounded-xl p-10 text-center">
          <p className="font-display text-xl font-medium text-[#141A16]">
            No journal entries match these filters
          </p>
          <p className="text-sm text-[#525E56] mt-1">
            Log a watering, fertilization, or leaf scan above to build your botanical timeline.
          </p>
        </section>
      ) : (
        <section
          aria-label="Chronological care journal"
          data-testid="history-list"
          className="bg-white border border-[#E2E6DF] rounded-xl overflow-hidden"
        >
          <ul className="divide-y divide-[#ECEFE9]">
            {filteredLogs.map((entry) => {
              const plant = plantById[entry.plantId];
              return (
                <li
                  key={entry.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-24 shrink-0 pt-0.5">
                      <div className="font-mono text-xs font-medium text-[#141A16] tabular-nums">
                        {formatReadableDate(entry.date, todayKey)}
                      </div>
                      <div className="font-mono text-[11px] text-[#6C7870] tabular-nums">
                        {entry.date}
                      </div>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        {plant ? (
                          <button
                            type="button"
                            onClick={() => onSelectPlant(plant.id)}
                            className="font-semibold text-sm text-[#141A16] hover:text-[#1F4E3D] cursor-pointer"
                          >
                            {plant.commonName}
                          </button>
                        ) : (
                          <span className="font-semibold text-sm text-[#525E56]">
                            Archived Specimen
                          </span>
                        )}
                        <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                        <span className="font-medium text-[#1F4E3D]">
                          {formatCareAction(entry.action)}
                        </span>
                        {plant && (
                          <>
                            <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                            <span className="text-[#525E56]">{plant.room}</span>
                          </>
                        )}
                      </div>

                      <p className="text-sm text-[#37423B] leading-relaxed">{entry.note}</p>

                      {entry.photoUrl && (
                        <div className="pt-1.5">
                          <div className="w-28 aspect-[4/3] rounded-lg overflow-hidden border border-[#E2E6DF] bg-[#ECEFE9]">
                            <PlantImage
                              src={entry.photoUrl}
                              alt={`Care snapshot for ${plant?.commonName || 'plant'} on ${entry.date}`}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteLog(entry.id)}
                    aria-label={`Delete ${formatCareAction(entry.action)} entry from ${entry.date}`}
                    className="self-end sm:self-start p-1.5 text-[#7A877E] hover:text-[#B91C1C] transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
