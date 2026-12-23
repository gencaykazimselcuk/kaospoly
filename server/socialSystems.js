// KaosPoly v2 — Secret Treaties & Betrayal, Loans, Joint Companies & Shares, Secret Bounties, Secret Vote, Split or Steal

import { BOUNTY_BY_ID, TREATY_BY_ID, VOTE_TOPICS } from '../shared/cards.js';
import { COLOR_GROUPS, getBuildableColorGroups } from '../shared/boardConfig.js';
import { PHASES } from '../shared/protocol.js';
import { computeCompanyValuation } from './economy.js';

function makeId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

// ================= 1. SECRET TREATIES, LOANS & BETRAYAL =================

export function proposeTreaty(room, fromPlayerId, payload = {}) {
  if (room.rules?.treatiesEnabled === false) {
    return { ok: false, error: 'Gizli anlaşmalar bu odada kapalı.' };
  }
  if (room.phase === PHASES.LOBBY || room.phase === PHASES.GAME_OVER) {
    return { ok: false, error: 'Anlaşmalar sadece oyun sırasında yapılabilir.' };
  }
  const fromP = room._getPlayer(fromPlayerId);
  const toP = room._getPlayer(payload.toPlayerId);
  if (!fromP || !toP || fromP.bankrupt || toP.bankrupt || fromP.id === toP.id) {
    return { ok: false, error: 'Geçersiz anlaşma tarafı.' };
  }
  if ((fromP.betrayalCooldownTurns || 0) > 0) {
    return {
      ok: false,
      error: `İhanet cezası: ${fromP.betrayalCooldownTurns} tur daha yeni anlaşma yapamazsın!`,
    };
  }
  const typeDef = TREATY_BY_ID[payload.type];
  if (!typeDef) {
    return { ok: false, error: 'Geçersiz anlaşma türü.' };
  }
  const duration = Math.max(1, Math.min(5, Math.round(Number(payload.duration) || 3)));
  const loanAmount =
    typeDef.id === 'loan' || typeDef.id === 'interest_loan'
      ? Math.max(50, Math.min(2000, Math.round(Number(payload.amount) || 200)))
      : 0;

  if (loanAmount > 0 && fromP.money < loanAmount) {
    return { ok: false, error: `Borç vermek için ${loanAmount} nakdin olmalı.` };
  }

  let targetPlayerId = null;
  if (typeDef.id === 'alliance') {
    const tp = room._getPlayer(payload.targetPlayerId);
    if (!tp || tp.bankrupt || tp.id === fromP.id || tp.id === toP.id) {
      return { ok: false, error: 'Ekonomik ittifak için üçüncü bir aktif hedef oyuncu seç.' };
    }
    targetPlayerId = tp.id;
  }

  const treaty = {
    id: makeId('trt'),
    type: typeDef.id,
    name: typeDef.name,
    emoji: typeDef.emoji,
    fromPlayerId: fromP.id,
    toPlayerId: toP.id,
    targetPlayerId,
    duration,
    turnsLeft: duration,
    loanAmount,
    repayAmount: typeDef.id === 'interest_loan' ? Math.round(loanAmount * 1.2) : loanAmount,
    repaid: false,
    status: 'pending', // 'pending' | 'active'
    createdRound: room.roundNumber,
  };

  room.treaties.push(treaty);
  if (!fromP.isBot) room._touchHumanActivity();
  room._emit('treaty_proposed', {
    treatyId: treaty.id,
    fromPlayerId: fromP.id,
    toPlayerId: toP.id,
    type: treaty.type,
  });
  return { ok: true, treaty };
}

export function respondTreaty(room, playerId, treatyId, accept) {
  const idx = room.treaties.findIndex((t) => t.id === treatyId && t.status === 'pending');
  if (idx === -1) return { ok: false, error: 'Anlaşma teklifi bulunamadı.' };
  const treaty = room.treaties[idx];
  if (treaty.toPlayerId !== playerId && treaty.fromPlayerId !== playerId) {
    return { ok: false, error: 'Bu anlaşma sana ait değil.' };
  }

  if (!accept) {
    room.treaties.splice(idx, 1);
    return { ok: true, accepted: false };
  }
  if (treaty.toPlayerId !== playerId) {
    return { ok: false, error: 'Sadece teklif alan oyuncu kabul edebilir.' };
  }

  const fromP = room._getPlayer(treaty.fromPlayerId);
  const toP = room._getPlayer(treaty.toPlayerId);
  if (!fromP || !toP || fromP.bankrupt || toP.bankrupt) {
    room.treaties.splice(idx, 1);
    return { ok: false, error: 'Taraflardan biri artık aktif değil.' };
  }

  if (treaty.loanAmount > 0) {
    if (fromP.money < treaty.loanAmount) {
      room.treaties.splice(idx, 1);
      return { ok: false, error: 'Borç verenin bakiyesi artık yetersiz.' };
    }
    fromP.money -= treaty.loanAmount;
    toP.money += treaty.loanAmount;
    room._recordMoneyDelta(toP, treaty.loanAmount);
    room._recordMoneyDelta(fromP, -treaty.loanAmount);
  }

  treaty.status = 'active';
  if (!toP.isBot) room._touchHumanActivity();
  room._emit('treaty_accepted', {
    treatyId: treaty.id,
    fromPlayerId: fromP.id,
    toPlayerId: toP.id,
  });
  return { ok: true, accepted: true, treaty };
}

