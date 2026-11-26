import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { MapBlueprint, ObstacleDef, StringLightSpan } from '../types';
import type { PlowSimulation } from '../simulation';
import type { ProceduralTextureSet } from '../proceduralTextures';
import {
  ART_IDLE_MOTION,
  ART_LIGHTING,
  ART_MATERIALS,
  ART_PALETTE,
  ART_PARTICLES,
  getLofiCarColor,
  getLofiHouseColor,
} from '../../config/art';

// Pre-allocated scratch helpers (zero GC in render loop)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/** Creates a soft rounded-edge box centered at X/Z=0, bottom grounded at Y=0 */
function createRoundedBlockGeo(
  w: number,
  h: number,
  d: number,
  radius: number,
  bevel = 0.08,
): THREE.BufferGeometry {
  const r = Math.min(radius, w * 0.42, d * 0.42);
  const hw = w * 0.5 - bevel;
  const hd = d * 0.5 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const depth = Math.max(0.05, h - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // Rotate so extrusion depth runs upward along +Y, bottom grounded at y = 0
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth rounded pine cone tier (LatheGeometry, no spiky tips) */
function createRoundedPineTierGeo(radius: number, height: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(radius * 0.88, 0.02),
    new THREE.Vector2(radius, height * 0.14),
    new THREE.Vector2(radius * 0.78, height * 0.48),
    new THREE.Vector2(radius * 0.42, height * 0.8),
    new THREE.Vector2(radius * 0.16, height * 0.96),
    new THREE.Vector2(0.001, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.computeVertexNormals();
  return geo;
}

/** Soft puffy snow tuft cap that hugs a rounded pine tier */
function createSnowTuftCapGeo(radius: number, height: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(radius * 0.72, height * 0.46),
    new THREE.Vector2(radius * 0.82, height * 0.56),
    new THREE.Vector2(radius * 0.5, height * 0.82),
    new THREE.Vector2(radius * 0.2, height * 0.98),
    new THREE.Vector2(0.001, height * 1.04),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hero Snowplow Truck — Lofi Snow Globe edition.
 * Cream (#F0E4D0) rounded body, muted tomato (#D9776B) accents, butter (#E8C377) chunky blade,
 * warm headlight cone, soft lavender contact shadow, and visual-only brake squash & turn tilt.
 */
export const PlowTruckMesh: React.FC<{
  simRef: React.MutableRefObject<PlowSimulation>;
  textures: ProceduralTextureSet;
  castShadow: boolean;
}> = ({ simRef, textures, castShadow }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const bladePivotRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.Mesh>(null);
  const flWheelRef = useRef<THREE.Group>(null);
  const frWheelRef = useRef<THREE.Group>(null);
  const rlWheelRef = useRef<THREE.Mesh>(null);
  const rrWheelRef = useRef<THREE.Mesh>(null);
  const prevSpeedRef = useRef(0);
  const brakeSquashRef = useRef(0);

  const bladeWidth = simRef.current.bladeWidth;

  const geos = useMemo(() => {
    const chassis = createRoundedBlockGeo(1.48, 0.36, 2.58, 0.24, 0.06);
    const hood = createRoundedBlockGeo(1.44, 0.48, 1.38, 0.26, 0.07);
    const cab = createRoundedBlockGeo(1.32, 0.64, 1.06, 0.24, 0.08);
    const roofCap = createRoundedBlockGeo(1.36, 0.12, 1.08, 0.26, 0.04);
    const bed = createRoundedBlockGeo(1.42, 0.54, 1.06, 0.2, 0.06);

    // Chunky curved butter-gold plow blade
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.22, 0.36, 0.05, 0.76);
    shape.lineTo(-0.1, 0.76);
    shape.quadraticCurveTo(0.06, 0.36, -0.12, 0);
    shape.closePath();

    const blade = new THREE.ExtrudeGeometry(shape, {
      depth: 0.96,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 5,
    });
    blade.translate(0, 0, -0.48);
    blade.rotateY(Math.PI / 2);
    blade.computeVertexNormals();

    return { chassis, hood, cab, roofCap, bed, blade };
  }, []);

  React.useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const sim = simRef.current;
    const v = sim.vehicle;

    // Visual-only gentle brake squash computed from speed deceleration (never touches simulation)
    const decel = Math.max(0, (prevSpeedRef.current - v.speed) / Math.max(dt, 0.016));
    prevSpeedRef.current = v.speed;
    const targetSquash = Math.min(0.065, decel * 0.0035);
    brakeSquashRef.current += (targetSquash - brakeSquashRef.current) * (1 - Math.exp(-7 * dt));

    if (rootRef.current) {
      rootRef.current.position.set(v.x, 0.03, v.z);
      rootRef.current.rotation.y = v.yaw;
    }

    if (bodyRef.current) {
      const sq = brakeSquashRef.current;
      bodyRef.current.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
      bodyRef.current.rotation.x = v.pitchWobble * 1.15 + sq * 0.9;
      bodyRef.current.rotation.z = v.rollWobble * 1.25;
    }

    if (bladePivotRef.current) {
      bladePivotRef.current.rotation.y = v.bladeTilt;
      bladePivotRef.current.scale.set(sim.bladeWidth, 1, 1);
    }

    if (flWheelRef.current && frWheelRef.current) {
      flWheelRef.current.rotation.y = v.steerAngle;
      frWheelRef.current.rotation.y = v.steerAngle;
      const flMesh = flWheelRef.current.children[0];
      const frMesh = frWheelRef.current.children[0];
      if (flMesh) flMesh.rotation.x = v.wheelSpin;
      if (frMesh) frMesh.rotation.x = v.wheelSpin;
    }
    if (rlWheelRef.current && rrWheelRef.current) {
      rlWheelRef.current.rotation.x = v.wheelSpin;
      rrWheelRef.current.rotation.x = v.wheelSpin;
    }

    // Slow gentle warm breath on roof beacon (never harsh flashing)
    if (beaconRef.current) {
      const t = state.clock.elapsedTime;
      const mat = beaconRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = ART_LIGHTING.beaconEmissive + Math.sin(t * 2.2) * 0.22;
    }
  });

  return (
    <group ref={rootRef}>
      {/* Soft lavender grounded contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.022, 0.22]} renderOrder={1}>
        <planeGeometry args={[3.7, 4.7]} />
        <meshBasicMaterial
          map={textures.contactShadow}
          transparent
          opacity={ART_PALETTE.shadowContactOpacity + 0.1}
          depthWrite={false}
        />
      </mesh>

      {/* Soft warm headlight cone pooling onto the snow ahead */}
      <mesh
        position={[0, 0.22, 3.35]}
        rotation={[Math.PI / 2, 0, 0]}
        renderOrder={2}
      >
        <coneGeometry args={[1.65, 3.6, 14, 1, true]} />
        <meshBasicMaterial
          color={ART_PALETTE.headlightCone}
          transparent
          opacity={0.14}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group ref={bodyRef}>
        {/* Rounded muted-tomato lower chassis frame */}
        <mesh geometry={geos.chassis} position={[0, 0.3, -0.05]} castShadow={castShadow} receiveShadow>
          <meshToonMaterial color={ART_PALETTE.plowAccent} gradientMap={textures.toonGradient} />
        </mesh>

        {/* Cream rounded hood */}
        <mesh geometry={geos.hood} position={[0, 0.56, 0.44]} castShadow={castShadow} receiveShadow>
          <meshToonMaterial color={ART_PALETTE.plowBody} gradientMap={textures.toonGradient} />
        </mesh>

        {/* Cream rounded cab greenhouse */}
        <mesh geometry={geos.cab} position={[0, 0.98, 0.24]} castShadow={castShadow} receiveShadow>
          <meshToonMaterial color={ART_PALETTE.plowBody} gradientMap={textures.toonGradient} />
        </mesh>

        {/* Soft puffy snow trim cap atop roof */}
        <mesh geometry={geos.roofCap} position={[0, 1.58, 0.24]} castShadow={castShadow}>
          <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
        </mesh>

        {/* Warm cozy backlit cabin windows */}
        <mesh position={[0, 1.32, 0.78]}>
          <boxGeometry args={[1.08, 0.38, 0.05]} />
          <meshStandardMaterial
            color={ART_PALETTE.windowGlow}
            emissive={ART_PALETTE.windowGlow}
            emissiveIntensity={ART_LIGHTING.windowEmissiveDay}
            roughness={ART_MATERIALS.softSatinRoughness}
          />
        </mesh>
        <mesh position={[0.67, 1.32, 0.26]}>
          <boxGeometry args={[0.04, 0.36, 0.66]} />
          <meshStandardMaterial
            color={ART_PALETTE.windowGlow}
            emissive={ART_PALETTE.windowGlow}
            emissiveIntensity={ART_LIGHTING.windowEmissiveDay * 0.75}
            roughness={ART_MATERIALS.softSatinRoughness}
          />
        </mesh>
        <mesh position={[-0.67, 1.32, 0.26]}>
          <boxGeometry args={[0.04, 0.36, 0.66]} />
          <meshStandardMaterial
            color={ART_PALETTE.windowGlow}
            emissive={ART_PALETTE.windowGlow}
            emissiveIntensity={ART_LIGHTING.windowEmissiveDay * 0.75}
            roughness={ART_MATERIALS.softSatinRoughness}
          />
        </mesh>

        {/* Warm wooden rear salt bed + soft mound */}
        <mesh geometry={geos.bed} position={[0, 0.58, -0.78]} castShadow={castShadow} receiveShadow>
          <meshToonMaterial color={ART_PALETTE.plowBedWood} gradientMap={textures.toonGradient} />
        </mesh>
        <mesh position={[0, 1.15, -0.78]} scale={[1.15, 0.62, 0.92]}>
          <sphereGeometry args={[0.48, 10, 8]} />
          <meshToonMaterial color={ART_PALETTE.plowSalt} gradientMap={textures.toonGradient} />
        </mesh>

        {/* Warm amber roof lamp */}
        <mesh ref={beaconRef} position={[0, 1.78, 0.24]}>
          <sphereGeometry args={[0.14, 10, 8]} />
          <meshStandardMaterial
            color={ART_PALETTE.windowGlow}
            emissive={ART_PALETTE.windowGlow}
            emissiveIntensity={ART_LIGHTING.beaconEmissive}
            roughness={0.4}
          />
        </mesh>

        {/* Twin round warm headlights */}
        <mesh position={[-0.48, 0.8, 1.14]}>
          <sphereGeometry args={[0.12, 8, 8]} />
          <meshStandardMaterial
            color={ART_PALETTE.windowGlow}
            emissive={ART_PALETTE.windowGlow}
            emissiveIntensity={ART_LIGHTING.headlightEmissive}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[0.48, 0.8, 1.14]}>
          <sphereGeometry args={[0.12, 8, 8]} />
          <meshStandardMaterial
            color={ART_PALETTE.windowGlow}
            emissive={ART_PALETTE.windowGlow}
            emissiveIntensity={ART_LIGHTING.headlightEmissive}
            roughness={0.35}
          />
        </mesh>

        {/* Push arms */}
        <mesh position={[-0.4, 0.42, 1.32]}>
          <boxGeometry args={[0.12, 0.12, 0.58]} />
          <meshToonMaterial color={ART_PALETTE.plowSteel} gradientMap={textures.toonGradient} />
        </mesh>
        <mesh position={[0.4, 0.42, 1.32]}>
          <boxGeometry args={[0.12, 0.12, 0.58]} />
          <meshToonMaterial color={ART_PALETTE.plowSteel} gradientMap={textures.toonGradient} />
        </mesh>

        {/* Butter-gold chunky curved plow blade */}
        <group ref={bladePivotRef} position={[0, 0.06, 1.62]} scale={[bladeWidth, 1, 1]}>
          <mesh geometry={geos.blade} castShadow={castShadow} receiveShadow>
            <meshToonMaterial color={ART_PALETTE.plowBlade} gradientMap={textures.toonGradient} />
          </mesh>
          {/* Rounded tomato side marker tips */}
          <mesh position={[-0.49, 0.84, -0.02]}>
            <capsuleGeometry args={[0.032, 0.22, 4, 6]} />
            <meshToonMaterial color={ART_PALETTE.plowAccent} gradientMap={textures.toonGradient} />
          </mesh>
          <mesh position={[0.49, 0.84, -0.02]}>
            <capsuleGeometry args={[0.032, 0.22, 4, 6]} />
            <meshToonMaterial color={ART_PALETTE.plowAccent} gradientMap={textures.toonGradient} />
          </mesh>
        </group>
      </group>

      {/* 4 Soft matte lavender-slate wheels */}
      <group ref={flWheelRef} position={[-0.78, 0.34, 0.78]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow={castShadow}>
          <cylinderGeometry args={[0.34, 0.34, 0.26, 12]} />
          <meshToonMaterial color={ART_PALETTE.plowTire} gradientMap={textures.toonGradient} />
        </mesh>
      </group>
      <group ref={frWheelRef} position={[0.78, 0.34, 0.78]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow={castShadow}>
          <cylinderGeometry args={[0.34, 0.34, 0.26, 12]} />
          <meshToonMaterial color={ART_PALETTE.plowTire} gradientMap={textures.toonGradient} />
        </mesh>
      </group>
      <mesh ref={rlWheelRef} position={[-0.78, 0.36, -0.72]} rotation={[0, 0, Math.PI / 2]} castShadow={castShadow}>
        <cylinderGeometry args={[0.36, 0.36, 0.28, 12]} />
        <meshToonMaterial color={ART_PALETTE.plowTire} gradientMap={textures.toonGradient} />
      </mesh>
      <mesh ref={rrWheelRef} position={[0.78, 0.36, -0.72]} rotation={[0, 0, Math.PI / 2]} castShadow={castShadow}>
        <cylinderGeometry args={[0.36, 0.36, 0.28, 12]} />
        <meshToonMaterial color={ART_PALETTE.plowTire} gradientMap={textures.toonGradient} />
      </mesh>
    </group>
  );
};

/**
 * Minimal rounded cottage preserving exact (x, z, hx, hz, rotation) footprint.
 * Rounded beveled walls, slightly overhanging slate roof, thick puffy snow cap,
 * simplified warm inset glowing windows, single door, brick chimney, soft lavender contact shadow.
 */
const HouseProp: React.FC<{
  obs: ObstacleDef;
  colorIndex: number;
  windowMat: THREE.MeshStandardMaterial;
  textures: ProceduralTextureSet;
  castShadow: boolean;
}> = ({ obs, colorIndex, windowMat, textures, castShadow }) => {
  const w = obs.hx * 2;
  const d = obs.hz * 2;
  const h = 3.0;
  const wallColor = getLofiHouseColor(colorIndex);

  const geos = useMemo(() => {
    const walls = createRoundedBlockGeo(w, h, d, 0.28, 0.1);

    // Overhanging pitched roof prism with soft bevels
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-w * 0.58, 0);
    roofShape.lineTo(0, 1.9);
    roofShape.lineTo(w * 0.58, 0);
    roofShape.closePath();
    const roof = new THREE.ExtrudeGeometry(roofShape, {
      depth: d * 1.14,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.09,
      bevelSegments: 2,
    });
    roof.translate(0, 0, -d * 0.57);
    roof.computeVertexNormals();

    // Thick puffy rounded snow cap draping over the roof ridge
    const snowShape = new THREE.Shape();
    snowShape.moveTo(-w * 0.62, -0.04);
    snowShape.quadraticCurveTo(-w * 0.32, 1.18, 0, 2.12);
    snowShape.quadraticCurveTo(w * 0.32, 1.18, w * 0.62, -0.04);
    snowShape.lineTo(w * 0.54, -0.1);
    snowShape.lineTo(0, 1.72);
    snowShape.lineTo(-w * 0.54, -0.1);
    snowShape.closePath();
    const snowCap = new THREE.ExtrudeGeometry(snowShape, {
      depth: d * 1.18,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.12,
      bevelSegments: 2,
      curveSegments: 5,
    });
    snowCap.translate(0, 0, -d * 0.59);
    snowCap.computeVertexNormals();

    const chimney = createRoundedBlockGeo(0.76, 1.48, 0.76, 0.14, 0.05);
    const door = createRoundedBlockGeo(0.92, 1.46, 0.14, 0.16, 0.04);

    return { walls, roof, snowCap, chimney, door };
  }, [w, d]);

  React.useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  return (
    <group position={[obs.x, 0, obs.z]} rotation={[0, obs.rotation ?? 0, 0]}>
      {/* Soft lavender contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} renderOrder={1}>
        <planeGeometry args={[w * 1.45, d * 1.45]} />
        <meshBasicMaterial
          map={textures.contactShadow}
          transparent
          opacity={ART_PALETTE.shadowContactOpacity}
          depthWrite={false}
        />
      </mesh>

      {/* Rounded cottage walls */}
      <mesh geometry={geos.walls} position={[0, 0.02, 0]} castShadow={castShadow} receiveShadow>
        <meshToonMaterial color={wallColor} gradientMap={textures.toonGradient} />
      </mesh>

      {/* Slate roof underside */}
      <mesh geometry={geos.roof} position={[0, h - 0.04, 0]} castShadow={castShadow}>
        <meshToonMaterial color={ART_PALETTE.roofSlate} gradientMap={textures.toonGradient} />
      </mesh>

      {/* Puffy overhanging snow cap */}
      <mesh geometry={geos.snowCap} position={[0, h + 0.06, 0]} receiveShadow>
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </mesh>

      {/* Muted brick chimney + puffy snow rim */}
      <mesh geometry={geos.chimney} position={[w * 0.25, h + 0.72, -d * 0.16]} castShadow={castShadow}>
        <meshToonMaterial color={ART_PALETTE.chimneyBrick} gradientMap={textures.toonGradient} />
      </mesh>
      <mesh position={[w * 0.25, h + 2.22, -d * 0.16]} scale={[1.05, 0.42, 1.05]}>
        <sphereGeometry args={[0.42, 8, 6]} />
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </mesh>

      {/* Single minimal rounded door */}
      <mesh geometry={geos.door} position={[0, 0.02, d * 0.5 + 0.02]}>
        <meshToonMaterial color={ART_PALETTE.doorWood} gradientMap={textures.toonGradient} />
      </mesh>

      {/* Simplified warm inset glowing windows */}
      {[
        [-w * 0.3, 1.68, d * 0.5 + 0.02, 0.86, 0.88, 0.06],
        [w * 0.3, 1.68, d * 0.5 + 0.02, 0.86, 0.88, 0.06],
        [w * 0.5 + 0.02, 1.68, 0, 0.06, 0.86, 1.02],
        [-w * 0.5 - 0.02, 1.68, 0, 0.06, 0.86, 1.02],
      ].map(([wx, wy, wz, sw, sh, sd], idx) => (
        <group key={idx} position={[wx, wy, wz]}>
          <mesh>
            <boxGeometry args={[sw + (sw > 0.2 ? 0.12 : 0), sh + 0.12, sd + (sd > 0.2 ? 0.12 : 0)]} />
            <meshToonMaterial color={ART_PALETTE.windowFrame} gradientMap={textures.toonGradient} />
          </mesh>
          <mesh
            position={[
              sw < 0.2 ? (wx > 0 ? 0.02 : -0.02) : 0,
              0,
              sd < 0.2 ? 0.02 : 0,
            ]}
            material={windowMat}
          >
            <boxGeometry args={[sw, sh, sd]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/** Single chunky rounded toy car with simple glass, puffy snow cap, and lavender contact shadow */
const CarProp: React.FC<{
  obs: ObstacleDef;
  colorIndex: number;
  textures: ProceduralTextureSet;
  castShadow: boolean;
}> = ({ obs, colorIndex, textures, castShadow }) => {
  const isWideX = obs.hx >= obs.hz;
  const len = Math.max(obs.hx, obs.hz) * 1.9;
  const wid = Math.min(obs.hx, obs.hz) * 1.84;
  const baseYaw = (obs.rotation ?? 0) + (isWideX ? Math.PI / 2 : 0);
  const bodyColor = getLofiCarColor(colorIndex);

  const geos = useMemo(() => {
    const body = createRoundedBlockGeo(wid, 0.54, len, 0.32, 0.1);
    const cabin = createRoundedBlockGeo(wid * 0.82, 0.42, len * 0.52, 0.26, 0.09);
    const cap = createRoundedBlockGeo(wid * 0.78, 0.14, len * 0.46, 0.24, 0.05);
    return { body, cabin, cap };
  }, [wid, len]);

  React.useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  return (
    <group position={[obs.x, 0.03, obs.z]} rotation={[0, baseYaw, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} renderOrder={1}>
        <planeGeometry args={[wid * 1.55, len * 1.38]} />
        <meshBasicMaterial
          map={textures.contactShadow}
          transparent
          opacity={ART_PALETTE.shadowContactOpacity}
          depthWrite={false}
        />
      </mesh>

      <mesh geometry={geos.body} position={[0, 0.18, 0]} castShadow={castShadow} receiveShadow>
        <meshToonMaterial color={bodyColor} gradientMap={textures.toonGradient} />
      </mesh>
      <mesh geometry={geos.cabin} position={[0, 0.64, -0.08]} castShadow={castShadow}>
        <meshToonMaterial color={ART_PALETTE.carGlass} gradientMap={textures.toonGradient} />
      </mesh>
      <mesh geometry={geos.cap} position={[0, 1.02, -0.08]}>
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </mesh>

      {[
        [-wid * 0.44, 0.22, len * 0.28],
        [wid * 0.44, 0.22, len * 0.28],
        [-wid * 0.44, 0.22, -len * 0.28],
        [wid * 0.44, 0.22, -len * 0.28],
      ].map(([wx, wy, wz], idx) => (
        <mesh key={idx} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.23, 0.23, 0.18, 10]} />
          <meshToonMaterial color={ART_PALETTE.plowTire} gradientMap={textures.toonGradient} />
        </mesh>
      ))}
    </group>
  );
};

/** Town Square rounded centerpiece gazebo landmark */
const GazeboLandmark: React.FC<{
  obs: ObstacleDef;
  windowMat: THREE.MeshStandardMaterial;
  textures: ProceduralTextureSet;
  castShadow: boolean;
}> = ({ obs, windowMat, textures, castShadow }) => {
  const roofGeo = useMemo(() => createRoundedPineTierGeo(3.3, 2.2), []);
  const capGeo = useMemo(() => createSnowTuftCapGeo(3.38, 2.25), []);

  React.useEffect(() => {
    return () => {
      roofGeo.dispose();
      capGeo.dispose();
    };
  }, [roofGeo, capGeo]);

  return (
    <group position={[obs.x, 0.03, obs.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} renderOrder={1}>
        <planeGeometry args={[8.4, 8.4]} />
        <meshBasicMaterial
          map={textures.contactShadow}
          transparent
          opacity={ART_PALETTE.shadowContactOpacity}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 0.34, 0]} castShadow={castShadow} receiveShadow>
        <cylinderGeometry args={[2.85, 3.05, 0.68, 12]} />
        <meshToonMaterial color={ART_PALETTE.foundationStone} gradientMap={textures.toonGradient} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const ang = (i / 6) * Math.PI * 2;
        return (
          <mesh
            key={i}
            position={[Math.cos(ang) * 2.15, 2.0, Math.sin(ang) * 2.15]}
            castShadow={castShadow}
          >
            <cylinderGeometry args={[0.14, 0.16, 2.68, 8]} />
            <meshToonMaterial color={ART_PALETTE.plowBody} gradientMap={textures.toonGradient} />
          </mesh>
        );
      })}
      {/* Warm central lantern globe + soft halo */}
      <mesh position={[0, 2.55, 0]} material={windowMat}>
        <sphereGeometry args={[0.56, 12, 10]} />
      </mesh>
      <sprite position={[0, 2.55, 0]} scale={[3.8, 3.8, 1]}>
        <spriteMaterial
          map={textures.lampHaloSprite}
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </sprite>
      <mesh geometry={roofGeo} position={[0, 3.3, 0]} castShadow={castShadow}>
        <meshToonMaterial color={ART_PALETTE.gazeboCopper} gradientMap={textures.toonGradient} />
      </mesh>
      <mesh geometry={capGeo} position={[0, 3.35, 0]}>
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </mesh>
    </group>
  );
};

/**
 * Instanced rounded pine trees with stacked rounded LatheGeometry tiers, soft snow tufts
 * on both tiers, slight lean variation, soft lavender contact shadows, and gentle idle wind sway.
 */
const InstancedPineTrees: React.FC<{
  trees: Array<{ x: number; z: number; scale: number; tint: number }>;
  textures: ProceduralTextureSet;
  castShadow: boolean;
  reducedMotion: boolean;
}> = ({ trees, textures, castShadow, reducedMotion }) => {
  const shadowRef = useRef<THREE.InstancedMesh>(null);
  const moundRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const lowerRef = useRef<THREE.InstancedMesh>(null);
  const lowerCapRef = useRef<THREE.InstancedMesh>(null);
  const upperRef = useRef<THREE.InstancedMesh>(null);
  const upperCapRef = useRef<THREE.InstancedMesh>(null);

  const geos = useMemo(() => {
    const lowerTier = createRoundedPineTierGeo(1.22, 1.85);
    const lowerCap = createSnowTuftCapGeo(1.26, 1.88);
    const upperTier = createRoundedPineTierGeo(0.92, 1.62);
    const upperCap = createSnowTuftCapGeo(0.96, 1.66);
    return { lowerTier, lowerCap, upperTier, upperCap };
  }, []);

  React.useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const syncTrees = React.useCallback(
    (swayTime: number) => {
      const count = trees.length;
      if (
        !shadowRef.current ||
        !moundRef.current ||
        !trunkRef.current ||
        !lowerRef.current ||
        !lowerCapRef.current ||
        !upperRef.current ||
        !upperCapRef.current
      ) {
        return;
      }

      const litColor = new THREE.Color(ART_PALETTE.pineLit);
      const shadeColor = new THREE.Color(ART_PALETTE.pineShade);

      for (let i = 0; i < count; i++) {
        const t = trees[i];
        const s = t.scale;
        const leanX = (t.tint - 0.5) * 0.08;
        const leanZ = (((i * 37) % 100) / 100 - 0.5) * 0.08;
        const sway = reducedMotion
          ? 0
          : Math.sin(swayTime * ART_IDLE_MOTION.treeSwayHz * Math.PI * 2 + i * 0.7) *
            ART_IDLE_MOTION.treeSwayRad;

        if (swayTime === 0) {
          // Soft rounded snowdrift base mound (hides road cutouts beneath island trees)
          _dummy.position.set(t.x, 0.08 * s, t.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          moundRef.current.setMatrixAt(i, _dummy.matrix);

          // Grounded soft lavender contact shadow atop the snowdrift
          _dummy.position.set(t.x, 0.16 * s, t.z);
          _dummy.rotation.set(-Math.PI / 2, 0, 0);
          _dummy.scale.set(2.55 * s, 2.55 * s, 1);
          _dummy.updateMatrix();
          shadowRef.current.setMatrixAt(i, _dummy.matrix);

          // Trunk
          _dummy.position.set(t.x, 0.48 * s, t.z);
          _dummy.rotation.set(leanX, t.tint * Math.PI, leanZ);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          trunkRef.current.setMatrixAt(i, _dummy.matrix);

          _color.copy(shadeColor).lerp(litColor, 0.25 + t.tint * 0.75);
          lowerRef.current.setColorAt(i, _color);
          upperRef.current.setColorAt(i, _color);
        }

        // Lower rounded tier + snow tuft
        _dummy.position.set(t.x, 0.85 * s, t.z);
        _dummy.rotation.set(leanX + sway * 0.6, t.tint * Math.PI, leanZ + sway);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        lowerRef.current.setMatrixAt(i, _dummy.matrix);
        lowerCapRef.current.setMatrixAt(i, _dummy.matrix);

        // Upper rounded tier + snow tuft
        _dummy.position.set(t.x, 1.92 * s, t.z);
        _dummy.rotation.set(leanX + sway, t.tint * Math.PI, leanZ + sway * 1.3);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        upperRef.current.setMatrixAt(i, _dummy.matrix);
        upperCapRef.current.setMatrixAt(i, _dummy.matrix);
      }

      if (swayTime === 0) {
        moundRef.current.instanceMatrix.needsUpdate = true;
        shadowRef.current.instanceMatrix.needsUpdate = true;
        trunkRef.current.instanceMatrix.needsUpdate = true;
        if (lowerRef.current.instanceColor) lowerRef.current.instanceColor.needsUpdate = true;
        if (upperRef.current.instanceColor) upperRef.current.instanceColor.needsUpdate = true;
        moundRef.current.computeBoundingSphere();
        shadowRef.current.computeBoundingSphere();
        trunkRef.current.computeBoundingSphere();
      }
      lowerRef.current.instanceMatrix.needsUpdate = true;
      lowerCapRef.current.instanceMatrix.needsUpdate = true;
      upperRef.current.instanceMatrix.needsUpdate = true;
      upperCapRef.current.instanceMatrix.needsUpdate = true;
    },
    [trees, reducedMotion],
  );

  React.useLayoutEffect(() => {
    syncTrees(0);
  }, [syncTrees]);

  // Subtle slow wind sway on tree tops (throttled lightly so it costs almost zero CPU)
  const swayTimer = useRef(0);
  useFrame((state, dt) => {
    if (reducedMotion) return;
    swayTimer.current += dt;
    if (swayTimer.current >= 0.05) {
      swayTimer.current = 0;
      syncTrees(state.clock.elapsedTime);
    }
  });

  if (trees.length === 0) return null;

  return (
    <group>
      <instancedMesh ref={moundRef} args={[undefined, undefined, trees.length]} receiveShadow>
        <cylinderGeometry args={[1.05, 1.48, 0.18, 12]} />
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </instancedMesh>
      <instancedMesh ref={shadowRef} args={[undefined, undefined, trees.length]} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={textures.contactShadow}
          transparent
          opacity={ART_PALETTE.shadowContactOpacity * 0.9}
          depthWrite={false}
        />
      </instancedMesh>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, trees.length]} castShadow={castShadow}>
        <cylinderGeometry args={[0.18, 0.25, 0.96, 8]} />
        <meshToonMaterial color={ART_PALETTE.trunk} gradientMap={textures.toonGradient} />
      </instancedMesh>
      <instancedMesh
        ref={lowerRef}
        args={[geos.lowerTier, undefined, trees.length]}
        castShadow={castShadow}
        receiveShadow
      >
        <meshToonMaterial color="#ffffff" gradientMap={textures.toonGradient} />
      </instancedMesh>
      <instancedMesh ref={lowerCapRef} args={[geos.lowerCap, undefined, trees.length]}>
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </instancedMesh>
      <instancedMesh
        ref={upperRef}
        args={[geos.upperTier, undefined, trees.length]}
        castShadow={castShadow}
        receiveShadow
      >
        <meshToonMaterial color="#ffffff" gradientMap={textures.toonGradient} />
      </instancedMesh>
      <instancedMesh ref={upperCapRef} args={[geos.upperCap, undefined, trees.length]}>
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </instancedMesh>
    </group>
  );
};

/** Phase F: Slow, lazy chimney smoke wisps rising from cottage chimneys */
const ChimneySmokeWisps: React.FC<{
  houses: ObstacleDef[];
  reducedMotion: boolean;
}> = ({ houses, reducedMotion }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const wispsPerHouse = ART_PARTICLES.wispsPerChimney;
  const totalCount = houses.length * wispsPerHouse;

  // Precompute chimney world coordinates matching HouseProp chimney offset
  const chimneys = useMemo(() => {
    return houses.map((obs) => {
      const rot = obs.rotation ?? 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const lx = obs.hx * 0.5;
      const lz = -obs.hz * 0.32;
      return {
        x: obs.x + lx * cos + lz * sin,
        y: 5.35,
        z: obs.z - lx * sin + lz * cos,
      };
    });
  }, [houses]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh || totalCount === 0) return;
    const t = reducedMotion ? 0.5 : state.clock.elapsedTime;
    const cycle = 5.2;

    for (let h = 0; h < chimneys.length; h++) {
      const ch = chimneys[h];
      for (let w = 0; w < wispsPerHouse; w++) {
        const idx = h * wispsPerHouse + w;
        const phase = ((t * ART_IDLE_MOTION.smokeRiseSpeed + w * (cycle / wispsPerHouse) + h * 0.7) % cycle) / cycle;
        const y = ch.y + phase * 3.4;
        const driftX = Math.sin(phase * Math.PI * 2 + h) * ART_IDLE_MOTION.smokeDriftAmp * phase + phase * 0.45;
        const driftZ = Math.cos(phase * Math.PI * 1.5 + h) * ART_IDLE_MOTION.smokeDriftAmp * phase;
        // Soft puff grows gently then dissolves
        const radius = Math.sin(phase * Math.PI) * (0.28 + phase * 0.24);
        _dummy.position.set(ch.x + driftX, y, ch.z + driftZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(Math.max(0.001, radius));
        _dummy.updateMatrix();
        mesh.setMatrixAt(idx, _dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (totalCount === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, totalCount]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 1]} />
      <meshBasicMaterial
        color={ART_PALETTE.smokeWisp}
        transparent
        opacity={0.34}
        depthWrite={false}
      />
    </instancedMesh>
  );
};

/** Overhead festive string lights with gentle staggered twinkling wave (Phase F) */
const StringLights: React.FC<{ spans: StringLightSpan[]; reducedMotion: boolean }> = ({
  spans,
  reducedMotion,
}) => {
  const bulbsRef = useRef<THREE.InstancedMesh>(null);

  const { bulbPositions, wireGeos } = useMemo(() => {
    const bulbs: Array<[number, number, number]> = [];
    const geos: THREE.BufferGeometry[] = [];
    for (const s of spans) {
      const pts: THREE.Vector3[] = [];
      const segments = 10;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const x = THREE.MathUtils.lerp(s.x1, s.x2, t);
        const z = THREE.MathUtils.lerp(s.z1, s.z2, t);
        const sag = Math.sin(t * Math.PI) * 0.72;
        const y = THREE.MathUtils.lerp(s.y1, s.y2, t) - sag;
        pts.push(new THREE.Vector3(x, y, z));
        if (i > 0 && i < segments && i % 2 === 1) {
          bulbs.push([x, y - 0.08, z]);
        }
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      geos.push(new THREE.TubeGeometry(curve, 10, 0.018, 4, false));
    }
    return { bulbPositions: bulbs, wireGeos: geos };
  }, [spans]);

  React.useEffect(() => {
    return () => {
      wireGeos.forEach((g) => g.dispose());
    };
  }, [wireGeos]);

  useFrame((state) => {
    const mesh = bulbsRef.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < bulbPositions.length; i++) {
      const [x, y, z] = bulbPositions[i];
      const wave = reducedMotion
        ? 0
        : Math.sin(t * ART_IDLE_MOTION.stringWaveHz * Math.PI * 2 + i * 0.85) *
          ART_IDLE_MOTION.stringWaveAmp;
      const sc = 0.14 * (1 + wave);
      _dummy.position.set(x, y, z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {wireGeos.map((g, i) => (
        <mesh key={`w-${i}`} geometry={g}>
          <meshBasicMaterial color={ART_PALETTE.stringWire} />
        </mesh>
      ))}
      {bulbPositions.length > 0 && (
        <instancedMesh ref={bulbsRef} args={[undefined, undefined, bulbPositions.length]}>
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial
            color={ART_PALETTE.stringBulbB}
            emissive={ART_PALETTE.stringBulbA}
            emissiveIntensity={ART_LIGHTING.bulbEmissive}
            roughness={0.35}
          />
        </instancedMesh>
      )}
    </group>
  );
};

export const NeighborhoodDiorama: React.FC<{
  map: MapBlueprint;
  simRef: React.MutableRefObject<PlowSimulation>;
  textures: ProceduralTextureSet;
  castShadow: boolean;
  reducedMotion: boolean;
}> = ({ map, simRef, textures, castShadow, reducedMotion }) => {
  // Shared warm amber glowing window material that gently breathes & brightens into dusk
  const windowMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: ART_PALETTE.windowGlow,
        emissive: ART_PALETTE.windowGlow,
        emissiveIntensity: ART_LIGHTING.windowEmissiveDay,
        roughness: 0.45,
        metalness: 0.0,
      }),
    [],
  );

  React.useEffect(() => {
    return () => windowMat.dispose();
  }, [windowMat]);

  useFrame((state) => {
    const progress = simRef.current.getShiftProgress();
    const baseGlow = THREE.MathUtils.lerp(
      ART_LIGHTING.windowEmissiveDay,
      ART_LIGHTING.windowEmissiveDusk,
      progress,
    );
    const breath = reducedMotion
      ? 0
      : Math.sin(state.clock.elapsedTime * ART_IDLE_MOTION.windowBreathHz * Math.PI * 2) *
        ART_IDLE_MOTION.windowBreathAmp;
    windowMat.emissiveIntensity = baseGlow * (1 + breath);
  });

  // Shared minimal rounded prop geometries
  const propGeos = useMemo(() => {
    const binBody = createRoundedBlockGeo(0.72, 0.78, 0.72, 0.16, 0.06);
    const mailboxBox = createRoundedBlockGeo(0.42, 0.3, 0.62, 0.12, 0.05);
    return { binBody, mailboxBox };
  }, []);

  React.useEffect(() => {
    return () => {
      propGeos.binBody.dispose();
      propGeos.mailboxBox.dispose();
    };
  }, [propGeos]);

  const { houses, cars, gazebos, lampposts, mailboxes, bins, fences, allTrees } = useMemo(() => {
    const h: ObstacleDef[] = [];
    const c: ObstacleDef[] = [];
    const g: ObstacleDef[] = [];
    const l: ObstacleDef[] = [];
    const m: ObstacleDef[] = [];
    const b: ObstacleDef[] = [];
    const f: ObstacleDef[] = [];
    const trees: Array<{ x: number; z: number; scale: number; tint: number }> = [
      ...map.perimeterTrees,
    ];

    for (const obs of map.obstacles) {
      if (obs.kind === 'house') h.push(obs);
      else if (obs.kind === 'car') c.push(obs);
      else if (obs.kind === 'gazebo') g.push(obs);
      else if (obs.kind === 'lamppost') l.push(obs);
      else if (obs.kind === 'mailbox') m.push(obs);
      else if (obs.kind === 'bin') b.push(obs);
      else if (obs.kind === 'fence') f.push(obs);
      else if (obs.kind === 'tree') {
        trees.push({
          x: obs.x,
          z: obs.z,
          scale: obs.scale ?? 1.15,
          tint: (Math.abs(obs.x * 13 + obs.z * 7) % 100) / 100,
        });
      }
    }
    return { houses: h, cars: c, gazebos: g, lampposts: l, mailboxes: m, bins: b, fences: f, allTrees: trees };
  }, [map]);

  return (
    <group>
      {houses.map((obs, idx) => (
        <HouseProp
          key={obs.id}
          obs={obs}
          colorIndex={idx}
          windowMat={windowMat}
          textures={textures}
          castShadow={castShadow}
        />
      ))}

      <ChimneySmokeWisps houses={houses} reducedMotion={reducedMotion} />

      {cars.map((obs, idx) => (
        <CarProp
          key={obs.id}
          obs={obs}
          colorIndex={idx}
          textures={textures}
          castShadow={castShadow}
        />
      ))}

      {gazebos.map((obs) => (
        <GazeboLandmark
          key={obs.id}
          obs={obs}
          windowMat={windowMat}
          textures={textures}
          castShadow={castShadow}
        />
      ))}

      {/* Slim matte lavender-slate lampposts with warm globe & soft halo */}
      {lampposts.map((obs) => (
        <group key={obs.id} position={[obs.x, 0.02, obs.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} renderOrder={1}>
            <planeGeometry args={[1.4, 1.4]} />
            <meshBasicMaterial
              map={textures.contactShadow}
              transparent
              opacity={ART_PALETTE.shadowContactOpacity * 0.7}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 1.85, 0]}>
            <cylinderGeometry args={[0.06, 0.09, 3.6, 8]} />
            <meshToonMaterial color={ART_PALETTE.lamppostMetal} gradientMap={textures.toonGradient} />
          </mesh>
          <mesh position={[0, 3.78, 0]} material={windowMat}>
            <sphereGeometry args={[0.24, 10, 8]} />
          </mesh>
          <sprite position={[0, 3.78, 0]} scale={[2.3, 2.3, 1]}>
            <spriteMaterial
              map={textures.lampHaloSprite}
              transparent
              opacity={0.45}
              depthWrite={false}
            />
          </sprite>
        </group>
      ))}

      {/* Shorter, thicker, rounder mailboxes */}
      {mailboxes.map((obs) => (
        <group key={obs.id} position={[obs.x, 0.02, obs.z]}>
          <mesh position={[0, 0.44, 0]}>
            <cylinderGeometry args={[0.09, 0.11, 0.88, 8]} />
            <meshToonMaterial color={ART_PALETTE.trunk} gradientMap={textures.toonGradient} />
          </mesh>
          <mesh geometry={propGeos.mailboxBox} position={[0, 0.82, 0]}>
            <meshToonMaterial color={ART_PALETTE.mailboxBody} gradientMap={textures.toonGradient} />
          </mesh>
          <mesh position={[0, 1.15, 0]} scale={[1.05, 0.45, 1.4]}>
            <sphereGeometry args={[0.2, 8, 6]} />
            <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
          </mesh>
        </group>
      ))}

      {/* Short chunky rounded trash bins */}
      {bins.map((obs) => (
        <group key={obs.id} position={[obs.x, 0.02, obs.z]}>
          <mesh geometry={propGeos.binBody} position={[0, 0, 0]}>
            <meshToonMaterial color={ART_PALETTE.binBody} gradientMap={textures.toonGradient} />
          </mesh>
          <mesh position={[0, 0.84, 0]} scale={[1.15, 0.36, 1.15]}>
            <sphereGeometry args={[0.34, 8, 6]} />
            <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
          </mesh>
        </group>
      ))}

      {/* Simplified rounded picket fences (fewer, thicker, softer posts) */}
      {fences.map((obs) => {
        const len = obs.hx * 2;
        const postCount = Math.max(3, Math.round(len / 1.15));
        return (
          <group key={obs.id} position={[obs.x, 0.02, obs.z]} rotation={[0, obs.rotation ?? 0, 0]}>
            <mesh position={[0, 0.36, 0]}>
              <boxGeometry args={[len, 0.12, 0.1]} />
              <meshToonMaterial color={ART_PALETTE.fenceWood} gradientMap={textures.toonGradient} />
            </mesh>
            <mesh position={[0, 0.66, 0]}>
              <boxGeometry args={[len, 0.12, 0.1]} />
              <meshToonMaterial color={ART_PALETTE.fenceWood} gradientMap={textures.toonGradient} />
            </mesh>
            {Array.from({ length: postCount }).map((_, idx) => {
              const px = -obs.hx + (idx / (postCount - 1)) * len;
              return (
                <mesh key={idx} position={[px, 0.48, 0]}>
                  <capsuleGeometry args={[0.1, 0.72, 4, 6]} />
                  <meshToonMaterial color={ART_PALETTE.fenceWood} gradientMap={textures.toonGradient} />
                </mesh>
              );
            })}
          </group>
        );
      })}

      <InstancedPineTrees
        trees={allTrees}
        textures={textures}
        castShadow={castShadow}
        reducedMotion={reducedMotion}
      />

      <StringLights spans={map.stringLights} reducedMotion={reducedMotion} />
    </group>
  );
};
