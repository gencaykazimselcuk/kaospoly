import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { EVENTS, PHASES } from '../shared/protocol.js';
import { GameRoom, createRoomCode } from './gameEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3001;
const BOT_STEP_DELAY_MS = 950;
const STALE_ROOM_MS = 5 * 60 * 1000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const rooms = new Map();
const botTimers = new Map();

function safeCb(cb, payload) {
  if (typeof cb === 'function') cb(payload);
}

function generateUniqueRoomCode() {
  for (let i = 0; i < 20; i++) {
    const code = createRoomCode();
    if (!rooms.has(code)) return code;
  }
  return createRoomCode(6);
}

function clearBotTimer(roomCode) {
  const timer = botTimers.get(roomCode);
  if (timer) {
    clearTimeout(timer);
    botTimers.delete(roomCode);
  }
}

function scheduleBotIfNeeded(room) {
  if (!rooms.has(room.roomCode) || !room.needsBotAction()) {
    clearBotTimer(room.roomCode);
    return;
  }
  if (botTimers.has(room.roomCode)) return;

  const timer = setTimeout(() => {
    botTimers.delete(room.roomCode);
    const currentRoom = rooms.get(room.roomCode);
    if (!currentRoom || !currentRoom.needsBotAction()) return;
    try {
      const result = currentRoom.runBotStep();
      if (result.acted) broadcastState(currentRoom);
    } catch (err) {
      console.error('[KaosPoly] Bot step error:', err);
    }
  }, BOT_STEP_DELAY_MS);
  botTimers.set(room.roomCode, timer);
}

// Personalized per-socket STATE_SYNC so secret cards, treaties, bids & votes stay strictly private!
function broadcastState(room) {
  const socketsInRoom = io.sockets.adapter.rooms.get(room.roomCode);
  if (socketsInRoom) {
    for (const sid of socketsInRoom) {
      const s = io.sockets.sockets.get(sid);
      if (s) s.emit(EVENTS.STATE_SYNC, room.getStateForPlayer(s.data?.playerId || null));
    }
  }
  scheduleBotIfNeeded(room);
}

function getSocketContext(socket) {
  const { roomCode, playerId } = socket.data || {};
  if (!roomCode || !playerId) return null;
  const room = rooms.get(roomCode);
  return room ? { room, playerId } : null;
}

function handleAction(socket, cb, fn) {
  const ctx = getSocketContext(socket);
  if (!ctx) {
    const err = { ok: false, error: 'Bir odaya bağlı değilsin.' };
    return safeCb(cb, err);
  }
  try {
    const result = fn(ctx.room, ctx.playerId);
    if (!result?.ok) return safeCb(cb, result);
    broadcastState(ctx.room);
    return safeCb(cb, { ...result, state: ctx.room.getStateForPlayer(ctx.playerId) });
  } catch (err) {
    console.error('[KaosPoly] Action error:', err);
    return safeCb(cb, { ok: false, error: 'İşlem sırasında beklenmeyen bir hata oluştu.' });
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, version: '2.0.0' });
});

