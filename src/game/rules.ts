/**
 * Pure, decoupled game rules for Snowfall Shift.
 * Zero Three.js or DOM imports — fast and deterministic for node:test.
 */

import {
  COMBO_TUNING,
  SHIFT_TUNING,
  SNOW_TUNING,
  STORAGE_TUNING,
  UPGRADE_TUNING,
  type MapId,
  type UpgradeTrackId,
} from '../config/tuning';
import { MAP_ORDER, MAPS } from '../config/maps';
import type {
  ComboState,
  MapProgressRecord,
  ObstacleDef,
  PersistedSaveData,
  UpgradeLevels,
} from './types';

export function createDefaultUpgrades(): UpgradeLevels {
  return {
    bladeWidth: 0,
    enginePower: 0,
    coinValue: 0,
    comboGrace: 0,
    boostCapacity: 0,
  };
}

export function createDefaultMapProgress(): Record<MapId, MapProgressRecord> {
  return {
    'cul-de-sac': { bestPercent: 0, bestStars: 0, bestCoins: 0, shiftsCompleted: 0 },
    'main-street': { bestPercent: 0, bestStars: 0, bestCoins: 0, shiftsCompleted: 0 },
    'town-square': { bestPercent: 0, bestStars: 0, bestCoins: 0, shiftsCompleted: 0 },
  };
}

export function createDefaultSaveData(): PersistedSaveData {
  return {
    version: STORAGE_TUNING.saveVersion,
    coins: 0,
    totalCellsCleared: 0,
    selectedMapId: 'cul-de-sac',
    upgrades: createDefaultUpgrades(),
    mapProgress: createDefaultMapProgress(),
    audio: {
      volume: 0.65,
      muted: false,
      ambientEnabled: true,
    },
  };
}

export function getUpgradeValue(track: UpgradeTrackId, level: number): number {
  const cfg = UPGRADE_TUNING[track];
  const clamped = Math.max(0, Math.min(cfg.maxLevel, Math.floor(level)));
  return cfg.values[clamped];
}

export function getNextUpgradeCost(track: UpgradeTrackId, currentLevel: number): number | null {
  const cfg = UPGRADE_TUNING[track];
  if (currentLevel >= cfg.maxLevel) return null;
  const idx = Math.max(0, Math.floor(currentLevel));
  return cfg.costs[idx] ?? null;
}

export function canAffordUpgrade(
  coins: number,
  track: UpgradeTrackId,
  currentLevel: number,
): boolean {
  const cost = getNextUpgradeCost(track, currentLevel);
  return cost !== null && coins >= cost;
}

export function computeTierForChain(chainCount: number): number {
  const thresholds = COMBO_TUNING.tierThresholds;
  let tier = 1;
  for (let i = 0; i < thresholds.length; i++) {
    if (chainCount >= thresholds[i]) {
      tier = i + 1;
    }
  }
  return Math.min(COMBO_TUNING.maxTier, Math.max(1, tier));
}

export function createInitialComboState(graceWindowSec: number): ComboState {
  return {
    tier: 1,
    chainCount: 0,
    graceRemaining: 0,
    graceMax: graceWindowSec,
    maxTierReached: 1,
    maxChainReached: 0,
  };
}

/**
 * Advance combo state when new snow cells are cleared.
 * Mutates `state` in-place to avoid per-frame allocations.
 * Returns the new tier if a tier-up occurred, otherwise null.
 */
export function applyComboClear(state: ComboState, cellsCleared: number): number | null {
  if (cellsCleared <= 0) return null;
  const prevTier = state.tier;
  state.chainCount += cellsCleared;
  state.graceRemaining = state.graceMax;
  const newTier = computeTierForChain(state.chainCount);
  state.tier = newTier;
  if (newTier > state.maxTierReached) {
    state.maxTierReached = newTier;
  }
  if (state.chainCount > state.maxChainReached) {
    state.maxChainReached = state.chainCount;
  }
  return newTier > prevTier ? newTier : null;
}

