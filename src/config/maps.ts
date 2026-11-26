import type { MapId } from '../config/tuning';
import { SHIFT_TUNING } from '../config/tuning';
import type { MapBlueprint, ObstacleDef } from '../game/types';

/** Deterministic PRNG for repeatable cozy diorama placement */
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generatePerimeterTrees(
  halfW: number,
  halfD: number,
  count: number,
  seed: number,
): Array<{ x: number; z: number; scale: number; tint: number }> {
  const rand = seededRandom(seed);
  const trees: Array<{ x: number; z: number; scale: number; tint: number }> = [];
  for (let i = 0; i < count; i++) {
    const side = i % 4;
    const margin = 3.2 + rand() * 9.5;
    let x = 0;
    let z = 0;
    if (side === 0) {
      x = -halfW - margin;
      z = (rand() * 2 - 1) * (halfD + 8);
    } else if (side === 1) {
      x = halfW + margin;
      z = (rand() * 2 - 1) * (halfD + 8);
    } else if (side === 2) {
      x = (rand() * 2 - 1) * (halfW + 8);
      z = -halfD - margin;
    } else {
      x = (rand() * 2 - 1) * (halfW + 8);
      z = halfD + margin;
    }
    trees.push({
      x,
      z,
      scale: 0.85 + rand() * 0.45,
      tint: rand(),
    });
  }
  return trees;
}

