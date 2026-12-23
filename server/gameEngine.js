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
  PERK_CARDS,
} from '../shared/cards.js';
import { PHASES } from '../shared/protocol.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LEVEL_RENT_MULTIPLIERS = [1, 2.2, 4.2, 6.8, 10];
const BOT_NAMES = [
  'KaosBot',
  'MüteahhitBot',
  'DolmuşBot',
  'BorsaBot',
  'BelediyeBot',
  'EmlakBot',
  'MaliyeciBot',
];

export function createRoomCode(length = 5) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_CHARS[crypto.randomInt(0, ROOM_CODE_CHARS.length)];
  }
  return code;
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export const TURN_DURATION_MS = 25_000;
export const AUCTION_TIMEOUT_MS = 15_000;
export const AUTO_END_DELAY_MS = 4_000;
export const EMOTE_WINDOW_MS = 5 * 60 * 1000;
export const EMOTE_LIMIT_PER_WINDOW = 20;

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
    this.pot = 50;
    this.players = [];
    this.properties = {};
    this.taxCollector = null;
    this.activeChaos = [];
    this.lastDice = null;
    this.pendingBuy = null;
    this.auction = null;
    this.pendingTrades = [];
    this.log = [];
    this.chatLog = [];
    this.winnerId = null;

    this.recentEvents = [];
    this.lastHumanActivityAt = Date.now();
    this._botPerksUsedThisTurn = false;
  }

  _resetTurnTimer(ms = TURN_DURATION_MS) {
    this.turnExpiresAt = Date.now() + ms;
    this.autoEndAt = null;
  }

  // ---------- Utilities ----------

  _randInt(min, max) {
    return min + Math.floor(this._rng() * (max - min + 1));
  }

  _pickRandom(arr) {
    return arr[Math.floor(this._rng() * arr.length)];
  }

  _emit(type, payload = {}) {
    const event = {
      id: makeId('ev'),
      type,
      timestamp: Date.now(),
      ...payload,
    };
    this.recentEvents.push(event);
    if (this.recentEvents.length > 15) {
      this.recentEvents.shift();
    }
    if (this.onEvent) {
      try {
        this.onEvent(event);
      } catch {
        // Ignore listener errors so engine state never corrupts
      }
    }
    return event;
  }

  _log(message, icon = '🎲') {
    const entry = {
      id: makeId('log'),
      turn: this.turnNumber,
      icon,
      text: message,
      timestamp: Date.now(),
    };
    this.log.push(entry);
    if (this.log.length > 80) {
      this.log.shift();
    }
    return entry;
  }

  _touchHumanActivity() {
    this.lastHumanActivityAt = Date.now();
  }

  _getPlayer(playerId) {
    return this.players.find((p) => p.id === playerId) || null;
  }

  get currentPlayer() {
    return this.players[this.currentPlayerIndex] || null;
  }

  _getActivePlayers() {
    return this.players.filter((p) => !p.bankrupt);
  }

  _getGroupTileIds(group) {
    if (!group) return [];
    return this.boardConfig.tiles
      .filter((t) => t.type === 'property' && t.group === group)
      .map((t) => t.id);
  }

  ownsFullGroup(playerId, group) {
    if (!group || group === 'transit') return false;
    const ids = this._getGroupTileIds(group);
    if (ids.length === 0) return false;
    return ids.every((id) => this.properties[id]?.ownerId === playerId);
  }

  _groupHasMortgage(group) {
    return this._getGroupTileIds(group).some((id) => this.properties[id]?.mortgaged);
  }

  _hasActiveChaos(chaosId) {
    return this.activeChaos.some((c) => c.id === chaosId && c.turnsLeft > 0);
  }

  _isDiscoveryTile(tileId) {
    const tile = this.boardConfig.tiles[tileId];
    if (!tile || tile.type !== 'property') return false;
    if (tile.group === 'transit') return true;
    const groupIds = this._getGroupTileIds(tile.group);
    return groupIds.length > 0 && groupIds[groupIds.length - 1] === tileId;
  }

  _ringDistance(a, b) {
    const cw = (b - a + 32) % 32;
    const ccw = (a - b + 32) % 32;
    return Math.min(cw, ccw);
  }

  _publicPlayer(p) {
    const now = Date.now();
    const recentEmotes = (p.emoteTimestamps || []).filter((ts) => now - ts < EMOTE_WINDOW_MS);
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      pawnStyle: p.pawnStyle,
      isBot: p.isBot,
      connected: p.connected,
      money: p.money,
      position: p.position,
      bankrupt: p.bankrupt,
      jailTurns: p.jailTurns,
      consecutiveDoubles: p.consecutiveDoubles,
      perks: p.perks.map((c) => ({ ...c })),
      badges: [...p.badges],
      buffs: { ...p.buffs },
      debuffs: { ...p.debuffs },
      emotesLeft: Math.max(0, EMOTE_LIMIT_PER_WINDOW - recentEmotes.length),
    };
  }

  getPublicState() {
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
      turnDurationMs: TURN_DURATION_MS,
      autoEndAt: this.autoEndAt,
      boardConfig: this.boardConfig,
      pot: this.pot,
      players: this.players.map((p) => this._publicPlayer(p)),
      properties: Object.fromEntries(
        Object.entries(this.properties).map(([k, v]) => [k, { ...v }])
      ),
      taxCollector: this.taxCollector
        ? {
            tileId: this.taxCollector.tileId,
            targetPlayerId: this.taxCollector.targetPlayerId,
            turnsLeft: this.taxCollector.turnsLeft,
          }
        : null,
      activeChaos: this.activeChaos.map((c) => ({ ...c })),
      lastDice: this.lastDice ? { ...this.lastDice } : null,
      pendingBuy: this.pendingBuy ? { ...this.pendingBuy } : null,
      auction: this.auction
        ? {
            ...this.auction,
            activeIds: [...this.auction.activeIds],
            passedIds: [...this.auction.passedIds],
          }
        : null,
      pendingTrades: this.pendingTrades.map((t) => ({
        ...t,
        offerTiles: [...t.offerTiles],
        requestTiles: [...t.requestTiles],
        offerPerkIds: [...t.offerPerkIds],
        requestPerkIds: [...t.requestPerkIds],
        offerPerkIndices: [...t.offerPerkIndices],
        requestPerkIndices: [...t.requestPerkIndices],
      })),
      log: this.log.slice(-40),
      chatLog: this.chatLog.slice(-40),
      winnerId: this.winnerId,
    };
  }

  // ---------- Lobby & Room Management ----------

  addPlayer({ name, socketId = null, isBot = false } = {}) {
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Oyun çoktan başladı; yeni oyuncu katılamaz.' };
    }
    if (this.players.length >= MAX_PLAYERS) {
      return { ok: false, error: `Oda dolu (en fazla ${MAX_PLAYERS} oyuncu).` };
    }

    const usedColors = new Set(this.players.map((p) => p.color));
    const usedPawns = new Set(this.players.map((p) => p.pawnStyle));
    const color =
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ||
      PLAYER_COLORS[this.players.length % PLAYER_COLORS.length];
    const pawnStyle =
      PAWN_STYLES.find((ps) => !usedPawns.has(ps.id))?.id ||
      PAWN_STYLES[this.players.length % PAWN_STYLES.length].id;

    const cleanName =
      typeof name === 'string' && name.trim()
        ? name.trim().slice(0, 20)
        : isBot
          ? `KaosBot ${this.players.length + 1}`
          : `Oyuncu ${this.players.length + 1}`;

    const player = {
      id: makeId('p'),
      token: crypto.randomBytes(12).toString('hex'),
      socketId,
      name: cleanName,
      color,
      pawnStyle,
      isBot: Boolean(isBot),
      connected: true,
      money: this.boardConfig.startMoney,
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
      },
      debuffs: {
        crabWalkTurns: 0,
        heavyWeightTurns: 0,
      },
      debtCreditorId: null,
    };

    this.players.push(player);
    if (!this.hostId && !player.isBot) {
      this.hostId = player.id;
    } else if (!this.hostId) {
      this.hostId = player.id;
    }
    if (!player.isBot) this._touchHumanActivity();

    this._log(`${player.name} odaya katıldı.`, isBot ? '🤖' : '👋');
    return {
      ok: true,
      playerId: player.id,
      token: player.token,
      player: this._publicPlayer(player),
    };
  }

  addBot(requesterId) {
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Sadece lobide bot eklenebilir.' };
    }
    if (requesterId && requesterId !== this.hostId) {
      return { ok: false, error: 'Sadece oda kurucusu bot ekleyebilir.' };
    }
    const existingNames = new Set(this.players.map((p) => p.name));
    const botName =
      BOT_NAMES.find((n) => !existingNames.has(n)) || `KaosBot ${this.players.length + 1}`;
    return this.addPlayer({ name: botName, socketId: null, isBot: true });
  }

  removeBot(requesterId, botId = null) {
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Sadece lobide bot çıkarılabilir.' };
    }
    if (requesterId && requesterId !== this.hostId) {
      return { ok: false, error: 'Sadece oda kurucusu bot çıkarabilir.' };
    }

    let idx = -1;
    if (botId) {
      idx = this.players.findIndex((p) => p.id === botId && p.isBot);
    } else {
      for (let i = this.players.length - 1; i >= 0; i--) {
        if (this.players[i].isBot) {
          idx = i;
          break;
        }
      }
    }

    if (idx === -1) {
      return { ok: false, error: 'Çıkarılacak bot bulunamadı.' };
    }

    const [removed] = this.players.splice(idx, 1);
    this._log(`${removed.name} lobiden çıkarıldı.`, '🤖');
    return { ok: true, removedId: removed.id };
  }

  rejoinPlayer(playerId, token, newSocketId) {
    const player = this.players.find(
      (p) => p.id === playerId && !p.isBot && p.token === token
    );
    if (!player) {
      return { ok: false, error: 'Geçersiz yeniden bağlanma anahtarı.' };
    }
    player.socketId = newSocketId;
    player.connected = true;
    this._touchHumanActivity();
    this._log(`${player.name} oyuna yeniden bağlandı.`, '🔌');
    return { ok: true, playerId: player.id, player: this._publicPlayer(player) };
  }

  disconnectSocket(socketId) {
    const player = this.players.find((p) => p.socketId === socketId && !p.isBot);
    if (!player) return null;
    player.connected = false;
    player.socketId = null;
    this._log(`${player.name} bağlantısı koptu.`, '📡');
    return player.id;
  }

  hasConnectedHumans() {
    return this.players.some((p) => !p.isBot && p.connected);
  }

  updatePlayer(playerId, { name, color, pawnStyle } = {}) {
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Oyuncu bilgileri sadece lobide değiştirilebilir.' };
    }
    const player = this._getPlayer(playerId);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };

    if (typeof name === 'string' && name.trim()) {
      player.name = name.trim().slice(0, 20);
    }
    if (typeof color === 'string' && PLAYER_COLORS.includes(color)) {
      player.color = color;
    }
    if (typeof pawnStyle === 'string' && PAWN_STYLES.some((ps) => ps.id === pawnStyle)) {
      player.pawnStyle = pawnStyle;
    }
    if (!player.isBot) this._touchHumanActivity();
    return { ok: true, player: this._publicPlayer(player) };
  }

  updateBoardConfig(playerId, rawConfig) {
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Tahta ayarları sadece lobide değiştirilebilir.' };
    }
    if (playerId !== this.hostId) {
      return { ok: false, error: 'Sadece oda kurucusu tahtayı özelleştirebilir.' };
    }
    this.boardConfig = sanitizeBoardConfig(rawConfig);
    for (const p of this.players) {
      p.money = this.boardConfig.startMoney;
    }
    this._touchHumanActivity();
    this._log(`Tahta özelleştirildi: ${this.boardConfig.themeName}`, '🎨');
    return { ok: true, boardConfig: this.boardConfig };
  }

  startGame(playerId) {
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Oyun zaten başlamış.' };
    }
    if (playerId !== this.hostId) {
      return { ok: false, error: 'Sadece oda kurucusu oyunu başlatabilir.' };
    }
    if (this.players.length < MIN_PLAYERS) {
      return { ok: false, error: `Başlamak için en az ${MIN_PLAYERS} oyuncu gerekli.` };
    }

    this.properties = {};
    for (const tile of this.boardConfig.tiles) {
      if (tile.type === 'property') {
        this.properties[tile.id] = {
          tileId: tile.id,
          ownerId: null,
          level: 0,
          mortgaged: false,
          sealedTurns: 0,
          festivalTurns: 0,
          wiretapOwnerId: null,
          discovered: false,
        };
      }
    }

    for (const p of this.players) {
      p.money = this.boardConfig.startMoney;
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
      };
      p.debuffs = {
        crabWalkTurns: 0,
        heavyWeightTurns: 0,
      };
      p.debtCreditorId = null;
    }

    this.pot = 50;
    this.turnNumber = 1;
    this.roundNumber = 1;
    this.currentPlayerIndex = 0;
    this.canRollAgain = false;
    this.taxCollector = null;
    this.activeChaos = [];
    this.lastDice = null;
    this.pendingBuy = null;
    this.auction = null;
    this.pendingTrades = [];
    this.winnerId = null;
    this._botPerksUsedThisTurn = false;
    this.builtThisTurn = false;
    this.pendingBuild = null;
    this.phase = PHASES.WAITING_ROLL;
    this._resetTurnTimer();
    this._touchHumanActivity();

    this._log(
      `Oyun başladı! ${this.currentPlayer.name} ilk zarını atıyor.`,
      '🚀'
    );
    return { ok: true };
  }

  // ---------- Karantina & Dice Rolling ----------

  payBail(playerId) {
    if (this.phase !== PHASES.WAITING_ROLL) {
      return { ok: false, error: 'Kefaret sadece zar atmadan önce ödenebilir.' };
    }
    const player = this.currentPlayer;
    if (!player || player.id !== playerId) {
      return { ok: false, error: 'Sıra sende değil.' };
    }
    if (player.jailTurns <= 0) {
      return { ok: false, error: 'Karantinada değilsin.' };
    }
    const bail = this.boardConfig.jailBail;
    if (player.money < bail) {
      return { ok: false, error: `Kefaret için ${bail} gerekli.` };
    }

    player.money -= bail;
    this.pot += bail;
    player.jailTurns = 0;
    this._log(`${player.name}, ${bail} kefaret ödeyip Karantina'dan çıktı!`, '🔓');
    this._emit('card_popup', {
      playerId: player.id,
      category: 'info',
      title: 'Karantina Bitti!',
      emoji: '🔓',
      description: `${bail} kefaret ödedin ve özgürsün. Şimdi zar atabilirsin!`,
      vfx: 'sparkle',
    });
    return { ok: true, paid: bail };
  }

  rollDice(playerId, forcedRoll = null, options = {}) {
    if (this.phase !== PHASES.WAITING_ROLL) {
      return { ok: false, error: 'Şu an zar atılamaz.' };
    }
    const player = this.currentPlayer;
    if (!player || player.id !== playerId) {
      return { ok: false, error: 'Sıra sende değil.' };
    }
    if (player.bankrupt) {
      return { ok: false, error: 'İflas etmiş oyuncu zar atamaz.' };
    }
    if (player.money < 0) {
      return { ok: false, error: 'Borcunu kapatmadan zar atamazsın.' };
    }
    if (!player.isBot) this._touchHumanActivity();

    const hasForced =
      forcedRoll &&
      Number.isInteger(forcedRoll.d1) &&
      Number.isInteger(forcedRoll.d2);

    let d1 = hasForced ? forcedRoll.d1 : this._randInt(1, 6);
    let d2 = hasForced ? forcedRoll.d2 : this._randInt(1, 6);

    let loadedDiceUsed = false;
    if (player.buffs.loadedDice) {
      player.buffs.loadedDice = false;
      loadedDiceUsed = true;
      if (!hasForced) {
        d1 = Math.max(d1, 4);
        d2 = Math.max(d2, 4);
      }
    }

    const total = d1 + d2;
    const isDouble = d1 === d2;

    // Karantina (Jail) handling
    if (player.jailTurns > 0) {
      if (isDouble) {
        player.jailTurns = 0;
        player.consecutiveDoubles = 0;
        this.canRollAgain = false;
        this._log(`${player.name} çift (${d1}-${d2}) atarak Karantina'dan çıktı!`, '🔓');
      } else {
        player.jailTurns -= 1;
        if (player.jailTurns > 0) {
          this.canRollAgain = false;
          this.lastDice = {
            d1,
            d2,
            total,
            isDouble: false,
            steps: 0,
            direction: 1,
            playerId: player.id,
            loadedDiceUsed,
          };
          this._emit('dice_rolled', {
            playerId: player.id,
            d1,
            d2,
            total,
            isDouble: false,
            loadedDiceUsed,
            steps: 0,
            direction: 1,
            fromTile: player.position,
            toTile: player.position,
            passedGo: false,
          });
          this._log(
            `${player.name} Karantina'da (${d1}-${d2}). Kalan bekleme: ${player.jailTurns} tur.`,
            '🔒'
          );
          this.phase = PHASES.TURN_ACTIONS;
          this._stepTaxCollector(player);
          return { ok: true, d1, d2, stayedInJail: true };
        }

        // Final jail turn expired: pay bail if able, else free release, then move!
        const bail = this.boardConfig.jailBail;
        if (player.money >= bail) {
          player.money -= bail;
          this.pot += bail;
          this._log(
            `${player.name} Karantina süresini tamamladı (${bail} kefaret ödedi) ve ilerliyor!`,
            '🔓'
          );
        } else {
          this._log(
            `${player.name} Karantina süresini tamamladı ve ücretsiz çıktı!`,
            '🔓'
          );
        }
        this.canRollAgain = false;
      }
    } else {
      // Normal turn doubles logic
      if (isDouble) {
        player.consecutiveDoubles += 1;
        if (player.consecutiveDoubles >= 3) {
          const fromTile = player.position;
          player.position = 8;
          player.jailTurns = 2;
          player.consecutiveDoubles = 0;
          this.canRollAgain = false;
          this.lastDice = {
            d1,
            d2,
            total,
            isDouble: true,
            steps: 0,
            direction: 1,
            playerId: player.id,
            loadedDiceUsed,
          };
          this._emit('dice_rolled', {
            playerId: player.id,
            d1,
            d2,
            total,
            isDouble: true,
            loadedDiceUsed,
            steps: 0,
            direction: 1,
            fromTile,
            toTile: 8,
            passedGo: false,
          });
          this._emit('teleport', {
            playerId: player.id,
            fromTile,
            toTile: 8,
            vfx: 'jail',
            reason: 'Üst üste 3 çift!',
          });
          this._emit('card_popup', {
            playerId: player.id,
            category: 'penalty',
            title: 'Hız İhlali! (3 Çift)',
            emoji: '🚨',
            description: 'Üst üste 3 kez çift attın, doğrudan Karantina\'ya gönderildin!',
            vfx: 'jail',
          });
          this._log(`${player.name} üst üste 3 çift attı ve Karantina'ya gitti!`, '🚨');
          this.phase = PHASES.TURN_ACTIONS;
          this._stepTaxCollector(player);
          return { ok: true, d1, d2, jailedForTriples: true };
        }
        this.canRollAgain = true;
      } else {
        player.consecutiveDoubles = 0;
        this.canRollAgain = false;
      }
    }

    // Movement modifiers
    let steps = total;
    let direction = 1;
    if (player.debuffs.crabWalkTurns > 0) {
      direction = -1;
      player.debuffs.crabWalkTurns -= 1;
    }
    if (player.debuffs.heavyWeightTurns > 0) {
      steps = Math.ceil(steps / 2);
      player.debuffs.heavyWeightTurns -= 1;
    }

    const fromTile = player.position;
    const toTile = (((fromTile + direction * steps) % 32) + 32) % 32;
    let passedGo = false;
    if (direction === 1 && fromTile + steps >= 32) {
      passedGo = true;
      this._awardPassGoSalary(player);
    }

    player.position = toTile;
    this.lastDice = {
      d1,
      d2,
      total,
      isDouble,
      steps,
      direction,
      playerId: player.id,
      loadedDiceUsed,
    };

    this._emit('dice_rolled', {
      playerId: player.id,
      d1,
      d2,
      total,
      isDouble,
      loadedDiceUsed,
      steps,
      direction,
      fromTile,
      toTile,
      passedGo,
    });
    this._emit('player_moved', {
      playerId: player.id,
      fromTile,
      toTile,
      steps,
      direction,
      teleport: false,
    });

    const tile = this.boardConfig.tiles[toTile];
    this._log(
      `${player.name} zar attı: ${d1}+${d2}${direction === -1 ? ' (GERİYE 🦀)' : ''} → ${tile.name}`,
      '🎲'
    );

    this._resolveLanding(player, toTile, options);
    this._stepTaxCollector(player);

    return { ok: true, d1, d2, steps, direction, fromTile, toTile, passedGo };
  }

  _awardPassGoSalary(player) {
    const bonus = this.boardConfig.passGoBonus;
    const garnishId = player.buffs.garnishedBy;
    player.buffs.garnishedBy = null;

    if (garnishId && garnishId !== player.id) {
      const creditor = this._getPlayer(garnishId);
      if (creditor && !creditor.bankrupt) {
        const cut = Math.round(bonus * 0.35);
        const net = bonus - cut;
        player.money += net;
        creditor.money += cut;
        this._log(
          `${player.name} Başlangıçtan geçti (+${net}), ancak ${creditor.name} hacizle ${cut} kesti!`,
          '💼'
        );
        this._emit('card_popup', {
          playerId: player.id,
          category: 'info',
          title: 'Haciz Memuru Devrede!',
          emoji: '💼',
          description: `${creditor.name} maaşının %35'ine (${cut}) el koydu! Sana ${net} kaldı.`,
          vfx: 'coin_steal',
        });
        return;
      }
    }

    player.money += bonus;
    this._log(`${player.name} Başlangıçtan geçti ve +${bonus} maaş aldı!`, '💵');
  }

  _finishSubPhase() {
    if (this.phase === PHASES.GAME_OVER) return;
    const cur = this.currentPlayer;
    if (!cur || cur.bankrupt) {
      this._advanceTurnToNextAlive();
      return;
    }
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

  // ---------- Landing Resolution ----------

  _resolveLanding(player, tileId, options = {}) {
    if (player.bankrupt) return;
    const tile = this.boardConfig.tiles[tileId];
    if (!tile) return;

    switch (tile.type) {
      case 'start': {
        player.money += 50;
        this._log(`${player.name} tam BAŞLANGIÇ karesine indi: ekstra +50 bonus!`, '🌟');
        this._emit('gold_rain', {
          playerId: player.id,
          amount: 50,
          reason: 'Başlangıç karesi tam isabet bonusu!',
          vfx: 'gold_rain',
        });
        this._finishSubPhase();
        break;
      }

      case 'jail': {
        this._log(`${player.name} Karantina'yı ziyaret ediyor.`, '👀');
        this._finishSubPhase();
        break;
      }

      case 'freeparking': {
        if (this.pot > 0) {
          const won = this.pot;
          player.money += won;
          this.pot = 50;
          this._log(`${player.name} KAOS MEYDANI potunu (${won}) topladı!`, '💰');
          this._emit('gold_rain', {
            playerId: player.id,
            amount: won,
            reason: 'KAOS MEYDANI potu!',
            vfx: 'gold_rain',
          });
          this._emit('card_popup', {
            playerId: player.id,
            category: 'info',
            title: 'KAOS MEYDANI!',
            emoji: '💰',
            description: `Birikmiş ${won} potu cebine indirdin!`,
            vfx: 'gold_rain',
          });
        }
        this._finishSubPhase();
        break;
      }

      case 'reward': {
        const card =
          (options.forcedCardId && PERK_BY_ID[options.forcedCardId]) ||
          this._pickRandom(PERK_CARDS);
        if (player.perks.length < MAX_PERKS_IN_HAND) {
          player.perks.push({ ...card });
          this._log(`${player.name} Ödül Kasası'ndan "${card.name}" kazandı!`, card.emoji);
          this._emit('card_popup', {
            playerId: player.id,
            category: 'perk',
            cardId: card.id,
            title: card.name,
            emoji: card.emoji,
            description: card.shortDesc,
            vfx: card.vfx,
          });
        } else {
          player.money += 90;
          this._log(
            `${player.name} Ödül Kasası açtı ama eli dolu → +90 nakit ödül!`,
            '💰'
          );
          this._emit('card_popup', {
            playerId: player.id,
            category: 'perk',
            cardId: card.id,
            title: `${card.name} → +90 Nakit`,
            emoji: '💰',
            description: 'Kart elin dolu (2/2) olduğu için +90 nakit ödül kazandın!',
            vfx: 'gold_rain',
          });
        }
        this._finishSubPhase();
        break;
      }

      case 'penalty': {
        const card =
          (options.forcedCardId && PENALTY_BY_ID[options.forcedCardId]) ||
          this._pickRandom(PENALTY_CARDS);
        this.triggerPenaltyCard(player, card);
        if (this.phase !== PHASES.BUY_DECISION && this.phase !== PHASES.AUCTION) {
          this._finishSubPhase();
        }
        break;
      }

      case 'chaos': {
        const eventCard =
          (options.forcedCardId && CHAOS_BY_ID[options.forcedCardId]) ||
          this._pickRandom(CHAOS_EVENTS);
        this.triggerChaosEvent(player, eventCard);
        this._finishSubPhase();
        break;
      }

      case 'gotojail': {
        const fromTile = player.position;
        player.position = 8;
        player.jailTurns = 2;
        player.consecutiveDoubles = 0;
        if (this.currentPlayer?.id === player.id) {
          this.canRollAgain = false;
        }
        player.money -= 50;
        this.pot += 50;
        this._log(`${player.name} MALİYE BASKINI yedi! Karantina + 50 ceza.`, '🚨');
        this._emit('teleport', {
          playerId: player.id,
          fromTile,
          toTile: 8,
          vfx: 'jail',
          reason: 'MALİYE BASKINI',
        });
        this._emit('card_popup', {
          playerId: player.id,
          category: 'penalty',
          title: 'MALİYE BASKINI!',
          emoji: '🚨',
          description: 'Doğrudan Karantina\'ya gönderildin ve 50 ceza Kaos Potu\'na aktı!',
          vfx: 'jail',
        });
        this._finishSubPhase();
        break;
      }

      case 'property': {
        this._resolvePropertyLanding(player, tile, options);
        break;
      }

      default:
        this._finishSubPhase();
    }
  }

  _resolvePropertyLanding(player, tile, options = {}) {
    const prop = this.properties[tile.id];
    if (!prop) {
      this._finishSubPhase();
      return;
    }

    // First-Visit Discovery Bonus
    if (!prop.ownerId && !prop.discovered && this._isDiscoveryTile(tile.id)) {
      prop.discovered = true;
      if (player.perks.length < MAX_PERKS_IN_HAND) {
        const perk =
          (options.forcedDiscoveryPerkId && PERK_BY_ID[options.forcedDiscoveryPerkId]) ||
          this._pickRandom(PERK_CARDS);
        player.perks.push({ ...perk });
        this._log(
          `${player.name} ${tile.name} karesini ilk keşfeden oldu → "${perk.name}" kazandı!`,
          '🧭'
        );
        this._emit('card_popup', {
          playerId: player.id,
          category: 'discovery',
          cardId: perk.id,
          title: `İlk Keşif Ödülü: ${perk.name}`,
          emoji: perk.emoji,
          description: `${tile.name} karesine ilk ayak basan sensin! "${perk.name}" kartı senin oldu.`,
          vfx: 'sparkle',
        });
      } else {
        player.money += 60;
        this._log(
          `${player.name} ${tile.name} karesini ilk keşfeden oldu → +60 keşif bonusu!`,
          '🧭'
        );
        this._emit('card_popup', {
          playerId: player.id,
          category: 'discovery',
          title: 'İlk Keşif Ödülü: +60',
          emoji: '🧭',
          description: `${tile.name} karesini ilk keşfeden sensin! Kart elin dolu olduğu için +60 nakit kazandın.`,
          vfx: 'gold_rain',
        });
      }
    }

    // Unowned -> Buy Decision
    if (!prop.ownerId) {
      const price = tile.price;
      const hagglerActive = Boolean(player.buffs.haggler);
      const discountedPrice = hagglerActive ? Math.round(price * 0.75) : price;
      this.pendingBuy = {
        tileId: tile.id,
        playerId: player.id,
        price,
        discountedPrice,
        hagglerActive,
      };
      this.phase = PHASES.BUY_DECISION;
      this._resetTurnTimer(TURN_DURATION_MS);
      return;
    }

    // Own property (Business Tour build rule: landing on own tile lets you build +1 level once per turn!)
    if (prop.ownerId === player.id) {
      if (tile.group !== 'transit' && !prop.mortgaged && prop.level < 4 && !this.builtThisTurn) {
        const nextBuildingName = this.boardConfig.buildingNames[prop.level] || `Seviye ${prop.level + 1}`;
        this.pendingBuild = {
          tileId: tile.id,
          playerId: player.id,
          cost: tile.buildCost,
          currentLevel: prop.level,
          nextLevel: prop.level + 1,
          nextBuildingName,
        };
        this._log(`${player.name} kendi mülküne (${tile.name}) indi — ${nextBuildingName} inşa edebilir!`, '🏗️');
      } else {
        this._log(`${player.name} kendi mülküne (${tile.name}) uğradı.`, '🏠');
      }
      this._finishSubPhase();
      return;
    }

    // Opponent property
    const owner = this._getPlayer(prop.ownerId);
    if (!owner || owner.bankrupt) {
      this._finishSubPhase();
      return;
    }

    if (prop.mortgaged) {
      this._log(`${tile.name} ipotekli olduğu için kira ödenmedi.`, '🏦');
      this._finishSubPhase();
      return;
    }

    if (prop.sealedTurns > 0) {
      this._log(`${tile.name} mühürlü olduğu için kira ödenmedi!`, '🚫');
      this._finishSubPhase();
      return;
    }

    if (this._hasActiveChaos('festival_freeze')) {
      this._log(`Belediye Şenliği nedeniyle ${tile.name} kirası sıfırlandı!`, '🎪');
      this._finishSubPhase();
      return;
    }

    let rent = this.calculateRent(tile.id);
    let shieldUsed = false;
    if (player.buffs.mafiaShield) {
      rent = Math.round(rent * 0.5);
      player.buffs.mafiaShield = false;
      shieldUsed = true;
    }

    let wiretapPlayerId = null;
    let wiretapAmount = 0;
    if (prop.wiretapOwnerId && prop.wiretapOwnerId !== owner.id) {
      const tapper = this._getPlayer(prop.wiretapOwnerId);
      if (tapper && !tapper.bankrupt) {
        wiretapAmount = Math.round(rent * 0.3);
        wiretapPlayerId = tapper.id;
      }
      prop.wiretapOwnerId = null;
    }

    const ownerShare = rent - wiretapAmount;
    player.money -= rent;
    owner.money += ownerShare;
    if (wiretapPlayerId) {
      const tapper = this._getPlayer(wiretapPlayerId);
      tapper.money += wiretapAmount;
    }
    if (player.money < 0) {
      player.debtCreditorId = owner.id;
      if (this.currentPlayer?.id === player.id) {
        this.canRollAgain = false;
      }
    }

    this._log(
      `${player.name}, ${owner.name}'e ${tile.name} kirası olarak ${rent} ödedi` +
        `${shieldUsed ? ' (Mafya Koruması %50!)' : ''}` +
        `${wiretapPlayerId ? ` (${this._getPlayer(wiretapPlayerId).name} kaçak hattan ${wiretapAmount} kaptı!)` : ''}.`,
      '💸'
    );
    this._emit('rent_paid', {
      fromPlayerId: player.id,
      toPlayerId: owner.id,
      tileId: tile.id,
      amount: rent,
      shieldUsed,
      wiretapPlayerId,
      wiretapAmount,
    });

    this._finishSubPhase();
  }

  calculateRent(tileId) {
    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];
    if (!tile || !prop || !prop.ownerId) return 0;

    let rent;
    if (tile.group === 'transit') {
      const ownedTransits = this._getGroupTileIds('transit').filter(
        (id) => this.properties[id]?.ownerId === prop.ownerId
      ).length;
      rent = tile.baseRent * Math.pow(2, Math.max(0, ownedTransits - 1));
    } else {
      const mult = LEVEL_RENT_MULTIPLIERS[prop.level] ?? 1;
      rent = Math.round(tile.baseRent * mult);
      if (prop.level === 0 && this.ownsFullGroup(prop.ownerId, tile.group)) {
        rent = Math.round(rent * 1.5);
      }
    }

    if (prop.festivalTurns > 0) {
      rent = Math.round(rent * 1.5);
    }
    if (this._hasActiveChaos('inflation_shock')) {
      rent = Math.round(rent * 1.3);
    }
    return rent;
  }

  // ---------- Penalty Cards ----------

  triggerPenaltyCard(player, card) {
    // Passive Uno Reverse reflection check!
    const reverseIdx = player.perks.findIndex((p) => p.id === 'uno_reverse');
    if (reverseIdx !== -1) {
      const others = this._getActivePlayers().filter((p) => p.id !== player.id);
      if (others.length > 0) {
        player.perks.splice(reverseIdx, 1);
        others.sort((a, b) => {
          const da = this._ringDistance(player.position, a.position);
          const db = this._ringDistance(player.position, b.position);
          if (da !== db) return da - db;
          return b.money - a.money;
        });
        const target = others[0];
        this._log(
          `${player.name} "Suçu Üstüne At" kullandı! "${card.name}" cezası ${target.name}'e sekti!`,
          '🔄'
        );
        this._emit('card_popup', {
          playerId: player.id,
          category: 'perk',
          cardId: 'uno_reverse',
          title: 'Suçu Üstüne At! 🔄',
          emoji: '🔄',
          description: `"${card.name}" cezası ${target.name}'e yansıtıldı!`,
          vfx: 'reflect',
          reflectedFrom: player.id,
          reflectedTo: target.id,
        });
        this._executePenaltyEffect(target, card, player.id);
        return;
      }
    }

    this._executePenaltyEffect(player, card, null);
  }

  _executePenaltyEffect(player, card, reflectedFrom = null) {
    let detail = card.shortDesc;

    switch (card.id) {
      case 'zoning_cancel': {
        const built = Object.values(this.properties)
          .filter((p) => p.ownerId === player.id && p.level > 0)
          .sort((a, b) => b.level - a.level || b.tileId - a.tileId);
        if (built.length > 0) {
          const targetProp = built[0];
          targetProp.level -= 1;
          const tile = this.boardConfig.tiles[targetProp.tileId];
          detail = `${tile.name} üzerindeki bina yıkıldı (Yeni seviye: ${targetProp.level})!`;
          this._emit('building_changed', {
            playerId: player.id,
            tileId: targetProp.tileId,
            level: targetProp.level,
            buildingName:
              targetProp.level > 0
                ? this.boardConfig.buildingNames[targetProp.level - 1]
                : null,
            action: 'demolish',
            vfx: 'demolition',
          });
        } else {
          player.money -= 90;
          this.pot += 90;
          detail = 'Yıkılacak binan yoktu, belediye 90 imar cezası kesti!';
        }
        break;
      }

      case 'wrong_dolmus': {
        player.money -= 40;
        this.pot += 40;
        const opponentsWithProps = this._getActivePlayers().filter(
          (p) =>
            p.id !== player.id &&
            Object.values(this.properties).some((pr) => pr.ownerId === p.id)
        );
        if (opponentsWithProps.length > 0) {
          const chosenOpp = this._pickRandom(opponentsWithProps);
          const oppProps = Object.values(this.properties)
            .filter((pr) => pr.ownerId === chosenOpp.id)
            .sort(
              (a, b) =>
                this.boardConfig.tiles[a.tileId].price -
                this.boardConfig.tiles[b.tileId].price
            );
          const destTile = this.boardConfig.tiles[oppProps[0].tileId];
          const fromTile = player.position;
          player.position = destTile.id;
          detail = `40 yol parası kesildi ve ${chosenOpp.name}'in ${destTile.name} karesine fırladın!`;
          this._emit('card_popup', {
            playerId: player.id,
            category: 'penalty',
            cardId: card.id,
            title: card.name,
            emoji: card.emoji,
            description: detail,
            vfx: card.vfx,
            reflectedFrom,
          });
          this._emit('teleport', {
            playerId: player.id,
            fromTile,
            toTile: destTile.id,
            vfx: 'teleport',
            reason: card.name,
          });
          this._log(`${player.name}: ${card.name} — ${detail}`, card.emoji);
          this._resolvePropertyLanding(player, destTile);
          return;
        } else {
          detail = '40 dolmuş parası kesildi (henüz rakip mülkü yok, ucuz kurtuldun)!';
        }
        break;
      }

      case 'crypto_crash': {
        const loss = Math.min(220, Math.max(0, Math.round(Math.max(0, player.money) * 0.15)));
        player.money -= loss;
        this.pot += loss;
        if (!player.badges.includes('Batık Coin NFT')) {
          player.badges.push('Batık Coin NFT');
        }
        detail = `${loss} nakdin buhar oldu! Teselli rozeti: "Batık Coin NFT" kazandın.`;
        break;
      }

      case 'robin_hood': {
        const active = this._getActivePlayers().sort((a, b) => a.money - b.money);
        const poorest = active[0];
        const richest = active[active.length - 1];
        if (active.length >= 2) {
          if (player.id === poorest.id && richest.id !== player.id) {
            richest.money -= 100;
            player.money += 100;
            detail = `En fakir sensin! ${richest.name}'den 100 alınıp sana aktarıldı!`;
            this._emit('gold_rain', {
              playerId: player.id,
              amount: 100,
              reason: 'Zorunlu Robin Hood desteği',
              vfx: 'gold_rain',
            });
          } else {
            player.money -= 100;
            poorest.money += 100;
            detail = `${poorest.name}'e 100 destek altın yağmuru gönderdin!`;
            this._emit('gold_rain', {
              playerId: poorest.id,
              amount: 100,
              reason: 'Zorunlu Robin Hood desteği',
              vfx: 'gold_rain',
            });
          }
        }
        break;
      }

      case 'crab_walk': {
        player.debuffs.crabWalkTurns += 2;
        detail = 'Ters Evren! Sonraki 2 tur boyunca tahtada geriye doğru yürüyeceksin.';
        break;
      }

      case 'seal_property': {
        const owned = Object.values(this.properties)
          .filter((p) => p.ownerId === player.id)
          .sort((a, b) => {
            const ta = this.boardConfig.tiles[a.tileId];
            const tb = this.boardConfig.tiles[b.tileId];
            return tb.price + b.level * tb.buildCost - (ta.price + a.level * ta.buildCost);
          });
        if (owned.length > 0) {
          owned[0].sealedTurns = Math.max(owned[0].sealedTurns, 2);
          const tile = this.boardConfig.tiles[owned[0].tileId];
          detail = `${tile.name} 2 turluğuna mühürlendi; kira toplayamazsın!`;
        } else {
          player.money -= 60;
          this.pot += 60;
          detail = 'Mühürlenecek mülkün yoktu; 60 gürültü cezası ödedin!';
        }
        break;
      }

      case 'heavy_weight': {
        player.debuffs.heavyWeightTurns += 1;
        detail = 'Üstüne dev ağırlık bindi! Sonraki tur attığın zarın yarısı kadar ilerlersin.';
        break;
      }

      case 'tax_collector': {
        const spawnTile = (((player.position - 6) % 32) + 32) % 32;
        this.taxCollector = {
          tileId: spawnTile,
          targetPlayerId: player.id,
          turnsLeft: 3,
          justSpawned: true,
        };
        detail = `Maliyeci ${this.boardConfig.tiles[spawnTile].name} karesinde doğdu! 3 tur boyunca peşinde!`;
        break;
      }

      case 'public_service': {
        const others = this._getActivePlayers().filter((p) => p.id !== player.id);
        const totalPaid = others.length * 45;
        player.money -= totalPaid;
        for (const o of others) {
          o.money += 45;
        }
        detail = `Diğer ${others.length} oyuncunun her birine 45 ısmarladın (Toplam: ${totalPaid}).`;
        break;
      }

      case 'forced_quarantine': {
        const fromTile = player.position;
        player.position = 8;
        player.jailTurns = 2;
        player.consecutiveDoubles = 0;
        if (this.currentPlayer?.id === player.id) {
          this.canRollAgain = false;
        }
        this._emit('teleport', {
          playerId: player.id,
          fromTile,
          toTile: 8,
          vfx: 'jail',
          reason: 'Acil Karantina',
        });
        detail = 'Doğrudan Karantina\'ya gönderildin!';
        break;
      }
    }

    this._log(`${player.name}: ${card.name} — ${detail}`, card.emoji);
    this._emit('card_popup', {
      playerId: player.id,
      category: 'penalty',
      cardId: card.id,
      title: card.name,
      emoji: card.emoji,
      description: detail,
      vfx: card.vfx,
      reflectedFrom,
    });
  }

  // ---------- Group Chaos Events ----------

  triggerChaosEvent(triggerPlayer, card) {
    const active = this._getActivePlayers();
    let detail = card.shortDesc;

    switch (card.id) {
      case 'inflation_shock': {
        const existing = this.activeChaos.find((c) => c.id === 'inflation_shock');
        if (existing) {
          existing.turnsLeft = Math.max(existing.turnsLeft, card.durationRounds);
        } else {
          this.activeChaos.push({
            id: card.id,
            name: card.name,
            emoji: card.emoji,
            turnsLeft: card.durationRounds,
          });
        }
        break;
      }

      case 'earthquake': {
        const affectedNames = [];
        const aidedNames = [];
        for (const p of active) {
          const built = Object.values(this.properties)
            .filter((pr) => pr.ownerId === p.id && pr.level > 0)
            .sort((a, b) => b.level - a.level || b.tileId - a.tileId);
          if (built.length > 0) {
            built[0].level -= 1;
            affectedNames.push(p.name);
            this._emit('building_changed', {
              playerId: p.id,
              tileId: built[0].tileId,
              level: built[0].level,
              buildingName:
                built[0].level > 0
                  ? this.boardConfig.buildingNames[built[0].level - 1]
                  : null,
              action: 'demolish',
              vfx: 'earthquake',
            });
          } else {
            p.money += 50;
            aidedNames.push(p.name);
          }
        }
        detail = `Deprem oldu! ${affectedNames.length ? `Hasar alanlar: ${affectedNames.join(', ')}. ` : ''}${aidedNames.length ? `+50 yardım alanlar: ${aidedNames.join(', ')}.` : ''}`;
        break;
      }

      case 'musical_chairs': {
        if (active.length >= 2) {
          const oldPositions = active.map((p) => p.position);
          for (let i = 0; i < active.length; i++) {
            const p = active[i];
            const nextPos = oldPositions[(i + 1) % active.length];
            const fromTile = p.position;
            p.position = nextPos;
            this._emit('teleport', {
              playerId: p.id,
              fromTile,
              toTile: nextPos,
              vfx: 'ufo',
              reason: 'Müzik Durdu!',
            });
          }
        }
        break;
      }

      case 'election_bonus': {
        const sorted = [...active].sort((a, b) => b.money - a.money);
        const richestId = sorted[0]?.id;
        for (const p of active) {
          const grant = p.id === richestId ? 25 : 100;
          p.money += grant;
        }
        this._emit('gold_rain', {
          playerId: triggerPlayer.id,
          amount: 100,
          reason: 'Seçim Vaadi devlet desteği!',
          vfx: 'gold_rain',
        });
        break;
      }

      case 'festival_freeze': {
        const existing = this.activeChaos.find((c) => c.id === 'festival_freeze');
        if (existing) {
          existing.turnsLeft = Math.max(existing.turnsLeft, card.durationRounds);
        } else {
          this.activeChaos.push({
            id: card.id,
            name: card.name,
            emoji: card.emoji,
            turnsLeft: card.durationRounds,
          });
        }
        for (const p of active) {
          p.money -= 50;
          this.pot += 50;
        }
        break;
      }

      case 'tax_the_rich': {
        const sorted = [...active].sort((a, b) => b.money - a.money);
        const richest = sorted[0];
        if (richest) {
          richest.money -= 110;
          this.pot += 110;
          detail = `${richest.name} Günün Şanssızı seçildi! 110 vergi Kaos Potu'na aktı.`;
        }
        break;
      }
    }

    this._log(`KAOS ÇARKI: ${card.name} — ${detail}`, card.emoji);
    this._emit('card_popup', {
      playerId: triggerPlayer.id,
      category: 'chaos',
      cardId: card.id,
      title: `KAOS: ${card.name}`,
      emoji: card.emoji,
      description: detail,
      vfx: card.vfx,
    });
  }

  // ---------- Maliyeci (Tax Collector) ----------

  _stepTaxCollector(rollingPlayer) {
    if (!this.taxCollector) return;
    if (this.taxCollector.justSpawned) {
      this.taxCollector.justSpawned = false;
      return;
    }

    const target = this._getPlayer(this.taxCollector.targetPlayerId);
    if (!target || target.bankrupt) {
      this.taxCollector = null;
      return;
    }

    if (rollingPlayer.id !== target.id) return;

    const curPos = this.taxCollector.tileId;
    const targetPos = target.position;
    const cwDist = (targetPos - curPos + 32) % 32;
    const ccwDist = (curPos - targetPos + 32) % 32;
    const minDist = Math.min(cwDist, ccwDist);
    const dir = cwDist <= ccwDist ? 1 : -1;
    const stepCount = Math.min(minDist, this._randInt(2, 4));
    const newTile = (((curPos + dir * stepCount) % 32) + 32) % 32;
    this.taxCollector.tileId = newTile;

    if (newTile === targetPos) {
      target.money -= 120;
      this.pot += 120;
      this._log(`Maliyeci ${target.name}'i yakaladı! 120 ceza Kaos Potu'na aktı!`, '🕵️');
      this._emit('tax_collector_moved', {
        tileId: newTile,
        targetPlayerId: target.id,
        caught: true,
        fine: 120,
      });
      this._emit('card_popup', {
        playerId: target.id,
        category: 'taxman',
        title: 'Maliyeci Yakaladı!',
        emoji: '🕵️',
        description: 'Maliyeci seni kıskıvrak yakaladı! 120 ceza Kaos Potu\'na aktı.',
        vfx: 'taxman',
      });
      this.taxCollector = null;
      return;
    }

    this.taxCollector.turnsLeft -= 1;
    this._emit('tax_collector_moved', {
      tileId: newTile,
      targetPlayerId: target.id,
      caught: false,
      fine: 0,
    });
    if (this.taxCollector.turnsLeft <= 0) {
      this._log(`Maliyeci ${target.name}'in peşini bıraktı!`, '🕵️');
      this.taxCollector = null;
    }
  }

  // ---------- Buy & Live Auction ----------

  buyProperty(playerId) {
    if (this.phase !== PHASES.BUY_DECISION || !this.pendingBuy) {
      return { ok: false, error: 'Şu an satın alınacak bir mülk yok.' };
    }
    if (this.pendingBuy.playerId !== playerId) {
      return { ok: false, error: 'Bu satın alma kararı sana ait değil.' };
    }
    const player = this._getPlayer(playerId);
    const { tileId, discountedPrice, hagglerActive } = this.pendingBuy;
    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];

    if (player.money < discountedPrice) {
      return { ok: false, error: 'Yetersiz bakiye! Açık artırmaya gönderebilirsin.' };
    }

    player.money -= discountedPrice;
    if (hagglerActive && player.buffs.haggler) {
      player.buffs.haggler = false;
    }
    prop.ownerId = player.id;
    this.pendingBuy = null;
    if (!player.isBot) this._touchHumanActivity();

    this._log(
      `${player.name}, ${tile.name} mülkünü ${discountedPrice} karşılığında satın aldı${hagglerActive ? ' (%25 indirimli!)' : ''}!`,
      '🏷️'
    );
    this._emit('property_bought', {
      playerId: player.id,
      tileId,
      tileName: tile.name,
      price: discountedPrice,
      viaAuction: false,
    });

    this._finishSubPhase();
    return { ok: true, tileId, price: discountedPrice };
  }

  declineBuy(playerId) {
    if (this.phase !== PHASES.BUY_DECISION || !this.pendingBuy) {
      return { ok: false, error: 'Şu an satın alma kararı yok.' };
    }
    if (this.pendingBuy.playerId !== playerId) {
      return { ok: false, error: 'Bu karar sana ait değil.' };
    }
    const player = this._getPlayer(playerId);
    if (player && !player.isBot) this._touchHumanActivity();

    const tile = this.boardConfig.tiles[this.pendingBuy.tileId];
    const startingBid = Math.max(20, Math.floor(tile.price * 0.4));
    const activeIds = this._getActivePlayers().map((p) => p.id);

    this.pendingBuy = null;
    this.auction = {
      tileId: tile.id,
      startingBid,
      highestBid: startingBid,
      highestBidderId: null,
      activeIds,
      passedIds: [],
    };
    this.phase = PHASES.AUCTION;
    this._resetTurnTimer(AUCTION_TIMEOUT_MS);

    this._log(
      `${tile.name} için AÇIK ARTIRMA başladı! Başlangıç teklifi: ${startingBid}`,
      '🔨'
    );
    this._emit('auction_started', {
      tileId: tile.id,
      tileName: tile.name,
      startingBid,
    });
    return { ok: true, auction: { ...this.auction } };
  }

  auctionBid(playerId, rawAmount) {
    if (this.phase !== PHASES.AUCTION || !this.auction) {
      return { ok: false, error: 'Aktif bir açık artırma yok.' };
    }
    const auction = this.auction;
    if (!auction.activeIds.includes(playerId)) {
      return { ok: false, error: 'Bu açık artırmada aktif değilsin.' };
    }
    if (auction.highestBidderId === playerId) {
      return { ok: false, error: 'En yüksek teklif zaten sende.' };
    }
    const player = this._getPlayer(playerId);
    if (!player || player.bankrupt) {
      return { ok: false, error: 'Teklif veremezsin.' };
    }

    const amount = Math.round(Number(rawAmount));
    const minBid =
      auction.highestBidderId === null ? auction.startingBid : auction.highestBid + 10;
    if (!Number.isFinite(amount) || amount < minBid) {
      return { ok: false, error: `En az ${minBid} teklif vermelisin.` };
    }
    if (player.money < amount) {
      return { ok: false, error: 'Bu teklif için yeterli bakiyen yok.' };
    }

    auction.highestBid = amount;
    auction.highestBidderId = playerId;
    if (!player.isBot) this._touchHumanActivity();
    this._resetTurnTimer(AUCTION_TIMEOUT_MS);

    this._log(`${player.name} açık artırmada ${amount} teklif verdi!`, '🔨');
    this._emit('auction_bid', {
      playerId,
      tileId: auction.tileId,
      amount,
    });

    if (auction.activeIds.length === 1) {
      this._resolveAuction();
    }
    return { ok: true, amount };
  }

  auctionPass(playerId) {
    if (this.phase !== PHASES.AUCTION || !this.auction) {
      return { ok: false, error: 'Aktif bir açık artırma yok.' };
    }
    const auction = this.auction;
    const idx = auction.activeIds.indexOf(playerId);
    if (idx === -1) {
      return { ok: false, error: 'Açık artırmada aktif değilsin.' };
    }
    if (auction.highestBidderId === playerId) {
      return { ok: false, error: 'En yüksek teklif sendeyken çekilemezsin.' };
    }
    const player = this._getPlayer(playerId);
    if (player && !player.isBot) this._touchHumanActivity();

    auction.activeIds.splice(idx, 1);
    auction.passedIds.push(playerId);
    this._log(`${player?.name || playerId} açık artırmadan çekildi.`, '✋');

    if (
      auction.activeIds.length === 0 ||
      (auction.activeIds.length === 1 &&
        auction.highestBidderId === auction.activeIds[0])
    ) {
      this._resolveAuction();
    } else {
      this._resetTurnTimer(AUCTION_TIMEOUT_MS);
    }
    return { ok: true };
  }

  _resolveAuction() {
    const auction = this.auction;
    if (!auction) return;
    const tile = this.boardConfig.tiles[auction.tileId];
    const prop = this.properties[auction.tileId];
    const winner = auction.highestBidderId
      ? this._getPlayer(auction.highestBidderId)
      : null;

    if (winner && !winner.bankrupt && winner.money >= auction.highestBid) {
      winner.money -= auction.highestBid;
      prop.ownerId = winner.id;
      this._log(
        `${winner.name}, ${tile.name} mülkünü açık artırmada ${auction.highestBid} ile kazandı!`,
        '🏆'
      );
      this._emit('property_bought', {
        playerId: winner.id,
        tileId: tile.id,
        tileName: tile.name,
        price: auction.highestBid,
        viaAuction: true,
      });
      this._emit('auction_ended', {
        tileId: tile.id,
        winnerId: winner.id,
        amount: auction.highestBid,
      });
    } else {
      this._log(`${tile.name} açık artırmada alıcı bulamadı.`, '🔨');
      this._emit('auction_ended', {
        tileId: tile.id,
        winnerId: null,
        amount: 0,
      });
    }

    this.auction = null;
    this._finishSubPhase();
  }

  // ---------- Building, Selling, Mortgaging ----------

  buildHouse(playerId, tileId) {
    if (this.phase !== PHASES.WAITING_ROLL && this.phase !== PHASES.TURN_ACTIONS) {
      return { ok: false, error: 'Şu an bina dikilemez.' };
    }
    if (this.currentPlayer?.id !== playerId) {
      return { ok: false, error: 'Sadece kendi turunda bina dikebilirsin.' };
    }
    if (this.builtThisTurn) {
      return { ok: false, error: 'Bir turda en fazla 1 kez bina dikebilirsin!' };
    }
    const player = this._getPlayer(playerId);
    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];

    if (!tile || !prop || prop.ownerId !== playerId) {
      return { ok: false, error: 'Bu mülk sana ait değil.' };
    }
    if (player.position !== tileId) {
      return { ok: false, error: 'Sadece şu an üzerinde durduğun kendi mülküne bina dikebilirsin!' };
    }
    if (tile.group === 'transit') {
      return { ok: false, error: 'Ulaşım duraklarına bina dikilemez.' };
    }
    if (prop.mortgaged) {
      return { ok: false, error: 'İpotekli mülke bina dikilemez.' };
    }
    if (prop.level >= 4) {
      return { ok: false, error: 'Bu mülk zaten maksimum seviyede (Gökdelen)!' };
    }
    if (player.money < tile.buildCost) {
      return { ok: false, error: `Bina için ${tile.buildCost} ${this.boardConfig.currencySymbol} gerekli.` };
    }

    player.money -= tile.buildCost;
    prop.level += 1;
    this.builtThisTurn = true;
    this.pendingBuild = null;
    const buildingName = this.boardConfig.buildingNames[prop.level - 1];
    if (!player.isBot) this._touchHumanActivity();

    this._log(`${player.name}, ${tile.name} üzerine ${buildingName} dikti!`, '🏗️');
    this._emit('building_changed', {
      playerId,
      tileId,
      level: prop.level,
      buildingName,
      action: 'build',
      vfx: 'build_pop',
    });

    if (this.phase === PHASES.TURN_ACTIONS && !this.canRollAgain && player.money >= 0 && !player.isBot) {
      this.autoEndAt = Date.now() + 2500;
    }
    return { ok: true, level: prop.level, buildingName };
  }

  sellHouse(playerId, tileId) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) {
      return { ok: false, error: 'Şu an bina satılamaz.' };
    }
    const player = this._getPlayer(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (this.currentPlayer?.id !== playerId && player.money >= 0) {
      return { ok: false, error: 'Sadece kendi turunda veya borç kapatırken bina satabilirsin.' };
    }

    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];
    if (!tile || !prop || prop.ownerId !== playerId) {
      return { ok: false, error: 'Bu mülk sana ait değil.' };
    }
    if (prop.level <= 0) {
      return { ok: false, error: 'Bu mülkte satılacak bina yok.' };
    }

    const refund = Math.floor(tile.buildCost * 0.5);
    prop.level -= 1;
    player.money += refund;
    if (player.money >= 0) player.debtCreditorId = null;
    if (!player.isBot) this._touchHumanActivity();

    this._log(`${player.name}, ${tile.name} binasını sattı (+${refund}).`, '🏚️');
    this._emit('building_changed', {
      playerId,
      tileId,
      level: prop.level,
      buildingName:
        prop.level > 0 ? this.boardConfig.buildingNames[prop.level - 1] : null,
      action: 'sell',
    });
    return { ok: true, level: prop.level, refund };
  }

  toggleMortgage(playerId, tileId) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) {
      return { ok: false, error: 'Şu an ipotek işlemi yapılamaz.' };
    }
    const player = this._getPlayer(playerId);
    if (!player || player.bankrupt) return { ok: false, error: 'Oyuncu bulunamadı.' };

    const tile = this.boardConfig.tiles[tileId];
    const prop = this.properties[tileId];
    if (!tile || !prop || prop.ownerId !== playerId) {
      return { ok: false, error: 'Bu mülk sana ait değil.' };
    }

    if (!prop.mortgaged) {
      if (this.currentPlayer?.id !== playerId && player.money >= 0) {
        return { ok: false, error: 'Sadece kendi turunda veya borç kapatırken ipotek edebilirsin.' };
      }
      if (prop.level > 0) {
        return { ok: false, error: 'İpotek etmeden önce mülkteki binaları satmalısın.' };
      }
      const payout = Math.floor(tile.price * 0.5);
      prop.mortgaged = true;
      player.money += payout;
      if (player.money >= 0) player.debtCreditorId = null;
      if (!player.isBot) this._touchHumanActivity();
      this._log(`${player.name}, ${tile.name} mülkünü ipotek etti (+${payout}).`, '🏦');
      return { ok: true, mortgaged: true, amount: payout };
    } else {
      if (this.currentPlayer?.id !== playerId) {
        return { ok: false, error: 'Sadece kendi turunda ipotek kaldırabilirsin.' };
      }
      const cost = Math.ceil((tile.price * 55) / 100);
      if (player.money < cost) {
        return { ok: false, error: `İpotek kaldırmak için ${cost} gerekli.` };
      }
      prop.mortgaged = false;
      player.money -= cost;
      if (!player.isBot) this._touchHumanActivity();
      this._log(`${player.name}, ${tile.name} ipoteğini kaldırdı (-${cost}).`, '🏦');
      return { ok: true, mortgaged: false, amount: cost };
    }
  }

  // ---------- Using Perks ----------

  usePerk(playerId, perkIndex, target = null, options = {}) {
    const player = this.currentPlayer;
    if (!player || player.id !== playerId || player.bankrupt) {
      return { ok: false, error: 'Avantaj kartını sadece kendi turunda kullanabilirsin.' };
    }
    if (!Number.isInteger(perkIndex) || perkIndex < 0 || perkIndex >= player.perks.length) {
      return { ok: false, error: 'Geçersiz kart seçimi.' };
    }

    const perk = player.perks[perkIndex];
    const allowedPhase =
      this.phase === PHASES.WAITING_ROLL ||
      this.phase === PHASES.TURN_ACTIONS ||
      (perk.id === 'haggler' && this.phase === PHASES.BUY_DECISION);
    if (!allowedPhase) {
      return { ok: false, error: 'Bu aşamada avantaj kartı kullanılamaz.' };
    }
    this.autoEndAt = null;
    this._resetTurnTimer(TURN_DURATION_MS);

    const targetTileId =
      typeof target === 'number'
        ? target
        : target && typeof target.tileId === 'number'
          ? target.tileId
          : null;
    const targetPlayerId =
      typeof target === 'string'
        ? target
        : target && typeof target.playerId === 'string'
          ? target.playerId
          : null;

    switch (perk.id) {
      case 'uno_reverse':
        return {
          ok: false,
          error: 'Bu kart pasiftir; sana Absürt Ceza geldiğinde otomatik çalışır!',
        };

      case 'loaded_dice': {
        if (this.phase !== PHASES.WAITING_ROLL) {
          return { ok: false, error: 'Torpilli Zar sadece zar atmadan önce kullanılır.' };
        }
        player.perks.splice(perkIndex, 1);
        player.buffs.loadedDice = true;
        this._log(`${player.name} "Torpilli Zar" aktif etti!`, perk.emoji);
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target,
          vfx: perk.vfx,
        });
        return { ok: true, perkId: perk.id };
      }

      case 'illegal_wire': {
        const prop = targetTileId !== null ? this.properties[targetTileId] : null;
        if (!prop || !prop.ownerId || prop.ownerId === playerId) {
          return { ok: false, error: 'Bir rakibe ait geçerli bir mülk seçmelisin.' };
        }
        player.perks.splice(perkIndex, 1);
        prop.wiretapOwnerId = playerId;
        const tile = this.boardConfig.tiles[targetTileId];
        this._log(`${player.name}, ${tile.name} mülküne kaçak elektrik hattı çekti!`, perk.emoji);
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: { tileId: targetTileId },
          vfx: perk.vfx,
        });
        return { ok: true, perkId: perk.id, tileId: targetTileId };
      }

      case 'mafia_shield': {
        player.perks.splice(perkIndex, 1);
        player.buffs.mafiaShield = true;
        this._log(`${player.name} "Mafya Koruması" aktif etti!`, perk.emoji);
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: null,
          vfx: perk.vfx,
        });
        return { ok: true, perkId: perk.id };
      }

      case 'ufo_teleport': {
        if (
          targetTileId === null ||
          !Number.isInteger(targetTileId) ||
          targetTileId < 0 ||
          targetTileId >= 32
        ) {
          return { ok: false, error: 'Geçerli bir hedef kare (0-31) seçmelisin.' };
        }
        player.perks.splice(perkIndex, 1);
        const fromTile = player.position;
        player.position = targetTileId;
        player.jailTurns = 0;
        const destTile = this.boardConfig.tiles[targetTileId];
        this._log(`${player.name} UFO ile ${destTile.name} karesine ışınlandı!`, perk.emoji);
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: { tileId: targetTileId },
          vfx: perk.vfx,
        });
        this._emit('teleport', {
          playerId,
          fromTile,
          toTile: targetTileId,
          vfx: 'ufo',
          reason: perk.name,
        });
        this._resolveLanding(player, targetTileId, options);
        return { ok: true, perkId: perk.id, toTile: targetTileId };
      }

      case 'free_contractor': {
        const tile = targetTileId !== null ? this.boardConfig.tiles[targetTileId] : null;
        const prop = targetTileId !== null ? this.properties[targetTileId] : null;
        if (!tile || !prop || prop.ownerId !== playerId) {
          return { ok: false, error: 'Kendine ait bir mülk seçmelisin.' };
        }
        if (tile.group === 'transit') {
          return { ok: false, error: 'Ulaşım duraklarına bina dikilemez.' };
        }
        if (prop.mortgaged) {
          return { ok: false, error: 'İpotekli mülke bina dikilemez.' };
        }
        if (prop.level >= 4) {
          return { ok: false, error: 'Bu mülk zaten maksimum seviyede.' };
        }
        player.perks.splice(perkIndex, 1);
        prop.level += 1;
        const buildingName = this.boardConfig.buildingNames[prop.level - 1];
        this._log(
          `${player.name} "Beleş Müteahhit" ile ${tile.name} üzerine ücretsiz ${buildingName} dikti!`,
          perk.emoji
        );
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: { tileId: targetTileId },
          vfx: perk.vfx,
        });
        this._emit('building_changed', {
          playerId,
          tileId: targetTileId,
          level: prop.level,
          buildingName,
          action: 'free_build',
          vfx: 'build_pop',
        });
        return { ok: true, perkId: perk.id, tileId: targetTileId, level: prop.level };
      }

      case 'tourist_boom': {
        const prop = targetTileId !== null ? this.properties[targetTileId] : null;
        if (!prop || prop.ownerId !== playerId) {
          return { ok: false, error: 'Kendine ait bir mülk seçmelisin.' };
        }
        player.perks.splice(perkIndex, 1);
        prop.festivalTurns = Math.max(prop.festivalTurns, 3);
        const tile = this.boardConfig.tiles[targetTileId];
        this._log(
          `${player.name}, ${tile.name} karesinde 3 turluk Turist Akını başlattı (+%50 kira)!`,
          perk.emoji
        );
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: { tileId: targetTileId },
          vfx: perk.vfx,
        });
        return { ok: true, perkId: perk.id, tileId: targetTileId };
      }

      case 'haggler': {
        player.perks.splice(perkIndex, 1);
        player.buffs.haggler = true;
        if (
          this.phase === PHASES.BUY_DECISION &&
          this.pendingBuy &&
          this.pendingBuy.playerId === playerId
        ) {
          this.pendingBuy.hagglerActive = true;
          this.pendingBuy.discountedPrice = Math.round(this.pendingBuy.price * 0.75);
        }
        this._log(`${player.name} "Pazarlık Ustası" aktif etti (%25 indirim)!`, perk.emoji);
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: null,
          vfx: perk.vfx,
        });
        return { ok: true, perkId: perk.id };
      }

      case 'garnish_salary': {
        const victim = targetPlayerId ? this._getPlayer(targetPlayerId) : null;
        if (!victim || victim.bankrupt || victim.id === playerId) {
          return { ok: false, error: 'Geçerli bir rakip oyuncu seçmelisin.' };
        }
        player.perks.splice(perkIndex, 1);
        victim.buffs.garnishedBy = playerId;
        this._log(
          `${player.name}, ${victim.name}'in sonraki Başlangıç maaşına %35 haciz koydu!`,
          perk.emoji
        );
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: { playerId: targetPlayerId },
          vfx: perk.vfx,
        });
        return { ok: true, perkId: perk.id, targetPlayerId };
      }

      case 'secret_tunnel': {
        player.perks.splice(perkIndex, 1);
        const fromTile = player.position;
        const toTile = (fromTile + 16) % 32;
        player.position = toTile;
        player.jailTurns = 0;
        const destTile = this.boardConfig.tiles[toTile];
        this._log(`${player.name} Gizli Tünel ile ${destTile.name} karesine atladı!`, perk.emoji);
        this._emit('perk_used', {
          playerId,
          perkId: perk.id,
          title: perk.name,
          emoji: perk.emoji,
          target: { tileId: toTile },
          vfx: perk.vfx,
        });
        this._emit('teleport', {
          playerId,
          fromTile,
          toTile,
          vfx: 'teleport',
          reason: perk.name,
        });
        this._resolveLanding(player, toTile, options);
        return { ok: true, perkId: perk.id, toTile };
      }

      default:
        return { ok: false, error: 'Bilinmeyen kart.' };
    }
  }

  // ---------- Trading ----------

  proposeTrade(
    fromPlayerId,
    {
      toPlayerId,
      offerMoney = 0,
      requestMoney = 0,
      offerTiles = [],
      requestTiles = [],
      offerPerkIndices = [],
      requestPerkIndices = [],
    } = {}
  ) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) {
      return { ok: false, error: 'Sadece oyun sırasında takas teklifi yapılabilir.' };
    }
    const fromP = this._getPlayer(fromPlayerId);
    const toP = this._getPlayer(toPlayerId);
    if (!fromP || !toP || fromP.bankrupt || toP.bankrupt || fromP.id === toP.id) {
      return { ok: false, error: 'Geçersiz takas tarafı.' };
    }

    const cleanOfferMoney = Math.max(0, Math.round(Number(offerMoney) || 0));
    const cleanRequestMoney = Math.max(0, Math.round(Number(requestMoney) || 0));
    const cleanOfferTiles = [...new Set((offerTiles || []).map(Number).filter(Number.isInteger))];
    const cleanRequestTiles = [
      ...new Set((requestTiles || []).map(Number).filter(Number.isInteger)),
    ];
    const cleanOfferPerks = [
      ...new Set((offerPerkIndices || []).map(Number).filter(Number.isInteger)),
    ];
    const cleanRequestPerks = [
      ...new Set((requestPerkIndices || []).map(Number).filter(Number.isInteger)),
    ];

    if (
      cleanOfferMoney === 0 &&
      cleanRequestMoney === 0 &&
      cleanOfferTiles.length === 0 &&
      cleanRequestTiles.length === 0 &&
      cleanOfferPerks.length === 0 &&
      cleanRequestPerks.length === 0
    ) {
      return { ok: false, error: 'Boş takas teklifi gönderilemez.' };
    }

    if (cleanOfferMoney > fromP.money) {
      return { ok: false, error: 'Teklif ettiğin nakit bakiyenden fazla.' };
    }
    if (cleanRequestMoney > toP.money) {
      return { ok: false, error: 'Karşı tarafın bu kadar nakdi yok.' };
    }

    for (const tid of cleanOfferTiles) {
      const pr = this.properties[tid];
      if (!pr || pr.ownerId !== fromP.id || pr.level > 0) {
        return { ok: false, error: 'Teklif ettiğin mülk sana ait ve binasız olmalı.' };
      }
    }
    for (const tid of cleanRequestTiles) {
      const pr = this.properties[tid];
      if (!pr || pr.ownerId !== toP.id || pr.level > 0) {
        return { ok: false, error: 'İstediğin mülk karşı tarafa ait ve binasız olmalı.' };
      }
    }
    for (const idx of cleanOfferPerks) {
      if (idx < 0 || idx >= fromP.perks.length) {
        return { ok: false, error: 'Geçersiz teklif kartı.' };
      }
    }
    for (const idx of cleanRequestPerks) {
      if (idx < 0 || idx >= toP.perks.length) {
        return { ok: false, error: 'Geçersiz istenen kart.' };
      }
    }

    const fromAfterPerks =
      fromP.perks.length - cleanOfferPerks.length + cleanRequestPerks.length;
    const toAfterPerks =
      toP.perks.length - cleanRequestPerks.length + cleanOfferPerks.length;
    if (fromAfterPerks > MAX_PERKS_IN_HAND || toAfterPerks > MAX_PERKS_IN_HAND) {
      return {
        ok: false,
        error: `Takas sonucu bir oyuncunun kart eli ${MAX_PERKS_IN_HAND} sınırını aşamaz.`,
      };
    }

    const trade = {
      id: makeId('tr'),
      fromPlayerId,
      toPlayerId,
      offerMoney: cleanOfferMoney,
      requestMoney: cleanRequestMoney,
      offerTiles: cleanOfferTiles,
      requestTiles: cleanRequestTiles,
      offerPerkIndices: cleanOfferPerks,
      requestPerkIndices: cleanRequestPerks,
      offerPerkIds: cleanOfferPerks.map((i) => fromP.perks[i].id),
      requestPerkIds: cleanRequestPerks.map((i) => toP.perks[i].id),
      createdAt: Date.now(),
    };

    this.pendingTrades.push(trade);
    if (!fromP.isBot) this._touchHumanActivity();
    this._log(`${fromP.name}, ${toP.name}'e takas teklif etti!`, '🤝');
    this._emit('trade_proposed', { trade: { ...trade } });
    return { ok: true, trade };
  }

  respondTrade(playerId, tradeId, accept) {
    const idx = this.pendingTrades.findIndex((t) => t.id === tradeId);
    if (idx === -1) {
      return { ok: false, error: 'Takas teklifi bulunamadı.' };
    }
    const trade = this.pendingTrades[idx];

    if (!accept) {
      if (playerId !== trade.toPlayerId && playerId !== trade.fromPlayerId) {
        return { ok: false, error: 'Bu takası reddetme yetkin yok.' };
      }
      this.pendingTrades.splice(idx, 1);
      this._log('Takas teklifi reddedildi/iptal edildi.', '❌');
      this._emit('trade_resolved', {
        tradeId,
        accepted: false,
        fromPlayerId: trade.fromPlayerId,
        toPlayerId: trade.toPlayerId,
      });
      return { ok: true, accepted: false };
    }

    if (playerId !== trade.toPlayerId) {
      return { ok: false, error: 'Bu takası sadece teklif edilen oyuncu kabul edebilir.' };
    }

    const fromP = this._getPlayer(trade.fromPlayerId);
    const toP = this._getPlayer(trade.toPlayerId);
    if (!fromP || !toP || fromP.bankrupt || toP.bankrupt) {
      this.pendingTrades.splice(idx, 1);
      return { ok: false, error: 'Takas geçerliliğini yitirdi.' };
    }

    if (trade.offerMoney > fromP.money || trade.requestMoney > toP.money) {
      this.pendingTrades.splice(idx, 1);
      return { ok: false, error: 'Yetersiz bakiye nedeniyle takas iptal edildi.' };
    }
    for (const tid of trade.offerTiles) {
      if (this.properties[tid]?.ownerId !== fromP.id || this.properties[tid]?.level > 0) {
        this.pendingTrades.splice(idx, 1);
        return { ok: false, error: 'Mülk sahipliği değişti, takas geçersiz.' };
      }
    }
    for (const tid of trade.requestTiles) {
      if (this.properties[tid]?.ownerId !== toP.id || this.properties[tid]?.level > 0) {
        this.pendingTrades.splice(idx, 1);
        return { ok: false, error: 'Mülk sahipliği değişti, takas geçersiz.' };
      }
    }

    // Re-match perks by ID so hand shifts don't break a valid trade
    const pickPerksByIds = (hand, ids) => {
      const indices = [];
      const used = new Set();
      for (const id of ids) {
        const found = hand.findIndex((c, i) => c.id === id && !used.has(i));
        if (found === -1) return null;
        used.add(found);
        indices.push(found);
      }
      return indices;
    };

    const fromPerkIndices = pickPerksByIds(fromP.perks, trade.offerPerkIds);
    const toPerkIndices = pickPerksByIds(toP.perks, trade.requestPerkIds);
    if (!fromPerkIndices || !toPerkIndices) {
      this.pendingTrades.splice(idx, 1);
      return { ok: false, error: 'Takastaki kartlardan biri artık elde değil.' };
    }

    const fromAfterPerks = fromP.perks.length - fromPerkIndices.length + toPerkIndices.length;
    const toAfterPerks = toP.perks.length - toPerkIndices.length + fromPerkIndices.length;
    if (fromAfterPerks > MAX_PERKS_IN_HAND || toAfterPerks > MAX_PERKS_IN_HAND) {
      this.pendingTrades.splice(idx, 1);
      return { ok: false, error: 'Kart el limiti aşıldığı için takas yapılamaz.' };
    }

    // Execute swap
    fromP.money = fromP.money - trade.offerMoney + trade.requestMoney;
    toP.money = toP.money - trade.requestMoney + trade.offerMoney;

    for (const tid of trade.offerTiles) this.properties[tid].ownerId = toP.id;
    for (const tid of trade.requestTiles) this.properties[tid].ownerId = fromP.id;

    const extractedFrom = [];
    for (const i of [...fromPerkIndices].sort((a, b) => b - a)) {
      extractedFrom.push(fromP.perks.splice(i, 1)[0]);
    }
    const extractedTo = [];
    for (const i of [...toPerkIndices].sort((a, b) => b - a)) {
      extractedTo.push(toP.perks.splice(i, 1)[0]);
    }
    fromP.perks.push(...extractedTo);
    toP.perks.push(...extractedFrom);

    this.pendingTrades.splice(idx, 1);
    if (!toP.isBot) this._touchHumanActivity();

    this._log(`${fromP.name} ve ${toP.name} arasındaki takas tamamlandı!`, '🤝');
    this._emit('trade_resolved', {
      tradeId,
      accepted: true,
      fromPlayerId: fromP.id,
      toPlayerId: toP.id,
    });
    return { ok: true, accepted: true };
  }

  // ---------- Bankruptcy & Turn Advancement ----------

  declareBankruptcy(playerId) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) {
      return { ok: false, error: 'Şu an iflas ilan edilemez.' };
    }
    const player = this._getPlayer(playerId);
    if (!player || player.bankrupt) {
      return { ok: false, error: 'Oyuncu zaten iflas etmiş veya bulunamadı.' };
    }

    player.bankrupt = true;
    const creditor =
      player.debtCreditorId && player.debtCreditorId !== player.id
        ? this._getPlayer(player.debtCreditorId)
        : null;
    const validCreditor = creditor && !creditor.bankrupt ? creditor : null;

    if (validCreditor) {
      if (player.money > 0) {
        validCreditor.money += player.money;
      }
      for (const prop of Object.values(this.properties)) {
        if (prop.ownerId === player.id) {
          prop.ownerId = validCreditor.id;
          prop.level = 0;
        }
      }
      this._log(
        `${player.name} iflas etti! Tüm mülkleri ${validCreditor.name}'e devredildi.`,
        '💀'
      );
    } else {
      for (const prop of Object.values(this.properties)) {
        if (prop.ownerId === player.id) {
          prop.ownerId = null;
          prop.level = 0;
          prop.mortgaged = false;
          prop.sealedTurns = 0;
          prop.festivalTurns = 0;
          prop.wiretapOwnerId = null;
        }
      }
      this._log(`${player.name} iflas etti! Mülkleri bankaya döndü.`, '💀');
    }

    player.money = 0;
    player.perks = [];
    player.debtCreditorId = null;

    // Clean up pending trades involving this player
    this.pendingTrades = this.pendingTrades.filter(
      (t) => t.fromPlayerId !== player.id && t.toPlayerId !== player.id
    );

    if (this.taxCollector?.targetPlayerId === player.id) {
      this.taxCollector = null;
    }

    if (this.pendingBuy?.playerId === player.id) {
      this.pendingBuy = null;
    }

    if (this.auction) {
      const aIdx = this.auction.activeIds.indexOf(player.id);
      if (aIdx !== -1) this.auction.activeIds.splice(aIdx, 1);
      if (this.auction.highestBidderId === player.id) {
        this.auction.highestBidderId = null;
      }
      if (
        this.auction.activeIds.length === 0 ||
        (this.auction.activeIds.length === 1 &&
          this.auction.highestBidderId === this.auction.activeIds[0])
      ) {
        this._resolveAuction();
      }
    }

    this._emit('player_bankrupt', {
      playerId: player.id,
      creditorId: validCreditor?.id || null,
    });

    if (this._checkVictory()) {
      return { ok: true, gameOver: true, winnerId: this.winnerId };
    }

    if (this.currentPlayer?.id === player.id) {
      this._advanceTurnToNextAlive();
    }

    return { ok: true, gameOver: false };
  }

  endTurn(playerId) {
    if (this.phase !== PHASES.TURN_ACTIONS) {
      return { ok: false, error: 'Şu an tur bitirilemez.' };
    }
    const player = this.currentPlayer;
    if (!player || player.id !== playerId) {
      return { ok: false, error: 'Sıra sende değil.' };
    }
    if (player.money < 0) {
      return {
        ok: false,
        error: 'Bakiyen eksi! Bina sat, mülk ipotek et veya iflas ilan et.',
      };
    }
    if (!player.isBot) this._touchHumanActivity();

    if (this._checkVictory()) {
      return { ok: true, gameOver: true, winnerId: this.winnerId };
    }

    this._advanceTurnToNextAlive();
    return { ok: true, nextPlayerId: this.currentPlayer?.id };
  }

  _advanceTurnToNextAlive() {
    if (this._checkVictory()) return;

    const prevIndex = this.currentPlayerIndex;
    const len = this.players.length;
    let nextIndex = prevIndex;
    for (let i = 1; i <= len; i++) {
      const candidate = (prevIndex + i) % len;
      if (!this.players[candidate].bankrupt) {
        nextIndex = candidate;
        break;
      }
    }

    const wrappedRound = nextIndex <= prevIndex;
    this.currentPlayerIndex = nextIndex;
    this.turnNumber += 1;

    if (wrappedRound) {
      this.roundNumber += 1;
      for (const prop of Object.values(this.properties)) {
        if (prop.sealedTurns > 0) prop.sealedTurns -= 1;
        if (prop.festivalTurns > 0) prop.festivalTurns -= 1;
      }
      for (const c of this.activeChaos) {
        c.turnsLeft -= 1;
      }
      this.activeChaos = this.activeChaos.filter((c) => c.turnsLeft > 0);
    }

    const nextPlayer = this.currentPlayer;
    nextPlayer.consecutiveDoubles = 0;
    this.canRollAgain = false;
    this.builtThisTurn = false;
    this.pendingBuild = null;
    this.pendingBuy = null;
    this._botPerksUsedThisTurn = false;
    this.phase = PHASES.WAITING_ROLL;
    this._resetTurnTimer();
    this._log(`Sıra ${nextPlayer.name} oyuncusunda.`, '👉');
    this._emit('turn_changed', {
      playerId: nextPlayer.id,
      playerName: nextPlayer.name,
      color: nextPlayer.color,
      roundNumber: this.roundNumber,
    });
  }

  _checkVictory() {
    const alive = this._getActivePlayers();
    if (alive.length <= 1) {
      this.phase = PHASES.GAME_OVER;
      this.winnerId = alive[0]?.id || null;
      this.pendingBuy = null;
      this.auction = null;
      this.canRollAgain = false;
      const rankings = [...this.players]
        .sort((a, b) => Number(a.bankrupt) - Number(b.bankrupt) || b.money - a.money)
        .map((p) => ({
          id: p.id,
          name: p.name,
          money: p.money,
          bankrupt: p.bankrupt,
        }));
      this._log(
        `OYUN BİTTİ! Kazanan: ${alive[0]?.name || 'Kimse'}!`,
        '👑'
      );
      this._emit('game_over', {
        winnerId: this.winnerId,
        winnerName: alive[0]?.name || null,
        rankings,
      });
      return true;
    }
    return false;
  }

  // ---------- Chat & Emotes ----------

  sendChat(playerId, rawText) {
    const player = this._getPlayer(playerId);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'Boş mesaj gönderilemez.' };
    }
    const text = rawText.trim().slice(0, 180);
    if (!player.isBot) this._touchHumanActivity();
    const entry = {
      id: makeId('ch'),
      ts: Date.now(),
      playerId: player.id,
      playerName: player.name,
      color: player.color,
      text,
      isEmote: false,
    };
    this.chatLog.push(entry);
    if (this.chatLog.length > 40) this.chatLog.shift();
    const msg = this._emit('chat', entry);
    return { ok: true, message: msg };
  }

  sendEmote(playerId, emoteId) {
    const player = this._getPlayer(playerId);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
    const emote = EMOTES.find((e) => e.id === emoteId);
    if (!emote) return { ok: false, error: 'Geçersiz emote.' };

    const now = Date.now();
    if (!Array.isArray(player.emoteTimestamps)) player.emoteTimestamps = [];
    player.emoteTimestamps = player.emoteTimestamps.filter((ts) => now - ts < EMOTE_WINDOW_MS);
    if (player.emoteTimestamps.length >= EMOTE_LIMIT_PER_WINDOW) {
      const oldest = player.emoteTimestamps[0];
      const waitSec = Math.max(1, Math.ceil((EMOTE_WINDOW_MS - (now - oldest)) / 1000));
      return {
        ok: false,
        error: `Emote limitin doldu! (5 dk'da en fazla ${EMOTE_LIMIT_PER_WINDOW} emote — ${waitSec} sn bekle)`,
      };
    }
    player.emoteTimestamps.push(now);

    if (!player.isBot) this._touchHumanActivity();
    const entry = {
      id: makeId('em'),
      ts: now,
      playerId: player.id,
      playerName: player.name,
      color: player.color,
      emoteId: emote.id,
      emoji: emote.emoji,
      text: emote.text,
      isEmote: true,
    };
    this.chatLog.push(entry);
    if (this.chatLog.length > 40) this.chatLog.shift();
    const msg = this._emit('emote', entry);
    return {
      ok: true,
      emote: msg,
      emotesLeft: Math.max(0, EMOTE_LIMIT_PER_WINDOW - player.emoteTimestamps.length),
    };
  }

  tickTimers(now = Date.now()) {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) {
      return { acted: false };
    }

    // Handle auction timeout even if the turn owner is a bot!
    if (this.phase === PHASES.AUCTION && this.auction && this.turnExpiresAt && now >= this.turnExpiresAt) {
      const toPass = this.auction.activeIds.filter((id) => id !== this.auction.highestBidderId);
      if (toPass.length > 0) {
        this.auctionPass(toPass[0]);
        if (this.phase === PHASES.AUCTION) {
          this._resetTurnTimer(4_000);
        }
        return { acted: true, reason: 'timeout_auction_pass' };
      }
      this._resolveAuction();
      return { acted: true, reason: 'timeout_auction_resolve' };
    }

    const cur = this.currentPlayer;
    if (!cur || cur.isBot) return { acted: false };

    // Smooth auto-pass after landing action completes
    if (
      this.autoEndAt &&
      now >= this.autoEndAt &&
      this.phase === PHASES.TURN_ACTIONS &&
      !this.canRollAgain &&
      !this.pendingBuild &&
      cur.money >= 0
    ) {
      this.autoEndAt = null;
      this.endTurn(cur.id);
      return { acted: true, reason: 'auto_end' };
    }

    // Hard 25-second turn timeout -> automatically moves turn forward cleanly!
    if (this.turnExpiresAt && now >= this.turnExpiresAt) {
      if (this.phase === PHASES.WAITING_ROLL) {
        this._log(`⏱️ ${cur.name} 25 saniyede hamle yapmadı — sıra otomatik diğer oyuncuya geçiyor!`, '⏱️');
        this.canRollAgain = false;
        this.pendingBuild = null;
        this._advanceTurnToNextAlive();
        return { acted: true, reason: 'timeout_skip_turn' };
      }
      if (this.phase === PHASES.BUY_DECISION && this.pendingBuy) {
        this._log(`⏱️ ${cur.name} süresi doldu — satın almadı, açık artırmaya geçiliyor!`, '⏱️');
        this.declineBuy(cur.id);
        return { acted: true, reason: 'timeout_decline' };
      }
      if (this.phase === PHASES.TURN_ACTIONS) {
        if (cur.money < 0) {
          this.declareBankruptcy(cur.id);
          return { acted: true, reason: 'timeout_bankrupt' };
        }
        this.canRollAgain = false;
        this.pendingBuild = null;
        this.endTurn(cur.id);
        return { acted: true, reason: 'timeout_end_turn' };
      }
    }

    return { acted: false };
  }

  // ---------- Smart Bot AI ----------

  needsBotAction() {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) return false;

    // Pending trade directed at a bot
    if (
      this.pendingTrades.some((t) => {
        const toP = this._getPlayer(t.toPlayerId);
        return toP && toP.isBot && !toP.bankrupt;
      })
    ) {
      return true;
    }

    // Active auction with a bot that can bid or pass
    if (this.phase === PHASES.AUCTION && this.auction) {
      return this.auction.activeIds.some((id) => {
        const p = this._getPlayer(id);
        return p && p.isBot && !p.bankrupt && id !== this.auction.highestBidderId;
      });
    }

    // Current turn belongs to a bot
    const cur = this.currentPlayer;
    return Boolean(cur && cur.isBot && !cur.bankrupt);
  }

  runBotStep() {
    if (this.phase === PHASES.LOBBY || this.phase === PHASES.GAME_OVER) {
      return { acted: false };
    }

    // 1. Respond to any trade offered to a bot
    const botTrade = this.pendingTrades.find((t) => {
      const toP = this._getPlayer(t.toPlayerId);
      return toP && toP.isBot && !toP.bankrupt;
    });
    if (botTrade) {
      const bot = this._getPlayer(botTrade.toPlayerId);
      const offerVal =
        botTrade.offerMoney +
        botTrade.offerTiles.reduce(
          (sum, tid) => sum + (this.boardConfig.tiles[tid]?.price || 0),
          0
        ) +
        botTrade.offerPerkIds.length * 80;
      const reqVal =
        botTrade.requestMoney +
        botTrade.requestTiles.reduce(
          (sum, tid) => sum + (this.boardConfig.tiles[tid]?.price || 0),
          0
        ) +
        botTrade.requestPerkIds.length * 80;
      const accept = offerVal >= reqVal * 0.95 && bot.money >= botTrade.requestMoney + 100;
      const res = this.respondTrade(bot.id, botTrade.id, accept);
      if (!res.ok && accept) {
        this.respondTrade(bot.id, botTrade.id, false);
      }
      return { acted: true, action: 'respond_trade', botId: bot.id };
    }

    // 2. Auction participation
    if (this.phase === PHASES.AUCTION && this.auction) {
      const botId = this.auction.activeIds.find((id) => {
        const p = this._getPlayer(id);
        return p && p.isBot && !p.bankrupt && id !== this.auction.highestBidderId;
      });
      if (!botId) return { acted: false };

      const bot = this._getPlayer(botId);
      const tile = this.boardConfig.tiles[this.auction.tileId];
      const nextBid =
        this.auction.highestBidderId === null
          ? this.auction.startingBid
          : this.auction.highestBid + 10;

      const groupIds = this._getGroupTileIds(tile.group);
      const ownedInGroup = groupIds.filter(
        (id) => this.properties[id]?.ownerId === bot.id
      ).length;
      const completesGroup =
        tile.group !== 'transit' && groupIds.length > 0 && ownedInGroup === groupIds.length - 1;
      const maxWilling = Math.min(
        Math.round(tile.price * (completesGroup ? 1.15 : 0.85)),
        bot.money - 150
      );

      if (nextBid <= maxWilling && bot.money >= nextBid) {
        this.auctionBid(bot.id, nextBid);
        return { acted: true, action: 'auction_bid', botId: bot.id };
      } else {
        this.auctionPass(bot.id);
        return { acted: true, action: 'auction_pass', botId: bot.id };
      }
    }

    // 3. Current turn bot
    const bot = this.currentPlayer;
    if (!bot || !bot.isBot || bot.bankrupt) return { acted: false };

    if (this.phase === PHASES.WAITING_ROLL) {
      if (bot.jailTurns > 0 && bot.money >= this.boardConfig.jailBail + 200) {
        this.payBail(bot.id);
        return { acted: true, action: 'pay_bail', botId: bot.id };
      }
      const loadedIdx = bot.perks.findIndex((c) => c.id === 'loaded_dice');
      if (loadedIdx !== -1 && !bot.buffs.loadedDice) {
        this.usePerk(bot.id, loadedIdx);
        return { acted: true, action: 'use_perk', botId: bot.id };
      }
      this.rollDice(bot.id);
      return { acted: true, action: 'roll_dice', botId: bot.id };
    }

    if (this.phase === PHASES.BUY_DECISION && this.pendingBuy?.playerId === bot.id) {
      const hagglerIdx = bot.perks.findIndex((c) => c.id === 'haggler');
      if (hagglerIdx !== -1 && !this.pendingBuy.hagglerActive) {
        this.usePerk(bot.id, hagglerIdx);
        return { acted: true, action: 'use_perk', botId: bot.id };
      }
      if (bot.money >= this.pendingBuy.discountedPrice + 100) {
        this.buyProperty(bot.id);
        return { acted: true, action: 'buy_property', botId: bot.id };
      }
      this.declineBuy(bot.id);
      return { acted: true, action: 'decline_buy', botId: bot.id };
    }

    if (this.phase === PHASES.TURN_ACTIONS) {
      // Handle debt first
      if (bot.money < 0) {
        const builtProp = Object.values(this.properties).find(
          (p) => p.ownerId === bot.id && p.level > 0
        );
        if (builtProp) {
          this.sellHouse(bot.id, builtProp.tileId);
          return { acted: true, action: 'sell_house', botId: bot.id };
        }
        const mortProp = Object.values(this.properties).find(
          (p) => p.ownerId === bot.id && !p.mortgaged && p.level === 0
        );
        if (mortProp) {
          this.toggleMortgage(bot.id, mortProp.tileId);
          return { acted: true, action: 'mortgage', botId: bot.id };
        }
        this.declareBankruptcy(bot.id);
        return { acted: true, action: 'bankruptcy', botId: bot.id };
      }

      // Use tactical perks (once per turn)
      if (!this._botPerksUsedThisTurn && bot.perks.length > 0) {
        for (let i = 0; i < bot.perks.length; i++) {
          const perk = bot.perks[i];
          if (perk.id === 'mafia_shield' && !bot.buffs.mafiaShield) {
            this._botPerksUsedThisTurn = true;
            this.usePerk(bot.id, i);
            return { acted: true, action: 'use_perk', botId: bot.id };
          }
          if (perk.id === 'free_contractor') {
            const candidate = Object.values(this.properties).find(
              (p) =>
                p.ownerId === bot.id &&
                !p.mortgaged &&
                p.level < 4 &&
                this.boardConfig.tiles[p.tileId].group !== 'transit'
            );
            if (candidate) {
              this._botPerksUsedThisTurn = true;
              this.usePerk(bot.id, i, { tileId: candidate.tileId });
              return { acted: true, action: 'use_perk', botId: bot.id };
            }
          }
          if (perk.id === 'tourist_boom') {
            const candidate = Object.values(this.properties).find(
              (p) => p.ownerId === bot.id && p.festivalTurns === 0
            );
            if (candidate) {
              this._botPerksUsedThisTurn = true;
              this.usePerk(bot.id, i, { tileId: candidate.tileId });
              return { acted: true, action: 'use_perk', botId: bot.id };
            }
          }
          if (perk.id === 'illegal_wire') {
            const candidate = Object.values(this.properties)
              .filter(
                (p) => p.ownerId && p.ownerId !== bot.id && !p.wiretapOwnerId && !p.mortgaged
              )
              .sort((a, b) => this.calculateRent(b.tileId) - this.calculateRent(a.tileId))[0];
            if (candidate) {
              this._botPerksUsedThisTurn = true;
              this.usePerk(bot.id, i, { tileId: candidate.tileId });
              return { acted: true, action: 'use_perk', botId: bot.id };
            }
          }
          if (perk.id === 'garnish_salary') {
            const victim = this._getActivePlayers()
              .filter((p) => p.id !== bot.id && !p.buffs.garnishedBy)
              .sort((a, b) => b.money - a.money)[0];
            if (victim) {
              this._botPerksUsedThisTurn = true;
              this.usePerk(bot.id, i, { playerId: victim.id });
              return { acted: true, action: 'use_perk', botId: bot.id };
            }
          }
        }
      }

      // Business Tour build: if bot landed on its own buildable tile and has enough money
      if (
        this.pendingBuild &&
        this.pendingBuild.playerId === bot.id &&
        !this.builtThisTurn &&
        bot.money >= this.pendingBuild.cost + 180
      ) {
        this.buildHouse(bot.id, this.pendingBuild.tileId);
        return { acted: true, action: 'build_house', botId: bot.id };
      }

      // Unmortgage if rich enough
      const mortgaged = Object.values(this.properties).find(
        (p) =>
          p.ownerId === bot.id &&
          p.mortgaged &&
          bot.money >= Math.ceil((this.boardConfig.tiles[p.tileId].price * 55) / 100) + 350
      );
      if (mortgaged) {
        this.toggleMortgage(bot.id, mortgaged.tileId);
        return { acted: true, action: 'unmortgage', botId: bot.id };
      }

      this.endTurn(bot.id);
      return { acted: true, action: 'end_turn', botId: bot.id };
    }

    return { acted: false };
  }
}

export { COLOR_GROUPS, MAX_PLAYERS, MIN_PLAYERS };
