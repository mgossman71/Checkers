import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gearPoints } from '../../lib/gear';
import { S, TOKEN_H } from './geometry';
import type { Side } from '../../lib/checkers';

/**
 * Procedurally built checkers tokens. Every part is real geometry (extruded gear teeth, bevelled
 * plates, rivets, a hex nut), so they catch the workshop light like machined metal.
 */

/** Extruded spur gear standing on y = 0, `height` tall, optionally with spoke windows. */
export function gearGeometry(
  teeth: number,
  rOuter: number,
  rRoot: number,
  height: number,
  opts: { bevel?: number; hole?: number; spokes?: number; rim?: number; hub?: number; spokeWidth?: number; curve?: number } = {},
): THREE.BufferGeometry {
  const bevel = opts.bevel ?? Math.min(height * 0.18, rOuter * 0.04);
  const shape = new THREE.Shape(gearPoints(teeth, rOuter, rRoot).map(([x, y]) => new THREE.Vector2(x, y)));
  if (opts.hole) {
    const h = new THREE.Path();
    h.absarc(0, 0, opts.hole, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  if (opts.spokes && opts.rim) {
    const rIn = rRoot - opts.rim;
    const hub = opts.hub ?? rRoot * 0.3;
    const sw = opts.spokeWidth ?? rRoot * 0.12;
    for (let i = 0; i < opts.spokes; i++) {
      const a0 = (i / opts.spokes) * Math.PI * 2 + Math.asin(sw / 2 / rIn);
      const a1 = ((i + 1) / opts.spokes) * Math.PI * 2 - Math.asin(sw / 2 / rIn);
      const b0 = (i / opts.spokes) * Math.PI * 2 + Math.asin(Math.min(0.95, sw / 2 / hub));
      const b1 = ((i + 1) / opts.spokes) * Math.PI * 2 - Math.asin(Math.min(0.95, sw / 2 / hub));
      const w = new THREE.Path();
      w.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      w.absarc(0, 0, rIn, a0, a1, false);
      w.lineTo(Math.cos(b1) * hub, Math.sin(b1) * hub);
      w.absarc(0, 0, hub, b1, b0, true);
      w.closePath();
      shape.holes.push(w);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0001, height - 2 * bevel),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: opts.curve ?? 6,
  });
  geo.rotateX(-Math.PI / 2); // extrude along +y
  geo.translate(0, bevel, 0);
  return geo;
}

/** Merge parts into one geometry (mixing indexed and non-indexed parts is fine). */
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  if (!out) throw new Error('could not merge token geometry');
  return out;
}

function disc(radius: number, height: number, y: number, segments = 48) {
  const g = new THREE.CylinderGeometry(radius, radius, height, segments);
  g.translate(0, y + height / 2, 0);
  return g;
}

function ring(radius: number, tube: number, y: number) {
  const g = new THREE.TorusGeometry(radius, tube, 10, 56);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/** Geometry for one token, grouped by material slot. */
export interface TokenParts {
  body: THREE.BufferGeometry; // main metal
  inset: THREE.BufferGeometry; // darker/aged face plate
  trim: THREE.BufferGeometry; // contrasting metal (copper on brass, bright steel on iron)
}

function brassToken(): TokenParts {
  const h = TOKEN_H;
  const body = gearGeometry(22, S * 0.44, S * 0.405, h, { bevel: h * 0.12 });
  const inset = disc(S * 0.345, h * 0.08, h - h * 0.02);
  const hub = gearGeometry(8, S * 0.13, S * 0.098, h * 0.32, { hole: S * 0.035, bevel: h * 0.05 });
  hub.translate(0, h + h * 0.04, 0);
  const trim = merge([ring(S * 0.255, S * 0.022, h + h * 0.07), hub]);
  return { body, inset, trim };
}

function ironToken(): TokenParts {
  const h = TOKEN_H;
  const body = gearGeometry(12, S * 0.44, S * 0.385, h, { bevel: h * 0.14 });
  const inset = disc(S * 0.34, h * 0.08, h - h * 0.02);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = new THREE.SphereGeometry(S * 0.032, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    r.translate(Math.cos(a) * S * 0.255, h + h * 0.06, Math.sin(a) * S * 0.255);
    parts.push(r);
  }
  const nut = new THREE.CylinderGeometry(S * 0.12, S * 0.12, h * 0.36, 6);
  nut.translate(0, h + h * 0.06 + h * 0.18, 0);
  parts.push(nut);
  const bolt = new THREE.CylinderGeometry(S * 0.055, S * 0.055, h * 0.44, 20);
  bolt.translate(0, h + h * 0.06 + h * 0.22, 0);
  parts.push(bolt);
  return { body, inset, trim: merge(parts) };
}

/** The crown that rides on a king: a little ring of spikes around a glowing core. */
export function crownGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const band = new THREE.CylinderGeometry(S * 0.2, S * 0.23, S * 0.07, 36, 1, true);
  band.translate(0, S * 0.035, 0);
  parts.push(band);
  parts.push(ring(S * 0.225, S * 0.018, S * 0.004));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.ConeGeometry(S * 0.045, S * 0.11, 10);
    spike.translate(Math.cos(a) * S * 0.2, S * 0.07 + S * 0.055, Math.sin(a) * S * 0.2);
    parts.push(spike);
    const ball = new THREE.SphereGeometry(S * 0.022, 10, 8);
    ball.translate(Math.cos(a) * S * 0.2, S * 0.07 + S * 0.115, Math.sin(a) * S * 0.2);
    parts.push(ball);
  }
  return merge(parts);
}

