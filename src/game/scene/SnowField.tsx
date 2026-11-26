import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SNOW_TUNING } from '../../config/tuning';
import { ART_PALETTE, ART_PARTICLES } from '../../config/art';
import type { MapBlueprint } from '../types';
import type { PlowSimulation } from '../simulation';
import type { ProceduralTextureSet } from '../proceduralTextures';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _snowLit = new THREE.Color(ART_PALETTE.snowLit);
const _snowShade = new THREE.Color(ART_PALETTE.snowShade);
const _snowBerm = new THREE.Color(ART_PALETTE.snowBerm);

/**
 * Lightweight pillowy chamfered snow cushion geometry (~24 triangles per instance).
 * Gives every snow tile and side berm a soft tactile dome without blowing the poly budget.
 */
function createPillowySnowCellGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.56, 0.66, 0.78, 8, 1, false);
  geo.rotateY(Math.PI / 8);
  geo.computeVertexNormals();
  return geo;
}

interface SnowLayerData {
  geo: THREE.BufferGeometry;
  positions: Float32Array;
  phases: Float32Array;
  count: number;
  size: number;
  speed: number;
  opacity: number;
  drift: number;
}

/**
 * Lofi Snow Field:
 * - Soft pillowy snow blanket & rounded lavender-shaded side berms (InstancedMesh, dirty-cell updates)
 * - Wet slate-mauve cleared road with feathered rounded edges
 * - Rare slow gentle surface sparkles
 * - Soft round matte plow spray puffs
 * - 3-layer depth falling snow with soft round sprites & gentle horizontal drift
 */
