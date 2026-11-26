import * as THREE from 'three';
import { ART_MATERIALS, ART_PALETTE } from '../config/art';

/**
 * 100% procedural CanvasTexture & DataTexture generators for the Lofi Snow Globe aesthetic.
 * Every color pulls directly from /src/config/art.ts. Zero external files / zero 404s.
 */

export interface ProceduralTextureSet {
  roadAlbedo: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  roadFeatherAlpha: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  snowflakeSprite: THREE.CanvasTexture;
  lampHaloSprite: THREE.CanvasTexture;
  toonGradient: THREE.DataTexture;
  dispose: () => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Cleared winter pavement: wet slate-mauve (#8E90A6), soft matte grain
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 256;
  roadCanvas.height = 256;
  const rctx = roadCanvas.getContext('2d')!;
  rctx.fillStyle = ART_PALETTE.roadCleared;
  rctx.fillRect(0, 0, 256, 256);

  const [dr, dg, db] = hexToRgb(ART_PALETTE.roadGrainDark);
  const [lr, lg, lb] = hexToRgb(ART_PALETTE.roadGrainLight);

  for (let i = 0; i < 2600; i++) {
    const x = (i * 73) % 256;
    const y = (i * 151) % 256;
    const useLight = (i & 1) === 0;
    const r = useLight ? lr : dr;
    const g = useLight ? lg : dg;
    const b = useLight ? lb : db;
    rctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.28)`;
    rctx.fillRect(x, y, 3, 3);
  }

  rctx.strokeStyle = ART_PALETTE.roadSeam;
  rctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 48) {
    rctx.beginPath();
    rctx.moveTo(0, y);
    rctx.lineTo(256, y);
    rctx.stroke();
  }

  const roadAlbedo = new THREE.CanvasTexture(roadCanvas);
  roadAlbedo.colorSpace = THREE.SRGBColorSpace;
  roadAlbedo.wrapS = THREE.RepeatWrapping;
  roadAlbedo.wrapT = THREE.RepeatWrapping;
  roadAlbedo.repeat.set(8, 8);
  roadAlbedo.anisotropy = Math.min(8, maxAnisotropy);

  // 2. Gentle pavement bump map (linear)
  const roadBumpCanvas = document.createElement('canvas');
  roadBumpCanvas.width = 128;
  roadBumpCanvas.height = 128;
  const rbctx = roadBumpCanvas.getContext('2d')!;
  rbctx.fillStyle = '#808080';
  rbctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1200; i++) {
    const x = (i * 47) % 128;
    const y = (i * 89) % 128;
    const v = 108 + ((i * 23) % 44);
    rbctx.fillStyle = `rgb(${v},${v},${v})`;
    rbctx.fillRect(x, y, 3, 3);
  }
  const roadBump = new THREE.CanvasTexture(roadBumpCanvas);
  roadBump.wrapS = THREE.RepeatWrapping;
  roadBump.wrapT = THREE.RepeatWrapping;
  roadBump.repeat.set(8, 8);

  // 3. Soft feathered rounded-rectangle alpha map for pavement borders
  const featherCanvas = document.createElement('canvas');
  featherCanvas.width = 128;
  featherCanvas.height = 128;
  const fctx = featherCanvas.getContext('2d')!;
  fctx.clearRect(0, 0, 128, 128);
  fctx.fillStyle = '#000000';
  fctx.fillRect(0, 0, 128, 128);
  fctx.filter = 'blur(7px)';
  fctx.fillStyle = '#ffffff';
  fctx.beginPath();
  fctx.roundRect(10, 10, 108, 108, 20);
  fctx.fill();
  fctx.filter = 'none';
  const roadFeatherAlpha = new THREE.CanvasTexture(featherCanvas);

  // 4. Pillowy snow micro-relief bump map (linear)
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 128;
  snowCanvas.height = 128;
  const sctx = snowCanvas.getContext('2d')!;
  sctx.fillStyle = '#8c8c8c';
  sctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 240; i++) {
    const x = (i * 53) % 128;
    const y = (i * 97) % 128;
    const rad = 6 + (i % 10);
    const g = sctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(215, 215, 215, 0.25)');
    g.addColorStop(1, 'rgba(140, 140, 140, 0)');
    sctx.fillStyle = g;
    sctx.beginPath();
    sctx.arc(x, y, rad, 0, Math.PI * 2);
    sctx.fill();
  }
  const snowBump = new THREE.CanvasTexture(snowCanvas);
  snowBump.wrapS = THREE.RepeatWrapping;
  snowBump.wrapT = THREE.RepeatWrapping;
  snowBump.repeat.set(3, 3);

  // 5. Soft lavender-tinted contact shadow disc (NEVER pure black!)
  const [sr, sg, sb] = hexToRgb(ART_PALETTE.shadowTint);
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shctx = shadowCanvas.getContext('2d')!;
  const grad = shctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0.72)`);
  grad.addColorStop(0.5, `rgba(${sr}, ${sg}, ${sb}, 0.34)`);
  grad.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
  shctx.fillStyle = grad;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 6. Soft round snowflake sprite
  const flakeCanvas = document.createElement('canvas');
  flakeCanvas.width = 64;
  flakeCanvas.height = 64;
  const flctx = flakeCanvas.getContext('2d')!;
  const flg = flctx.createRadialGradient(32, 32, 2, 32, 32, 28);
  flg.addColorStop(0, 'rgba(255, 253, 248, 1)');
  flg.addColorStop(0.55, 'rgba(238, 240, 245, 0.75)');
  flg.addColorStop(1, 'rgba(238, 240, 245, 0)');
  flctx.fillStyle = flg;
  flctx.fillRect(0, 0, 64, 64);
  const snowflakeSprite = new THREE.CanvasTexture(flakeCanvas);
  snowflakeSprite.colorSpace = THREE.SRGBColorSpace;

