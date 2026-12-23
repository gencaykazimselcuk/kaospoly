// KaosPoly 3D Luxury Tabletop Board Scene (Three.js 0.174+)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  COLOR_GROUPS,
  createDefaultBoardConfig,
  getTileGridCoords,
} from '../../../shared/boardConfig.js';
import { Dice3D } from './Dice3D.js';
import { Pieces3D } from './Pieces3D.js';
import { Effects3D } from './Effects3D.js';
import { soundFX } from '../audio.js';

const TILE_SIZE = 2.15;
const TILE_GAP = 0.08;
const TILE_STEP = TILE_SIZE + TILE_GAP; // 2.23
const BOARD_TOP_Y = 0.36;
const TILE_HEIGHT = 0.14;
const TILE_SURFACE_Y = BOARD_TOP_Y + TILE_HEIGHT; // 0.50
const ARENA_Y = BOARD_TOP_Y + 0.01; // 0.37 (sits cleanly above the obsidian slab)

const DEFAULT_CAM_POS = new THREE.Vector3(0, 19.5, 19.2);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.3, 0.4);

const WOOD_MAPS = {
  base: '/assets/materials/fineGrainedWood/fine_grained_wood_baseColor.jpg',
  normal: '/assets/materials/fineGrainedWood/fine_grained_wood_normal.jpg',
  roughness: '/assets/materials/fineGrainedWood/fine_grained_wood_roughness.jpg',
  ao: '/assets/materials/fineGrainedWood/fine_grained_wood_ao.jpg',
};
const HDRI_URL = '/assets/hdri/photoStudioLoftHall/photo_studio_loft_hall_1k.hdr';

function getTileWorldTransform(tileId, type = 'property') {
  const { row, col, side } = getTileGridCoords(tileId);
  const x = (col - 4) * TILE_STEP;
  const z = (row - 4) * TILE_STEP;
  // Orient tile top (-Z local) toward board center
  let rotY = 0;
  if (side === 0) rotY = 0;
  else if (side === 1) rotY = -Math.PI / 2;
  else if (side === 2) rotY = Math.PI;
  else if (side === 3) rotY = Math.PI / 2;

  // Keep corners facing clean readable angles
  if (tileId === 0) rotY = 0;
  else if (tileId === 8) rotY = 0;
  else if (tileId === 16) rotY = Math.PI;
  else if (tileId === 24) rotY = Math.PI;

  return {
    pos: new THREE.Vector3(x, TILE_SURFACE_Y, z),
    rotY,
    type,
    row,
    col,
    side,
  };
}

// --- Pure Canvas 2D Vector Icons (Zero emoji tofu!) ---

function drawVectorIcon(ctx, kind, cx, cy, r, accent = '#facc15') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'start') {
    // Bold forward chevron arrow + star glow
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-r * 0.78, -r * 0.28);
    ctx.lineTo(r * 0.12, -r * 0.28);
    ctx.lineTo(r * 0.12, -r * 0.65);
    ctx.lineTo(r * 0.88, 0);
    ctx.lineTo(r * 0.12, r * 0.65);
    ctx.lineTo(r * 0.12, r * 0.28);
    ctx.lineTo(-r * 0.78, r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.stroke();
  } else if (kind === 'jail') {
    // Steel prison bars + padlock
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 10;
    ctx.strokeRect(-r * 0.72, -r * 0.65, r * 1.44, r * 1.3);
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.26, -r * 0.65);
      ctx.lineTo(i * r * 0.26, r * 0.65);
      ctx.stroke();
    }
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-r * 0.3, -r * 0.05, r * 0.6, r * 0.45);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, -r * 0.05, r * 0.2, Math.PI, 0);
    ctx.stroke();
  } else if (kind === 'freeparking') {
    // Crown + Money Bag pot emblem
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-r * 0.72, r * 0.35);
    ctx.lineTo(-r * 0.82, -r * 0.35);
    ctx.lineTo(-r * 0.32, 0);
    ctx.lineTo(0, -r * 0.62);
    ctx.lineTo(r * 0.32, 0);
    ctx.lineTo(r * 0.82, -r * 0.35);
    ctx.lineTo(r * 0.72, r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-r * 0.72, r * 0.38, r * 1.44, r * 0.22);
  } else if (kind === 'gotojail') {
    // Siren / Audit shield badge
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, r * 0.08, r * 0.56, Math.PI, 0);
    ctx.lineTo(r * 0.56, r * 0.48);
    ctx.lineTo(-r * 0.56, r * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Siren light rays
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 8;
    for (let i = -2; i <= 2; i++) {
      const a = -Math.PI / 2 + i * 0.42;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.68, r * 0.05 + Math.sin(a) * r * 0.68);
      ctx.lineTo(Math.cos(a) * r * 0.96, r * 0.05 + Math.sin(a) * r * 0.96);
      ctx.stroke();
    }
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-r * 0.68, r * 0.46, r * 1.36, r * 0.24);
  } else if (kind === 'reward') {
    // Gift box + star sparkle
    ctx.fillStyle = '#14b8a6';
    ctx.fillRect(-r * 0.62, -r * 0.28, r * 1.24, r * 0.92);
    ctx.fillStyle = '#0d9488';
    ctx.fillRect(-r * 0.72, -r * 0.52, r * 1.44, r * 0.3);
    // Gold ribbon
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-r * 0.14, -r * 0.52, r * 0.28, r * 1.16);
    ctx.fillRect(-r * 0.62, r * 0.05, r * 1.24, r * 0.22);
    // Bow loops
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(-r * 0.26, -r * 0.62, r * 0.24, r * 0.14, -0.35, 0, Math.PI * 2);
    ctx.ellipse(r * 0.26, -r * 0.62, r * 0.24, r * 0.14, 0.35, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'penalty') {
    // Stylized skull / hazard danger icon
    ctx.fillStyle = '#fef2f2';
    ctx.beginPath();
    ctx.arc(0, -r * 0.12, r * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-r * 0.32, r * 0.22, r * 0.64, r * 0.36);

    // Eyes
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.12, r * 0.14, 0, Math.PI * 2);
    ctx.arc(r * 0.22, -r * 0.12, r * 0.14, 0, Math.PI * 2);
    ctx.fill();

    // Nose & teeth
    ctx.beginPath();
    ctx.moveTo(0, r * 0.02);
    ctx.lineTo(-r * 0.09, r * 0.18);
    ctx.lineTo(r * 0.09, r * 0.18);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 6;
    for (let x = -0.18; x <= 0.19; x += 0.18) {
      ctx.beginPath();
      ctx.moveTo(x * r, r * 0.36);
      ctx.lineTo(x * r, r * 0.58);
      ctx.stroke();
    }
  } else if (kind === 'chaos') {
    // Roulette Chaos Wheel + Lightning Bolt
    const slices = ['#ec4899', '#8b5cf6', '#f59e0b', '#06b6d4', '#ef4444', '#22c55e'];
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2;
      const a1 = ((i + 1) / 6) * Math.PI * 2;
      ctx.fillStyle = slices[i];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 0.78, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    // Center lightning bolt
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(r * 0.08, -r * 0.45);
    ctx.lineTo(-r * 0.25, r * 0.06);
    ctx.lineTo(r * 0.02, r * 0.06);
    ctx.lineTo(-r * 0.12, r * 0.48);
    ctx.lineTo(r * 0.28, -r * 0.06);
    ctx.lineTo(0, -r * 0.06);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'transit') {
    // Sleek Metro / Train front icon
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(-r * 0.56, -r * 0.62, r * 1.12, r * 1.05, 16);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Windshield
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(-r * 0.42, -r * 0.44, r * 0.84, r * 0.42, 8);
    ctx.fill();

    // Headlights
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(-r * 0.30, r * 0.20, r * 0.11, 0, Math.PI * 2);
    ctx.arc(r * 0.30, r * 0.20, r * 0.11, 0, Math.PI * 2);
    ctx.fill();

    // Rails
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, r * 0.46);
    ctx.lineTo(-r * 0.62, r * 0.72);
    ctx.moveTo(r * 0.42, r * 0.46);
    ctx.lineTo(r * 0.62, r * 0.72);
    ctx.stroke();
  }

  ctx.restore();
}

