import type { Plant } from '../types/plant';
import { formatReadableDate, getWateringStatus, sortPlantsForSchedule, toDateKey } from './plantLogic';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsLocalDateTime(dateKey: string, hour: number): string {
  const compactDate = dateKey.replace(/-/g, '');
  const hh = String(Math.min(23, Math.max(0, Math.round(hour)))).padStart(2, '0');
  return `${compactDate}T${hh}0000`;
}

function formatIcsUtcStamp(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

export function formatHourLabel(hour: number): string {
  const safeHour = Math.min(23, Math.max(0, Math.round(hour)));
  const period = safeHour >= 12 ? 'PM' : 'AM';
  const hour12 = safeHour % 12 === 0 ? 12 : safeHour % 12;
  return `${hour12}:00 ${period}`;
}

export type NotificationHistoryMap = Record<string, string>;

export interface DuePlantAlert {
  plant: Plant;
  nextDueDate: string;
  daysUntilDue: number;
  urgency: 'overdue' | 'due_today';
  label: string;
  alertTriggerLabel: string;
}

export interface NextScheduledAlertInfo {
  plant: Plant;
  dateKey: string;
  label: string;
}

export interface WateringAlertEvaluation {
  todayKey: string;
  dueAlerts: DuePlantAlert[];
  pendingToNotify: DuePlantAlert[];
  nextScheduledAlert: NextScheduledAlertInfo | null;
}

/**
 * Pure scheduler evaluating which plants need water based on each plant's
 * lastWateredDate and wateringIntervalDays, respecting reminderHour and
 * per-day notification deduplication.
 */
export function evaluateDueWateringAlerts(
  plants: Plant[],
  now: Date,
  reminderHour: number,
  notifiedTodayMap: NotificationHistoryMap = {},
  intervalOverrides?: Record<string, number>
): WateringAlertEvaluation {
  const todayKey = toDateKey(now);
  const currentHour = now.getHours();
  const safeHour = Math.min(23, Math.max(0, Math.round(reminderHour)));
  const hourLabel = formatHourLabel(safeHour);

  const sorted = sortPlantsForSchedule(plants, todayKey, intervalOverrides);
  const dueAlerts: DuePlantAlert[] = [];
  const pendingToNotify: DuePlantAlert[] = [];
  let nextScheduledAlert: NextScheduledAlertInfo | null = null;

  for (const plant of sorted) {
    const status = getWateringStatus(plant, todayKey, intervalOverrides?.[plant.id]);
    if (status.urgency === 'overdue' || status.urgency === 'due_today') {
      const isDueNowByClock = status.daysUntilDue < 0 || currentHour >= safeHour;
      const alert: DuePlantAlert = {
        plant,
        nextDueDate: status.nextDueDate,
        daysUntilDue: status.daysUntilDue,
        urgency: status.urgency,
        label: status.label,
        alertTriggerLabel:
          status.daysUntilDue < 0
            ? `Overdue · Alert ready now`
            : isDueNowByClock
            ? `Due today · Alert ready now`
            : `Scheduled today at ${hourLabel}`,
      };
      dueAlerts.push(alert);

      if (isDueNowByClock && notifiedTodayMap[plant.id] !== todayKey) {
        pendingToNotify.push(alert);
      }

      if (!isDueNowByClock && !nextScheduledAlert) {
        nextScheduledAlert = {
          plant,
          dateKey: todayKey,
          label: `${plant.commonName} · Today at ${hourLabel}`,
        };
      }
    } else if (!nextScheduledAlert) {
      nextScheduledAlert = {
        plant,
        dateKey: status.nextDueDate,
        label: `${plant.commonName} · ${formatReadableDate(status.nextDueDate, todayKey)} at ${hourLabel}`,
      };
    }
  }

  return {
    todayKey,
    dueAlerts,
    pendingToNotify,
    nextScheduledAlert,
  };
}

/**
 * Generates an RFC 5545 iCalendar (.ics) schedule with recurring watering reminders
 * compatible with Apple Calendar, Google Calendar, and Outlook.
 */
export function generateWateringIcs(
  plants: Plant[],
  todayKey: string,
  reminderHour = 9,
  now: Date = new Date(),
  intervalOverrides?: Record<string, number>
): string {
  const dtStamp = formatIcsUtcStamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Verdure//Houseplant Care Schedule//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Verdure Watering Schedule',
  ];

  for (const plant of plants) {
    const override = intervalOverrides?.[plant.id];
    const status = getWateringStatus(plant, todayKey, override);
    const startDateKey = status.daysUntilDue < 0 ? todayKey : status.nextDueDate;
    const interval = Math.max(1, Math.round(override ?? plant.wateringIntervalDays));
    const dtStart = formatIcsLocalDateTime(startDateKey, reminderHour);
    const dtEnd = formatIcsLocalDateTime(startDateKey, Math.min(23, reminderHour + 1));

    const summary = escapeIcsText(`Water ${plant.commonName} (${plant.room})`);
    const description = escapeIcsText(
      `Species: ${plant.botanicalName}\nSoil check: ${plant.wateringCue}\nMethod: ${plant.wateringMethod}\nCadence: Every ${interval} days`
    );

    lines.push(
      'BEGIN:VEVENT',
      `UID:verdure-${plant.id}@verdure.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `RRULE:FREQ=DAILY;INTERVAL=${interval}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${description}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadIcsFile(content: string, filename = 'verdure-watering-schedule.ics'): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type BrowserNotificationSupport = 'unsupported' | 'default' | 'granted' | 'denied';

export function getBrowserNotificationStatus(): BrowserNotificationSupport {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserNotifications(): Promise<BrowserNotificationSupport> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function sendDuePlantsBrowserNotification(
  plants: Plant[],
  todayKey: string,
  options?: {
    onNotificationClick?: (plantId: string) => void;
    targetAlerts?: DuePlantAlert[];
  }
): { sent: boolean; message: string; alertedPlantIds: string[] } {
  const due =
    options?.targetAlerts ??
    sortPlantsForSchedule(plants, todayKey)
      .map((plant) => {
        const status = getWateringStatus(plant, todayKey);
        if (status.urgency !== 'overdue' && status.urgency !== 'due_today') return null;
        return {
          plant,
          nextDueDate: status.nextDueDate,
          daysUntilDue: status.daysUntilDue,
          urgency: status.urgency,
          label: status.label,
          alertTriggerLabel: status.label,
        } satisfies DuePlantAlert;
      })
      .filter((item): item is DuePlantAlert => item !== null);

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      sent: false,
      message: 'System notifications are unavailable here; showing in-app watering alerts instead.',
      alertedPlantIds: [],
    };
  }
  if (window.Notification.permission !== 'granted') {
    return {
      sent: false,
      message: 'Browser notification permission is not granted; showing in-app watering alerts instead.',
      alertedPlantIds: [],
    };
  }

  const title =
    due.length === 0
      ? 'Verdure: All plants on schedule'
      : due.length === 1
      ? `Time to water ${due[0].plant.commonName}`
      : `Verdure: ${due.length} plants need water`;

  const body =
    due.length === 0
      ? 'No plants are overdue or due for water right now.'
      : due.length === 1
      ? `${due[0].plant.room} · ${due[0].label}. Soil check: ${due[0].plant.wateringCue}.`
      : due
          .slice(0, 4)
          .map((item) => `${item.plant.commonName} (${item.label})`)
          .join(' · ');

  try {
    const notification = new window.Notification(title, {
      body,
      tag: 'verdure-watering-reminder',
    });
    if (due.length > 0 && options?.onNotificationClick) {
      const firstId = due[0].plant.id;
      notification.onclick = () => {
        window.focus();
        options.onNotificationClick?.(firstId);
        notification.close();
      };
    }
    return {
      sent: true,
      message:
        due.length === 0
          ? 'Browser alert sent: all plants are currently on schedule.'
          : `Sent browser watering alert for ${due.length} ${due.length === 1 ? 'plant' : 'plants'}.`,
      alertedPlantIds: due.map((item) => item.plant.id),
    };
  } catch {
    return {
      sent: false,
      message:
        'System notifications are restricted in this frame; in-app watering alerts remain active.',
      alertedPlantIds: [],
    };
  }
}
