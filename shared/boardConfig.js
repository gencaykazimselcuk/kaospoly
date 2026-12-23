// Customizable board configuration for KaosPoly (32-tile 9x9 perimeter tabletop)
// Default: İstanbul elit semtleri — en ucuz Pendik, en pahalı Bornova!
// Economy v2: 1000₺ start, 50₺ pass-GO, 4x base rents, [1, 2, 3, 5, 8] building multipliers, +30% full color group

import { createDefaultRulesConfig, sanitizeRulesConfig } from './rulesConfig.js';

export const SLOGAN = 'DOST GİRİLİR, ALACAKLI ÇIKILIR.';

export const RENT_MULTIPLIERS = [1, 2, 3, 5, 8]; // Arsa, Gecekondu, Apartman, Rezidans, Gökdelen
export const COLOR_GROUP_BONUS = 1.3; // +30% rent for owning full color group

export const COLOR_GROUPS = {
  amber:   { label: 'Anadolu Giriş',  hex: '#d97706' },
  cyan:    { label: 'Sahil Hattı',    hex: '#06b6d4' },
  magenta: { label: 'Kültür & Moda',  hex: '#db2777' },
  orange:  { label: 'Merkez & Plaza', hex: '#ea580c' },
  crimson: { label: 'Boğaz Hattı',    hex: '#dc2626' },
  emerald: { label: 'Lüks Semtler',   hex: '#10b981' },
  indigo:  { label: 'Yalılar',        hex: '#6366f1' },
  gold:    { label: 'Zirve',          hex: '#eab308' },
  transit: { label: 'Ulaşım',         hex: '#64748b' },
};

export const MAX_PLAYERS = 8;
export const MIN_PLAYERS = 2;

export const PAWN_STYLES = [
  { id: 'crown',   label: 'Kraliyet Tacı' },
  { id: 'rocket',  label: 'Roket' },
  { id: 'tower',   label: 'Kule' },
  { id: 'duck',    label: 'Kaos Ördeği' },
  { id: 'gem',     label: 'Elmas' },
  { id: 'ufo',     label: 'Uçan Daire' },
  { id: 'knight',  label: 'Şövalye' },
  { id: 'robot',   label: 'Mega Bot' },
];

export const PLAYER_COLORS = [
  '#f43f5e', // Rose
  '#38bdf8', // Sky
  '#22c55e', // Emerald
  '#facc15', // Yellow
  '#c084fc', // Purple
  '#fb923c', // Orange
  '#14b8a6', // Teal
  '#ec4899', // Hot Pink
];

export const EMOTES = [
  { id: 'yeter',   emoji: '🤬', text: 'LAN YETER BE!' },
  { id: 'battin',  emoji: '💀', text: 'BATTIN AQ' },
  { id: 'ode',     emoji: '💸', text: 'ÖDE LAN KİRAYI' },
  { id: 'nah',     emoji: '🖕', text: 'NAH ALIRSIN' },
  { id: 'agla',    emoji: '🤡', text: 'AĞLA!' },
  { id: 'yandin',  emoji: '🔥', text: 'YANDIN KOÇUM' },
  { id: 'ez',      emoji: '😂', text: 'EZ GG' },
  { id: 'acima',   emoji: '🙏', text: 'ACIMA LAN' },
];

export const SIDE_NAMES = [
  'Güney Yakası (Pendik–Bostancı)',
  'Batı Yakası (Kadıköy–Beşiktaş)',
  'Kuzey Yakası (Karaköy–Etiler)',
  'Doğu Yakası (Arnavutköy–Bornova)',
];

