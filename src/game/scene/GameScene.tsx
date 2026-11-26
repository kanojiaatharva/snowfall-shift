import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrthographicCamera } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { CAMERA_TUNING, LOOP_TUNING } from '../../config/tuning';
import {
  ART_LIGHTING,
  ART_PALETTE,
  ART_PARTICLES,
  ART_POST,
} from '../../config/art';
import { getMapBlueprint } from '../../config/maps';
import { useGameStore } from '../../state/gameStore';
import { PlowSimulation } from '../simulation';
import type { InputHub } from '../input';
import { synthAudio } from '../../audio/synthEngine';
import { createProceduralTextures } from '../proceduralTextures';
import { detectSoftwareGl, prefersReducedMotion } from './isSoftwareGl';
import { NeighborhoodDiorama, PlowTruckMesh } from './DioramaProps';
import { SnowField } from './SnowField';

// Pre-allocated scratch helpers (zero per-frame allocations)
const _skyDayTop = new THREE.Color(ART_PALETTE.skyDayTop);
const _skyDayHorizon = new THREE.Color(ART_PALETTE.skyDayHorizon);
const _skyDuskTop = new THREE.Color(ART_PALETTE.skyDuskTop);
const _skyDuskHorizon = new THREE.Color(ART_PALETTE.skyDuskHorizon);
const _fogDay = new THREE.Color(ART_PALETTE.fogDay);
const _fogDusk = new THREE.Color(ART_PALETTE.fogDusk);
const _sunDay = new THREE.Color(ART_LIGHTING.daySunColor);
const _sunDusk = new THREE.Color(ART_LIGHTING.duskSunColor);
const _hemiSkyDay = new THREE.Color(ART_LIGHTING.dayHemiSky);
const _hemiSkyDusk = new THREE.Color(ART_LIGHTING.duskHemiSky);
const _hemiGndDay = new THREE.Color(ART_LIGHTING.dayHemiGround);
const _hemiGndDusk = new THREE.Color(ART_LIGHTING.duskHemiGround);
const _bgColor = new THREE.Color();
const _duskMix = new THREE.Color();
const _projVec = new THREE.Vector3();

export interface ScreenPopupItem {
  id: number;
  x: number;
  y: number;
  amount: number;
  tier: number;
  progress: number;
}

/**
 * Custom Lofi Snow Globe Color Grade + Subtle Tilt-Shift + Soft Lavender Vignette + Light Grain.
 * Zero chromatic aberration. All parameters driven by /src/config/art.ts.
 */
const LofiGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uTiltStrength: { value: ART_POST.tiltShiftStrength },
    uFocusY: { value: ART_POST.tiltShiftFocusY },
    uClearBand: { value: ART_POST.tiltShiftClearBand },
    uShadowLift: { value: new THREE.Vector3(...ART_POST.shadowLift) },
    uHighlightWarm: { value: new THREE.Vector3(...ART_POST.highlightWarm) },
    uContrast: { value: ART_POST.contrast },
    uVignetteStrength: { value: ART_POST.vignetteStrength },
    uVignetteTint: { value: new THREE.Color(ART_POST.vignetteTint) },
    uGrainAmount: { value: ART_POST.grainAmount },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uTiltStrength;
    uniform float uFocusY;
    uniform float uClearBand;
    uniform vec3 uShadowLift;
    uniform vec3 uHighlightWarm;
    uniform float uContrast;
    uniform float uVignetteStrength;
    uniform vec3 uVignetteTint;
    uniform float uGrainAmount;
    varying vec2 vUv;

    float rand2d(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      // 1. Subtle tilt-shift blur strictly at top & bottom bands to sell miniature scale
      float blurMask = smoothstep(uClearBand, 0.5, abs(vUv.y - uFocusY));
      float r = blurMask * uTiltStrength;
      vec4 c = texture2D(tDiffuse, vUv) * 0.36;
      c += texture2D(tDiffuse, vUv + vec2(0.0, r)) * 0.16;
      c += texture2D(tDiffuse, vUv - vec2(0.0, r)) * 0.16;
      c += texture2D(tDiffuse, vUv + vec2(r * 0.7, 0.0)) * 0.16;
      c += texture2D(tDiffuse, vUv - vec2(r * 0.7, 0.0)) * 0.16;

      vec3 col = c.rgb;

      // 2. Lift shadows toward blue-violet & warm highlights softly
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col += uShadowLift * (1.0 - smoothstep(0.0, 0.65, lum));
      col *= mix(vec3(1.0), uHighlightWarm, smoothstep(0.45, 1.0, lum));

      // 3. Soft slightly lowered lofi contrast
      col = (col - 0.5) * uContrast + 0.5;

      // 4. Gentle lavender-tinted vignette
      float dist = distance(vUv, vec2(0.5));
      float vig = smoothstep(0.46, 0.92, dist) * uVignetteStrength;
      col = mix(col, uVignetteTint, vig);

      // 5. Light warm film grain
      float grain = (rand2d(vUv * 512.0 + fract(uTime * 0.7)) - 0.5) * uGrainAmount;
      col = clamp(col + grain, 0.04, 0.99);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * Software-WebGL frame pacer: waits for WebGL2 fenceSync completion and yields 80ms
 * so SwiftShader headless browsers never starve UI events or screenshots.
 */
const SoftwareGlPacer: React.FC<{ enabled: boolean; pausedByTab: boolean }> = ({
  enabled,
  pausedByTab,
}) => {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    if (!enabled || pausedByTab) return;
    let alive = true;
    let timerId = 0;

    const scheduleNext = () => {
      if (!alive) return;
      const ctx = gl.getContext() as WebGL2RenderingContext;
      if (ctx && typeof ctx.fenceSync === 'function') {
        const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        ctx.flush();
        const poll = () => {
          if (!alive) {
            if (sync) ctx.deleteSync(sync);
            return;
          }
          const status = sync ? ctx.getSyncParameter(sync, ctx.SYNC_STATUS) : ctx.SIGNALED;
          if (status === ctx.UNSIGNALED) {
            timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) ctx.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!alive) return;
              invalidate();
              scheduleNext();
            }, 80);
          }
        };
        timerId = window.setTimeout(poll, 5);
      } else {
        timerId = window.setTimeout(() => {
          if (!alive) return;
          invalidate();
          scheduleNext();
        }, 90);
      }
    };

    invalidate();
    scheduleNext();

    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [enabled, pausedByTab, gl, invalidate]);

  return null;
};

/**
 * Phase E Post-Processing Pipeline: emissive-only bloom + lofi tilt-shift & color grade.
 * Only mounted when post is enabled so disabling it restores direct zero-overhead rendering.
 */
const LofiPostPipeline: React.FC<{
  renderStatsRef: React.MutableRefObject<{ triangles: number; calls: number }>;
}> = ({ renderStatsRef }) => {
  const { gl, scene, camera, size } = useThree();
  const composerRef = useRef<EffectComposer | null>(null);
  const gradePassRef = useRef<ShaderPass | null>(null);

  useEffect(() => {
    const composer = new EffectComposer(gl);
    composer.addPass(new RenderPass(scene, camera));

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      ART_POST.bloomStrength,
      ART_POST.bloomRadius,
      ART_POST.bloomThreshold,
    );
    composer.addPass(bloom);

    const grade = new ShaderPass(LofiGradeShader);
    composer.addPass(grade);

    composerRef.current = composer;
    gradePassRef.current = grade;

    return () => {
      composer.dispose();
      composerRef.current = null;
      gradePassRef.current = null;
    };
  }, [gl, scene, camera]);

  useEffect(() => {
    composerRef.current?.setSize(size.width, size.height);
  }, [size.width, size.height]);

  useFrame((state) => {
    if (gradePassRef.current) {
      gradePassRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }
    const prevAutoReset = gl.info.autoReset;
    gl.info.autoReset = false;
    gl.info.reset();
    composerRef.current?.render();
    renderStatsRef.current.triangles = gl.info.render.triangles;
    renderStatsRef.current.calls = gl.info.render.calls;
    gl.info.autoReset = prevAutoReset;
  }, 1);

  return null;
};

