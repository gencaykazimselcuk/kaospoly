import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRoom, createRoomCode } from './gameEngine.js';
import { PHASES } from '../shared/protocol.js';
import { CHAOS_BY_ID, PENALTY_BY_ID, PERK_BY_ID } from '../shared/cards.js';
import { MAX_PLAYERS, createDefaultBoardConfig } from '../shared/boardConfig.js';

function createStartedRoom(playerCount = 3, options = {}) {
  const events = [];
  const room = new GameRoom({
    roomCode: 'TEST1',
    onEvent: (ev) => events.push(ev),
    rng: options.rng || (() => 0.1),
  });
  const joined = [];
  for (let i = 0; i < playerCount; i++) {
    const res = room.addPlayer({
      name: `Oyuncu${i + 1}`,
      socketId: `sock_${i + 1}`,
    });
    assert.equal(res.ok, true);
    joined.push(res);
  }
  const startRes = room.startGame(joined[0].playerId);
  assert.equal(startRes.ok, true);
  return { room, joined, events };
}

test('1. Room creation, 2..8 players join, max 8 enforced, reconnect & board sanitization', () => {
  const code = createRoomCode();
  assert.equal(typeof code, 'string');
  assert.equal(code.length, 5);

  const room = new GameRoom({ roomCode: code });
  const p1 = room.addPlayer({ name: 'Ali', socketId: 's1' });
  assert.equal(p1.ok, true);
  assert.equal(room.hostId, p1.playerId);

  // Cannot start with 1 player
  assert.equal(room.startGame(p1.playerId).ok, false);

  // Board customization (non-host rejected, host sanitized)
  const p2 = room.addPlayer({ name: 'Veli', socketId: 's2' });
  assert.equal(room.updateBoardConfig(p2.playerId, { themeName: 'Hack' }).ok, false);

  const customCfg = createDefaultBoardConfig();
  customCfg.themeName = '  İstanbul Kaos  ';
  customCfg.currencySymbol = '₺';
  customCfg.startMoney = 2000;
  customCfg.passGoBonus = 300;
  customCfg.buildingNames = ['Kulübe', 'Bina', 'Kule', 'Saray'];
  customCfg.tiles[1].name = 'Kadıköy';
  customCfg.tiles[1].price = 99999; // clamped to 2000
  const upd = room.updateBoardConfig(p1.playerId, customCfg);
  assert.equal(upd.ok, true);
  assert.equal(room.boardConfig.themeName, 'İstanbul Kaos');
  assert.equal(room.boardConfig.startMoney, 2000);
  assert.equal(room.boardConfig.tiles[1].name, 'Kadıköy');
  assert.equal(room.boardConfig.tiles[1].price, 2000);

  // Add bots and players up to MAX_PLAYERS (8)
  const botRes = room.addBot(p1.playerId);
  assert.equal(botRes.ok, true);
  assert.equal(room.removeBot(p1.playerId, botRes.playerId).ok, true);

  for (let i = 3; i <= MAX_PLAYERS; i++) {
    assert.equal(room.addPlayer({ name: `P${i}`, socketId: `s${i}` }).ok, true);
  }
  assert.equal(room.players.length, MAX_PLAYERS);

  // 9th player rejected
  const ninth = room.addPlayer({ name: 'Overflow', socketId: 's9' });
  assert.equal(ninth.ok, false);

  // Distinct colors & pawn styles across 8 players
  const colors = new Set(room.players.map((p) => p.color));
  const pawns = new Set(room.players.map((p) => p.pawnStyle));
  assert.equal(colors.size, MAX_PLAYERS);
  assert.equal(pawns.size, MAX_PLAYERS);

  // Public state never exposes secret tokens or socketIds
  const pub = room.getPublicState();
  for (const p of pub.players) {
    assert.equal('token' in p, false);
    assert.equal('socketId' in p, false);
  }

  // Disconnect & Rejoin
  room.disconnectSocket('s2');
  assert.equal(room.getPublicState().players[1].connected, false);
  assert.equal(room.rejoinPlayer(p2.playerId, 'wrong_token', 's2_new').ok, false);
  const rejoin = room.rejoinPlayer(p2.playerId, p2.token, 's2_new');
  assert.equal(rejoin.ok, true);
  assert.equal(room.getPublicState().players[1].connected, true);
});

