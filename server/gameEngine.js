// KAOSPOLY 3D v2 — Authoritative Game Engine ("DOST GİRİLİR, ALACAKLI ÇIKILIR.")
import crypto from 'node:crypto';
import {
  COLOR_GROUPS,
  EMOTES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PAWN_STYLES,
  PLAYER_COLORS,
  createDefaultBoardConfig,
  sanitizeBoardConfig,
} from '../shared/boardConfig.js';
import {
  CHAOS_BY_ID,
  CHAOS_EVENTS,
  MAX_PERKS_IN_HAND,
  PENALTY_BY_ID,
  PENALTY_CARDS,
  PERK_BY_ID,
  drawWeightedPerkCard,
} from '../shared/cards.js';
import { PHASES } from '../shared/protocol.js';
import { sanitizeRulesConfig } from '../shared/rulesConfig.js';
import {
  computeBuyWithLevelCost,
  computeCompanyValuation,
  computeHostileTakeoverCost,
  computeMatchSummary,
  computePlayerNetWorth,
  computeTileRent,
  createEmptyPlayerStats,
  evaluateAltVictories,
  getCrisisState,
} from './economy.js';
import {
  betrayTreaty as _betrayTreaty,
  buyCompanyShares as _buyCompanyShares,
  castSecretVote as _castSecretVote,
  checkBountyTrigger,
  companyBuild as _companyBuild,
  companyBuyProperty as _companyBuyProperty,
  createCompany as _createCompany,
  decideSplitOrSteal as _decideSplitOrSteal,
  distributeCompanyRent,
  filterBountiesForPublic,
  filterSplitStealForPlayer,
  filterTreatiesForPlayer,
  filterVoteForPlayer,
  handleCompanyPlayerBankrupt,
  hasActiveTreaty,
  placeBounty as _placeBounty,
  proposeTreaty as _proposeTreaty,
  reactSplitOrSteal as _reactSplitOrSteal,
  repayLoan as _repayLoan,
  resolveSecretVote,
  resolveSplitOrSteal,
  respondTreaty as _respondTreaty,
  startSecretVote,
  startSplitOrSteal,
  tickBountiesRound,
  tickTreatiesRound,
} from './socialSystems.js';
import { needsBotAction as _needsBotAction, runBotStep as _runBotStep } from './botAI.js';

