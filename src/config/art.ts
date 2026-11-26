/**
 * Snowfall Shift — "Lofi Snow Globe" Art Direction Tokens
 * Single source of truth for EVERY color, light, material, particle, post-process,
 * idle-motion, and UI harmony token. No hardcoded colors elsewhere.
 *
 * Five pillars: SOFT · MINIMAL · WARM-GLOW · MUTED · SLOW
 */

export const ART_PALETTE = {
  /** Maximum HSL saturation cap enforced across all world surfaces (excluding warm glow focal points) */
  maxWorldSaturation: 0.42,

  // Snow & Ground
  snowLit: '#EEF0F5',
  snowShade: '#C9CFE0', // lavender-blue, never grey
  snowBerm: '#D6DCEA',
  snowYard: '#DCE1EE',
  snowSparkle: '#FFFBF2',

  // Sky & Horizon Haze (quiet blue-hour with warm peach horizon)
  skyDayTop: '#DCE0EC',
  skyDayHorizon: '#F3E9E4',
  skyDuskTop: '#8C94B4',
  skyDuskHorizon: '#D8B7AC',
  fogDay: '#E7E4EA',
  fogDusk: '#9EA0BA',

  // Cleared Road / Pavement (wet slate-mauve, never near-black)
  roadCleared: '#8E90A6',
  roadGrainDark: '#7C7E96',
  roadGrainLight: '#9FA1B6',
  roadSeam: 'rgba(238, 240, 245, 0.16)',

  // Foliage & Wood
  pineLit: '#8FA89A', // dusty sage
  pineShade: '#6F8A7E',
  trunk: '#8B7670',

  // Cozy Muted Cottage Walls (5 dusty pastel hues, saturation-capped)
  houseWalls: [
    '#E3B8A0', // dusty peach
    '#A9BFA8', // soft sage
    '#A5B5CC', // powder blue
    '#D1A0A4', // dusty rose
    '#E8D3A0', // warm butter
  ] as readonly string[],

  roofSlate: '#6C6F85',
  chimneyBrick: '#A66F68',
  doorWood: '#826C66',
  foundationStone: '#9093A8',
  smokeWisp: '#ECECF4',

  // Warm Glow Focal Points (the ONLY bright warm elements)
  windowGlow: '#FFD9A0',
  windowFrame: '#6C6F85',
  stringWire: '#6C6F85',
  stringBulbA: '#FFD9A0',
  stringBulbB: '#FFE4BA',
  lampHalo: '#FFD9A0',
  headlightCone: '#FFE0AE',

  // Hero Plow Truck
  plowBody: '#F0E4D0', // warm cream
  plowAccent: '#D9776B', // muted tomato
  plowBlade: '#E8C377', // soft butter
  plowSteel: '#9CA1B4',
  plowTire: '#5E6074', // soft lavender-slate, never pure black
  plowBedWood: '#A88E7D',
  plowSalt: '#EFE7DA',

  // Parked Cars & Neighborhood Props (all drawn from the same muted family)
  carColors: [
    '#D9776B', // muted tomato
    '#A5B5CC', // powder blue
    '#A9BFA8', // sage
    '#E8D3A0', // butter
    '#D1A0A4', // dusty rose
  ] as readonly string[],
  carGlass: '#BAC3D6',
  fenceWood: '#E5E0DA',
  mailboxBody: '#D9776B',
  binBody: '#7F968C',
  lamppostMetal: '#6C6F85',
  gazeboCopper: '#83A198',

  // Shadows (tinted lavender, never black)
  shadowTint: '#6E6A8C',
  shadowContactOpacity: 0.34,
} as const;

export const ART_LIGHTING = {
  /** Warm low-angle key light */
  daySunColor: '#FFE8CC',
  duskSunColor: '#F6B896',
  daySunIntensity: 1.05,
  duskSunIntensity: 0.68,

  /** Cool lavender hemisphere fill (keeps shadows dusty blue-lavender, never black) */
  dayHemiSky: '#DCE2F2',
  duskHemiSky: '#9BA2C4',
  dayHemiGround: '#9894B4',
  duskHemiGround: '#6C6A8C',
  dayHemiIntensity: 0.82,
  duskHemiIntensity: 0.66,

  /** Subtle warm ambient floor guaranteeing zero pure-black pixels */
  ambientColor: '#C9CFE0',
  ambientIntensity: 0.24,

  /** Calibrated matte IBL reflection intensity */
  environmentIntensity: 0.16,

  /** Window & lamp emissive intensity (soft warm glow without harsh clipping) */
  windowEmissiveDay: 0.85,
  windowEmissiveDusk: 1.45,
  bulbEmissive: 1.35,
  headlightEmissive: 1.3,
  beaconEmissive: 1.1,

  /** Fog distances well past camera distance so foreground stays crisp & soft */
  fogNear: 78,
  fogFar: 162,

  /** Exposure (gentle, slightly soft lofi filmic curve) */
  toneMappingExposure: 1.0,
} as const;