export function createDefaultBoardConfig() {
  return {
    themeName: 'İstanbul × Bornova',
    currencySymbol: '₺',
    buildingNames: ['Gecekondu', 'Apartman', 'Rezidans', 'Gökdelen'],
    startMoney: 1000,
    passGoBonus: 50,
    jailBail: 75,
    rules: createDefaultRulesConfig('chaos'),
    tiles: [
      { id: 0,  type: 'start',       name: 'BAŞLANGIÇ',      subtitle: '+50₺ Maaş',        group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 1,  type: 'property',    name: 'Pendik',         subtitle: 'En Ucuz Semt',     group: 'amber',   price: 100, baseRent: 56,  buildCost: 60 },
      { id: 2,  type: 'reward',      name: 'Ödül Kasası',    subtitle: 'Gizli Kart Çek',   group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 3,  type: 'property',    name: 'Kartal',         subtitle: 'Sahil Girişi',     group: 'amber',   price: 120, baseRent: 64,  buildCost: 60 },
      { id: 4,  type: 'penalty',     name: 'Absürt Ceza',    subtitle: 'Başına İş Aç',     group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 5,  type: 'property',    name: 'Metrobüs',       subtitle: 'Ulaşım Hattı',     group: 'transit', price: 200, baseRent: 100, buildCost: 0 },
      { id: 6,  type: 'property',    name: 'Maltepe',        subtitle: 'Sahil Parkı',      group: 'cyan',    price: 140, baseRent: 72,  buildCost: 80 },
      { id: 7,  type: 'property',    name: 'Bostancı',       subtitle: 'İskele Meydanı',   group: 'cyan',    price: 160, baseRent: 80,  buildCost: 80 },

      { id: 8,  type: 'jail',        name: 'KARANTİNA',      subtitle: 'Ziyaret / Bekle',  group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 9,  type: 'property',    name: 'Kadıköy',        subtitle: 'Moda Sahil',       group: 'magenta', price: 180, baseRent: 96,  buildCost: 100 },
      { id: 10, type: 'chaos',       name: 'Kaos Çarkı',     subtitle: 'Herkes Etkilenir', group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 11, type: 'property',    name: 'Bağdat Cad.',    subtitle: 'Suadiye Hattı',    group: 'magenta', price: 200, baseRent: 104, buildCost: 100 },
      { id: 12, type: 'property',    name: 'Cihangir',       subtitle: 'Kedi Sokağı',      group: 'magenta', price: 220, baseRent: 112, buildCost: 100 },
      { id: 13, type: 'property',    name: 'Marmaray',       subtitle: 'Ulaşım Hattı',     group: 'transit', price: 200, baseRent: 100, buildCost: 0 },
      { id: 14, type: 'property',    name: 'Beşiktaş',       subtitle: 'Çarşı & Sahil',    group: 'orange',  price: 240, baseRent: 128, buildCost: 120 },
      { id: 15, type: 'reward',      name: 'Ödül Kasası',    subtitle: 'Gizli Kart Çek',   group: null,      price: 0,   baseRent: 0,   buildCost: 0 },

      { id: 16, type: 'freeparking', name: 'KAOS MEYDANI',   subtitle: 'Potu Topla!',      group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 17, type: 'property',    name: 'Karaköy',        subtitle: 'Galata Limanı',    group: 'orange',  price: 260, baseRent: 136, buildCost: 120 },
      { id: 18, type: 'property',    name: 'Levent',         subtitle: 'Plaza Hattı',      group: 'crimson', price: 280, baseRent: 152, buildCost: 140 },
      { id: 19, type: 'penalty',     name: 'Absürt Ceza',    subtitle: 'Başına İş Aç',     group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 20, type: 'property',    name: 'Maslak',         subtitle: 'Gökdelenler',      group: 'crimson', price: 300, baseRent: 160, buildCost: 140 },
      { id: 21, type: 'property',    name: 'Boğaz Vapuru',   subtitle: 'Ulaşım Hattı',     group: 'transit', price: 200, baseRent: 100, buildCost: 0 },
      { id: 22, type: 'property',    name: 'Nişantaşı',      subtitle: 'Abdi İpekçi',      group: 'emerald', price: 320, baseRent: 176, buildCost: 160 },
      { id: 23, type: 'property',    name: 'Etiler',         subtitle: 'Nispetiye Cad.',   group: 'emerald', price: 340, baseRent: 184, buildCost: 160 },

      { id: 24, type: 'gotojail',    name: 'MALİYE BASKINI', subtitle: 'Kaçış Yok!',       group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 25, type: 'property',    name: 'Arnavutköy',     subtitle: 'Boğaz Yalısı',     group: 'indigo',  price: 360, baseRent: 200, buildCost: 180 },
      { id: 26, type: 'reward',      name: 'Ödül Kasası',    subtitle: 'Gizli Kart Çek',   group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 27, type: 'property',    name: 'Bebek',          subtitle: 'Sahil Koyu',       group: 'indigo',  price: 390, baseRent: 224, buildCost: 180 },
      { id: 28, type: 'chaos',       name: 'Kaos Çarkı',     subtitle: 'Herkes Etkilenir', group: null,      price: 0,   baseRent: 0,   buildCost: 0 },
      { id: 29, type: 'property',    name: 'İGA Havalimanı', subtitle: 'Ulaşım Hattı',     group: 'transit', price: 200, baseRent: 100, buildCost: 0 },
      { id: 30, type: 'property',    name: 'Kuruçeşme',      subtitle: 'Elit Yalılar',     group: 'gold',    price: 440, baseRent: 256, buildCost: 200 },
      { id: 31, type: 'property',    name: 'Bornova',        subtitle: 'Zirve (En Pahalı)', group: 'gold',   price: 500, baseRent: 304, buildCost: 220 },
    ],
  };
}