  // 7. Soft warm amber halo sprite for lampposts
  const [hr, hg, hb] = hexToRgb(ART_PALETTE.lampHalo);
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const hctx = haloCanvas.getContext('2d')!;
  const hgGrad = hctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  hgGrad.addColorStop(0, `rgba(${hr}, ${hg}, ${hb}, 0.85)`);
  hgGrad.addColorStop(0.42, `rgba(${hr}, ${hg}, ${hb}, 0.30)`);
  hgGrad.addColorStop(1, `rgba(${hr}, ${hg}, ${hb}, 0)`);
  hctx.fillStyle = hgGrad;
  hctx.fillRect(0, 0, 128, 128);
  const lampHaloSprite = new THREE.CanvasTexture(haloCanvas);
  lampHaloSprite.colorSpace = THREE.SRGBColorSpace;

  // 8. Smooth 3-band matte toon gradient map (silky lofi shading, high tonal floor -> zero pure black)
  const bands = ART_MATERIALS.toonBands;
  const rampData = new Uint8Array(bands.length * 4);
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i];
    rampData[i * 4] = v;
    rampData[i * 4 + 1] = v;
    rampData[i * 4 + 2] = v;
    rampData[i * 4 + 3] = 255;
  }
  const toonGradient = new THREE.DataTexture(rampData, bands.length, 1, THREE.RGBAFormat);
  toonGradient.minFilter = THREE.LinearFilter;
  toonGradient.magFilter = THREE.LinearFilter;
  toonGradient.generateMipmaps = false;
  toonGradient.needsUpdate = true;

  return {
    roadAlbedo,
    roadBump,
    roadFeatherAlpha,
    snowBump,
    contactShadow,
    snowflakeSprite,
    lampHaloSprite,
    toonGradient,
    dispose: () => {
      roadAlbedo.dispose();
      roadBump.dispose();
      roadFeatherAlpha.dispose();
      snowBump.dispose();
      contactShadow.dispose();
      snowflakeSprite.dispose();
      lampHaloSprite.dispose();
      toonGradient.dispose();
    },
  };
}