test('2. Deterministic dice, pass GO salary, Karantina bail/doubles, 3 doubles jail, start & pot', () => {
  const { room, joined } = createStartedRoom(2);
  const p1Id = joined[0].playerId;
  const p1 = room.players[0];

  // Move p1 to tile 30, roll 1+2 = 3 -> lands on tile 1 (passed GO!)
  p1.position = 30;
  const startMoney = p1.money;
  const roll = room.rollDice(p1Id, { d1: 1, d2: 2 });
  assert.equal(roll.ok, true);
  assert.equal(roll.passedGo, true);
  assert.equal(p1.position, 1);
  assert.equal(p1.money, startMoney + room.boardConfig.passGoBonus);
  assert.equal(room.phase, PHASES.BUY_DECISION);
  assert.equal(room.buyProperty(p1Id).ok, true);
  assert.equal(room.endTurn(p1Id).ok, true);

  // Player 2 lands on KAOS MEYDANI (tile 16) and collects pot
  const p2Id = joined[1].playerId;
  const p2 = room.players[1];
  room.pot = 350;
  p2.position = 10;
  const p2MoneyBefore = p2.money;
  room.rollDice(p2Id, { d1: 2, d2: 4 });
  assert.equal(p2.position, 16);
  assert.equal(p2.money, p2MoneyBefore + 350);
  assert.equal(room.pot, 50);
  room.endTurn(p2Id);

  // Player 1 lands directly on START (tile 0): gets passGoBonus + 50 bonus
  p1.position = 29;
  const p1BeforeStart = p1.money;
  room.rollDice(p1Id, { d1: 1, d2: 2 });
  assert.equal(p1.position, 0);
  assert.equal(p1.money, p1BeforeStart + room.boardConfig.passGoBonus + 50);
  room.endTurn(p1Id);

  // Player 2: 3 consecutive doubles -> Karantina!
  p2.position = 0;
  room.rollDice(p2Id, { d1: 4, d2: 4 }); // tile 8 (visiting jail), double #1
  assert.equal(room.canRollAgain, true);
  assert.equal(room.phase, PHASES.WAITING_ROLL);
  room.rollDice(p2Id, { d1: 4, d2: 4 }); // tile 16 (free parking), double #2
  assert.equal(room.canRollAgain, true);
  assert.equal(room.phase, PHASES.WAITING_ROLL);
  const third = room.rollDice(p2Id, { d1: 2, d2: 2 }); // double #3 -> Karantina!
  assert.equal(third.jailedForTriples, true);
  assert.equal(p2.position, 8);
  assert.equal(p2.jailTurns, 2);
  assert.equal(room.canRollAgain, false);
  room.endTurn(p2Id);

  // Player 1 jailed -> pays bail and moves
  p1.position = 8;
  p1.jailTurns = 2;
  const moneyBeforeBail = p1.money;
  const bailRes = room.payBail(p1Id);
  assert.equal(bailRes.ok, true);
  assert.equal(p1.jailTurns, 0);
  assert.equal(p1.money, moneyBeforeBail - room.boardConfig.jailBail);
  room.rollDice(p1Id, { d1: 1, d2: 3 }); // tile 12 (discovery tile + buy decision)
  assert.equal(p1.position, 12);
  assert.equal(p1.perks.length, 1); // First-visit discovery bonus on amber/magenta highest tile 12!
  room.buyProperty(p1Id);
  room.endTurn(p1Id);

  // Player 2 in jail: rolls doubles -> freed and moves immediately!
  assert.equal(p2.jailTurns, 2);
  room.rollDice(p2Id, { d1: 3, d2: 3 }); // moves from 8 -> 14
  assert.equal(p2.jailTurns, 0);
  assert.equal(p2.position, 14);
});