export interface PieceKit {
  tokens: Record<Side, TokenParts>;
  crown: THREE.BufferGeometry;
  gem: THREE.BufferGeometry;
  mats: Record<Side, { body: THREE.Material; inset: THREE.Material; trim: THREE.Material; crown: THREE.Material; gem: THREE.MeshStandardMaterial }>;
}

let kit: PieceKit | null = null;

/** Shared geometry + materials for every piece (built once). */
export function getPieceKit(): PieceKit {
  if (kit) return kit;
  const brass = new THREE.MeshPhysicalMaterial({ color: '#dcae55', metalness: 1, roughness: 0.27, clearcoat: 0.55, clearcoatRoughness: 0.22 });
  const brassAged = new THREE.MeshStandardMaterial({ color: '#9c7230', metalness: 1, roughness: 0.52 });
  const copper = new THREE.MeshPhysicalMaterial({ color: '#d8804f', metalness: 1, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const iron = new THREE.MeshPhysicalMaterial({ color: '#59626d', metalness: 0.92, roughness: 0.36, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const ironDark = new THREE.MeshStandardMaterial({ color: '#272b30', metalness: 0.85, roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: '#d2d9e0', metalness: 1, roughness: 0.2 });
  const brassGem = new THREE.MeshStandardMaterial({ color: '#ffd68a', emissive: '#ffae3a', emissiveIntensity: 2.2, roughness: 0.2, toneMapped: false });
  const ironGem = new THREE.MeshStandardMaterial({ color: '#ff8a50', emissive: '#ff4614', emissiveIntensity: 2.6, roughness: 0.3, toneMapped: false });
  const gem = new THREE.IcosahedronGeometry(S * 0.085, 1);
  gem.translate(0, S * 0.08, 0);
  kit = {
    tokens: { brass: brassToken(), iron: ironToken() },
    crown: crownGeometry(),
    gem,
    mats: {
      brass: { body: brass, inset: brassAged, trim: copper, crown: brass, gem: brassGem },
      iron: { body: iron, inset: ironDark, trim: steel, crown: steel, gem: ironGem },
    },
  };
  return kit;
}

let brushed: THREE.CanvasTexture | null = null;
/** A brushed-metal roughness texture (fine horizontal streaks), made on a canvas. */
export function getBrushedTexture(): THREE.CanvasTexture {
  if (brushed) return brushed;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7a7a7a';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const y = Math.random() * 256;
    const v = 90 + Math.floor(Math.random() * 90);
    g.strokeStyle = `rgba(${v},${v},${v},${0.25 + Math.random() * 0.35})`;
    g.lineWidth = Math.random() < 0.85 ? 0.6 : 1.4;
    const x = Math.random() * 256;
    g.beginPath();
    g.moveTo(x - 40 - Math.random() * 120, y);
    g.lineTo(x + 40 + Math.random() * 120, y + (Math.random() - 0.5) * 0.6);
    g.stroke();
  }
  brushed = new THREE.CanvasTexture(c);
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  brushed.colorSpace = THREE.NoColorSpace;
  brushed.anisotropy = 8;
  return brushed;
}

let soft: THREE.CanvasTexture | null = null;
/** Soft round sprite for steam puffs. */
export function getSteamTexture(): THREE.CanvasTexture {
  if (soft) return soft;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grd.addColorStop(0.7, 'rgba(255,255,255,0.1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  soft = new THREE.CanvasTexture(c);
  soft.colorSpace = THREE.SRGBColorSpace;
  return soft;
}

let glow: THREE.CanvasTexture | null = null;
/** Warm radial halo for flames and lamps (additive). */
export function getGlowTexture(): THREE.CanvasTexture {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,236,190,1)');
  grd.addColorStop(0.18, 'rgba(255,190,100,0.75)');
  grd.addColorStop(0.45, 'rgba(255,130,40,0.22)');
  grd.addColorStop(1, 'rgba(255,100,20,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glow = new THREE.CanvasTexture(c);
  glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}
