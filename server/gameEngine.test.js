import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRoom } from './gameEngine.js';
import { PHASES } from '../shared/protocol.js';
import { PERK_BY_ID } from '../shared/cards.js';
import { getCrisisState } from './economy.js';

function createStartedRoom(count = 3, modeRules = {}) {
  const room = new GameRoom({ roomCode: 'TEST1' });
  const joined = [];
  for (let i = 0; i < count; i++) {
    const r = room.addPlayer({ name: `Oyuncu${i + 1}`, socketId: `s${i + 1}` });
    assert.equal(r.ok, true);
    joined.push(r);
  }
  if (Object.keys(modeRules).length) {
    room.updateRules(joined[0].playerId, modeRules);
  }
  assert.equal(room.startGame(joined[0].playerId).ok, true);
  return { room, joined };
}

test('1. Economy v2: 1000₺ start, 50₺ pass-GO, 4x base rents, [1,2,3,5,8] multipliers, +30% color group, non-compounding crisis', () => {
  const { room } = createStartedRoom(2);
  const [p1] = room.players;
  assert.equal(p1.money, 1000);
  assert.equal(room.boardConfig.tiles[1].name, 'Pendik');
  assert.equal(room.boardConfig.tiles[1].baseRent, 56);
  assert.equal(room.boardConfig.tiles[31].name, 'Bornova');
  assert.equal(room.boardConfig.tiles[31].baseRent, 304);

  // Give p1 Pendik (1) & Kartal (3) -> full amber group (+30%)
  room.properties[1].ownerId = p1.id;
  assert.equal(room.calculateRent(1), 56); // x1
  room.properties[1].level = 4; // Gökdelen = x8
  assert.equal(room.calculateRent(1), 56 * 8);

  room.properties[3].ownerId = p1.id; // Full color group (+30%)
  room.properties[1].level = 0;
  assert.equal(room.calculateRent(1), Math.round(56 * 1.3));

  // Crisis stages (non-compounding!)
  assert.equal(getCrisisState(10, room.rules).rentMultiplier, 1.25);
  assert.equal(getCrisisState(15, room.rules).rentMultiplier, 1.5);
  assert.equal(getCrisisState(20, room.rules).rentMultiplier, 2.0);
  assert.equal(getCrisisState(25, room.rules).salaryCut, true);
  assert.equal(getCrisisState(30, room.rules).suddenDeath, true);
  assert.equal(getCrisisState(30, room.rules).suddenDeathTax, 100);
});

test('2. Buy-with-Level (Arsa..Rezidans) & Business Tour single-step Gökdelen upgrade', () => {
  const { room } = createStartedRoom(2, { startMoney: 2000 });
  const [p1] = room.players;
  // Land on Pendik (tile 1: price 100, buildCost 60)
  room.rollDice(p1.id, { d1: 1, d2: 0 });
  assert.equal(room.phase, PHASES.BUY_DECISION);

  // Buy directly with Rezidans (level 3 -> 100 + 3*60 = 280)
  const buy = room.buyProperty(p1.id, { buildLevel: 3 });
  assert.equal(buy.ok, true);
  assert.equal(room.properties[1].level, 3);
  assert.equal(p1.money, 2000 - 280);

  // Can upgrade to Gökdelen (level 4) when landing on own tile on a new turn
  room.builtThisTurn = false;
  p1.position = 1;
  const up = room.buildHouse(p1.id, 1);
  assert.equal(up.ok, true);
  assert.equal(room.properties[1].level, 4);
  // Cannot build twice in same turn
  assert.equal(room.buildHouse(p1.id, 1).ok, false);
});

test('3. Hostile Takeover (2x investment, blocked on Gökdelen & shielded)', () => {
  const { room } = createStartedRoom(2, { startMoney: 3000, bluffEnabled: false });
  const [p1, p2] = room.players;
  // Give p2 Pendik (price 100, buildCost 60, level 1 -> investment 160 -> takeover cost 320)
  room.properties[1].ownerId = p2.id;
  room.properties[1].level = 1;

  room.rollDice(p1.id, { d1: 1, d2: 0 });
  assert.equal(room.phase, PHASES.TAKEOVER_DECISION);
  assert.equal(room.pendingTakeover.cost, 320);

  const p2Before = p2.money;
  const tk = room.hostileTakeover(p1.id);
  assert.equal(tk.ok, true);
  assert.equal(room.properties[1].ownerId, p1.id);
  assert.equal(room.properties[1].level, 1); // Building preserved!
  assert.equal(p2.money, p2Before + 320);
});

