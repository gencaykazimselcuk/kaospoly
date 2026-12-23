import { io } from 'socket.io-client';
import { EVENTS } from '../../shared/protocol.js';

const SESSION_KEY = 'kaospoly_session_v1';

export class NetworkClient {
  constructor() {
    this.socket = null;
    this.connected = false;
    this.playerId = null;
    this.token = null;
    this.roomCode = null;
    this.listeners = {
      state: new Set(),
      event: new Set(),
      error: new Set(),
      connection: new Set(),
    };
  }

  connect() {
    if (this.socket) return;
    this.socket = io({
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionAttempts: 20,
    });

    this.socket.on('connect', () => {
      this.connected = true;
      this._emit('connection', { connected: true });
      // Attempt automatic rejoin if we already have an active session
      const saved = this.getSavedSession();
      if (saved && saved.roomCode && saved.playerId && saved.token && !this.roomCode) {
        this.rejoinRoom(saved.roomCode, saved.playerId, saved.token).catch(() => {
          this.clearSavedSession();
        });
      } else if (this.roomCode && this.playerId && this.token) {
        this.rejoinRoom(this.roomCode, this.playerId, this.token).catch(() => {});
      }
    });

    this.socket.on('connect_error', () => {
      this._emit('connection', { connected: false, failed: true });
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this._emit('connection', { connected: false });
    });

    this.socket.on(EVENTS.STATE_SYNC, (state) => {
      if (state?.roomCode) this.roomCode = state.roomCode;
      this._emit('state', state);
    });

    this.socket.on(EVENTS.GAME_EVENT, (evt) => {
      this._emit('event', evt);
    });

    this.socket.on(EVENTS.ERROR, (err) => {
      // Only surface server-pushed errors if not already handled by an ack callback
      if (this._suppressNextSocketError) {
        this._suppressNextSocketError = false;
        return;
      }
      const msg = typeof err === 'string' ? err : (err?.error || err?.message || 'Bir hata oluştu');
      this._emit('error', msg);
    });
  }

  on(type, fn) {
    this.listeners[type]?.add(fn);
    return () => this.listeners[type]?.delete(fn);
  }

  _emit(type, data) {
    this.listeners[type]?.forEach((fn) => {
      try {
        fn(data);
      } catch (e) {
        console.error('[Network listener error]', e);
      }
    });
  }

  request(eventName, payload = {}) {
    return new Promise((resolve, reject) => {
      if (!this.socket) {
        reject(new Error('Sunucuya bağlanılmadı'));
        return;
      }
      this.socket.emit(eventName, payload, (res) => {
        if (!res) {
          resolve({});
          return;
        }
        if (res.ok === false || res.error) {
          this._suppressNextSocketError = true;
          setTimeout(() => { this._suppressNextSocketError = false; }, 100);
          const msg = res.error || 'İşlem başarısız';
          this._emit('error', msg);
          reject(new Error(msg));
        } else {
          resolve(res);
        }
      });
    });
  }

  async createRoom(playerName) {
    const res = await this.request(EVENTS.CREATE_ROOM, { name: playerName });
    this._saveIdentity(res);
    if (res.state) this._emit('state', res.state);
    return res;
  }

  async joinRoom(roomCode, playerName) {
    const res = await this.request(EVENTS.JOIN_ROOM, {
      roomCode: String(roomCode || '').trim().toUpperCase(),
      name: playerName,
    });
    this._saveIdentity(res);
    if (res.state) this._emit('state', res.state);
    return res;
  }

  async rejoinRoom(roomCode, playerId, token) {
    const res = await this.request(EVENTS.REJOIN_ROOM, { roomCode, playerId, token });
    this.roomCode = res.roomCode || roomCode;
    this.playerId = res.playerId || playerId;
    this.token = token;
    if (res.state) this._emit('state', res.state);
    return res;
  }

