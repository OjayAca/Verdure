import { useMemo, useState } from 'react';
import { Bell, BellOff, BellRing, Calendar, Droplets, Sun } from 'lucide-react';
import type { LocalWeatherController } from '../hooks/useLocalWeather';
import type { WateringNotificationsController } from '../hooks/useWateringNotifications';
import type { Plant } from '../types/plant';
import {
  formatLightLevel,
  formatReadableDate,
  getWateringStatus,
  sortPlantsForSchedule,
} from '../utils/plantLogic';
import { downloadIcsFile, generateWateringIcs } from '../utils/reminders';
import { WeatherWateringPanel } from './WeatherWateringPanel';

interface ScheduleViewProps {
  plants: Plant[];
  todayKey: string;
  reminderHour: number;
  remindersEnabled: boolean;
  notifications: WateringNotificationsController;
  weatherController: LocalWeatherController;
  onUpdateReminderPrefs: (prefs: { remindersEnabled: boolean; reminderHour: number }) => void;
  onNotifyUser: (message: string) => void;
  onQuickWater: (plantId: string) => void;
  onSelectPlant: (plantId: string) => void;
}

const REMINDER_HOURS = [
  { value: 7, label: '7:00 AM' },
  { value: 9, label: '9:00 AM' },
  { value: 12, label: '12:00 PM' },
  { value: 18, label: '6:00 PM' },
  { value: 20, label: '8:00 PM' },
];

