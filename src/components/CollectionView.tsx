import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CloudSun,
  Droplets,
  Flame,
  ImagePlus,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { LocalWeatherController } from '../hooks/useLocalWeather';
import type { LightLevel, Plant, PlantFilterState } from '../types/plant';
import { compressImageFile } from '../utils/imageUtils';
import {
  filterPlants,
  formatHealthStatus,
  formatLightLevel,
  getCollectionSummary,
  getWateringStatus,
  sortPlantsForSchedule,
  validateManualPlantInput,
} from '../utils/plantLogic';
import { formatTemperature } from '../utils/weatherLogic';
import { PlantImage } from './PlantImage';

interface CollectionViewProps {
  plants: Plant[];
  todayKey: string;
  remindersEnabled: boolean;
  weatherController: LocalWeatherController;
  onEnableReminders: () => void;
  onOpenSchedule: () => void;
  onSelectPlant: (plantId: string) => void;
  onQuickWater: (plantId: string) => void;
  onOpenIdentify: () => void;
  onAddManualPlant: (input: {
    commonName: string;
    botanicalName: string;
    nickname: string;
    room: string;
    lightLevel: LightLevel;
    wateringIntervalDays: number;
    wateringCue: string;
    photoUrl?: string;
  }) => void;
}

const STATUS_TABS: { id: PlantFilterState['status']; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'due', label: 'Due to Water' },
  { id: 'attention', label: 'Needs Attention' },
  { id: 'healthy', label: 'Healthy' },
];

const ROOM_PRESETS = ['Living Room', 'Bedroom', 'Study', 'Kitchen', 'Bathroom', 'Entryway'];