test('3. Property purchase, rent calculation (monopoly, buildings, festival, inflation, shield, wiretap)', () => {
  const { room, joined } = createStartedRoom(3);
  const [p1, p2, p3] = room.players;

  // Give p1 full amber monopoly (tiles 1 & 3)
  room.properties[1].ownerId = p1.id;
  room.properties[3].ownerId = p1.id;

  // Level 0 with monopoly -> baseRent (14) * 1.5 = 21
  assert.equal(room.calculateRent(1), 21);

  // Business Tour rule: must stand on tile 1 to build, max once per turn
  const bWrongPos = room.buildHouse(p1.id, 1);
  assert.equal(bWrongPos.ok, false);
  p1.position = 1;

  // Build level 1 on tile 1 -> baseRent (14) * 2.2 = 31
  const b1 = room.buildHouse(p1.id, 1);
  assert.equal(b1.ok, true);
  assert.equal(room.properties[1].level, 1);
  assert.equal(room.calculateRent(1), Math.round(14 * 2.2));

  // Second build in same turn is rejected
  const bTwice = room.buildHouse(p1.id, 1);
  assert.equal(bTwice.ok, false);

  // Add festival (+50%) and inflation (+30%)
  room.properties[1].festivalTurns = 2;
  room.activeChaos.push({ id: 'inflation_shock', name: 'Enflasyon', emoji: '🔥', turnsLeft: 2 });
  const expectedHighRent = Math.round(Math.round(Math.round(14 * 2.2) * 1.5) * 1.3);
  assert.equal(room.calculateRent(1), expectedHighRent);

  // Transit rent scaling (2 transits -> 30 * 2 = 60, + inflation 30% -> 78)
  room.properties[5].ownerId = p1.id;
  room.properties[13].ownerId = p1.id;
  assert.equal(room.calculateRent(5), Math.round(60 * 1.3));

  // P3 attaches wiretap to tile 1, P2 activates mafiaShield, P2 lands on tile 1!
  room.properties[1].wiretapOwnerId = p3.id;
  p2.buffs.mafiaShield = true;

  // Advance turn to P2
  room.currentPlayerIndex = 1;
  room.phase = PHASES.WAITING_ROLL;
  p2.position = 30;

  const p1Before = p1.money;
  const p2Before = p2.money;
  const p3Before = p3.money;

  // Roll 1+2 = 3 -> lands on tile 1 (passes GO +200 first!)
  room.rollDice(p2.id, { d1: 1, d2: 2 });
  const shieldedRent = Math.round(expectedHighRent * 0.5);
  const wiretapCut = Math.round(shieldedRent * 0.3);

  assert.equal(p2.buffs.mafiaShield, false);
  assert.equal(room.properties[1].wiretapOwnerId, null);
  assert.equal(p2.money, p2Before + room.boardConfig.passGoBonus - shieldedRent);
  assert.equal(p1.money, p1Before + (shieldedRent - wiretapCut));
  assert.equal(p3.money, p3Before + wiretapCut);

  // Sell house & mortgage / unmortgage
  room.currentPlayerIndex = 0;
  room.phase = PHASES.TURN_ACTIONS;
  const p1BeforeSell = p1.money;
  assert.equal(room.sellHouse(p1.id, 1).ok, true);
  assert.equal(room.properties[1].level, 0);
  assert.equal(p1.money, p1BeforeSell + 30);

  const p1BeforeMort = p1.money;
  assert.equal(room.toggleMortgage(p1.id, 1).ok, true);
  assert.equal(room.properties[1].mortgaged, true);
  assert.equal(p1.money, p1BeforeMort + 50);

  assert.equal(room.toggleMortgage(p1.id, 1).ok, true);
  assert.equal(room.properties[1].mortgaged, false);
  assert.equal(p1.money, p1BeforeMort + 50 - 55);
});

