/**
 * Snowfall Shift (Working Title Placeholder)
 * Single source of truth for ALL gameplay numbers.
 * Every numeric parameter lives here as a labeled starting value to tune.
 */

export type UpgradeTrackId =
  | 'bladeWidth'
  | 'enginePower'
  | 'coinValue'
  | 'comboGrace'
  | 'boostCapacity';

export type MapId = 'cul-de-sac' | 'main-street' | 'town-square';

export const GAME_TITLE = {
  workingTitle: 'Snowfall Shift',
  isPlaceholderTitle: true,
} as const;

export const LOOP_TUNING = {
  /** Fixed simulation step in seconds (60 Hz) — starting value to tune */
  fixedDt: 1 / 60,
  /** Maximum frame delta clamp to prevent tunneling after tab switches */
  maxFrameDt: 0.05,
  /** Maximum substeps per render frame */
  maxSubSteps: 4,
  /** Throttled HUD snapshot push interval (seconds) */
  hudSyncInterval: 0.1,
} as const;

export const CAMERA_TUNING = {
  /** True isometric camera offset vector (equal X, Y, Z ratio) */
  isoDistance: 36,
  /** Base orthographic frustum half-height in world units — starting value to tune */
  baseZoomSize: 16.5,
  /** Extra frustum expansion when boosting */
  boostZoomDelta: 1.1,
  /** Exponential damping factor for camera follow — starting value to tune */
  followDamping: 5.5,
  /** Subtle look-ahead distance in direction of travel */
  lookAheadDistance: 2.2,
  /** Camera shake max amplitude on soft bump (world units) */
  bumpShakeAmplitude: 0.35,
  /** Camera shake trauma decay per second */
  shakeDecay: 4.5,
} as const;

export const VEHICLE_TUNING = {
  /** Base top forward speed (world units/sec) — starting value to tune */
  baseMaxSpeed: 9.2,
  /** Top reverse speed ratio relative to forward max speed */
  reverseSpeedRatio: 0.52,
  /** Forward acceleration (units/sec^2) — starting value to tune */
  baseAcceleration: 18.0,
  /** Reverse / brake deceleration (units/sec^2) */
  brakeDeceleration: 24.0,
  /** Passive rolling drag when coasting */
  coastDrag: 5.4,
  /** Base turn rate in radians/sec — starting value to tune */
  turnRate: 2.55,
  /** Minimum speed fraction required for full steering authority */
  minSteerSpeed: 0.6,
  /** Lateral velocity grip (lower = more cozy drift) — starting value to tune */
  lateralGrip: 6.2,
  /** Extra speed multiplier when boost is active */
  boostSpeedMultiplier: 1.42,
  /** Extra acceleration multiplier when boost is active */
  boostAccelMultiplier: 1.5,
  /** Boost consumption rate per second — starting value to tune */
  boostDrainPerSec: 34.0,
  /** Boost passive recharge rate per second when not boosting */
  boostRechargePerSec: 18.0,
  /** Delay before boost starts recharging after release (seconds) */
  boostRechargeDelay: 0.55,
  /** Minimum boost fuel needed to engage boost */
  boostMinEngage: 8.0,
  /** Maximum plow blade tilt angle when turning (radians) */
  bladeMaxTilt: 0.28,
  /** Blade tilt smoothing lambda */
  bladeTiltDamping: 10.0,
  /** Vehicle chassis bounding radius for obstacle bumps */
  collisionRadius: 1.15,
  /** Soft bump bounce restitution (cozy bounce, no hard fail) */
  bumpRestitution: 0.38,
  /** Minimum cooldown between consecutive bump penalties (seconds) */
  bumpPenaltyCooldown: 0.85,
  /** Brief tactile hitstop duration on bump (seconds) */
  bumpHitstopSec: 0.04,
  /** Distance ahead of truck center where the plow blade sits */
  bladeForwardOffset: 1.55,
  /** Depth (thickness) of the plow blade clearing box */
  bladeDepth: 1.05,
} as const;

export const SNOW_TUNING = {
  /** World size of each snow grid cell (meters) — starting value to tune */
  cellSize: 0.72,
  /** Base snow height for uncleared cells */
  baseSnowHeight: 0.24,
  /** Snow height threshold below which a cell counts as cleared */
  clearedThreshold: 0.05,
  /** Maximum berm height built on edges beside the plow blade */
  maxBermHeight: 0.62,
  /** Amount of snow pushed into adjacent side berm per cleared cell */
  bermPushAmount: 0.14,
  /** Extra berm cells reach beyond each blade edge */
  bermSideMargin: 0.85,
  /** Snow spray particles spawned per cleared cell */
  sprayParticlesPerCell: 2,
  /** Pooled snow spray particle ring buffer capacity */
  maxSprayParticles: 220,
  /** Ambient falling snow flake count (full motion) */
  fallingFlakeCount: 420,
  /** Reduced-motion falling snow flake count */
  fallingFlakeCountReduced: 90,
} as const;