export function betrayTreaty(room, betrayerId, treatyId, { doubleRent = false } = {}) {
  if (room.rules?.betrayalEnabled === false) {
    return { ok: false, error: 'İhanet sistemi bu odada kapalı.' };
  }
  const idx = room.treaties.findIndex((t) => t.id === treatyId && t.status === 'active');
  if (idx === -1) return { ok: false, error: 'Aktif anlaşma bulunamadı.' };

  const treaty = room.treaties[idx];
  if (treaty.fromPlayerId !== betrayerId && treaty.toPlayerId !== betrayerId) {
    return { ok: false, error: 'Bu anlaşmanın tarafı değilsin.' };
  }

  const betrayer = room._getPlayer(betrayerId);
  const victimId = treaty.fromPlayerId === betrayerId ? treaty.toPlayerId : treaty.fromPlayerId;
  const victim = room._getPlayer(victimId);
  if (!betrayer || !victim || betrayer.bankrupt || victim.bankrupt) {
    return { ok: false, error: 'İhanet gerçekleştirilemedi.' };
  }

  // Remove treaty & apply 2-turn treaty cooldown on betrayer
  room.treaties.splice(idx, 1);
  betrayer.betrayalCooldownTurns = Math.max(betrayer.betrayalCooldownTurns || 0, 2);
  betrayer.stats.betrayals += 1;
  victim.stats.timesTargeted += 1;

  // Immediate betrayal rent extraction if victim stands on betrayer's property OR highest betrayer property penalty
  let extracted = 0;
  const victimProp = room.properties[victim.position];
  if (victimProp && victimProp.ownerId === betrayer.id && !victimProp.mortgaged) {
    const base = room.calculateRent(victim.position, { payerId: victim.id });
    extracted = doubleRent ? base * 2 : base;
  } else if (treaty.type === 'rent_immunity' || doubleRent) {
    // Extract compensation from victim based on betrayer's best owned property (capped fairly)
    const myProps = Object.values(room.properties).filter((p) => p.ownerId === betrayer.id && !p.mortgaged);
    if (myProps.length > 0) {
      const bestRent = Math.max(...myProps.map((p) => room.calculateRent(p.tileId, { payerId: victim.id })));
      extracted = Math.min(doubleRent ? bestRent * 2 : Math.round(bestRent * 0.75), 600);
    }
  }

  if (extracted > 0) {
    victim.money -= extracted;
    betrayer.money += extracted;
    victim.debtCreditorId = victim.money < 0 ? betrayer.id : victim.debtCreditorId;
    room._recordMoneyDelta(betrayer, extracted);
    room._recordMoneyDelta(victim, -extracted);
    betrayer.stats.rentCollected += extracted;
    victim.stats.rentPaid += extracted;
  }

  const sym = room.boardConfig.currencySymbol;
  const msg = extracted > 0
    ? `🐍 ${betrayer.name.toUpperCase()}, ${victim.name.toUpperCase()}'İ SATTI! ${treaty.name} anlaşmasını bozarak ${extracted}${sym} tahsil etti!`
    : `🐍 ${betrayer.name.toUpperCase()}, ${victim.name.toUpperCase()}'İ SATTI! ${treaty.name} anlaşması parçalandı!`;

  room._log(msg, '🐍', 'penalty');
  room._emit('betrayal', {
    betrayerId: betrayer.id,
    victimId: victim.id,
    treatyName: treaty.name,
    amount: extracted,
    description: msg,
    vfx: 'betrayal',
  });
  room._emit('card_popup', {
    playerId: betrayer.id,
    targetId: victim.id,
    category: 'penalty',
    title: `🐍 İHANET! ${betrayer.name} → ${victim.name}`,
    emoji: '🐍',
    description: msg,
    vfx: 'betrayal',
  });

  return { ok: true, amount: extracted, victimId: victim.id };
}

export function repayLoan(room, playerId, treatyId) {
  const idx = room.treaties.findIndex(
    (t) =>
      t.id === treatyId &&
      t.status === 'active' &&
      (t.type === 'loan' || t.type === 'interest_loan') &&
      t.toPlayerId === playerId &&
      !t.repaid
  );
  if (idx === -1) return { ok: false, error: 'Ödenecek aktif borç bulunamadı.' };
  const loan = room.treaties[idx];
  const borrower = room._getPlayer(playerId);
  const lender = room._getPlayer(loan.fromPlayerId);
  if (!borrower || !lender) return { ok: false, error: 'Taraf bulunamadı.' };
  if (borrower.money < loan.repayAmount) {
    return { ok: false, error: `Geri ödeme için ${loan.repayAmount} gerekli.` };
  }

  borrower.money -= loan.repayAmount;
  if (!lender.bankrupt) lender.money += loan.repayAmount;
  loan.repaid = true;
  room.treaties.splice(idx, 1);
  room._recordMoneyDelta(borrower, -loan.repayAmount);
  if (!lender.bankrupt) room._recordMoneyDelta(lender, loan.repayAmount);
  room._log(`💵 ${borrower.name}, ${lender.name}'e ${loan.repayAmount}${room.boardConfig.currencySymbol} borcunu kapattı.`, '💵', 'money');
  return { ok: true, amount: loan.repayAmount };
}

