import assert from 'node:assert/strict';
import test from 'node:test';

// Minimal localStorage stub for Node test runner
const memStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => memStore.set(k, String(v)),
  removeItem: (k) => memStore.delete(k),
  clear: () => memStore.clear(),
};

import {
  setWalletChipsBridge,
  setSeasonalTokens,
  getSeasonalTokens,
  awardActivityReward,
  purchasePerk,
  setChaosHourUntil,
  isChaosHourActive,
  grantRunwayWeatherPrivilege,
} from '../js/wallet.js';
import { buildThemeMap, getMapConfig, isPointInSafeZone, migrateLegacyThemeMap } from '../js/maps.js';
import {
  AVATAR_CUSTOM_STORAGE_KEY,
  AVATAR_PRESETS_STORAGE_KEY,
  loadPresetStore,
  savePresetSlot,
  selectPresetSlot,
  STUDIO_EMOTE_LIST,
} from '../js/avatar-presets.js';

test('Unified Wallet: awards both Seasonal Tokens & Casino Chips and doubles during Holiday Chaos Hour', () => {
  memStore.clear();
  let mockChips = 100;
  setWalletChipsBridge({
    getChips: () => mockChips,
    addChips: (n) => { mockChips += n; return mockChips; },
    spendChips: (n) => { if (mockChips < n) return false; mockChips -= n; return true; },
  });
  setSeasonalTokens(0);
  setChaosHourUntil(0);
  grantRunwayWeatherPrivilege(false);

  const normal = awardActivityReward('lantern_parry');
  assert.equal(normal.ok, true);
  assert.equal(normal.tokensAdded, 25);
  assert.equal(normal.chipsAdded, 50);
  assert.equal(getSeasonalTokens(), 25);
  assert.equal(mockChips, 150);

  // Activate Chaos Hour -> rewards must double
  const future = Date.now() + 30000;
  setChaosHourUntil(future);
  assert.equal(isChaosHourActive(), true);
  const boosted = awardActivityReward('cocoa_heal');
  assert.equal(boosted.tokensAdded, 30);
  assert.equal(boosted.chipsAdded, 60);
  assert.equal(boosted.chaosBoosted, true);
  assert.equal(getSeasonalTokens(), 55);
  assert.equal(mockChips, 210);
  setChaosHourUntil(0);
});

test('Unified Wallet: Plaza Perks validate balance and honor Runway Winner free Night Weather perk', () => {
  memStore.clear();
  let mockChips = 250;
  setWalletChipsBridge({
    getChips: () => mockChips,
    addChips: (n) => { mockChips += n; return mockChips; },
    spendChips: (n) => { if (mockChips < n) return false; mockChips -= n; return true; },
  });
  setSeasonalTokens(40);
  grantRunwayWeatherPrivilege(false);

  // Priority TV costs 50 tokens -> rejected at 40 tokens
  const failTok = purchasePerk('priority_tv', 'tokens');
  assert.equal(failTok.ok, false);

  // Buy Priority TV using Casino Chips (200 Xu) -> succeeds
  const okChips = purchasePerk('priority_tv', 'chips');
  assert.equal(okChips.ok, true);
  assert.equal(mockChips, 50);

  // Halloween Costume Runway winner gets Night Weather for free!
  grantRunwayWeatherPrivilege(true);
  const freeWeather = purchasePerk('night_weather', 'tokens');
  assert.equal(freeWeather.ok, true);
  assert.equal(freeWeather.cost, 0);
  assert.equal(getSeasonalTokens(), 40);
  grantRunwayWeatherPrivilege(false);
});

test('Map Config: dynamic playableBounds preserves Halloween 36x24 eastern wing and custom safeZone', () => {
  const hwMap = buildThemeMap('halloween');
  const hwCfg = getMapConfig('halloween', hwMap);
  assert.equal(hwCfg.w, 36);
  assert.equal(hwCfg.h, 24);
  assert.equal(hwCfg.playableBounds.maxX, 34);
  assert.equal(hwCfg.playableBounds.maxY, 22);
  assert.equal(isPointInSafeZone(14, 5, hwCfg), true);
  assert.equal(isPointInSafeZone(30, 18, hwCfg), false);

  // Custom map with custom Safe Zone & custom flag must not be mutated by migrateLegacyThemeMap
  const customMap = {
    w: 30,
    h: 22,
    theme: 'christmas',
    custom: true,
    safeZone: { minX: 4, maxX: 10, minY: 4, maxY: 9 },
    rows: Array.from({ length: 22 }, (_, y) => (y === 0 || y === 21 ? '#'.repeat(30) : '#' + '.'.repeat(28) + '#')),
    spawn: [15, 15],
  };
  const migrated = migrateLegacyThemeMap(customMap, 'christmas');
  assert.equal(migrated.w, 30);
  assert.equal(migrated.h, 22);
  const customCfg = getMapConfig('christmas', customMap);
  assert.equal(isPointInSafeZone(6, 6, customCfg), true);
  assert.equal(isPointInSafeZone(15, 5, customCfg), false);
});

test('Avatar Studio Presets: migrates legacy single config and switches seasonal slots cleanly', () => {
  memStore.clear();
  const makeDef = () => ({
    hairStyle: 'short_classic',
    hairColor: '#111111',
    skin: { mode: 'all', all: '#ffdbb5' },
    layeredClothing: { jacket: 'none' },
    classicClothing: { shirt: 'classic_blue' },
  });

  // Seed legacy single customization
  localStorage.setItem(AVATAR_CUSTOM_STORAGE_KEY, JSON.stringify({ hairStyle: 'ponytail', hairColor: '#dc2626' }));
  const migrated = loadPresetStore(makeDef);
  assert.equal(migrated.activeSlot, 'custom');
  assert.equal(migrated.slots.custom.hairStyle, 'ponytail');
  assert.ok(localStorage.getItem(AVATAR_PRESETS_STORAGE_KEY));

  // Save a Tet seasonal preset without overwriting custom slot
  savePresetSlot('tet', { ...makeDef(), hairStyle: 'beanie_cap', hairColor: '#f59e0b' }, makeDef);
  const tetSel = selectPresetSlot('tet', makeDef);
  assert.equal(tetSel.activeSlot, 'tet');
  assert.equal(tetSel.config.hairStyle, 'beanie_cap');

  // Switch back to custom -> legacy ponytail preserved!
  const customSel = selectPresetSlot('custom', makeDef);
  assert.equal(customSel.config.hairStyle, 'ponytail');
  assert.ok(STUDIO_EMOTE_LIST.length >= 17);
});