const clientDistPath = path.resolve(__dirname, '../client/dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return res.status(404).end();
    return res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

io.on('connection', (socket) => {
  socket.on(EVENTS.CREATE_ROOM, (payload = {}, cb) => {
    const roomCode = generateUniqueRoomCode();
    const room = new GameRoom({
      roomCode,
      onEvent: (event) => io.to(roomCode).emit(EVENTS.GAME_EVENT, event),
    });
    rooms.set(roomCode, room);

    const added = room.addPlayer({ name: payload?.name, socketId: socket.id });
    if (!added.ok) {
      rooms.delete(roomCode);
      return safeCb(cb, added);
    }
    socket.join(roomCode);
    socket.data = { roomCode, playerId: added.playerId };
    broadcastState(room);
    return safeCb(cb, {
      ok: true,
      roomCode,
      playerId: added.playerId,
      token: added.token,
      state: room.getStateForPlayer(added.playerId),
    });
  });

  socket.on(EVENTS.JOIN_ROOM, (payload = {}, cb) => {
    const code = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
    const room = rooms.get(code);
    if (!room) return safeCb(cb, { ok: false, error: 'Oda bulunamadı. Oda kodunu kontrol et!' });
    const added = room.addPlayer({ name: payload?.name, socketId: socket.id });
    if (!added.ok) return safeCb(cb, added);
    socket.join(code);
    socket.data = { roomCode: code, playerId: added.playerId };
    broadcastState(room);
    return safeCb(cb, {
      ok: true,
      roomCode: code,
      playerId: added.playerId,
      token: added.token,
      state: room.getStateForPlayer(added.playerId),
    });
  });

  socket.on(EVENTS.REJOIN_ROOM, (payload = {}, cb) => {
    const code = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
    const room = rooms.get(code);
    if (!room) return safeCb(cb, { ok: false, error: 'Oda artık mevcut değil.' });
    const rejoined = room.rejoinPlayer(payload?.playerId, payload?.token, socket.id);
    if (!rejoined.ok) return safeCb(cb, rejoined);
    socket.join(code);
    socket.data = { roomCode: code, playerId: rejoined.playerId };
    broadcastState(room);
    return safeCb(cb, {
      ok: true,
      roomCode: code,
      playerId: rejoined.playerId,
      token: payload.token,
      state: room.getStateForPlayer(rejoined.playerId),
    });
  });

  // Lobby & Rules
  socket.on(EVENTS.UPDATE_PLAYER, (p, cb) => handleAction(socket, cb, (r, id) => r.updatePlayer(id, p || {})));
  socket.on(EVENTS.ADD_BOT, (_, cb) => handleAction(socket, cb, (r, id) => r.addBot(id)));
  socket.on(EVENTS.REMOVE_BOT, (p, cb) => handleAction(socket, cb, (r, id) => r.removeBot(id, p?.botId)));
  socket.on(EVENTS.UPDATE_BOARD_CONFIG, (p, cb) => handleAction(socket, cb, (r, id) => r.updateBoardConfig(id, p?.boardConfig || p)));
  socket.on(EVENTS.UPDATE_RULES, (p, cb) => handleAction(socket, cb, (r, id) => r.updateRules(id, p?.rules || p)));
  socket.on(EVENTS.START_GAME, (_, cb) => handleAction(socket, cb, (r, id) => r.startGame(id)));
  socket.on(EVENTS.REMATCH, (_, cb) => handleAction(socket, cb, (r, id) => r.rematch(id)));

  // Core Gameplay
  socket.on(EVENTS.ROLL_DICE, (_, cb) => handleAction(socket, cb, (r, id) => r.rollDice(id)));
  socket.on(EVENTS.BUY_PROPERTY, (p, cb) => handleAction(socket, cb, (r, id) => r.buyProperty(id, p || {})));
  socket.on(EVENTS.DECLINE_BUY, (_, cb) => handleAction(socket, cb, (r, id) => r.declineBuy(id)));
  socket.on(EVENTS.HOSTILE_TAKEOVER, (_, cb) => handleAction(socket, cb, (r, id) => r.hostileTakeover(id)));
  socket.on(EVENTS.DECLINE_TAKEOVER, (_, cb) => handleAction(socket, cb, (r, id) => r.declineTakeover(id)));
  socket.on(EVENTS.BUILD_HOUSE, (p, cb) => handleAction(socket, cb, (r, id) => r.buildHouse(id, p?.tileId)));
  socket.on(EVENTS.SELL_HOUSE, (p, cb) => handleAction(socket, cb, (r, id) => r.sellHouse(id, p?.tileId)));
  socket.on(EVENTS.MORTGAGE_TOGGLE, (p, cb) => handleAction(socket, cb, (r, id) => r.toggleMortgage(id, p?.tileId)));
  socket.on(EVENTS.USE_PERK, (p, cb) => handleAction(socket, cb, (r, id) => r.usePerk(id, p?.perkIndex, p?.target)));
  socket.on(EVENTS.PAY_BAIL, (_, cb) => handleAction(socket, cb, (r, id) => r.payBail(id)));
  socket.on(EVENTS.END_TURN, (_, cb) => handleAction(socket, cb, (r, id) => r.endTurn(id)));
  socket.on(EVENTS.DECLARE_BANKRUPTCY, (_, cb) => handleAction(socket, cb, (r, id) => r.declareBankruptcy(id)));

  // Rent Bluff
  socket.on(EVENTS.RENT_DEMAND, (p, cb) => handleAction(socket, cb, (r, id) => r.submitRentDemand(id, p?.mode)));
  socket.on(EVENTS.RENT_BLUFF_RESPOND, (p, cb) => handleAction(socket, cb, (r, id) => r.respondRentBluff(id, p?.action)));

  // Auctions (Live & Sealed)
  socket.on(EVENTS.AUCTION_BID, (p, cb) => handleAction(socket, cb, (r, id) => r.auctionBid(id, p?.amount)));
  socket.on(EVENTS.AUCTION_PASS, (_, cb) => handleAction(socket, cb, (r, id) => r.auctionPass(id)));
  socket.on(EVENTS.SEALED_BID, (p, cb) => handleAction(socket, cb, (r, id) => r.submitSealedBid(id, p?.amount)));
  socket.on(EVENTS.SEALED_FAKE_BID, (p, cb) => handleAction(socket, cb, (r, id) => r.submitSealedFakeBid(id, p?.amount)));

  // Trades
  socket.on(EVENTS.PROPOSE_TRADE, (p, cb) => handleAction(socket, cb, (r, id) => r.proposeTrade(id, p || {})));
  socket.on(EVENTS.RESPOND_TRADE, (p, cb) => handleAction(socket, cb, (r, id) => r.respondTrade(id, p?.tradeId, Boolean(p?.accept))));

  // Secret Treaties & Loans
  socket.on(EVENTS.PROPOSE_TREATY, (p, cb) => handleAction(socket, cb, (r, id) => r.proposeTreaty(id, p || {})));
  socket.on(EVENTS.RESPOND_TREATY, (p, cb) => handleAction(socket, cb, (r, id) => r.respondTreaty(id, p?.treatyId, Boolean(p?.accept))));
  socket.on(EVENTS.BETRAY_TREATY, (p, cb) => handleAction(socket, cb, (r, id) => r.betrayTreaty(id, p?.treatyId)));
  socket.on(EVENTS.REPAY_LOAN, (p, cb) => handleAction(socket, cb, (r, id) => r.repayLoan(id, p?.treatyId)));

  // Joint Companies & Shares
  socket.on(EVENTS.CREATE_COMPANY, (p, cb) => handleAction(socket, cb, (r, id) => r.createCompany(id, p || {})));
  socket.on(EVENTS.COMPANY_BUY_SHARES, (p, cb) => handleAction(socket, cb, (r, id) => r.buyCompanyShares(id, p || {})));
  socket.on(EVENTS.COMPANY_BUY_PROPERTY, (p, cb) => handleAction(socket, cb, (r, id) => r.companyBuyProperty(id, p || {})));
  socket.on(EVENTS.COMPANY_BUILD, (p, cb) => handleAction(socket, cb, (r, id) => r.companyBuild(id, p || {})));

  // Secret Bounties, Secret Vote, Split or Steal
  socket.on(EVENTS.PLACE_BOUNTY, (p, cb) => handleAction(socket, cb, (r, id) => r.placeBounty(id, p || {})));
  socket.on(EVENTS.CAST_VOTE, (p, cb) => handleAction(socket, cb, (r, id) => r.castVote(id, p?.optionId)));
  socket.on(EVENTS.SPLIT_STEAL_DECIDE, (p, cb) => handleAction(socket, cb, (r, id) => r.decideSplitOrSteal(id, p?.choice)));
  socket.on(EVENTS.SPLIT_STEAL_REACT, (p, cb) => handleAction(socket, cb, (r, id) => r.reactSplitOrSteal(id, p?.emoji)));

  // Chat & Emotes
  socket.on(EVENTS.SEND_CHAT, (p, cb) => handleAction(socket, cb, (r, id) => r.sendChat(id, p?.text)));
  socket.on(EVENTS.SEND_EMOTE, (p, cb) => handleAction(socket, cb, (r, id) => r.sendEmote(id, p?.emoteId)));

  socket.on('disconnect', () => {
    const ctx = getSocketContext(socket);
    if (!ctx) return;
    const removed = ctx.room.disconnectSocket(socket.id);
    if (removed) broadcastState(ctx.room);
  });
});

const turnTickInterval = setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    try {
      const res = room.tickTimers(now);
      if (res.acted) broadcastState(room);
    } catch (err) {
      console.error('[KaosPoly] Timer tick error:', err);
    }
  }
}, 500);
turnTickInterval.unref();

const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (!room.hasConnectedHumans() && now - room.lastHumanActivityAt > STALE_ROOM_MS) {
      clearBotTimer(code);
      rooms.delete(code);
    }
  }
}, 60_000);
cleanupInterval.unref();

process.on('uncaughtException', (err) => console.error('[KaosPoly] Uncaught exception:', err));
process.on('unhandledRejection', (err) => console.error('[KaosPoly] Unhandled rejection:', err));

server.listen(PORT, () => {
  console.log(`[KaosPoly v2] Server listening on http://localhost:${PORT}`);
});
