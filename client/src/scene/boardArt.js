import { COLOR_GROUPS } from '../../../shared/boardConfig.js';

export function roundedRect(ctx, x, y, width, height, radius) {
  if (ctx.roundRect) ctx.roundRect(x, y, width, height, radius);
  else ctx.rect(x, y, width, height);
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
    roundedRect(ctx, -r * 0.56, -r * 0.62, r * 1.12, r * 1.05, 16);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Windshield
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    roundedRect(ctx, -r * 0.42, -r * 0.44, r * 0.84, r * 0.42, 8);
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

export function createTileCanvas(tile, currencySymbol = '₺', compact = false) {
  const size = 512;
  const outSize = compact ? 144 : 256;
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
    ctx.font = compact ? '800 84px system-ui, sans-serif' : '800 44px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, tile.name, size / 2, compact ? 257 : 232, size - 48, compact ? 80 : 48, 2);

    // Subtitle
    ctx.fillStyle = '#475569';
    ctx.font = '600 26px system-ui, -apple-system, Segoe UI, sans-serif';
    if (!compact) ctx.fillText(tile.subtitle || '', size / 2, 336, size - 56);

    // Price pill at bottom
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    if (compact) roundedRect(ctx, 64, 370, size - 128, 110, 22);
    else roundedRect(ctx, 96, 392, size - 192, 74, 18);
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = compact ? '800 72px system-ui, sans-serif' : '800 38px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(`${tile.price} ${currencySymbol}`, size / 2, 431, compact ? size - 146 : size - 210);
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

    drawVectorIcon(ctx, 'transit', size / 2, compact ? 119 : 154, compact ? 75 : 86);

    ctx.fillStyle = '#f8fafc';
    ctx.font = compact ? '800 84px system-ui, sans-serif' : '800 44px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, tile.name, size / 2, compact ? 281 : 294, size - 56, compact ? 77 : 46, 2);

    ctx.fillStyle = '#38bdf8';
    ctx.font = compact ? '800 72px system-ui, sans-serif' : '800 38px system-ui, -apple-system, Segoe UI, sans-serif';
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
    ctx.font = compact ? '900 62px system-ui, sans-serif' : '900 42px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, tile.name, size / 2, compact ? 348 : 326, size - 58, compact ? 64 : 46, 2);

    ctx.fillStyle = pal.sub;
    ctx.font = '700 28px system-ui, -apple-system, Segoe UI, sans-serif';
    if (!compact) ctx.fillText(tile.subtitle || '', size / 2, 434, size - 56);
  }

  return canvas;
}

export function createArenaCanvas(themeName = 'Kaos Şehri') {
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

  return canvas;
}
