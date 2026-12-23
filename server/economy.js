// KaosPoly v2 — Economy, Dynamic Crisis, Hostile Takeover, Alt-Victory & Match Summary

import {
  COLOR_GROUP_BONUS,
  RENT_MULTIPLIERS,
  SIDE_NAMES,
  getBuildableColorGroups,
  getSidePropertyIds,
  getTransitTileIds,
} from '../shared/boardConfig.js';

export const TRANSIT_MULTIPLIERS = [1, 1.5, 2.25, 3.5];

export function getCrisisState(roundNumber, rules) {
  const r = Math.max(1, Number(roundNumber) || 1);
  const enabled = rules?.economicCrisis !== false;
  const sdRound = Number(rules?.suddenDeathRound) || 30;

  if (!enabled) {
    return {
      stage: 'normal',
      rentBonusPct: 0,
      rentMultiplier: 1.0,
      salaryCut: false,
      suddenDeath: false,
      suddenDeathTax: 0,
      label: 'Normal Ekonomi',
    };
  }

  let rentBonusPct = 0;
  let stage = 'normal';
  let label = 'Normal Ekonomi';

  if (r >= 20) {
    rentBonusPct = 100;
    stage = 'crisis_100';
    label = 'HİPERENFLASYON (+%100 Kira)';
  } else if (r >= 15) {
    rentBonusPct = 50;
    stage = 'crisis_50';
    label = 'Ağır Kriz (+%50 Kira)';
  } else if (r >= 10) {
    rentBonusPct = 25;
    stage = 'crisis_25';
    label = 'Ekonomik Kriz (+%25 Kira)';
  }

  const salaryCut = r >= 25;
  const suddenDeath = r >= sdRound;
  if (suddenDeath) {
    stage = 'sudden_death';
    label = 'ANİ ÖLÜM (Tur Başı 100₺ Vergi!)';
  } else if (salaryCut) {
    stage = 'salary_cut';
    label = 'Kriz: Başlangıç Maaşı Kesildi!';
  }

  return {
    stage,
    rentBonusPct,
    rentMultiplier: 1 + rentBonusPct / 100, // Non-compounding relative to base!
    salaryCut,
    suddenDeath,
    suddenDeathTax: suddenDeath ? 100 : 0,
    label,
  };
}

export function computePropertyInvestment(tile, prop) {
  if (!tile || !prop) return 0;
  return tile.price + (prop.level || 0) * (tile.buildCost || 0);
}

export function computeHostileTakeoverCost(tile, prop) {
  return computePropertyInvestment(tile, prop) * 2;
}

export function computeBuyWithLevelCost(tile, buildLevel = 0, hagglerActive = false) {
  const lvl = Math.max(0, Math.min(3, Math.floor(Number(buildLevel) || 0)));
  const landPrice = hagglerActive ? Math.round(tile.price * 0.75) : tile.price;
  const buildTotal = tile.group === 'transit' ? 0 : lvl * (tile.buildCost || 0);
  return {
    buildLevel: tile.group === 'transit' ? 0 : lvl,
    landPrice,
    buildTotal,
    totalCost: landPrice + buildTotal,
  };
}

