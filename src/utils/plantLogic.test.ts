import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData } from '../data/seedPlants';
import {
  addDaysToDateKey,
  applyCareLogEvent,
  buildPlantFromDiagnosis,
  diffDaysBetweenKeys,
  filterPlants,
  getCollectionSummary,
  getWateringStatus,
  sortPlantsForSchedule,
  validateManualPlantInput,
} from './plantLogic';
import type { PlantDiagnosis } from '../types/plant';

const TODAY = '2026-12-04';

test('date key arithmetic handles month and year boundaries cleanly', () => {
  assert.equal(addDaysToDateKey('2026-12-28', 5), '2027-01-02');
  assert.equal(addDaysToDateKey('2026-03-01', -1), '2026-02-28');
  assert.equal(diffDaysBetweenKeys('2026-12-01', '2026-12-04'), 3);
  assert.equal(diffDaysBetweenKeys('2026-12-06', '2026-12-04'), -2);
});

test('getWateringStatus classifies overdue, due today, upcoming, and scheduled plants', () => {
  const { plants } = createSeedData(TODAY);
  const byId = Object.fromEntries(plants.map((p) => [p.id, p]));

  const fiddle = getWateringStatus(byId['plant-fiddle-fig'], TODAY);
  assert.equal(fiddle.urgency, 'overdue');
  assert.equal(fiddle.daysUntilDue, -2);
  assert.equal(fiddle.label, 'Overdue by 2 days');

  const calathea = getWateringStatus(byId['plant-calathea-orbifolia'], TODAY);
  assert.equal(calathea.urgency, 'due_today');
  assert.equal(calathea.daysUntilDue, 0);
  assert.equal(calathea.label, 'Due today');

  const monstera = getWateringStatus(byId['plant-monstera-deliciosa'], TODAY);
  assert.equal(monstera.urgency, 'upcoming');
  assert.equal(monstera.daysUntilDue, 2);

  const snake = getWateringStatus(byId['plant-snake-plant'], TODAY);
  assert.equal(snake.urgency, 'scheduled');
  assert.equal(snake.daysUntilDue, 9);
});

test('applyCareLogEvent updates watering date and recalculates collection summary', () => {
  const { plants, logs } = createSeedData(TODAY);
  const beforeSummary = getCollectionSummary(plants, TODAY);
  assert.equal(beforeSummary.overdueCount, 1);
  assert.equal(beforeSummary.dueCount, 2);

  const result = applyCareLogEvent(
    plants,
    logs,
    {
      plantId: 'plant-fiddle-fig',
      action: 'watered',
      date: TODAY,
      note: 'Deep watering after soil check.',
    },
    () => 'log-test-water'
  );

  const updatedFiddle = result.plants.find((p) => p.id === 'plant-fiddle-fig')!;
  assert.equal(updatedFiddle.lastWateredDate, TODAY);
  assert.equal(getWateringStatus(updatedFiddle, TODAY).daysUntilDue, 8);
  assert.equal(result.logs.length, logs.length + 1);
  assert.equal(result.logs[0].id, 'log-test-water');

  const afterSummary = getCollectionSummary(result.plants, TODAY);
  assert.equal(afterSummary.overdueCount, 0);
  assert.equal(afterSummary.dueCount, 1);
});

test('sortPlantsForSchedule orders most overdue plants first', () => {
  const { plants } = createSeedData(TODAY);
  const sorted = sortPlantsForSchedule(plants, TODAY);
  assert.equal(sorted[0].id, 'plant-fiddle-fig');
  assert.equal(sorted[1].id, 'plant-calathea-orbifolia');
  assert.equal(sorted[sorted.length - 1].id, 'plant-snake-plant');
});