function drawWrappedText(ctx, text, cx, startY, maxWidth, lineHeight, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !current) {
      current = test;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) lines.length = maxLines;

  const totalH = (lines.length - 1) * lineHeight;
  lines.forEach((line, idx) => {
    ctx.fillText(line, cx, startY - totalH * 0.5 + idx * lineHeight, maxWidth);
  });
}

function createTileTexture(tile, currencySymbol = '₺') {
  const size = 512;
  const outSize = 256; // 75% lower GPU VRAM while staying crisp on tabletop
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d');
  ctx.scale(outSize / size, outSize / size);

  const isProperty = tile.type === 'property';
  const isTransit = isProperty && tile.group === 'transit';
  const groupInfo = tile.group ? COLOR_GROUPS[tile.group] : null;

  if (isProperty && !isTransit) {
    // Premium ivory cardstock property tile
    const bg = ctx.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, '#fcfaf2');
    bg.addColorStop(1, '#ede6d3');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Subtle paper inset frame
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.18)';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, size - 24, size - 24);

    // Rich top color group band (inner edge)
    const bandHex = groupInfo?.hex || '#64748b';
    ctx.fillStyle = bandHex;
    ctx.fillRect(16, 16, size - 32, 124);

    // Subtle gloss sheen on band
    const sheen = ctx.createLinearGradient(0, 16, 0, 140);
    sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(16, 16, size - 32, 124);

    // Gold divider under color band
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 138, size - 32, 8);

    // Tile Name
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 44px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, tile.name, size / 2, 232, size - 64, 48, 2);

    // Subtitle
    ctx.fillStyle = '#475569';
    ctx.font = '600 26px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(tile.subtitle || '', size / 2, 336, size - 56);

    // Price pill at bottom
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(96, 392, size - 192, 74, 18);
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = '800 38px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(`${tile.price} ${currencySymbol}`, size / 2, 431, size - 210);
  } else if (isTransit) {
    // Sleek steel-slate transit tile
    const bg = ctx.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, '#1e293b');
    bg.addColorStop(1, '#0f172a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, size - 28, size - 28);

    drawVectorIcon(ctx, 'transit', size / 2, 154, 86);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 44px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, tile.name, size / 2, 294, size - 56, 46, 2);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 38px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(`${tile.price} ${currencySymbol}`, size / 2, 424, size - 70);
  } else {
    // Special action / corner tiles (rich dark luxury palettes)
    const palettes = {
      start:       { c0: '#064e3b', c1: '#022c22', border: '#34d399', title: '#ecfdf5', sub: '#6ee7b7', iconAccent: '#facc15' },
      jail:        { c0: '#334155', c1: '#0f172a', border: '#f59e0b', title: '#fef3c7', sub: '#fbbf24', iconAccent: '#f59e0b' },
      freeparking: { c0: '#4c1d95', c1: '#1e1b4b', border: '#facc15', title: '#fef08a', sub: '#e9d5ff', iconAccent: '#facc15' },
      gotojail:    { c0: '#7f1d1d', c1: '#270a0a', border: '#f87171', title: '#fee2e2', sub: '#fca5a5', iconAccent: '#ef4444' },
      reward:      { c0: '#134e4a', c1: '#042f2e', border: '#2dd4bf', title: '#ccfbf1', sub: '#5eead4', iconAccent: '#facc15' },
      penalty:     { c0: '#7c2d12', c1: '#3b0a0a', border: '#fb923c', title: '#ffedd5', sub: '#fdba74', iconAccent: '#ef4444' },
      chaos:       { c0: '#581c87', c1: '#1e1038', border: '#e879f9', title: '#fae8ff', sub: '#f0abfc', iconAccent: '#facc15' },
    };
    const pal = palettes[tile.type] || palettes.chaos;

    const bg = ctx.createRadialGradient(size * 0.5, size * 0.4, 30, size * 0.5, size * 0.5, size * 0.72);
    bg.addColorStop(0, pal.c0);
    bg.addColorStop(1, pal.c1);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, size - 32, size - 32);

    drawVectorIcon(ctx, tile.type, size / 2, 162, 92, pal.iconAccent);

    ctx.fillStyle = pal.title;
    ctx.font = '900 42px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, tile.name, size / 2, 326, size - 58, 46, 2);

    ctx.fillStyle = pal.sub;
    ctx.font = '700 28px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(tile.subtitle || '', size / 2, 434, size - 56);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createArenaMatTexture(themeName = 'Kaos Şehri') {
  const size = 1024;
  const outSize = 512; // 75% lower GPU VRAM
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d');
  ctx.scale(outSize / size, outSize / size);

  // Deep luxury velvet emerald-slate radial gradient
  const grad = ctx.createRadialGradient(size / 2, size / 2, 80, size / 2, size / 2, size * 0.72);
  grad.addColorStop(0, '#132a36');
  grad.addColorStop(0.55, '#0d1f2a');
  grad.addColorStop(1, '#07111a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine woven felt grain texture
  ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
  for (let i = 0; i < 4200; i++) {
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  // Art-Deco geometric gold framing
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.36)';
  ctx.lineWidth = 4;
  ctx.strokeRect(38, 38, size - 76, size - 76);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, size - 112, size - 112);

  // Subtle compass ring in center
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.20)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 290, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 268, 0, Math.PI * 2);
  ctx.stroke();

  // Radiating subtle deco ticks
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 268, Math.sin(a) * 268);
    ctx.lineTo(Math.cos(a) * 290, Math.sin(a) * 290);
    ctx.stroke();
  }
  ctx.restore();

  // Diagonal card deck slot outlines
  const drawCardSlot = (cx, cy, angle, label, strokeCol) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(-112, -74, 224, 148);
    ctx.setLineDash([]);
    ctx.fillStyle = strokeCol;
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  };
  drawCardSlot(215, 225, -Math.PI / 4, 'ÖDÜL KASASI', 'rgba(45, 212, 191, 0.45)');
  drawCardSlot(809, 799, -Math.PI / 4, 'ABSÜRT CEZA', 'rgba(248, 113, 113, 0.45)');

  // Bold metallic-styled KAOSPOLY emblem
  ctx.save();
  ctx.translate(size / 2, size / 2 + 12);
  const titleGrad = ctx.createLinearGradient(0, -56, 0, 48);
  titleGrad.addColorStop(0, '#fef08a');
  titleGrad.addColorStop(0.5, '#eab308');
  titleGrad.addColorStop(1, '#a16207');

  ctx.font = '900 112px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = titleGrad;
  ctx.fillText('KAOSPOLY', 0, -10);

  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.font = '700 32px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(themeName || 'KAOS ŞEHRİ').toUpperCase(), 0, 68, 520);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPotBadgeTexture(potAmount, currencySymbol) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 384, 112);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 360, 88, 22);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.font = '900 40px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`KAOS POTU: ${potAmount} ${currencySymbol}`, 192, 58, 336);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMortgagedOverlayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(248, 113, 113, 0.35)';
  ctx.lineWidth = 14;
  for (let i = -256; i < 512; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(-Math.PI / 8);
  ctx.fillStyle = 'rgba(127, 29, 29, 0.9)';
  ctx.fillRect(-108, -28, 216, 56);
  ctx.strokeStyle = '#fca5a5';
  ctx.lineWidth = 4;
  ctx.strokeRect(-108, -28, 216, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('İPOTEKLİ', 0, 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function extractTileRuntimes(state, boardConfig) {
  const out = [];
  for (let id = 0; id < 32; id++) {
    const src =
      (state?.properties && state.properties[id]) ||
      (state?.tileStates && state.tileStates[id]) ||
      (state?.tiles && state.tiles[id]) ||
      (boardConfig?.tiles && boardConfig.tiles[id]) ||
      {};
    out.push({
      tileId: id,
      ownerId: src.ownerId ?? src.owner ?? null,
      level: Number(src.level ?? src.houses ?? src.buildingLevel ?? 0) || 0,
      mortgaged: Boolean(src.mortgaged),
      sealedTurns: Number(src.sealedTurns ?? 0) || 0,
      festivalTurns: Number(src.festivalTurns ?? 0) || 0,
      wiretapOwnerId: src.wiretapOwnerId ?? src.wiretapBy ?? null,
    });
  }
  return out;
}

export class BoardScene {
  constructor(containerEl, { onTileClick } = {}) {
    if (!containerEl) {
      throw new Error('BoardScene requires a valid container element');
    }
    this._container = containerEl;
    this._onTileClick = typeof onTileClick === 'function' ? onTileClick : () => {};
    this._disposed = false;

    this._boardConfig = createDefaultBoardConfig();
    this._tileRecords = [];
    this._tileClickMeshes = [];
    this._tileSignatures = new Array(32).fill('');
    this._lastThemeName = this._boardConfig.themeName;
    this._lastPot = -1;
    this._lastCurrency = this._boardConfig.currencySymbol;

    this._highlightedTiles = new Set();
    this._highlightColor = new THREE.Color('#38bdf8');
    this._hoveredTileId = null;

    // Camera animation & shake state
    this._camGlide = null;
    this._shake = { intensity: 0, duration: 0, elapsed: 0 };

    // 1. Renderer
    const w = Math.max(1, containerEl.clientWidth || window.innerWidth);
    const h = Math.max(1, containerEl.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    containerEl.appendChild(this.renderer.domElement);

    // 2. Scene & Atmospheric Studio Backdrop
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090d16');
    this.scene.fog = new THREE.FogExp2('#090d16', 0.0115);
    this.scene.environmentIntensity = 0.65;

    // 3. Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.25, 160);
    this.camera.position.copy(DEFAULT_CAM_POS);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_CAM_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.minPolarAngle = Math.PI * 0.10;
    this.controls.minDistance = 10.5;
    this.controls.maxDistance = 38.0;
    this.controls.panSpeed = 0.85;

    // Cancel automatic camera glide if user grabs the camera
    this._onControlsStart = () => {
      this._camGlide = null;
    };
    this.controls.addEventListener('start', this._onControlsStart);

    // 4. Studio Lighting + Async HDRI
    this._setupLighting();
    this._loadHDRI();

    // 5. Tabletop + Raised Board + Recessed Velvet Arena + Coin Pot + Card Stacks
    this._boardRoot = new THREE.Group();
    this.scene.add(this._boardRoot);

    this._mortgagedTex = createMortgagedOverlayTexture();
    this._buildTabletop();
    this._buildBoardBase();
    this._buildKaosPot();
    this._buildDecorativeDecks();
    this._buildTiles();

    // 6. Subsystems: Dice3D, Pieces3D, Effects3D
    this._dice = new Dice3D(ARENA_Y);
    this._boardRoot.add(this._dice.group);

    this._pieces = new Pieces3D((tileId) => {
      const tile = this._boardConfig.tiles[tileId];
      return getTileWorldTransform(tileId, tile?.type || 'property');
    });
    this._boardRoot.add(this._pieces.group);

    this._effects = new Effects3D({
      onShake: (intensity, duration) => this._triggerShake(intensity, duration),
    });
    this._boardRoot.add(this._effects.group);

    // 7. Pointer Raycasting (Hover & Click)
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._downPos = { x: 0, y: 0 };
    this._bindPointerEvents();

    // 8. ResizeObserver
    this._resizeObserver = new ResizeObserver(() => this._handleResize());
    this._resizeObserver.observe(containerEl);

    // 9. Animation loop
    this._clock = new THREE.Clock();
    this._elapsed = 0;
    this._rafId = 0;
    this._animate();
  }

  _setupLighting() {
    // Hemisphere soft studio bounce
    const hemi = new THREE.HemisphereLight('#dbeafe', '#2c1e16', 0.62);
    this.scene.add(hemi);

    // Warm overhead studio key light with crisp shadows
    this._keyLight = new THREE.DirectionalLight('#fff5e6', 2.25);
    this._keyLight.position.set(11, 24, 13);
    this._keyLight.castShadow = true;
    this._keyLight.shadow.mapSize.set(1024, 1024);
    this._keyLight.shadow.camera.near = 6;
    this._keyLight.shadow.camera.far = 55;
    const d = 14.5;
    this._keyLight.shadow.camera.left = -d;
    this._keyLight.shadow.camera.right = d;
    this._keyLight.shadow.camera.top = d;
    this._keyLight.shadow.camera.bottom = -d;
    this._keyLight.shadow.bias = -0.00045;
    this._keyLight.shadow.normalBias = 0.02;
    this.scene.add(this._keyLight);

    // Cool studio rim light for crisp metallic edge highlights
    this._rimLight = new THREE.DirectionalLight('#93c5fd', 0.95);
    this._rimLight.position.set(-16, 12, -14);
    this.scene.add(this._rimLight);

    // Warm subtle center pot accent light
    this._arenaGlow = new THREE.PointLight('#fbbf24', 1.4, 14, 1.6);
    this._arenaGlow.position.set(0, 3.2, -3.5);
    this.scene.add(this._arenaGlow);
  }

  _loadHDRI() {
    // Lightweight procedural studio IBL (zero 16MB float HDRI VRAM / zero network stall)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new RoomEnvironment();
      const envRT = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = envRT.texture;
      this._envRT = envRT;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      // Fallback studio lights already active
    }
  }

  _buildTabletop() {
    // Immediate fallback rich walnut tabletop material
    const woodMat = new THREE.MeshStandardMaterial({
      color: '#5a3d2b',
      roughness: 0.62,
      metalness: 0.05,
    });
    this._woodMat = woodMat;

    const tableGeo = new THREE.BoxGeometry(56, 1.2, 56);
    // Add uv2 for ambient occlusion map
    tableGeo.setAttribute('uv2', new THREE.BufferAttribute(tableGeo.attributes.uv.array, 2));
    const table = new THREE.Mesh(tableGeo, woodMat);
    table.position.y = -0.64;
    table.receiveShadow = true;
    this.scene.add(table);

    // Asynchronously load Patch.gg fine_grained_wood PBR maps
    const texLoader = new THREE.TextureLoader();
    const configure = (tex, isColor = false) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(4, 4);
      tex.anisotropy = 8;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    texLoader.load(WOOD_MAPS.base, (tex) => {
      if (this._disposed) { tex.dispose(); return; }
      woodMat.map = configure(tex, true);
      woodMat.color.set('#8f6f58'); // Rich warm walnut tint preserving wood grain
      woodMat.needsUpdate = true;
    }, undefined, () => {});

    texLoader.load(WOOD_MAPS.normal, (tex) => {
      if (this._disposed) { tex.dispose(); return; }
      woodMat.normalMap = configure(tex, false);
      woodMat.normalScale.set(0.65, 0.65);
      woodMat.needsUpdate = true;
    }, undefined, () => {});

    texLoader.load(WOOD_MAPS.roughness, (tex) => {
      if (this._disposed) { tex.dispose(); return; }
      woodMat.roughnessMap = configure(tex, false);
      woodMat.roughness = 0.78;
      woodMat.needsUpdate = true;
    }, undefined, () => {});

    texLoader.load(WOOD_MAPS.ao, (tex) => {
      if (this._disposed) { tex.dispose(); return; }
      woodMat.aoMap = configure(tex, false);
      woodMat.aoMapIntensity = 0.65;
      woodMat.needsUpdate = true;
    }, undefined, () => {});
  }

  _buildBoardBase() {
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: '#131926',
      roughness: 0.42,
      metalness: 0.25,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#d4af37',
      roughness: 0.24,
      metalness: 0.88,
    });

    // Main beveled raised platform (outer 21.4 x 21.4)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.42, 21.4), obsidianMat);
    slab.position.y = 0.15;
    slab.castShadow = true;
    slab.receiveShadow = true;
    this._boardRoot.add(slab);

    // Outer brushed brass border molding (4 sleek bars + 4 decorative corner posts)
    const rimLen = 21.74;
    const rimH = 0.46;
    const rimT = 0.24;
    const rimOffset = 10.75;

    const northRim = new THREE.Mesh(new THREE.BoxGeometry(rimLen, rimH, rimT), brassMat);
    northRim.position.set(0, 0.19, -rimOffset);
    const southRim = northRim.clone();
    southRim.position.z = rimOffset;

    const eastRim = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, rimLen), brassMat);
    eastRim.position.set(rimOffset, 0.19, 0);
    const westRim = eastRim.clone();
    westRim.position.x = -rimOffset;

    [northRim, southRim, eastRim, westRim].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      this._boardRoot.add(m);
    });

    // 4 Corner brass studs
    const cornerGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.52, 16);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(cornerGeo, brassMat);
        cap.position.set(sx * rimOffset, 0.21, sz * rimOffset);
        cap.castShadow = true;
        this._boardRoot.add(cap);
      }
    }

    // Inner brushed brass bezel around the recessed arena (15.56 x 15.56)
    const innerOff = 7.78;
    const innerLen = 15.72;
    const innerN = new THREE.Mesh(new THREE.BoxGeometry(innerLen, 0.16, 0.14), brassMat);
    innerN.position.set(0, 0.34, -innerOff);
    const innerS = innerN.clone();
    innerS.position.z = innerOff;
    const innerE = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, innerLen), brassMat);
    innerE.position.set(innerOff, 0.34, 0);
    const innerW = innerE.clone();
    innerW.position.x = -innerOff;
    this._boardRoot.add(innerN, innerS, innerE, innerW);

    // Recessed velvet arena floor
    this._arenaMatTex = createArenaMatTexture(this._boardConfig.themeName);
    this._arenaMat = new THREE.MeshStandardMaterial({
      map: this._arenaMatTex,
      roughness: 0.82,
      metalness: 0.08,
    });
    const arenaFloor = new THREE.Mesh(new THREE.PlaneGeometry(15.46, 15.46), this._arenaMat);
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = ARENA_Y;
    arenaFloor.receiveShadow = true;
    this._boardRoot.add(arenaFloor);
  }

  _buildKaosPot() {
    this._potGroup = new THREE.Group();
    this._potGroup.position.set(0, ARENA_Y, -3.65);

    const brassMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      metalness: 0.88,
      roughness: 0.22,
    });

    // Raised ornate brass bowl
    const bowlPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.05, 0.0),
      new THREE.Vector2(1.22, 0.14),
      new THREE.Vector2(1.32, 0.30),
      new THREE.Vector2(1.20, 0.32),
      new THREE.Vector2(1.02, 0.12),
      new THREE.Vector2(0.0, 0.10),
    ];
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 28), brassMat);
    bowl.castShadow = true;
    bowl.receiveShadow = true;
    this._potGroup.add(bowl);

    // Pre-allocated pool of 40 golden 3D coins stacked naturally inside the bowl
    const coinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.055, 14);
    const coinMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#b45309',
      emissiveIntensity: 0.24,
      metalness: 0.9,
      roughness: 0.18,
    });
    this._potCoins = [];
    for (let i = 0; i < 40; i++) {
      const coin = new THREE.Mesh(coinGeo, coinMat);
      // Deterministic spiral mound layout
      const layer = Math.floor(i / 8);
      const idxInLayer = i % 8;
      const rad = Math.max(0.05, (0.76 - layer * 0.13) * (0.45 + ((i * 37) % 10) * 0.06));
      const ang = idxInLayer * 0.785 + layer * 0.55;
      coin.position.set(
        Math.cos(ang) * rad,
        0.13 + layer * 0.085 + ((i * 19) % 5) * 0.015,
        Math.sin(ang) * rad
      );
      coin.rotation.set(((i * 13) % 7 - 3) * 0.07, ang, ((i * 17) % 7 - 3) * 0.07);
      coin.castShadow = true;
      coin.visible = false;
      this._potGroup.add(coin);
      this._potCoins.push(coin);
    }

    // Floating crisp pot badge sprite
    this._potBadgeMat = new THREE.SpriteMaterial({
      map: createPotBadgeTexture(0, this._boardConfig.currencySymbol),
      transparent: true,
      depthTest: true,
    });
    this._potBadge = new THREE.Sprite(this._potBadgeMat);
    this._potBadge.position.set(0, 1.15, 0);
    this._potBadge.scale.set(2.9, 0.85, 1);
    this._potBadge.visible = false;
    this._potGroup.add(this._potBadge);

    this._boardRoot.add(this._potGroup);
  }

  _updateKaosPot(potAmount, currencySymbol) {
    const val = Math.max(0, Math.round(Number(potAmount) || 0));
    if (val === this._lastPot && currencySymbol === this._lastCurrency) return;
    this._lastPot = val;
    this._lastCurrency = currencySymbol;

    const visibleCount = val <= 0 ? 0 : Math.min(this._potCoins.length, Math.max(3, Math.ceil(val / 22)));
    this._potCoins.forEach((c, idx) => {
      c.visible = idx < visibleCount;
    });

    this._potBadge.visible = val > 0;
    if (val > 0) {
      if (this._potBadgeMat.map) this._potBadgeMat.map.dispose();
      this._potBadgeMat.map = createPotBadgeTexture(val, currencySymbol);
      this._potBadgeMat.needsUpdate = true;
    }
    this._arenaGlow.intensity = val > 0 ? 1.5 + Math.min(1.6, val / 300) : 0.7;
  }

  _buildDecorativeDecks() {
    // Stylized miniature 3D card stacks sitting on the diagonal arena corners
    const makeDeck = (x, z, rotY, topColor, edgeColor) => {
      const g = new THREE.Group();
      g.position.set(x, ARENA_Y, z);
      g.rotation.y = rotY;

      const edgeMat = new THREE.MeshStandardMaterial({ color: edgeColor, roughness: 0.55 });
      const topMat = new THREE.MeshStandardMaterial({
        color: topColor,
        roughness: 0.35,
        metalness: 0.25,
      });

      for (let i = 0; i < 6; i++) {
        const card = new THREE.Mesh(
          new THREE.BoxGeometry(2.35, 0.04, 1.55),
          i === 5 ? topMat : edgeMat
        );
        card.position.set((i % 2 - 0.5) * 0.02, 0.025 + i * 0.042, ((i + 1) % 2 - 0.5) * 0.02);
        card.rotation.y = (i - 3) * 0.014;
        card.castShadow = true;
        card.receiveShadow = true;
        g.add(card);
      }
      this._boardRoot.add(g);
    };

    makeDeck(-4.45, -4.35, Math.PI / 4, '#14b8a6', '#e2e8f0');
    makeDeck(4.45, 4.35, Math.PI / 4, '#dc2626', '#f1f5f9');
  }

  _buildTiles() {
    // Shared beveled plinth geometry
    const half = TILE_SIZE * 0.5 - 0.04;
    const shape = new THREE.Shape();
    shape.moveTo(-half, -half);
    shape.lineTo(half, -half);
    shape.lineTo(half, half);
    shape.lineTo(-half, half);
    shape.closePath();

    const plinthGeo = new THREE.ExtrudeGeometry(shape, {
      depth: TILE_HEIGHT - 0.03,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.035,
      bevelSegments: 2,
    });
    plinthGeo.rotateX(-Math.PI / 2);

    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.45,
      metalness: 0.28,
    });

    const topPlaneGeo = new THREE.PlaneGeometry(TILE_SIZE - 0.08, TILE_SIZE - 0.08);
    topPlaneGeo.rotateX(-Math.PI / 2);

    const mortgageGeo = new THREE.PlaneGeometry(TILE_SIZE - 0.06, TILE_SIZE - 0.06);
    mortgageGeo.rotateX(-Math.PI / 2);

    const stripGeo = new THREE.BoxGeometry(TILE_SIZE - 0.14, 0.048, 0.11);

    // Selection/hover border frame geometry (4 thin bars)
    const createFrame = (color, opacity = 0.9) => {
      const fg = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity });
      const s = TILE_SIZE - 0.04;
      const t = 0.075;
      const h = 0.045;
      const bN = new THREE.Mesh(new THREE.BoxGeometry(s, h, t), mat);
      bN.position.set(0, TILE_HEIGHT + 0.025, -s * 0.5);
      const bS = bN.clone();
      bS.position.z = s * 0.5;
      const bE = new THREE.Mesh(new THREE.BoxGeometry(t, h, s), mat);
      bE.position.set(s * 0.5, TILE_HEIGHT + 0.025, 0);
      const bW = bE.clone();
      bW.position.x = -s * 0.5;
      fg.add(bN, bS, bE, bW);
      fg.userData.mat = mat;
      fg.visible = false;
      return fg;
    };

    for (let id = 0; id < 32; id++) {
      const tile = this._boardConfig.tiles[id];
      const tr = getTileWorldTransform(id, tile.type);

      const group = new THREE.Group();
      group.position.set(tr.pos.x, BOARD_TOP_Y, tr.pos.z);
      group.rotation.y = tr.rotY;

      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      plinth.userData.tileId = id;
      group.add(plinth);

      const tex = createTileTexture(tile, this._boardConfig.currencySymbol);
      const topMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.42,
        metalness: 0.05,
      });
      const topMesh = new THREE.Mesh(topPlaneGeo, topMat);
      topMesh.position.y = TILE_HEIGHT + 0.004;
      topMesh.receiveShadow = true;
      topMesh.userData.tileId = id;
      group.add(topMesh);

      // Ownership glow strip along the inner edge (-Z local) + full colored border frame & translucent wash
      const ownerStripMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#ffffff',
        emissiveIntensity: 0.78,
        roughness: 0.22,
        metalness: 0.25,
      });
      const ownerStrip = new THREE.Mesh(stripGeo, ownerStripMat);
      ownerStrip.position.set(0, TILE_HEIGHT + 0.024, -(TILE_SIZE * 0.5 - 0.06));
      ownerStrip.visible = false;
      group.add(ownerStrip);

      const ownerFrame = createFrame('#ffffff', 0.92);
      ownerFrame.visible = false;
      group.add(ownerFrame);

      const ownerWashMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      const ownerWash = new THREE.Mesh(mortgageGeo, ownerWashMat);
      ownerWash.position.y = TILE_HEIGHT + 0.008;
      ownerWash.visible = false;
      group.add(ownerWash);

      // Mortgaged overlay
      const mortgageMat = new THREE.MeshBasicMaterial({
        map: this._mortgagedTex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const mortgagePlate = new THREE.Mesh(mortgageGeo, mortgageMat);
      mortgagePlate.position.y = TILE_HEIGHT + 0.012;
      mortgagePlate.visible = false;
      group.add(mortgagePlate);

      // Hover frame & target highlight frame
      const hoverFrame = createFrame('#fef08a', 0.82);
      const selectFrame = createFrame('#38bdf8', 0.95);
      group.add(hoverFrame, selectFrame);

      this._boardRoot.add(group);
      this._tileClickMeshes.push(topMesh, plinth);
      this._tileSignatures[id] = this._tileSig(tile, this._boardConfig.currencySymbol);
      this._tileRecords.push({
        id,
        group,
        topMat,
        ownerStrip,
        ownerStripMat,
        ownerFrame,
        ownerWash,
        ownerWashMat,
        mortgagePlate,
        hoverFrame,
        selectFrame,
      });
    }
  }

  _tileSig(tile, currency) {
    return `${tile.type}|${tile.name}|${tile.subtitle}|${tile.price}|${tile.group}|${currency}`;
  }

  _bindPointerEvents() {
    const dom = this.renderer.domElement;

    this._onPointerDown = (e) => {
      this._downPos.x = e.clientX;
      this._downPos.y = e.clientY;
    };

    this._onPointerMove = (e) => {
      const tid = this._pickTile(e);
      if (tid !== this._hoveredTileId) {
        if (this._hoveredTileId !== null) {
          this._tileRecords[this._hoveredTileId].hoverFrame.visible = false;
        }
        this._hoveredTileId = tid;
        if (tid !== null) {
          this._tileRecords[tid].hoverFrame.visible = true;
          dom.style.cursor = 'pointer';
        } else {
          dom.style.cursor = 'grab';
        }
      }
    };

    this._onPointerUp = (e) => {
      const dx = e.clientX - this._downPos.x;
      const dy = e.clientY - this._downPos.y;
      // Only fire click if user did not drag the orbit camera
      if (dx * dx + dy * dy > 36) return;
      const tid = this._pickTile(e);
      if (tid !== null) {
        this._onTileClick(tid);
      }
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
  }

  _pickTile(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this._pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._pointer, this.camera);
    const hits = this._raycaster.intersectObjects(this._tileClickMeshes, false);
    if (hits.length > 0 && typeof hits[0].object.userData.tileId === 'number') {
      return hits[0].object.userData.tileId;
    }
    return null;
  }

  _handleResize() {
    if (this._disposed) return;
    const w = Math.max(1, this._container.clientWidth);
    const h = Math.max(1, this._container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _triggerShake(intensity = 0.4, duration = 0.5) {
    this._shake.intensity = Math.max(this._shake.intensity, intensity);
    this._shake.duration = Math.max(this._shake.duration, duration);
    this._shake.elapsed = 0;
  }

  // --- Public API ---

  syncState(state) {
    if (this._disposed || !state) return;

    // 1. Live board config sync (supports Lobby customizer edits!)
    const cfg = state.boardConfig && Array.isArray(state.boardConfig.tiles) && state.boardConfig.tiles.length === 32
      ? state.boardConfig
      : this._boardConfig;
    this._boardConfig = cfg;

    const currency = cfg.currencySymbol || '₺K';
    for (let id = 0; id < 32; id++) {
      const tile = cfg.tiles[id];
      const sig = this._tileSig(tile, currency);
      if (sig !== this._tileSignatures[id]) {
        this._tileSignatures[id] = sig;
        const rec = this._tileRecords[id];
        if (rec.topMat.map) rec.topMat.map.dispose();
        rec.topMat.map = createTileTexture(tile, currency);
        rec.topMat.needsUpdate = true;
      }
    }

    if (cfg.themeName && cfg.themeName !== this._lastThemeName) {
      this._lastThemeName = cfg.themeName;
      if (this._arenaMatTex) this._arenaMatTex.dispose();
      this._arenaMatTex = createArenaMatTexture(cfg.themeName);
      this._arenaMat.map = this._arenaMatTex;
      this._arenaMat.needsUpdate = true;
    }

    // 2. Players lookup
    const players = Array.isArray(state.players) ? state.players : [];
    const playersById = new Map(players.map((p) => [p.id, p]));
    const activePlayerId =
      state.currentPlayerId ||
      (typeof state.turnIndex === 'number' && players[state.turnIndex]?.id) ||
      null;

    // 3. Tile runtime state (ownership strips, mortgage overlay, buildings, status props)
    const tileRuntimes = extractTileRuntimes(state, cfg);
    const tileBuildingsMap = new Map();

    for (const rt of tileRuntimes) {
      const rec = this._tileRecords[rt.tileId];
      if (!rec) continue;
      if (rt.level > 0) tileBuildingsMap.set(rt.tileId, rt.level);

      const owner = rt.ownerId ? playersById.get(rt.ownerId) : null;
      const comp = rt.companyId ? (state.companies || []).find((c) => c.id === rt.companyId) : null;
      if (comp || owner) {
        const col = comp?.color || owner?.color || '#facc15';
        rec.ownerStrip.visible = true;
        rec.ownerStripMat.color.set(col);
        rec.ownerStripMat.emissive.set(col);
        rec.ownerFrame.visible = true;
        if (rec.ownerFrame.userData?.mat) rec.ownerFrame.userData.mat.color.set(col);
        rec.ownerWash.visible = true;
        rec.ownerWashMat.color.set(col);
      } else {
        rec.ownerStrip.visible = false;
        rec.ownerFrame.visible = false;
        rec.ownerWash.visible = false;
      }

      rec.mortgagePlate.visible = Boolean(rt.mortgaged);
    }

    this._pieces.syncBuildings(tileRuntimes, playersById);
    this._pieces.syncTileStatusProps(tileRuntimes, playersById);
    this._pieces.syncPlayers(players, activePlayerId, tileBuildingsMap);
    this._pieces.syncTaxCollector(state.taxCollector);

    // 4. Live Kaos Pot coin pile
    this._updateKaosPot(state.pot ?? 0, currency);

    // 4b. Alt-Victory Threat golden highlight when no manual perk targeting is active
    if (this._highlightedTiles.size === 0) {
      const threatIds = new Set(state.victoryThreat?.tileIds || []);
      for (const rec of this._tileRecords) {
        const isThreat = threatIds.has(rec.id);
        rec.selectFrame.visible = isThreat;
        if (isThreat && rec.selectFrame.userData?.mat) {
          rec.selectFrame.userData.mat.color.set('#facc15');
        }
      }
    }

    // 5. Subtle global chaos atmosphere lighting shift
    const chaosList = Array.isArray(state.activeChaos)
      ? state.activeChaos
      : state.activeChaos ? [state.activeChaos] : [];
    const hasChaos = (id) => chaosList.some((c) => c && c.id === id && (c.turnsLeft === undefined || c.turnsLeft > 0));
    if (hasChaos('inflation_shock')) {
      this._rimLight.color.set('#fb923c');
      this._rimLight.intensity = 1.35;
    } else if (hasChaos('festival_freeze')) {
      this._rimLight.color.set('#f472b6');
      this._rimLight.intensity = 1.25;
    } else {
      this._rimLight.color.set('#93c5fd');
      this._rimLight.intensity = 0.95;
    }
  }

  handleGameEvent(evt, state) {
    if (this._disposed || !evt) return;

    const type = String(evt.type || '').toLowerCase();
    const vfx = String(evt.vfx || evt.card?.vfx || '').toLowerCase();

    // Helper: resolve world position from tileId or playerId
    const resolvePos = (tileId, playerId) => {
      if (typeof tileId === 'number' && tileId >= 0 && tileId < 32) {
        return getTileWorldTransform(tileId).pos.clone();
      }
      if (playerId) {
        const pPos = this._pieces.getPlayerWorldPos(playerId);
        if (pPos) return pPos;
        const p = state?.players?.find((x) => x.id === playerId);
        if (p && typeof p.position === 'number') {
          return getTileWorldTransform(p.position).pos.clone();
        }
      }
      return new THREE.Vector3(0, TILE_SURFACE_Y, 0);
    };

    const primaryTile = evt.targetTileId ?? evt.toTileId ?? evt.toTile ?? evt.tileId;
    const primaryPlayer = evt.targetPlayerId ?? evt.playerId;
    const pos = resolvePos(primaryTile, primaryPlayer);

    // 1. Dice Roll
    const diceArr = Array.isArray(evt.dice) ? evt.dice : (evt.d1 && evt.d2 ? [evt.d1, evt.d2] : null);
    if (type === 'dice_rolled' || type === 'roll' || (diceArr && diceArr.length >= 2)) {
      const isLoaded = Boolean(evt.loadedDiceUsed || evt.isLoaded || evt.loaded || evt.loadedDice);
      this._dice.roll(diceArr ? diceArr[0] : 1, diceArr ? diceArr[1] : 1, isLoaded);
      if (isLoaded) {
        this._effects.playSparkle(new THREE.Vector3(0, ARENA_Y + 0.6, 0.5), '#facc15');
      }
      return;
    }

    // 2. Hostile takeover / Betrayal / Crisis VFX
    if (type === 'hostile_takeover' || vfx === 'takeover') {
      this._effects.playConfetti(pos);
      this._effects.playSealStamp(pos);
      this._triggerShake(0.28, 0.35);
      return;
    }
    if (type === 'betrayal' || vfx === 'betrayal') {
      this._triggerShake(0.42, 0.45);
      this._effects.playDemolition(pos);
      return;
    }
    if (type === 'economic_crisis') {
      this._triggerShake(0.35, 0.55);
      return;
    }

    // 2b. Teleport pawn animation hints
    if (type === 'teleport' || vfx === 'ufo' || vfx === 'teleport' || evt.cardId === 'ufo_teleport' || evt.cardId === 'secret_tunnel') {
      if (evt.playerId && typeof primaryTile === 'number') {
        this._pieces.triggerTeleport(evt.playerId, primaryTile);
      }
    }

    // 3. Special multi-effect events from gameEngine
    if (type === 'rent_paid') {
      if (evt.shieldUsed) {
        this._effects.playShield(resolvePos(evt.tileId, evt.fromPlayerId));
      }
      if (evt.wiretapPlayerId) {
        const fromP = resolvePos(evt.tileId, evt.toPlayerId);
        const toP = resolvePos(null, evt.wiretapPlayerId);
        this._effects.playWireZap(fromP, toP);
      }
      this._effects.playGoldRain(resolvePos(evt.tileId, evt.toPlayerId));
      soundFX.playCash();
      return;
    }

    if (type === 'building_changed') {
      if (evt.action === 'demolish') {
        this._effects.playDemolition(pos);
      } else {
        this._effects.playSparkle(pos, '#facc15');
      }
      return;
    }

    // 4. VFX Dispatch (cards.js vfx tags + semantic event types)
    if (vfx === 'ufo') {
      this._effects.playUfoBeam(pos);
    } else if (vfx === 'gold_rain' || type === 'gold_rain' || type === 'pot_win' || type === 'pass_go') {
      this._effects.playGoldRain(pos);
    } else if (vfx === 'demolition') {
      this._effects.playDemolition(pos);
    } else if (vfx === 'earthquake') {
      this._effects.playEarthquake();
    } else if (vfx === 'confetti') {
      this._effects.playConfetti(pos);
    } else if (vfx === 'seal') {
      this._effects.playSealStamp(pos);
    } else if (vfx === 'wire_zap' || type === 'wiretap_payout') {
      const fromPos = resolvePos(evt.fromTileId ?? evt.fromTile ?? evt.tileId, evt.fromPlayerId ?? evt.playerId);
      const toPos = resolvePos(evt.toTileId ?? evt.toTile ?? evt.targetTileId, evt.toPlayerId ?? evt.targetPlayerId);
      this._effects.playWireZap(fromPos, toPos);
    } else if (vfx === 'shield' || type === 'shield_blocked') {
      this._effects.playShield(pos);
    } else if (vfx === 'sparkle' || vfx === 'build_pop' || vfx === 'reflect') {
      this._effects.playSparkle(pos, vfx === 'reflect' ? '#c084fc' : '#facc15');
    } else if (vfx === 'teleport') {
      this._effects.playSparkle(pos, '#38bdf8');
    } else if (vfx === 'coin_loss' || vfx === 'anvil' || vfx === 'reverse' || vfx === 'taxman' || vfx === 'jail') {
      this._effects.playSparkle(pos, '#ef4444');
    } else if (vfx === 'coin_steal') {
      this._effects.playGoldRain(pos);
    } else if (vfx === 'inflation') {
      this._triggerShake(0.28, 0.45);
    } else {
      // Fallback by semantic event type when no explicit card vfx tag
      switch (type) {
        case 'buy':
        case 'property_bought':
        case 'auction_won':
          this._effects.playSparkle(pos, '#22c55e');
          break;
        case 'build':
        case 'house_built':
          this._effects.playSparkle(pos, '#facc15');
          break;
        case 'rent':
        case 'cash':
        case 'money_transfer':
        case 'trade_accepted':
          this._effects.playGoldRain(pos);
          break;
        case 'perk':
        case 'perk_drawn':
        case 'perk_used':
          this._effects.playSparkle(pos, '#2dd4bf');
          break;
        case 'penalty':
        case 'penalty_drawn':
        case 'jail':
        case 'goto_jail':
        case 'tax_collector':
          this._effects.playSparkle(pos, '#ef4444');
          break;
        case 'chaos':
        case 'chaos_event':
          this._effects.playEarthquake();
          break;
        case 'win':
        case 'game_over':
          this._effects.playConfetti(new THREE.Vector3(0, TILE_SURFACE_Y + 0.5, 0));
          this._effects.playGoldRain(pos);
          break;
        default:
          break;
      }
    }
  }

  setHighlightTiles(tileIds = [], colorHex = '#38bdf8') {
    this._highlightedTiles.clear();
    this._highlightColor.set(colorHex || '#38bdf8');
    const arr = Array.isArray(tileIds) ? tileIds : [];
    for (const id of arr) {
      if (typeof id === 'number' && id >= 0 && id < 32) {
        this._highlightedTiles.add(id);
      }
    }
    for (const rec of this._tileRecords) {
      const on = this._highlightedTiles.has(rec.id);
      rec.selectFrame.visible = on;
      if (on) {
        rec.selectFrame.userData.mat.color.copy(this._highlightColor);
      }
    }
  }

  resetCamera() {
    this._startCameraGlide(DEFAULT_CAM_POS, DEFAULT_CAM_TARGET, 0.72);
  }

  focusTile(tileId) {
    if (typeof tileId !== 'number' || tileId < 0 || tileId >= 32) return;
    const tr = getTileWorldTransform(tileId);
    // Position camera slightly outside the tile looking cleanly down at it
    const radial = new THREE.Vector3(tr.pos.x, 0, tr.pos.z);
    if (radial.lengthSq() < 0.01) radial.set(0, 0, 1);
    radial.normalize();
    const camPos = new THREE.Vector3(
      tr.pos.x + radial.x * 7.2,
      8.8,
      tr.pos.z + radial.z * 7.2
    );
    const camTarget = new THREE.Vector3(tr.pos.x, TILE_SURFACE_Y + 0.2, tr.pos.z);
    this._startCameraGlide(camPos, camTarget, 0.65);
  }

  _startCameraGlide(toPos, toTarget, duration = 0.68) {
    this._camGlide = {
      fromPos: this.camera.position.clone(),
      toPos: toPos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: toTarget.clone(),
      elapsed: 0,
      duration,
    };
  }

  _animate = () => {
    if (this._disposed) return;
    this._rafId = requestAnimationFrame(this._animate);

    if (document.hidden) {
      this._clock.getDelta();
      return;
    }

    const dt = Math.min(0.05, this._clock.getDelta());
    this._elapsed += dt;

    // 1. Smooth camera glide
    if (this._camGlide) {
      this._camGlide.elapsed += dt;
      const t = Math.min(1, this._camGlide.elapsed / this._camGlide.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this._camGlide.fromPos, this._camGlide.toPos, ease);
      this.controls.target.lerpVectors(this._camGlide.fromTarget, this._camGlide.toTarget, ease);
      if (t >= 1) this._camGlide = null;
    }

    this.controls.update();

    // 2. Earthquake / Demolition board shake
    if (this._shake.duration > 0) {
      this._shake.elapsed += dt;
      if (this._shake.elapsed < this._shake.duration) {
        const decay = 1 - this._shake.elapsed / this._shake.duration;
        const mag = this._shake.intensity * decay * decay;
        this._boardRoot.position.set(
          (Math.random() - 0.5) * mag,
          (Math.random() - 0.5) * mag * 0.45,
          (Math.random() - 0.5) * mag
        );
      } else {
        this._boardRoot.position.set(0, 0, 0);
        this._shake.duration = 0;
        this._shake.intensity = 0;
      }
    }

    // 3. Pulsing selection frames
    if (this._highlightedTiles.size > 0) {
      const pulseOpacity = 0.58 + Math.sin(this._elapsed * 6.5) * 0.36;
      const pulseY = 0.012 + Math.sin(this._elapsed * 6.5) * 0.015;
      for (const id of this._highlightedTiles) {
        const rec = this._tileRecords[id];
        if (!rec) continue;
        rec.selectFrame.userData.mat.opacity = pulseOpacity;
        rec.selectFrame.position.y = pulseY;
      }
    }

    // 4. Pot badge gentle bob
    if (this._potBadge.visible) {
      this._potBadge.position.y = 1.12 + Math.sin(this._elapsed * 2.6) * 0.08;
    }

    // 5. Update 3D subsystems
    this._dice.update(dt);
    this._pieces.update(dt);
    this._effects.update(dt);

    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    cancelAnimationFrame(this._rafId);

    this._resizeObserver.disconnect();
    this.controls.removeEventListener('start', this._onControlsStart);
    this.controls.dispose();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerup', this._onPointerUp);

    this._dice.dispose();
    this._pieces.dispose();
    this._effects.dispose();

    if (this._arenaMatTex) this._arenaMatTex.dispose();
    if (this._mortgagedTex) this._mortgagedTex.dispose();
    if (this._envRT) this._envRT.dispose();

    this.scene.traverse((obj) => {
      if (obj.isMesh || obj.isSprite) {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            if (m.normalMap) m.normalMap.dispose();
            if (m.roughnessMap) m.roughnessMap.dispose();
            if (m.aoMap) m.aoMap.dispose();
            m.dispose();
          });
        }
      }
    });

    this.renderer.dispose();
    if (dom.parentNode === this._container) {
      this._container.removeChild(dom);
    }
  }
}
