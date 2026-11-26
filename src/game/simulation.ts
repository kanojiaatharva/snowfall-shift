/**
 * Fixed-timestep decoupled simulation engine for Snowfall Shift.
 * Runs cleanly independent of Three.js / React render rates.
 * Zero per-frame object allocations in hot paths.
 */

import {
  CAMERA_TUNING,
  COMBO_TUNING,
  LOOP_TUNING,
  SNOW_TUNING,
  VEHICLE_TUNING,
  type MapId,
} from '../config/tuning';
import { getMapBlueprint, isPointInsideObstacle } from '../config/maps';
import {
  applyComboClear,
  applyObstacleBumpToCombo,
  calculateCoinsForCells,
  computeClearPercent,
  createInitialComboState,
  getUpgradeValue,
  resolveCircleVsObstacle,
  sweepSnowWithBlade,
  tickComboGrace,
  type BumpResolution,
  type SnowGridData,
} from './rules';
import type {
  ComboState,
  FloatingPopup,
  InputState,
  MapBlueprint,
  ShiftSnapshot,
  SimAudioEvents,
  UpgradeLevels,
  VehicleState,
} from './types';

export interface SprayParticlePool {
  capacity: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  age: Float32Array;
  life: Float32Array;
  size: Float32Array;
  cursor: number;
}

function createSprayPool(capacity: number): SprayParticlePool {
  return {
    capacity,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    z: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    vz: new Float32Array(capacity),
    age: new Float32Array(capacity),
    life: new Float32Array(capacity),
    size: new Float32Array(capacity),
    cursor: 0,
  };
}

function buildSnowGridForMap(map: MapBlueprint): SnowGridData {
  const cellSize = SNOW_TUNING.cellSize;
  const cols = Math.ceil((map.halfWidth * 2) / cellSize);
  const rows = Math.ceil((map.halfDepth * 2) / cellSize);
  const originX = -cols * cellSize * 0.5;
  const originZ = -rows * cellSize * 0.5;
  const count = cols * rows;

  const clearable = new Uint8Array(count);
  const depth = new Float32Array(count);
  const cleared = new Uint8Array(count);
  const berm = new Float32Array(count);

  let totalClearable = 0;

  for (let r = 0; r < rows; r++) {
    const cz = originZ + (r + 0.5) * cellSize;
    for (let c = 0; c < cols; c++) {
      const cx = originX + (c + 0.5) * cellSize;
      const idx = r * cols + c;

      // Check if cell falls in snow-clearable road/driveway/plaza area
      let inClearableZone = false;
      for (let i = 0; i < map.snowRects.length; i++) {
        const rect = map.snowRects[i];
        if (
          Math.abs(cx - rect.x) <= rect.w * 0.5 &&
          Math.abs(cz - rect.z) <= rect.d * 0.5
        ) {
          inClearableZone = true;
          break;
        }
      }
      if (!inClearableZone) {
        for (let i = 0; i < map.snowCircles.length; i++) {
          const circ = map.snowCircles[i];
          const dx = cx - circ.x;
          const dz = cz - circ.z;
          if (dx * dx + dz * dz <= circ.r * circ.r) {
            inClearableZone = true;
            break;
          }
        }
      }

      // Exclude obstacle footprints so 100% clearable cells are actually reachable
      let blocked = false;
      for (let i = 0; i < map.obstacles.length; i++) {
        const obs = map.obstacles[i];
        if (isPointInsideObstacle(cx, cz, obs, 0.35)) {
          blocked = true;
          break;
        }
      }

      if (inClearableZone && !blocked) {
        clearable[idx] = 1;
        depth[idx] = SNOW_TUNING.baseSnowHeight;
        totalClearable++;
      } else {
        clearable[idx] = 0;
        depth[idx] = 0;
      }
    }
  }

  return {
    cols,
    rows,
    originX,
    originZ,
    cellSize,
    clearable,
    depth,
    cleared,
    berm,
    totalClearableCells: Math.max(1, totalClearable),
    clearedCells: 0,
  };
}