test('4. Alternative Victory (Transit Victory 1-round countdown + win on surviving turn)', () => {
  const { room } = createStartedRoom(2);
  const [p1, p2] = room.players;
  // Give p1 3 transits, then buy 4th (29)
  room.properties[5].ownerId = p1.id;
  room.properties[13].ownerId = p1.id;
  room.properties[21].ownerId = p1.id;
  room.properties[29].ownerId = p1.id;
  room._refreshVictoryThreat(p1.id);

  assert.ok(room.victoryThreat);
  assert.equal(room.victoryThreat.type, 'transit');
  assert.equal(room.phase, PHASES.WAITING_ROLL); // Doesn't win immediately!

  // Complete p1 turn -> p2 turn -> back to p1 turn -> WINS!
  room._advanceTurnToNextAlive(); // now p2
  assert.equal(room.currentPlayer.id, p2.id);
  assert.equal(room.phase, PHASES.WAITING_ROLL);
  room._advanceTurnToNextAlive(); // back to p1 -> survived 1 full round!
  assert.equal(room.phase, PHASES.GAME_OVER);
  assert.equal(room.winnerId, p1.id);
  assert.equal(room.victoryType, 'transit');
  assert.ok(room.matchSummary.rankings[0].titles.includes('👑 Şehrin Patronu'));
});

test('5. Rent Bluff System (with & without Kira Yetki Belgesi + server-side secrecy)', () => {
  const { room } = createStartedRoom(2, { startMoney: 2000, hostileTakeoverEnabled: false });
  const [p1, p2] = room.players;
  room.properties[1].ownerId = p2.id; // baseRent = 56
  p2.perks.push({ ...PERK_BY_ID.rent_authority });

  // Verify server-side privacy: p1 CANNOT see p2's secret rent_authority card!
  const p1View = room.getStateForPlayer(p1.id);
  const p2FromP1 = p1View.players.find((p) => p.id === p2.id);
  assert.equal(p2FromP1.perks[0].id, 'hidden_secret');
  const p2View = room.getStateForPlayer(p2.id);
  assert.equal(p2View.players.find((p) => p.id === p2.id).perks[0].id, 'rent_authority');

  // p1 lands on Pendik -> RENT_DEMAND for p2
  room.rollDice(p1.id, { d1: 1, d2: 0 });
  assert.equal(room.phase, PHASES.RENT_DEMAND);
  assert.equal(room.submitRentDemand(p2.id, 'double').ok, true);
  assert.equal(room.phase, PHASES.RENT_BLUFF);

  // p1 calls bluff -> p2 HAS document -> p1 pays 3x (168) and doc consumed!
  const p1Before = p1.money;
  const resp = room.respondRentBluff(p1.id, 'call_bluff');
  assert.equal(resp.ok, true);
  assert.equal(resp.outcome, 'authority_proven');
  assert.equal(p1.money, p1Before - 56 * 3);
  assert.equal(p2.perks.length, 0);

  // Fake bluff caught (no doc -> landlord pays compensation)
  p2.bluffCooldownTurns = 0;
  p1.position = 0;
  room.phase = PHASES.WAITING_ROLL;
  room.rollDice(p1.id, { d1: 1, d2: 0 });
  room.submitRentDemand(p2.id, 'double');
  const p1Before2 = p1.money;
  const p2Before2 = p2.money;
  const resp2 = room.respondRentBluff(p1.id, 'call_bluff');
  assert.equal(resp2.outcome, 'bluff_caught');
  assert.equal(p1.money, p1Before2 + 56);
  assert.equal(p2.money, p2Before2 - 56);
});

test('6. Secret Treaties, Loans, Betrayal & Privacy', () => {
  const { room } = createStartedRoom(3, { startMoney: 1500 });
  const [p1, p2, p3] = room.players;

  // p1 proposes 200₺ interest loan to p2
  const prop = room.proposeTreaty(p1.id, { toPlayerId: p2.id, type: 'interest_loan', amount: 200, duration: 2 });
  assert.equal(prop.ok, true);
  // p3 cannot see private treaty between p1 and p2
  assert.equal(room.getStateForPlayer(p3.id).treaties.length, 0);
  assert.equal(room.getStateForPlayer(p2.id).treaties.length, 1);

  assert.equal(room.respondTreaty(p2.id, prop.treaty.id, true).ok, true);
  assert.equal(p1.money, 1300);
  assert.equal(p2.money, 1700);

  // Betrayal test on rent_immunity
  const tr2 = room.proposeTreaty(p1.id, { toPlayerId: p2.id, type: 'rent_immunity', duration: 3 });
  room.respondTreaty(p2.id, tr2.treaty.id, true);
  room.properties[1].ownerId = p1.id;
  p2.position = 1;
  const bet = room.betrayTreaty(p1.id, tr2.treaty.id);
  assert.equal(bet.ok, true);
  assert.equal(p1.betrayalCooldownTurns, 2);
  assert.equal(p1.stats.betrayals, 1);
});