export const SnowField: React.FC<{
  map: MapBlueprint;
  simRef: React.MutableRefObject<PlowSimulation>;
  textures: ProceduralTextureSet;
  reducedMotion: boolean;
}> = ({ map, simRef, textures, reducedMotion }) => {
  const snowMeshRef = useRef<THREE.InstancedMesh>(null);
  const sprayMeshRef = useRef<THREE.InstancedMesh>(null);
  const sparkleMatRef = useRef<THREE.PointsMaterial>(null);

  const grid = simRef.current.grid;
  const totalCells = grid.cols * grid.rows;

  // Compact active instance index map: only clearable cells + 2-cell border ring for side berms
  const { activeCells, cellToInstance } = useMemo(() => {
    const mapArr = new Int32Array(totalCells).fill(-1);
    const list: number[] = [];
    const cols = grid.cols;
    const rows = grid.rows;
    const isNearClearable = (r: number, c: number) => {
      for (let dr = -2; dr <= 2; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= rows) continue;
        for (let dc = -2; dc <= 2; dc++) {
          const cc = c + dc;
          if (cc < 0 || cc >= cols) continue;
          if (grid.clearable[rr * cols + cc] === 1) return true;
        }
      }
      return false;
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (grid.clearable[idx] === 1 || isNearClearable(r, c)) {
          mapArr[idx] = list.length;
          list.push(idx);
        }
      }
    }
    return { activeCells: list, cellToInstance: mapArr };
  }, [grid, totalCells]);

  const snowCellGeo = useMemo(() => createPillowySnowCellGeo(), []);
  React.useEffect(() => () => snowCellGeo.dispose(), [snowCellGeo]);

  const syncCellAt = React.useCallback(
    (mesh: THREE.InstancedMesh, sim: PlowSimulation, idx: number) => {
      const inst = cellToInstance[idx];
      if (inst < 0) return;
      const g = sim.grid;
      const r = Math.floor(idx / g.cols);
      const c = idx - r * g.cols;
      const cx = g.originX + (c + 0.5) * g.cellSize;
      const cz = g.originZ + (r + 0.5) * g.cellSize;

      const depth = g.depth[idx];
      const berm = g.berm[idx];
      const totalH = depth + berm;

      if (totalH <= 0.015) {
        _dummy.position.set(cx, -5, cz);
        _dummy.scale.set(0.0001, 0.0001, 0.0001);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        mesh.setMatrixAt(inst, _dummy.matrix);
        return;
      }

      // Soft overlapping pillowy cushions (slightly wider on rounded side berms)
      const cellW = g.cellSize * (berm > 0.03 ? 1.24 : 1.16);
      const heightScale = totalH * (berm > 0.03 ? 1.05 : 0.96);
      _dummy.position.set(cx, 0.03 + heightScale * 0.45, cz);
      _dummy.scale.set(cellW, heightScale, cellW);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      mesh.setMatrixAt(inst, _dummy.matrix);

      // Subtle lavender shading in snow dips & pushed berms (never grey!)
      if (berm > 0.04) {
        _color.copy(_snowBerm).lerp(_snowShade, Math.min(0.45, berm * 0.7));
      } else {
        const wave = 0.5 + 0.5 * Math.sin(c * 0.45 + r * 0.35);
        _color.copy(_snowLit).lerp(_snowShade, wave * 0.14);
      }
      mesh.setColorAt(inst, _color);
    },
    [cellToInstance],
  );

  // 3 depth layers of soft round falling snowflakes
  const snowLayers = useMemo<SnowLayerData[]>(() => {
    const spanX = map.halfWidth * 2.6;
    const spanZ = map.halfDepth * 2.6;
    return ART_PARTICLES.snowLayers.map((cfg, layerIdx) => {
      const count = reducedMotion ? cfg.countReduced : cfg.countFull;
      const positions = new Float32Array(count * 3);
      const phases = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * spanX;
        positions[i * 3 + 1] = Math.random() * 19 + 0.6 + layerIdx * 1.5;
        positions[i * 3 + 2] = (Math.random() - 0.5) * spanZ;
        phases[i] = Math.random() * Math.PI * 2;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      return {
        geo,
        positions,
        phases,
        count,
        size: cfg.size,
        speed: cfg.speed,
        opacity: cfg.opacity,
        drift: cfg.drift,
      };
    });
  }, [map.halfWidth, map.halfDepth, reducedMotion]);

  // Rare, slow, gentle snow surface sparkles
  const sparkleData = useMemo(() => {
    const count = reducedMotion ? 14 : ART_PARTICLES.sparkleCount;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * map.halfWidth * 2.1;
      positions[i * 3 + 1] = 0.34;
      positions[i * 3 + 2] = (Math.random() - 0.5) * map.halfDepth * 2.1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [map.halfWidth, map.halfDepth, reducedMotion]);

  React.useLayoutEffect(() => {
    const snowMesh = snowMeshRef.current;
    const sim = simRef.current;
    if (!snowMesh) return;
    for (let i = 0; i < activeCells.length; i++) {
      syncCellAt(snowMesh, sim, activeCells[i]);
    }
    snowMesh.instanceMatrix.needsUpdate = true;
    if (snowMesh.instanceColor) snowMesh.instanceColor.needsUpdate = true;
    sim.fullGridDirty = false;
    sim.dirtyCellCount = 0;
  }, [syncCellAt, simRef, activeCells]);

  React.useEffect(() => {
    return () => {
      snowLayers.forEach((l) => l.geo.dispose());
      sparkleData.dispose();
    };
  }, [snowLayers, sparkleData]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const sim = simRef.current;
    const t = state.clock.elapsedTime;

    // 1. Dirty-cell snow blanket updates
    const snowMesh = snowMeshRef.current;
    if (snowMesh) {
      if (sim.fullGridDirty) {
        for (let i = 0; i < activeCells.length; i++) {
          syncCellAt(snowMesh, sim, activeCells[i]);
        }
        snowMesh.instanceMatrix.needsUpdate = true;
        if (snowMesh.instanceColor) snowMesh.instanceColor.needsUpdate = true;
        sim.fullGridDirty = false;
        sim.dirtyCellCount = 0;
      } else if (sim.dirtyCellCount > 0) {
        for (let i = 0; i < sim.dirtyCellCount; i++) {
          syncCellAt(snowMesh, sim, sim.dirtyCells[i]);
        }
        snowMesh.instanceMatrix.needsUpdate = true;
        if (snowMesh.instanceColor) snowMesh.instanceColor.needsUpdate = true;
        sim.dirtyCellCount = 0;
      }
    }

    // 2. Soft round plow spray puffs with smooth sine fade-out
    const sprayMesh = sprayMeshRef.current;
    if (sprayMesh) {
      const pool = sim.spray;
      for (let i = 0; i < pool.capacity; i++) {
        const life = pool.life[i];
        if (life <= 0) {
          _dummy.position.set(0, -10, 0);
          _dummy.scale.set(0.0001, 0.0001, 0.0001);
        } else {
          const p = pool.age[i] / life;
          // Smooth bell curve size (grows softly then melts away)
          const ease = Math.sin(p * Math.PI);
          const sc = pool.size[i] * 1.15 * ease;
          _dummy.position.set(pool.x[i], pool.y[i], pool.z[i]);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.setScalar(Math.max(0.001, sc));
        }
        _dummy.updateMatrix();
        sprayMesh.setMatrixAt(i, _dummy.matrix);
      }
      sprayMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Three gentle layered falling snow depths
    const motionScale = reducedMotion ? 0.25 : 1.0;
    for (let l = 0; l < snowLayers.length; l++) {
      const layer = snowLayers[l];
      const arr = layer.positions;
      for (let i = 0; i < layer.count; i++) {
        const i3 = i * 3;
        arr[i3 + 1] -= layer.speed * dt * motionScale;
        arr[i3] += (0.22 + Math.sin(t * 0.55 + layer.phases[i]) * layer.drift) * dt * motionScale;
        arr[i3 + 2] += Math.cos(t * 0.45 + layer.phases[i]) * layer.drift * 0.6 * dt * motionScale;
        if (arr[i3 + 1] < 0.15) {
          arr[i3 + 1] = 19.5;
        }
      }
      (layer.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 4. Slow subtle surface sparkle pulse
    if (sparkleMatRef.current) {
      sparkleMatRef.current.opacity = reducedMotion
        ? 0.25
        : 0.22 + 0.22 * (0.5 + 0.5 * Math.sin(t * 0.9));
    }
  });

  return (
    <group>
      {/* Extended soft lavender-tinted snowy terrain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[map.halfWidth * 6, map.halfDepth * 6]} />
        <meshToonMaterial
          color={ART_PALETTE.snowYard}
          gradientMap={textures.toonGradient}
          bumpMap={textures.snowBump}
          bumpScale={0.025}
        />
      </mesh>

      {/* Cleared wet slate-mauve pavement with soft feathered edges (zero harsh pixel edge!) */}
      {map.roads.map((r, i) => (
        <mesh key={`road-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[r.x, 0.026, r.z]} receiveShadow>
          <planeGeometry args={[r.w + 0.45, r.d + 0.45]} />
          <meshStandardMaterial
            color="#ffffff"
            map={textures.roadAlbedo}
            alphaMap={textures.roadFeatherAlpha}
            bumpMap={textures.roadBump}
            bumpScale={0.015}
            transparent
            roughness={0.86}
            metalness={0.04}
          />
        </mesh>
      ))}

      {map.circles.map((c, i) => (
        <mesh key={`circ-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[c.x, 0.028, c.z]} receiveShadow>
          <circleGeometry args={[c.r + 0.25, 36]} />
          <meshStandardMaterial
            color="#ffffff"
            map={textures.roadAlbedo}
            bumpMap={textures.roadBump}
            bumpScale={0.015}
            roughness={0.86}
            metalness={0.04}
          />
        </mesh>
      ))}

      {/* Pillowy InstancedMesh snow blanket & soft rounded side berms */}
      <instancedMesh
        ref={snowMeshRef}
        args={[snowCellGeo, undefined, Math.max(1, activeCells.length)]}
        frustumCulled={false}
        receiveShadow
      >
        <meshToonMaterial
          color="#ffffff"
          gradientMap={textures.toonGradient}
          bumpMap={textures.snowBump}
          bumpScale={0.02}
        />
      </instancedMesh>

      {/* Rare slow gentle surface sparkles */}
      <points geometry={sparkleData} frustumCulled={false}>
        <pointsMaterial
          ref={sparkleMatRef}
          color={ART_PALETTE.snowSparkle}
          map={textures.snowflakeSprite}
          size={ART_PARTICLES.sparkleSize}
          sizeAttenuation={false}
          transparent
          opacity={0.35}
          depthWrite={false}
        />
      </points>

      {/* Soft round matte plow spray puffs */}
      <instancedMesh
        ref={sprayMeshRef}
        args={[undefined, undefined, SNOW_TUNING.maxSprayParticles]}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[1, 1]} />
        <meshToonMaterial color={ART_PALETTE.snowLit} gradientMap={textures.toonGradient} />
      </instancedMesh>

      {/* Three gentle depth layers of falling snow */}
      {snowLayers.map((layer, i) => (
        <points key={`snow-layer-${i}`} geometry={layer.geo} frustumCulled={false}>
          <pointsMaterial
            color={ART_PALETTE.snowLit}
            map={textures.snowflakeSprite}
            size={layer.size}
            sizeAttenuation={false}
            transparent
            opacity={layer.opacity}
            depthWrite={false}
          />
        </points>
      ))}
    </group>
  );
};