export function ScheduleView({
  plants,
  todayKey,
  reminderHour,
  remindersEnabled,
  notifications,
  weatherController,
  onUpdateReminderPrefs,
  onNotifyUser,
  onQuickWater,
  onSelectPlant,
}: ScheduleViewProps) {
  const [calendarMessage, setCalendarMessage] = useState('');
  const { intervalOverrides, adjustmentsByPlantId, prefs: weatherPrefs } = weatherController;

  const sorted = useMemo(
    () => sortPlantsForSchedule(plants, todayKey, intervalOverrides),
    [plants, todayKey, intervalOverrides]
  );

  const groups = useMemo(() => {
    const dueNow: Plant[] = [];
    const upcoming: Plant[] = [];
    const later: Plant[] = [];
    for (const plant of sorted) {
      const status = getWateringStatus(plant, todayKey, intervalOverrides[plant.id]);
      if (status.urgency === 'overdue' || status.urgency === 'due_today') {
        dueNow.push(plant);
      } else if (status.urgency === 'upcoming') {
        upcoming.push(plant);
      } else {
        later.push(plant);
      }
    }
    return { dueNow, upcoming, later };
  }, [sorted, todayKey, intervalOverrides]);

  function handleExportCalendar() {
    if (plants.length === 0) return;
    const ics = generateWateringIcs(plants, todayKey, reminderHour, new Date(), intervalOverrides);
    downloadIcsFile(ics, 'verdure-watering-schedule.ics');
    setCalendarMessage('Downloaded recurring watering calendar (.ics) for Apple, Google, or Outlook Calendar.');
    onNotifyUser('Exported watering schedule (.ics).');
  }

  const activeStatusLabel = !remindersEnabled
    ? 'Automatic alerts off'
    : notifications.permission === 'granted'
    ? 'Browser alerts active'
    : 'In-app alerts active';

  const statusFeedback = calendarMessage || notifications.statusMessage;

  return (
    <div className="space-y-8">
      <section className="pt-2">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#141A16] text-balance">
          Light &amp; Watering Schedule
        </h1>
        <p className="mt-2 text-sm text-[#525E56] flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="tabular-nums font-medium text-[#141A16]">
            {groups.dueNow.length} due now
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{groups.upcoming.length} upcoming within 3 days</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{groups.later.length} scheduled later</span>
        </p>
      </section>

      <WeatherWateringPanel weatherController={weatherController} totalPlants={plants.length} />

      {plants.length > 0 && (
        <section
          aria-label="Watering notifications and calendar export"
          data-testid="reminders-panel"
          className="bg-white border border-[#E2E6DF] rounded-xl px-5 py-4 space-y-3"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h2 className="text-sm font-semibold text-[#141A16]">
                  Watering Notifications &amp; Calendar Export
                </h2>
                <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                <span
                  data-testid="reminder-status-label"
                  className={`text-xs font-medium ${
                    remindersEnabled ? 'text-[#15803D]' : 'text-[#525E56]'
                  }`}
                >
                  {activeStatusLabel}
                </span>
              </div>
              <p className="text-xs text-[#525E56]">
                Automatically checks each plant&apos;s last watered date and cadence to alert you when it is time to water.
              </p>
              <p className="text-xs text-[#525E56] tabular-nums">
                {notifications.dueAlerts.length > 0 ? (
                  <>
                    <span className="font-medium text-[#141A16]">
                      {notifications.dueAlerts.length}{' '}
                      {notifications.dueAlerts.length === 1 ? 'plant due' : 'plants due'} now
                    </span>
                    {notifications.nextScheduledAlert && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>Next alert: {notifications.nextScheduledAlert.label}</span>
                      </>
                    )}
                  </>
                ) : notifications.nextScheduledAlert ? (
                  <span>Next scheduled alert: {notifications.nextScheduledAlert.label}</span>
                ) : null}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <label htmlFor="reminder-hour-select" className="text-xs text-[#525E56] whitespace-nowrap">
                  Alert time
                </label>
                <select
                  id="reminder-hour-select"
                  value={reminderHour}
                  onChange={(e) => {
                    setCalendarMessage('');
                    onUpdateReminderPrefs({
                      remindersEnabled,
                      reminderHour: Number(e.target.value),
                    });
                  }}
                  className="px-2.5 py-2 text-xs font-mono bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
                >
                  {REMINDER_HOURS.map((h) => (
                    <option key={h.value} value={h.value}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </div>

              {remindersEnabled ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCalendarMessage('');
                      notifications.triggerAlertNow();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#DFE9E3] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Test Alert Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCalendarMessage('');
                      notifications.disableReminders();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#525E56] hover:text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#141A16] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pause Alerts</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCalendarMessage('');
                    void notifications.enableReminders();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#1F4E3D] hover:text-[#1F4E3D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
                  <span>Enable Alerts</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportCalendar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export Calendar (.ics)</span>
              </button>
            </div>
          </div>

          {statusFeedback && (
            <p role="status" className="text-xs font-medium text-[#1F4E3D] pt-1 border-t border-[#ECEFE9]">
              {statusFeedback}
            </p>
          )}
        </section>
      )}

      {plants.length === 0 ? (
        <section className="bg-white border border-[#E2E6DF] rounded-xl p-10 text-center">
          <p className="font-display text-xl font-medium text-[#141A16]">No schedules yet</p>
          <p className="text-sm text-[#525E56] mt-1">
            Add or scan your first houseplant to build an automated watering timetable.
          </p>
        </section>
      ) : (
        <>
          {/* Three-Stage Urgency Summary Columns */}
          <section
            aria-label="Care timeline buckets"
            className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start"
          >
            {[
              {
                title: 'Due Now',
                subtitle: 'Overdue or scheduled today',
                items: groups.dueNow,
                emptyText: 'All caught up for today.',
              },
              {
                title: 'Next 3 Days',
                subtitle: 'Check topsoil soon',
                items: groups.upcoming,
                emptyText: 'Nothing due in the next 3 days.',
              },
              {
                title: 'Later This Month',
                subtitle: 'Resting between waterings',
                items: groups.later,
                emptyText: 'No later waterings queued.',
              },
            ].map((bucket) => (
              <div
                key={bucket.title}
                className="bg-white border border-[#E2E6DF] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="px-5 py-3.5 border-b border-[#E2E6DF] bg-[#F3F5F1] flex items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141A16]">{bucket.title}</h2>
                    <p className="text-xs text-[#525E56]">{bucket.subtitle}</p>
                  </div>
                  <span className="font-mono text-xs font-medium text-[#525E56] tabular-nums">
                    {bucket.items.length}
                  </span>
                </div>

                {bucket.items.length === 0 ? (
                  <p className="p-5 text-sm text-[#525E56]">{bucket.emptyText}</p>
                ) : (
                  <ul className="divide-y divide-[#ECEFE9]">
                    {bucket.items.map((plant) => {
                      const status = getWateringStatus(plant, todayKey, intervalOverrides[plant.id]);
                      const statusColor =
                        status.urgency === 'overdue'
                          ? 'text-[#B91C1C]'
                          : status.urgency === 'due_today'
                          ? 'text-[#B45309]'
                          : 'text-[#525E56]';

                      return (
                        <li key={plant.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectPlant(plant.id)}
                              className="text-sm font-semibold text-[#141A16] hover:text-[#1F4E3D] truncate block text-left cursor-pointer"
                            >
                              {plant.commonName}
                            </button>
                            <div className="text-xs text-[#525E56] flex items-center gap-1.5 mt-0.5">
                              <span>{plant.room}</span>
                              <span aria-hidden="true">·</span>
                              <span className={`font-medium tabular-nums ${statusColor}`}>
                                {status.label}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onQuickWater(plant.id)}
                            aria-label={`Water ${plant.commonName} now`}
                            className="px-3 py-1.5 text-xs font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#DFE9E3] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Water
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
          </section>

          {/* Full Light & Watering Matrix Table */}
          <section
            aria-label="Light and watering schedule matrix"
            className="bg-white border border-[#E2E6DF] rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E2E6DF]">
              <h2 className="font-display text-xl font-semibold text-[#141A16]">
                Full Care &amp; Light Matrix
              </h2>
              <p className="text-xs text-[#525E56] mt-0.5">
                Click any plant name to adjust its watering cadence, room, or light tier.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E6DF] bg-[#F8F9F7] text-xs font-semibold text-[#525E56]">
                    <th className="py-3 px-5">Specimen</th>
                    <th className="py-3 px-4">Room</th>
                    <th className="py-3 px-4">Light Tier</th>
                    <th className="py-3 px-4 text-right">Cadence</th>
                    <th className="py-3 px-4">Soil Check Cue</th>
                    <th className="py-3 px-4 text-right">Last Watered</th>
                    <th className="py-3 px-4 text-right">Next Due</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEFE9] text-sm">
                  {sorted.map((plant) => {
                    const effectiveInterval = intervalOverrides[plant.id];
                    const weatherAdj =
                      weatherPrefs.autoAdjustEnabled ? adjustmentsByPlantId[plant.id] : undefined;
                    const status = getWateringStatus(plant, todayKey, effectiveInterval);
                    const dueColor =
                      status.urgency === 'overdue'
                        ? 'text-[#B91C1C] font-semibold'
                        : status.urgency === 'due_today'
                        ? 'text-[#B45309] font-semibold'
                        : 'text-[#141A16]';

                    return (
                      <tr key={plant.id} className="hover:bg-[#FAFBF9] transition-colors">
                        <td className="py-3.5 px-5">
                          <button
                            type="button"
                            onClick={() => onSelectPlant(plant.id)}
                            className="font-semibold text-[#141A16] hover:text-[#1F4E3D] text-left cursor-pointer"
                          >
                            {plant.commonName}
                          </button>
                          <div className="text-xs italic text-[#525E56]">{plant.botanicalName}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#37423B] whitespace-nowrap">
                          {plant.room}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#37423B] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Sun className="w-3.5 h-3.5 text-[#6C7870]" aria-hidden="true" />
                            <span>{formatLightLevel(plant.lightLevel)}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-[#141A16] tabular-nums whitespace-nowrap">
                          {effectiveInterval ? (
                            <div>
                              <span
                                className={
                                  weatherAdj && weatherAdj.deltaDays < 0
                                    ? 'font-semibold text-[#B45309]'
                                    : 'font-semibold text-[#1F4E3D]'
                                }
                              >
                                {effectiveInterval}d
                              </span>
                              <div className="text-[11px] text-[#6C7870]">
                                base {plant.wateringIntervalDays}d
                              </div>
                            </div>
                          ) : (
                            <span>{plant.wateringIntervalDays}d</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#525E56] max-w-[240px]">
                          {plant.wateringCue}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-[#525E56] tabular-nums whitespace-nowrap">
                          {formatReadableDate(plant.lastWateredDate, todayKey)}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap ${dueColor}`}
                        >
                          {formatReadableDate(status.nextDueDate, todayKey)}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onQuickWater(plant.id)}
                            aria-label={`Log watering for ${plant.commonName}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#DFE9E3] rounded-md transition-colors cursor-pointer"
                          >
                            <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Water</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