const SceneRig: React.FC<{
  simRef: React.MutableRefObject<PlowSimulation>;
  inputHub: InputHub;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  pausedByTab: boolean;
  postEnabled: boolean;
  onPopupsFrame: (items: ScreenPopupItem[]) => void;
}> = ({
  simRef,
  inputHub,
  isSoftwareGl,
  reducedMotion,
  pausedByTab,
  postEnabled,
  onPopupsFrame,
}) => {
  const { gl, scene, camera, size } = useThree();
  const phase = useGameStore((s) => s.phase);
  const selectedMapId = useGameStore((s) => s.selectedMapId);
  const shiftRunId = useGameStore((s) => s.shiftRunId);
  const completeShift = useGameStore((s) => s.completeShift);
  const updateHudSnapshot = useGameStore((s) => s.updateHudSnapshot);

  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const camTarget = useRef({ x: 0, z: 0, zoom: CAMERA_TUNING.baseZoomSize });
  const hudSyncAccum = useRef(0);
  const smoothScrapeCells = useRef(0);
  const postStatsRef = useRef({ triangles: 0, calls: 0 });

  const map = getMapBlueprint(selectedMapId);

  // Subtle matte studio IBL reflection map (calibrated very low so surfaces stay soft & matte)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = ART_LIGHTING.environmentIntensity;
    pmrem.dispose();
    return () => {
      envRT.dispose();
      scene.environment = null;
    };
  }, [gl, scene]);

  const textures = useMemo(
    () => createProceduralTextures(gl.capabilities.getMaxAnisotropy()),
    [gl],
  );

  useEffect(() => {
    return () => textures.dispose();
  }, [textures]);

  useEffect(() => {
    const v = simRef.current.vehicle;
    camTarget.current.x = v.x;
    camTarget.current.z = v.z;
    camTarget.current.zoom = CAMERA_TUNING.baseZoomSize;
  }, [selectedMapId, shiftRunId, simRef]);

  const activeParticleCount = useMemo(() => {
    const snowSum = ART_PARTICLES.snowLayers.reduce(
      (acc, l) => acc + (reducedMotion ? l.countReduced : l.countFull),
      0,
    );
    return snowSum + (reducedMotion ? 14 : ART_PARTICLES.sparkleCount);
  }, [reducedMotion]);

  useFrame((state, rawDt) => {
    if (pausedByTab) return;

    const sim = simRef.current;
    sim.recordRenderFrameDt(rawDt);

    const isPlaying = phase === 'playing';
    const input = inputHub.sample();
    const justEnded = sim.advanceFrame(rawDt, input, isPlaying);

    if (isPlaying && !sim.shiftEnded) {
      const ev = sim.audioEvents;
      smoothScrapeCells.current = THREE.MathUtils.lerp(
        smoothScrapeCells.current,
        ev.cellsClearedThisStep * 2.2,
        1 - Math.exp(-14 * Math.min(rawDt, 0.05)),
      );
      synthAudio.updateContinuous(
        sim.vehicle.speed / (9.2 * sim.engineMultiplier),
        sim.vehicle.isBoosting,
        smoothScrapeCells.current,
      );
      if (ev.coinsEarnedThisStep > 0) {
        synthAudio.playCoinTick(sim.combo.tier);
      }
      if (ev.comboTierUpTo !== null) {
        synthAudio.playComboChime(ev.comboTierUpTo);
      }
      if (ev.bumped) {
        synthAudio.playBumpThud(ev.bumpStrength);
      }
    }

    if (justEnded && isPlaying) {
      synthAudio.setActiveGameplay(false);
      const res = completeShift({
        mapId: sim.map.id,
        clearedCells: sim.grid.clearedCells,
        totalClearableCells: sim.grid.totalClearableCells,
        clearPercent: sim.getClearPercent(),
        plowedCoins: sim.shiftCoins,
        maxComboTier: sim.combo.maxTierReached,
      });
      synthAudio.playShiftEndJingle(res.stars);
    }

    hudSyncAccum.current += rawDt;
    if (hudSyncAccum.current >= LOOP_TUNING.hudSyncInterval || justEnded) {
      hudSyncAccum.current = 0;
      const snap = sim.getSnapshot();
      updateHudSnapshot(snap);

      // Expose real measured render telemetry (triangles, draw calls, FPS, post state)
      const measuredTriangles = postEnabled
        ? postStatsRef.current.triangles
        : gl.info.render.triangles;
      const measuredCalls = postEnabled
        ? postStatsRef.current.calls
        : gl.info.render.calls;
      (window as unknown as Record<string, unknown>).__SNOWFALL_DEBUG__ = {
        phase,
        mapId: snap.mapId,
        fps: Number(snap.fps.toFixed(1)),
        triangles: measuredTriangles,
        drawCalls: measuredCalls,
        postEnabled,
        particleCount: activeParticleCount,
        clearPercent: Number(snap.clearPercent.toFixed(2)),
        clearedCells: snap.clearedCells,
        totalClearableCells: snap.totalClearableCells,
        comboTier: snap.comboTier,
        chainCount: snap.chainCount,
        graceRemaining: Number(snap.graceRemaining.toFixed(2)),
        shiftCoins: snap.shiftCoins,
        truckX: Number(sim.vehicle.x.toFixed(2)),
        truckZ: Number(sim.vehicle.z.toFixed(2)),
        isSoftwareGl,
      };
    }

    // True isometric OrthographicCamera follow (zero rotation)
    const ortho = camera as THREE.OrthographicCamera;
    const dt = Math.min(rawDt, 0.05);
    const damp = 1 - Math.exp(-CAMERA_TUNING.followDamping * dt);

    let targetX = sim.vehicle.x;
    let targetZ = sim.vehicle.z;

    if (phase === 'title') {
      const t = state.clock.elapsedTime;
      const sway = reducedMotion ? 0 : Math.sin(t * 0.16) * 1.8;
      targetX = sim.map.spawn.x * 0.35 - 2.2 + sway;
      targetZ = sim.map.spawn.z * 0.25 + 1.2;
    } else {
      const speedFrac = Math.min(1, sim.vehicle.speed / 10);
      targetX += Math.sin(sim.vehicle.yaw) * CAMERA_TUNING.lookAheadDistance * speedFrac;
      targetZ += Math.cos(sim.vehicle.yaw) * CAMERA_TUNING.lookAheadDistance * speedFrac;
    }

    camTarget.current.x += (targetX - camTarget.current.x) * damp;
    camTarget.current.z += (targetZ - camTarget.current.z) * damp;

    const desiredFrustum =
      phase === 'title'
        ? CAMERA_TUNING.baseZoomSize + 2.4
        : CAMERA_TUNING.baseZoomSize +
          (sim.vehicle.isBoosting ? CAMERA_TUNING.boostZoomDelta : 0);
    camTarget.current.zoom += (desiredFrustum - camTarget.current.zoom) * (1 - Math.exp(-3.5 * dt));

    let shakeX = 0;
    let shakeZ = 0;
    if (!reducedMotion && sim.cameraTrauma > 0.005) {
      const mag = sim.cameraTrauma * sim.cameraTrauma * CAMERA_TUNING.bumpShakeAmplitude * 0.7;
      const t = state.clock.elapsedTime * 34;
      shakeX = Math.sin(t) * mag;
      shakeZ = Math.cos(t * 1.25) * mag;
    }

    const d = CAMERA_TUNING.isoDistance;
    ortho.position.set(camTarget.current.x + d + shakeX, d, camTarget.current.z + d + shakeZ);
    ortho.lookAt(camTarget.current.x + shakeX, 0, camTarget.current.z + shakeZ);

    const aspect = size.width / Math.max(1, size.height);
    const halfH = camTarget.current.zoom;
    ortho.zoom = 1;
    ortho.left = -halfH * aspect;
    ortho.right = halfH * aspect;
    ortho.top = halfH;
    ortho.bottom = -halfH;
    ortho.updateProjectionMatrix();

    // Slow gentle day-to-dusk drift (quiet peach-haze blue-hour into soft lavender dusk)
    const p = phase === 'title' ? 0.22 : sim.getShiftProgress();
    _bgColor.copy(_skyDayHorizon).lerp(_skyDayTop, 0.48);
    _duskMix.copy(_skyDuskHorizon).lerp(_skyDuskTop, 0.5);
    _bgColor.lerp(_duskMix, p);
    scene.background = _bgColor;

    if (fogRef.current) {
      fogRef.current.color.copy(_fogDay).lerp(_fogDusk, p);
    }

    if (dirLightRef.current) {
      dirLightRef.current.color.copy(_sunDay).lerp(_sunDusk, p);
      dirLightRef.current.intensity = THREE.MathUtils.lerp(
        ART_LIGHTING.daySunIntensity,
        ART_LIGHTING.duskSunIntensity,
        p,
      );
      dirLightRef.current.position.set(
        camTarget.current.x + 24 - p * 7,
        24 - p * 8,
        camTarget.current.z + 14 + p * 5,
      );
      dirLightRef.current.target.position.set(camTarget.current.x, 0, camTarget.current.z);
      dirLightRef.current.target.updateMatrixWorld();
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(_hemiSkyDay).lerp(_hemiSkyDusk, p);
      hemiLightRef.current.groundColor.copy(_hemiGndDay).lerp(_hemiGndDusk, p);
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(
        ART_LIGHTING.dayHemiIntensity,
        ART_LIGHTING.duskHemiIntensity,
        p,
      );
    }

    // Project active floating "+N" blade popups
    if (isPlaying) {
      const projected: ScreenPopupItem[] = [];
      for (let i = 0; i < sim.popups.length; i++) {
        const pop = sim.popups[i];
        if (!pop.active) continue;
        _projVec.set(pop.worldX, pop.worldY, pop.worldZ);
        _projVec.project(ortho);
        if (_projVec.z >= -1 && _projVec.z <= 1) {
          projected.push({
            id: pop.id,
            x: (_projVec.x * 0.5 + 0.5) * size.width,
            y: (-_projVec.y * 0.5 + 0.5) * size.height,
            amount: pop.amount,
            tier: pop.tier,
            progress: pop.age / pop.lifetime,
          });
        }
      }
      onPopupsFrame(projected);
    }
  });

  return (
    <>
      <OrthographicCamera makeDefault manual near={0.5} far={195} position={[36, 36, 36]} />
      <fog
        ref={fogRef}
        attach="fog"
        args={[ART_PALETTE.fogDay, ART_LIGHTING.fogNear, ART_LIGHTING.fogFar]}
      />

      {/* Lofi soft lighting rig: lavender ambient floor + cool hemisphere fill + warm low key */}
      <ambientLight color={ART_LIGHTING.ambientColor} intensity={ART_LIGHTING.ambientIntensity} />
      <hemisphereLight
        ref={hemiLightRef}
        args={[
          ART_LIGHTING.dayHemiSky,
          ART_LIGHTING.dayHemiGround,
          ART_LIGHTING.dayHemiIntensity,
        ]}
      />
      <directionalLight
        ref={dirLightRef}
        color={ART_LIGHTING.daySunColor}
        intensity={ART_LIGHTING.daySunIntensity}
        position={[24, 24, 14]}
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-radius={5}
        shadow-camera-left={-28}
        shadow-camera-right={28}
        shadow-camera-top={28}
        shadow-camera-bottom={-28}
        shadow-camera-near={2}
        shadow-camera-far={85}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
      />

      <SnowField
        key={`${map.id}-${simRef.current.grid.totalClearableCells}`}
        map={map}
        simRef={simRef}
        textures={textures}
        reducedMotion={reducedMotion}
      />

      <NeighborhoodDiorama
        map={map}
        simRef={simRef}
        textures={textures}
        castShadow={!isSoftwareGl}
        reducedMotion={reducedMotion}
      />

      <PlowTruckMesh
        simRef={simRef}
        textures={textures}
        castShadow={!isSoftwareGl}
      />

      <SoftwareGlPacer enabled={isSoftwareGl} pausedByTab={pausedByTab} />
      {postEnabled && <LofiPostPipeline renderStatsRef={postStatsRef} />}
    </>
  );
};

