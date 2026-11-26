import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyComboClear,
  applyObstacleBumpToCombo,
  calculateCoinsForCells,
  canAffordUpgrade,
  computeClearPercent,
  computeStarsForPercent,
  createDefaultMapProgress,
  createInitialComboState,
  findNewlyUnlockedMap,
  getNextUpgradeCost,
  getUpgradeValue,
  isMapUnlocked,
  parseSaveData,
  resolveCircleVsObstacle,
  sweepSnowWithBlade,
  tickComboGrace,
  type BumpResolution,
  type SnowGridData,
} from './rules';
import { COMBO_TUNING, SHIFT_TUNING, UPGRADE_TUNING } from '../config/tuning';
import { MAPS } from '../config/maps';

test('combo builds across x1..x5 tiers at tuning thresholds', () => {
  const combo = createInitialComboState(COMBO_TUNING.baseGraceWindowSec);
  assert.equal(combo.tier, 1);

  // Just below x2 threshold
  const up1 = applyComboClear(combo, COMBO_TUNING.tierThresholds[1] - 1);
  assert.equal(up1, null);
  assert.equal(combo.tier, 1);

  // Cross x2 threshold
  const up2 = applyComboClear(combo, 1);
  assert.equal(up2, 2);
  assert.equal(combo.tier, 2);
  assert.equal(combo.graceRemaining, COMBO_TUNING.baseGraceWindowSec);

  // Jump all the way past x5 threshold
  const up5 = applyComboClear(combo, 200);
  assert.equal(up5, 5);
  assert.equal(combo.tier, 5);
  assert.equal(combo.maxTierReached, 5);
});

test('combo grace window decays and breaks chain back to x1 when expired', () => {
  const combo = createInitialComboState(2.5);
  applyComboClear(combo, COMBO_TUNING.tierThresholds[2]);
  assert.equal(combo.tier, 3);

  // Partial decay keeps tier intact
  assert.equal(tickComboGrace(combo, 1.5), false);
  assert.equal(combo.tier, 3);
  assert.ok(combo.graceRemaining > 0.9 && combo.graceRemaining < 1.1);

  // Clearing a cell resets the grace timer
  applyComboClear(combo, 1);
  assert.equal(combo.graceRemaining, 2.5);

  // Letting full grace window elapse breaks the chain
  assert.equal(tickComboGrace(combo, 2.6), true);
  assert.equal(combo.tier, 1);
  assert.equal(combo.chainCount, 0);
  assert.equal(combo.graceRemaining, 0);
});

test('bumping an obstacle drops combo by exactly one tier and never below x1', () => {
  const combo = createInitialComboState(3.0);
  applyComboClear(combo, COMBO_TUNING.tierThresholds[3] + 5); // x4
  assert.equal(combo.tier, 4);

  assert.equal(applyObstacleBumpToCombo(combo), true);
  assert.equal(combo.tier, 3);
  assert.equal(combo.chainCount, COMBO_TUNING.tierThresholds[2]);

  assert.equal(applyObstacleBumpToCombo(combo), true);
  assert.equal(combo.tier, 2);

  assert.equal(applyObstacleBumpToCombo(combo), true);
  assert.equal(combo.tier, 1);

  // Already at x1 -> no drop below x1
  assert.equal(applyObstacleBumpToCombo(combo), false);
  assert.equal(combo.tier, 1);
});

test('coins per cell scale with combo multiplier and coinValue upgrade level', () => {
  assert.equal(calculateCoinsForCells(0, 5, 5), 0);
  assert.equal(calculateCoinsForCells(10, 1, 0), Math.round(10 * UPGRADE_TUNING.coinValue.values[0] * 1));
  assert.equal(calculateCoinsForCells(10, 4, 0), Math.round(10 * UPGRADE_TUNING.coinValue.values[0] * 4));
  const upgraded = calculateCoinsForCells(10, 3, 5);
  assert.equal(upgraded, Math.round(10 * UPGRADE_TUNING.coinValue.values[5] * 3));
  assert.ok(upgraded > calculateCoinsForCells(10, 3, 0));
});

test('upgrade cost curves and stat scaling work across levels 0..5', () => {
  assert.equal(getNextUpgradeCost('bladeWidth', 0), UPGRADE_TUNING.bladeWidth.costs[0]);
  assert.equal(getNextUpgradeCost('bladeWidth', 4), UPGRADE_TUNING.bladeWidth.costs[4]);
  assert.equal(getNextUpgradeCost('bladeWidth', 5), null);
  assert.equal(canAffordUpgrade(100, 'bladeWidth', 0), true);
  assert.equal(canAffordUpgrade(10, 'bladeWidth', 0), false);
  assert.equal(canAffordUpgrade(9999, 'bladeWidth', 5), false);
  assert.ok(getUpgradeValue('bladeWidth', 5) > getUpgradeValue('bladeWidth', 0));
  assert.ok(getUpgradeValue('comboGrace', 5) > getUpgradeValue('comboGrace', 0));
});