export function computeTileRent(room, tileId, { payerId = null, forcedLevel = null } = {}) {
  const tile = room.boardConfig.tiles[tileId];
  const prop = room.properties[tileId];
  if (!tile || tile.type !== 'property' || !prop) return 0;
  if (prop.mortgaged || prop.sealedTurns > 0) return 0;
  if (!prop.ownerId && !prop.companyId && forcedLevel === null) return 0;

  const rules = room.rules || room.boardConfig.rules || {};
  const crisis = getCrisisState(room.roundNumber, rules);
  const level = forcedLevel !== null ? forcedLevel : prop.level || 0;

  let rent = tile.baseRent;

  if (tile.group === 'transit') {
    const ownerKey = prop.companyId ? `c:${prop.companyId}` : `p:${prop.ownerId}`;
    const ownedTransits = Object.values(room.properties).filter((p) => {
      const t = room.boardConfig.tiles[p.tileId];
      if (!t || t.group !== 'transit' || p.mortgaged) return false;
      const k = p.companyId ? `c:${p.companyId}` : `p:${p.ownerId}`;
      return k === ownerKey;
    }).length;
    const mult = TRANSIT_MULTIPLIERS[Math.max(0, Math.min(3, ownedTransits - 1))] || 1;
    rent = tile.baseRent * mult;
  } else {
    const levelMult = RENT_MULTIPLIERS[Math.max(0, Math.min(4, level))] || 1;
    rent = tile.baseRent * levelMult;
    if (prop.ownerId && room.ownsFullGroup(prop.ownerId, tile.group)) {
      rent *= COLOR_GROUP_BONUS; // +30% full color group bonus
    }
  }

  // Non-compounding base crisis multiplier + room rent multiplier
  rent *= crisis.rentMultiplier * (rules.rentMultiplier || 1.0);

  // Situational modifiers
  if (prop.festivalTurns > 0) rent *= 1.5;
  if (room._hasActiveChaos('inflation_shock')) rent *= 1.3;
  if (room.doubleRentGroup && room.doubleRentGroup.group === tile.group && room.doubleRentGroup.turnsLeft > 0) {
    rent *= 2.0;
  }

  // Economic alliance against payer (+20% rent)
  if (payerId && prop.ownerId && Array.isArray(room.treaties)) {
    const hasAllianceAgainstPayer = room.treaties.some(
      (tr) =>
        tr.status === 'active' &&
        tr.type === 'alliance' &&
        tr.targetPlayerId === payerId &&
        (tr.fromPlayerId === prop.ownerId || tr.toPlayerId === prop.ownerId)
    );
    if (hasAllianceAgainstPayer) rent *= 1.2;
  }

  return Math.max(1, Math.round(rent));
}

export function computeCompanyValuation(room, company) {
  if (!company || company.dissolved) return 0;
  let val = company.treasury || 0;
  for (const prop of Object.values(room.properties)) {
    if (prop.companyId === company.id) {
      const tile = room.boardConfig.tiles[prop.tileId];
      if (tile) {
        val += prop.mortgaged ? Math.floor(tile.price * 0.5) : tile.price;
        val += (prop.level || 0) * (tile.buildCost || 0);
      }
    }
  }
  return Math.max(0, Math.round(val));
}

export function computePlayerNetWorth(room, playerId) {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return 0;
  let total = player.money || 0;

  for (const prop of Object.values(room.properties)) {
    if (prop.ownerId === playerId && !prop.companyId) {
      const tile = room.boardConfig.tiles[prop.tileId];
      if (tile) {
        total += prop.mortgaged ? Math.floor(tile.price * 0.5) : tile.price;
        total += (prop.level || 0) * (tile.buildCost || 0);
      }
    }
  }

  // Company shares value
  for (const comp of room.companies || []) {
    if (comp.dissolved) continue;
    const pct = comp.shares?.[playerId] || 0;
    if (pct > 0) {
      total += Math.round((computeCompanyValuation(room, comp) * pct) / 100);
    }
  }

  return Math.round(total);
}

export function playerControlsTileForVictory(room, playerId, tileId) {
  const prop = room.properties[tileId];
  if (!prop || prop.mortgaged) return false;
  if (prop.ownerId === playerId && !prop.companyId) return true;
  if (prop.companyId) {
    const comp = (room.companies || []).find((c) => c.id === prop.companyId && !c.dissolved);
    // Balanced rule: company property counts for victory ONLY if player holds >50% majority control!
    if (comp && (comp.shares?.[playerId] || 0) > 50) return true;
  }
  return false;
}