export function hasActiveTreaty(room, pA, pB, type) {
  return (room.treaties || []).some(
    (t) =>
      t.status === 'active' &&
      t.type === type &&
      ((t.fromPlayerId === pA && t.toPlayerId === pB) ||
        (t.fromPlayerId === pB && t.toPlayerId === pA))
  );
}

export function tickTreatiesRound(room) {
  for (const p of room.players) {
    if ((p.betrayalCooldownTurns || 0) > 0) p.betrayalCooldownTurns -= 1;
  }

  const remaining = [];
  for (const t of room.treaties || []) {
    if (t.status === 'pending') {
      remaining.push(t);
      continue;
    }
    t.turnsLeft -= 1;
    if (t.turnsLeft <= 0) {
      // Loan maturity auto-settlement!
      if ((t.type === 'loan' || t.type === 'interest_loan') && !t.repaid) {
        const borrower = room._getPlayer(t.toPlayerId);
        const lender = room._getPlayer(t.fromPlayerId);
        if (borrower && !borrower.bankrupt && lender && !lender.bankrupt) {
          borrower.money -= t.repayAmount;
          lender.money += t.repayAmount;
          if (borrower.money < 0) borrower.debtCreditorId = lender.id;
          room._recordMoneyDelta(borrower, -t.repayAmount);
          room._recordMoneyDelta(lender, t.repayAmount);
          room._log(
            `🏦 Borç vadesi doldu! ${borrower.name} → ${lender.name}: ${t.repayAmount}${room.boardConfig.currencySymbol}`,
            '🏦',
            'money'
          );
        }
      }
    } else {
      remaining.push(t);
    }
  }
  room.treaties = remaining;
}

export function filterTreatiesForPlayer(room, viewerId) {
  return (room.treaties || [])
    .filter((t) => t.fromPlayerId === viewerId || t.toPlayerId === viewerId)
    .map((t) => ({ ...t }));
}

// ================= 2. JOINT COMPANIES & SHARES =================

export function createCompany(room, founderId, payload = {}) {
  if (room.rules?.companiesEnabled === false) {
    return { ok: false, error: 'Ortak şirketler bu odada kapalı.' };
  }
  if (room.phase === PHASES.LOBBY || room.phase === PHASES.GAME_OVER) {
    return { ok: false, error: 'Şirket sadece oyun sırasında kurulabilir.' };
  }
  const founder = room._getPlayer(founderId);
  const partner = room._getPlayer(payload.partnerId);
  if (!founder || !partner || founder.bankrupt || partner.bankrupt || founder.id === partner.id) {
    return { ok: false, error: 'Geçerli bir ortak seçmelisin.' };
  }
  const name = String(payload.name || `${founder.name.slice(0, 6)} Holding`).trim().slice(0, 22) || 'Kaos Holding';
  const color = typeof payload.color === 'string' && /^#[0-9a-f]{6}$/i.test(payload.color)
    ? payload.color
    : founder.color;
  const founderDeposit = Math.max(100, Math.min(2000, Math.round(Number(payload.founderDeposit) || 200)));
  const partnerDeposit = Math.max(100, Math.min(2000, Math.round(Number(payload.partnerDeposit) || 200)));

  if (founder.money < founderDeposit) {
    return { ok: false, error: `Kuruluş sermayesi için ${founderDeposit} gerekli.` };
  }
  if (partner.money < partnerDeposit) {
    return { ok: false, error: `${partner.name} oyuncusunun sermayesi yetersiz.` };
  }

  const totalDep = founderDeposit + partnerDeposit;
  const fPct = Math.round((founderDeposit / totalDep) * 100);
  const pPct = 100 - fPct;

  founder.money -= founderDeposit;
  partner.money -= partnerDeposit;

  const company = {
    id: makeId('cmp'),
    name,
    color,
    treasury: totalDep,
    shares: {
      [founder.id]: fPct,
      [partner.id]: pPct,
    },
    managerId: fPct > 50 ? founder.id : (pPct > 50 ? partner.id : null),
    pendingProposal: null,
    dissolved: false,
  };

  room.companies.push(company);
  if (!founder.isBot) room._touchHumanActivity();
  room._log(
    `🏢 Yeni Ortak Şirket kuruldu: ${company.name} (${founder.name} %${fPct} / ${partner.name} %${pPct}, Kasa: ${totalDep}${room.boardConfig.currencySymbol})!`,
    '🏢',
    'info'
  );
  return { ok: true, company };
}

function _refreshCompanyManager(company) {
  let leaderId = null;
  for (const [pid, pct] of Object.entries(company.shares)) {
    if (pct <= 0) {
      delete company.shares[pid];
    } else if (pct > 50) {
      leaderId = pid;
    }
  }
  company.managerId = leaderId;
}