export function CollectionView({
  plants,
  todayKey,
  remindersEnabled,
  weatherController,
  onEnableReminders,
  onOpenSchedule,
  onSelectPlant,
  onQuickWater,
  onOpenIdentify,
  onAddManualPlant,
}: CollectionViewProps) {
  const { weather, climate, prefs: weatherPrefs, intervalOverrides, adjustedCount } =
    weatherController;
  const manualPhotoInputRef = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState<PlantFilterState>({
    query: '',
    room: 'all',
    status: 'all',
  });
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualCommonName, setManualCommonName] = useState('');
  const [manualBotanicalName, setManualBotanicalName] = useState('');
  const [manualNickname, setManualNickname] = useState('');
  const [manualRoom, setManualRoom] = useState('Living Room');
  const [manualLight, setManualLight] = useState<LightLevel>('bright_indirect');
  const [manualInterval, setManualInterval] = useState('7');
  const [manualCue, setManualCue] = useState('Top 2 inches dry to touch');
  const [manualPhotoUrl, setManualPhotoUrl] = useState('');
  const [manualError, setManualError] = useState('');

  const summary = useMemo(
    () => getCollectionSummary(plants, todayKey, intervalOverrides),
    [plants, todayKey, intervalOverrides]
  );

  const rooms = useMemo(() => {
    const unique = Array.from(new Set(plants.map((p) => p.room))).sort();
    return unique;
  }, [plants]);

  const duePlants = useMemo(() => {
    return sortPlantsForSchedule(plants, todayKey, intervalOverrides).filter((plant) => {
      const w = getWateringStatus(plant, todayKey, intervalOverrides[plant.id]);
      return w.urgency === 'overdue' || w.urgency === 'due_today';
    });
  }, [plants, todayKey, intervalOverrides]);

  const filteredPlants = useMemo(
    () => filterPlants(plants, filters, todayKey, intervalOverrides),
    [plants, filters, todayKey, intervalOverrides]
  );

  async function handleManualPhotoSelected(file: File | undefined) {
    if (!file) return;
    try {
      const processed = await compressImageFile(file, {
        maxEdge: 640,
        quality: 0.78,
        maxDataUrlChars: 128000,
      });
      setManualPhotoUrl(processed.dataUrl);
      setManualError('');
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Unable to read that image file.');
    }
  }

  function handleSubmitManual(e: React.FormEvent) {
    e.preventDefault();
    const parsedDays = Number(manualInterval);
    const validation = validateManualPlantInput({
      commonName: manualCommonName,
      botanicalName: manualBotanicalName,
      room: manualRoom,
      wateringIntervalDays: parsedDays,
    });
    if (!validation.ok) {
      setManualError(validation.error);
      return;
    }
    onAddManualPlant({
      commonName: manualCommonName.trim(),
      botanicalName: manualBotanicalName.trim() || manualCommonName.trim(),
      nickname: manualNickname.trim() || manualCommonName.trim(),
      room: manualRoom.trim(),
      lightLevel: manualLight,
      wateringIntervalDays: Math.round(parsedDays),
      wateringCue: manualCue.trim() || 'Top 2 inches dry to touch',
      photoUrl: manualPhotoUrl || undefined,
    });
    setManualCommonName('');
    setManualBotanicalName('');
    setManualNickname('');
    setManualInterval('7');
    setManualCue('Top 2 inches dry to touch');
    setManualPhotoUrl('');
    if (manualPhotoInputRef.current) manualPhotoInputRef.current.value = '';
    setManualError('');
    setShowManualForm(false);
  }

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#141A16] text-balance">
            Indoor Plant Collection
          </h1>
          <p className="mt-2 text-sm text-[#525E56] flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="tabular-nums font-medium text-[#141A16]">
              {summary.total} {summary.total === 1 ? 'plant' : 'plants'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {summary.dueCount} due for water today
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {summary.attentionCount} {summary.attentionCount === 1 ? 'needs' : 'need'} attention
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setManualError('');
              setShowManualForm((prev) => !prev);
            }}
            aria-expanded={showManualForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#1F4E3D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showManualForm ? (
              <>
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Close Form</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add Manually</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Collapsible Manual Entry Form */}
      {showManualForm && (
        <section
          aria-label="Add a plant manually"
          className="bg-white border border-[#E2E6DF] rounded-xl p-6"
        >
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#141A16]">
                Add Specimen Manually
              </h2>
              <p className="text-sm text-[#525E56] mt-0.5">
                Record a plant directly or use Scan Plant to auto-fill from a leaf photo.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitManual} className="grid grid-cols-1 md:grid-cols-3 gap-4" noValidate>
            <div>
              <label htmlFor="manual-common-name" className="block text-xs font-medium text-[#37423B] mb-1.5">
                Common Name *
              </label>
              <input
                id="manual-common-name"
                type="text"
                value={manualCommonName}
                onChange={(e) => {
                  setManualCommonName(e.target.value);
                  if (manualError) setManualError('');
                }}
                placeholder="e.g. Peace Lily"
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="manual-botanical-name" className="block text-xs font-medium text-[#37423B] mb-1.5">
                Botanical Name
              </label>
              <input
                id="manual-botanical-name"
                type="text"
                value={manualBotanicalName}
                onChange={(e) => setManualBotanicalName(e.target.value)}
                placeholder="e.g. Spathiphyllum wallisii"
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="manual-nickname" className="block text-xs font-medium text-[#37423B] mb-1.5">
                Nickname / Spot
              </label>
              <input
                id="manual-nickname"
                type="text"
                value={manualNickname}
                onChange={(e) => setManualNickname(e.target.value)}
                placeholder="e.g. Hallway Peace Lily"
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="manual-room" className="block text-xs font-medium text-[#37423B] mb-1.5">
                Room *
              </label>
              <select
                id="manual-room"
                value={manualRoom}
                onChange={(e) => setManualRoom(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              >
                {ROOM_PRESETS.map((room) => (
                  <option key={room} value={room}>
                    {room}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-light" className="block text-xs font-medium text-[#37423B] mb-1.5">
                Light Level
              </label>
              <select
                id="manual-light"
                value={manualLight}
                onChange={(e) => setManualLight(e.target.value as LightLevel)}
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              >
                <option value="direct">Direct sun</option>
                <option value="bright_indirect">Bright indirect</option>
                <option value="medium">Medium light</option>
                <option value="low">Low light</option>
              </select>
            </div>

            <div>
              <label htmlFor="manual-interval" className="block text-xs font-medium text-[#37423B] mb-1.5">
                Water Every (Days) *
              </label>
              <input
                id="manual-interval"
                type="number"
                min={2}
                max={30}
                value={manualInterval}
                onChange={(e) => {
                  setManualInterval(e.target.value);
                  if (manualError) setManualError('');
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="manual-cue" className="block text-xs font-medium text-[#37423B] mb-1.5">
                Soil Check Cue
              </label>
              <input
                id="manual-cue"
                type="text"
                value={manualCue}
                onChange={(e) => setManualCue(e.target.value)}
                placeholder="e.g. Top 2 inches dry to touch"
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1 border-t border-[#ECEFE9]">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={manualPhotoInputRef}
                  id="manual-photo-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleManualPhotoSelected(e.target.files?.[0])}
                  className="sr-only"
                />
                <label
                  htmlFor="manual-photo-input"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#37423B] bg-[#F8F9F7] hover:bg-[#EEF3F0] border border-[#D4DBD1] rounded-lg cursor-pointer transition-colors"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
                  <span>{manualPhotoUrl ? 'Change Photo' : 'Add Photo (Optional)'}</span>
                </label>

                {manualPhotoUrl ? (
                  <div className="inline-flex items-center gap-2.5">
                    <div className="w-14 h-10 rounded-md overflow-hidden border border-[#D4DBD1] bg-[#ECEFE9]">
                      <PlantImage src={manualPhotoUrl} alt="New specimen photo preview" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setManualPhotoUrl('');
                        if (manualPhotoInputRef.current) manualPhotoInputRef.current.value = '';
                      }}
                      aria-label="Remove specimen photo"
                      className="inline-flex items-center gap-1 text-xs text-[#525E56] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-[#6C7870]">
                    JPEG, PNG, or WebP · Compressed automatically for sync
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowManualForm(false)}
                  className="px-4 py-2 text-sm font-medium text-[#525E56] hover:text-[#141A16] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Save Plant
                </button>
              </div>
            </div>

            {manualError && (
              <p role="alert" className="md:col-span-3 text-sm text-[#B91C1C]">
                {manualError}
              </p>
            )}
          </form>
        </section>
      )}

      {/* Compact Local Weather / Heatwave Strip */}
      {weather && climate && (
        <section
          aria-label="Local weather watering status"
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            climate.heatwaveActive
              ? 'bg-[#FDF6F6] border-[#E5C6C6]'
              : 'bg-white border-[#E2E6DF]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#37423B]">
            {climate.heatwaveActive ? (
              <Flame className="w-4 h-4 text-[#B91C1C] shrink-0" aria-hidden="true" />
            ) : (
              <CloudSun className="w-4 h-4 text-[#1F4E3D] shrink-0" aria-hidden="true" />
            )}
            <span className="font-semibold text-[#141A16]">{weather.locationName}</span>
            <span className="font-mono tabular-nums text-[#141A16]">
              {formatTemperature(weather.temperatureC, weatherPrefs.unit)} · {weather.relativeHumidity}% RH
            </span>
            <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
            <span className={climate.heatwaveActive ? 'font-semibold text-[#B91C1C]' : 'text-[#525E56]'}>
              {climate.heatwaveActive
                ? `Heatwave active — ${adjustedCount} watering ${adjustedCount === 1 ? 'schedule' : 'schedules'} shortened`
                : weatherPrefs.autoAdjustEnabled && adjustedCount > 0
                ? `${climate.label} — ${adjustedCount} ${adjustedCount === 1 ? 'schedule' : 'schedules'} weather-adjusted`
                : `${climate.label} — baseline watering cadence`}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSchedule}
            className="font-medium text-[#1F4E3D] hover:underline whitespace-nowrap cursor-pointer"
          >
            Weather settings
          </button>
        </section>
      )}

      {/* Care Due Today Strip (single-level flat surface, hairline dividers) */}
      {duePlants.length > 0 && (
        <section
          aria-label="Plants due for watering"
          className="bg-white border border-[#E2E6DF] rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-[#E2E6DF] flex flex-wrap items-center justify-between gap-3 bg-[#F3F5F1]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#141A16]">
              <Droplets className="w-4 h-4 text-[#1F4E3D]" aria-hidden="true" />
              <span>Watering Queue</span>
              <span className="font-mono text-xs font-medium text-[#525E56] tabular-nums">
                ({duePlants.length})
              </span>
            </div>
            {!remindersEnabled ? (
              <button
                type="button"
                onClick={onEnableReminders}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1F4E3D] hover:underline whitespace-nowrap cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enable Watering Alerts</span>
              </button>
            ) : (
              <span className="text-xs text-[#525E56] hidden sm:inline">
                Check topsoil moisture before watering
              </span>
            )}
          </div>

          <ul className="divide-y divide-[#E8ECE6]">
            {duePlants.map((plant) => {
              const status = getWateringStatus(plant, todayKey, intervalOverrides[plant.id]);
              const isOverdue = status.urgency === 'overdue';
              return (
                <li
                  key={plant.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => onSelectPlant(plant.id)}
                        className="font-semibold text-sm text-[#141A16] hover:text-[#1F4E3D] transition-colors text-left cursor-pointer"
                      >
                        {plant.commonName}
                      </button>
                      <span className="text-xs text-[#525E56]">{plant.room}</span>
                      <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                      <span
                        className={`text-xs font-medium ${
                          isOverdue ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        {status.label}
                      </span>
                    </div>
                    <p className="text-xs text-[#525E56] mt-0.5 truncate">
                      Soil check: {plant.wateringCue}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onQuickWater(plant.id)}
                      aria-label={`Mark ${plant.commonName} watered`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mark Watered</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <section aria-label="Filter collection" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-[#6B776F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="collection-search" className="sr-only">
              Search plants
            </label>
            <input
              id="collection-search"
              type="search"
              value={filters.query}
              onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
              placeholder="Search species, nickname, or room..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:border-[#1F4E3D] focus:outline-none"
            />
          </div>

          <div className="shrink-0">
            <label htmlFor="room-filter" className="sr-only">
              Filter by room
            </label>
            <select
              id="room-filter"
              value={filters.room}
              onChange={(e) => setFilters((prev) => ({ ...prev, room: e.target.value }))}
              className="w-full sm:w-auto px-3 py-2 text-sm bg-white border border-[#D4DBD1] rounded-lg text-[#141A16] focus:border-[#1F4E3D] focus:outline-none"
            >
              <option value="all">All Rooms</option>
              {rooms.map((room) => (
                <option key={room} value={room}>
                  {room}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Segmented Status Filter */}
        <div
          role="group"
          aria-label="Filter plants by care status"
          className="inline-flex items-center p-1 bg-[#ECEFE9] rounded-lg self-start lg:self-auto overflow-x-auto max-w-full"
        >
          {STATUS_TABS.map((tab) => {
            const active = filters.status === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, status: tab.id }))}
                aria-pressed={active}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#141A16] shadow-xs'
                    : 'text-[#525E56] hover:text-[#141A16]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Plant Collection Grid or Empty States */}
      {plants.length === 0 ? (
        <section className="bg-white border border-[#E2E6DF] rounded-xl p-12 text-center">
          <h2 className="font-display text-2xl font-semibold text-[#141A16]">
            Your botanical journal is empty
          </h2>
          <p className="text-sm text-[#525E56] mt-2 max-w-md mx-auto">
            Upload a leaf or pot photo to identify your first houseplant, assess its health, and generate a care schedule.
          </p>
          <button
            type="button"
            onClick={onOpenIdentify}
            className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors cursor-pointer"
          >
            Scan Your First Plant
          </button>
        </section>
      ) : filteredPlants.length === 0 ? (
        <section className="bg-white border border-[#E2E6DF] rounded-xl p-10 text-center">
          <p className="font-display text-xl font-medium text-[#141A16]">
            No plants match those filters
          </p>
          <p className="text-sm text-[#525E56] mt-1">
            Try clearing your search term or switching back to all rooms.
          </p>
          <button
            type="button"
            onClick={() => setFilters({ query: '', room: 'all', status: 'all' })}
            className="mt-5 px-4 py-2 text-sm font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#E2EBE5] rounded-lg transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </section>
      ) : (
        <section
          aria-label="Houseplant specimens"
          data-testid="plant-grid"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {filteredPlants.map((plant) => {
            const effectiveInterval = intervalOverrides[plant.id];
            const watering = getWateringStatus(plant, todayKey, effectiveInterval);
            const healthColor =
              plant.healthStatus === 'healthy'
                ? 'text-[#15803D]'
                : plant.healthStatus === 'needs_attention'
                ? 'text-[#B45309]'
                : 'text-[#B91C1C]';

            const waterColor =
              watering.urgency === 'overdue'
                ? 'text-[#B91C1C]'
                : watering.urgency === 'due_today'
                ? 'text-[#B45309]'
                : 'text-[#525E56]';

            return (
              <article
                key={plant.id}
                className="bg-white border border-[#E2E6DF] rounded-xl overflow-hidden flex flex-col transition-colors hover:border-[#C2CCC0]"
              >
                <div className="aspect-[4/3] w-full bg-[#ECEFE9] overflow-hidden">
                  <PlantImage
                    src={plant.photoUrl}
                    alt={`${plant.commonName} (${plant.botanicalName}) in ${plant.room}`}
                    title={plant.commonName}
                    className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                  />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div>
                      <h2 className="font-display text-xl font-semibold text-[#141A16] leading-snug">
                        {plant.commonName}
                      </h2>
                      <p className="text-xs italic text-[#525E56] mt-0.5">
                        {plant.botanicalName}
                        {plant.nickname && plant.nickname !== plant.commonName ? (
                          <span className="not-italic text-[#6C7870]"> · {plant.nickname}</span>
                        ) : null}
                      </p>
                    </div>

                    {/* Unboxed Metadata Row (Zero-Pill Discipline) */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#525E56]">
                      <span>{plant.room}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Sun className="w-3.5 h-3.5 text-[#6C7870]" aria-hidden="true" />
                        {formatLightLevel(plant.lightLevel)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {effectiveInterval ? (
                          <span className="text-[#B45309] font-medium">
                            Every {effectiveInterval}d (base {plant.wateringIntervalDays}d)
                          </span>
                        ) : (
                          <>Every {plant.wateringIntervalDays}d</>
                        )}
                      </span>
                    </div>

                    {/* Semantic Health + Watering Line */}
                    <div className="pt-3 border-t border-[#ECEFE9] space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1.5 font-medium ${healthColor}`}>
                          {plant.healthStatus === 'healthy' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{formatHealthStatus(plant.healthStatus)}</span>
                        </span>
                        <span className={`font-medium tabular-nums ${waterColor}`}>
                          {watering.label}
                        </span>
                      </div>
                      <p className="text-[#525E56] line-clamp-2 leading-relaxed">
                        {plant.healthHeadline}
                      </p>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="pt-2 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onQuickWater(plant.id)}
                      aria-label={`Water ${plant.commonName}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Water</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectPlant(plant.id)}
                      aria-label={`Inspect ${plant.commonName}`}
                      className="flex-1 inline-flex items-center justify-center px-3 py-2 text-xs font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#141A16] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
