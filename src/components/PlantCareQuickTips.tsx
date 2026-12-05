import { useMemo } from 'react';
import {
  Droplets,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import type { Plant } from '../types/plant';
import { buildPlantCareQuickTips, type PlantQuickTip } from '../utils/plantLogic';

interface PlantCareQuickTipsProps {
  plant: Plant;
  todayKey: string;
}

function renderTipIcon(tip: PlantQuickTip) {
  switch (tip.id) {
    case 'light':
      return <Sun className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />;
    case 'watering':
      return <Droplets className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />;
    case 'soil':
      return <Layers className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />;
    case 'humidity':
      return <Wind className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />;
    case 'fertilizing':
      return <Sparkles className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />;
    case 'pet_safety':
      if (tip.tone === 'safe') {
        return <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />;
      }
      if (tip.tone === 'caution') {
        return <ShieldAlert className="w-3.5 h-3.5 text-[#B45309]" aria-hidden="true" />;
      }
      return <ShieldCheck className="w-3.5 h-3.5 text-[#525E56]" aria-hidden="true" />;
  }
}

export function PlantCareQuickTips({ plant, todayKey }: PlantCareQuickTipsProps) {
  const tips = useMemo(
    () => buildPlantCareQuickTips(plant, todayKey),
    [plant, todayKey]
  );

  return (
    <section
      aria-label="Plant care quick-tips"
      data-testid="plant-care-quick-tips"
      className="pt-6 border-t border-[#E2E6DF] space-y-4"
    >
      <div>
        <h3 className="font-display text-lg font-semibold text-[#141A16]">
          Plant Care Quick-Tips
        </h3>
        <p className="text-xs text-[#525E56] mt-0.5">
          Species-specific essentials for {plant.commonName}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {tips.map((tip) => {
          const summaryToneClass =
            tip.tone === 'safe'
              ? 'text-[#15803D]'
              : tip.tone === 'caution'
              ? 'text-[#B45309]'
              : 'text-[#141A16]';

          return (
            <article
              key={tip.id}
              data-testid={`quick-tip-${tip.id}`}
              className="bg-white border border-[#E2E6DF] rounded-xl p-4 flex flex-col gap-1.5"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#525E56]">
                {renderTipIcon(tip)}
                <span>{tip.label}</span>
              </div>
              <p
                className={`text-sm font-semibold leading-snug ${summaryToneClass} ${
                  tip.monoSummary ? 'font-mono tabular-nums' : ''
                }`}
              >
                {tip.summary}
              </p>
              <p className="text-xs text-[#525E56] leading-relaxed">
                {tip.detail}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
