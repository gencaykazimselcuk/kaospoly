// Configurable room rules & 4 ready-to-play game mode presets for KAOSPOLY 3D
// Slogan: "DOST GİRİLİR, ALACAKLI ÇIKILIR."

export const GAME_MODES = {
  chaos: {
    id: 'chaos',
    name: 'KAOS (Önerilen)',
    emoji: '🔥',
    description: 'Tüm yeni mekanikler aktif: Blöf, ihanet, zorla el koyma, gizli ihale, şirketler ve ödül avı!',
    rules: {
      startMoney: 1000,
      passGoBonus: 50,
      rentMultiplier: 1.0,
      economicCrisis: true,
      suddenDeathRound: 30,
      maxRounds: 0,
      bluffEnabled: true,
      betrayalEnabled: true,
      treatiesEnabled: true,
      hostileTakeoverEnabled: true,
      sealedAuctionEnabled: true,
      companiesEnabled: true,
      bountiesEnabled: true,
      altVictoryEnabled: true,
      cardFrequency: 1.0,
      turnTimeoutSec: 25,
      bluffTimeoutSec: 8,
      auctionTimeoutSec: 12,
      voteTimeoutSec: 10,
      splitStealTimeoutSec: 10,
    },
  },
  classic: {
    id: 'classic',
    name: 'KLASİK',
    emoji: '🏛️',
    description: 'Daha sakin ekonomi, geleneksel mülk yönetimi; blöf ve ihanet kapalı.',
    rules: {
      startMoney: 1200,
      passGoBonus: 100,
      rentMultiplier: 0.85,
      economicCrisis: true,
      suddenDeathRound: 35,
      maxRounds: 0,
      bluffEnabled: false,
      betrayalEnabled: false,
      treatiesEnabled: true,
      hostileTakeoverEnabled: true,
      sealedAuctionEnabled: false,
      companiesEnabled: false,
      bountiesEnabled: false,
      altVictoryEnabled: true,
      cardFrequency: 0.7,
      turnTimeoutSec: 25,
      bluffTimeoutSec: 8,
      auctionTimeoutSec: 12,
      voteTimeoutSec: 10,
      splitStealTimeoutSec: 10,
    },
  },
  friendship_ender: {
    id: 'friendship_ender',
    name: 'ARKADAŞLIK BİTİRİCİ',
    emoji: '🐍',
    description: 'Daha yüksek kiralar, sık sabotaj, blöf, ihanet, ödül avı ve gizli halk oylaması!',
    rules: {
      startMoney: 1000,
      passGoBonus: 50,
      rentMultiplier: 1.25,
      economicCrisis: true,
      suddenDeathRound: 22,
      maxRounds: 0,
      bluffEnabled: true,
      betrayalEnabled: true,
      treatiesEnabled: true,
      hostileTakeoverEnabled: true,
      sealedAuctionEnabled: true,
      companiesEnabled: true,
      bountiesEnabled: true,
      altVictoryEnabled: true,
      cardFrequency: 1.5,
      turnTimeoutSec: 22,
      bluffTimeoutSec: 8,
      auctionTimeoutSec: 12,
      voteTimeoutSec: 10,
      splitStealTimeoutSec: 10,
    },
  },
  quick_match: {
    id: 'quick_match',
    name: 'HIZLI MAÇ',
    emoji: '⚡',
    description: '15 tur sonunda en yüksek net servete sahip oyuncu kazanır! Yüksek kiralar ve hızlı kararlar.',
    rules: {
      startMoney: 1000,
      passGoBonus: 50,
      rentMultiplier: 1.35,
      economicCrisis: true,
      suddenDeathRound: 12,
      maxRounds: 15,
      bluffEnabled: true,
      betrayalEnabled: true,
      treatiesEnabled: true,
      hostileTakeoverEnabled: true,
      sealedAuctionEnabled: true,
      companiesEnabled: true,
      bountiesEnabled: true,
      altVictoryEnabled: true,
      cardFrequency: 1.25,
      turnTimeoutSec: 18,
      bluffTimeoutSec: 7,
      auctionTimeoutSec: 10,
      voteTimeoutSec: 8,
      splitStealTimeoutSec: 8,
    },
  },
};

export function createDefaultRulesConfig(modeId = 'chaos') {
  const preset = GAME_MODES[modeId] || GAME_MODES.chaos;
  return {
    modeId: preset.id,
    ...preset.rules,
  };
}

export function sanitizeRulesConfig(raw) {
  const base = createDefaultRulesConfig(raw?.modeId || 'chaos');
  if (!raw || typeof raw !== 'object') return base;

  const clampInt = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fb;
  };
  const clampFloat = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n * 100) / 100)) : fb;
  };
  const bool = (v, fb) => (typeof v === 'boolean' ? v : fb);

  return {
    modeId: GAME_MODES[raw.modeId] ? raw.modeId : base.modeId,
    startMoney: clampInt(raw.startMoney, base.startMoney, 500, 10000),
    passGoBonus: clampInt(raw.passGoBonus, base.passGoBonus, 0, 1000),
    rentMultiplier: clampFloat(raw.rentMultiplier, base.rentMultiplier, 0.5, 3.0),
    economicCrisis: bool(raw.economicCrisis, base.economicCrisis),
    suddenDeathRound: clampInt(raw.suddenDeathRound, base.suddenDeathRound, 10, 80),
    maxRounds: clampInt(raw.maxRounds, base.maxRounds, 0, 100),
    bluffEnabled: bool(raw.bluffEnabled, base.bluffEnabled),
    betrayalEnabled: bool(raw.betrayalEnabled, base.betrayalEnabled),
    treatiesEnabled: bool(raw.treatiesEnabled, base.treatiesEnabled),
    hostileTakeoverEnabled: bool(raw.hostileTakeoverEnabled, base.hostileTakeoverEnabled),
    sealedAuctionEnabled: bool(raw.sealedAuctionEnabled, base.sealedAuctionEnabled),
    companiesEnabled: bool(raw.companiesEnabled, base.companiesEnabled),
    bountiesEnabled: bool(raw.bountiesEnabled, base.bountiesEnabled),
    altVictoryEnabled: bool(raw.altVictoryEnabled, base.altVictoryEnabled),
    cardFrequency: clampFloat(raw.cardFrequency, base.cardFrequency, 0.25, 2.0),
    turnTimeoutSec: clampInt(raw.turnTimeoutSec, base.turnTimeoutSec, 10, 60),
    bluffTimeoutSec: clampInt(raw.bluffTimeoutSec, base.bluffTimeoutSec, 5, 20),
    auctionTimeoutSec: clampInt(raw.auctionTimeoutSec, base.auctionTimeoutSec, 6, 30),
    voteTimeoutSec: clampInt(raw.voteTimeoutSec, base.voteTimeoutSec, 6, 25),
    splitStealTimeoutSec: clampInt(raw.splitStealTimeoutSec, base.splitStealTimeoutSec, 6, 25),
  };
}
