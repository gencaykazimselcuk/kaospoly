// KaosPoly v2 — Smart, Zero-Cheat, Infinite-Loop-Proof Bot AI

import { PHASES } from '../shared/protocol.js';
import { computeBuyWithLevelCost, computeHostileTakeoverCost } from './economy.js';

export function needsBotAction(room) {
  if (room.phase === PHASES.LOBBY || room.phase === PHASES.GAME_OVER) return false;

  // 1. Pending trade to a bot
  if (room.pendingTrades.some((t) => {
    const toP = room._getPlayer(t.toPlayerId);
    return toP && toP.isBot && !toP.bankrupt;
  })) return true;

  // 2. Pending treaty to a bot
  if ((room.treaties || []).some((t) => {
    const toP = room._getPlayer(t.toPlayerId);
    return t.status === 'pending' && toP && toP.isBot && !toP.bankrupt;
  })) return true;

  // 3. Rent Demand by a bot landlord
  if (room.phase === PHASES.RENT_DEMAND && room.pendingRentDemand) {
    const landlord = room._getPlayer(room.pendingRentDemand.landlordId);
    if (landlord && landlord.isBot && !landlord.bankrupt) return true;
  }

  // 4. Rent Bluff response by a bot payer
  if (room.phase === PHASES.RENT_BLUFF && room.pendingBluff) {
    const payer = room._getPlayer(room.pendingBluff.payerId);
    if (payer && payer.isBot && !payer.bankrupt) return true;
  }

  // 5. Secret Public Vote with a bot who hasn't voted
  if (room.phase === PHASES.SECRET_VOTE && room.secretVote) {
    return room.secretVote.eligibleIds.some((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && !room.secretVote.votes[id];
    });
  }

  // 6. Split or Steal with a bot participant who hasn't decided
  if (room.phase === PHASES.SPLIT_OR_STEAL && room.splitOrSteal) {
    return room.splitOrSteal.playerIds.some((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && !room.splitOrSteal.choices[id];
    });
  }

  // 7. Sealed Auction with a bot who hasn't submitted a real bid
  if (room.phase === PHASES.SEALED_AUCTION && room.sealedAuction) {
    return room.sealedAuction.eligibleIds.some((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && room.sealedAuction.bids[id] === undefined;
    });
  }

  // 8. Live Auction with a bot who can bid/pass
  if (room.phase === PHASES.AUCTION && room.auction) {
    return room.auction.activeIds.some((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && room.auction.highestBidderId !== id;
    });
  }

  // 9. Current turn player is a bot
  const cur = room.currentPlayer;
  return Boolean(cur && cur.isBot && !cur.bankrupt);
}