test('filterPlants filters by room, status bucket, and search query', () => {
  const { plants } = createSeedData(TODAY);

  const dueOnly = filterPlants(plants, { query: '', room: 'all', status: 'due' }, TODAY);
  assert.equal(dueOnly.length, 2);

  const attentionOnly = filterPlants(plants, { query: '', room: 'all', status: 'attention' }, TODAY);
  assert.equal(attentionOnly.length, 1);
  assert.equal(attentionOnly[0].id, 'plant-fiddle-fig');

  const studySearch = filterPlants(plants, { query: 'pothos', room: 'Study', status: 'all' }, TODAY);
  assert.equal(studySearch.length, 1);
  assert.equal(studySearch[0].id, 'plant-pothos-marble');
});

test('buildPlantFromDiagnosis and manual validation reject missing required inputs', () => {
  const sampleDiag: PlantDiagnosis = {
    isPlantPhoto: true,
    commonName: 'ZZ Plant',
    botanicalName: 'Zamioculcas zamiifolia',
    family: 'Araceae',
    confidenceLabel: 'High',
    healthStatus: 'healthy',
    healthHeadline: 'Glossy firm leaflets',
    diagnosisSummary: 'Strong upright stems with healthy waxy luster.',
    observedSigns: ['Glossy dark leaflets'],
    actionPlan: ['Water sparingly every 14 days'],
    lightLevel: 'low',
    lightGuidance: 'Tolerates low to bright indirect light.',
    wateringIntervalDays: 14,
    wateringCue: 'Soil completely dry',
    wateringMethod: 'Light drench with full drainage.',
    humidityRange: '30–50%',
    soilMix: 'Well-draining indoor mix with perlite',
    fertilizingSchedule: 'Twice a year in spring/summer',
    petSafety: 'Toxic to pets if ingested.',
  };

  const missingRoom = buildPlantFromDiagnosis(sampleDiag, {
    nickname: 'Hallway ZZ',
    room: '   ',
    photoUrl: '',
    todayKey: TODAY,
  });
  assert.equal(missingRoom.ok, false);

  const saved = buildPlantFromDiagnosis(sampleDiag, {
    nickname: 'Hallway ZZ',
    room: 'Entryway',
    photoUrl: '/test.jpg',
    todayKey: TODAY,
    id: 'plant-zz',
  });
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.equal(saved.plant.id, 'plant-zz');
    assert.equal(saved.plant.wateringIntervalDays, 14);
    assert.equal(saved.initialLog.action, 'diagnosed');
  }

  assert.equal(
    validateManualPlantInput({
      commonName: '',
      botanicalName: '',
      room: 'Study',
      wateringIntervalDays: 7,
    }).ok,
    false
  );
  assert.equal(
    validateManualPlantInput({
      commonName: 'Peace Lily',
      botanicalName: 'Spathiphyllum',
      room: 'Bedroom',
      wateringIntervalDays: 60,
    }).ok,
    false
  );
  assert.equal(
    validateManualPlantInput({
      commonName: 'Peace Lily',
      botanicalName: 'Spathiphyllum',
      room: 'Bedroom',
      wateringIntervalDays: 6,
    }).ok,
    true
  );
});

test('buildWateringFrequencySeries aggregates 30-day watering counts and filters by plant', async () => {
  const { buildWateringFrequencySeries, getWateringFrequencySummary } = await import('./plantLogic');
  const { plants, logs } = createSeedData(TODAY);

  const allSeries = buildWateringFrequencySeries(logs, TODAY, { plantId: 'all', days: 30 });
  assert.equal(allSeries.length, 30);
  assert.equal(allSeries[0].date, addDaysToDateKey(TODAY, -29));
  assert.equal(allSeries[29].date, TODAY);

  const monstera = plants.find((p) => p.id === 'plant-monstera-deliciosa')!;
  const monsteraSeries = buildWateringFrequencySeries(logs, TODAY, {
    plantId: monstera.id,
    days: 30,
  });
  const summary = getWateringFrequencySummary(monsteraSeries, monstera);
  // Seed has 4 watered entries for Monstera in the last 30 days (-5, -12, -19, -26); fertilized entry on -19 is excluded
  assert.equal(summary.totalWaterings, 4);
  assert.equal(summary.activeDays, 4);
  assert.equal(summary.averageGapDays, 7);
  assert.equal(summary.targetPer30Days, 4);
});