test('4. Live auction flow (decline buy -> bids -> pass -> winner gets property)', () => {
  const { room, joined } = createStartedRoom(3);
  const [p1, p2, p3] = room.players;

  // P1 lands on tile 6 (price 140) and declines -> auction starts at floor(140*0.4) = 56
  p1.position = 3;
  room.rollDice(p1.id, { d1: 1, d2: 2 });
  assert.equal(room.phase, PHASES.BUY_DECISION);
  assert.equal(room.declineBuy(p1.id).ok, true);
  assert.equal(room.phase, PHASES.AUCTION);
  assert.equal(room.auction.startingBid, 56);

  // P2 bids 60, P3 bids 80, P1 passes, P2 passes -> P3 wins for 80!
  assert.equal(room.auctionBid(p2.id, 60).ok, true);
  assert.equal(room.auctionBid(p3.id, 65).ok, false); // must be >= 70
  assert.equal(room.auctionBid(p3.id, 80).ok, true);
  assert.equal(room.auctionPass(p3.id).ok, false); // highest bidder cannot pass
  assert.equal(room.auctionPass(p1.id).ok, true);

  const p3Before = p3.money;
  assert.equal(room.auctionPass(p2.id).ok, true);

  assert.equal(room.auction, null);
  assert.equal(room.properties[6].ownerId, p3.id);
  assert.equal(p3.money, p3Before - 80);
  assert.equal(room.phase, PHASES.TURN_ACTIONS);
});

test('5. All 10 Perk Cards work accurately', () => {
  // Use RNG returning 0.0 so normal roll would be 1+1, proving loaded_dice clamps to 4+4!
  const { room } = createStartedRoom(2, { rng: () => 0.0 });
  const [p1, p2] = room.players;

  // 1) loaded_dice
  p1.perks.push({ ...PERK_BY_ID.loaded_dice });
  assert.equal(room.usePerk(p1.id, 0).ok, true);
  assert.equal(p1.buffs.loadedDice, true);
  const loadedRoll = room.rollDice(p1.id);
  assert.equal(loadedRoll.d1 >= 4 && loadedRoll.d2 >= 4, true);
  assert.equal(p1.buffs.loadedDice, false);

  // Reset phase to TURN_ACTIONS for remaining perks
  room.phase = PHASES.TURN_ACTIONS;
  room.canRollAgain = false;

  // 2) illegal_wire
  room.properties[9].ownerId = p2.id;
  p1.perks.push({ ...PERK_BY_ID.illegal_wire });
  assert.equal(room.usePerk(p1.id, 0, { tileId: 9 }).ok, true);
  assert.equal(room.properties[9].wiretapOwnerId, p1.id);

  // 3) mafia_shield
  p1.perks.push({ ...PERK_BY_ID.mafia_shield });
  assert.equal(room.usePerk(p1.id, 0).ok, true);
  assert.equal(p1.buffs.mafiaShield, true);

  // 4) free_contractor (works even without full monopoly!)
  room.properties[1].ownerId = p1.id;
  p1.perks.push({ ...PERK_BY_ID.free_contractor });
  assert.equal(room.usePerk(p1.id, 0, { tileId: 1 }).ok, true);
  assert.equal(room.properties[1].level, 1);

  // 5) tourist_boom
  p1.perks.push({ ...PERK_BY_ID.tourist_boom });
  assert.equal(room.usePerk(p1.id, 0, { tileId: 1 }).ok, true);
  assert.equal(room.properties[1].festivalTurns, 3);

  // 6) haggler
  p1.perks.push({ ...PERK_BY_ID.haggler });
  assert.equal(room.usePerk(p1.id, 0).ok, true);
  assert.equal(p1.buffs.haggler, true);

  // 7) ufo_teleport -> teleport to unowned tile 3 (price 120) and buy with 25% haggler discount (90)
  p1.perks.push({ ...PERK_BY_ID.ufo_teleport });
  const p1MoneyBeforeUfo = p1.money;
  assert.equal(room.usePerk(p1.id, 0, { tileId: 3 }).ok, true);
  assert.equal(p1.position, 3);
  assert.equal(room.phase, PHASES.BUY_DECISION);
  assert.equal(room.pendingBuy.discountedPrice, 90);
  assert.equal(room.buyProperty(p1.id).ok, true);
  assert.equal(p1.money, p1MoneyBeforeUfo - 90);
  assert.equal(p1.buffs.haggler, false);
  p1.perks = []; // clear discovery perk from tile 3

  // 8) garnish_salary
  p1.perks.push({ ...PERK_BY_ID.garnish_salary });
  assert.equal(room.usePerk(p1.id, 0, { playerId: p2.id }).ok, true);
  assert.equal(p2.buffs.garnishedBy, p1.id);

  // 9) secret_tunnel (+16 across the board from 3 -> 19)
  // Give p1 uno_reverse first to also test #10 uno_reverse reflection when landing on tile 19 (penalty)!
  p1.perks.push({ ...PERK_BY_ID.uno_reverse });
  // Passive check: manual use rejected
  assert.equal(room.usePerk(p1.id, 0).ok, false);

  p1.perks.push({ ...PERK_BY_ID.secret_tunnel });
  const p2BeforeReflect = p2.money;
  assert.equal(
    room.usePerk(p1.id, 1, null, { forcedCardId: 'public_service' }).ok,
    true
  );
  assert.equal(p1.position, 19);
  // uno_reverse was consumed and reflected public_service onto p2!
  assert.equal(p1.perks.length, 0);
  assert.equal(p2.money, p2BeforeReflect - 45);

  // Verify garnish_salary triggers when P2 passes GO
  room.endTurn(p1.id);
  p2.position = 30;
  const p1BeforeGarnish = p1.money;
  const p2BeforeGarnish = p2.money;
  room.rollDice(p2.id, { d1: 1, d2: 2 }); // tile 1 -> passes GO!
  const cut = Math.round(room.boardConfig.passGoBonus * 0.35);
  assert.equal(p2.buffs.garnishedBy, null);
  assert.equal(p1.money >= p1BeforeGarnish + cut, true); // also receives rent on tile 1
  assert.equal(p2.money < p2BeforeGarnish + room.boardConfig.passGoBonus, true);
});