export const GameScene: React.FC<{
  simRef: React.MutableRefObject<PlowSimulation>;
  inputHub: InputHub;
  onPopupsFrame: (items: ScreenPopupItem[]) => void;
}> = ({ simRef, inputHub, onPopupsFrame }) => {
  const [pausedByTab, setPausedByTab] = useState(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [contextLost, setContextLost] = useState(false);

  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);

  // Allow explicit ?post=1 or ?post=0 override for measuring FPS with post on vs off
  const postEnabled = useMemo(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('post');
      if (p === '1') return true;
      if (p === '0') return false;
    }
    return ART_POST.enabledByDefault && !isSoftwareGl && !reducedMotion;
  }, [isSoftwareGl, reducedMotion]);

  // Mark body with data-soft-gl so frosted glass CSS disables backdrop-filter on software GL
  useEffect(() => {
    if (isSoftwareGl) {
      document.body.dataset.softGl = 'true';
    } else {
      delete document.body.dataset.softGl;
    }
  }, [isSoftwareGl]);

  useEffect(() => {
    const onVis = () => {
      const hidden = document.hidden;
      setPausedByTab(hidden);
      if (hidden) {
        synthAudio.setActiveGameplay(false);
      } else if (useGameStore.getState().phase === 'playing') {
        synthAudio.setActiveGameplay(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const frameloop: 'always' | 'demand' | 'never' = pausedByTab
    ? 'never'
    : isSoftwareGl
      ? 'demand'
      : 'always';

  if (contextLost) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#23283b] text-[#f3f1ec]">
        <div className="lofi-glass-modal max-w-sm rounded-3xl p-6 text-center">
          <p className="font-display text-xl font-semibold">Snow Globe Paused</p>
          <p className="mt-2 text-sm text-[#c7cdd9]">
            Graphics context was interrupted. Click below to restore the winter neighborhood.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-4 rounded-2xl bg-[#e8b96a] px-5 py-2.5 text-sm font-semibold text-[#23283b]"
          >
            Restore View
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 h-full w-full"
      data-testid="game-canvas-container"
    >
      <Canvas
        frameloop={frameloop}
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 2]}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: ART_LIGHTING.toneMappingExposure,
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          gl.domElement.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <SceneRig
          simRef={simRef}
          inputHub={inputHub}
          isSoftwareGl={isSoftwareGl}
          reducedMotion={reducedMotion}
          pausedByTab={pausedByTab}
          postEnabled={postEnabled}
          onPopupsFrame={onPopupsFrame}
        />
      </Canvas>

      {/* Soft lavender-tinted vignette + subtle peach horizon top glow */}
      <div className="vignette-overlay pointer-events-none fixed inset-0" />
    </div>
  );
};
