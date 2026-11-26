import { create } from 'zustand';
import {
  SHIFT_TUNING,
  STORAGE_TUNING,
  type MapId,
  type UpgradeTrackId,
} from '../config/tuning';
import {
  canAffordUpgrade,
  computeStarsForPercent,
  createDefaultSaveData,
  findNewlyUnlockedMap,
  getNextUpgradeCost,
  getStarBonusCoins,
  isMapUnlocked,
  parseSaveData,
} from '../game/rules';
import type {
  GamePhase,
  MapProgressRecord,
  PersistedSaveData,
  ShiftResult,
  ShiftSnapshot,
  UpgradeLevels,
} from '../game/types';

function loadPersistedSave(): PersistedSaveData {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultSaveData();
    }
    const raw = window.localStorage.getItem(STORAGE_TUNING.saveKey);
    return parseSaveData(raw);
  } catch {
    return createDefaultSaveData();
  }
}

function writePersistedSave(data: PersistedSaveData): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_TUNING.saveKey, JSON.stringify(data));
  } catch {
    // Storage quota or private browsing restriction — fail softly
  }
}

export interface GameStoreState {
  phase: GamePhase;
  coins: number;
  totalCellsCleared: number;
  selectedMapId: MapId;
  upgrades: UpgradeLevels;
  mapProgress: Record<MapId, MapProgressRecord>;
  audio: {
    volume: number;
    muted: boolean;
    ambientEnabled: boolean;
  };
  /** Monotonic counter bumped whenever a fresh shift should initialize */
  shiftRunId: number;
  /** Throttled live HUD telemetry snapshot during active shift */
  hud: ShiftSnapshot;
  /** Frozen summary snapshot after shift ends */
  lastResult: ShiftResult | null;
  /** Dev-only debug overlay visibility (hidden by default) */
  debugOverlayOpen: boolean;

  // Actions
  selectMap: (mapId: MapId) => void;
  startShift: (mapId?: MapId) => void;
  pauseShift: () => void;
  resumeShift: () => void;
  openShop: () => void;
  returnToTitle: () => void;
  updateHudSnapshot: (snapshot: ShiftSnapshot) => void;
  completeShift: (params: {
    mapId: MapId;
    clearedCells: number;
    totalClearableCells: number;
    clearPercent: number;
    plowedCoins: number;
    maxComboTier: number;
  }) => ShiftResult;
  buyUpgrade: (track: UpgradeTrackId) => boolean;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleAmbient: () => void;
  toggleDebugOverlay: () => void;
  resetSave: () => void;
}

const initialSave = loadPersistedSave();

function createEmptyHud(mapId: MapId): ShiftSnapshot {
  return {
    mapId,
    timeRemaining: SHIFT_TUNING.defaultDurationSec,
    durationSec: SHIFT_TUNING.defaultDurationSec,
    clearedCells: 0,
    totalClearableCells: 1,
    clearPercent: 0,
    shiftCoins: 0,
    comboTier: 1,
    chainCount: 0,
    graceRemaining: 0,
    graceMax: 2.6,
    maxComboTier: 1,
    boostFuel: 100,
    boostMax: 100,
    isBoosting: false,
    speed: 0,
    fps: 0,
  };
}