/**
 * Tick the combo grace timer. Breaks chain back to x1 when timer expires.
 * Returns true if the combo chain just broke from > x1 or > 0 chain.
 */
export function tickComboGrace(state: ComboState, dt: number): boolean {
  if (state.chainCount <= 0 && state.tier <= 1) {
    state.graceRemaining = 0;
    return false;
  }
  state.graceRemaining -= dt;
  if (state.graceRemaining <= 0) {
    const hadTier = state.tier > 1;
    state.graceRemaining = 0;
    state.chainCount = 0;
    state.tier = 1;
    return hadTier;
  }
  return false;
}

/**
 * Bumping an obstacle drops combo by exactly one tier (never below x1)
 * and resets chainCount to that lower tier's threshold.
 * Returns true if a tier drop occurred.
 */
export function applyObstacleBumpToCombo(state: ComboState): boolean {
  if (state.tier <= 1) {
    // At x1, simply trims partial chain progress gently
    state.chainCount = Math.floor(state.chainCount * 0.5);
    return false;
  }
  const nextTier = Math.max(1, state.tier - 1);
  state.tier = nextTier;
  state.chainCount = COMBO_TUNING.tierThresholds[nextTier - 1] ?? 0;
  // Refresh partial grace window so the player can recover smoothly
  state.graceRemaining = Math.min(state.graceMax, Math.max(state.graceRemaining, state.graceMax * 0.55));
  return true;
}

/**
 * Coins earned for clearing `cellsCleared` cells at the given combo tier & coin-value upgrade level.
 */
export function calculateCoinsForCells(
  cellsCleared: number,
  comboTier: number,
  coinValueLevel: number,
): number {
  if (cellsCleared <= 0) return 0;
  const basePerCell = getUpgradeValue('coinValue', coinValueLevel);
  const clampedTier = Math.max(1, Math.min(COMBO_TUNING.maxTier, comboTier));
  return Math.round(cellsCleared * basePerCell * clampedTier);
}

/**
 * Compute real clear percentage (0..100) from cleared and total clearable cells.
 */
export function computeClearPercent(clearedCells: number, totalClearableCells: number): number {
  if (totalClearableCells <= 0) return 0;
  const pct = (clearedCells / totalClearableCells) * 100;
  return Math.max(0, Math.min(100, pct));
}

/**
 * Compute 0..3 stars from real clear percentage using tuning.ts thresholds.
 */
export function computeStarsForPercent(clearPercent: number): number {
  if (clearPercent >= SHIFT_TUNING.starThresholds.three) return 3;
  if (clearPercent >= SHIFT_TUNING.starThresholds.two) return 2;
  if (clearPercent >= SHIFT_TUNING.starThresholds.one) return 1;
  return 0;
}

export function getStarBonusCoins(stars: number): number {
  const idx = Math.max(0, Math.min(3, Math.floor(stars)));
  return SHIFT_TUNING.starBonusCoins[idx] ?? 0;
}

export function isMapUnlocked(
  mapId: MapId,
  mapProgress: Record<MapId, MapProgressRecord>,
): boolean {
  const blueprint = MAPS[mapId];
  if (!blueprint.unlockRequirement) return true;
  const req = blueprint.unlockRequirement;
  const progress = mapProgress[req.mapId];
  return (progress?.bestStars ?? 0) >= req.minStars;
}

export function findNewlyUnlockedMap(
  prevProgress: Record<MapId, MapProgressRecord>,
  nextProgress: Record<MapId, MapProgressRecord>,
): MapId | null {
  for (const id of MAP_ORDER) {
    if (!isMapUnlocked(id, prevProgress) && isMapUnlocked(id, nextProgress)) {
      return id;
    }
  }
  return null;
}

/**
 * Pure circle vs rotated OBB collision check & separation vector (zero allocations via out param).
 */
export interface BumpResolution {
  hit: boolean;
  pushX: number;
  pushZ: number;
  normalX: number;
  normalZ: number;
  penetration: number;
}

