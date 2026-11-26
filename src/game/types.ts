import type { MapId, UpgradeTrackId } from '../config/tuning';

export type GamePhase = 'title' | 'playing' | 'paused' | 'results' | 'shop';

export type UpgradeLevels = Record<UpgradeTrackId, number>;

export interface MapProgressRecord {
  bestPercent: number;
  bestStars: number;
  bestCoins: number;
  shiftsCompleted: number;
}

export interface PersistedSaveData {
  version: number;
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
}

export interface RectArea {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface CircleArea {
  x: number;
  z: number;
  r: number;
}

export type ObstacleKind =
  | 'house'
  | 'car'
  | 'tree'
  | 'bin'
  | 'mailbox'
  | 'fence'
  | 'lamppost'
  | 'gazebo';

export interface ObstacleDef {
  id: string;
  kind: ObstacleKind;
  x: number;
  z: number;
  /** Half-width along local X */
  hx: number;
  /** Half-depth along local Z */
  hz: number;
  /** Yaw rotation in radians */
  rotation?: number;
  /** Optional color accent hex */
  color?: string;
  /** Optional secondary color (roof/trim) */
  accentColor?: string;
  /** Scale multiplier for trees or houses */
  scale?: number;
  /** Whether bumping drops combo (all physical obstacles do) */
  solid: boolean;
}

export interface StringLightSpan {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
}

export interface MapBlueprint {
  id: MapId;
  name: string;
  subtitle: string;
  /** Playable bounds half-width and half-depth in meters */
  halfWidth: number;
  halfDepth: number;
  /** Shift duration in seconds for this neighborhood */
  shiftDurationSec: number;
  /** Star unlock requirement on prior map (null if unlocked at start) */
  unlockRequirement: { mapId: MapId; minStars: number } | null;
  /** Player spawn position & facing yaw (0 = +Z, PI/2 = +X) */
  spawn: { x: number; z: number; yaw: number };
  /** Road and driveway rectangles (where cleared asphalt/cobble shows beneath snow) */
  roads: RectArea[];
  /** Circular road/plaza features (cul-de-sac bulb, town square plaza) */
  circles: CircleArea[];
  /** Snow-clearable zones (roads + driveways + plazas) */
  snowRects: RectArea[];
  snowCircles: CircleArea[];
  /** Physical obstacles & cozy diorama props */
  obstacles: ObstacleDef[];
  /** Non-colliding decorative perimeter pines */
  perimeterTrees: Array<{ x: number; z: number; scale: number; tint: number }>;
  /** Festive overhead string light spans */
  stringLights: StringLightSpan[];
}

export interface InputState {
  throttle: number; // -1..1
  steer: number; // -1..1 (positive = left, negative = right)
  boost: boolean;
  /** Optional direct 2D joystick vector in screen/world plane */
  joystickActive: boolean;
  joystickX: number; // -1..1 screen right
  joystickY: number; // -1..1 screen down
}

export interface ComboState {
  tier: number; // 1..5
  chainCount: number;
  graceRemaining: number; // seconds
  graceMax: number; // seconds
  maxTierReached: number;
  maxChainReached: number;
}

export interface FloatingPopup {
  id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  amount: number;
  tier: number;
  age: number;
  lifetime: number;
  active: boolean;
}

export interface VehicleState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  bladeTilt: number;
  wheelSpin: number;
  boostFuel: number;
  boostMax: number;
  isBoosting: boolean;
  boostRechargeTimer: number;
  bumpCooldown: number;
  bumpFlashTimer: number;
  pitchWobble: number;
  rollWobble: number;
}

export interface ShiftSnapshot {
  mapId: MapId;
  timeRemaining: number;
  durationSec: number;
  clearedCells: number;
  totalClearableCells: number;
  clearPercent: number;
  shiftCoins: number;
  comboTier: number;
  chainCount: number;
  graceRemaining: number;
  graceMax: number;
  maxComboTier: number;
  boostFuel: number;
  boostMax: number;
  isBoosting: boolean;
  speed: number;
  fps: number;
}

export interface ShiftResult {
  mapId: MapId;
  clearPercent: number;
  stars: number;
  clearedCells: number;
  totalClearableCells: number;
  plowedCoins: number;
  starBonusCoins: number;
  totalCoinsEarned: number;
  maxComboTier: number;
  newlyUnlockedMapId: MapId | null;
}

export interface SimAudioEvents {
  cellsClearedThisStep: number;
  coinsEarnedThisStep: number;
  comboTierUpTo: number | null;
  comboDropped: boolean;
  bumped: boolean;
  bumpStrength: number;
}