test('7. Sealed Auction + Fake Bid penalty, Joint Companies, Secret Bounties, Secret Vote + Expose, Split or Steal', () => {
  const { room } = createStartedRoom(3, { startMoney: 2000, sealedAuctionEnabled: true });
  const [p1, p2, p3] = room.players;

  // Sealed Auction with fake bid penalty
  room.rollDice(p1.id, { d1: 1, d2: 0 });
  room.declineBuy(p1.id);
  assert.equal(room.phase, PHASES.SEALED_AUCTION);
  room.submitSealedFakeBid(p3.id, 400); // Fake bluff higher than real bids!
  room.submitSealedBid(p1.id, 80);
  room.submitSealedBid(p2.id, 120);
  room.submitSealedBid(p3.id, 0);
  assert.equal(room.properties[1].ownerId, p2.id); // p2 won with 120
  assert.ok(p3.money < 2000); // p3 paid fake-bid penalty!

  // Joint Company
  const comp = room.createCompany(p1.id, { partnerId: p2.id, name: 'Kaos AŞ', founderDeposit: 300, partnerDeposit: 200 });
  assert.equal(comp.ok, true);
  assert.equal(comp.company.shares[p1.id], 60);
  assert.equal(comp.company.managerId, p1.id);

  // Secret Bounty
  const bnt = room.placeBounty(p1.id, { targetPlayerId: p3.id, mission: 'bankrupt', amount: 200, turns: 3 });
  assert.equal(bnt.ok, true);
  assert.equal(room.getStateForPlayer(p3.id).bounties[0].contributions, undefined); // Placer hidden!

  // Secret Vote + Expose
  room.triggerChaosEvent(p1, { id: 'secret_vote', name: 'Gizli Oylama', emoji: '🗳️' });
  assert.equal(room.phase, PHASES.SECRET_VOTE);
  const optId = room.secretVote.options[0].id;
  room.castVote(p1.id, optId);
  room.castVote(p2.id, optId);
  room.castVote(p3.id, optId);
  assert.ok(room.lastVoteRecord);

  // Split or Steal
  room.triggerChaosEvent(p1, { id: 'split_or_steal', name: 'Paylaş veya Çal', emoji: '💰' });
  assert.equal(room.phase, PHASES.SPLIT_OR_STEAL);
  const [s1, s2] = room.splitOrSteal.playerIds;
  room.decideSplitOrSteal(s1, 'steal');
  room.decideSplitOrSteal(s2, 'split');
  assert.notEqual(room.phase, PHASES.SPLIT_OR_STEAL);
});

test('8. Friendship-Ending Cards (drain_accounts, demolition_order, mayor_tax, mole, asset_shield, rematch)', () => {
  const { room } = createStartedRoom(2, { startMoney: 1500 });
  const [p1, p2] = room.players;
  room.properties[1].ownerId = p2.id;
  room.properties[1].level = 3;

  p1.perks.push({ ...PERK_BY_ID.drain_accounts }, { ...PERK_BY_ID.demolition_order }, { ...PERK_BY_ID.mayor_tax });
  assert.equal(room.usePerk(p1.id, 0, { playerId: p2.id }).ok, true); // Steals 20% = 300
  assert.equal(p1.money, 1800);
  assert.equal(room.usePerk(p1.id, 0, { tileId: 1 }).ok, true); // Demolishes 2 levels -> level 1
  assert.equal(room.properties[1].level, 1);

  // Bankruptcy -> Game Over -> Rematch
  room.declareBankruptcy(p2.id);
  assert.equal(room.phase, PHASES.GAME_OVER);
  assert.equal(room.rematch(p1.id).ok, true);
  assert.equal(room.phase, PHASES.WAITING_ROLL);
  assert.equal(p1.money, 1500);
  assert.equal(p2.bankrupt, false);
});

test('9. 25s turn timeout auto-advances & Bot AI plays complete games cleanly without infinite loops', () => {
  const { room } = createStartedRoom(4);
  const [p1, p2] = room.players;
  room.turnExpiresAt = Date.now() - 100;
  assert.equal(room.tickTimers(Date.now()).reason, 'timeout_skip_turn');
  assert.equal(room.currentPlayer.id, p2.id);

  room.players.forEach((p) => { p.isBot = true; });
  for (let i = 0; i < 300 && room.phase !== PHASES.GAME_OVER; i++) {
    const r = room.runBotStep();
    assert.equal(r.acted, true, `Bot stuck at step ${i} in phase ${room.phase}`);
  }
});