test('generateWateringIcs creates valid recurring VCALENDAR events for all plants', async () => {
  const { generateWateringIcs } = await import('./reminders');
  const { plants } = createSeedData(TODAY);
  const ics = generateWateringIcs(plants, TODAY, 9, new Date('2026-12-04T15:00:00.000Z'));

  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  // Overdue Fiddle Leaf Fig starts today at 09:00 with 8-day recurrence
  assert.match(ics, /SUMMARY:Water Fiddle Leaf Fig \(Living Room\)/);
  assert.match(ics, /DTSTART:20261204T090000/);
  assert.match(ics, /RRULE:FREQ=DAILY;INTERVAL=8/);
  // Monstera due in 2 days (Dec 6) with 7-day recurrence
  assert.match(ics, /DTSTART:20261206T090000/);
  assert.match(ics, /RRULE:FREQ=DAILY;INTERVAL=7/);
});

test('getPlantCarePhotoLogs filters by plant and sorts chronologically (oldest/newest) with same-day tie-breaking', async () => {
  const { getPlantCarePhotoLogs } = await import('./plantLogic');
  const sampleLogs = [
    {
      id: 'l-no-photo',
      plantId: 'plant-a',
      action: 'watered' as const,
      date: '2026-11-20',
      note: 'No photo attached',
      createdAt: '2026-11-20T09:00:00.000Z',
    },
    {
      id: 'l-other-plant',
      plantId: 'plant-b',
      action: 'diagnosed' as const,
      date: '2026-11-22',
      note: 'Different plant photo',
      photoUrl: '/other.jpg',
      createdAt: '2026-11-22T09:00:00.000Z',
    },
    {
      id: 'l-newest',
      plantId: 'plant-a',
      action: 'note' as const,
      date: '2026-12-02',
      note: 'Afternoon check',
      photoUrl: '/dec2-pm.jpg',
      createdAt: '2026-12-02T16:30:00.000Z',
    },
    {
      id: 'l-oldest',
      plantId: 'plant-a',
      action: 'diagnosed' as const,
      date: '2026-11-15',
      note: 'Initial scan',
      photoUrl: '/nov15.jpg',
      createdAt: '2026-11-15T10:00:00.000Z',
    },
    {
      id: 'l-same-day-early',
      plantId: 'plant-a',
      action: 'watered' as const,
      date: '2026-12-02',
      note: 'Morning soak',
      photoUrl: '/dec2-am.jpg',
      createdAt: '2026-12-02T08:15:00.000Z',
    },
  ];

  const chronological = getPlantCarePhotoLogs(sampleLogs, 'plant-a', 'oldest');
  assert.deepEqual(
    chronological.map((item) => item.id),
    ['l-oldest', 'l-same-day-early', 'l-newest']
  );

  const reverseChronological = getPlantCarePhotoLogs(sampleLogs, 'plant-a', 'newest');
  assert.deepEqual(
    reverseChronological.map((item) => item.id),
    ['l-newest', 'l-same-day-early', 'l-oldest']
  );

  assert.equal(getPlantCarePhotoLogs(sampleLogs, 'plant-missing', 'oldest').length, 0);
});