test('6. All 10 Absurd Penalty Cards work accurately', () => {
  const { room } = createStartedRoom(3);
  const [p1, p2, p3] = room.players;

  // 1) zoning_cancel (demolishes highest building; if none -> -90)
  room.properties[1].ownerId = p1.id;
  room.properties[1].level = 2;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.zoning_cancel);
  assert.equal(room.properties[1].level, 1);

  const p2Money = p2.money;
  room.triggerPenaltyCard(p2, PENALTY_BY_ID.zoning_cancel);
  assert.equal(p2.money, p2Money - 90);

  // 2) wrong_dolmus (teleports to opponent cheapest property + 40 fee + pays rent)
  room.properties[9].ownerId = p2.id;
  const p1MoneyBeforeDolmus = p1.money;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.wrong_dolmus);
  assert.equal(p1.position, 9);
  assert.equal(p1.money, p1MoneyBeforeDolmus - 40 - 24); // 40 fee + 24 rent on tile 9

  // 3) crypto_crash (-15% max 220 + Batık Coin NFT badge)
  p1.money = 1000;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.crypto_crash);
  assert.equal(p1.money, 850);
  assert.equal(p1.badges.includes('Batık Coin NFT'), true);

  // 4) robin_hood
  p1.money = 1000;
  p2.money = 500;
  p3.money = 2000;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.robin_hood);
  assert.equal(p1.money, 900);
  assert.equal(p2.money, 600);
  // When poorest triggers it, richest pays!
  room.triggerPenaltyCard(p2, PENALTY_BY_ID.robin_hood);
  assert.equal(p3.money, 1900);
  assert.equal(p2.money, 700);

  // 5) crab_walk -> moves backwards!
  p1.position = 10;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.crab_walk);
  assert.equal(p1.debuffs.crabWalkTurns, 2);
  room.currentPlayerIndex = 0;
  room.phase = PHASES.WAITING_ROLL;
  room.rollDice(p1.id, { d1: 1, d2: 2 }); // backwards 3 from 10 -> 7
  assert.equal(p1.position, 7);
  assert.equal(p1.debuffs.crabWalkTurns, 1);

  // 6) seal_property -> most valuable property sealed for 2 turns (no rent collected)
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.seal_property);
  assert.equal(room.properties[1].sealedTurns, 2);

  // 7) heavy_weight -> halved movement ceil((d1+d2)/2)
  p1.debuffs.crabWalkTurns = 0;
  p1.position = 1;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.heavy_weight);
  assert.equal(p1.debuffs.heavyWeightTurns, 1);
  room.phase = PHASES.WAITING_ROLL;
  room.rollDice(p1.id, { d1: 2, d2: 5 }); // total 7 -> ceil(7/2) = 4 -> 1 + 4 = 5 (Durak 1)
  assert.equal(p1.position, 5);
  assert.equal(p1.debuffs.heavyWeightTurns, 0);

  // 8) tax_collector -> spawns and chases target; catches target for 120 fine into pot
  p1.position = 10;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.tax_collector);
  assert.notEqual(room.taxCollector, null);
  assert.equal(room.taxCollector.targetPlayerId, p1.id);
  // Place taxCollector 2 tiles behind destination tile 14 (non-discovery tile)
  room.taxCollector.justSpawned = false;
  room.taxCollector.tileId = 12; // 2 away from 14!
  const p1BeforeCatch = p1.money;
  const potBeforeCatch = room.pot;
  room.phase = PHASES.WAITING_ROLL;
  room.rollDice(p1.id, { d1: 1, d2: 3 }); // moves to 14, taxCollector moves min(2, 2..4)=2 -> catches at 14!
  assert.equal(room.taxCollector, null);
  assert.equal(p1.money, p1BeforeCatch - 120);
  assert.equal(room.pot, potBeforeCatch + 120);

  // 9) public_service -> pays 45 to every other active player
  const p1PubBefore = p1.money;
  const p2PubBefore = p2.money;
  const p3PubBefore = p3.money;
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.public_service);
  assert.equal(p1.money, p1PubBefore - 90);
  assert.equal(p2.money, p2PubBefore + 45);
  assert.equal(p3.money, p3PubBefore + 45);

  // 10) forced_quarantine -> tile 8, jailTurns 2
  room.triggerPenaltyCard(p1, PENALTY_BY_ID.forced_quarantine);
  assert.equal(p1.position, 8);
  assert.equal(p1.jailTurns, 2);
});

