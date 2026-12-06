import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Plant } from '../types/plant';
import {
  evaluateDueWateringAlerts,
  getBrowserNotificationStatus,
  requestBrowserNotifications,
  sendDuePlantsBrowserNotification,
  type BrowserNotificationSupport,
  type DuePlantAlert,
  type NextScheduledAlertInfo,
  type NotificationHistoryMap,
} from '../utils/reminders';
import {
  loadNotifiedPlantsMap,
  loadSnoozedPlantsMap,
  saveNotifiedPlantsMap,
  saveSnoozedPlantsMap,
} from '../utils/storage';

interface UseWateringNotificationsOptions {
  plants: Plant[];
  todayKey: string;
  remindersEnabled: boolean;
  reminderHour: number;
  intervalOverrides?: Record<string, number>;
  onUpdatePrefs: (prefs: { remindersEnabled: boolean; reminderHour: number }) => void;
  onSelectPlant: (plantId: string) => void;
  onNotifyToast: (message: string) => void;
}

export interface WateringNotificationsController {
  permission: BrowserNotificationSupport;
  dueAlerts: DuePlantAlert[];
  activeBannerAlerts: DuePlantAlert[];
  nextScheduledAlert: NextScheduledAlertInfo | null;
  statusMessage: string;
  enableReminders: () => Promise<void>;
  disableReminders: () => void;
  triggerAlertNow: () => void;
  snoozePlantToday: (plantId: string) => void;
  snoozeAllToday: () => void;
}