export function buyCompanyShares(room, buyerId, { companyId, sellerId, percent, price } = {}) {
  const company = (room.companies || []).find((c) => c.id === companyId && !c.dissolved);
  if (!company) return { ok: false, error: 'Şirket bulunamadı.' };
  const buyer = room._getPlayer(buyerId);
  const seller = room._getPlayer(sellerId);
  if (!buyer || !seller || buyer.bankrupt || seller.bankrupt || buyer.id === seller.id) {
    return { ok: false, error: 'Geçersiz hisse tarafı.' };
  }
  const pct = Math.max(5, Math.min(100, Math.round(Number(percent) || 10)));
  const avail = company.shares[seller.id] || 0;
  if (avail < pct) return { ok: false, error: 'Satıcının yeterli hissesi yok.' };

  const fairVal = Math.max(50, Math.round((computeCompanyValuation(room, company) * pct) / 100));
  const cost = Math.max(fairVal, Math.round(Number(price) || fairVal));
  if (buyer.money < cost) return { ok: false, error: `Bu hisse için en az ${cost} gerekli.` };

  buyer.money -= cost;
  seller.money += cost;
  company.shares[seller.id] = avail - pct;
  company.shares[buyer.id] = (company.shares[buyer.id] || 0) + pct;
  _refreshCompanyManager(company);

  room._log(
    `📈 ${buyer.name}, ${company.name} şirketinden %${pct} hisse aldı (${cost}${room.boardConfig.currencySymbol})!`,
    '📈',
    'money'
  );
  return { ok: true, company };
}

export function companyBuyProperty(room, actorId, { companyId, tileId } = {}) {
  const company = (room.companies || []).find((c) => c.id === companyId && !c.dissolved);
  if (!company) return { ok: false, error: 'Şirket bulunamadı.' };
  if (company.managerId && company.managerId !== actorId) {
    return { ok: false, error: 'Sadece şirket yöneticisi (>%50 hisse) mülk alabilir.' };
  }
  if (!company.managerId && (company.shares[actorId] || 0) <= 0) {
    return { ok: false, error: 'Bu şirketin ortağı değilsin.' };
  }
  const prop = room.properties[tileId];
  const tile = room.boardConfig.tiles[tileId];
  if (!prop || !tile || tile.type !== 'property') return { ok: false, error: 'Geçersiz mülk.' };
  if (prop.ownerId !== actorId || prop.companyId) {
    return { ok: false, error: 'Sadece kendi adına kayıtlı bir mülkü şirkete devredebilirsin.' };
  }
  if (company.treasury < tile.price) {
    return { ok: false, error: `Şirket kasasında ${tile.price} yok.` };
  }

  company.treasury -= tile.price;
  const actor = room._getPlayer(actorId);
  if (actor) actor.money += tile.price;
  prop.companyId = company.id;
  prop.ownerId = company.managerId || actorId;

  room._log(`🏢 ${company.name} şirketi ${tile.name} mülkünü bünyesine kattı!`, '🏢', 'money');
  return { ok: true };
}

export function companyBuild(room, actorId, { companyId, tileId } = {}) {
  const company = (room.companies || []).find((c) => c.id === companyId && !c.dissolved);
  if (!company) return { ok: false, error: 'Şirket bulunamadı.' };
  if (company.managerId && company.managerId !== actorId) {
    return { ok: false, error: 'Sadece şirket yöneticisi (>%50 hisse) şirket kasasından bina dikebilir.' };
  }
  const prop = room.properties[tileId];
  const tile = room.boardConfig.tiles[tileId];
  if (!prop || !tile || prop.companyId !== company.id || tile.group === 'transit') {
    return { ok: false, error: 'Bu mülk şirkete ait değil veya inşa edilemez.' };
  }
  if (prop.level >= 4) return { ok: false, error: 'Zaten Gökdelen seviyesinde!' };
  if (company.treasury < tile.buildCost) {
    return { ok: false, error: `Şirket kasasında ${tile.buildCost} gerekli.` };
  }

  company.treasury -= tile.buildCost;
  prop.level += 1;
  const buildingName = room.boardConfig.buildingNames[prop.level - 1];
  room._log(`🏗️ ${company.name} şirketi ${tile.name} üzerine ${buildingName} dikti!`, '🏗️', 'money');
  room._emit('building_changed', {
    playerId: actorId,
    tileId,
    level: prop.level,
    buildingName,
    action: 'build',
    vfx: 'build_pop',
  });
  return { ok: true, level: prop.level };
}

export function distributeCompanyRent(room, companyId, rentAmount) {
  const company = (room.companies || []).find((c) => c.id === companyId && !c.dissolved);
  if (!company || rentAmount <= 0) return false;
  // 20% retained in company treasury, 80% paid to shareholders by equity %
  const toTreasury = Math.round(rentAmount * 0.2);
  const distributable = rentAmount - toTreasury;
  company.treasury += toTreasury;

  for (const [pid, pct] of Object.entries(company.shares)) {
    const p = room._getPlayer(pid);
    if (p && !p.bankrupt && pct > 0) {
      const share = Math.round((distributable * pct) / 100);
      p.money += share;
      p.stats.rentCollected += share;
      room._recordMoneyDelta(p, share);
    }
  }
  return true;
}