test('7. All 6 Chaos Events, Player-to-Player Trading, Bankruptcy -> Game Over & Bot AI', () => {
  const { room } = createStartedRoom(3);
  const [p1, p2, p3] = room.players;

  // Chaos 1: inflation_shock
  room.triggerChaosEvent(p1, CHAOS_BY_ID.inflation_shock);
  assert.equal(room.activeChaos.some((c) => c.id === 'inflation_shock'), true);

  // Chaos 2: earthquake (p1 has building -> demolished; p2/p3 no buildings -> +50 aid)
  room.properties[1].ownerId = p1.id;
  room.properties[1].level = 1;
  const p2BeforeEq = p2.money;
  room.triggerChaosEvent(p1, CHAOS_BY_ID.earthquake);
  assert.equal(room.properties[1].level, 0);
  assert.equal(p2.money, p2BeforeEq + 50);

  // Chaos 3: musical_chairs (rotates positions)
  p1.position = 1;
  p2.position = 10;
  p3.position = 20;
  room.triggerChaosEvent(p1, CHAOS_BY_ID.musical_chairs);
  assert.equal(p1.position, 10);
  assert.equal(p2.position, 20);
  assert.equal(p3.position, 1);

  // Chaos 4: election_bonus (richest gets +25, others +100)
  p1.money = 1000;
  p2.money = 1000;
  p3.money = 2500;
  room.triggerChaosEvent(p1, CHAOS_BY_ID.election_bonus);
  assert.equal(p1.money, 1100);
  assert.equal(p2.money, 1100);
  assert.equal(p3.money, 2525);

  // Chaos 5: festival_freeze (active + everyone pays 50 to pot)
  const potBefore = room.pot;
  room.triggerChaosEvent(p1, CHAOS_BY_ID.festival_freeze);
  assert.equal(room.pot, potBefore + 150);
  assert.equal(room.activeChaos.some((c) => c.id === 'festival_freeze'), true);

  // Chaos 6: tax_the_rich (richest pays 110 to pot)
  const p3BeforeTax = p3.money;
  room.triggerChaosEvent(p1, CHAOS_BY_ID.tax_the_rich);
  assert.equal(p3.money, p3BeforeTax - 110);

  // Player-to-Player Trade (cash + unbuilt property + perk card)
  room.properties[3].ownerId = p2.id;
  p1.perks.push({ ...PERK_BY_ID.mafia_shield });
  p2.perks.push({ ...PERK_BY_ID.haggler });

  const p1BeforeTrade = p1.money;
  const p2BeforeTrade = p2.money;
  const propRes = room.proposeTrade(p1.id, {
    toPlayerId: p2.id,
    offerMoney: 100,
    requestMoney: 0,
    offerTiles: [1],
    requestTiles: [3],
    offerPerkIndices: [0],
    requestPerkIndices: [0],
  });
  assert.equal(propRes.ok, true);
  assert.equal(room.pendingTrades.length, 1);

  const accRes = room.respondTrade(p2.id, propRes.trade.id, true);
  assert.equal(accRes.ok, true);
  assert.equal(room.properties[1].ownerId, p2.id);
  assert.equal(room.properties[3].ownerId, p1.id);
  assert.equal(p1.money, p1BeforeTrade - 100);
  assert.equal(p2.money, p2BeforeTrade + 100);
  assert.equal(p1.perks[0].id, 'haggler');
  assert.equal(p2.perks[0].id, 'mafia_shield');

  // Bankruptcy -> Game Over when 1 survivor remains
  p2.debtCreditorId = p1.id;
  assert.equal(room.declareBankruptcy(p2.id).ok, true);
  assert.equal(p2.bankrupt, true);
  assert.equal(room.properties[1].ownerId, p1.id); // transferred to creditor p1!
  assert.notEqual(room.phase, PHASES.GAME_OVER);

  const finalRes = room.declareBankruptcy(p3.id);
  assert.equal(finalRes.ok, true);
  assert.equal(finalRes.gameOver, true);
  assert.equal(room.phase, PHASES.GAME_OVER);
  assert.equal(room.winnerId, p1.id);
});