export function resolveCircleVsObstacle(
  cx: number,
  cz: number,
  radius: number,
  obs: ObstacleDef,
  out: BumpResolution,
): boolean {
  const dx = cx - obs.x;
  const dz = cz - obs.z;
  const rot = obs.rotation ?? 0;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);

  // Transform circle center into obstacle's local coordinates
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  // Closest point on OBB in local space
  const clampedX = Math.max(-obs.hx, Math.min(obs.hx, lx));
  const clampedZ = Math.max(-obs.hz, Math.min(obs.hz, lz));

  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= radius * radius) {
    out.hit = false;
    return false;
  }

  let lnx = 0;
  let lnz = 0;
  let pen = 0;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    lnx = diffX / dist;
    lnz = diffZ / dist;
    pen = radius - dist;
  } else {
    // Circle center is inside box; push out along shallowest axis
    const overlapX = obs.hx - Math.abs(lx);
    const overlapZ = obs.hz - Math.abs(lz);
    if (overlapX < overlapZ) {
      lnx = lx >= 0 ? 1 : -1;
      pen = overlapX + radius;
    } else {
      lnz = lz >= 0 ? 1 : -1;
      pen = overlapZ + radius;
    }
  }

  // Rotate normal back into world space
  const wCos = Math.cos(rot);
  const wSin = Math.sin(rot);
  const wnx = lnx * wCos - lnz * wSin;
  const wnz = lnx * wSin + lnz * wCos;

  out.hit = true;
  out.normalX = wnx;
  out.normalZ = wnz;
  out.penetration = pen;
  out.pushX = wnx * pen;
  out.pushZ = wnz * pen;
  return true;
}

/**
 * Pure snow grid sweep math: clears cells under the blade OBB and raises side berms.
 * Operates directly on typed arrays with zero per-call allocations.
 */
export interface SnowGridData {
  cols: number;
  rows: number;
  originX: number;
  originZ: number;
  cellSize: number;
  /** 1 if this cell is part of the clearable road/driveway network, 0 otherwise */
  clearable: Uint8Array;
  /** Current snow depth 0..maxBermHeight */
  depth: Float32Array;
  /** 1 if this cell was cleared from uncleared state */
  cleared: Uint8Array;
  /** Extra berm height piled up alongside cleared paths */
  berm: Float32Array;
  totalClearableCells: number;
  clearedCells: number;
}