export class PlowSimulation {
  public map: MapBlueprint;
  public grid: SnowGridData;
  public vehicle: VehicleState;
  public combo: ComboState;
  public spray: SprayParticlePool;
  public popups: FloatingPopup[];

  public timeRemaining: number;
  public durationSec: number;
  public shiftCoins = 0;
  public shiftEnded = false;

  // Derived upgrade stats for current shift
  public bladeWidth: number;
  public engineMultiplier: number;
  public coinValueLevel: number;

  // Camera shake trauma (0..1) and hitstop timer
  public cameraTrauma = 0;
  public hitstopTimer = 0;

  // Reusable dirty cell buffer for GPU InstancedMesh updates (zero GC)
  public readonly dirtyCells = new Int32Array(512);
  public dirtyCellCount = 0;
  public fullGridDirty = true;

  // Floating popup batching (prevents spamming 10 tiny "+1" popups in one sweep)
  private pendingPopupCoins = 0;
  private pendingPopupTimer = 0;
  private pendingPopupX = 0;
  private pendingPopupZ = 0;
  private nextPopupId = 1;

  // Reusable bump resolution scratch struct
  private readonly bumpScratch: BumpResolution = {
    hit: false,
    pushX: 0,
    pushZ: 0,
    normalX: 0,
    normalZ: 0,
    penetration: 0,
  };

  // Fixed timestep accumulator
  private accumulator = 0;

  // Real FPS measurement ring buffer (last 40 render frames)
  private readonly frameDts = new Float32Array(40);
  private frameDtCursor = 0;
  private frameDtFilled = 0;
  public measuredFps = 0;

  // Per-frame aggregated audio events (consumed by audio bridge)
  public readonly audioEvents: SimAudioEvents = {
    cellsClearedThisStep: 0,
    coinsEarnedThisStep: 0,
    comboTierUpTo: null,
    comboDropped: false,
    bumped: false,
    bumpStrength: 0,
  };

  // Pre-allocated snapshot object for HUD
  private readonly snapshotOut: ShiftSnapshot;

  constructor(mapId: MapId, upgrades: UpgradeLevels) {
    this.map = getMapBlueprint(mapId);
    this.bladeWidth = getUpgradeValue('bladeWidth', upgrades.bladeWidth);
    this.engineMultiplier = getUpgradeValue('enginePower', upgrades.enginePower);
    this.coinValueLevel = upgrades.coinValue;

    const graceWindow = getUpgradeValue('comboGrace', upgrades.comboGrace);
    const boostCap = getUpgradeValue('boostCapacity', upgrades.boostCapacity);

    this.grid = buildSnowGridForMap(this.map);
    this.combo = createInitialComboState(graceWindow);
    this.spray = createSprayPool(SNOW_TUNING.maxSprayParticles);

    this.popups = Array.from({ length: COMBO_TUNING.maxFloatingPopups }, () => ({
      id: 0,
      worldX: 0,
      worldY: 0,
      worldZ: 0,
      amount: 0,
      tier: 1,
      age: 0,
      lifetime: COMBO_TUNING.popupLifetimeSec,
      active: false,
    }));

    this.durationSec = this.map.shiftDurationSec;
    this.timeRemaining = this.durationSec;

    this.vehicle = {
      x: this.map.spawn.x,
      z: this.map.spawn.z,
      vx: 0,
      vz: 0,
      yaw: this.map.spawn.yaw,
      speed: 0,
      steerAngle: 0,
      bladeTilt: 0,
      wheelSpin: 0,
      boostFuel: boostCap,
      boostMax: boostCap,
      isBoosting: false,
      boostRechargeTimer: 0,
      bumpCooldown: 0,
      bumpFlashTimer: 0,
      pitchWobble: 0,
      rollWobble: 0,
    };

    this.snapshotOut = {
      mapId: this.map.id,
      timeRemaining: this.timeRemaining,
      durationSec: this.durationSec,
      clearedCells: 0,
      totalClearableCells: this.grid.totalClearableCells,
      clearPercent: 0,
      shiftCoins: 0,
      comboTier: 1,
      chainCount: 0,
      graceRemaining: 0,
      graceMax: graceWindow,
      maxComboTier: 1,
      boostFuel: boostCap,
      boostMax: boostCap,
      isBoosting: false,
      speed: 0,
      fps: 0,
    };
  }