export function runBotStep(room) {
  if (room.phase === PHASES.LOBBY || room.phase === PHASES.GAME_OVER) {
    return { acted: false };
  }

  // 1. Respond to pending trade
  const pendingTrade = room.pendingTrades.find((t) => {
    const toP = room._getPlayer(t.toPlayerId);
    return toP && toP.isBot && !toP.bankrupt;
  });
  if (pendingTrade) {
    const toP = room._getPlayer(pendingTrade.toPlayerId);
    const offerVal = pendingTrade.offerMoney + pendingTrade.offerTiles.reduce((s, id) => s + (room.boardConfig.tiles[id]?.price || 0), 0);
    const reqVal = pendingTrade.requestMoney + pendingTrade.requestTiles.reduce((s, id) => s + (room.boardConfig.tiles[id]?.price || 0), 0);
    room.respondTrade(toP.id, pendingTrade.id, offerVal >= reqVal * 0.95);
    return { acted: true, action: 'respond_trade', botId: toP.id };
  }

  // 2. Respond to pending treaty
  const pendingTreaty = (room.treaties || []).find((t) => {
    const toP = room._getPlayer(t.toPlayerId);
    return t.status === 'pending' && toP && toP.isBot && !toP.bankrupt;
  });
  if (pendingTreaty) {
    const accept = pendingTreaty.type === 'loan' || room._rng() < 0.55;
    room.respondTreaty(pendingTreaty.toPlayerId, pendingTreaty.id, accept);
    return { acted: true, action: 'respond_treaty', botId: pendingTreaty.toPlayerId };
  }

  // 3. Rent Demand (landlord bot decides normal vs 2x bluff)
  if (room.phase === PHASES.RENT_DEMAND && room.pendingRentDemand) {
    const landlord = room._getPlayer(room.pendingRentDemand.landlordId);
    if (landlord && landlord.isBot && !landlord.bankrupt) {
      const hasDoc = landlord.perks.some((c) => c.id === 'rent_authority');
      const canBluff = room.rules?.bluffEnabled !== false && (landlord.bluffCooldownTurns || 0) <= 0;
      const shouldDouble = canBluff && (hasDoc || room._rng() < 0.28);
      const res = room.submitRentDemand(landlord.id, shouldDouble ? 'double' : 'normal');
      if (!res.ok) room.submitRentDemand(landlord.id, 'normal');
      return { acted: true, action: 'rent_demand', botId: landlord.id };
    }
  }

  // 4. Rent Bluff response (payer bot decides pay vs call_bluff — ZERO CHEATING, never reads landlord's hand!)
  if (room.phase === PHASES.RENT_BLUFF && room.pendingBluff) {
    const payer = room._getPlayer(room.pendingBluff.payerId);
    if (payer && payer.isBot && !payer.bankrupt) {
      // Heuristic: call bluff ~42% of the time (more often if 2x rent would bankrupt them)
      const doubleRent = room.pendingBluff.baseRent * 2;
      const callProb = doubleRent >= payer.money ? 0.65 : 0.38;
      const action = room._rng() < callProb ? 'call_bluff' : 'pay';
      room.respondRentBluff(payer.id, action);
      return { acted: true, action: 'rent_bluff_respond', botId: payer.id };
    }
  }

  // 5. Secret Public Vote
  if (room.phase === PHASES.SECRET_VOTE && room.secretVote) {
    const sv = room.secretVote;
    const botId = sv.eligibleIds.find((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && !sv.votes[id];
    });
    if (botId) {
      let pick = sv.options[0]?.id;
      if (sv.topic.targetMode === 'player') {
        // Target richest non-self player
        const others = sv.options.filter((o) => o.id !== botId);
        const sorted = others.sort((a, b) => (room._getPlayer(b.id)?.money || 0) - (room._getPlayer(a.id)?.money || 0));
        pick = sorted[0]?.id || pick;
      } else {
        pick = room._pickRandom(sv.options).id;
      }
      room.castVote(botId, pick);
      return { acted: true, action: 'cast_vote', botId };
    }
  }

  // 6. Split or Steal
  if (room.phase === PHASES.SPLIT_OR_STEAL && room.splitOrSteal) {
    const sos = room.splitOrSteal;
    const botId = sos.playerIds.find((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && !sos.choices[id];
    });
    if (botId) {
      const choice = room._rng() < 0.45 ? 'steal' : 'split';
      room.decideSplitOrSteal(botId, choice);
      return { acted: true, action: 'split_steal', botId };
    }
  }

  // 7. Sealed Auction
  if (room.phase === PHASES.SEALED_AUCTION && room.sealedAuction) {
    const sa = room.sealedAuction;
    const botId = sa.eligibleIds.find((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && sa.bids[id] === undefined;
    });
    if (botId) {
      const bot = room._getPlayer(botId);
      const tile = room.boardConfig.tiles[sa.tileId];
      // Occasionally drop a fake bluff bid first
      if (room._rng() < 0.25 && sa.fakeBids[botId] === undefined) {
        room.submitSealedFakeBid(botId, Math.round(tile.price * (0.9 + room._rng() * 0.4)));
      }
      const maxBid = Math.min(bot.money - 80, Math.round(tile.price * (0.6 + room._rng() * 0.45)));
      const realBid = maxBid >= sa.minBid && bot.money >= sa.minBid ? Math.max(sa.minBid, maxBid) : 0;
      const res = room.submitSealedBid(botId, realBid);
      if (!res.ok) room.submitSealedBid(botId, 0);
      return { acted: true, action: 'sealed_bid', botId };
    }
  }

  // 8. Live Auction
  if (room.phase === PHASES.AUCTION && room.auction) {
    const botId = room.auction.activeIds.find((id) => {
      const p = room._getPlayer(id);
      return p && p.isBot && !p.bankrupt && room.auction.highestBidderId !== id;
    });
    if (botId) {
      const bot = room._getPlayer(botId);
      const tile = room.boardConfig.tiles[room.auction.tileId];
      const nextBid = room.auction.highestBidderId === null ? room.auction.startingBid : room.auction.highestBid + 15;
      const maxWilling = Math.min(Math.round(tile.price * 0.95), bot.money - 100);
      if (nextBid <= maxWilling && bot.money >= nextBid) {
        const r = room.auctionBid(bot.id, nextBid);
        if (!r.ok) room.auctionPass(bot.id);
      } else {
        room.auctionPass(bot.id);
      }
      return { acted: true, action: 'auction_step', botId };
    }
  }

  // 9. Active turn bot
  const bot = room.currentPlayer;
  if (!bot || !bot.isBot || bot.bankrupt) return { acted: false };

  // Handle debt BEFORE trying to roll or end turn (prevents infinite debt loop!)
  if (bot.money < 0) {
    const builtProp = Object.values(room.properties).find((p) => p.ownerId === bot.id && !p.companyId && p.level > 0);
    if (builtProp) {
      const r = room.sellHouse(bot.id, builtProp.tileId);
      if (r.ok) return { acted: true, action: 'sell_house', botId: bot.id };
    }
    const mortProp = Object.values(room.properties).find((p) => p.ownerId === bot.id && !p.companyId && !p.mortgaged && p.level === 0);
    if (mortProp) {
      const r = room.toggleMortgage(bot.id, mortProp.tileId);
      if (r.ok) return { acted: true, action: 'mortgage', botId: bot.id };
    }
    room.declareBankruptcy(bot.id);
    return { acted: true, action: 'bankruptcy', botId: bot.id };
  }

  if (room.phase === PHASES.WAITING_ROLL) {
    if (bot.jailTurns > 0 && bot.money >= room.boardConfig.jailBail + 150) {
      const r = room.payBail(bot.id);
      if (r.ok) return { acted: true, action: 'pay_bail', botId: bot.id };
    }
    const loadedIdx = bot.perks.findIndex((c) => c.id === 'loaded_dice');
    if (loadedIdx !== -1 && !bot.buffs.loadedDice) {
      const r = room.usePerk(bot.id, loadedIdx);
      if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
    }
    const res = room.rollDice(bot.id);
    if (!res.ok) {
      // Hard fallback so bot can never get stuck
      room._advanceTurnToNextAlive();
    }
    return { acted: true, action: 'roll_dice', botId: bot.id };
  }

  if (room.phase === PHASES.BUY_DECISION && room.pendingBuy?.playerId === bot.id) {
    const tile = room.boardConfig.tiles[room.pendingBuy.tileId];
    const hagglerIdx = bot.perks.findIndex((c) => c.id === 'haggler');
    if (hagglerIdx !== -1 && !room.pendingBuy.hagglerActive) {
      const r = room.usePerk(bot.id, hagglerIdx);
      if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
    }
    // Smart Buy-with-Level: pick highest affordable level leaving safe buffer
    let chosenLevel = 0;
    if (tile.group !== 'transit') {
      for (const lvl of [3, 2, 1, 0]) {
        const calc = computeBuyWithLevelCost(tile, lvl, room.pendingBuy.hagglerActive);
        if (bot.money >= calc.totalCost + (lvl > 0 ? 180 : 60)) {
          chosenLevel = lvl;
          break;
        }
      }
    }
    const finalCalc = computeBuyWithLevelCost(tile, chosenLevel, room.pendingBuy.hagglerActive);
    if (bot.money >= finalCalc.totalCost + 40) {
      const r = room.buyProperty(bot.id, { buildLevel: chosenLevel });
      if (r.ok) return { acted: true, action: 'buy_property', botId: bot.id };
    }
    room.declineBuy(bot.id);
    return { acted: true, action: 'decline_buy', botId: bot.id };
  }

  if (room.phase === PHASES.TAKEOVER_DECISION && room.pendingTakeover?.playerId === bot.id) {
    const pt = room.pendingTakeover;
    const isBlockingAltVictory = Boolean(room.victoryThreat && room.victoryThreat.tileIds.includes(pt.tileId));
    const shouldTakeover =
      bot.money >= pt.cost + (isBlockingAltVictory ? 40 : 220) &&
      (isBlockingAltVictory || room._rng() < 0.35);
    if (shouldTakeover) {
      const r = room.hostileTakeover(bot.id);
      if (r.ok) return { acted: true, action: 'hostile_takeover', botId: bot.id };
    }
    room.declineTakeover(bot.id);
    return { acted: true, action: 'decline_takeover', botId: bot.id };
  }

  if (room.phase === PHASES.TURN_ACTIONS) {
    // 1. Business Tour build ONLY on pendingBuild (current tile, max 1/turn)
    if (
      room.pendingBuild &&
      room.pendingBuild.playerId === bot.id &&
      !room.builtThisTurn &&
      bot.money >= room.pendingBuild.cost + 140
    ) {
      const r = room.buildHouse(bot.id, room.pendingBuild.tileId);
      if (r.ok) return { acted: true, action: 'build_house', botId: bot.id };
      room.pendingBuild = null;
    }

    // 2. Strategic card use (max 1 per turn so bot never loops)
    if (!room._botPerksUsedThisTurn && bot.perks.length > 0) {
      room._botPerksUsedThisTurn = true;
      const victims = room._getActivePlayers()
        .filter((p) => p.id !== bot.id)
        .sort((a, b) => b.money - a.money);
      const topVictim = victims[0];

      for (let i = 0; i < bot.perks.length; i++) {
        const perk = bot.perks[i];
        if (perk.timing === 'passive') continue;
        if (perk.id === 'mafia_shield' && !bot.buffs.mafiaShield) {
          const r = room.usePerk(bot.id, i);
          if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
        } else if (perk.id === 'fake_bankruptcy' && !bot.buffs.fakeBankruptcyTurns) {
          const r = room.usePerk(bot.id, i);
          if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
        } else if (perk.id === 'free_contractor') {
          const cand = Object.values(room.properties).find(
            (p) => p.ownerId === bot.id && !p.companyId && !p.mortgaged && p.level < 4 && room.boardConfig.tiles[p.tileId].group !== 'transit'
          );
          if (cand) {
            const r = room.usePerk(bot.id, i, { tileId: cand.tileId });
            if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
          }
        } else if ((perk.id === 'drain_accounts' || perk.id === 'mayor_tax' || perk.id === 'rent_trap') && topVictim) {
          const r = room.usePerk(bot.id, i, { playerId: topVictim.id });
          if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
        } else if (perk.id === 'demolition_order') {
          const cand = Object.values(room.properties)
            .filter((p) => p.ownerId && p.ownerId !== bot.id && p.level > 0 && !p.shieldedTurns)
            .sort((a, b) => b.level - a.level)[0];
          if (cand) {
            const r = room.usePerk(bot.id, i, { tileId: cand.tileId });
            if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
          }
        } else if (perk.id === 'tourist_boom' || perk.id === 'asset_shield') {
          const cand = Object.values(room.properties).find((p) => p.ownerId === bot.id && !p.mortgaged);
          if (cand) {
            const r = room.usePerk(bot.id, i, { tileId: cand.tileId });
            if (r.ok) return { acted: true, action: 'use_perk', botId: bot.id };
          }
        }
      }
    }

    // 3. End turn cleanly
    const endRes = room.endTurn(bot.id);
    if (!endRes.ok) {
      room.pendingBuild = null;
      room._advanceTurnToNextAlive();
    }
    return { acted: true, action: 'end_turn', botId: bot.id };
  }

  return { acted: false };
}