const CUL_DE_SAC: MapBlueprint = {
  id: 'cul-de-sac',
  name: 'Maple Cul-de-sac',
  subtitle: 'A quiet snow-globe dead end with six warm cottages and wide driveways.',
  halfWidth: 21,
  halfDepth: 21,
  shiftDurationSec: SHIFT_TUNING.defaultDurationSec,
  unlockRequirement: null,
  spawn: { x: 0, z: 14.5, yaw: Math.PI }, // Facing straight north (-Z) up the open entry street
  roads: [
    // Entry road leading into cul-de-sac bulb
    { x: 0, z: 11.5, w: 6.4, d: 15 },
    // Driveways radiating to cottages
    { x: -10.5, z: 11.0, w: 7.5, d: 3.4 },
    { x: 10.5, z: 11.0, w: 7.5, d: 3.4 },
    { x: -12.0, z: -2.0, w: 6.5, d: 3.6 },
    { x: 12.0, z: -2.0, w: 6.5, d: 3.6 },
    { x: -6.5, z: -12.2, w: 3.6, d: 6.5 },
    { x: 6.5, z: -12.2, w: 3.6, d: 6.5 },
  ],
  circles: [
    // Cul-de-sac turnaround bulb
    { x: 0, z: -2.0, r: 9.6 },
  ],
  snowRects: [
    { x: 0, z: 11.5, w: 7.2, d: 15.6 },
    { x: -10.5, z: 11.0, w: 7.6, d: 3.8 },
    { x: 10.5, z: 11.0, w: 7.6, d: 3.8 },
    { x: -12.0, z: -2.0, w: 6.8, d: 4.0 },
    { x: 12.0, z: -2.0, w: 6.8, d: 4.0 },
    { x: -6.5, z: -12.2, w: 4.0, d: 6.8 },
    { x: 6.5, z: -12.2, w: 4.0, d: 6.8 },
  ],
  snowCircles: [{ x: 0, z: -2.0, r: 10.0 }],
  obstacles: [
    // 6 Cozy Cottages around the cul-de-sac
    { id: 'c-h1', kind: 'house', x: -15.5, z: 11.0, hx: 3.0, hz: 2.5, rotation: Math.PI / 2, color: '#d97b54', accentColor: '#4c5e72', solid: true },
    { id: 'c-h2', kind: 'house', x: 15.5, z: 11.0, hx: 3.0, hz: 2.5, rotation: -Math.PI / 2, color: '#6b9080', accentColor: '#5c4738', solid: true },
    { id: 'c-h3', kind: 'house', x: -16.5, z: -2.0, hx: 3.1, hz: 2.6, rotation: Math.PI / 2, color: '#e0b36a', accentColor: '#4a5568', solid: true },
    { id: 'c-h4', kind: 'house', x: 16.5, z: -2.0, hx: 3.1, hz: 2.6, rotation: -Math.PI / 2, color: '#b56576', accentColor: '#3d4f5f', solid: true },
    { id: 'c-h5', kind: 'house', x: -7.5, z: -16.5, hx: 3.0, hz: 2.5, rotation: 0, color: '#7895b2', accentColor: '#5a4a42', solid: true },
    { id: 'c-h6', kind: 'house', x: 7.5, z: -16.5, hx: 3.0, hz: 2.5, rotation: 0, color: '#d48c6a', accentColor: '#465466', solid: true },

    // Central snow-island planter in the cul-de-sac with a festive pine & lamppost
    { id: 'c-center-tree', kind: 'tree', x: 0, z: -2.0, hx: 1.4, hz: 1.4, scale: 1.45, solid: true },

    // Parked cars (soft bump obstacles)
    { id: 'c-car1', kind: 'car', x: -10.8, z: 12.1, hx: 1.55, hz: 0.85, rotation: 0.04, color: '#c4514b', solid: true },
    { id: 'c-car2', kind: 'car', x: 11.2, z: -3.2, hx: 1.55, hz: 0.85, rotation: -0.08, color: '#4d7ea8', solid: true },
    { id: 'c-car3', kind: 'car', x: 4.1, z: 6.2, hx: 0.85, hz: 1.55, rotation: 0.02, color: '#6b9e78', solid: true },

    // Mailboxes along curbs
    { id: 'c-mb1', kind: 'mailbox', x: -4.2, z: 13.5, hx: 0.42, hz: 0.42, solid: true },
    { id: 'c-mb2', kind: 'mailbox', x: 4.2, z: 13.5, hx: 0.42, hz: 0.42, solid: true },
    { id: 'c-mb3', kind: 'mailbox', x: -9.8, z: 1.0, hx: 0.42, hz: 0.42, solid: true },
    { id: 'c-mb4', kind: 'mailbox', x: 9.8, z: 1.0, hx: 0.42, hz: 0.42, solid: true },

    // Trash bins
    { id: 'c-bin1', kind: 'bin', x: -4.3, z: 8.2, hx: 0.48, hz: 0.48, solid: true },
    { id: 'c-bin2', kind: 'bin', x: 4.4, z: 15.8, hx: 0.48, hz: 0.48, solid: true },

    // Picket fences framing yards
    { id: 'c-f1', kind: 'fence', x: -9.5, z: 15.5, hx: 3.4, hz: 0.28, rotation: 0, solid: true },
    { id: 'c-f2', kind: 'fence', x: 9.5, z: 15.5, hx: 3.4, hz: 0.28, rotation: 0, solid: true },
    { id: 'c-f3', kind: 'fence', x: -11.5, z: 4.5, hx: 2.8, hz: 0.28, rotation: 0.25, solid: true },
    { id: 'c-f4', kind: 'fence', x: 11.5, z: 4.5, hx: 2.8, hz: 0.28, rotation: -0.25, solid: true },
    { id: 'c-f5', kind: 'fence', x: 0, z: -15.2, hx: 3.0, hz: 0.28, rotation: 0, solid: true },

    // Warm lampposts
    { id: 'c-lamp1', kind: 'lamppost', x: -4.4, z: 5.5, hx: 0.36, hz: 0.36, solid: true },
    { id: 'c-lamp2', kind: 'lamppost', x: 4.4, z: 10.5, hx: 0.36, hz: 0.36, solid: true },
    { id: 'c-lamp3', kind: 'lamppost', x: -8.6, z: -7.5, hx: 0.36, hz: 0.36, solid: true },
    { id: 'c-lamp4', kind: 'lamppost', x: 8.6, z: -7.5, hx: 0.36, hz: 0.36, solid: true },

    // Yard pine trees
    { id: 'c-t1', kind: 'tree', x: -14.0, z: 5.5, hx: 1.0, hz: 1.0, scale: 1.15, solid: true },
    { id: 'c-t2', kind: 'tree', x: 14.0, z: 5.5, hx: 1.0, hz: 1.0, scale: 1.1, solid: true },
    { id: 'c-t3', kind: 'tree', x: -13.5, z: -10.5, hx: 1.0, hz: 1.0, scale: 1.25, solid: true },
    { id: 'c-t4', kind: 'tree', x: 13.5, z: -10.5, hx: 1.0, hz: 1.0, scale: 1.2, solid: true },
    { id: 'c-t5', kind: 'tree', x: 0, z: -13.2, hx: 0.95, hz: 0.95, scale: 1.05, solid: true },
  ],
  perimeterTrees: generatePerimeterTrees(21, 21, 48, 101),
  stringLights: [
    { x1: -4.4, y1: 3.9, z1: 5.5, x2: 4.4, y2: 3.9, z2: 10.5 },
    { x1: -8.6, y1: 3.9, z1: -7.5, x2: 0, y2: 4.2, z2: -2.0 },
    { x1: 8.6, y1: 3.9, z1: -7.5, x2: 0, y2: 4.2, z2: -2.0 },
  ],
};

