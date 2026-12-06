import { useState } from 'react';
import {
  AlertTriangle,
  CloudSun,
  Droplets,
  Flame,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  Thermometer,
  X,
} from 'lucide-react';
import type { LocalWeatherController } from '../hooks/useLocalWeather';
import { formatTemperature } from '../utils/weatherLogic';

interface WeatherWateringPanelProps {
  weatherController: LocalWeatherController;
  totalPlants: number;
}

export function WeatherWateringPanel({
  weatherController,
  totalPlants,
}: WeatherWateringPanelProps) {
  const {
    weather,
    prefs,
    climate,
    adjustedCount,
    loading,
    locating,
    error,
    fetchByQuery,
    fetchByGeolocation,
    refreshWeather,
    setAutoAdjustEnabled,
    setUnit,
    clearLocation,
  } = weatherController;

  const [cityInput, setCityInput] = useState('');
  const [editingLocation, setEditingLocation] = useState(false);

  async function handleSubmitCity(e: React.FormEvent) {
    e.preventDefault();
    await fetchByQuery(cityInput);
    if (cityInput.trim()) {
      setEditingLocation(false);
    }
  }

  const tierToneColor =
    climate?.tier === 'heatwave'
      ? 'text-[#B91C1C]'
      : climate?.tier === 'warm_dry' || climate?.tier === 'dry_air'
      ? 'text-[#B45309]'
      : climate?.tier === 'cool_humid'
      ? 'text-[#1F4E3D]'
      : 'text-[#15803D]';

  const advisoryBorderClass =
    climate?.tier === 'heatwave'
      ? 'border-l-[#B91C1C] bg-[#FDF6F6]'
      : climate?.tier === 'warm_dry' || climate?.tier === 'dry_air'
      ? 'border-l-[#B45309] bg-[#FDF9F1]'
      : 'border-l-[#1F4E3D] bg-[#F4F7F5]';

  return (
    <section
      aria-label="Local weather and heatwave watering adjustment"
      data-testid="weather-panel"
      className="bg-white border border-[#E2E6DF] rounded-xl px-5 py-4 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 className="text-sm font-semibold text-[#141A16] inline-flex items-center gap-1.5">
              {climate?.heatwaveActive ? (
                <Flame className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
              ) : (
                <CloudSun className="w-4 h-4 text-[#1F4E3D]" aria-hidden="true" />
              )}
              <span>Local Weather &amp; Heatwave Adjustment</span>
            </h2>
            {climate && (
              <>
                <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                <span data-testid="weather-climate-tier" className={`text-xs font-semibold ${tierToneColor}`}>
                  {climate.label}
                </span>
              </>
            )}
          </div>
          <p className="text-xs text-[#525E56]">
            {weather
              ? `Live conditions for ${weather.locationName} (${weather.conditionText}). Shortens watering intervals automatically during heatwaves and dry spells.`
              : 'Connect local temperature and humidity to suggest more frequent watering during heatwaves or dry weather.'}
          </p>
        </div>

        {weather && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Temperature unit"
              className="inline-flex items-center p-0.5 bg-[#ECEFE9] rounded-md"
            >
              <button
                type="button"
                onClick={() => setUnit('F')}
                aria-pressed={prefs.unit === 'F'}
                className={`px-2 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                  prefs.unit === 'F' ? 'bg-white text-[#141A16] shadow-xs' : 'text-[#525E56]'
                }`}
              >
                °F
              </button>
              <button
                type="button"
                onClick={() => setUnit('C')}
                aria-pressed={prefs.unit === 'C'}
                className={`px-2 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                  prefs.unit === 'C' ? 'bg-white text-[#141A16] shadow-xs' : 'text-[#525E56]'
                }`}
              >
                °C
              </button>
            </div>

            <button
              type="button"
              onClick={() => setEditingLocation((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#1F4E3D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
              <span>{editingLocation ? 'Cancel' : 'Change City'}</span>
            </button>

            <button
              type="button"
              onClick={() => void refreshWeather()}
              disabled={loading}
              aria-label="Refresh local weather"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#DFE9E3] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={clearLocation}
              aria-label="Clear weather location"
              className="p-1.5 text-[#525E56] hover:text-[#B91C1C] bg-white border border-[#D4DBD1] hover:border-[#B91C1C] rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Location Input Form (Initial State or Change City) */}
      {(!weather || editingLocation) && (
        <form
          onSubmit={handleSubmitCity}
          noValidate
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1"
        >
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#6B776F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="weather-location-input" className="sr-only">
              City or postal code
            </label>
            <input
              id="weather-location-input"
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="Enter city or postal code (e.g. Phoenix, AZ or London)"
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || locating}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Checking...</span>
              </>
            ) : (
              <span>Check Weather</span>
            )}
          </button>

          <button
            type="button"
            onClick={fetchByGeolocation}
            disabled={loading || locating}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#1F4E3D] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
            <span>{locating ? 'Locating...' : 'Use My Location'}</span>
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-[#B91C1C]">
          {error}
        </p>
      )}

      {/* Live Weather Metrics + Auto-Adjust Controls */}
      {weather && climate && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[#ECEFE9]">
            <div>
              <span className="text-xs text-[#525E56] inline-flex items-center gap-1">
                <Thermometer className="w-3.5 h-3.5 text-[#6C7870]" aria-hidden="true" />
                <span>Temperature</span>
              </span>
              <p
                data-testid="weather-temp-value"
                className="font-mono text-lg font-semibold text-[#141A16] tabular-nums mt-0.5"
              >
                {formatTemperature(weather.temperatureC, prefs.unit)}
              </p>
              <p className="text-xs text-[#525E56] tabular-nums">
                Feels like {formatTemperature(weather.feelsLikeC, prefs.unit)}
              </p>
            </div>

            <div>
              <span className="text-xs text-[#525E56] inline-flex items-center gap-1">
                <Droplets className="w-3.5 h-3.5 text-[#6C7870]" aria-hidden="true" />
                <span>Relative Humidity</span>
              </span>
              <p
                data-testid="weather-humidity-value"
                className="font-mono text-lg font-semibold text-[#141A16] tabular-nums mt-0.5"
              >
                {weather.relativeHumidity}%
              </p>
              <p className="text-xs text-[#525E56] tabular-nums">
                3-day low: {weather.forecastMinHumidity}%
              </p>
            </div>

            <div>
              <span className="text-xs text-[#525E56]">3-Day Peak High</span>
              <p
                data-testid="weather-peak-value"
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  climate.heatwaveActive ? 'text-[#B91C1C]' : 'text-[#141A16]'
                }`}
              >
                {formatTemperature(climate.peakTempC, prefs.unit)}
              </p>
              <p className="text-xs text-[#525E56]">
                {climate.heatwaveActive ? 'Heatwave threshold met' : 'Next 72 hours'}
              </p>
            </div>

            <div className="flex flex-col justify-between">
              <span className="text-xs text-[#525E56]">Adaptive Schedule</span>
              <label className="mt-1 inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prefs.autoAdjustEnabled}
                  onChange={(e) => setAutoAdjustEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#1F4E3D] rounded cursor-pointer"
                />
                <span className="text-xs font-medium text-[#141A16]">
                  Auto-adjust schedules
                </span>
              </label>
              <p data-testid="weather-adjusted-count" className="text-xs text-[#525E56] tabular-nums mt-0.5">
                {!prefs.autoAdjustEnabled
                  ? 'Paused (using base intervals)'
                  : adjustedCount > 0
                  ? `${adjustedCount} of ${totalPlants} ${totalPlants === 1 ? 'plant' : 'plants'} adjusted`
                  : 'Baseline cadence optimal'}
              </p>
            </div>
          </div>

          {/* Climate Guidance Callout */}
          <div className={`border-l-2 rounded-r-lg px-3.5 py-2.5 text-xs ${advisoryBorderClass}`}>
            <p className="font-semibold text-[#141A16]">{climate.headline}</p>
            <p className="text-[#37423B] mt-0.5 leading-relaxed">{climate.guidance}</p>
          </div>

          {/* Active Official Public Weather Alerts (with mandatory source attribution link) */}
          {weather.publicAlerts.length > 0 && (
            <div className="space-y-2 pt-1">
              {weather.publicAlerts.map((alert) => (
                <div
                  key={alert.alertId}
                  className="border border-[#E5C6C6] bg-[#FDF6F6] rounded-lg px-3.5 py-2.5 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-[#B91C1C]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{alert.title}</span>
                    {alert.areaName && (
                      <span className="font-normal text-[#525E56]">· {alert.areaName}</span>
                    )}
                  </div>
                  {alert.description && (
                    <p className="text-[#37423B] leading-relaxed">{alert.description}</p>
                  )}
                  <p className="text-[#525E56]">
                    Source:{' '}
                    <a
                      href={alert.dataSource.authorityUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-medium text-[#141A16] hover:text-[#1F4E3D]"
                    >
                      {alert.dataSource.name}
                    </a>
                  </p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