test('clear percentage, star thresholds, and map unlocking', () => {
  assert.equal(computeClearPercent(50, 200), 25);
  assert.equal(computeClearPercent(0, 0), 0);
  assert.equal(computeStarsForPercent(SHIFT_TUNING.starThresholds.one - 1), 0);
  assert.equal(computeStarsForPercent(SHIFT_TUNING.starThresholds.one), 1);
  assert.equal(computeStarsForPercent(SHIFT_TUNING.starThresholds.two), 2);
  assert.equal(computeStarsForPercent(SHIFT_TUNING.starThresholds.three), 3);

  const prev = createDefaultMapProgress();
  assert.equal(isMapUnlocked('cul-de-sac', prev), true);
  assert.equal(isMapUnlocked('main-street', prev), false);
  assert.equal(isMapUnlocked('town-square', prev), false);

  const next = createDefaultMapProgress();
  next['cul-de-sac'].bestStars = 1;
  assert.equal(isMapUnlocked('main-street', next), true);
  assert.equal(findNewlyUnlockedMap(prev, next), 'main-street');
});

test('circle vs rotated obstacle soft-bump resolution pushes outward', () => {
  const obs = MAPS['cul-de-sac'].obstacles.find((o) => o.kind === 'car')!;
  const out: BumpResolution = {
    hit: false,
    pushX: 0,
    pushZ: 0,
    normalX: 0,
    normalZ: 0,
    penetration: 0,
  };

  // Far away -> no hit
  assert.equal(resolveCircleVsObstacle(obs.x + 10, obs.z + 10, 1.0, obs, out), false);
  assert.equal(out.hit, false);

  // Overlapping right edge -> pushes along +X
  assert.equal(resolveCircleVsObstacle(obs.x + obs.hx + 0.5, obs.z, 1.0, obs, out), true);
  assert.equal(out.hit, true);
  assert.ok(out.penetration > 0.4);
  assert.ok(out.pushX > 0.3);
});

test('blade snow sweep clears overlapped cells and pushes side berms', () => {
  const cols = 10;
  const rows = 10;
  const count = cols * rows;
  const grid: SnowGridData = {
    cols,
    rows,
    originX: -5,
    originZ: -5,
    cellSize: 1.0,
    clearable: new Uint8Array(count).fill(1),
    depth: new Float32Array(count).fill(0.24),
    cleared: new Uint8Array(count),
    berm: new Float32Array(count),
    totalClearableCells: count,
    clearedCells: 0,
  };
  const dirty = new Int32Array(128);

  const res = sweepSnowWithBlade(grid, 0, 0, 0, 2.6, 1.2, dirty);
  assert.ok(res.newlyCleared >= 2);
  assert.equal(grid.clearedCells, res.newlyCleared);
  assert.ok(res.dirtyCount >= res.newlyCleared);

  // Sweeping the exact same spot again clears 0 new cells
  const res2 = sweepSnowWithBlade(grid, 0, 0, 0, 2.6, 1.2, dirty);
  assert.equal(res2.newlyCleared, 0);

  // At least one adjacent berm cell should have gained snow height
  let maxBerm = 0;
  for (let i = 0; i < count; i++) {
    if (grid.berm[i] > maxBerm) maxBerm = grid.berm[i];
  }
  assert.ok(maxBerm > 0);
});

test('save data parser handles corrupted JSON and clamps out-of-range values', () => {
  const fallback = parseSaveData('{bad json');
  assert.equal(fallback.coins, 0);
  assert.equal(fallback.selectedMapId, 'cul-de-sac');

  const parsed = parseSaveData(
    JSON.stringify({
      coins: 520,
      selectedMapId: 'town-square', // locked! should fallback to cul-de-sac
      upgrades: { bladeWidth: 99, enginePower: -3 },
      audio: { volume: 1.5, muted: true, ambientEnabled: false },
    }),
  );
  assert.equal(parsed.coins, 520);
  assert.equal(parsed.selectedMapId, 'cul-de-sac');
  assert.equal(parsed.upgrades.bladeWidth, UPGRADE_TUNING.bladeWidth.maxLevel);
  assert.equal(parsed.upgrades.enginePower, 0);
  assert.equal(parsed.audio.volume, 1);
  assert.equal(parsed.audio.muted, true);
  assert.equal(parsed.audio.ambientEnabled, false);
});