function persistFromState(s: GameStoreState): void {
  writePersistedSave({
    version: STORAGE_TUNING.saveVersion,
    coins: s.coins,
    totalCellsCleared: s.totalCellsCleared,
    selectedMapId: s.selectedMapId,
    upgrades: s.upgrades,
    mapProgress: s.mapProgress,
    audio: s.audio,
  });
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  phase: 'title',
  coins: initialSave.coins,
  totalCellsCleared: initialSave.totalCellsCleared,
  selectedMapId: initialSave.selectedMapId,
  upgrades: initialSave.upgrades,
  mapProgress: initialSave.mapProgress,
  audio: initialSave.audio,
  shiftRunId: 0,
  hud: createEmptyHud(initialSave.selectedMapId),
  lastResult: null,
  debugOverlayOpen: false,

  selectMap: (mapId) => {
    const state = get();
    if (!isMapUnlocked(mapId, state.mapProgress)) return;
    set({ selectedMapId: mapId });
    persistFromState(get());
  },

  startShift: (mapId) => {
    const state = get();
    const targetMap = mapId && isMapUnlocked(mapId, state.mapProgress) ? mapId : state.selectedMapId;
    set({
      selectedMapId: targetMap,
      phase: 'playing',
      shiftRunId: state.shiftRunId + 1,
      lastResult: null,
      hud: createEmptyHud(targetMap),
    });
    persistFromState(get());
  },

  pauseShift: () => {
    if (get().phase === 'playing') {
      set({ phase: 'paused' });
    }
  },

  resumeShift: () => {
    if (get().phase === 'paused') {
      set({ phase: 'playing' });
    }
  },

  openShop: () => {
    set({ phase: 'shop' });
  },

  returnToTitle: () => {
    set({ phase: 'title' });
  },

  updateHudSnapshot: (snapshot) => {
    set({ hud: snapshot });
  },

  completeShift: ({ mapId, clearedCells, totalClearableCells, clearPercent, plowedCoins, maxComboTier }) => {
    const state = get();
    const stars = computeStarsForPercent(clearPercent);
    const starBonusCoins = getStarBonusCoins(stars);
    const totalCoinsEarned = Math.max(0, Math.round(plowedCoins) + starBonusCoins);

    const prevProgress = state.mapProgress;
    const prevRec = prevProgress[mapId];
    const nextProgress: Record<MapId, MapProgressRecord> = {
      ...prevProgress,
      [mapId]: {
        bestPercent: Math.max(prevRec.bestPercent, clearPercent),
        bestStars: Math.max(prevRec.bestStars, stars),
        bestCoins: Math.max(prevRec.bestCoins, totalCoinsEarned),
        shiftsCompleted: prevRec.shiftsCompleted + 1,
      },
    };

    const newlyUnlockedMapId = findNewlyUnlockedMap(prevProgress, nextProgress);

    const result: ShiftResult = {
      mapId,
      clearPercent,
      stars,
      clearedCells,
      totalClearableCells,
      plowedCoins: Math.round(plowedCoins),
      starBonusCoins,
      totalCoinsEarned,
      maxComboTier,
      newlyUnlockedMapId,
    };

    set({
      phase: 'results',
      coins: state.coins + totalCoinsEarned,
      totalCellsCleared: state.totalCellsCleared + clearedCells,
      mapProgress: nextProgress,
      lastResult: result,
    });
    persistFromState(get());
    return result;
  },

  buyUpgrade: (track) => {
    const state = get();
    const currentLevel = state.upgrades[track];
    if (!canAffordUpgrade(state.coins, track, currentLevel)) return false;
    const cost = getNextUpgradeCost(track, currentLevel);
    if (cost === null) return false;

    const nextUpgrades: UpgradeLevels = {
      ...state.upgrades,
      [track]: currentLevel + 1,
    };
    set({
      coins: state.coins - cost,
      upgrades: nextUpgrades,
    });
    persistFromState(get());
    return true;
  },

  setVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, volume));
    set((s) => ({ audio: { ...s.audio, volume: clamped } }));
    persistFromState(get());
  },

  toggleMute: () => {
    set((s) => ({ audio: { ...s.audio, muted: !s.audio.muted } }));
    persistFromState(get());
  },

  toggleAmbient: () => {
    set((s) => ({ audio: { ...s.audio, ambientEnabled: !s.audio.ambientEnabled } }));
    persistFromState(get());
  },

  toggleDebugOverlay: () => {
    set((s) => ({ debugOverlayOpen: !s.debugOverlayOpen }));
  },

  resetSave: () => {
    const fresh = createDefaultSaveData();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(STORAGE_TUNING.saveKey);
      }
    } catch {
      // ignore storage errors
    }
    set({
      phase: 'title',
      coins: fresh.coins,
      totalCellsCleared: fresh.totalCellsCleared,
      selectedMapId: fresh.selectedMapId,
      upgrades: fresh.upgrades,
      mapProgress: fresh.mapProgress,
      audio: fresh.audio,
      lastResult: null,
      hud: createEmptyHud(fresh.selectedMapId),
    });
  },
}));