const MAIN_STREET: MapBlueprint = {
  id: 'main-street',
  name: 'Lantern Main Street',
  subtitle: 'A bustling winter avenue with storefronts, side lanes, and curb-parked sedans.',
  halfWidth: 27,
  halfDepth: 23,
  shiftDurationSec: 100,
  unlockRequirement: { mapId: 'cul-de-sac', minStars: 1 },
  spawn: { x: -18, z: 0, yaw: Math.PI / 2 }, // Facing straight east (+X) down Main Street
  roads: [
    // Main east-west avenue
    { x: 0, z: 0, w: 46, d: 8.4 },
    // Cross street west
    { x: -10, z: 0, w: 6.4, d: 34 },
    // Cross street east
    { x: 10, z: 0, w: 6.4, d: 34 },
    // Cozy shopfront parking bays
    { x: 0, z: -9.5, w: 12, d: 5.2 },
    { x: 0, z: 9.5, w: 12, d: 5.2 },
  ],
  circles: [],
  snowRects: [
    { x: 0, z: 0, w: 46.8, d: 9.0 },
    { x: -10, z: 0, w: 7.0, d: 34.4 },
    { x: 10, z: 0, w: 7.0, d: 34.4 },
    { x: 0, z: -9.5, w: 12.6, d: 5.6 },
    { x: 0, z: 9.5, w: 12.6, d: 5.6 },
  ],
  snowCircles: [],
  obstacles: [
    // North storefronts & cottages
    { id: 'm-h1', kind: 'house', x: -19.5, z: -11.0, hx: 3.2, hz: 2.6, rotation: 0, color: '#c86d51', accentColor: '#3f5166', solid: true },
    { id: 'm-h2', kind: 'house', x: 0, z: -16.5, hx: 3.8, hz: 2.8, rotation: 0, color: '#6b9080', accentColor: '#4f3e34', solid: true },
    { id: 'm-h3', kind: 'house', x: 19.5, z: -11.0, hx: 3.2, hz: 2.6, rotation: 0, color: '#d9a45b', accentColor: '#475569', solid: true },
    // South storefronts & cottages
    { id: 'm-h4', kind: 'house', x: -19.5, z: 11.0, hx: 3.2, hz: 2.6, rotation: Math.PI, color: '#7a95b3', accentColor: '#4b5563', solid: true },
    { id: 'm-h5', kind: 'house', x: 0, z: 16.5, hx: 3.8, hz: 2.8, rotation: Math.PI, color: '#b56576', accentColor: '#3d4f5f', solid: true },
    { id: 'm-h6', kind: 'house', x: 19.5, z: 11.0, hx: 3.2, hz: 2.6, rotation: Math.PI, color: '#d48c6a', accentColor: '#465466', solid: true },

    // Parked cars along Main Street & side avenues
    { id: 'm-car1', kind: 'car', x: -15.0, z: -3.2, hx: 1.55, hz: 0.85, rotation: 0, color: '#c4514b', solid: true },
    { id: 'm-car2', kind: 'car', x: -2.8, z: -3.3, hx: 1.55, hz: 0.85, rotation: 0.03, color: '#4d7ea8', solid: true },
    { id: 'm-car3', kind: 'car', x: 3.2, z: 3.3, hx: 1.55, hz: 0.85, rotation: -0.02, color: '#e0a951', solid: true },
    { id: 'm-car4', kind: 'car', x: 16.5, z: -3.2, hx: 1.55, hz: 0.85, rotation: 0, color: '#6b9e78', solid: true },
    { id: 'm-car5', kind: 'car', x: -12.1, z: 11.2, hx: 0.85, hz: 1.55, rotation: 0, color: '#8f6b99', solid: true },
    { id: 'm-car6', kind: 'car', x: 12.1, z: -10.8, hx: 0.85, hz: 1.55, rotation: 0, color: '#c97a4b', solid: true },

    // Lampposts framing the intersections
    { id: 'm-l1', kind: 'lamppost', x: -5.4, z: -5.4, hx: 0.36, hz: 0.36, solid: true },
    { id: 'm-l2', kind: 'lamppost', x: 5.4, z: -5.4, hx: 0.36, hz: 0.36, solid: true },
    { id: 'm-l3', kind: 'lamppost', x: -5.4, z: 5.4, hx: 0.36, hz: 0.36, solid: true },
    { id: 'm-l4', kind: 'lamppost', x: 5.4, z: 5.4, hx: 0.36, hz: 0.36, solid: true },
    { id: 'm-l5', kind: 'lamppost', x: -14.6, z: 5.2, hx: 0.36, hz: 0.36, solid: true },
    { id: 'm-l6', kind: 'lamppost', x: 14.6, z: -5.2, hx: 0.36, hz: 0.36, solid: true },

    // Bins & Mailboxes
    { id: 'm-b1', kind: 'bin', x: -5.8, z: -8.0, hx: 0.48, hz: 0.48, solid: true },
    { id: 'm-b2', kind: 'bin', x: 5.8, z: 8.0, hx: 0.48, hz: 0.48, solid: true },
    { id: 'm-b3', kind: 'bin', x: 14.2, z: 5.2, hx: 0.48, hz: 0.48, solid: true },
    { id: 'm-mb1', kind: 'mailbox', x: -14.2, z: -5.2, hx: 0.42, hz: 0.42, solid: true },
    { id: 'm-mb2', kind: 'mailbox', x: 5.8, z: -11.8, hx: 0.42, hz: 0.42, solid: true },

    // Corner pines & fences
    { id: 'm-t1', kind: 'tree', x: -18.0, z: -6.2, hx: 1.0, hz: 1.0, scale: 1.15, solid: true },
    { id: 'm-t2', kind: 'tree', x: 18.0, z: 6.2, hx: 1.0, hz: 1.0, scale: 1.2, solid: true },
    { id: 'm-t3', kind: 'tree', x: -5.5, z: -14.5, hx: 1.0, hz: 1.0, scale: 1.1, solid: true },
    { id: 'm-t4', kind: 'tree', x: 5.5, z: 14.5, hx: 1.0, hz: 1.0, scale: 1.15, solid: true },
    { id: 'm-f1', kind: 'fence', x: -19.5, z: -6.5, hx: 2.6, hz: 0.28, rotation: 0, solid: true },
    { id: 'm-f2', kind: 'fence', x: 19.5, z: 6.5, hx: 2.6, hz: 0.28, rotation: 0, solid: true },
  ],
  perimeterTrees: generatePerimeterTrees(27, 23, 58, 202),
  stringLights: [
    { x1: -5.4, y1: 3.9, z1: -5.4, x2: 5.4, y2: 3.9, z2: 5.4 },
    { x1: 5.4, y1: 3.9, z1: -5.4, x2: -5.4, y2: 3.9, z2: 5.4 },
    { x1: -14.6, y1: 3.9, z1: 5.2, x2: -5.4, y2: 3.9, z2: -5.4 },
    { x1: 14.6, y1: 3.9, z1: -5.2, x2: 5.4, y2: 3.9, z2: 5.4 },
  ],
};