export function handleCompanyPlayerBankrupt(room, bankruptId) {
  for (const comp of room.companies || []) {
    if (comp.dissolved || !comp.shares[bankruptId]) continue;
    const lostPct = comp.shares[bankruptId];
    delete comp.shares[bankruptId];
    const remainingIds = Object.keys(comp.shares).filter((id) => {
      const p = room._getPlayer(id);
      return p && !p.bankrupt && comp.shares[id] > 0;
    });
    if (remainingIds.length === 0) {
      comp.dissolved = true;
      for (const prop of Object.values(room.properties)) {
        if (prop.companyId === comp.id) {
          prop.companyId = null;
          prop.ownerId = null;
          prop.level = 0;
        }
      }
      room._log(`🏢 ${comp.name} şirketi tasfiye edildi.`, '🏢', 'info');
    } else {
      // Redistribute bankrupt player's shares proportionally to surviving partners
      const totalSurviving = remainingIds.reduce((s, id) => s + comp.shares[id], 0);
      let given = 0;
      remainingIds.forEach((id, idx) => {
        const add =
          idx === remainingIds.length - 1
            ? lostPct - given
            : Math.round((lostPct * comp.shares[id]) / totalSurviving);
        comp.shares[id] += add;
        given += add;
      });
      _refreshCompanyManager(comp);
      for (const prop of Object.values(room.properties)) {
        if (prop.companyId === comp.id) {
          prop.ownerId = comp.managerId || remainingIds[0];
        }
      }
    }
  }
}

// ================= 3. SECRET BOUNTIES =================

export function placeBounty(room, placerId, payload = {}) {
  if (room.rules?.bountiesEnabled === false) {
    return { ok: false, error: 'Ödül koyma sistemi bu odada kapalı.' };
  }
  if (room.phase === PHASES.LOBBY || room.phase === PHASES.GAME_OVER) {
    return { ok: false, error: 'Ödül sadece oyun sırasında konulabilir.' };
  }
  const placer = room._getPlayer(placerId);
  const target = room._getPlayer(payload.targetPlayerId);
  if (!placer || !target || placer.bankrupt || target.bankrupt || placer.id === target.id) {
    return { ok: false, error: 'Geçerli bir hedef seç.' };
  }
  const mission = BOUNTY_BY_ID[payload.mission] || BOUNTY_BY_ID.bankrupt;
  const amount = Math.max(50, Math.min(1500, Math.round(Number(payload.amount) || 200)));
  const turnsLeft = Math.max(2, Math.min(6, Math.round(Number(payload.turns) || 3)));

  if (placer.money < amount) {
    return { ok: false, error: `Emanet için ${amount} nakdin olmalı.` };
  }

  placer.money -= amount;
  room._recordMoneyDelta(placer, -amount);

  // Check if an identical active bounty exists -> top it up!
  const existing = (room.bounties || []).find(
    (b) => b.targetPlayerId === target.id && b.mission === mission.id && b.turnsLeft > 0
  );
  if (existing) {
    existing.amount += amount;
    existing.contributions[placer.id] = (existing.contributions[placer.id] || 0) + amount;
    existing.turnsLeft = Math.max(existing.turnsLeft, turnsLeft);
  } else {
    room.bounties.push({
      id: makeId('bnt'),
      targetPlayerId: target.id,
      mission: mission.id,
      missionName: mission.name,
      emoji: mission.emoji,
      amount,
      turnsLeft,
      contributions: { [placer.id]: amount }, // Kept secret on server!
    });
  }

  const sym = room.boardConfig.currencySymbol;
  room._log(
    `🎯 GİZLİ ÖDÜL! ${target.name} başına "${mission.name}" görevi için ${existing ? existing.amount : amount}${sym} ödül konuldu!`,
    '🎯',
    'chaos'
  );
  room._emit('card_popup', {
    playerId: target.id,
    category: 'chaos',
    title: `🎯 BAŞINA ÖDÜL KONULDU: ${target.name}`,
    emoji: '🎯',
    description: `${turnsLeft} tur içinde "${mission.name}" görevini tamamlayana ${existing ? existing.amount : amount}${sym} ödül!`,
    vfx: 'sparkle',
  });
  return { ok: true };
}