export const COMBO_TUNING = {
  /** Maximum combo multiplier tier (x1 .. x5) */
  maxTier: 5,
  /**
   * Chain-count thresholds to reach each tier [x1, x2, x3, x4, x5]
   * Starting values to tune.
   */
  tierThresholds: [0, 14, 38, 75, 130] as readonly number[],
  /** Base grace window in seconds before combo chain breaks — starting value to tune */
  baseGraceWindowSec: 2.6,
  /** Minimum coins displayed in a single floating blade popup batch */
  popupBatchWindowSec: 0.22,
  /** Duration of a floating "+N" popup in seconds */
  popupLifetimeSec: 0.95,
  /** Max concurrent floating popups */
  maxFloatingPopups: 24,
} as const;

export const SHIFT_TUNING = {
  /** Default shift length in seconds — starting value to tune */
  defaultDurationSec: 90,
  /** Clear percentage required for 1, 2, and 3 stars — starting values to tune */
  starThresholds: {
    one: 35,
    two: 62,
    three: 85,
  },
  /** Bonus coins awarded per earned star at shift end — starting value to tune */
  starBonusCoins: [0, 35, 85, 160] as readonly number[],
} as const;

export interface UpgradeTrackConfig {
  id: UpgradeTrackId;
  name: string;
  shortLabel: string;
  description: string;
  unit: string;
  maxLevel: number;
  /** Costs for purchasing level 1 -> 2, 2 -> 3, 3 -> 4, 4 -> 5, 5 -> max (5 purchases, levels 0..5) */
  costs: readonly number[];
  /** Effective gameplay value at level 0 through level 5 — starting values to tune */
  values: readonly number[];
}

export const UPGRADE_TUNING: Record<UpgradeTrackId, UpgradeTrackConfig> = {
  bladeWidth: {
    id: 'bladeWidth',
    name: 'Blade Width',
    shortLabel: 'Blade',
    description: 'Wider curved steel plow sweeps broader snowy lanes in one pass.',
    unit: 'm',
    maxLevel: 5,
    costs: [30, 80, 160, 275, 420],
    values: [2.15, 2.55, 2.95, 3.35, 3.8, 4.3],
  },
  enginePower: {
    id: 'enginePower',
    name: 'Engine Power',
    shortLabel: 'Engine',
    description: 'Higher torque and top cruising speed across deep snowdrifts.',
    unit: 'x',
    maxLevel: 5,
    costs: [35, 90, 175, 295, 445],
    values: [1.0, 1.12, 1.24, 1.36, 1.48, 1.62],
  },
  coinValue: {
    id: 'coinValue',
    name: 'Coin Value',
    shortLabel: 'Coins',
    description: 'Earn more coins for every cleared snow cell and sweeping combo.',
    unit: 'c',
    maxLevel: 5,
    costs: [45, 110, 205, 340, 520],
    values: [1.0, 1.35, 1.75, 2.2, 2.75, 3.4],
  },
  comboGrace: {
    id: 'comboGrace',
    name: 'Combo Grace',
    shortLabel: 'Grace',
    description: 'Extends the grace window so you can turn corners without dropping your chain.',
    unit: 's',
    maxLevel: 5,
    costs: [30, 75, 145, 240, 370],
    values: [2.6, 3.1, 3.6, 4.2, 4.8, 5.5],
  },
  boostCapacity: {
    id: 'boostCapacity',
    name: 'Boost Tank',
    shortLabel: 'Boost',
    description: 'Larger thermal fuel tank for longer overdrive sweeps and faster recovery.',
    unit: 'cap',
    maxLevel: 5,
    costs: [35, 80, 155, 255, 385],
    values: [100, 130, 165, 205, 250, 300],
  },
};

export const UPGRADE_ORDER: readonly UpgradeTrackId[] = [
  'bladeWidth',
  'enginePower',
  'coinValue',
  'comboGrace',
  'boostCapacity',
];

export const AUDIO_TUNING = {
  defaultMasterVolume: 0.65,
  engineBaseFreqHz: 52,
  engineMaxFreqHz: 128,
  engineBaseCutoffHz: 170,
  engineMaxCutoffHz: 640,
  engineMaxGain: 0.14,
  scrapeMaxGain: 0.18,
  scrapeFilterFreqHz: 1150,
  /** Ascending pentatonic frequencies (C5, D5, E5, G5, A5) for combo tiers x1..x5 */
  comboPentatonicHz: [523.25, 587.33, 659.25, 783.99, 880.0] as readonly number[],
  coinTickBaseHz: 1046.5,
  bumpBaseHz: 115,
  ambientPadGain: 0.045,
  ambientDuckGain: 0.015,
} as const;

export const LIGHTING_TUNING = {
  /** Day-to-dusk keyframes interpolated across shift progress 0..1 */
  daySky: '#8faed0',
  duskSky: '#1e2742',
  dayFog: '#9cb8d6',
  duskFog: '#232c4a',
  daySunColor: '#ffe3b3',
  duskSunColor: '#ff904d',
  daySunIntensity: 1.15,
  duskSunIntensity: 0.68,
  dayHemiSky: '#a8cdf5',
  duskHemiSky: '#47598f',
  dayHemiGround: '#43536b',
  duskHemiGround: '#202238',
  dayHemiIntensity: 0.52,
  duskHemiIntensity: 0.38,
  windowEmissiveDay: 1.5,
  windowEmissiveDusk: 2.8,
} as const;

export const STORAGE_TUNING = {
  saveKey: 'snowfall_shift_save_v1',
  saveVersion: 1,
} as const;