const TOWN_SQUARE: MapBlueprint = {
  id: 'town-square',
  name: 'Bellflower Town Square',
  subtitle: 'A festive snow-globe plaza encircling the lantern gazebo, with four branching avenues.',
  halfWidth: 30,
  halfDepth: 28,
  shiftDurationSec: 115,
  unlockRequirement: { mapId: 'main-street', minStars: 1 },
  spawn: { x: 0, z: 21.5, yaw: Math.PI }, // Facing north toward the central gazebo landmark
  roads: [
    // North-south boulevard
    { x: 0, z: 0, w: 8.2, d: 48 },
    // East-west boulevard
    { x: 0, z: 0, w: 50, d: 8.2 },
    // Outer ring lanes
    { x: -18, z: 0, w: 5.8, d: 34 },
    { x: 18, z: 0, w: 5.8, d: 34 },
    { x: 0, z: -17, w: 38, d: 5.8 },
    { x: 0, z: 17, w: 38, d: 5.8 },
  ],
  circles: [{ x: 0, z: 0, r: 12.2 }],
  snowRects: [
    { x: 0, z: 0, w: 8.8, d: 48.6 },
    { x: 0, z: 0, w: 50.6, d: 8.8 },
    { x: -18, z: 0, w: 6.2, d: 34.6 },
    { x: 18, z: 0, w: 6.2, d: 34.6 },
    { x: 0, z: -17, w: 38.6, d: 6.2 },
    { x: 0, z: 17, w: 38.6, d: 6.2 },
  ],
  snowCircles: [{ x: 0, z: 0, r: 12.6 }],
  obstacles: [
    // Central Town Square Clock Gazebo Landmark
    { id: 't-gazebo', kind: 'gazebo', x: 0, z: 0, hx: 3.1, hz: 3.1, solid: true },

    // Four quadrant cottages
    { id: 't-h1', kind: 'house', x: -11.2, z: -10.8, hx: 2.8, hz: 2.4, rotation: Math.PI * 0.25, color: '#d97b54', accentColor: '#3f5166', solid: true },
    { id: 't-h2', kind: 'house', x: 11.2, z: -10.8, hx: 2.8, hz: 2.4, rotation: -Math.PI * 0.25, color: '#6b9080', accentColor: '#564336', solid: true },
    { id: 't-h3', kind: 'house', x: -11.2, z: 10.8, hx: 2.8, hz: 2.4, rotation: Math.PI * 0.75, color: '#e0b36a', accentColor: '#485568', solid: true },
    { id: 't-h4', kind: 'house', x: 11.2, z: 10.8, hx: 2.8, hz: 2.4, rotation: -Math.PI * 0.75, color: '#b56576', accentColor: '#3c4d5e', solid: true },

    // Outer perimeter cottages
    { id: 't-h5', kind: 'house', x: -25.0, z: -11.5, hx: 3.0, hz: 2.5, rotation: Math.PI / 2, color: '#7895b2', accentColor: '#52443b', solid: true },
    { id: 't-h6', kind: 'house', x: 25.0, z: -11.5, hx: 3.0, hz: 2.5, rotation: -Math.PI / 2, color: '#d48c6a', accentColor: '#455466', solid: true },
    { id: 't-h7', kind: 'house', x: -25.0, z: 11.5, hx: 3.0, hz: 2.5, rotation: Math.PI / 2, color: '#709786', accentColor: '#4f3f35', solid: true },
    { id: 't-h8', kind: 'house', x: 25.0, z: 11.5, hx: 3.0, hz: 2.5, rotation: -Math.PI / 2, color: '#c8735b', accentColor: '#3d4f63', solid: true },

    // Parked cars around the square
    { id: 't-car1', kind: 'car', x: -15.8, z: -15.0, hx: 1.55, hz: 0.85, rotation: 0, color: '#c4514b', solid: true },
    { id: 't-car2', kind: 'car', x: 15.8, z: -15.0, hx: 1.55, hz: 0.85, rotation: 0, color: '#4d7ea8', solid: true },
    { id: 't-car3', kind: 'car', x: -19.8, z: 5.5, hx: 0.85, hz: 1.55, rotation: 0, color: '#e0a951', solid: true },
    { id: 't-car4', kind: 'car', x: 19.8, z: -5.5, hx: 0.85, hz: 1.55, rotation: 0, color: '#6b9e78', solid: true },
    { id: 't-car5', kind: 'car', x: -8.5, z: 19.2, hx: 1.55, hz: 0.85, rotation: 0.04, color: '#8f6b99', solid: true },
    { id: 't-car6', kind: 'car', x: 9.2, z: 19.2, hx: 1.55, hz: 0.85, rotation: -0.05, color: '#c97a4b', solid: true },
    { id: 't-car7', kind: 'car', x: -2.8, z: -21.0, hx: 0.85, hz: 1.55, rotation: 0, color: '#5b8ea8', solid: true },

    // Plaza lampposts around the circle
    { id: 't-l1', kind: 'lamppost', x: -7.8, z: -7.8, hx: 0.36, hz: 0.36, solid: true },
    { id: 't-l2', kind: 'lamppost', x: 7.8, z: -7.8, hx: 0.36, hz: 0.36, solid: true },
    { id: 't-l3', kind: 'lamppost', x: -7.8, z: 7.8, hx: 0.36, hz: 0.36, solid: true },
    { id: 't-l4', kind: 'lamppost', x: 7.8, z: 7.8, hx: 0.36, hz: 0.36, solid: true },

    // Bins & Mailboxes
    { id: 't-b1', kind: 'bin', x: -5.4, z: 14.0, hx: 0.48, hz: 0.48, solid: true },
    { id: 't-b2', kind: 'bin', x: 5.4, z: -14.0, hx: 0.48, hz: 0.48, solid: true },
    { id: 't-b3', kind: 'bin', x: -14.5, z: -5.0, hx: 0.48, hz: 0.48, solid: true },
    { id: 't-b4', kind: 'bin', x: 14.5, z: 5.0, hx: 0.48, hz: 0.48, solid: true },
    { id: 't-mb1', kind: 'mailbox', x: -14.5, z: 13.8, hx: 0.42, hz: 0.42, solid: true },
    { id: 't-mb2', kind: 'mailbox', x: 14.5, z: -13.8, hx: 0.42, hz: 0.42, solid: true },

    // Plaza pines
    { id: 't-t1', kind: 'tree', x: -14.0, z: -7.2, hx: 0.95, hz: 0.95, scale: 1.15, solid: true },
    { id: 't-t2', kind: 'tree', x: 14.0, z: -7.2, hx: 0.95, hz: 0.95, scale: 1.2, solid: true },
    { id: 't-t3', kind: 'tree', x: -14.0, z: 7.2, hx: 0.95, hz: 0.95, scale: 1.1, solid: true },
    { id: 't-t4', kind: 'tree', x: 14.0, z: 7.2, hx: 0.95, hz: 0.95, scale: 1.25, solid: true },
  ],
  perimeterTrees: generatePerimeterTrees(30, 28, 66, 303),
  stringLights: [
    { x1: -7.8, y1: 3.9, z1: -7.8, x2: 0, y2: 5.0, z2: 0 },
    { x1: 7.8, y1: 3.9, z1: -7.8, x2: 0, y2: 5.0, z2: 0 },
    { x1: -7.8, y1: 3.9, z1: 7.8, x2: 0, y2: 5.0, z2: 0 },
    { x1: 7.8, y1: 3.9, z1: 7.8, x2: 0, y2: 5.0, z2: 0 },
    { x1: -7.8, y1: 3.9, z1: -7.8, x2: 7.8, y2: 3.9, z2: -7.8 },
    { x1: -7.8, y1: 3.9, z1: 7.8, x2: 7.8, y2: 3.9, z2: 7.8 },
  ],
};

export const MAP_ORDER: readonly MapId[] = [
  'cul-de-sac',
  'main-street',
  'town-square',
];

export const MAPS: Record<MapId, MapBlueprint> = {
  'cul-de-sac': CUL_DE_SAC,
  'main-street': MAIN_STREET,
  'town-square': TOWN_SQUARE,
};

export function getMapBlueprint(id: MapId): MapBlueprint {
  return MAPS[id];
}

export function isPointInsideObstacle(
  x: number,
  z: number,
  obs: ObstacleDef,
  padding = 0.2,
): boolean {
  const dx = x - obs.x;
  const dz = z - obs.z;
  const rot = -(obs.rotation ?? 0);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= obs.hx + padding && Math.abs(lz) <= obs.hz + padding;
}
