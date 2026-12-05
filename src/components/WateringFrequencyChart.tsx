import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CareLogEntry, Plant } from '../types/plant';
import {
  buildWateringFrequencySeries,
  getWateringFrequencySummary,
  type WateringFrequencyPoint,
} from '../utils/plantLogic';

interface WateringFrequencyChartProps {
  plants: Plant[];
  logs: CareLogEntry[];
  todayKey: string;
  selectedPlantId: string;
  onSelectPlantId: (plantId: string) => void;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: WateringFrequencyPoint }>;
  plantNamesById: Record<string, string>;
}

function WateringTooltip({ active, payload, plantNamesById }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  const plantNames = point.plantIds
    .map((id) => plantNamesById[id])
    .filter(Boolean);

  return (
    <div className="bg-white border border-[#D4DBD1] rounded-lg px-3.5 py-2.5 shadow-sm text-xs">
      <div className="font-mono font-medium text-[#141A16] tabular-nums">
        {point.label} · {point.date}
      </div>
      <div className="mt-1 font-semibold text-[#1F4E3D] tabular-nums">
        {point.count === 0
          ? 'No watering logged'
          : point.count === 1
          ? '1 watering'
          : `${point.count} waterings`}
      </div>
      {plantNames.length > 0 && (
        <div className="mt-1 text-[#525E56] max-w-[200px] leading-snug">
          {plantNames.join(', ')}
        </div>
      )}
    </div>
  );
}

export function WateringFrequencyChart({
  plants,
  logs,
  todayKey,
  selectedPlantId,
  onSelectPlantId,
}: WateringFrequencyChartProps) {
  const plantNamesById = useMemo(
    () => Object.fromEntries(plants.map((p) => [p.id, p.commonName])),
    [plants]
  );

  const selectedPlant = useMemo(
    () => (selectedPlantId === 'all' ? null : plants.find((p) => p.id === selectedPlantId) || null),
    [plants, selectedPlantId]
  );

  const series = useMemo(
    () => buildWateringFrequencySeries(logs, todayKey, { plantId: selectedPlantId, days: 30 }),
    [logs, todayKey, selectedPlantId]
  );

  const summary = useMemo(
    () => getWateringFrequencySummary(series, selectedPlant),
    [series, selectedPlant]
  );

  const maxCount = useMemo(
    () => Math.max(1, ...series.map((point) => point.count)),
    [series]
  );

  return (
    <section
      aria-label="30-day watering frequency"
      data-testid="watering-frequency-chart"
      className="bg-white border border-[#E2E6DF] rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#141A16]">
            Watering Frequency (Last 30 Days)
          </h2>
          <p
            data-testid="watering-chart-summary"
            className="mt-1 text-xs text-[#525E56] flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums"
          >
            <span className="font-medium text-[#141A16]">
              {summary.totalWaterings}{' '}
              {summary.totalWaterings === 1 ? 'watering' : 'waterings'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {summary.activeDays} active {summary.activeDays === 1 ? 'day' : 'days'}
            </span>
            {selectedPlant && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Target ~{summary.targetPer30Days}/30d (every {selectedPlant.wateringIntervalDays}d)
                </span>
              </>
            )}
            {summary.averageGapDays !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">Avg gap {summary.averageGapDays}d</span>
              </>
            )}
          </p>
        </div>

        {plants.length > 0 && (
          <div className="shrink-0">
            <label htmlFor="chart-plant-select" className="sr-only">
              Select plant for watering chart
            </label>
            <select
              id="chart-plant-select"
              value={selectedPlantId}
              onChange={(e) => onSelectPlantId(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
            >
              <option value="all">All Plants</option>
              {plants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.commonName} ({p.room})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {summary.totalWaterings === 0 ? (
        <div className="h-[220px] flex flex-col items-center justify-center text-center border border-dashed border-[#E2E6DF] rounded-lg bg-[#FAFBF9] px-4">
          <p className="text-sm font-medium text-[#141A16]">
            No waterings recorded in the last 30 days
            {selectedPlant ? ` for ${selectedPlant.commonName}` : ''}.
          </p>
          <p className="text-xs text-[#525E56] mt-1">
            Log a watering entry below to start visualizing care cadence over time.
          </p>
        </div>
      ) : (
        <div className="h-[230px] w-full" data-testid="recharts-wrapper">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8ECE6" />
              <XAxis
                dataKey="label"
                interval="preserveStartEnd"
                minTickGap={28}
                tickLine={false}
                axisLine={{ stroke: '#E2E6DF' }}
                tick={{
                  fill: '#525E56',
                  fontSize: 11,
                  fontFamily: 'IBM Plex Mono, monospace',
                }}
                dy={6}
              />
              <YAxis
                allowDecimals={false}
                domain={[0, Math.max(2, maxCount)]}
                tickLine={false}
                axisLine={false}
                tick={{
                  fill: '#525E56',
                  fontSize: 11,
                  fontFamily: 'IBM Plex Mono, monospace',
                }}
              />
              <Tooltip
                cursor={{ fill: '#EEF3F0' }}
                content={<WateringTooltip plantNamesById={plantNamesById} />}
              />
              <Bar
                dataKey="count"
                name="Waterings"
                radius={[4, 4, 0, 0]}
                maxBarSize={18}
                isAnimationActive={false}
              >
                {series.map((entry) => (
                  <Cell
                    key={entry.date}
                    fill={entry.count > 0 ? '#1F4E3D' : '#E8ECE6'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