export function sweepSnowWithBlade(
  grid: SnowGridData,
  bladeCenterX: number,
  bladeCenterZ: number,
  bladeYaw: number,
  bladeWidth: number,
  bladeDepth: number,
  dirtyOut: Int32Array,
): { newlyCleared: number; dirtyCount: number } {
  const halfW = bladeWidth * 0.5;
  const halfD = bladeDepth * 0.5;
  const bermReach = halfW + SNOW_TUNING.bermSideMargin;
  const maxReach = Math.sqrt(bermReach * bermReach + halfD * halfD) + grid.cellSize;

  const minCol = Math.max(0, Math.floor((bladeCenterX - maxReach - grid.originX) / grid.cellSize));
  const maxCol = Math.min(grid.cols - 1, Math.ceil((bladeCenterX + maxReach - grid.originX) / grid.cellSize));
  const minRow = Math.max(0, Math.floor((bladeCenterZ - maxReach - grid.originZ) / grid.cellSize));
  const maxRow = Math.min(grid.rows - 1, Math.ceil((bladeCenterZ + maxReach - grid.originZ) / grid.cellSize));

  const cos = Math.cos(-bladeYaw);
  const sin = Math.sin(-bladeYaw);

  let newlyCleared = 0;
  let dirtyCount = 0;
  const maxDirty = dirtyOut.length;

  for (let r = minRow; r <= maxRow; r++) {
    const cz = grid.originZ + (r + 0.5) * grid.cellSize;
    const dz = cz - bladeCenterZ;
    for (let c = minCol; c <= maxCol; c++) {
      const idx = r * grid.cols + c;
      const cx = grid.originX + (c + 0.5) * grid.cellSize;
      const dx = cx - bladeCenterX;

      // Rotate into blade-local frame (+Z forward along yaw, +X right of blade)
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;

      if (Math.abs(lz) > halfD) continue;

      const absLx = Math.abs(lx);
      if (absLx <= halfW) {
        // Inside plow blade footprint -> clear snow
        const prevDepth = grid.depth[idx];
        const prevBerm = grid.berm[idx];
        if (prevDepth > 0.001 || prevBerm > 0.001) {
          grid.depth[idx] = 0;
          grid.berm[idx] = 0;
          if (grid.clearable[idx] === 1 && grid.cleared[idx] === 0) {
            grid.cleared[idx] = 1;
            grid.clearedCells++;
            newlyCleared++;
          }
          if (dirtyCount < maxDirty) {
            dirtyOut[dirtyCount++] = idx;
          }
        }
      } else if (absLx <= bermReach && newlyCleared > 0) {
        // Just outside blade lateral edge -> push small side berm snow mound
        if (grid.depth[idx] > SNOW_TUNING.clearedThreshold || grid.clearable[idx] === 0) {
          const nextBerm = Math.min(
            SNOW_TUNING.maxBermHeight,
            grid.berm[idx] + SNOW_TUNING.bermPushAmount,
          );
          if (nextBerm > grid.berm[idx] + 0.001) {
            grid.berm[idx] = nextBerm;
            if (dirtyCount < maxDirty) {
              dirtyOut[dirtyCount++] = idx;
            }
          }
        }
      }
    }
  }

  return { newlyCleared, dirtyCount };
}

/**
 * Safely parse and sanitize persisted localStorage JSON without throwing.
 */
export function parseSaveData(raw: string | null): PersistedSaveData {
  const defaults = createDefaultSaveData();
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSaveData>;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const upgrades = createDefaultUpgrades();
    if (parsed.upgrades && typeof parsed.upgrades === 'object') {
      for (const key of Object.keys(upgrades) as UpgradeTrackId[]) {
        const val = parsed.upgrades[key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          upgrades[key] = Math.max(0, Math.min(UPGRADE_TUNING[key].maxLevel, Math.floor(val)));
        }
      }
    }

    const mapProgress = createDefaultMapProgress();
    if (parsed.mapProgress && typeof parsed.mapProgress === 'object') {
      for (const id of MAP_ORDER) {
        const rec = parsed.mapProgress[id];
        if (rec && typeof rec === 'object') {
          mapProgress[id] = {
            bestPercent: Math.max(0, Math.min(100, Number(rec.bestPercent) || 0)),
            bestStars: Math.max(0, Math.min(3, Math.floor(Number(rec.bestStars) || 0))),
            bestCoins: Math.max(0, Math.floor(Number(rec.bestCoins) || 0)),
            shiftsCompleted: Math.max(0, Math.floor(Number(rec.shiftsCompleted) || 0)),
          };
        }
      }
    }

    const selectedMapId: MapId =
      parsed.selectedMapId && MAP_ORDER.includes(parsed.selectedMapId) && isMapUnlocked(parsed.selectedMapId, mapProgress)
        ? parsed.selectedMapId
        : 'cul-de-sac';

    return {
      version: STORAGE_TUNING.saveVersion,
      coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)),
      totalCellsCleared: Math.max(0, Math.floor(Number(parsed.totalCellsCleared) || 0)),
      selectedMapId,
      upgrades,
      mapProgress,
      audio: {
        volume: Math.max(0, Math.min(1, Number(parsed.audio?.volume ?? 0.65))),
        muted: Boolean(parsed.audio?.muted ?? false),
        ambientEnabled: parsed.audio?.ambientEnabled !== false,
      },
    };
  } catch {
    return defaults;
  }
}