export const ART_MATERIALS = {
  /** Smooth 3-band soft matte toon ramp values (no deep black shadows) */
  toonBands: [176, 214, 240, 255] as readonly number[],
  matteRoughness: 0.9,
  softSatinRoughness: 0.72,
  metalnessCap: 0.16,
} as const;

export const ART_PARTICLES = {
  /** Multi-layer falling snow depths */
  snowLayers: [
    { countFull: 150, countReduced: 35, size: 6.5, speed: 1.05, opacity: 0.52, drift: 0.42 },
    { countFull: 170, countReduced: 35, size: 4.4, speed: 0.78, opacity: 0.44, drift: 0.32 },
    { countFull: 130, countReduced: 25, size: 2.8, speed: 0.56, opacity: 0.34, drift: 0.22 },
  ] as readonly {
    countFull: number;
    countReduced: number;
    size: number;
    speed: number;
    opacity: number;
    drift: number;
  }[],
  /** Rare, tiny, slow snow surface sparkles */
  sparkleCount: 44,
  sparkleSize: 3.4,
  /** Chimney smoke wisps per house */
  wispsPerChimney: 4,
} as const;

export const ART_IDLE_MOTION = {
  windowBreathHz: 0.14,
  windowBreathAmp: 0.08,
  stringWaveHz: 0.38,
  stringWaveAmp: 0.16,
  treeSwayHz: 0.36,
  treeSwayRad: 0.016,
  smokeRiseSpeed: 0.48,
  smokeDriftAmp: 0.28,
} as const;

export const ART_POST = {
  /** Master enable for GPU devices (always switchable off for low-end / software GL) */
  enabledByDefault: true,
  /** Emissive-only gentle bloom (high threshold prevents glow spill onto walls/snow) */
  bloomStrength: 0.22,
  bloomRadius: 0.62,
  bloomThreshold: 0.92,
  /** Very subtle miniature tilt-shift blur at top & bottom of viewport */
  tiltShiftStrength: 0.0022,
  tiltShiftFocusY: 0.5,
  tiltShiftClearBand: 0.22,
  /** Soft lavender-tinted vignette */
  vignetteStrength: 0.26,
  vignetteTint: '#6E6A8C',
  /** Light warm film grain */
  grainAmount: 0.022,
  /** Color grade: lift shadows toward blue-violet, warm highlights slightly, softer contrast */
  shadowLift: [0.028, 0.024, 0.058] as readonly [number, number, number],
  highlightWarm: [1.028, 1.005, 0.972] as readonly [number, number, number],
  contrast: 0.94,
} as const;

export const ART_UI = {
  /** Single warm amber accent across HUD & menus */
  accent: '#E8B96A',
  accentHover: '#F0C77E',
  accentText: '#23283B',
  surfaceGlass: 'rgba(34, 40, 60, 0.72)',
  surfaceGlassStrong: 'rgba(30, 36, 55, 0.84)',
  surfaceInset: 'rgba(22, 27, 43, 0.52)',
  borderSoft: 'rgba(238, 240, 245, 0.20)',
  textPrimary: '#F3F1EC',
  textMuted: '#C7CDD9',
  textSubtle: '#A4ACBE',
  gsapDuration: 0.38,
} as const;

export const ART_AUDIO = {
  masterLowpassHz: 2350,
  reverbSeconds: 1.05,
  reverbDecay: 2.8,
  reverbWetGain: 0.2,
  detuneCents: 5,
  softAttackSec: 0.022,
  vinylCrackleGain: 0.012,
} as const;

/** Deterministic muted house wall color picker (never touches maps.ts) */
export function getLofiHouseColor(index: number): string {
  const arr = ART_PALETTE.houseWalls;
  return arr[((index % arr.length) + arr.length) % arr.length];
}

/** Deterministic muted car color picker */
export function getLofiCarColor(index: number): string {
  const arr = ART_PALETTE.carColors;
  return arr[((index % arr.length) + arr.length) % arr.length];
}
