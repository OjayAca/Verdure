import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData } from '../data/seedPlants';
import { getWateringStatus } from './plantLogic';
import { evaluateDueWateringAlerts } from './reminders';
import {
  assessLocalClimate,
  buildWeatherIntervalOverrides,
  computePlantWeatherAdjustment,
  formatTemperature,
  type LocalWeatherSnapshot,
} from './weatherLogic';

function makeWeather(overrides: Partial<LocalWeatherSnapshot> = {}): LocalWeatherSnapshot {
  return {
    locationName: 'Test City',
    latitude: 33.4484,
    longitude: -112.074,
    fetchedAt: '2026-07-15T18:00:00.000Z',
    conditionText: 'Sunny',
    temperatureC: 22,
    feelsLikeC: 22,
    relativeHumidity: 52,
    forecastMaxTempC: 24,
    forecastMinHumidity: 48,
    forecastDays: [],
    publicAlerts: [],
    ...overrides,
  };
}

test('assessLocalClimate detects heatwaves from extreme heat, peak forecast, or heat alerts', () => {
  const hotNow = assessLocalClimate(makeWeather({ temperatureC: 36, forecastMaxTempC: 39, relativeHumidity: 18 }));
  assert.equal(hotNow.tier, 'heatwave');
  assert.equal(hotNow.heatwaveActive, true);

  const heatAlert = assessLocalClimate(
    makeWeather({
      temperatureC: 30,
      forecastMaxTempC: 31,
      relativeHumidity: 45,
      publicAlerts: [
        {
          alertId: 'a1',
          title: 'Excessive Heat Warning',
          eventType: 'HEAT',
          severity: 'SEVERE',
          areaName: 'Phoenix Metro',
          description: 'Dangerously hot conditions.',
          dataSource: {
            name: 'National Weather Service',
            publisher: 'NOAA',
            authorityUri: 'https://www.weather.gov/',
          },
        },
      ],
    })
  );
  assert.equal(heatAlert.tier, 'heatwave');
  assert.equal(heatAlert.hasHeatAlert, true);

  const coolHumid = assessLocalClimate(
    makeWeather({ temperatureC: 11, forecastMaxTempC: 13, relativeHumidity: 84, forecastMinHumidity: 76 })
  );
  assert.equal(coolHumid.tier, 'cool_humid');
  assert.equal(coolHumid.heatwaveActive, false);

  const mild = assessLocalClimate(makeWeather());
  assert.equal(mild.tier, 'balanced');
});

test('computePlantWeatherAdjustment shortens intervals during heatwaves and extends in cool humid air', () => {
  const todayKey = '2026-07-15';
  const { plants } = createSeedData(todayKey);
  const monstera = plants.find((p) => p.commonName === 'Swiss Cheese Plant')!; // 7d, 55-70% RH
  const snake = plants.find((p) => p.commonName === 'Snake Plant')!; // 16d, 30-50% RH

  const heatwave = makeWeather({ temperatureC: 38, forecastMaxTempC: 41, relativeHumidity: 16, forecastMinHumidity: 14 });
  const monsteraHeat = computePlantWeatherAdjustment(monstera, heatwave);
  const snakeHeat = computePlantWeatherAdjustment(snake, heatwave);

  assert.ok(monsteraHeat.adjustedIntervalDays < monstera.wateringIntervalDays);
  assert.equal(monsteraHeat.adjustedIntervalDays, 5); // 7 * 0.65 = 4.55 -> 5d
  assert.ok(snakeHeat.adjustedIntervalDays < snake.wateringIntervalDays);
  assert.ok(snakeHeat.adjustedIntervalDays >= 2);
  assert.match(monsteraHeat.reason, /Heatwave/i);

  const coolHumid = makeWeather({ temperatureC: 12, forecastMaxTempC: 14, relativeHumidity: 82, forecastMinHumidity: 75 });
  const monsteraCool = computePlantWeatherAdjustment(monstera, coolHumid);
  assert.ok(monsteraCool.adjustedIntervalDays > monstera.wateringIntervalDays);

  const mild = makeWeather();
  const monsteraMild = computePlantWeatherAdjustment(monstera, mild);
  assert.equal(monsteraMild.adjustedIntervalDays, monstera.wateringIntervalDays);
  assert.equal(monsteraMild.deltaDays, 0);
});

test('heatwave overrides pull upcoming plants into due_today for both schedule and notifications', () => {
  const todayKey = '2026-07-15';
  const { plants } = createSeedData(todayKey);
  const monstera = plants.find((p) => p.commonName === 'Swiss Cheese Plant')!; // last watered 5d ago, base 7d -> due in 2d

  const baselineStatus = getWateringStatus(monstera, todayKey);
  assert.equal(baselineStatus.urgency, 'upcoming');
  assert.equal(baselineStatus.daysUntilDue, 2);

  const heatwave = makeWeather({ temperatureC: 37, forecastMaxTempC: 40, relativeHumidity: 18, forecastMinHumidity: 15 });
  const overrides = buildWeatherIntervalOverrides(plants, heatwave, true);
  assert.equal(overrides[monstera.id], 5);

  const heatStatus = getWateringStatus(monstera, todayKey, overrides[monstera.id]);
  assert.equal(heatStatus.urgency, 'due_today');
  assert.equal(heatStatus.daysUntilDue, 0);

  const alertEval = evaluateDueWateringAlerts([monstera], new Date(2026, 6, 15, 10, 0), 9, {}, overrides);
  assert.equal(alertEval.dueAlerts.length, 1);
  assert.equal(alertEval.dueAlerts[0].plant.id, monstera.id);

  // Disabling auto-adjust restores empty overrides
  assert.deepEqual(buildWeatherIntervalOverrides(plants, heatwave, false), {});
  assert.equal(formatTemperature(35, 'F'), '95°F');
  assert.equal(formatTemperature(35, 'C'), '35°C');
});