export function checkBountyTrigger(room, missionId, targetPlayerId, actorId) {
  if (!actorId || actorId === targetPlayerId) return;
  const actor = room._getPlayer(actorId);
  if (!actor || actor.bankrupt) return;

  const remaining = [];
  for (const b of room.bounties || []) {
    if (b.targetPlayerId === targetPlayerId && b.mission === missionId) {
      actor.money += b.amount;
      room._recordMoneyDelta(actor, b.amount);
      const target = room._getPlayer(targetPlayerId);
      const sym = room.boardConfig.currencySymbol;
      room._log(
        `🏆 ÖDÜL AVCISI! ${actor.name}, ${target?.name || 'hedef'} üzerindeki "${b.missionName}" ödülünü (${b.amount}${sym}) kaptı!`,
        '🏆',
        'money'
      );
      room._emit('gold_rain', { playerId: actor.id, amount: b.amount, vfx: 'gold_rain' });
      room._emit('card_popup', {
        playerId: actor.id,
        category: 'perk',
        title: `🎯 ÖDÜL TAMAMLANDI: +${b.amount}${sym}`,
        emoji: '🏆',
        description: `${actor.name}, "${b.missionName}" görevini tamamlayarak emanetteki ${b.amount}${sym} ödülü kazandı!`,
        vfx: 'gold_rain',
      });
    } else {
      remaining.push(b);
    }
  }
  room.bounties = remaining;
}

export function tickBountiesRound(room) {
  const remaining = [];
  for (const b of room.bounties || []) {
    b.turnsLeft -= 1;
    if (b.turnsLeft <= 0) {
      // Refund escrowed money to placers
      for (const [pid, amt] of Object.entries(b.contributions || {})) {
        const p = room._getPlayer(pid);
        if (p && !p.bankrupt) p.money += amt;
      }
      const target = room._getPlayer(b.targetPlayerId);
      room._log(`🛡️ ${target?.name || 'Hedef'} üzerindeki ödül süresi doldu; para iade edildi.`, '🛡️', 'info');
    } else {
      remaining.push(b);
    }
  }
  room.bounties = remaining;
}

export function filterBountiesForPublic(room) {
  return (room.bounties || []).map((b) => ({
    id: b.id,
    targetPlayerId: b.targetPlayerId,
    mission: b.mission,
    missionName: b.missionName,
    emoji: b.emoji,
    amount: b.amount,
    turnsLeft: b.turnsLeft,
    // contributions intentionally omitted so placer identity stays secret!
  }));
}

// ================= 4. SECRET PUBLIC VOTE =================

export function startSecretVote(room) {
  const active = room._getActivePlayers();
  if (active.length < 2) {
    room._finishSubPhase();
    return;
  }
  const topic = room._pickRandom(VOTE_TOPICS);
  let options = [];
  if (topic.targetMode === 'group') {
    options = getBuildableColorGroups().map((g) => ({
      id: g,
      label: COLOR_GROUPS[g]?.label || g,
      color: COLOR_GROUPS[g]?.hex || '#eab308',
    }));
  } else {
    // Repeat-punishment protection: exclude last voted victim if >= 3 players active
    const pool =
      active.length >= 3 && room.lastVoteVictimId
        ? active.filter((p) => p.id !== room.lastVoteVictimId)
        : active;
    options = pool.map((p) => ({ id: p.id, label: p.name, color: p.color }));
  }

  const timeoutMs = (room.rules?.voteTimeoutSec || 10) * 1000;
  room.secretVote = {
    id: makeId('vt'),
    topic,
    options,
    votes: {}, // playerId -> optionId (kept secret until resolved!)
    eligibleIds: active.map((p) => p.id),
    expiresAt: Date.now() + timeoutMs,
  };
  room.phase = PHASES.SECRET_VOTE;
  room._resetTurnTimer(timeoutMs);

  room._log(`🗳️ GİZLİ HALK OYLAMASI BAŞLADI: "${topic.title}"`, '🗳️', 'chaos');
  room._emit('vote_started', { topic, options });
}

export function castSecretVote(room, playerId, optionId) {
  if (room.phase !== PHASES.SECRET_VOTE || !room.secretVote) {
    return { ok: false, error: 'Aktif bir oylama yok.' };
  }
  const sv = room.secretVote;
  if (!sv.eligibleIds.includes(playerId)) {
    return { ok: false, error: 'Bu oylamada oy kullanamazsın.' };
  }
  if (!sv.options.some((o) => o.id === optionId)) {
    return { ok: false, error: 'Geçersiz oy seçeneği.' };
  }
  sv.votes[playerId] = optionId;

  const p = room._getPlayer(playerId);
  if (p && !p.isBot) room._touchHumanActivity();

  if (Object.keys(sv.votes).length >= sv.eligibleIds.length) {
    resolveSecretVote(room);
  }
  return { ok: true };
}

