import { BellRing, Droplets, X } from 'lucide-react';
import type { DuePlantAlert } from '../utils/reminders';

interface WateringAlertBannerProps {
  alerts: DuePlantAlert[];
  onQuickWater: (plantId: string) => void;
  onSelectPlant: (plantId: string) => void;
  onSnoozePlant: (plantId: string) => void;
  onSnoozeAll: () => void;
}

export function WateringAlertBanner({
  alerts,
  onQuickWater,
  onSelectPlant,
  onSnoozePlant,
  onSnoozeAll,
}: WateringAlertBannerProps) {
  if (alerts.length === 0) return null;

  return (
    <section
      role="region"
      aria-label="Active watering alerts"
      data-testid="watering-alert-banner"
      className="mb-6 bg-white border border-[#C9D6CC] rounded-xl overflow-hidden"
    >
      <div className="px-5 py-3 bg-[#EEF3F0] border-b border-[#D8E2DB] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#141A16]">
          <BellRing className="w-4 h-4 text-[#1F4E3D] shrink-0" aria-hidden="true" />
          <span>
            Watering Alert · {alerts.length}{' '}
            {alerts.length === 1 ? 'plant needs' : 'plants need'} water
          </span>
        </div>

        <button
          type="button"
          onClick={onSnoozeAll}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#525E56] hover:text-[#141A16] transition-colors whitespace-nowrap cursor-pointer"
        >
          <span>Dismiss for Today</span>
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <ul className="divide-y divide-[#ECEFE9]">
        {alerts.map((alert) => {
          const isOverdue = alert.urgency === 'overdue';
          return (
            <li
              key={alert.plant.id}
              data-testid={`alert-row-${alert.plant.id}`}
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => onSelectPlant(alert.plant.id)}
                    className="text-sm font-semibold text-[#141A16] hover:text-[#1F4E3D] text-left cursor-pointer"
                  >
                    {alert.plant.commonName}
                  </button>
                  <span className="text-[#525E56]">{alert.plant.room}</span>
                  <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                  <span
                    className={`font-medium tabular-nums ${
                      isOverdue ? 'text-[#B91C1C]' : 'text-[#B45309]'
                    }`}
                  >
                    {alert.label}
                  </span>
                  <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                  <span className="font-mono text-[#525E56] tabular-nums">
                    Every {alert.plant.wateringIntervalDays}d
                  </span>
                </div>
                <p className="text-xs text-[#525E56] mt-0.5 truncate">
                  Soil check: {alert.plant.wateringCue}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onQuickWater(alert.plant.id)}
                  aria-label={`Water ${alert.plant.commonName} from alert`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Water Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSnoozePlant(alert.plant.id)}
                  aria-label={`Snooze ${alert.plant.commonName} alert for today`}
                  className="px-2.5 py-1.5 text-xs font-medium text-[#525E56] hover:text-[#141A16] bg-[#F8F9F7] hover:bg-[#ECEFE9] border border-[#D4DBD1] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Snooze
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