export function sanitizeBoardConfig(raw) {
  const base = createDefaultBoardConfig();
  if (!raw || typeof raw !== 'object') return base;

  const cleanStr = (v, fallback, maxLen = 28) => {
    if (typeof v !== 'string') return fallback;
    const trimmed = v.trim();
    return trimmed ? trimmed.slice(0, maxLen) : fallback;
  };
  const cleanInt = (v, fallback, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };

  base.themeName = cleanStr(raw.themeName, base.themeName, 36);
  base.currencySymbol = cleanStr(raw.currencySymbol, base.currencySymbol, 6);
  base.rules = sanitizeRulesConfig(raw.rules || {});
  base.startMoney = cleanInt(raw.startMoney ?? base.rules.startMoney, base.startMoney, 500, 10000);
  base.passGoBonus = cleanInt(raw.passGoBonus ?? base.rules.passGoBonus, base.passGoBonus, 0, 2000);
  base.jailBail = cleanInt(raw.jailBail, base.jailBail, 20, 500);
  // Keep rules synced with top-level startMoney / passGoBonus
  base.rules.startMoney = base.startMoney;
  base.rules.passGoBonus = base.passGoBonus;

  if (Array.isArray(raw.buildingNames) && raw.buildingNames.length === 4) {
    base.buildingNames = raw.buildingNames.map((n, i) => cleanStr(n, base.buildingNames[i], 20));
  }

  if (Array.isArray(raw.tiles) && raw.tiles.length === 32) {
    base.tiles = base.tiles.map((defTile, idx) => {
      const incoming = raw.tiles[idx];
      if (!incoming || typeof incoming !== 'object') return defTile;
      return {
        ...defTile,
        name: cleanStr(incoming.name, defTile.name, 22),
        subtitle: cleanStr(incoming.subtitle, defTile.subtitle, 24),
        price: defTile.type === 'property' ? cleanInt(incoming.price, defTile.price, 40, 3000) : 0,
        baseRent: defTile.type === 'property' ? cleanInt(incoming.baseRent, defTile.baseRent, 10, 1200) : 0,
        buildCost: defTile.type === 'property' && defTile.group !== 'transit'
          ? cleanInt(incoming.buildCost, defTile.buildCost, 20, 1000)
          : 0,
      };
    });
  }

  return base;
}

export function getTileGridCoords(tileId) {
  const id = ((tileId % 32) + 32) % 32;
  if (id <= 8)  return { row: 8, col: 8 - id, side: 0 };
  if (id <= 16) return { row: 8 - (id - 8), col: 0, side: 1 };
  if (id <= 24) return { row: 0, col: id - 16, side: 2 };
  return { row: id - 24, col: 8, side: 3 };
}

export function getSidePropertyIds(boardConfig, sideIndex) {
  return boardConfig.tiles
    .filter((t) => t.type === 'property' && getTileGridCoords(t.id).side === sideIndex)
    .map((t) => t.id);
}

export function getTransitTileIds(boardConfig) {
  return boardConfig.tiles
    .filter((t) => t.type === 'property' && t.group === 'transit')
    .map((t) => t.id);
}

export function getBuildableColorGroups() {
  return Object.keys(COLOR_GROUPS).filter((g) => g !== 'transit');
}