export function useWateringNotifications({
  plants,
  todayKey,
  remindersEnabled,
  reminderHour,
  intervalOverrides,
  onUpdatePrefs,
  onSelectPlant,
  onNotifyToast,
}: UseWateringNotificationsOptions): WateringNotificationsController {
  const [permission, setPermission] = useState<BrowserNotificationSupport>(() =>
    getBrowserNotificationStatus()
  );
  const [now, setNow] = useState<Date>(() => new Date());
  const [notifiedMap, setNotifiedMap] = useState<NotificationHistoryMap>(() =>
    loadNotifiedPlantsMap(todayKey)
  );
  const [snoozedMap, setSnoozedMap] = useState<NotificationHistoryMap>(() =>
    loadSnoozedPlantsMap(todayKey)
  );
  const [statusMessage, setStatusMessage] = useState('');

  const notifiedMapRef = useRef(notifiedMap);
  notifiedMapRef.current = notifiedMap;

  const onSelectPlantRef = useRef(onSelectPlant);
  onSelectPlantRef.current = onSelectPlant;

  // Periodic 60-second clock tick + visibility refresh so reminders fire automatically on schedule
  useEffect(() => {
    const syncClockAndPermission = () => {
      setNow(new Date());
      setPermission(getBrowserNotificationStatus());
    };

    const intervalId = window.setInterval(syncClockAndPermission, 60_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClockAndPermission();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const evaluation = useMemo(
    () => evaluateDueWateringAlerts(plants, now, reminderHour, notifiedMap, intervalOverrides),
    [plants, now, reminderHour, notifiedMap, intervalOverrides]
  );

  const activeBannerAlerts = useMemo(() => {
    if (!remindersEnabled) return [];
    return evaluation.dueAlerts.filter((alert) => snoozedMap[alert.plant.id] !== evaluation.todayKey);
  }, [remindersEnabled, evaluation.dueAlerts, evaluation.todayKey, snoozedMap]);

  // Automatic browser Notification dispatch when reminders are enabled and plants are newly due
  useEffect(() => {
    if (!remindersEnabled) return;
    if (evaluation.pendingToNotify.length === 0) return;

    const currentPerm = getBrowserNotificationStatus();
    setPermission(currentPerm);

    if (currentPerm === 'granted') {
      const result = sendDuePlantsBrowserNotification(plants, evaluation.todayKey, {
        targetAlerts: evaluation.pendingToNotify,
        onNotificationClick: (plantId) => onSelectPlantRef.current(plantId),
      });

      if (result.sent && result.alertedPlantIds.length > 0) {
        const nextMap: NotificationHistoryMap = { ...notifiedMapRef.current };
        for (const id of result.alertedPlantIds) {
          nextMap[id] = evaluation.todayKey;
        }
        setNotifiedMap(nextMap);
        saveNotifiedPlantsMap(nextMap);
      }
    }
  }, [remindersEnabled, evaluation.pendingToNotify, evaluation.todayKey, plants]);

  const enableReminders = useCallback(async () => {
    let nextPermission = getBrowserNotificationStatus();
    if (nextPermission === 'default') {
      nextPermission = await requestBrowserNotifications();
    }
    setPermission(nextPermission);
    setNow(new Date());

    // Clear today's snooze so newly enabled alerts surface immediately if any plants are due
    setSnoozedMap({});
    saveSnoozedPlantsMap({});

    onUpdatePrefs({ remindersEnabled: true, reminderHour });

    const freshEval = evaluateDueWateringAlerts(plants, new Date(), reminderHour, {}, intervalOverrides);

    if (nextPermission === 'granted') {
      const result = sendDuePlantsBrowserNotification(plants, freshEval.todayKey, {
        targetAlerts: freshEval.dueAlerts,
        onNotificationClick: (plantId) => onSelectPlantRef.current(plantId),
      });
      if (result.sent && result.alertedPlantIds.length > 0) {
        const nextMap: NotificationHistoryMap = { ...notifiedMapRef.current };
        for (const id of result.alertedPlantIds) {
          nextMap[id] = freshEval.todayKey;
        }
        setNotifiedMap(nextMap);
        saveNotifiedPlantsMap(nextMap);
      }
      setStatusMessage(result.message);
      onNotifyToast(result.message);
    } else if (nextPermission === 'denied') {
      const msg =
        'Browser pop-up alerts are blocked in site settings. In-app watering alerts are now active.';
      setStatusMessage(msg);
      onNotifyToast(msg);
    } else {
      const msg =
        freshEval.dueAlerts.length > 0
          ? `Watering alerts active for ${freshEval.dueAlerts.length} due ${freshEval.dueAlerts.length === 1 ? 'plant' : 'plants'}.`
          : 'Automatic watering alerts enabled.';
      setStatusMessage(msg);
      onNotifyToast(msg);
    }
  }, [intervalOverrides, onNotifyToast, onUpdatePrefs, plants, reminderHour]);

  const disableReminders = useCallback(() => {
    onUpdatePrefs({ remindersEnabled: false, reminderHour });
    const msg = 'Automatic watering alerts paused.';
    setStatusMessage(msg);
    onNotifyToast(msg);
  }, [onNotifyToast, onUpdatePrefs, reminderHour]);

  const triggerAlertNow = useCallback(() => {
    const freshNow = new Date();
    setNow(freshNow);
    const freshEval = evaluateDueWateringAlerts(plants, freshNow, reminderHour, {}, intervalOverrides);

    // Un-snooze due plants so the in-app banner is also visible when testing alerts
    setSnoozedMap({});
    saveSnoozedPlantsMap({});

    const currentPerm = getBrowserNotificationStatus();
    setPermission(currentPerm);

    if (currentPerm === 'granted') {
      const result = sendDuePlantsBrowserNotification(plants, freshEval.todayKey, {
        targetAlerts: freshEval.dueAlerts,
        onNotificationClick: (plantId) => onSelectPlantRef.current(plantId),
      });
      setStatusMessage(result.message);
      onNotifyToast(result.message);
      return;
    }

    const msg =
      freshEval.dueAlerts.length === 0
        ? 'All plants are currently on schedule — none need water right now.'
        : `${freshEval.dueAlerts.length} ${freshEval.dueAlerts.length === 1 ? 'plant needs' : 'plants need'} water right now (shown in the watering alert banner).`;
    setStatusMessage(msg);
    onNotifyToast(msg);
  }, [intervalOverrides, onNotifyToast, plants, reminderHour]);

  const snoozePlantToday = useCallback(
    (plantId: string) => {
      setSnoozedMap((prev) => {
        const next = { ...prev, [plantId]: evaluation.todayKey };
        saveSnoozedPlantsMap(next);
        return next;
      });
    },
    [evaluation.todayKey]
  );

  const snoozeAllToday = useCallback(() => {
    setSnoozedMap((prev) => {
      const next = { ...prev };
      for (const alert of evaluation.dueAlerts) {
        next[alert.plant.id] = evaluation.todayKey;
      }
      saveSnoozedPlantsMap(next);
      return next;
    });
    onNotifyToast('Watering alerts dismissed for today.');
  }, [evaluation.dueAlerts, evaluation.todayKey, onNotifyToast]);

  return {
    permission,
    dueAlerts: evaluation.dueAlerts,
    activeBannerAlerts,
    nextScheduledAlert: evaluation.nextScheduledAlert,
    statusMessage,
    enableReminders,
    disableReminders,
    triggerAlertNow,
    snoozePlantToday,
    snoozeAllToday,
  };
}