export function resolveSecretVote(room) {
  const sv = room.secretVote;
  if (!sv) return;

  const tally = {};
  for (const o of sv.options) tally[o.id] = 0;
  for (const optId of Object.values(sv.votes)) {
    if (tally[optId] !== undefined) tally[optId] += 1;
  }

  let maxVotes = -1;
  let winners = [];
  for (const [optId, count] of Object.entries(tally)) {
    if (count > maxVotes) {
      maxVotes = count;
      winners = [optId];
    } else if (count === maxVotes) {
      winners.push(optId);
    }
  }
  const chosenId = room._pickRandom(winners.length ? winners : sv.options.map((o) => o.id));
  const chosenOption = sv.options.find((o) => o.id === chosenId);

  // Save for İfşa Kartı (expose_vote)
  room.lastVoteRecord = {
    topic: sv.topic,
    chosenId,
    chosenLabel: chosenOption?.label || chosenId,
    tally,
    votes: { ...sv.votes }, // Revealed only if someone plays expose_vote!
  };

  const sym = room.boardConfig.currencySymbol;
  let resultDesc = '';

  if (sv.topic.targetMode === 'group') {
    room.doubleRentGroup = { group: chosenId, turnsLeft: 2 };
    resultDesc = `${chosenOption?.label || chosenId} bölgesinin kiraları 2 tur boyunca 2x oldu!`;
  } else {
    const victim = room._getPlayer(chosenId);
    room.lastVoteVictimId = chosenId;
    if (victim && !victim.bankrupt) {
      victim.stats.timesTargeted += 1;
      switch (sv.topic.id) {
        case 'tax_250':
          victim.money -= 250;
          room.pot += 250;
          room._recordMoneyDelta(victim, -250);
          resultDesc = `${victim.name} halk oyuyla 250${sym} vergi ödedi (Kaos Potu'na)!`;
          break;
        case 'demolish_1': {
          const built = Object.values(room.properties)
            .filter((p) => p.ownerId === victim.id && p.level > 0)
            .sort((a, b) => b.level - a.level);
          if (built[0]) {
            built[0].level -= 1;
            victim.stats.buildingsDemolished += 1;
            const t = room.boardConfig.tiles[built[0].tileId];
            resultDesc = `${victim.name} oyuncusunun ${t.name} binası 1 seviye düşürüldü!`;
            room._emit('building_changed', {
              playerId: victim.id,
              tileId: built[0].tileId,
              level: built[0].level,
              action: 'demolish',
              vfx: 'demolition',
            });
          } else {
            victim.money -= 120;
            room.pot += 120;
            resultDesc = `${victim.name} binası olmadığı için 120${sym} ceza ödedi!`;
          }
          break;
        }
        case 'freeze_rent': {
          const owned = Object.values(room.properties).filter((p) => p.ownerId === victim.id);
          owned.forEach((p) => { p.sealedTurns = Math.max(p.sealedTurns, 2); });
          resultDesc = `${victim.name} 2 tur boyunca mülklerinden kira toplayamayacak!`;
          break;
        }
        case 'delete_card':
          if (victim.perks.length > 0) {
            const removed = victim.perks.splice(Math.floor(room._rng() * victim.perks.length), 1)[0];
            resultDesc = `${victim.name} oyuncusunun "${removed.name}" kartı silindi!`;
          } else {
            victim.money -= 100;
            room.pot += 100;
            resultDesc = `${victim.name} kartı olmadığı için 100${sym} ödedi!`;
          }
          break;
        case 'seize_cash': {
          const amt = Math.max(50, Math.min(350, Math.round(Math.max(0, victim.money) * 0.2)));
          victim.money -= amt;
          room.pot += amt;
          room._recordMoneyDelta(victim, -amt);
          resultDesc = `${victim.name} hesabına %20 haciz geldi (${amt}${sym} Kaos Potu'na)!`;
          break;
        }
        default:
          resultDesc = `${victim.name} seçildi!`;
      }
    }
  }

  room.secretVote = null;
  room._log(`🗳️ OYLAMA SONUCU: ${resultDesc}`, '🗳️', 'chaos');
  room._emit('vote_resolved', {
    topic: sv.topic,
    chosenId,
    chosenLabel: chosenOption?.label || chosenId,
    tally,
    description: resultDesc,
  });
  room._emit('card_popup', {
    category: 'chaos',
    title: `🗳️ Oylama Sonucu: ${chosenOption?.label || ''}`,
    emoji: sv.topic.emoji,
    description: resultDesc,
    vfx: 'sparkle',
  });
  room._finishSubPhase();
}

export function filterVoteForPlayer(room, viewerId) {
  const sv = room.secretVote;
  if (!sv) return null;
  return {
    id: sv.id,
    topic: sv.topic,
    options: sv.options,
    votedCount: Object.keys(sv.votes).length,
    totalCount: sv.eligibleIds.length,
    myVote: sv.votes[viewerId] || null,
    expiresAt: sv.expiresAt,
  };
}

// ================= 5. PAYLAŞ VEYA ÇAL (SPLIT OR STEAL) =================

export function startSplitOrSteal(room, triggerPlayerId) {
  const active = room._getActivePlayers();
  if (active.length < 2) {
    room._finishSubPhase();
    return;
  }
  const p1 = room._getPlayer(triggerPlayerId) || active[0];
  const others = active.filter((p) => p.id !== p1.id);
  const p2 = room._pickRandom(others);

  const prize = Math.min(600, Math.max(100, room.pot));
  room.pot = Math.max(50, room.pot - prize);

  const timeoutMs = (room.rules?.splitStealTimeoutSec || 10) * 1000;
  room.splitOrSteal = {
    id: makeId('sos'),
    playerIds: [p1.id, p2.id],
    prize,
    choices: {}, // playerId -> 'split' | 'steal' (secret until both choose or timeout)
    reactions: [],
    expiresAt: Date.now() + timeoutMs,
  };
  room.phase = PHASES.SPLIT_OR_STEAL;
  room._resetTurnTimer(timeoutMs);

  const sym = room.boardConfig.currencySymbol;
  room._log(`💰 PAYLAŞ VEYA ÇAL! ${p1.name} vs ${p2.name} — Ortada ${prize}${sym} kasa var!`, '💰', 'chaos');
  room._emit('split_steal_started', {
    playerIds: [p1.id, p2.id],
    prize,
  });
}

