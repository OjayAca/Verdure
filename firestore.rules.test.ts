import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static security-rule invariant verification against the Dirty Dozen payloads
 * documented in security_spec.md. Verifies that every structural security gate
 * required by the Eight Pillars is present in the ruleset.
 */
const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const activeRules = fs.existsSync(rulesPath)
  ? fs.readFileSync(rulesPath, 'utf8')
  : fs.readFileSync(draftPath, 'utf8');

test('Pillar 0: global default-deny catch-all exists at top of rules', () => {
  assert.match(activeRules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Pillar 1 & 3: verified identity, owner checks, Master Gate, and ID hardening', () => {
  assert.match(activeRules, /request\.auth\.token\.email_verified == true/);
  assert.match(activeRules, /function isValidId\(id\)/);
  assert.match(activeRules, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(activeRules, /userProfileExists\(userId\)/);
  assert.match(activeRules, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/plants\/\$\(incoming\(\)\.plantId\)\)/);
});

test('Pillar 2 & 4: validation blueprints called on create and update with action-based affectedKeys allowlists', () => {
  assert.match(activeRules, /isValidUserProfile\(incoming\(\), userId\)/);
  assert.match(activeRules, /isValidPlant\(incoming\(\), userId\)/);
  assert.match(activeRules, /isValidCareLog\(incoming\(\), userId\)/);
  assert.match(activeRules, /isValidPlantPhoto\(incoming\(\), userId\)/);
  assert.match(activeRules, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);
  assert.match(activeRules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(activeRules, /incoming\(\)\.updatedAt == request\.time/);
});

test('Pillar 5, 6 & 8: bounded arrays, no user list scraping, and resource.data owner checks on list', () => {
  assert.match(activeRules, /isValidBoundedStringList\(data\.observedSigns, 8\)/);
  assert.match(activeRules, /isValidBoundedStringList\(data\.actionPlan, 8\)/);
  assert.match(activeRules, /match \/users\/\{userId\}[\s\S]*?allow list: if false;/);
  assert.match(activeRules, /allow list: if isVerifiedOwner\(userId\) && resource\.data\.ownerId == request\.auth\.uid;/);
});

test('Dirty Dozen payload guard: wateringIntervalDays and photo dataUrl limits enforced', () => {
  assert.match(activeRules, /data\.wateringIntervalDays is int && data\.wateringIntervalDays >= 2 && data\.wateringIntervalDays <= 30/);
  assert.match(activeRules, /data\.dataUrl is string && data\.dataUrl\.size\(\) >= 20 && data\.dataUrl\.size\(\) <= 140000/);
});