  public recordRenderFrameDt(rawDt: number): void {
    if (rawDt <= 0 || rawDt > 1) return;
    this.frameDts[this.frameDtCursor] = rawDt;
    this.frameDtCursor = (this.frameDtCursor + 1) % this.frameDts.length;
    if (this.frameDtFilled < this.frameDts.length) this.frameDtFilled++;
    let sum = 0;
    for (let i = 0; i < this.frameDtFilled; i++) {
      sum += this.frameDts[i];
    }
    this.measuredFps = sum > 0 ? this.frameDtFilled / sum : 0;
  }

  /**
   * Advances the fixed-timestep simulation by `frameDt` (clamped).
   * Returns true if the shift just ended on this frame.
   */
  public advanceFrame(frameDt: number, input: InputState, active: boolean): boolean {
    const dt = Math.min(Math.max(frameDt, 0), LOOP_TUNING.maxFrameDt);

    // Reset per-frame aggregated audio signals
    this.audioEvents.cellsClearedThisStep = 0;
    this.audioEvents.coinsEarnedThisStep = 0;
    this.audioEvents.comboTierUpTo = null;
    this.audioEvents.comboDropped = false;
    this.audioEvents.bumped = false;
    this.audioEvents.bumpStrength = 0;

    // Always decay camera trauma & particle visual effects in real dt
    if (this.cameraTrauma > 0) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - CAMERA_TUNING.shakeDecay * dt);
    }
    if (this.vehicle.bumpFlashTimer > 0) {
      this.vehicle.bumpFlashTimer = Math.max(0, this.vehicle.bumpFlashTimer - dt);
    }

    this.stepVisualParticles(dt);
    this.stepPopups(dt);

    if (!active || this.shiftEnded) {
      return false;
    }

    // Brief hitstop on obstacle bump keeps visuals ticking while freezing physics
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return false;
    }

    this.accumulator += dt;
    let steps = 0;
    const fixedDt = LOOP_TUNING.fixedDt;

    while (this.accumulator >= fixedDt && steps < LOOP_TUNING.maxSubSteps) {
      this.fixedStep(fixedDt, input);
      this.accumulator -= fixedDt;
      steps++;
      if (this.shiftEnded) break;
    }

    return this.shiftEnded;
  }

  private fixedStep(dt: number, input: InputState): void {
    // 1. Shift timer
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0) {
      this.flushPendingPopup();
      this.shiftEnded = true;
      return;
    }

    // 2. Combo grace timer
    const broke = tickComboGrace(this.combo, dt);
    if (broke) {
      this.audioEvents.comboDropped = true;
    }

    // 3. Vehicle steering, acceleration, boost, and cozy drift
    this.stepVehicle(dt, input);

    // 4. Obstacle soft-bump collision resolution
    this.stepCollisions();

    // 5. Plow blade snow sweeping + berm pushing + combo/coins
    this.stepPlowSweep(dt);

    // Check if player cleared 100% of the neighborhood early!
    if (this.grid.clearedCells >= this.grid.totalClearableCells) {
      this.flushPendingPopup();
      this.shiftEnded = true;
    }
  }

  private stepVehicle(dt: number, input: InputState): void {
    const v = this.vehicle;
    if (v.bumpCooldown > 0) v.bumpCooldown = Math.max(0, v.bumpCooldown - dt);

    let throttleInput = input.throttle;
    let steerInput = input.steer;

    // Support direct screen-space joystick (projected onto isometric ground plane)
    if (input.joystickActive) {
      const mag = Math.hypot(input.joystickX, input.joystickY);
      if (mag > 0.12) {
        // True isometric camera sits at (+1, +1, +1) looking at origin:
        // screen +X maps to (+0.707, -0.707) in (X, Z)
        // screen +Y (down) maps to (+0.707, +0.707) in (X, Z)
        const isoRightX = 0.70710678;
        const isoRightZ = -0.70710678;
        const isoDownX = 0.70710678;
        const isoDownZ = 0.70710678;

        const worldDirX = input.joystickX * isoRightX + input.joystickY * isoDownX;
        const worldDirZ = input.joystickX * isoRightZ + input.joystickY * isoDownZ;
        const desiredYaw = Math.atan2(worldDirX, worldDirZ);

        // Shortest signed angular diff
        let diff = desiredYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        steerInput = Math.max(-1, Math.min(1, diff * 2.4));
        throttleInput = Math.min(1, mag);
      }
    }

    // Boost logic
    const wantsBoost = input.boost && throttleInput > 0.1;
    if (wantsBoost && (v.isBoosting ? v.boostFuel > 0.5 : v.boostFuel >= VEHICLE_TUNING.boostMinEngage)) {
      v.isBoosting = true;
      v.boostFuel = Math.max(0, v.boostFuel - VEHICLE_TUNING.boostDrainPerSec * dt);
      v.boostRechargeTimer = VEHICLE_TUNING.boostRechargeDelay;
      if (v.boostFuel <= 0.01) {
        v.isBoosting = false;
      }
    } else {
      v.isBoosting = false;
      if (v.boostRechargeTimer > 0) {
        v.boostRechargeTimer = Math.max(0, v.boostRechargeTimer - dt);
      } else if (v.boostFuel < v.boostMax) {
        const rechargeBonus = 1 + (v.boostMax - 100) * 0.004;
        v.boostFuel = Math.min(
          v.boostMax,
          v.boostFuel + VEHICLE_TUNING.boostRechargePerSec * rechargeBonus * dt,
        );
      }
    }

    const maxSpeed =
      VEHICLE_TUNING.baseMaxSpeed *
      this.engineMultiplier *
      (v.isBoosting ? VEHICLE_TUNING.boostSpeedMultiplier : 1);
    const maxReverse = maxSpeed * VEHICLE_TUNING.reverseSpeedRatio;
    const accel =
      VEHICLE_TUNING.baseAcceleration *
      this.engineMultiplier *
      (v.isBoosting ? VEHICLE_TUNING.boostAccelMultiplier : 1);

    // Current forward and right unit vectors (yaw = 0 faces +Z)
    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);
    const rightX = Math.cos(v.yaw);
    const rightZ = -Math.sin(v.yaw);

    // Project velocity onto truck local axes
    let fwdVel = v.vx * fwdX + v.vz * fwdZ;
    let latVel = v.vx * rightX + v.vz * rightZ;

    // Apply throttle / brake / coast drag
    if (throttleInput > 0.01) {
      const rate = fwdVel < 0 ? VEHICLE_TUNING.brakeDeceleration : accel;
      fwdVel += throttleInput * rate * dt;
    } else if (throttleInput < -0.01) {
      const rate = fwdVel > 0 ? VEHICLE_TUNING.brakeDeceleration : accel * 0.72;
      fwdVel += throttleInput * rate * dt;
    } else {
      const drag = Math.exp(-VEHICLE_TUNING.coastDrag * dt);
      fwdVel *= drag;
      if (Math.abs(fwdVel) < 0.04) fwdVel = 0;
    }

    fwdVel = Math.max(-maxReverse, Math.min(maxSpeed, fwdVel));

    // Steering with smooth authority ramp (and reverse steering flip)
    const speedMag = Math.abs(fwdVel);
    const steerAuthority = Math.min(1, speedMag / VEHICLE_TUNING.minSteerSpeed);
    const dirSign = fwdVel >= -0.05 ? 1 : -1;
    const yawDelta = steerInput * VEHICLE_TUNING.turnRate * steerAuthority * dirSign * dt;
    v.yaw += yawDelta;

    // Smoothly damp lateral velocity for subtle snowy drift feel
    const lateralDamp = Math.exp(-VEHICLE_TUNING.lateralGrip * dt);
    latVel *= lateralDamp;

    // Reconstruct world velocity after yaw update
    const newFwdX = Math.sin(v.yaw);
    const newFwdZ = Math.cos(v.yaw);
    const newRightX = Math.cos(v.yaw);
    const newRightZ = -Math.sin(v.yaw);

    v.vx = newFwdX * fwdVel + newRightX * latVel;
    v.vz = newFwdZ * fwdVel + newRightZ * latVel;
    v.speed = Math.hypot(v.vx, v.vz);

    // Integrate position
    v.x += v.vx * dt;
    v.z += v.vz * dt;

    // Soft neighborhood perimeter boundary clamp
    const boundX = this.map.halfWidth - 1.4;
    const boundZ = this.map.halfDepth - 1.4;
    if (v.x < -boundX) {
      v.x = -boundX;
      v.vx = Math.abs(v.vx) * 0.3;
    } else if (v.x > boundX) {
      v.x = boundX;
      v.vx = -Math.abs(v.vx) * 0.3;
    }
    if (v.z < -boundZ) {
      v.z = -boundZ;
      v.vz = Math.abs(v.vz) * 0.3;
    } else if (v.z > boundZ) {
      v.z = boundZ;
      v.vz = -Math.abs(v.vz) * 0.3;
    }

    // Visual kinematics: wheel spin, front wheel steer, plow blade tilt, cozy body wobble
    v.wheelSpin += fwdVel * dt * 2.2;
    const steerLerp = 1 - Math.exp(-12 * dt);
    v.steerAngle += (steerInput * 0.45 - v.steerAngle) * steerLerp;

    const targetBladeTilt = steerInput * VEHICLE_TUNING.bladeMaxTilt;
    const tiltLerp = 1 - Math.exp(-VEHICLE_TUNING.bladeTiltDamping * dt);
    v.bladeTilt += (targetBladeTilt - v.bladeTilt) * tiltLerp;

    const targetPitch = throttleInput * -0.045 * (v.isBoosting ? 1.5 : 1);
    const targetRoll = -steerInput * Math.min(1, v.speed / 8) * 0.065;
    v.pitchWobble += (targetPitch - v.pitchWobble) * (1 - Math.exp(-8 * dt));
    v.rollWobble += (targetRoll - v.rollWobble) * (1 - Math.exp(-8 * dt));
  }

  private stepCollisions(): void {
    const v = this.vehicle;
    const obstacles = this.map.obstacles;
    const out = this.bumpScratch;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (!obs.solid) continue;

      if (resolveCircleVsObstacle(v.x, v.z, VEHICLE_TUNING.collisionRadius, obs, out)) {
        // Push truck gently out of obstacle
        v.x += out.pushX;
        v.z += out.pushZ;

        // Compute approach speed along collision normal
        const vn = v.vx * out.normalX + v.vz * out.normalZ;
        if (vn < 0) {
          const impactSpeed = -vn;
          const bounce = (1 + VEHICLE_TUNING.bumpRestitution) * vn;
          v.vx -= bounce * out.normalX;
          v.vz -= bounce * out.normalZ;
          // Damp tangential speed slightly for cozy tactile feel
          v.vx *= 0.82;
          v.vz *= 0.82;

          if (impactSpeed > 1.35 && v.bumpCooldown <= 0) {
            v.bumpCooldown = VEHICLE_TUNING.bumpPenaltyCooldown;
            v.bumpFlashTimer = 0.22;
            this.hitstopTimer = VEHICLE_TUNING.bumpHitstopSec;
            this.cameraTrauma = Math.min(1, this.cameraTrauma + Math.min(0.75, impactSpeed * 0.1));

            const dropped = applyObstacleBumpToCombo(this.combo);
            if (dropped) {
              this.audioEvents.comboDropped = true;
            }
            this.audioEvents.bumped = true;
            this.audioEvents.bumpStrength = Math.min(1, impactSpeed / 10);
          }
        }
      }
    }
  }

  private stepPlowSweep(dt: number): void {
    const v = this.vehicle;
    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);

    const bladeX = v.x + fwdX * VEHICLE_TUNING.bladeForwardOffset;
    const bladeZ = v.z + fwdZ * VEHICLE_TUNING.bladeForwardOffset;
    const effectiveBladeYaw = v.yaw + v.bladeTilt * 0.65;

    // Write dirty indices starting after any unconsumed dirty indices
    const remainingCapacity = this.dirtyCells.length - this.dirtyCellCount;
    if (remainingCapacity <= 0) {
      this.fullGridDirty = true;
    }

    const tempDirty = this.dirtyCells.subarray(this.dirtyCellCount);
    const sweepRes = sweepSnowWithBlade(
      this.grid,
      bladeX,
      bladeZ,
      effectiveBladeYaw,
      this.bladeWidth,
      VEHICLE_TUNING.bladeDepth,
      tempDirty,
    );

    if (sweepRes.dirtyCount > 0) {
      this.dirtyCellCount += sweepRes.dirtyCount;
      if (this.dirtyCellCount >= this.dirtyCells.length) {
        this.fullGridDirty = true;
      }
    }

    if (sweepRes.newlyCleared > 0) {
      const tierUp = applyComboClear(this.combo, sweepRes.newlyCleared);
      const earned = calculateCoinsForCells(
        sweepRes.newlyCleared,
        this.combo.tier,
        this.coinValueLevel,
      );

      this.shiftCoins += earned;
      this.audioEvents.cellsClearedThisStep += sweepRes.newlyCleared;
      this.audioEvents.coinsEarnedThisStep += earned;
      if (tierUp !== null) {
        this.audioEvents.comboTierUpTo = tierUp;
      }

      // Accumulate into smooth floating blade popup batch
      this.pendingPopupCoins += earned;
      this.pendingPopupX = bladeX;
      this.pendingPopupZ = bladeZ;

      // Spawn pooled snow spray particles off the tilted plow blade edges
      this.spawnSnowSpray(bladeX, bladeZ, effectiveBladeYaw, sweepRes.newlyCleared, v.speed);
    }

    // Flush batched floating "+N" popup smoothly
    if (this.pendingPopupCoins > 0) {
      this.pendingPopupTimer += dt;
      if (this.pendingPopupTimer >= COMBO_TUNING.popupBatchWindowSec) {
        this.flushPendingPopup();
      }
    }
  }

  private flushPendingPopup(): void {
    if (this.pendingPopupCoins <= 0) return;
    // Find inactive slot or oldest popup slot
    let slot = this.popups[0];
    for (let i = 0; i < this.popups.length; i++) {
      if (!this.popups[i].active) {
        slot = this.popups[i];
        break;
      }
      if (this.popups[i].age > slot.age) {
        slot = this.popups[i];
      }
    }
    slot.id = this.nextPopupId++;
    slot.worldX = this.pendingPopupX;
    slot.worldY = 1.25;
    slot.worldZ = this.pendingPopupZ;
    slot.amount = this.pendingPopupCoins;
    slot.tier = this.combo.tier;
    slot.age = 0;
    slot.lifetime = COMBO_TUNING.popupLifetimeSec;
    slot.active = true;

    this.pendingPopupCoins = 0;
    this.pendingPopupTimer = 0;
  }

  private spawnSnowSpray(
    bladeX: number,
    bladeZ: number,
    bladeYaw: number,
    cellsCleared: number,
    truckSpeed: number,
  ): void {
    const count = Math.min(10, cellsCleared * SNOW_TUNING.sprayParticlesPerCell);
    const rightX = Math.cos(bladeYaw);
    const rightZ = -Math.sin(bladeYaw);
    const fwdX = Math.sin(bladeYaw);
    const fwdZ = Math.cos(bladeYaw);
    const halfW = this.bladeWidth * 0.45;
    const pool = this.spray;

    for (let i = 0; i < count; i++) {
      const idx = pool.cursor;
      pool.cursor = (pool.cursor + 1) % pool.capacity;

      // Alternate throwing snow off left and right blade wings
      const side = (idx & 1) === 0 ? 1 : -1;
      const offsetAlongBlade = (Math.random() * 0.8 + 0.2) * halfW * side;

      pool.x[idx] = bladeX + rightX * offsetAlongBlade;
      pool.y[idx] = 0.25 + Math.random() * 0.2;
      pool.z[idx] = bladeZ + rightZ * offsetAlongBlade;

      const sideSpeed = (2.1 + Math.random() * 2.2) * side;
      const fwdSpeed = Math.max(1.2, truckSpeed * 0.35) + Math.random() * 1.1;

      pool.vx[idx] = rightX * sideSpeed + fwdX * fwdSpeed;
      pool.vy[idx] = 2.0 + Math.random() * 2.1;
      pool.vz[idx] = rightZ * sideSpeed + fwdZ * fwdSpeed;
      pool.age[idx] = 0;
      pool.life[idx] = 0.42 + Math.random() * 0.34;
      pool.size[idx] = 0.14 + Math.random() * 0.14;
    }
  }

  private stepVisualParticles(dt: number): void {
    const pool = this.spray;
    const gravity = 8.4;
    for (let i = 0; i < pool.capacity; i++) {
      if (pool.life[i] <= 0) continue;
      pool.age[i] += dt;
      if (pool.age[i] >= pool.life[i]) {
        pool.life[i] = 0;
        continue;
      }
      pool.x[i] += pool.vx[i] * dt;
      pool.y[i] += pool.vy[i] * dt;
      pool.z[i] += pool.vz[i] * dt;
      pool.vy[i] -= gravity * dt;
      if (pool.y[i] < 0.08) {
        pool.y[i] = 0.08;
        pool.vx[i] *= 0.7;
        pool.vz[i] *= 0.7;
      }
    }
  }

  private stepPopups(dt: number): void {
    for (let i = 0; i < this.popups.length; i++) {
      const p = this.popups[i];
      if (!p.active) continue;
      p.age += dt;
      p.worldY += 1.45 * dt;
      if (p.age >= p.lifetime) {
        p.active = false;
      }
    }
  }

  public getClearPercent(): number {
    return computeClearPercent(this.grid.clearedCells, this.grid.totalClearableCells);
  }

  public getShiftProgress(): number {
    if (this.durationSec <= 0) return 1;
    return Math.max(0, Math.min(1, 1 - this.timeRemaining / this.durationSec));
  }

  public getSnapshot(): ShiftSnapshot {
    const s = this.snapshotOut;
    s.mapId = this.map.id;
    s.timeRemaining = this.timeRemaining;
    s.durationSec = this.durationSec;
    s.clearedCells = this.grid.clearedCells;
    s.totalClearableCells = this.grid.totalClearableCells;
    s.clearPercent = this.getClearPercent();
    s.shiftCoins = this.shiftCoins;
    s.comboTier = this.combo.tier;
    s.chainCount = this.combo.chainCount;
    s.graceRemaining = this.combo.graceRemaining;
    s.graceMax = this.combo.graceMax;
    s.maxComboTier = this.combo.maxTierReached;
    s.boostFuel = this.vehicle.boostFuel;
    s.boostMax = this.vehicle.boostMax;
    s.isBoosting = this.vehicle.isBoosting;
    s.speed = this.vehicle.speed;
    s.fps = this.measuredFps;
    return { ...s };
  }
}