test('buildPlantCareQuickTips produces tailored soil, humidity, light, watering, fertilizing, and pet-safety cards', async () => {
  const { buildPlantCareQuickTips } = await import('./plantLogic');
  const { plants } = createSeedData(TODAY);
  const byId = Object.fromEntries(plants.map((p) => [p.id, p]));

  const fiddleTips = buildPlantCareQuickTips(byId['plant-fiddle-fig'], TODAY);
  assert.equal(fiddleTips.length, 6);
  const fiddleByKey = Object.fromEntries(fiddleTips.map((t) => [t.id, t]));
  assert.equal(fiddleByKey.soil.summary, 'Chunky aerated blend');
  assert.equal(fiddleByKey.humidity.summary, '45–60%');
  assert.equal(fiddleByKey.pet_safety.tone, 'caution');
  assert.equal(fiddleByKey.pet_safety.summary, 'Toxic to pets');

  const calatheaTips = buildPlantCareQuickTips(byId['plant-calathea-orbifolia'], TODAY);
  const calatheaByKey = Object.fromEntries(calatheaTips.map((t) => [t.id, t]));
  assert.equal(calatheaByKey.soil.summary, 'Even-moisture organic mix');
  assert.equal(calatheaByKey.humidity.summary, '55–70%');
  assert.match(calatheaByKey.humidity.detail, /elevated ambient humidity/i);
  assert.equal(calatheaByKey.pet_safety.tone, 'safe');
  assert.equal(calatheaByKey.pet_safety.summary, 'Pet-safe');

  const snakeTips = buildPlantCareQuickTips(byId['plant-snake-plant'], TODAY);
  const snakeByKey = Object.fromEntries(snakeTips.map((t) => [t.id, t]));
  assert.equal(snakeByKey.soil.summary, 'Fast-draining gritty mix');
  assert.match(snakeByKey.humidity.detail, /dry indoor air/i);
  assert.equal(snakeByKey.pet_safety.summary, 'Mildly toxic to pets');
});

test('evaluateDueWateringAlerts schedules alerts from lastWateredDate + wateringIntervalDays with reminderHour and deduplication', async () => {
  const { evaluateDueWateringAlerts } = await import('./reminders');
  const { plants } = createSeedData(TODAY);

  // Morning BEFORE 9:00 AM reminderHour (e.g. 07:30 local):
  // - Fiddle Leaf Fig is overdue by 2 days -> ready to notify immediately
  // - Orbifolia Prayer Plant is due today -> in dueAlerts, waits until 09:00 for pendingToNotify
  const earlyMorning = new Date(2026, 11, 4, 7, 30, 0);
  const beforeHour = evaluateDueWateringAlerts(plants, earlyMorning, 9, {});
  assert.equal(beforeHour.dueAlerts.length, 2);
  assert.deepEqual(
    beforeHour.pendingToNotify.map((a) => a.plant.id),
    ['plant-fiddle-fig']
  );
  assert.equal(beforeHour.nextScheduledAlert?.plant.id, 'plant-calathea-orbifolia');

  // At 09:05 local -> both overdue and due-today plants are pending to notify
  const afterHour = evaluateDueWateringAlerts(plants, new Date(2026, 11, 4, 9, 5, 0), 9, {});
  assert.deepEqual(
    afterHour.pendingToNotify.map((a) => a.plant.id),
    ['plant-fiddle-fig', 'plant-calathea-orbifolia']
  );
  assert.equal(afterHour.nextScheduledAlert?.plant.id, 'plant-monstera-deliciosa');

  // Deduplication: once notified today, excluded from pendingToNotify until tomorrow
  const deduped = evaluateDueWateringAlerts(plants, new Date(2026, 11, 4, 10, 0, 0), 9, {
    'plant-fiddle-fig': TODAY,
    'plant-calathea-orbifolia': TODAY,
  });
  assert.equal(deduped.dueAlerts.length, 2);
  assert.equal(deduped.pendingToNotify.length, 0);

  // After watering Fiddle Leaf Fig today -> removed from dueAlerts immediately
  const wateredPlants = plants.map((p) =>
    p.id === 'plant-fiddle-fig' ? { ...p, lastWateredDate: TODAY } : p
  );
  const afterWatering = evaluateDueWateringAlerts(
    wateredPlants,
    new Date(2026, 11, 4, 10, 0, 0),
    9,
    {}
  );
  assert.deepEqual(
    afterWatering.dueAlerts.map((a) => a.plant.id),
    ['plant-calathea-orbifolia']
  );
});