const BOT_NAMES = ['KaosBot', 'MüteahhitBot', 'HacizBot', 'KriptoBot', 'MafyaBot', 'ZenginBot', 'DolmuşBot'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const TURN_DURATION_MS = 25_000;
export const AUCTION_TIMEOUT_MS = 12_000;
export const AUTO_END_DELAY_MS = 3_500;
export const EMOTE_WINDOW_MS = 5 * 60 * 1000;
export const EMOTE_LIMIT_PER_WINDOW = 20;

export function createRoomCode(length = 5) {
  let out = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function makeId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

export class GameRoom {
  constructor(options = {}) {
    this.roomCode = (options.roomCode || createRoomCode()).toUpperCase();
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;
    this._rng = typeof options.rng === 'function' ? options.rng : Math.random;

    this.hostId = null;
    this.phase = PHASES.LOBBY;
    this.turnNumber = 0;
    this.roundNumber = 0;
    this.currentPlayerIndex = 0;
    this.canRollAgain = false;
    this.builtThisTurn = false;
    this.pendingBuild = null;
    this.turnExpiresAt = null;
    this.autoEndAt = null;

    this.boardConfig = createDefaultBoardConfig();
    this.rules = sanitizeRulesConfig(this.boardConfig.rules);
    this.pot = 50;
    this.players = [];
    this.properties = {};
    this.taxCollector = null;
    this.activeChaos = [];
    this.lastDice = null;

    this.pendingBuy = null;
    this.pendingTakeover = null;
    this.pendingRentDemand = null;
    this.pendingBluff = null;
    this.auction = null;
    this.sealedAuction = null;
    this.pendingTrades = [];

    // v2 Social & Economic Systems
    this.treaties = [];
    this.companies = [];
    this.bounties = [];
    this.secretVote = null;
    this.lastVoteRecord = null;
    this.lastVoteVictimId = null;
    this.doubleRentGroup = null;
    this.splitOrSteal = null;
    this.victoryThreat = null;
    this.lastCrisisStage = 'normal';

    this.log = [];
    this.chatLog = [];
    this.winnerId = null;
    this.victoryType = null;
    this.victoryLabel = null;
    this.matchSummary = null;

    this.recentEvents = [];
    this.lastHumanActivityAt = Date.now();
    this._botPerksUsedThisTurn = false;
  }

  // ---------- Helpers ----------

  _randInt(min, max) { return min + Math.floor(this._rng() * (max - min + 1)); }
  _pickRandom(arr) { return arr[Math.floor(this._rng() * arr.length)]; }
  _getPlayer(id) { return this.players.find((p) => p.id === id) || null; }
  _getActivePlayers() { return this.players.filter((p) => !p.bankrupt); }
  get currentPlayer() { return this.players[this.currentPlayerIndex] || null; }
  _touchHumanActivity() { this.lastHumanActivityAt = Date.now(); }
  hasConnectedHumans() { return this.players.some((p) => !p.isBot && p.connected); }

  _resetTurnTimer(ms) {
    const dur = ms || (this.rules?.turnTimeoutSec || 25) * 1000;
    this.turnExpiresAt = Date.now() + dur;
    this.autoEndAt = null;
  }

  _emit(type, payload = {}) {
    const event = { id: makeId('ev'), type, timestamp: Date.now(), ...payload };
    this.recentEvents.push(event);
    if (this.recentEvents.length > 15) this.recentEvents.shift();
    if (this.onEvent) {
      try { this.onEvent(event); } catch {}
    }
    return event;
  }

  _log(text, emoji = '📢', kind = 'info') {
    const entry = { id: makeId('lg'), ts: Date.now(), text, emoji, kind };
    this.log.push(entry);
    if (this.log.length > 35) this.log.shift();
    return entry;
  }

  _recordMoneyDelta(player, delta) {
    if (!player || !player.stats || !Number.isFinite(delta)) return;
    if (delta > 0 && delta > player.stats.biggestGain) player.stats.biggestGain = delta;
    if (delta < 0 && Math.abs(delta) > player.stats.biggestLoss) player.stats.biggestLoss = Math.abs(delta);
  }

  _getGroupTileIds(group) {
    if (!group) return [];
    return this.boardConfig.tiles.filter((t) => t.group === group).map((t) => t.id);
  }

  ownsFullGroup(playerId, group) {
    if (!group || group === 'transit') return false;
    const ids = this._getGroupTileIds(group);
    return ids.length > 0 && ids.every((id) => this.properties[id]?.ownerId === playerId && !this.properties[id]?.mortgaged);
  }

  _hasActiveChaos(chaosId) {
    return this.activeChaos.some((c) => c.id === chaosId && c.turnsLeft > 0);
  }

  _ringDistance(a, b) {
    const cw = (b - a + 32) % 32;
    const ccw = (a - b + 32) % 32;
    return Math.min(cw, ccw);
  }

  calculateRent(tileId, opts = {}) {
    return computeTileRent(this, tileId, opts);
  }

  // ---------- Personalized State Projection (Server-Side Secrecy!) ----------

  _projectPlayer(p, viewerId) {
    const viewer = viewerId ? this._getPlayer(viewerId) : null;
    const canSeeSecrets =
      p.id === viewerId ||
      Boolean(viewer && (viewer.moleIntel?.[p.id] || 0) > 0);

    const perks = p.perks.map((c) => {
      if (c.secret && !canSeeSecrets) {
        return {
          id: 'hidden_secret',
          name: 'Gizli Kart',
          emoji: '🃏',
          rarity: c.rarity || 'rare',
          shortDesc: 'Gizli kart (sadece sahibi görebilir).',
          hidden: true,
        };
      }
      return { ...c };
    });

    return {
      id: p.id,
      name: p.name,
      color: p.color,
      pawnStyle: p.pawnStyle,
      isBot: p.isBot,
      connected: p.connected,
      money: p.money,
      netWorth: p.bankrupt ? 0 : computePlayerNetWorth(this, p.id),
      position: p.position,
      bankrupt: p.bankrupt,
      jailTurns: p.jailTurns,
      consecutiveDoubles: p.consecutiveDoubles,
      perks,
      badges: [...p.badges],
      buffs: { ...p.buffs },
      debuffs: { ...p.debuffs },
      bluffCooldownTurns: p.bluffCooldownTurns || 0,
      betrayalCooldownTurns: p.betrayalCooldownTurns || 0,
      targetShieldTurns: p.targetShieldTurns || 0,
      stats: { ...(p.stats || createEmptyPlayerStats()) },
    };
  }

  getStateForPlayer(viewerId = null) {
    const crisis = getCrisisState(this.roundNumber, this.rules);
    return {
      roomCode: this.roomCode,
      hostId: this.hostId,
      phase: this.phase,
      turnNumber: this.turnNumber,
      roundNumber: this.roundNumber,
      currentPlayerIndex: this.currentPlayerIndex,
      canRollAgain: this.canRollAgain,
      builtThisTurn: this.builtThisTurn,
      pendingBuild: this.pendingBuild ? { ...this.pendingBuild } : null,
      turnExpiresAt: this.turnExpiresAt,
      turnDurationMs: (this.rules?.turnTimeoutSec || 25) * 1000,
      autoEndAt: this.autoEndAt,
      boardConfig: this.boardConfig,
      rules: this.rules,
      crisis,
      pot: this.pot,
      players: this.players.map((p) => this._projectPlayer(p, viewerId)),
      properties: Object.fromEntries(Object.entries(this.properties).map(([k, v]) => [k, { ...v }])),
      taxCollector: this.taxCollector ? { ...this.taxCollector } : null,
      activeChaos: this.activeChaos.map((c) => ({ ...c })),
      doubleRentGroup: this.doubleRentGroup ? { ...this.doubleRentGroup } : null,
      lastDice: this.lastDice ? { ...this.lastDice } : null,
      pendingBuy: this.pendingBuy ? { ...this.pendingBuy } : null,
      pendingTakeover: this.pendingTakeover ? { ...this.pendingTakeover } : null,
      pendingRentDemand: this.pendingRentDemand
        ? {
            tileId: this.pendingRentDemand.tileId,
            landlordId: this.pendingRentDemand.landlordId,
            payerId: this.pendingRentDemand.payerId,
            baseRent: this.pendingRentDemand.baseRent,
            canBluff: this.pendingRentDemand.canBluff,
            hasAuthorityDoc:
              viewerId === this.pendingRentDemand.landlordId
                ? Boolean(this._getPlayer(viewerId)?.perks.some((c) => c.id === 'rent_authority'))
                : false,
            expiresAt: this.pendingRentDemand.expiresAt,
          }
        : null,
      pendingBluff: this.pendingBluff
        ? {
            tileId: this.pendingBluff.tileId,
            landlordId: this.pendingBluff.landlordId,
            payerId: this.pendingBluff.payerId,
            baseRent: this.pendingBluff.baseRent,
            demandedRent: this.pendingBluff.demandedRent,
            expiresAt: this.pendingBluff.expiresAt,
          }
        : null,
      auction: this.auction
        ? { ...this.auction, activeIds: [...this.auction.activeIds], passedIds: [...this.auction.passedIds] }
        : null,
      sealedAuction: this.sealedAuction
        ? {
            tileId: this.sealedAuction.tileId,
            minBid: this.sealedAuction.minBid,
            eligibleIds: [...this.sealedAuction.eligibleIds],
            submittedIds: Object.keys(this.sealedAuction.bids),
            fakeBids: { ...this.sealedAuction.fakeBids },
            myBid: viewerId && this.sealedAuction.bids[viewerId] !== undefined ? this.sealedAuction.bids[viewerId] : null,
            round: this.sealedAuction.round,
            expiresAt: this.sealedAuction.expiresAt,
          }
        : null,
      pendingTrades: this.pendingTrades.map((t) => ({ ...t })),
      treaties: filterTreatiesForPlayer(this, viewerId),
      companies: (this.companies || [])
        .filter((c) => !c.dissolved)
        .map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          treasury: c.treasury,
          shares: { ...c.shares },
          managerId: c.managerId,
          valuation: computeCompanyValuation(this, c),
        })),
      bounties: filterBountiesForPublic(this),
      secretVote: filterVoteForPlayer(this, viewerId),
      splitOrSteal: filterSplitStealForPlayer(this, viewerId),
      lastVoteAvailable: Boolean(this.lastVoteRecord),
      victoryThreat: this.victoryThreat ? { ...this.victoryThreat } : null,
      log: this.log.slice(-35),
      chatLog: this.chatLog.slice(-35),
      winnerId: this.winnerId,
      victoryType: this.victoryType,
      victoryLabel: this.victoryLabel,
      matchSummary: this.matchSummary,
    };
  }

  getPublicState() {
    return this.getStateForPlayer(null);
  }

  // ---------- Lobby & Room Management ----------

  addPlayer({ name, socketId = null, isBot = false } = {}) {
    if (this.phase !== PHASES.LOBBY) return { ok: false, error: 'Oyun çoktan başladı; yeni oyuncu katılamaz.' };
    if (this.players.length >= MAX_PLAYERS) return { ok: false, error: `Oda dolu (en fazla ${MAX_PLAYERS} oyuncu).` };

    const usedColors = new Set(this.players.map((p) => p.color));
    const usedPawns = new Set(this.players.map((p) => p.pawnStyle));
    const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) || PLAYER_COLORS[this.players.length % PLAYER_COLORS.length];
    const pawnStyle = PAWN_STYLES.find((s) => !usedPawns.has(s.id))?.id || PAWN_STYLES[this.players.length % PAWN_STYLES.length].id;

    const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 18) : `Oyuncu ${this.players.length + 1}`;
    const player = {
      id: makeId('p'),
      token: crypto.randomBytes(12).toString('hex'),
      socketId,
      name: cleanName,
      color,
      pawnStyle,
      isBot: Boolean(isBot),
      connected: true,
      money: this.rules.startMoney,
      position: 0,
      bankrupt: false,
      jailTurns: 0,
      consecutiveDoubles: 0,
      perks: [],
      badges: [],
      buffs: {
        loadedDice: false,
        mafiaShield: false,
        haggler: false,
        garnishedBy: null,
        fakeBankruptcyTurns: 0,
        shiftDebtTargetId: null,
      },
      debuffs: { crabWalkTurns: 0, heavyWeightTurns: 0 },
      moleIntel: {},
      bluffCooldownTurns: 0,
      betrayalCooldownTurns: 0,
      targetShieldTurns: 0,
      sabotageHitCount: 0,
      debtCreditorId: null,
      emoteTimestamps: [],
      stats: createEmptyPlayerStats(),
    };

    this.players.push(player);
    if (!this.hostId && !isBot) this.hostId = player.id;
    else if (!this.hostId) this.hostId = player.id;
    if (!isBot) this._touchHumanActivity();

    this._log(`${player.name} odaya katıldı.`, isBot ? '🤖' : '👋');
    return { ok: true, playerId: player.id, token: player.token, player: this._projectPlayer(player, player.id) };
  }

  addBot(requesterId) {
    if (this.phase !== PHASES.LOBBY) return { ok: false, error: 'Sadece lobide bot eklenebilir.' };
    if (requesterId !== this.hostId) return { ok: false, error: 'Sadece oda kurucusu bot ekleyebilir.' };
    const usedNames = new Set(this.players.map((p) => p.name));
    const botName = BOT_NAMES.find((n) => !usedNames.has(n)) || `Bot ${this.players.length + 1}`;
    return this.addPlayer({ name: botName, isBot: true });
  }

  removeBot(requesterId, botId) {
    if (this.phase !== PHASES.LOBBY) return { ok: false, error: 'Sadece lobide bot çıkarılabilir.' };
    if (requesterId !== this.hostId) return { ok: false, error: 'Sadece oda kurucusu bot çıkarabilir.' };
    const idx = this.players.findIndex((p) => p.id === botId && p.isBot);
    if (idx === -1) return { ok: false, error: 'Bot bulunamadı.' };
    const [removed] = this.players.splice(idx, 1);
    this._log(`${removed.name} odadan çıkarıldı.`, '🤖');
    return { ok: true };
  }

  rejoinPlayer(playerId, token, newSocketId) {
    const p = this._getPlayer(playerId);
    if (!p || p.isBot) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (!token || p.token !== token) return { ok: false, error: 'Geçersiz oturum anahtarı.' };
    p.socketId = newSocketId;
    p.connected = true;
    this._touchHumanActivity();
    return { ok: true, playerId: p.id };
  }

  disconnectSocket(socketId) {
    const p = this.players.find((pl) => pl.socketId === socketId);
    if (!p) return null;
    p.connected = false;
    p.socketId = null;
    return p;
  }

  updatePlayer(playerId, { name, color, pawnStyle } = {}) {
    if (this.phase !== PHASES.LOBBY) return { ok: false, error: 'Profil sadece lobide düzenlenebilir.' };
    const p = this._getPlayer(playerId);
    if (!p) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (typeof name === 'string' && name.trim()) p.name = name.trim().slice(0, 18);
    if (typeof color === 'string' && PLAYER_COLORS.includes(color)) p.color = color;
    if (typeof pawnStyle === 'string' && PAWN_STYLES.some((s) => s.id === pawnStyle)) p.pawnStyle = pawnStyle;
    if (!p.isBot) this._touchHumanActivity();
    return { ok: true };
  }

  updateBoardConfig(requesterId, rawConfig) {
    if (this.phase !== PHASES.LOBBY) return { ok: false, error: 'Tahta sadece lobide özelleştirilebilir.' };
    if (requesterId !== this.hostId) return { ok: false, error: 'Sadece oda kurucusu tahtayı düzenleyebilir.' };
    this.boardConfig = sanitizeBoardConfig(rawConfig);
    this.rules = sanitizeRulesConfig(this.boardConfig.rules);
    this._touchHumanActivity();
    this._log(`Tahta özelleştirildi: ${this.boardConfig.themeName}`, '🗺️');
    return { ok: true, boardConfig: this.boardConfig };
  }

  updateRules(requesterId, rawRules) {
    if (this.phase !== PHASES.LOBBY) return { ok: false, error: 'Kurallar sadece lobide değiştirilebilir.' };
    if (requesterId !== this.hostId) return { ok: false, error: 'Sadece oda kurucusu kuralları değiştirebilir.' };
    this.rules = sanitizeRulesConfig(rawRules);
    this.boardConfig.rules = { ...this.rules };
    this.boardConfig.startMoney = this.rules.startMoney;
    this.boardConfig.passGoBonus = this.rules.passGoBonus;
    this._touchHumanActivity();
    this._log(`Oyun kuralları güncellendi (${this.rules.modeId.toUpperCase()}).`, '⚙️');
    return { ok: true, rules: this.rules };
  }

  startGame(requesterId) {
    if (this.phase !== PHASES.LOBBY) return { ok: false, error: 'Oyun zaten başladı.' };
    if (requesterId !== this.hostId) return { ok: false, error: 'Sadece oda kurucusu oyunu başlatabilir.' };
    if (this.players.length < MIN_PLAYERS) return { ok: false, error: `Başlamak için en az ${MIN_PLAYERS} oyuncu gerekli.` };
    return this._initMatch();
  }

  rematch(requesterId) {
    if (this.phase !== PHASES.GAME_OVER) return { ok: false, error: 'Rövanş sadece maç bittiğinde başlatılabilir.' };
    if (requesterId !== this.hostId) return { ok: false, error: 'Sadece oda kurucusu rövanş başlatabilir.' };
    return this._initMatch();
  }

  _initMatch() {
    this.properties = {};
    for (const tile of this.boardConfig.tiles) {
      if (tile.type === 'property') {
        this.properties[tile.id] = {
          tileId: tile.id,
          ownerId: null,
          companyId: null,
          level: 0,
          mortgaged: false,
          sealedTurns: 0,
          festivalTurns: 0,
          shieldedTurns: 0,
          wiretapOwnerId: null,
          fakeDeedOwnerId: null,
          fakeDeedTurns: 0,
          discovered: false,
        };
      }
    }

    for (const p of this.players) {
      p.money = this.rules.startMoney;
      p.position = 0;
      p.bankrupt = false;
      p.jailTurns = 0;
      p.consecutiveDoubles = 0;
      p.perks = [];
      p.badges = [];
      p.buffs = {
        loadedDice: false,
        mafiaShield: false,
        haggler: false,
        garnishedBy: null,
        fakeBankruptcyTurns: 0,
        shiftDebtTargetId: null,
      };
      p.debuffs = { crabWalkTurns: 0, heavyWeightTurns: 0 };
      p.moleIntel = {};
      p.bluffCooldownTurns = 0;
      p.betrayalCooldownTurns = 0;
      p.targetShieldTurns = 0;
      p.sabotageHitCount = 0;
      p.debtCreditorId = null;
      p.stats = createEmptyPlayerStats();
    }

    this.pot = 50;
    this.turnNumber = 1;
    this.roundNumber = 1;
    this.currentPlayerIndex = 0;
    this.canRollAgain = false;
    this.builtThisTurn = false;
    this.pendingBuild = null;
    this.pendingBuy = null;
    this.pendingTakeover = null;
    this.pendingRentDemand = null;
    this.pendingBluff = null;
    this.auction = null;
    this.sealedAuction = null;
    this.pendingTrades = [];
    this.treaties = [];
    this.companies = [];
    this.bounties = [];
    this.secretVote = null;
    this.lastVoteRecord = null;
    this.lastVoteVictimId = null;
    this.doubleRentGroup = null;
    this.splitOrSteal = null;
    this.victoryThreat = null;
    this.lastCrisisStage = 'normal';
    this.taxCollector = null;
    this.activeChaos = [];
    this.lastDice = null;
    this.winnerId = null;
    this.victoryType = null;
    this.victoryLabel = null;
    this.matchSummary = null;
    this._botPerksUsedThisTurn = false;
    this.phase = PHASES.WAITING_ROLL;
    this._resetTurnTimer();
    this._touchHumanActivity();

    this._log(`Oyun başladı! ${this.currentPlayer.name} ilk zarını atıyor.`, '🎮');
    return { ok: true };
  }

  // ---------- Dice & Movement ----------

  payBail(playerId) {
    if (this.phase !== PHASES.WAITING_ROLL) return { ok: false, error: 'Kefaret sadece zar atmadan önce ödenebilir.' };
    const p = this.currentPlayer;
    if (!p || p.id !== playerId) return { ok: false, error: 'Sıra sende değil.' };
    if (p.jailTurns <= 0) return { ok: false, error: 'Karantinada değilsin.' };
    const bail = this.boardConfig.jailBail;
    if (p.money < bail) return { ok: false, error: `Kefaret için ${bail} gerekli.` };

    p.money -= bail;
    this.pot += bail;
    p.jailTurns = 0;
    this._recordMoneyDelta(p, -bail);
    this._resetTurnTimer();
    this._log(`${p.name} ${bail}${this.boardConfig.currencySymbol} kefaret ödeyip Karantina'dan çıktı!`, '🔓');
    return { ok: true };
  }

  rollDice(playerId, forcedRoll = null, options = {}) {
    if (this.phase !== PHASES.WAITING_ROLL) return { ok: false, error: 'Şu an zar atılamaz.' };
    const player = this.currentPlayer;
    if (!player || player.id !== playerId || player.bankrupt) return { ok: false, error: 'Sıra sende değil.' };
    if (!player.isBot) this._touchHumanActivity();

    this.canRollAgain = false;
    this.pendingBuild = null;

    let d1 = forcedRoll ? forcedRoll.d1 : this._randInt(1, 6);
    let d2 = forcedRoll ? forcedRoll.d2 : this._randInt(1, 6);
    let loadedDiceUsed = false;

    if (!forcedRoll && player.buffs.loadedDice) {
      d1 = Math.max(4, d1);
      d2 = Math.max(4, d2);
      player.buffs.loadedDice = false;
      loadedDiceUsed = true;
    }

    const total = d1 + d2;
    const isDouble = d1 === d2;
    this.lastDice = { d1, d2, total, isDouble, playerId: player.id, loadedDiceUsed };

    // Karantina handling
    if (player.jailTurns > 0) {
      if (isDouble) {
        player.jailTurns = 0;
        this._log(`${player.name} çift (${d1}+${d2}) atarak Karantina'dan çıktı!`, '🎲');
      } else {
        player.jailTurns -= 1;
        if (player.jailTurns > 0) {
          this._emit('dice_rolled', { playerId: player.id, d1, d2, total, isDouble: false, inJail: true });
          this._log(`${player.name} (${d1}+${d2}) attı, Karantina sürüyor (${player.jailTurns} tur).`, '🔒');
          this._finishSubPhase();
          return { ok: true, d1, d2, inJail: true };
        }
        const bail = Math.min(this.boardConfig.jailBail, Math.max(0, player.money));
        player.money -= bail;
        this.pot += bail;
        this._log(`${player.name} Karantina süresini doldurdu ve yola çıktı!`, '🔓');
      }
    } else if (isDouble) {
      player.consecutiveDoubles += 1;
      if (player.consecutiveDoubles >= 3) {
        const fromTile = player.position;
        player.position = 8;
        player.jailTurns = 2;
        player.consecutiveDoubles = 0;
        this._emit('dice_rolled', { playerId: player.id, d1, d2, total, isDouble: true, spedToJail: true });
        this._emit('teleport', { playerId: player.id, fromTile, toTile: 8, vfx: 'jail', reason: '3 kez üst üste çift!' });
        this._log(`${player.name} üst üste 3 çift attı — Karantina!`, '🚨', 'penalty');
        this._finishSubPhase();
        return { ok: true, d1, d2, sentToJail: true };
      }
      this.canRollAgain = true;
    } else {
      player.consecutiveDoubles = 0;
    }

    // Direction & steps
    let direction = 1;
    let steps = total;
    if (player.debuffs.crabWalkTurns > 0) {
      direction = -1;
      player.debuffs.crabWalkTurns -= 1;
    }
    if (player.debuffs.heavyWeightTurns > 0) {
      steps = Math.ceil(total / 2);
      player.debuffs.heavyWeightTurns -= 1;
    }

    const fromTile = player.position;
    const rawTarget = fromTile + direction * steps;
    const passedGo = direction === 1 && rawTarget >= 32;
    const toTile = ((rawTarget % 32) + 32) % 32;
    player.position = toTile;

    this._emit('dice_rolled', { playerId: player.id, d1, d2, total, isDouble, loadedDiceUsed, steps, direction });
    this._emit('player_moved', { playerId: player.id, fromTile, toTile, steps, direction, passedGo });
    this._log(`${player.name} zar attı: ${d1}+${d2} → ${this.boardConfig.tiles[toTile].name}`, '🎲');

    if (passedGo) this._payPassGoBonus(player);
    this._moveTaxCollector(player);
    this._resolveLanding(player, toTile, options);
    return { ok: true, d1, d2, fromTile, toTile, passedGo };
  }

  _payPassGoBonus(player) {
    const crisis = getCrisisState(this.roundNumber, this.rules);
    if (crisis.salaryCut || this.rules.passGoBonus <= 0) {
      this._log(`📉 Kriz nedeniyle ${player.name} Başlangıç maaşı alamadı!`, '📉', 'penalty');
      return;
    }
    const bonus = this.rules.passGoBonus;
    if (player.buffs.garnishedBy) {
      const creditor = this._getPlayer(player.buffs.garnishedBy);
      player.buffs.garnishedBy = null;
      if (creditor && !creditor.bankrupt) {
        const cut = Math.round(bonus * 0.35);
        const net = bonus - cut;
        creditor.money += cut;
        player.money += net;
        this._recordMoneyDelta(creditor, cut);
        this._recordMoneyDelta(player, net);
        this._log(`💼 Haciz! ${creditor.name}, ${player.name}'in maaşından ${cut}${this.boardConfig.currencySymbol} kesti.`, '💼');
        return;
      }
    }
    player.money += bonus;
    this._recordMoneyDelta(player, bonus);
    this._emit('gold_rain', { playerId: player.id, amount: bonus, vfx: 'gold_rain' });
  }

  _moveTaxCollector(movedPlayer) {
    if (!this.taxCollector) return;
    if (this.taxCollector.targetPlayerId !== movedPlayer.id) return;
    const target = movedPlayer;
    const curPos = this.taxCollector.tileId;
    const cw = (target.position - curPos + 32) % 32;
    const ccw = (curPos - target.position + 32) % 32;
    const dir = cw <= ccw ? 1 : -1;
    const moveSteps = Math.min(Math.min(cw, ccw), this._randInt(2, 4));
    const newTile = ((curPos + dir * moveSteps) % 32 + 32) % 32;
    this.taxCollector.tileId = newTile;
    if (newTile === target.position) {
      target.money -= 120;
      this.pot += 120;
      this._recordMoneyDelta(target, -120);
      this._log(`🕵️ Maliyeci ${target.name}'i yakaladı! 120${this.boardConfig.currencySymbol} ceza!`, '🕵️', 'penalty');
      this.taxCollector = null;
      return;
    }
    this.taxCollector.turnsLeft -= 1;
    if (this.taxCollector.turnsLeft <= 0) this.taxCollector = null;
  }

  // ---------- Landing Resolution ----------

  _resolveLanding(player, tileId, options = {}) {
    if (player.bankrupt) return;
    const tile = this.boardConfig.tiles[tileId];
    if (!tile) { this._finishSubPhase(); return; }

    switch (tile.type) {
      case 'start': {
        const crisis = getCrisisState(this.roundNumber, this.rules);
        if (!crisis.salaryCut) {
          player.money += 50;
          this._recordMoneyDelta(player, 50);
          this._emit('gold_rain', { playerId: player.id, amount: 50, vfx: 'gold_rain' });
        }
        this._finishSubPhase();
        break;
      }
      case 'jail':
        this._log(`${player.name} Karantina'yı ziyaret ediyor.`, '👀');
        this._finishSubPhase();
        break;
      case 'freeparking': {
        if (this.pot > 0) {
          const won = this.pot;
          player.money += won;
          this.pot = 50;
          this._recordMoneyDelta(player, won);
          this._log(`${player.name} KAOS MEYDANI potunu (${won}${this.boardConfig.currencySymbol}) topladı!`, '💰', 'money');
          this._emit('gold_rain', { playerId: player.id, amount: won, vfx: 'gold_rain' });
          this._emit('card_popup', {
            playerId: player.id,
            category: 'info',
            title: `💰 KAOS MEYDANI! +${won}${this.boardConfig.currencySymbol}`,
            emoji: '💰',
            description: `${player.name} birikmiş potu kaptı!`,
            vfx: 'gold_rain',
          });
        }
        this._finishSubPhase();
        break;
      }
      case 'reward': {
        this._grantPerkCard(player, options.forcedCardId);
        this._finishSubPhase();
        break;
      }
      case 'penalty': {
        const card = (options.forcedCardId && PENALTY_BY_ID[options.forcedCardId]) || this._pickRandom(PENALTY_CARDS);
        this.triggerPenaltyCard(player, card);
        if (this.phase === PHASES.WAITING_ROLL || this.phase === PHASES.TURN_ACTIONS) {
          this._finishSubPhase();
        }
        break;
      }
      case 'chaos': {
        const ev = (options.forcedCardId && CHAOS_BY_ID[options.forcedCardId]) || this._pickRandom(CHAOS_EVENTS);
        this.triggerChaosEvent(player, ev);
        if (this.phase !== PHASES.SECRET_VOTE && this.phase !== PHASES.SPLIT_OR_STEAL) {
          this._finishSubPhase();
        }
        break;
      }
      case 'gotojail': {
        const fromTile = player.position;
        player.position = 8;
        player.jailTurns = 2;
        player.consecutiveDoubles = 0;
        this.canRollAgain = false;
        player.money -= 50;
        this.pot += 50;
        this._recordMoneyDelta(player, -50);
        this._emit('teleport', { playerId: player.id, fromTile, toTile: 8, vfx: 'jail', reason: 'Maliye Baskını!' });
        this._log(`🚔 ${player.name} Maliye Baskınına uğradı! Karantina + 50${this.boardConfig.currencySymbol} ceza.`, '🚔', 'penalty');
        this._finishSubPhase();
        break;
      }
      case 'property':
        this._resolvePropertyLanding(player, tile, options);
        break;
      default:
        this._finishSubPhase();
    }
  }

  _grantPerkCard(player, forcedCardId = null) {
    const card = (forcedCardId && PERK_BY_ID[forcedCardId]) || drawWeightedPerkCard(this._rng);
    if (player.perks.length < MAX_PERKS_IN_HAND) {
      player.perks.push({ ...card });
      this._log(`${player.name} Ödül Kasası'ndan ${card.secret ? 'gizli bir kart' : `"${card.name}"`} çekti!`, card.emoji, 'perk');
      this._emit('card_popup', {
        playerId: player.id,
        category: 'perk',
        cardId: card.id,
        title: card.secret ? '🃏 Gizli Kart Çekildi!' : `${card.emoji} ${card.name}`,
        emoji: card.secret ? '🃏' : card.emoji,
        description: card.secret ? `${player.name} eline gizli bir kart aldı.` : card.shortDesc,
        vfx: card.vfx,
      });
    } else {
      player.money += 90;
      this._recordMoneyDelta(player, 90);
      this._emit('gold_rain', { playerId: player.id, amount: 90, vfx: 'gold_rain' });
      this._log(`${player.name} kart eli dolu (3/3) → +90${this.boardConfig.currencySymbol} nakit ödül!`, '💰', 'money');
    }
  }

  _resolvePropertyLanding(player, tile, options = {}) {
    const prop = this.properties[tile.id];
    if (!prop) { this._finishSubPhase(); return; }

    // Unowned -> Buy-with-Level decision!
    if (!prop.ownerId && !prop.companyId) {
      const hagglerActive = Boolean(player.buffs.haggler);
      const discountedPrice = hagglerActive ? Math.round(tile.price * 0.75) : tile.price;
      this.pendingBuy = {
        tileId: tile.id,
        playerId: player.id,
        price: tile.price,
        discountedPrice,
        hagglerActive,
      };
      this.phase = PHASES.BUY_DECISION;
      this._resetTurnTimer();
      return;
    }

    // Own property -> Business Tour single-step build!
    if (prop.ownerId === player.id && !prop.companyId) {
      if (tile.group !== 'transit' && !prop.mortgaged && prop.level < 4 && !this.builtThisTurn) {
        this.pendingBuild = {
          tileId: tile.id,
          playerId: player.id,
          cost: tile.buildCost,
          currentLevel: prop.level,
          nextLevel: prop.level + 1,
          nextBuildingName: this.boardConfig.buildingNames[prop.level] || `Seviye ${prop.level + 1}`,
        };
      }
      this._finishSubPhase();
      return;
    }

    // Opponent or Company property -> Rent + Optional Bluff + Optional Hostile Takeover!
    const owner = this._getPlayer(prop.ownerId);
    if (prop.mortgaged || prop.sealedTurns > 0 || this._hasActiveChaos('festival_freeze')) {
      this._log(`${tile.name} üzerinde şu an kira alınmıyor.`, '🛡️');
      this._checkHostileTakeover(player, tile, prop);
      return;
    }
    if ((player.buffs.fakeBankruptcyTurns || 0) > 0) {
      this._log(`🤡 ${player.name} Sahte İflas sayesinde ${tile.name} kirasından yırttı!`, '🤡', 'perk');
      this._checkHostileTakeover(player, tile, prop);
      return;
    }
    if (owner && hasActiveTreaty(this, player.id, owner.id, 'rent_immunity')) {
      this._log(`🤝 Kira Muafiyeti anlaşması: ${player.name}, ${owner.name}'e kira ödemedi!`, '🤝');
      this._finishSubPhase();
      return;
    }

    const baseRent = this.calculateRent(tile.id, { payerId: player.id });
    if (baseRent <= 0) {
      this._checkHostileTakeover(player, tile, prop);
      return;
    }

    // Rent Bluff entry (only for individual-owned properties when bluffEnabled & off cooldown)
    const canBluff =
      !prop.companyId &&
      owner &&
      !owner.bankrupt &&
      this.rules.bluffEnabled &&
      (owner.bluffCooldownTurns || 0) <= 0 &&
      !options.skipBluff;

    if (canBluff) {
      const ms = (this.rules.bluffTimeoutSec || 8) * 1000;
      this.pendingRentDemand = {
        tileId: tile.id,
        landlordId: owner.id,
        payerId: player.id,
        baseRent,
        canBluff: true,
        expiresAt: Date.now() + ms,
      };
      this.phase = PHASES.RENT_DEMAND;
      this._resetTurnTimer(ms);
      return;
    }

    // Direct rent settlement
    this._settleRentPayment(player, owner, tile, prop, baseRent);
    this._checkHostileTakeover(player, tile, prop);
  }

  _settleRentPayment(payer, owner, tile, prop, rawAmount) {
    let amount = Math.max(0, Math.round(rawAmount));
    let shieldUsed = false;
    if (payer.buffs.mafiaShield) {
      amount = Math.round(amount * 0.5);
      payer.buffs.mafiaShield = false;
      shieldUsed = true;
    }

    // Borcu Kitle (shift_debt): shift 50% of rent to chosen third player!
    if (payer.buffs.shiftDebtTargetId) {
      const scapegoat = this._getPlayer(payer.buffs.shiftDebtTargetId);
      payer.buffs.shiftDebtTargetId = null;
      if (scapegoat && !scapegoat.bankrupt && scapegoat.id !== payer.id) {
        const shifted = Math.round(amount * 0.5);
        amount -= shifted;
        scapegoat.money -= shifted;
        if (scapegoat.money < 0) scapegoat.debtCreditorId = owner?.id || null;
        this._recordMoneyDelta(scapegoat, -shifted);
        scapegoat.stats.rentPaid += shifted;
        if (owner && !owner.bankrupt) {
          owner.money += shifted;
          owner.stats.rentCollected += shifted;
        }
        this._log(`💳 Borcu Kitle! ${payer.name}, ${shifted}${this.boardConfig.currencySymbol} kirayı ${scapegoat.name}'e kitledi!`, '💳', 'penalty');
      }
    }

    payer.money -= amount;
    if (payer.money < 0) payer.debtCreditorId = owner?.id || null;
    payer.stats.rentPaid += amount;
    this._recordMoneyDelta(payer, -amount);

    // Check Sahte Tapu (fakeDeedOwnerId)
    let recipient = owner;
    if (prop.fakeDeedOwnerId && prop.fakeDeedTurns > 0) {
      const thief = this._getPlayer(prop.fakeDeedOwnerId);
      if (thief && !thief.bankrupt) recipient = thief;
    }

    let wiretapPlayerId = null;
    if (prop.companyId && recipient === owner) {
      distributeCompanyRent(this, prop.companyId, amount);
    } else if (recipient && !recipient.bankrupt) {
      let toOwner = amount;
      if (prop.wiretapOwnerId) {
        const wireP = this._getPlayer(prop.wiretapOwnerId);
        prop.wiretapOwnerId = null;
        if (wireP && !wireP.bankrupt && wireP.id !== recipient.id) {
          const cut = Math.round(amount * 0.3);
          toOwner -= cut;
          wireP.money += cut;
          wireP.stats.rentCollected += cut;
          this._recordMoneyDelta(wireP, cut);
          wiretapPlayerId = wireP.id;
        }
      }
      recipient.money += toOwner;
      recipient.stats.rentCollected += toOwner;
      this._recordMoneyDelta(recipient, toOwner);

      // Shared rent treaty (20% to partner)
      const shared = (this.treaties || []).find(
        (t) => t.status === 'active' && t.type === 'shared_rent' && (t.fromPlayerId === recipient.id || t.toPlayerId === recipient.id)
      );
      if (shared) {
        const partnerId = shared.fromPlayerId === recipient.id ? shared.toPlayerId : shared.fromPlayerId;
        const partner = this._getPlayer(partnerId);
        if (partner && !partner.bankrupt && toOwner >= 20) {
          const split = Math.round(toOwner * 0.2);
          recipient.money -= split;
          partner.money += split;
          partner.stats.rentCollected += split;
        }
      }
    }

    this._log(`${payer.name} → ${recipient?.name || 'Şirket'}: ${amount}${this.boardConfig.currencySymbol} kira (${tile.name})`, '💸', 'money');
    this._emit('rent_paid', {
      fromPlayerId: payer.id,
      toPlayerId: recipient?.id || null,
      tileId: tile.id,
      amount,
      shieldUsed,
      wiretapPlayerId,
    });
  }

  // ---------- Rent Bluff System (Section 5) ----------

  submitRentDemand(landlordId, mode = 'normal') {
    if (this.phase !== PHASES.RENT_DEMAND || !this.pendingRentDemand) {
      return { ok: false, error: 'Aktif bir kira talebi yok.' };
    }
    const req = this.pendingRentDemand;
    if (req.landlordId !== landlordId) return { ok: false, error: 'Bu kira talebi sana ait değil.' };

    const landlord = this._getPlayer(req.landlordId);
    const payer = this._getPlayer(req.payerId);
    const tile = this.boardConfig.tiles[req.tileId];
    const prop = this.properties[req.tileId];
    this.pendingRentDemand = null;

    if (mode !== 'double' || !req.canBluff) {
      this._settleRentPayment(payer, landlord, tile, prop, req.baseRent);
      this._checkHostileTakeover(payer, tile, prop);
      return { ok: true, mode: 'normal' };
    }

    // Landlord demands 2x rent -> 8-second Bluff Decision for payer!
    landlord.bluffCooldownTurns = 2;
    const ms = (this.rules.bluffTimeoutSec || 8) * 1000;
    this.pendingBluff = {
      tileId: req.tileId,
      landlordId: req.landlordId,
      payerId: req.payerId,
      baseRent: req.baseRent,
      demandedRent: req.baseRent * 2,
      expiresAt: Date.now() + ms,
    };
    this.phase = PHASES.RENT_BLUFF;
    this._resetTurnTimer(ms);

    const sym = this.boardConfig.currencySymbol;
    this._log(`🎭 ${landlord.name}, ${payer.name}'den 2x KİRA (${req.baseRent * 2}${sym}) TALEP ETTİ! Blöf mü, belge mi?`, '🎭', 'chaos');
    this._emit('rent_bluff_started', {
      tileId: req.tileId,
      landlordId: landlord.id,
      payerId: payer.id,
      baseRent: req.baseRent,
      demandedRent: req.baseRent * 2,
    });
    return { ok: true, mode: 'double' };
  }

  respondRentBluff(payerId, action = 'pay') {
    if (this.phase !== PHASES.RENT_BLUFF || !this.pendingBluff) {
      return { ok: false, error: 'Aktif bir kira blöfü yok.' };
    }
    const b = this.pendingBluff;
    if (b.payerId !== payerId) return { ok: false, error: 'Bu blöf kararı sana ait değil.' };

    const landlord = this._getPlayer(b.landlordId);
    const payer = this._getPlayer(b.payerId);
    const tile = this.boardConfig.tiles[b.tileId];
    const prop = this.properties[b.tileId];
    this.pendingBluff = null;

    const docIdx = landlord.perks.findIndex((c) => c.id === 'rent_authority');
    const hadAuthority = docIdx !== -1;
    const sym = this.boardConfig.currencySymbol;
    let outcome = 'paid_double';
    let finalAmount = b.demandedRent;
    let desc = '';

    if (action === 'call_bluff') {
      if (hadAuthority) {
        landlord.perks.splice(docIdx, 1); // Consume Kira Yetki Belgesi!
        finalAmount = b.baseRent * 3;
        outcome = 'authority_proven';
        landlord.stats.bluffsSucceeded += 1;
        this._settleRentPayment(payer, landlord, tile, prop, finalAmount);
        desc = `📄 BELGE GERÇEK ÇIKTI! ${landlord.name} Kira Yetki Belgesini masaya vurdu — ${payer.name} 3x kira (${finalAmount}${sym}) ödedi!`;
      } else {
        // Caught bluffing! Payer pays 0, landlord pays baseRent compensation!
        outcome = 'bluff_caught';
        finalAmount = b.baseRent;
        payer.stats.bluffsCaught += 1;
        landlord.money -= b.baseRent;
        payer.money += b.baseRent;
        if (landlord.money < 0) landlord.debtCreditorId = payer.id;
        this._recordMoneyDelta(landlord, -b.baseRent);
        this._recordMoneyDelta(payer, b.baseRent);
        desc = `🤡 BLÖF YAKALANDI! ${landlord.name}'in belgesi yoktu! ${payer.name} kira ödemedi + ${b.baseRent}${sym} tazminat aldı!`;
      }
    } else {
      // Payer accepted and paid 2x
      if (!hadAuthority) landlord.stats.bluffsSucceeded += 1;
      this._settleRentPayment(payer, landlord, tile, prop, b.demandedRent);
      desc = `💸 ${payer.name} riske girmedi ve 2x kirayı (${b.demandedRent}${sym}) ödedi!`;
    }

    this._log(desc, '🎭', outcome === 'bluff_caught' ? 'perk' : 'penalty');
    this._emit('rent_bluff_resolved', {
      outcome,
      hadAuthority,
      amount: finalAmount,
      landlordId: landlord.id,
      payerId: payer.id,
      tileId: tile.id,
      description: desc,
    });
    this._emit('card_popup', {
      playerId: payer.id,
      category: outcome === 'bluff_caught' ? 'perk' : 'penalty',
      title: outcome === 'bluff_caught' ? '🤡 BLÖF YAKALANDI!' : (outcome === 'authority_proven' ? '📄 BELGE GERÇEK!' : '💸 2x KİRA ÖDENDİ'),
      emoji: outcome === 'bluff_caught' ? '🤡' : '🎭',
      description: desc,
      vfx: outcome === 'bluff_caught' ? 'gold_rain' : 'coin_loss',
    });

    this._checkHostileTakeover(payer, tile, prop);
    return { ok: true, outcome, hadAuthority, amount: finalAmount };
  }

  // ---------- Hostile Takeover (Section 2) ----------

  _checkHostileTakeover(player, tile, prop) {
    if (
      !this.rules.hostileTakeoverEnabled ||
      player.bankrupt ||
      player.money <= 0 ||
      !prop ||
      prop.ownerId === player.id ||
      prop.mortgaged ||
      prop.sealedTurns > 0 ||
      prop.shieldedTurns > 0 ||
      prop.level >= 4 // Gökdelen cannot be forcibly taken over!
    ) {
      this._finishSubPhase();
      return;
    }

    if (
      prop.ownerId &&
      (hasActiveTreaty(this, player.id, prop.ownerId, 'non_aggression') ||
        hasActiveTreaty(this, player.id, prop.ownerId, 'no_buy_pact'))
    ) {
      this._finishSubPhase();
      return;
    }

    const cost = computeHostileTakeoverCost(tile, prop);
    if (player.money < cost) {
      this._finishSubPhase();
      return;
    }

    this.pendingTakeover = {
      tileId: tile.id,
      playerId: player.id,
      ownerId: prop.ownerId,
      companyId: prop.companyId,
      cost,
      level: prop.level,
      tileName: tile.name,
    };
    this.phase = PHASES.TAKEOVER_DECISION;
    this._resetTurnTimer();
  }

  hostileTakeover(playerId) {
    if (this.phase !== PHASES.TAKEOVER_DECISION || !this.pendingTakeover) {
      return { ok: false, error: 'Aktif zorla ele geçirme fırsatı yok.' };
    }
    const pt = this.pendingTakeover;
    if (pt.playerId !== playerId) return { ok: false, error: 'Bu karar sana ait değil.' };

    const buyer = this._getPlayer(playerId);
    const tile = this.boardConfig.tiles[pt.tileId];
    const prop = this.properties[pt.tileId];
    if (!buyer || !tile || !prop || buyer.money < pt.cost) {
      this.pendingTakeover = null;
      this._finishSubPhase();
      return { ok: false, error: 'Ele geçirme için bakiyen yetersiz.' };
    }

    const prevOwnerId = prop.ownerId;
    const prevOwner = this._getPlayer(prevOwnerId);
    const hadFullColor = prevOwnerId && tile.group !== 'transit' && this.ownsFullGroup(prevOwnerId, tile.group);

    buyer.money -= pt.cost;
    this._recordMoneyDelta(buyer, -pt.cost);
    if (prop.companyId) {
      const comp = this.companies.find((c) => c.id === prop.companyId && !c.dissolved);
      if (comp) comp.treasury += pt.cost;
      prop.companyId = null;
    } else if (prevOwner && !prevOwner.bankrupt) {
      prevOwner.money += pt.cost;
      this._recordMoneyDelta(prevOwner, pt.cost);
    }

    prop.ownerId = buyer.id;
    buyer.stats.takeovers += 1;
    if (prevOwner) prevOwner.stats.timesTargeted += 1;
    this.pendingTakeover = null;

    const sym = this.boardConfig.currencySymbol;
    const desc = `🏴 ${buyer.name}, ${prevOwner?.name || 'Şirket'} elindeki ${tile.name} mülkünü ${pt.cost}${sym} ödeyerek ZORLA ELE GEÇİRDİ!`;
    this._log(desc, '🏴', 'chaos');
    this._emit('hostile_takeover', {
      buyerId: buyer.id,
      prevOwnerId,
      tileId: tile.id,
      tileName: tile.name,
      cost: pt.cost,
      color: buyer.color,
      vfx: 'takeover',
    });
    this._emit('card_popup', {
      playerId: buyer.id,
      category: 'chaos',
      title: `🏴 ZORLA ELE GEÇİRME: ${tile.name}`,
      emoji: '🏴',
      description: desc,
      vfx: 'takeover',
    });

    if (prevOwnerId) {
      checkBountyTrigger(this, 'takeover_prop', prevOwnerId, buyer.id);
      if (hadFullColor) checkBountyTrigger(this, 'break_color', prevOwnerId, buyer.id);
    }
    this._refreshVictoryThreat(buyer.id);
    this._finishSubPhase();
    return { ok: true, tileId: tile.id, cost: pt.cost };
  }

  declineTakeover(playerId) {
    if (this.phase !== PHASES.TAKEOVER_DECISION || !this.pendingTakeover) {
      return { ok: false, error: 'Aktif zorla ele geçirme fırsatı yok.' };
    }
    if (this.pendingTakeover.playerId !== playerId) return { ok: false, error: 'Bu karar sana ait değil.' };
    this.pendingTakeover = null;
    this._finishSubPhase();
    return { ok: true };
  }

  // ---------- Buy-with-Level & Auctions (Sections 3 & 8) ----------

  buyProperty(playerId, { buildLevel = 0 } = {}) {
    if (this.phase !== PHASES.BUY_DECISION || !this.pendingBuy) {
      return { ok: false, error: 'Şu an satın alınacak bir mülk yok.' };
    }
    if (this.pendingBuy.playerId !== playerId) return { ok: false, error: 'Bu satın alma kararı sana ait değil.' };

    const player = this._getPlayer(playerId);
    const { tileId, hagglerActive } = this.pendingBuy;
    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];
    const calc = computeBuyWithLevelCost(tile, buildLevel, hagglerActive);

    if (player.money < calc.totalCost) {
      return { ok: false, error: `Yetersiz bakiye! Toplam ${calc.totalCost}${this.boardConfig.currencySymbol} gerekli.` };
    }

    player.money -= calc.totalCost;
    this._recordMoneyDelta(player, -calc.totalCost);
    if (hagglerActive && player.buffs.haggler) player.buffs.haggler = false;

    prop.ownerId = player.id;
    prop.level = calc.buildLevel;
    if (calc.buildLevel > 0) player.stats.buildingsBuilt += calc.buildLevel;
    this.pendingBuy = null;
    if (!player.isBot) this._touchHumanActivity();

    const lvlLabel = calc.buildLevel > 0 ? ` + ${this.boardConfig.buildingNames[calc.buildLevel - 1]}` : '';
    this._log(`${player.name}, ${tile.name}${lvlLabel} satın aldı (${calc.totalCost}${this.boardConfig.currencySymbol})!`, '🏠', 'money');
    this._emit('property_bought', {
      playerId: player.id,
      tileId,
      tileName: tile.name,
      price: calc.totalCost,
      buildLevel: calc.buildLevel,
      viaAuction: false,
    });
    if (calc.buildLevel > 0) {
      this._emit('building_changed', {
        playerId: player.id,
        tileId,
        level: calc.buildLevel,
        buildingName: this.boardConfig.buildingNames[calc.buildLevel - 1],
        action: 'build',
        vfx: 'build_pop',
      });
    }

    this._refreshVictoryThreat(player.id);
    this._finishSubPhase();
    return { ok: true, tileId, price: calc.totalCost, buildLevel: calc.buildLevel };
  }

  declineBuy(playerId) {
    if (this.phase !== PHASES.BUY_DECISION || !this.pendingBuy) {
      return { ok: false, error: 'Şu an satın alma kararı yok.' };
    }
    if (this.pendingBuy.playerId !== playerId) return { ok: false, error: 'Bu karar sana ait değil.' };
    const tileId = this.pendingBuy.tileId;
    this.pendingBuy = null;
    return this._startAuctionForTile(tileId, null);
  }

  _startAuctionForTile(tileId, proceedsOwnerId = null) {
    const tile = this.boardConfig.tiles[tileId];
    const minBid = Math.max(20, Math.floor(tile.price * 0.4));
    const activeIds = this._getActivePlayers().map((p) => p.id);

    if (this.rules.sealedAuctionEnabled) {
      const ms = (this.rules.auctionTimeoutSec || 12) * 1000;
      this.sealedAuction = {
        tileId: tile.id,
        minBid,
        eligibleIds: activeIds,
        bids: {},      // Secret real bids!
        fakeBids: {},  // Public bluff bids!
        round: 1,
        proceedsOwnerId,
        expiresAt: Date.now() + ms,
      };
      this.phase = PHASES.SEALED_AUCTION;
      this._resetTurnTimer(ms);
      this._log(`🔒 ${tile.name} için GİZLİ İHALE başladı! (12 sn, taban: ${minBid}${this.boardConfig.currencySymbol})`, '🔨', 'chaos');
      this._emit('sealed_auction_started', { tileId: tile.id, minBid });
      return { ok: true, mode: 'sealed' };
    }

    this.auction = {
      tileId: tile.id,
      startingBid: minBid,
      highestBid: minBid,
      highestBidderId: null,
      activeIds,
      passedIds: [],
      proceedsOwnerId,
    };
    this.phase = PHASES.AUCTION;
    this._resetTurnTimer((this.rules.auctionTimeoutSec || 12) * 1000);
    this._log(`🔨 ${tile.name} için AÇIK ARTIRMA başladı! Taban: ${minBid}${this.boardConfig.currencySymbol}`, '🔨');
    this._emit('auction_started', { tileId: tile.id, startingBid: minBid });
    return { ok: true, mode: 'live' };
  }

  submitSealedBid(playerId, rawAmount) {
    if (this.phase !== PHASES.SEALED_AUCTION || !this.sealedAuction) {
      return { ok: false, error: 'Aktif gizli ihale yok.' };
    }
    const sa = this.sealedAuction;
    if (!sa.eligibleIds.includes(playerId)) return { ok: false, error: 'Bu ihalede teklif veremezsin.' };
    const p = this._getPlayer(playerId);
    const amt = Math.max(0, Math.round(Number(rawAmount) || 0));
    if (amt > 0 && amt < sa.minBid) return { ok: false, error: `En az ${sa.minBid} teklif etmelisin (veya 0 ile pas geç).` };
    if (amt > 0 && amt > p.money) return { ok: false, error: 'Bakiyenden fazla teklif veremezsin.' };

    sa.bids[playerId] = amt;
    if (!p.isBot) this._touchHumanActivity();

    if (Object.keys(sa.bids).length >= sa.eligibleIds.length) {
      this._resolveSealedAuction();
    }
    return { ok: true };
  }

  submitSealedFakeBid(playerId, rawAmount) {
    if (this.phase !== PHASES.SEALED_AUCTION || !this.sealedAuction) {
      return { ok: false, error: 'Aktif gizli ihale yok.' };
    }
    const sa = this.sealedAuction;
    if (!sa.eligibleIds.includes(playerId)) return { ok: false, error: 'Bu ihalede yer almıyorsun.' };
    const amt = Math.max(sa.minBid, Math.min(5000, Math.round(Number(rawAmount) || sa.minBid)));
    sa.fakeBids[playerId] = amt;
    const p = this._getPlayer(playerId);
    if (p && !p.isBot) this._touchHumanActivity();
    this._log(`🎭 ${p?.name || 'Oyuncu'} ihalede ${amt}${this.boardConfig.currencySymbol} ilan etti! (Gerçek mi sahte mi?)`, '🎭');
    return { ok: true };
  }

  _resolveSealedAuction() {
    const sa = this.sealedAuction;
    if (!sa) return;
    const tile = this.boardConfig.tiles[sa.tileId];
    const prop = this.properties[sa.tileId];
    const sym = this.boardConfig.currencySymbol;

    let maxReal = 0;
    let topBidders = [];
    for (const id of sa.eligibleIds) {
      const p = this._getPlayer(id);
      const bid = sa.bids[id] || 0;
      if (!p || p.bankrupt || bid < sa.minBid || bid > p.money) continue;
      if (bid > maxReal) {
        maxReal = bid;
        topBidders = [id];
      } else if (bid === maxReal) {
        topBidders.push(id);
      }
    }

    // Fake-bid penalty check: if a player's announced fake bid was strictly higher than maxReal (bluffing top) AND > their real bid
    for (const [fid, fAmt] of Object.entries(sa.fakeBids)) {
      const real = sa.bids[fid] || 0;
      if (fAmt > maxReal && fAmt > real) {
        const fp = this._getPlayer(fid);
        if (fp && !fp.bankrupt) {
          const fine = Math.max(40, Math.min(150, Math.round(fAmt * 0.15)));
          fp.money -= fine;
          this.pot += fine;
          this._recordMoneyDelta(fp, -fine);
          this._log(`🤡 Sahte teklif cezası! ${fp.name} boşuna ${fAmt}${sym} ilan ettiği için ${fine}${sym} ceza ödedi!`, '🤡', 'penalty');
        }
      }
    }

    // Tiebreaker round 2 if tied on round 1!
    if (topBidders.length > 1 && sa.round === 1) {
      const ms = 8_000;
      this.sealedAuction = {
        tileId: sa.tileId,
        minBid: maxReal + 10,
        eligibleIds: topBidders,
        bids: {},
        fakeBids: {},
        round: 2,
        proceedsOwnerId: sa.proceedsOwnerId,
        expiresAt: Date.now() + ms,
      };
      this._resetTurnTimer(ms);
      this._log(`⚖️ Gizli ihalede eşitlik (${maxReal}${sym})! 8 saniyelik 2. tur başladı!`, '🔨', 'chaos');
      return;
    }

    const winnerId = topBidders.length > 0 ? this._pickRandom(topBidders) : null;
    const winner = winnerId ? this._getPlayer(winnerId) : null;
    const revealedBids = Object.entries(sa.bids).map(([pid, amt]) => ({
      playerId: pid,
      playerName: this._getPlayer(pid)?.name || pid,
      amount: amt,
      fakeBid: sa.fakeBids[pid] || null,
    }));

    if (winner && maxReal > 0 && winner.money >= maxReal) {
      winner.money -= maxReal;
      this._recordMoneyDelta(winner, -maxReal);
      if (sa.proceedsOwnerId) {
        const prev = this._getPlayer(sa.proceedsOwnerId);
        if (prev && !prev.bankrupt) { prev.money += maxReal; this._recordMoneyDelta(prev, maxReal); }
      }
      prop.ownerId = winner.id;
      prop.companyId = null;
      this._log(`🏆 GİZLİ İHALE SONUCU: ${winner.name}, ${tile.name} mülkünü ${maxReal}${sym} ile kazandı!`, '🏆', 'money');
      this._emit('property_bought', { playerId: winner.id, tileId: tile.id, tileName: tile.name, price: maxReal, viaAuction: true });
      this._emit('sealed_auction_resolved', { tileId: tile.id, winnerId: winner.id, amount: maxReal, revealedBids });
      this._refreshVictoryThreat(winner.id);
    } else {
      this._log(`🔨 ${tile.name} gizli ihalesinde geçerli teklif çıkmadı.`, '🔨');
      this._emit('sealed_auction_resolved', { tileId: tile.id, winnerId: null, amount: 0, revealedBids });
    }

    this.sealedAuction = null;
    this._finishSubPhase();
  }

  auctionBid(playerId, rawAmount) {
    if (this.phase !== PHASES.AUCTION || !this.auction) return { ok: false, error: 'Aktif açık artırma yok.' };
    const a = this.auction;
    if (!a.activeIds.includes(playerId)) return { ok: false, error: 'Katılımcı değilsin.' };
    if (a.highestBidderId === playerId) return { ok: false, error: 'En yüksek teklif zaten sende.' };
    const p = this._getPlayer(playerId);
    const amount = Math.round(Number(rawAmount) || 0);
    const minNext = a.highestBidderId === null ? a.startingBid : a.highestBid + 10;
    if (amount < minNext) return { ok: false, error: `En az ${minNext} teklif vermelisin.` };
    if (amount > p.money) return { ok: false, error: 'Yetersiz bakiye.' };

    a.highestBid = amount;
    a.highestBidderId = playerId;
    if (!p.isBot) this._touchHumanActivity();
    this._resetTurnTimer((this.rules.auctionTimeoutSec || 12) * 1000);
    this._log(`${p.name} açık artırmada ${amount}${this.boardConfig.currencySymbol} teklif verdi!`, '🔨');
    if (a.activeIds.length === 1) this._resolveAuction();
    return { ok: true, amount };
  }

  auctionPass(playerId) {
    if (this.phase !== PHASES.AUCTION || !this.auction) return { ok: false, error: 'Aktif açık artırma yok.' };
    const a = this.auction;
    const idx = a.activeIds.indexOf(playerId);
    if (idx === -1) return { ok: false, error: 'Aktif değilsin.' };
    if (a.highestBidderId === playerId) return { ok: false, error: 'Liderken çekilemezsin.' };
    a.activeIds.splice(idx, 1);
    a.passedIds.push(playerId);
    if (a.activeIds.length === 0 || (a.activeIds.length === 1 && a.highestBidderId === a.activeIds[0])) {
      this._resolveAuction();
    } else {
      this._resetTurnTimer((this.rules.auctionTimeoutSec || 12) * 1000);
    }
    return { ok: true };
  }

  _resolveAuction() {
    const a = this.auction;
    if (!a) return;
    const tile = this.boardConfig.tiles[a.tileId];
    const prop = this.properties[a.tileId];
    const winner = a.highestBidderId ? this._getPlayer(a.highestBidderId) : null;
    if (winner && !winner.bankrupt && winner.money >= a.highestBid) {
      winner.money -= a.highestBid;
      this._recordMoneyDelta(winner, -a.highestBid);
      if (a.proceedsOwnerId) {
        const prev = this._getPlayer(a.proceedsOwnerId);
        if (prev && !prev.bankrupt) prev.money += a.highestBid;
      }
      prop.ownerId = winner.id;
      prop.companyId = null;
      this._log(`${winner.name}, ${tile.name} mülkünü ${a.highestBid}${this.boardConfig.currencySymbol} ile kazandı!`, '🏆', 'money');
      this._emit('property_bought', { playerId: winner.id, tileId: tile.id, tileName: tile.name, price: a.highestBid, viaAuction: true });
      this._refreshVictoryThreat(winner.id);
    }
    this.auction = null;
    this._finishSubPhase();
  }

  // ---------- Building, Selling, Mortgaging ----------

  buildHouse(playerId, tileId) {
    if (this.phase !== PHASES.WAITING_ROLL && this.phase !== PHASES.TURN_ACTIONS) {
      return { ok: false, error: 'Şu an bina dikilemez.' };
    }
    if (this.currentPlayer?.id !== playerId) return { ok: false, error: 'Sadece kendi turunda bina dikebilirsin.' };
    if (this.builtThisTurn) return { ok: false, error: 'Bir turda en fazla 1 kez bina dikebilirsin!' };

    const player = this._getPlayer(playerId);
    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];
    if (!tile || !prop || prop.ownerId !== playerId || prop.companyId) return { ok: false, error: 'Bu mülk sana ait değil.' };
    if (player.position !== tileId) return { ok: false, error: 'Sadece şu an üzerinde durduğun kendi mülküne bina dikebilirsin!' };
    if (tile.group === 'transit') return { ok: false, error: 'Ulaşım duraklarına bina dikilemez.' };
    if (prop.mortgaged) return { ok: false, error: 'İpotekli mülke bina dikilemez.' };
    if (prop.level >= 4) return { ok: false, error: 'Zaten Gökdelen seviyesinde!' };
    if (player.money < tile.buildCost) return { ok: false, error: `Bina için ${tile.buildCost}${this.boardConfig.currencySymbol} gerekli.` };

    player.money -= tile.buildCost;
    prop.level += 1;
    player.stats.buildingsBuilt += 1;
    this.builtThisTurn = true;
    this.pendingBuild = null;
    this._recordMoneyDelta(player, -tile.buildCost);

    const buildingName = this.boardConfig.buildingNames[prop.level - 1];
    this._log(`${player.name}, ${tile.name} üzerine ${buildingName} dikti!`, '🏗️', 'money');
    this._emit('building_changed', { playerId, tileId, level: prop.level, buildingName, action: 'build', vfx: 'build_pop' });
    if (this.phase === PHASES.TURN_ACTIONS && !this.canRollAgain && player.money >= 0 && !player.isBot) {
      this.autoEndAt = Date.now() + 2500;
    }
    return { ok: true, level: prop.level, buildingName };
  }

  sellHouse(playerId, tileId) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) return { ok: false, error: 'Şu an satılamaz.' };
    const player = this._getPlayer(playerId);
    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];
    if (!player || !tile || !prop || prop.ownerId !== playerId || prop.companyId || prop.level <= 0) {
      return { ok: false, error: 'Satılacak bina yok.' };
    }
    const refund = Math.floor(tile.buildCost * 0.5);
    prop.level -= 1;
    player.money += refund;
    this._emit('building_changed', { playerId, tileId, level: prop.level, action: 'sell' });
    return { ok: true, level: prop.level, refund };
  }

  toggleMortgage(playerId, tileId) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) return { ok: false, error: 'Şu an ipotek edilemez.' };
    const player = this._getPlayer(playerId);
    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];
    if (!player || !tile || !prop || prop.ownerId !== playerId || prop.companyId) return { ok: false, error: 'Bu mülk sana ait değil.' };
    if (prop.level > 0) return { ok: false, error: 'Önce binaları satmalısın.' };

    if (!prop.mortgaged) {
      const cash = Math.floor(tile.price * 0.5);
      prop.mortgaged = true;
      player.money += cash;
      this._refreshVictoryThreat();
      return { ok: true, mortgaged: true, cash };
    } else {
      const cost = Math.ceil((tile.price * 55) / 100);
      if (player.money < cost) return { ok: false, error: `İpotek kaldırmak için ${cost} gerekli.` };
      prop.mortgaged = false;
      player.money -= cost;
      this._refreshVictoryThreat(playerId);
      return { ok: true, mortgaged: false, cost };
    }
  }

  // ---------- Perks & 15 Friendship-Ending Cards (Section 7) ----------

  usePerk(playerId, perkIndex, target = null, options = {}) {
    const player = this.currentPlayer;
    if (!player || player.id !== playerId || player.bankrupt) {
      return { ok: false, error: 'Kartı sadece kendi turunda kullanabilirsin.' };
    }
    if (!Number.isInteger(perkIndex) || perkIndex < 0 || perkIndex >= player.perks.length) {
      return { ok: false, error: 'Geçersiz kart seçimi.' };
    }
    const perk = player.perks[perkIndex];
    const allowedPhase =
      this.phase === PHASES.WAITING_ROLL ||
      this.phase === PHASES.TURN_ACTIONS ||
      (perk.id === 'haggler' && this.phase === PHASES.BUY_DECISION);
    if (!allowedPhase) return { ok: false, error: 'Bu aşamada kart kullanılamaz.' };
    if (perk.timing === 'passive') return { ok: false, error: `${perk.name} pasif bir karttır, otomatik devreye girer.` };

    const targetTileId = typeof target === 'number' ? target : (target && Number.isInteger(Number(target.tileId)) ? Number(target.tileId) : null);
    const targetPlayerId = target && typeof target.playerId === 'string' ? target.playerId : null;

    // Anti-dogpile & Non-Aggression Treaty check for sabotage cards!
    if (perk.sabotage) {
      const victimId = targetPlayerId || (targetTileId !== null ? this.properties[targetTileId]?.ownerId : null);
      if (victimId && victimId !== player.id) {
        const victim = this._getPlayer(victimId);
        if (victim && (victim.targetShieldTurns || 0) > 0) {
          return { ok: false, error: `${victim.name} geçici sabotaj koruması altında (1 tur)!` };
        }
        if (hasActiveTreaty(this, player.id, victimId, 'non_aggression')) {
          return { ok: false, error: 'Saldırmazlık anlaşman olan oyuncuya sabotaj yapamazsın (önce ihanet et)!' };
        }
      }
    }

    const markSabotageHit = (victim) => {
      player.stats.sabotagesUsed += 1;
      if (!victim) return;
      victim.stats.timesTargeted += 1;
      victim.sabotageHitCount = (victim.sabotageHitCount || 0) + 1;
      if (victim.sabotageHitCount >= 2) {
        victim.targetShieldTurns = 1;
        victim.sabotageHitCount = 0;
      }
    };

    const consume = () => {
      player.perks.splice(perkIndex, 1);
      this.autoEndAt = null;
      this._resetTurnTimer();
      if (!player.isBot) this._touchHumanActivity();
    };

    const sym = this.boardConfig.currencySymbol;

    switch (perk.id) {
      case 'loaded_dice':
        if (this.phase !== PHASES.WAITING_ROLL) return { ok: false, error: 'Zar atmadan önce kullan!' };
        player.buffs.loadedDice = true;
        consume();
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, vfx: perk.vfx });
        return { ok: true };

      case 'mafia_shield':
        player.buffs.mafiaShield = true;
        consume();
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, vfx: perk.vfx });
        return { ok: true };

      case 'haggler':
        player.buffs.haggler = true;
        if (this.pendingBuy?.playerId === player.id && !this.pendingBuy.hagglerActive) {
          this.pendingBuy.hagglerActive = true;
          this.pendingBuy.discountedPrice = Math.round(this.pendingBuy.price * 0.75);
        }
        consume();
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, vfx: perk.vfx });
        return { ok: true };

      case 'fake_bankruptcy':
        player.buffs.fakeBankruptcyTurns = 1;
        consume();
        this._log(`🤡 ${player.name} Sahte İflas ilan etti — 1 tur kira ödemeyecek!`, '🤡', 'perk');
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, vfx: perk.vfx });
        return { ok: true };

      case 'illegal_wire': {
        const prop = this.properties[targetTileId];
        if (!prop || !prop.ownerId || prop.ownerId === player.id) return { ok: false, error: 'Rakip mülkü seç.' };
        if (prop.shieldedTurns > 0) return { ok: false, error: 'Bu mülk Mal Kaçırma kalkanıyla korunuyor!' };
        prop.wiretapOwnerId = player.id;
        markSabotageHit(this._getPlayer(prop.ownerId));
        consume();
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, target: { tileId: targetTileId }, vfx: perk.vfx });
        return { ok: true };
      }

      case 'fake_deed': {
        const prop = this.properties[targetTileId];
        if (!prop || !prop.ownerId || prop.ownerId === player.id) return { ok: false, error: 'Rakip mülkü seç.' };
        if (prop.shieldedTurns > 0) return { ok: false, error: 'Bu mülk Mal Kaçırma kalkanıyla korunuyor!' };
        prop.fakeDeedOwnerId = player.id;
        prop.fakeDeedTurns = 2;
        markSabotageHit(this._getPlayer(prop.ownerId));
        consume();
        this._log(`📜 ${player.name}, ${this.boardConfig.tiles[targetTileId].name} üzerine SAHTE TAPU çaktı (2 tur kirası ona akar)!`, '📜', 'penalty');
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, target: { tileId: targetTileId }, vfx: perk.vfx });
        return { ok: true };
      }

      case 'demolition_order': {
        const prop = this.properties[targetTileId];
        if (!prop || !prop.ownerId || prop.ownerId === player.id || prop.level <= 0) {
          return { ok: false, error: 'Binası olan bir rakip mülkü seç.' };
        }
        if (prop.shieldedTurns > 0) return { ok: false, error: 'Bu mülk Mal Kaçırma kalkanıyla korunuyor!' };
        const wasHigh = prop.level >= 3;
        const victim = this._getPlayer(prop.ownerId);
        prop.level = Math.max(0, prop.level - 2);
        if (victim) victim.stats.buildingsDemolished += 1;
        markSabotageHit(victim);
        consume();
        this._log(`🚜 YIKIM KARARI! ${player.name}, ${this.boardConfig.tiles[targetTileId].name} binasını 2 seviye yıktı!`, '🚜', 'penalty');
        this._emit('building_changed', { playerId: prop.ownerId, tileId: targetTileId, level: prop.level, action: 'demolish', vfx: 'demolition' });
        if (wasHigh && victim) checkBountyTrigger(this, 'demolish_skyscraper', victim.id, player.id);
        return { ok: true };
      }

      case 'drain_accounts': {
        const victim = this._getPlayer(targetPlayerId);
        if (!victim || victim.bankrupt || victim.id === player.id) return { ok: false, error: 'Aktif bir rakip seç.' };
        const stolen = Math.max(0, Math.min(350, Math.round(Math.max(0, victim.money) * 0.2)));
        victim.money -= stolen;
        player.money += stolen;
        this._recordMoneyDelta(player, stolen);
        this._recordMoneyDelta(victim, -stolen);
        markSabotageHit(victim);
        consume();
        this._log(`🏦 HESAPLARI BOŞALT! ${player.name}, ${victim.name}'in kasasından ${stolen}${sym} çaldı!`, '🏦', 'penalty');
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, target: { playerId: victim.id }, vfx: perk.vfx });
        return { ok: true };
      }

      case 'mayor_tax': {
        const victim = this._getPlayer(targetPlayerId);
        if (!victim || victim.bankrupt || victim.id === player.id) return { ok: false, error: 'Aktif bir rakip seç.' };
        victim.money -= 200;
        this.pot += 200;
        this._recordMoneyDelta(victim, -200);
        markSabotageHit(victim);
        consume();
        this._log(`⚖️ BELEDİYE BAŞKANI! ${player.name}, ${victim.name}'e 200${sym} vergi kesti (Kaos Potu'na)!`, '⚖️', 'penalty');
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, target: { playerId: victim.id }, vfx: perk.vfx });
        return { ok: true };
      }

      case 'rent_trap': {
        const victim = this._getPlayer(targetPlayerId);
        if (!victim || victim.bankrupt || victim.id === player.id) return { ok: false, error: 'Aktif bir rakip seç.' };
        const myProps = Object.values(this.properties).filter((p) => p.ownerId === player.id && !p.mortgaged && p.sealedTurns === 0);
        if (myProps.length === 0) return { ok: false, error: 'Önce kira alabileceğin bir mülkün olmalı.' };
        myProps.sort((a, b) => this._ringDistance(victim.position, a.tileId) - this._ringDistance(victim.position, b.tileId));
        const trapProp = myProps[0];
        const trapTile = this.boardConfig.tiles[trapProp.tileId];
        const fromTile = victim.position;
        victim.position = trapTile.id;
        markSabotageHit(victim);
        consume();
        this._emit('teleport', { playerId: victim.id, fromTile, toTile: trapTile.id, vfx: 'teleport', reason: 'Kira Tuzağı!' });
        const rent = this.calculateRent(trapTile.id, { payerId: victim.id });
        this._settleRentPayment(victim, player, trapTile, trapProp, rent);
        this._log(`🪤 KİRA TUZAĞI! ${player.name}, ${victim.name}'i ${trapTile.name} karesine çekip ${rent}${sym} kira aldı!`, '🪤', 'penalty');
        return { ok: true };
      }

      case 'shift_debt': {
        const scapegoat = this._getPlayer(targetPlayerId);
        if (!scapegoat || scapegoat.bankrupt || scapegoat.id === player.id) return { ok: false, error: 'Başka bir aktif oyuncu seç.' };
        player.buffs.shiftDebtTargetId = scapegoat.id;
        consume();
        this._log(`💳 ${player.name} Borcu Kitle kartını hazırladı!`, '💳', 'perk');
        return { ok: true };
      }

      case 'mole': {
        const victim = this._getPlayer(targetPlayerId);
        if (!victim || victim.bankrupt || victim.id === player.id) return { ok: false, error: 'Aktif bir rakip seç.' };
        player.moleIntel[victim.id] = 3;
        consume();
        this._log(`🕵️ ${player.name} bir rakibinin içine KÖSTEBEK soktu!`, '🕵️', 'perk');
        return { ok: true };
      }

      case 'backstab': {
        const tr = (this.treaties || []).find(
          (t) => t.status === 'active' && (t.fromPlayerId === player.id || t.toPlayerId === player.id) &&
            (!targetPlayerId || t.fromPlayerId === targetPlayerId || t.toPlayerId === targetPlayerId)
        );
        if (!tr) return { ok: false, error: 'Bozulacak aktif bir anlaşman yok.' };
        consume();
        return _betrayTreaty(this, player.id, tr.id, { doubleRent: true });
      }

      case 'forced_swap': {
        const myTileId = Number(target?.myTileId);
        const oppTileId = Number(target?.oppTileId ?? targetTileId);
        const myProp = this.properties[myTileId];
        const oppProp = this.properties[oppTileId];
        if (!myProp || !oppProp || myProp.ownerId !== player.id || !oppProp.ownerId || oppProp.ownerId === player.id) {
          return { ok: false, error: 'Kendi mülkünle bir rakip mülkünü seç.' };
        }
        if (oppProp.shieldedTurns > 0) return { ok: false, error: 'Rakip mülkü Mal Kaçırma ile korunuyor!' };
        const myVal = this.boardConfig.tiles[myTileId].price;
        const oppVal = this.boardConfig.tiles[oppTileId].price;
        if (Math.abs(myVal - oppVal) > Math.max(myVal, oppVal) * 0.25) {
          return { ok: false, error: 'İki mülk arasındaki değer farkı en fazla %25 olabilir!' };
        }
        const victim = this._getPlayer(oppProp.ownerId);
        oppProp.ownerId = player.id;
        myProp.ownerId = victim.id;
        markSabotageHit(victim);
        consume();
        this._log(`🔄 ZORUNLU TAKAS! ${player.name}: ${this.boardConfig.tiles[myTileId].name} ⇄ ${this.boardConfig.tiles[oppTileId].name}!`, '🔄', 'chaos');
        this._refreshVictoryThreat(player.id);
        return { ok: true };
      }

      case 'asset_shield': {
        const prop = this.properties[targetTileId];
        if (!prop || prop.ownerId !== player.id) return { ok: false, error: 'Kendi mülkünü seç.' };
        prop.shieldedTurns = 2;
        consume();
        this._log(`💍 ${player.name}, ${this.boardConfig.tiles[targetTileId].name} mülkünü 2 tur sabotaj ve el koymaya kapattı!`, '💍', 'perk');
        return { ok: true };
      }

      case 'expose_vote': {
        if (!this.lastVoteRecord) return { ok: false, error: 'Henüz yapılmış bir Gizli Halk Oylaması yok.' };
        consume();
        const lines = Object.entries(this.lastVoteRecord.votes).map(([voterId, optId]) => {
          const vName = this._getPlayer(voterId)?.name || voterId;
          const tName = this._getPlayer(optId)?.name || COLOR_GROUPS[optId]?.label || optId;
          return `${vName} → ${tName}`;
        });
        const desc = `🔍 İFŞA! Son oylamada ("${this.lastVoteRecord.topic.title}"): ${lines.join(' | ')}`;
        this._log(desc, '🔍', 'chaos');
        this._emit('card_popup', { category: 'chaos', title: '🔍 GİZLİ OYLAMA İFŞA EDİLDİ!', emoji: '🔍', description: desc, vfx: 'sparkle' });
        return { ok: true };
      }

      case 'expropriation': {
        const prop = this.properties[targetTileId];
        if (!prop || !prop.ownerId || prop.ownerId === player.id) return { ok: false, error: 'Rakip mülkü seç.' };
        if (prop.shieldedTurns > 0) return { ok: false, error: 'Bu mülk Mal Kaçırma ile korunuyor!' };
        const prevOwnerId = prop.ownerId;
        markSabotageHit(this._getPlayer(prevOwnerId));
        consume();
        this._log(`🏛️ KAMULAŞTIRMA! ${player.name}, ${this.boardConfig.tiles[targetTileId].name} mülkünü ihaleye çıkardı!`, '🏛️', 'chaos');
        this._startAuctionForTile(targetTileId, prevOwnerId);
        return { ok: true };
      }

      case 'free_contractor': {
        const prop = this.properties[targetTileId];
        const tile = this.boardConfig.tiles[targetTileId];
        if (!prop || !tile || prop.ownerId !== player.id || tile.group === 'transit' || prop.mortgaged || prop.level >= 4) {
          return { ok: false, error: 'İnşaata uygun kendi mülkünü seç.' };
        }
        prop.level += 1;
        player.stats.buildingsBuilt += 1;
        consume();
        this._emit('building_changed', { playerId, tileId: targetTileId, level: prop.level, buildingName: this.boardConfig.buildingNames[prop.level - 1], action: 'free_build', vfx: 'build_pop' });
        return { ok: true };
      }

      case 'tourist_boom': {
        const prop = this.properties[targetTileId];
        if (!prop || prop.ownerId !== player.id || prop.mortgaged) return { ok: false, error: 'Kendi mülkünü seç.' };
        prop.festivalTurns = 3;
        consume();
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, target: { tileId: targetTileId }, vfx: perk.vfx });
        return { ok: true };
      }

      case 'garnish_salary': {
        const victim = this._getPlayer(targetPlayerId);
        if (!victim || victim.bankrupt || victim.id === player.id) return { ok: false, error: 'Rakip seç.' };
        victim.buffs.garnishedBy = player.id;
        markSabotageHit(victim);
        consume();
        this._emit('perk_used', { playerId, perkId: perk.id, title: perk.name, emoji: perk.emoji, target: { playerId: victim.id }, vfx: perk.vfx });
        return { ok: true };
      }

      case 'ufo_teleport': {
        if (targetTileId === null || targetTileId < 0 || targetTileId > 31) return { ok: false, error: 'Geçerli kare seç (0-31).' };
        const fromTile = player.position;
        player.position = targetTileId;
        consume();
        this._emit('teleport', { playerId, fromTile, toTile: targetTileId, vfx: 'ufo', reason: 'UFO Kaçırması!' });
        this._resolveLanding(player, targetTileId, options);
        return { ok: true };
      }

      case 'secret_tunnel': {
        const fromTile = player.position;
        const toTile = (fromTile + 16) % 32;
        player.position = toTile;
        consume();
        this._emit('teleport', { playerId, fromTile, toTile, vfx: 'teleport', reason: 'Gizli Tünel!' });
        this._resolveLanding(player, toTile, options);
        return { ok: true };
      }

      default:
        return { ok: false, error: 'Bilinmeyen kart.' };
    }
  }

  // ---------- Penalties & Chaos Events ----------

  triggerPenaltyCard(player, card) {
    // Passive Uno Reverse reflection
    const revIdx = player.perks.findIndex((c) => c.id === 'uno_reverse');
    if (revIdx !== -1) {
      const others = this._getActivePlayers().filter((p) => p.id !== player.id);
      if (others.length > 0) {
        player.perks.splice(revIdx, 1);
        const victim = this._pickRandom(others);
        this._log(`🔄 ${player.name} Suçu Üstüne At ile "${card.name}" cezasını ${victim.name}'e yansıttı!`, '🔄', 'perk');
        this._executePenalty(victim, card);
        return;
      }
    }
    this._executePenalty(player, card);
  }

  _executePenalty(player, card) {
    const sym = this.boardConfig.currencySymbol;
    let detail = card.shortDesc;

    switch (card.id) {
      case 'zoning_cancel': {
        const built = Object.values(this.properties).filter((p) => p.ownerId === player.id && p.level > 0).sort((a, b) => b.level - a.level);
        if (built[0]) {
          built[0].level -= 1;
          player.stats.buildingsDemolished += 1;
          this._emit('building_changed', { playerId: player.id, tileId: built[0].tileId, level: built[0].level, action: 'demolish', vfx: 'demolition' });
        } else {
          player.money -= 90; this.pot += 90;
        }
        break;
      }
      case 'wrong_dolmus': {
        player.money -= 40; this.pot += 40;
        const oppProps = Object.values(this.properties).filter((p) => p.ownerId && p.ownerId !== player.id);
        if (oppProps.length > 0) {
          oppProps.sort((a, b) => this.boardConfig.tiles[a.tileId].price - this.boardConfig.tiles[b.tileId].price);
          const target = oppProps[0];
          const fromTile = player.position;
          player.position = target.tileId;
          this._emit('teleport', { playerId: player.id, fromTile, toTile: target.tileId, vfx: 'teleport', reason: 'Yanlış Dolmuş!' });
          const rent = this.calculateRent(target.tileId, { payerId: player.id });
          this._settleRentPayment(player, this._getPlayer(target.ownerId), this.boardConfig.tiles[target.tileId], target, rent);
        }
        break;
      }
      case 'crypto_crash': {
        const loss = Math.min(220, Math.round(Math.max(0, player.money) * 0.15));
        player.money -= loss; this.pot += loss;
        if (!player.badges.includes('Batık Coin NFT')) player.badges.push('Batık Coin NFT');
        break;
      }
      case 'robin_hood': {
        const active = this._getActivePlayers().sort((a, b) => a.money - b.money);
        if (active.length >= 2) {
          const poorest = active[0];
          const donor = poorest.id === player.id ? active[active.length - 1] : player;
          donor.money -= 100; poorest.money += 100;
          this._emit('gold_rain', { playerId: poorest.id, amount: 100, vfx: 'gold_rain' });
        }
        break;
      }
      case 'crab_walk': player.debuffs.crabWalkTurns += 2; break;
      case 'seal_property': {
        const owned = Object.values(this.properties).filter((p) => p.ownerId === player.id);
        if (owned[0]) owned[0].sealedTurns = 2;
        else { player.money -= 60; this.pot += 60; }
        break;
      }
      case 'heavy_weight': player.debuffs.heavyWeightTurns += 1; break;
      case 'tax_collector':
        this.taxCollector = { tileId: 24, targetPlayerId: player.id, turnsLeft: 3 };
        break;
      case 'public_service': {
        const others = this._getActivePlayers().filter((p) => p.id !== player.id);
        for (const o of others) { player.money -= 45; o.money += 45; }
        break;
      }
      case 'forced_quarantine': {
        const fromTile = player.position;
        player.position = 8;
        player.jailTurns = 2;
        this.canRollAgain = false;
        this._emit('teleport', { playerId: player.id, fromTile, toTile: 8, vfx: 'jail', reason: 'Acil Karantina!' });
        break;
      }
    }

    this._log(`${card.emoji} ${player.name}: ${card.name} — ${detail}`, card.emoji, 'penalty');
    this._emit('card_popup', { playerId: player.id, category: 'penalty', cardId: card.id, title: card.name, emoji: card.emoji, description: detail, vfx: card.vfx });
  }

  triggerChaosEvent(triggerPlayer, ev) {
    if (ev.id === 'secret_vote') {
      startSecretVote(this);
      return;
    }
    if (ev.id === 'split_or_steal') {
      startSplitOrSteal(this, triggerPlayer.id);
      return;
    }

    const active = this._getActivePlayers();
    switch (ev.id) {
      case 'inflation_shock':
      case 'festival_freeze':
        this.activeChaos.push({ id: ev.id, name: ev.name, emoji: ev.emoji, turnsLeft: ev.durationRounds || 2 });
        if (ev.id === 'festival_freeze') {
          for (const p of active) { p.money -= 50; this.pot += 50; }
        }
        break;
      case 'earthquake':
        for (const p of active) {
          const built = Object.values(this.properties).filter((pr) => pr.ownerId === p.id && pr.level > 0);
          if (built.length > 0 && this._rng() < 0.45) {
            built[0].level -= 1;
            p.stats.buildingsDemolished += 1;
            this._emit('building_changed', { playerId: p.id, tileId: built[0].tileId, level: built[0].level, action: 'demolish', vfx: 'earthquake' });
          } else if (built.length === 0) {
            p.money += 50;
          }
        }
        break;
      case 'musical_chairs':
        if (active.length >= 2) {
          const positions = active.map((p) => p.position);
          active.forEach((p, idx) => {
            const fromTile = p.position;
            const toTile = positions[(idx + 1) % active.length];
            p.position = toTile;
            this._emit('teleport', { playerId: p.id, fromTile, toTile, vfx: 'ufo' });
          });
        }
        break;
      case 'election_bonus': {
        const richest = [...active].sort((a, b) => b.money - a.money)[0];
        for (const p of active) p.money += p.id === richest?.id ? 25 : 100;
        break;
      }
    }

    this._log(`${ev.emoji} KAOS ÇARKI: ${ev.name} — ${ev.shortDesc}`, ev.emoji, 'chaos');
    this._emit('card_popup', { category: 'chaos', cardId: ev.id, title: ev.name, emoji: ev.emoji, description: ev.shortDesc, vfx: ev.vfx });
  }

  // ---------- Social System Delegates ----------

  proposeTreaty(pid, payload) { return _proposeTreaty(this, pid, payload); }
  respondTreaty(pid, tid, accept) { return _respondTreaty(this, pid, tid, accept); }
  betrayTreaty(pid, tid) { return _betrayTreaty(this, pid, tid); }
  repayLoan(pid, tid) { return _repayLoan(this, pid, tid); }

  createCompany(pid, payload) { return _createCompany(this, pid, payload); }
  buyCompanyShares(pid, payload) { return _buyCompanyShares(this, pid, payload); }
  companyBuyProperty(pid, payload) { const r = _companyBuyProperty(this, pid, payload); if (r.ok) this._refreshVictoryThreat(pid); return r; }
  companyBuild(pid, payload) { return _companyBuild(this, pid, payload); }

  placeBounty(pid, payload) { return _placeBounty(this, pid, payload); }
  castVote(pid, optId) { return _castSecretVote(this, pid, optId); }
  decideSplitOrSteal(pid, choice) { return _decideSplitOrSteal(this, pid, choice); }
  reactSplitOrSteal(pid, emoji) { return _reactSplitOrSteal(this, pid, emoji); }

  // ---------- Trading ----------

  proposeTrade(fromPlayerId, { toPlayerId, offerMoney = 0, requestMoney = 0, offerTiles = [], requestTiles = [], offerPerkIndices = [], requestPerkIndices = [] } = {}) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) return { ok: false, error: 'Takas şu an kapalı.' };
    const fromP = this._getPlayer(fromPlayerId);
    const toP = this._getPlayer(toPlayerId);
    if (!fromP || !toP || fromP.bankrupt || toP.bankrupt || fromP.id === toP.id) return { ok: false, error: 'Geçersiz takas tarafı.' };
    const cleanOffM = Math.max(0, Math.round(Number(offerMoney) || 0));
    const cleanReqM = Math.max(0, Math.round(Number(requestMoney) || 0));
    if (cleanOffM > fromP.money) return { ok: false, error: 'Teklif ettiğin nakit bakiyenden fazla.' };
    const trade = {
      id: makeId('tr'),
      fromPlayerId,
      toPlayerId,
      offerMoney: cleanOffM,
      requestMoney: cleanReqM,
      offerTiles: [...new Set((offerTiles || []).map(Number).filter((id) => this.properties[id]?.ownerId === fromP.id && this.properties[id]?.level === 0))],
      requestTiles: [...new Set((requestTiles || []).map(Number).filter((id) => this.properties[id]?.ownerId === toP.id && this.properties[id]?.level === 0))],
      offerPerkIndices: (offerPerkIndices || []).map(Number).filter((i) => i >= 0 && i < fromP.perks.length),
      requestPerkIndices: (requestPerkIndices || []).map(Number).filter((i) => i >= 0 && i < toP.perks.length),
      offerPerkIds: (offerPerkIndices || []).map((i) => fromP.perks[i]?.id).filter(Boolean),
      requestPerkIds: (requestPerkIndices || []).map((i) => toP.perks[i]?.id).filter(Boolean),
    };
    this.pendingTrades.push(trade);
    this._emit('trade_proposed', { trade });
    return { ok: true, trade };
  }

  respondTrade(playerId, tradeId, accept) {
    const idx = this.pendingTrades.findIndex((t) => t.id === tradeId);
    if (idx === -1) return { ok: false, error: 'Takas bulunamadı.' };
    const tr = this.pendingTrades[idx];
    this.pendingTrades.splice(idx, 1);
    if (!accept) {
      this._emit('trade_resolved', { tradeId, accepted: false, fromPlayerId: tr.fromPlayerId, toPlayerId: tr.toPlayerId });
      return { ok: true, accepted: false };
    }
    if (tr.toPlayerId !== playerId) return { ok: false, error: 'Bu takası sadece alıcı onaylayabilir.' };
    const fromP = this._getPlayer(tr.fromPlayerId);
    const toP = this._getPlayer(tr.toPlayerId);
    if (!fromP || !toP || fromP.money < tr.offerMoney || toP.money < tr.requestMoney) return { ok: false, error: 'Yetersiz bakiye.' };

    fromP.money = fromP.money - tr.offerMoney + tr.requestMoney;
    toP.money = toP.money - tr.requestMoney + tr.offerMoney;
    tr.offerTiles.forEach((id) => { if (this.properties[id]?.ownerId === fromP.id) this.properties[id].ownerId = toP.id; });
    tr.requestTiles.forEach((id) => { if (this.properties[id]?.ownerId === toP.id) this.properties[id].ownerId = fromP.id; });

    this._emit('trade_resolved', { tradeId, accepted: true, fromPlayerId: fromP.id, toPlayerId: toP.id });
    this._refreshVictoryThreat();
    return { ok: true, accepted: true };
  }

  // ---------- Alt-Victory Threat, Turn Flow, Bankruptcy & Timers ----------

  _refreshVictoryThreat(actorId = null) {
    if (this.phase === PHASES.GAME_OVER || !this.rules.altVictoryEnabled) return;
    const candidates = evaluateAltVictories(this);

    if (this.victoryThreat) {
      const stillValid = candidates.find(
        (c) => c.playerId === this.victoryThreat.playerId && c.type === this.victoryThreat.type
      );
      if (stillValid) {
        this.victoryThreat.tileIds = stillValid.tileIds;
        return;
      }
      // Threat was disrupted!
      const prevTarget = this.victoryThreat.playerId;
      const prevName = this.victoryThreat.playerName;
      this.victoryThreat = null;
      this._log(`🛡️ ${prevName} oyuncusunun zafer tehdidi bozuldu!`, '🛡️', 'info');
      if (actorId && actorId !== prevTarget) {
        checkBountyTrigger(this, 'stop_victory', prevTarget, actorId);
      }
    }

    if (candidates.length > 0) {
      const c = candidates[0];
      const p = this._getPlayer(c.playerId);
      this.victoryThreat = {
        ...c,
        playerName: p?.name || 'Oyuncu',
        triggeredTurnNumber: this.turnNumber,
      };
      const msg = `⚠️ ${p?.name.toUpperCase()} ${c.label} ZAFERİNE ÇOK YAKIN! Bir sonraki sırasına kadar korursa kazanacak!`;
      this._log(msg, '⚠️', 'chaos');
      this._emit('victory_threat', { ...this.victoryThreat, description: msg });
      this._emit('card_popup', {
        playerId: c.playerId,
        category: 'chaos',
        title: `⚠️ ZAFER TEHDİDİ: ${p?.name}`,
        emoji: '⚠️',
        description: msg,
        vfx: 'sparkle',
      });
    }
  }

  _finishSubPhase() {
    if (this.phase === PHASES.GAME_OVER) return;
    const cur = this.currentPlayer;
    if (!cur || cur.bankrupt) { this._advanceTurnToNextAlive(); return; }
    if (cur.money < 0) {
      this.canRollAgain = false;
      this.pendingBuild = null;
      this.phase = PHASES.TURN_ACTIONS;
      this._resetTurnTimer();
      return;
    }
    if (this.canRollAgain && cur.jailTurns === 0) {
      this.phase = PHASES.WAITING_ROLL;
      this._resetTurnTimer();
    } else {
      this.phase = PHASES.TURN_ACTIONS;
      this._resetTurnTimer();
      if (!this.pendingBuild && !cur.isBot) {
        this.autoEndAt = Date.now() + AUTO_END_DELAY_MS;
      }
    }
  }

  endTurn(playerId) {
    if (this.phase !== PHASES.TURN_ACTIONS) return { ok: false, error: 'Şu an tur bitirilemez.' };
    const p = this.currentPlayer;
    if (!p || p.id !== playerId) return { ok: false, error: 'Sıra sende değil.' };
    if (p.money < 0) return { ok: false, error: 'Bakiyen eksi! Bina sat, ipotek et veya iflas et.' };
    if (!p.isBot) this._touchHumanActivity();
    if (this._checkVictory()) return { ok: true, gameOver: true };
    this._advanceTurnToNextAlive();
    return { ok: true, nextPlayerId: this.currentPlayer?.id };
  }

  _advanceTurnToNextAlive() {
    if (this._checkVictory()) return;
    const prevIndex = this.currentPlayerIndex;
    const len = this.players.length;
    let nextIndex = prevIndex;
    for (let i = 1; i <= len; i++) {
      const c = (prevIndex + i) % len;
      if (!this.players[c].bankrupt) { nextIndex = c; break; }
    }

    const wrappedRound = nextIndex <= prevIndex;
    this.currentPlayerIndex = nextIndex;
    this.turnNumber += 1;

    if (wrappedRound) {
      this.roundNumber += 1;
      this._onNewRound();
      if (this.phase === PHASES.GAME_OVER) return;
    }

    const nextPlayer = this.currentPlayer;
    // Check if nextPlayer survived a full round holding an Alt-Victory condition!
    if (this.victoryThreat && this.victoryThreat.playerId === nextPlayer.id) {
      const stillValid = evaluateAltVictories(this).find(
        (c) => c.playerId === nextPlayer.id && c.type === this.victoryThreat.type
      );
      if (stillValid) {
        this._endGame(nextPlayer.id, stillValid.type, stillValid.label);
        return;
      }
      this.victoryThreat = null;
    }

    // Sudden Death per-turn 100₺ tax!
    const crisis = getCrisisState(this.roundNumber, this.rules);
    if (crisis.suddenDeath && !nextPlayer.bankrupt) {
      nextPlayer.money -= crisis.suddenDeathTax;
      this.pot += crisis.suddenDeathTax;
      this._recordMoneyDelta(nextPlayer, -crisis.suddenDeathTax);
      this._log(`☠️ ANİ ÖLÜM VERGİSİ: ${nextPlayer.name} -${crisis.suddenDeathTax}${this.boardConfig.currencySymbol}`, '☠️', 'penalty');
    }

    // Per-player cooldown ticks
    if ((nextPlayer.bluffCooldownTurns || 0) > 0) nextPlayer.bluffCooldownTurns -= 1;
    if ((nextPlayer.targetShieldTurns || 0) > 0) nextPlayer.targetShieldTurns -= 1;
    if ((nextPlayer.buffs.fakeBankruptcyTurns || 0) > 0) nextPlayer.buffs.fakeBankruptcyTurns -= 1;
    for (const k of Object.keys(nextPlayer.moleIntel || {})) {
      nextPlayer.moleIntel[k] -= 1;
      if (nextPlayer.moleIntel[k] <= 0) delete nextPlayer.moleIntel[k];
    }

    nextPlayer.consecutiveDoubles = 0;
    this.canRollAgain = false;
    this.builtThisTurn = false;
    this.pendingBuild = null;
    this.pendingBuy = null;
    this.pendingTakeover = null;
    this._botPerksUsedThisTurn = false;
    this.phase = PHASES.WAITING_ROLL;
    this._resetTurnTimer();
    this._log(`Sıra ${nextPlayer.name} oyuncusunda.`, '👉');
    this._emit('turn_changed', { playerId: nextPlayer.id, playerName: nextPlayer.name, color: nextPlayer.color, roundNumber: this.roundNumber });
  }

  _onNewRound() {
    // Tick property & chaos timers
    for (const prop of Object.values(this.properties)) {
      if (prop.sealedTurns > 0) prop.sealedTurns -= 1;
      if (prop.festivalTurns > 0) prop.festivalTurns -= 1;
      if (prop.shieldedTurns > 0) prop.shieldedTurns -= 1;
      if (prop.fakeDeedTurns > 0) {
        prop.fakeDeedTurns -= 1;
        if (prop.fakeDeedTurns <= 0) prop.fakeDeedOwnerId = null;
      }
    }
    for (const c of this.activeChaos) c.turnsLeft -= 1;
    this.activeChaos = this.activeChaos.filter((c) => c.turnsLeft > 0);
    if (this.doubleRentGroup) {
      this.doubleRentGroup.turnsLeft -= 1;
      if (this.doubleRentGroup.turnsLeft <= 0) this.doubleRentGroup = null;
    }

    tickTreatiesRound(this);
    tickBountiesRound(this);

    // Quick Match maxRounds check
    if (this.rules.maxRounds > 0 && this.roundNumber > this.rules.maxRounds) {
      const alive = this._getActivePlayers().sort((a, b) => computePlayerNetWorth(this, b.id) - computePlayerNetWorth(this, a.id));
      this._endGame(alive[0]?.id || null, 'max_rounds', `Hızlı Maç (${this.rules.maxRounds} Tur) Net Servet Zaferi`);
      return;
    }

    // Dynamic Economic Crisis milestone announcement!
    const crisis = getCrisisState(this.roundNumber, this.rules);
    if (crisis.stage !== this.lastCrisisStage) {
      this.lastCrisisStage = crisis.stage;
      this._log(`📉 EKONOMİK KRİZ AŞAMASI: ${crisis.label}!`, '📉', 'chaos');
      this._emit('economic_crisis', { roundNumber: this.roundNumber, crisis });
      this._emit('card_popup', {
        category: 'chaos',
        title: `📉 TUR ${this.roundNumber}: ${crisis.label}`,
        emoji: crisis.suddenDeath ? '☠️' : '🔥',
        description: crisis.suddenDeath
          ? 'ANİ ÖLÜM BAŞLADI! Her oyuncu tur başına 100₺ vergi öder!'
          : (crisis.salaryCut ? 'Başlangıç geçiş maaşı kesildi!' : `Tüm kiralar temel değere göre +%${crisis.rentBonusPct} arttı!`),
        vfx: 'earthquake',
      });
    }
  }

  declareBankruptcy(playerId) {
    const player = this._getPlayer(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Oyuncu bulunamadı.' };

    // Passive Son Kazık (final_sting)!
    const stingIdx = player.perks.findIndex((c) => c.id === 'final_sting');
    if (stingIdx !== -1) {
      const targetProp = Object.values(this.properties)
        .filter((p) => p.ownerId && p.ownerId !== player.id && p.level > 0)
        .sort((a, b) => b.level - a.level)[0];
      if (targetProp) {
        targetProp.level -= 1;
        this._log(`🧨 SON KAZIK! ${player.name} batarken ${this.boardConfig.tiles[targetProp.tileId].name} binasını 1 seviye yıktı!`, '🧨', 'penalty');
        this._emit('building_changed', { playerId: targetProp.ownerId, tileId: targetProp.tileId, level: targetProp.level, action: 'demolish', vfx: 'demolition' });
      }
    }

    const creditor = player.debtCreditorId && player.debtCreditorId !== player.id ? this._getPlayer(player.debtCreditorId) : null;
    const validCreditor = creditor && !creditor.bankrupt ? creditor : null;

    player.bankrupt = true;
    handleCompanyPlayerBankrupt(this, player.id);

    for (const prop of Object.values(this.properties)) {
      if (prop.ownerId === player.id && !prop.companyId) {
        prop.ownerId = validCreditor ? validCreditor.id : null;
        prop.level = 0;
        prop.mortgaged = false;
      }
    }
    player.money = 0;
    player.perks = [];
    this.treaties = this.treaties.filter((t) => t.fromPlayerId !== player.id && t.toPlayerId !== player.id);

    this._log(`💀 ${player.name} İFLAS ETTİ!`, '💀', 'penalty');
    this._emit('bankrupt', { playerId: player.id, creditorId: validCreditor?.id || null });
    if (validCreditor) checkBountyTrigger(this, 'bankrupt', player.id, validCreditor.id);

    this._refreshVictoryThreat(validCreditor?.id || null);
    if (this._checkVictory()) return { ok: true, gameOver: true };
    if (this.currentPlayer?.id === player.id) this._advanceTurnToNextAlive();
    return { ok: true };
  }

  _checkVictory() {
    const alive = this._getActivePlayers();
    if (alive.length <= 1) {
      this._endGame(alive[0]?.id || null, 'bankruptcy', 'Son Hayatta Kalan (İflas Zaferi)');
      return true;
    }
    return false;
  }

  _endGame(winnerId, victoryType, victoryLabel) {
    this.phase = PHASES.GAME_OVER;
    this.winnerId = winnerId;
    this.victoryType = victoryType;
    this.victoryLabel = victoryLabel;
    this.matchSummary = computeMatchSummary(this);
    const w = this._getPlayer(winnerId);
    this._log(`👑 OYUN BİTTİ! Kazanan: ${w?.name || 'Kimse'} (${victoryLabel})!`, '👑', 'money');
    this._emit('game_over', { winnerId, victoryType, victoryLabel, matchSummary: this.matchSummary });
  }

  // ---------- Chat & Emotes ----------

  sendChat(playerId, rawText) {
    const p = this._getPlayer(playerId);
    if (!p || typeof rawText !== 'string' || !rawText.trim()) return { ok: false, error: 'Boş mesaj gönderilemez.' };
    const entry = { id: makeId('ch'), ts: Date.now(), playerId: p.id, playerName: p.name, color: p.color, text: rawText.trim().slice(0, 180), isEmote: false };
    this.chatLog.push(entry);
    if (this.chatLog.length > 35) this.chatLog.shift();
    this._emit('chat', entry);
    return { ok: true, message: entry };
  }

  sendEmote(playerId, emoteId) {
    const p = this._getPlayer(playerId);
    const em = EMOTES.find((e) => e.id === emoteId);
    if (!p || !em) return { ok: false, error: 'Geçersiz emote.' };
    const now = Date.now();
    p.emoteTimestamps = (p.emoteTimestamps || []).filter((ts) => now - ts < EMOTE_WINDOW_MS);
    if (p.emoteTimestamps.length >= EMOTE_LIMIT_PER_WINDOW) {
      return { ok: false, error: 'Emote limitin doldu (5 dk/20).' };
    }
    p.emoteTimestamps.push(now);
    const entry = { id: makeId('em'), ts: now, playerId: p.id, playerName: p.name, color: p.color, emoteId: em.id, emoji: em.emoji, text: em.text, isEmote: true };
    this.chatLog.push(entry);
    if (this.chatLog.length > 35) this.chatLog.shift();
    this._emit('emote', entry);
    return { ok: true };
  }

  // ---------- Master Timer Tick (Every Phase Has Safe Timeout!) ----------

  tickTimers(now = Date.now()) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) return { acted: false };

    // Multi-player / Cross-turn interactive phases timeout regardless of whose turn it is!
    if (this.turnExpiresAt && now >= this.turnExpiresAt) {
      if (this.phase === PHASES.RENT_DEMAND && this.pendingRentDemand) {
        this.submitRentDemand(this.pendingRentDemand.landlordId, 'normal');
        return { acted: true, reason: 'timeout_rent_demand' };
      }
      if (this.phase === PHASES.RENT_BLUFF && this.pendingBluff) {
        // Timeout applies normal rent per spec!
        const b = this.pendingBluff;
        const landlord = this._getPlayer(b.landlordId);
        const payer = this._getPlayer(b.payerId);
        const tile = this.boardConfig.tiles[b.tileId];
        const prop = this.properties[b.tileId];
        this.pendingBluff = null;
        this._settleRentPayment(payer, landlord, tile, prop, b.baseRent);
        this._checkHostileTakeover(payer, tile, prop);
        return { acted: true, reason: 'timeout_rent_bluff_normal' };
      }
      if (this.phase === PHASES.SEALED_AUCTION && this.sealedAuction) {
        this._resolveSealedAuction();
        return { acted: true, reason: 'timeout_sealed_auction' };
      }
      if (this.phase === PHASES.AUCTION && this.auction) {
        const toPass = this.auction.activeIds.filter((id) => id !== this.auction.highestBidderId);
        if (toPass.length > 0) this.auctionPass(toPass[0]);
        else this._resolveAuction();
        return { acted: true, reason: 'timeout_auction' };
      }
      if (this.phase === PHASES.SECRET_VOTE && this.secretVote) {
        resolveSecretVote(this);
        return { acted: true, reason: 'timeout_secret_vote' };
      }
      if (this.phase === PHASES.SPLIT_OR_STEAL && this.splitOrSteal) {
        resolveSplitOrSteal(this);
        return { acted: true, reason: 'timeout_split_steal' };
      }
    }

    const cur = this.currentPlayer;
    if (!cur || cur.isBot) return { acted: false };

    if (this.autoEndAt && now >= this.autoEndAt && this.phase === PHASES.TURN_ACTIONS && !this.canRollAgain && !this.pendingBuild && cur.money >= 0) {
      this.autoEndAt = null;
      this.endTurn(cur.id);
      return { acted: true, reason: 'auto_end' };
    }

    if (this.turnExpiresAt && now >= this.turnExpiresAt) {
      if (this.phase === PHASES.WAITING_ROLL) {
        this._log(`⏱️ ${cur.name} süresi doldu — sıra otomatik geçiyor!`, '⏱️');
        this.canRollAgain = false;
        this._advanceTurnToNextAlive();
        return { acted: true, reason: 'timeout_skip_turn' };
      }
      if (this.phase === PHASES.BUY_DECISION && this.pendingBuy) {
        this.declineBuy(cur.id);
        return { acted: true, reason: 'timeout_decline' };
      }
      if (this.phase === PHASES.TAKEOVER_DECISION && this.pendingTakeover) {
        this.declineTakeover(cur.id);
        return { acted: true, reason: 'timeout_takeover_decline' };
      }
      if (this.phase === PHASES.TURN_ACTIONS) {
        if (cur.money < 0) this.declareBankruptcy(cur.id);
        else { this.pendingBuild = null; this.endTurn(cur.id); }
        return { acted: true, reason: 'timeout_end_turn' };
      }
    }
    return { acted: false };
  }

  needsBotAction() { return _needsBotAction(this); }
  runBotStep() { return _runBotStep(this); }
}