export function decideSplitOrSteal(room, playerId, choice) {
  if (room.phase !== PHASES.SPLIT_OR_STEAL || !room.splitOrSteal) {
    return { ok: false, error: 'Aktif Paylaş/Çal etkinliği yok.' };
  }
  const sos = room.splitOrSteal;
  if (!sos.playerIds.includes(playerId)) {
    return { ok: false, error: 'Bu etkinlikte karar verici değilsin.' };
  }
  if (choice !== 'split' && choice !== 'steal') {
    return { ok: false, error: 'Geçersiz karar (split veya steal).' };
  }
  sos.choices[playerId] = choice;
  const p = room._getPlayer(playerId);
  if (p && !p.isBot) room._touchHumanActivity();

  if (Object.keys(sos.choices).length >= 2) {
    resolveSplitOrSteal(room);
  }
  return { ok: true };
}

export function reactSplitOrSteal(room, playerId, emoji) {
  if (room.phase !== PHASES.SPLIT_OR_STEAL || !room.splitOrSteal) {
    return { ok: false, error: 'Aktif etkinlik yok.' };
  }
  const p = room._getPlayer(playerId);
  if (!p) return { ok: false, error: 'Oyuncu yok.' };
  const allowed = ['🤝', '🐍', '🔥', '😂', '💀', '👀'];
  const clean = allowed.includes(emoji) ? emoji : '👀';
  room.splitOrSteal.reactions.push({ playerName: p.name, color: p.color, emoji: clean });
  if (room.splitOrSteal.reactions.length > 12) room.splitOrSteal.reactions.shift();
  return { ok: true };
}

export function resolveSplitOrSteal(room) {
  const sos = room.splitOrSteal;
  if (!sos) return;
  const [id1, id2] = sos.playerIds;
  const p1 = room._getPlayer(id1);
  const p2 = room._getPlayer(id2);
  const c1 = sos.choices[id1] || 'split';
  const c2 = sos.choices[id2] || 'split';
  const sym = room.boardConfig.currencySymbol;
  let desc = '';
  let vfx = 'gold_rain';

  if (c1 === 'split' && c2 === 'split') {
    const half = Math.floor(sos.prize / 2);
    if (p1) { p1.money += half; room._recordMoneyDelta(p1, half); }
    if (p2) { p2.money += half; room._recordMoneyDelta(p2, half); }
    desc = `🤝 İkisi de PAYLAŞ seçti! ${p1?.name} ve ${p2?.name} kişi başı +${half}${sym} kazandı!`;
  } else if (c1 === 'steal' && c2 === 'split') {
    if (p1) { p1.money += sos.prize; p1.stats.betrayals += 1; room._recordMoneyDelta(p1, sos.prize); }
    desc = `🐍 ${p1?.name} ÇALDI, ${p2?.name} PAYLAŞTI! ${p1?.name} tüm ${sos.prize}${sym} kasayı götürdü!`;
    vfx = 'betrayal';
  } else if (c1 === 'split' && c2 === 'steal') {
    if (p2) { p2.money += sos.prize; p2.stats.betrayals += 1; room._recordMoneyDelta(p2, sos.prize); }
    desc = `🐍 ${p2?.name} ÇALDI, ${p1?.name} PAYLAŞTI! ${p2?.name} tüm ${sos.prize}${sym} kasayı götürdü!`;
    vfx = 'betrayal';
  } else {
    room.pot += sos.prize;
    desc = `💀 İKİSİ DE ÇAL SEÇTİ! Açgözlülük kazandı, kimse para alamadı (${sos.prize}${sym} pota döndü)!`;
    vfx = 'demolition';
  }

  room.splitOrSteal = null;
  room._log(desc, '💰', vfx === 'betrayal' ? 'penalty' : 'chaos');
  room._emit('split_steal_resolved', {
    p1: { id: id1, name: p1?.name, choice: c1 },
    p2: { id: id2, name: p2?.name, choice: c2 },
    prize: sos.prize,
    description: desc,
    vfx,
  });
  room._emit('card_popup', {
    category: vfx === 'betrayal' ? 'penalty' : 'chaos',
    title: '💰 Paylaş veya Çal Sonucu!',
    emoji: vfx === 'betrayal' ? '🐍' : '🤝',
    description: desc,
    vfx,
  });
  room._finishSubPhase();
}

export function filterSplitStealForPlayer(room, viewerId) {
  const sos = room.splitOrSteal;
  if (!sos) return null;
  return {
    id: sos.id,
    playerIds: sos.playerIds,
    prize: sos.prize,
    decidedIds: Object.keys(sos.choices),
    myChoice: sos.choices[viewerId] || null,
    reactions: sos.reactions,
    expiresAt: sos.expiresAt,
  };
}