  _saveIdentity(res) {
    if (res.playerId && res.roomCode) {
      this.playerId = res.playerId;
      this.roomCode = res.roomCode;
      this.token = res.token || null;
      try {
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ roomCode: this.roomCode, playerId: this.playerId, token: this.token })
        );
      } catch {}
    }
  }

  getSavedSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  clearSavedSession() {
    this.roomCode = null;
    this.playerId = null;
    this.token = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  // Room / Lobby helpers
  updatePlayer(patch) { return this.request(EVENTS.UPDATE_PLAYER, patch); }
  addBot() { return this.request(EVENTS.ADD_BOT, {}); }
  removeBot(botId) { return this.request(EVENTS.REMOVE_BOT, { botId }); }
  updateBoardConfig(boardConfig) { return this.request(EVENTS.UPDATE_BOARD_CONFIG, { boardConfig }); }
  updateRules(rules) { return this.request(EVENTS.UPDATE_RULES, { rules }); }
  startGame() { return this.request(EVENTS.START_GAME, {}); }
  rematch() { return this.request(EVENTS.REMATCH, {}); }

  // Game action helpers
  rollDice() { return this.request(EVENTS.ROLL_DICE, {}); }
  buyProperty(buildLevel = 0) { return this.request(EVENTS.BUY_PROPERTY, { buildLevel }); }
  declineBuy() { return this.request(EVENTS.DECLINE_BUY, {}); }
  hostileTakeover() { return this.request(EVENTS.HOSTILE_TAKEOVER, {}); }
  declineTakeover() { return this.request(EVENTS.DECLINE_TAKEOVER, {}); }
  submitRentDemand(mode) { return this.request(EVENTS.RENT_DEMAND, { mode }); }
  respondRentBluff(action) { return this.request(EVENTS.RENT_BLUFF_RESPOND, { action }); }
  auctionBid(amount) { return this.request(EVENTS.AUCTION_BID, { amount }); }
  auctionPass() { return this.request(EVENTS.AUCTION_PASS, {}); }
  submitSealedBid(amount) { return this.request(EVENTS.SEALED_BID, { amount }); }
  submitSealedFakeBid(amount) { return this.request(EVENTS.SEALED_FAKE_BID, { amount }); }
  buildHouse(tileId) { return this.request(EVENTS.BUILD_HOUSE, { tileId }); }
  sellHouse(tileId) { return this.request(EVENTS.SELL_HOUSE, { tileId }); }
  toggleMortgage(tileId) { return this.request(EVENTS.MORTGAGE_TOGGLE, { tileId }); }
  usePerk(perkIndex, target = null) { return this.request(EVENTS.USE_PERK, { perkIndex, target }); }
  payBail() { return this.request(EVENTS.PAY_BAIL, {}); }
  endTurn() { return this.request(EVENTS.END_TURN, {}); }
  declareBankruptcy() { return this.request(EVENTS.DECLARE_BANKRUPTCY, {}); }
  proposeTrade(trade) { return this.request(EVENTS.PROPOSE_TRADE, trade); }
  respondTrade(tradeId, accept) { return this.request(EVENTS.RESPOND_TRADE, { tradeId, accept }); }

  // v2 Social Systems
  proposeTreaty(payload) { return this.request(EVENTS.PROPOSE_TREATY, payload); }
  respondTreaty(treatyId, accept) { return this.request(EVENTS.RESPOND_TREATY, { treatyId, accept }); }
  betrayTreaty(treatyId) { return this.request(EVENTS.BETRAY_TREATY, { treatyId }); }
  repayLoan(treatyId) { return this.request(EVENTS.REPAY_LOAN, { treatyId }); }
  createCompany(payload) { return this.request(EVENTS.CREATE_COMPANY, payload); }
  buyCompanyShares(payload) { return this.request(EVENTS.COMPANY_BUY_SHARES, payload); }
  companyBuyProperty(payload) { return this.request(EVENTS.COMPANY_BUY_PROPERTY, payload); }
  companyBuild(payload) { return this.request(EVENTS.COMPANY_BUILD, payload); }
  placeBounty(payload) { return this.request(EVENTS.PLACE_BOUNTY, payload); }
  castVote(optionId) { return this.request(EVENTS.CAST_VOTE, { optionId }); }
  decideSplitOrSteal(choice) { return this.request(EVENTS.SPLIT_STEAL_DECIDE, { choice }); }
  reactSplitOrSteal(emoji) { return this.request(EVENTS.SPLIT_STEAL_REACT, { emoji }); }

  sendChat(text) { return this.request(EVENTS.SEND_CHAT, { text }); }
  sendEmote(emoteId) { return this.request(EVENTS.SEND_EMOTE, { emoteId }); }
}