export function evaluateAltVictories(room) {
  if (room.rules?.altVictoryEnabled === false) return [];
  const candidates = [];
  const activePlayers = room.players.filter((p) => !p.bankrupt);
  const transitIds = getTransitTileIds(room.boardConfig);
  const colorGroups = getBuildableColorGroups();

  for (const p of activePlayers) {
    // 1. Transit Victory (all 4 transit tiles)
    if (transitIds.length > 0 && transitIds.every((id) => playerControlsTileForVictory(room, p.id, id))) {
      candidates.push({
        playerId: p.id,
        type: 'transit',
        label: 'ULAŞIM ZAFERİ',
        tileIds: transitIds,
      });
      continue;
    }

    // 2. Regional Victory (all purchasable properties on any 1 of the 4 sides)
    let matchedSide = null;
    for (let s = 0; s < 4; s++) {
      const sideIds = getSidePropertyIds(room.boardConfig, s);
      if (sideIds.length > 0 && sideIds.every((id) => playerControlsTileForVictory(room, p.id, id))) {
        matchedSide = { side: s, sideIds };
        break;
      }
    }
    if (matchedSide) {
      candidates.push({
        playerId: p.id,
        type: 'regional',
        label: `BÖLGESEL ZAFER (${SIDE_NAMES[matchedSide.side]})`,
        tileIds: matchedSide.sideIds,
      });
      continue;
    }

    // 3. Color Victory (3+ complete buildable color groups)
    const completedGroups = [];
    for (const g of colorGroups) {
      const gIds = room.boardConfig.tiles.filter((t) => t.group === g).map((t) => t.id);
      if (gIds.length > 0 && gIds.every((id) => playerControlsTileForVictory(room, p.id, id))) {
        completedGroups.push({ group: g, ids: gIds });
      }
    }
    if (completedGroups.length >= 3) {
      candidates.push({
        playerId: p.id,
        type: 'color',
        label: 'RENK ZAFERİ (3 Renk Grubu)',
        tileIds: completedGroups.flatMap((g) => g.ids),
      });
    }
  }

  return candidates;
}

export function createEmptyPlayerStats() {
  return {
    rentCollected: 0,
    rentPaid: 0,
    bluffsSucceeded: 0,
    bluffsCaught: 0,
    betrayals: 0,
    takeovers: 0,
    buildingsBuilt: 0,
    buildingsDemolished: 0,
    sabotagesUsed: 0,
    timesTargeted: 0,
    biggestGain: 0,
    biggestLoss: 0,
  };
}

export function computeMatchSummary(room) {
  const rankings = room.players
    .map((p) => {
      const st = p.stats || createEmptyPlayerStats();
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        bankrupt: p.bankrupt,
        money: p.money,
        netWorth: p.bankrupt ? 0 : computePlayerNetWorth(room, p.id),
        stats: { ...st },
        titles: [],
      };
    })
    .sort((a, b) => {
      if (a.id === room.winnerId) return -1;
      if (b.id === room.winnerId) return 1;
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      return b.netWorth - a.netWorth;
    });

  const awardBest = (title, scoreFn, minVal = 1) => {
    let best = null;
    let bestScore = minVal - 1;
    for (const r of rankings) {
      const s = scoreFn(r);
      if (s > bestScore) {
        bestScore = s;
        best = r;
      }
    }
    if (best) best.titles.push(title);
  };

  if (rankings[0]) rankings[0].titles.push('👑 Şehrin Patronu');
  awardBest('🐍 Yılın Haini', (r) => r.stats.betrayals, 1);
  awardBest('🎭 Blöf Kralı', (r) => r.stats.bluffsSucceeded, 1);
  awardBest('🏗️ İnşaat Baronu', (r) => r.stats.buildingsBuilt, 1);
  awardBest('💸 Para Babası', (r) => r.stats.rentCollected, 100);
  awardBest('🤡 En Çok Kazıklanan', (r) => r.stats.rentPaid, 100);
  awardBest('🔥 Arkadaşlık Bitirici', (r) => r.stats.sabotagesUsed + r.stats.takeovers + r.stats.betrayals, 1);
  awardBest('😭 Günün Mağduru', (r) => r.stats.timesTargeted + r.stats.buildingsDemolished, 1);

  return {
    winnerId: room.winnerId,
    victoryType: room.victoryType || 'bankruptcy',
    victoryLabel: room.victoryLabel || 'Ekonomik Hakimiyet',
    roundNumber: room.roundNumber,
    rankings,
  };
}