test('8. Bot AI plays complete turns and auctions cleanly without getting stuck', () => {
  const room = new GameRoom({ roomCode: 'BOT99' });
  const host = room.addPlayer({ name: 'Human', socketId: 'h1' });
  const bot1 = room.addBot(host.playerId);
  const bot2 = room.addBot(host.playerId);
  assert.equal(bot1.ok, true);
  assert.equal(bot2.ok, true);
  assert.equal(room.startGame(host.playerId).ok, true);

  // Make all 3 bots for an automated multi-turn simulation
  room.players[0].isBot = true;
  let steps = 0;
  while (steps < 60 && room.phase !== PHASES.GAME_OVER) {
    assert.equal(room.needsBotAction(), true);
    const res = room.runBotStep();
    assert.equal(res.acted, true);
    steps++;
  }
  assert.equal(room.turnNumber >= 4, true);
});

test('9. 25s turn timeout auto-advances to next player & Emote 20/5min rate limit enforced', () => {
  const { room } = createStartedRoom(2);
  const [p1, p2] = room.players;

  // Simulate 25s timeout on p1 WAITING_ROLL -> auto-skips to p2
  room.turnExpiresAt = Date.now() - 100;
  const tRes = room.tickTimers(Date.now());
  assert.equal(tRes.acted, true);
  assert.equal(tRes.reason, 'timeout_skip_turn');
  assert.equal(room.currentPlayer.id, p2.id);

  // Emote limit: 20 allowed in 5 min, 21st rejected
  for (let i = 0; i < 20; i++) {
    const r = room.sendEmote(p1.id, 'battin');
    assert.equal(r.ok, true);
  }
  const blocked = room.sendEmote(p1.id, 'battin');
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /limit/i);
});
