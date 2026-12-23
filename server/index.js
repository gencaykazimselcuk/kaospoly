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
const BOT_STEP_DELAY_MS = 1050;
const STALE_ROOM_MS = 5 * 60 * 1000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

const rooms = new Map();
const botTimers = new Map();

function safeCb(cb, payload) {
  if (typeof cb === 'function') {
    cb(payload);
  }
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
  if (!rooms.has(room.roomCode)) {
    clearBotTimer(room.roomCode);
    return;
  }
  if (!room.needsBotAction()) {
    clearBotTimer(room.roomCode);
    return;
  }
  // Do NOT cancel & restart an already-scheduled bot timer when unrelated events (chat/emotes) arrive!
  if (botTimers.has(room.roomCode)) return;

  const timer = setTimeout(() => {
    botTimers.delete(room.roomCode);
    const currentRoom = rooms.get(room.roomCode);
    if (!currentRoom || !currentRoom.needsBotAction()) return;

    try {
      const result = currentRoom.runBotStep();
      if (result.acted) {
        broadcastState(currentRoom);
      }
    } catch (err) {
      console.error('[KaosPoly] Bot step error:', err);
    }
  }, BOT_STEP_DELAY_MS);

  botTimers.set(room.roomCode, timer);
}

function broadcastState(room) {
  io.to(room.roomCode).emit(EVENTS.STATE_SYNC, room.getPublicState());
  scheduleBotIfNeeded(room);
}

function getSocketContext(socket) {
  const { roomCode, playerId } = socket.data || {};
  if (!roomCode || !playerId) return null;
  const room = rooms.get(roomCode);
  if (!room) return null;
  return { room, playerId };
}

function handleAction(socket, cb, fn) {
  const ctx = getSocketContext(socket);
  if (!ctx) {
    const err = { ok: false, error: 'Bir odaya bağlı değilsin.' };
    socket.emit(EVENTS.ERROR, err);
    return safeCb(cb, err);
  }
  try {
    const result = fn(ctx.room, ctx.playerId);
    if (!result?.ok) {
      socket.emit(EVENTS.ERROR, result);
      return safeCb(cb, result);
    }
    broadcastState(ctx.room);
    return safeCb(cb, { ...result, state: ctx.room.getPublicState() });
  } catch (err) {
    console.error('[KaosPoly] Action error:', err);
    const fail = { ok: false, error: 'İşlem sırasında beklenmeyen bir hata oluştu.' };
    socket.emit(EVENTS.ERROR, fail);
    return safeCb(cb, fail);
  }
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

// Serve built production frontend when present
const clientDistPath = path.resolve(__dirname, '../client/dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return res.status(404).end();
    }
    return res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

io.on('connection', (socket) => {
  // Room & Lobby
  socket.on(EVENTS.CREATE_ROOM, (payload = {}, cb) => {
    const roomCode = generateUniqueRoomCode();
    const room = new GameRoom({
      roomCode,
      onEvent: (event) => {
        io.to(roomCode).emit(EVENTS.GAME_EVENT, event);
      },
    });
    rooms.set(roomCode, room);

    const added = room.addPlayer({
      name: payload?.name,
      socketId: socket.id,
    });
    if (!added.ok) {
      rooms.delete(roomCode);
      return safeCb(cb, added);
    }

    if (payload?.color || payload?.pawnStyle) {
      room.updatePlayer(added.playerId, {
        color: payload.color,
        pawnStyle: payload.pawnStyle,
      });
    }

    socket.join(roomCode);
    socket.data = { roomCode, playerId: added.playerId };
    broadcastState(room);

    return safeCb(cb, {
      ok: true,
      roomCode,
      playerId: added.playerId,
      token: added.token,
      state: room.getPublicState(),
    });
  });

  socket.on(EVENTS.JOIN_ROOM, (payload = {}, cb) => {
    const code = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
    const room = rooms.get(code);
    if (!room) {
      const err = { ok: false, error: 'Oda bulunamadı. Oda kodunu kontrol et!' };
      socket.emit(EVENTS.ERROR, err);
      return safeCb(cb, err);
    }

    const added = room.addPlayer({
      name: payload?.name,
      socketId: socket.id,
    });
    if (!added.ok) {
      socket.emit(EVENTS.ERROR, added);
      return safeCb(cb, added);
    }

    if (payload?.color || payload?.pawnStyle) {
      room.updatePlayer(added.playerId, {
        color: payload.color,
        pawnStyle: payload.pawnStyle,
      });
    }

    socket.join(code);
    socket.data = { roomCode: code, playerId: added.playerId };
    broadcastState(room);

    return safeCb(cb, {
      ok: true,
      roomCode: code,
      playerId: added.playerId,
      token: added.token,
      state: room.getPublicState(),
    });
  });

  socket.on(EVENTS.REJOIN_ROOM, (payload = {}, cb) => {
    const code = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
    const room = rooms.get(code);
    if (!room) {
      const err = { ok: false, error: 'Oda artık mevcut değil.' };
      return safeCb(cb, err);
    }

    const rejoined = room.rejoinPlayer(payload?.playerId, payload?.token, socket.id);
    if (!rejoined.ok) {
      return safeCb(cb, rejoined);
    }

    socket.join(code);
    socket.data = { roomCode: code, playerId: rejoined.playerId };
    broadcastState(room);

    return safeCb(cb, {
      ok: true,
      roomCode: code,
      playerId: rejoined.playerId,
      token: payload.token,
      state: room.getPublicState(),
    });
  });

  socket.on(EVENTS.UPDATE_PLAYER, (payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.updatePlayer(pid, payload || {}))
  );

  socket.on(EVENTS.ADD_BOT, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.addBot(pid))
  );

  socket.on(EVENTS.REMOVE_BOT, (payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.removeBot(pid, payload?.botId))
  );

  socket.on(EVENTS.UPDATE_BOARD_CONFIG, (payload, cb) =>
    handleAction(socket, cb, (room, pid) =>
      room.updateBoardConfig(pid, payload?.boardConfig || payload)
    )
  );

  socket.on(EVENTS.START_GAME, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.startGame(pid))
  );

  // In-game actions
  socket.on(EVENTS.ROLL_DICE, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.rollDice(pid))
  );

  socket.on(EVENTS.BUY_PROPERTY, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.buyProperty(pid))
  );

  socket.on(EVENTS.DECLINE_BUY, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.declineBuy(pid))
  );

  socket.on(EVENTS.AUCTION_BID, (payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.auctionBid(pid, payload?.amount))
  );

  socket.on(EVENTS.AUCTION_PASS, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.auctionPass(pid))
  );

  socket.on(EVENTS.BUILD_HOUSE, (payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.buildHouse(pid, payload?.tileId))
  );

  socket.on(EVENTS.SELL_HOUSE, (payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.sellHouse(pid, payload?.tileId))
  );

  socket.on(EVENTS.MORTGAGE_TOGGLE, (payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.toggleMortgage(pid, payload?.tileId))
  );

  socket.on(EVENTS.USE_PERK, (payload, cb) =>
    handleAction(socket, cb, (room, pid) =>
      room.usePerk(pid, payload?.perkIndex, payload?.target)
    )
  );

  socket.on(EVENTS.PAY_BAIL, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.payBail(pid))
  );

  socket.on(EVENTS.END_TURN, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.endTurn(pid))
  );

  socket.on(EVENTS.DECLARE_BANKRUPTCY, (_payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.declareBankruptcy(pid))
  );

  // Trades
  socket.on(EVENTS.PROPOSE_TRADE, (payload, cb) =>
    handleAction(socket, cb, (room, pid) => room.proposeTrade(pid, payload || {}))
  );

  socket.on(EVENTS.RESPOND_TRADE, (payload, cb) =>
    handleAction(socket, cb, (room, pid) =>
      room.respondTrade(pid, payload?.tradeId, Boolean(payload?.accept))
    )
  );

  // Chat & Emotes
  socket.on(EVENTS.SEND_CHAT, (payload, cb) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return safeCb(cb, { ok: false, error: 'Bir odaya bağlı değilsin.' });
    const res = ctx.room.sendChat(ctx.playerId, payload?.text);
    if (res?.ok) broadcastState(ctx.room);
    return safeCb(cb, res);
  });

  socket.on(EVENTS.SEND_EMOTE, (payload, cb) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return safeCb(cb, { ok: false, error: 'Bir odaya bağlı değilsin.' });
    const res = ctx.room.sendEmote(ctx.playerId, payload?.emoteId);
    if (res?.ok) broadcastState(ctx.room);
    return safeCb(cb, res);
  });

  // Disconnect
  socket.on('disconnect', () => {
    const ctx = getSocketContext(socket);
    if (!ctx) return;
    const removed = ctx.room.disconnectSocket(socket.id);
    if (removed) {
      broadcastState(ctx.room);
    }
  });
});

// Tick 25s turn timers & smooth auto-end turns every 500ms
const turnTickInterval = setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    try {
      const res = room.tickTimers(now);
      if (res.acted) {
        broadcastState(room);
      }
    } catch (err) {
      console.error('[KaosPoly] Timer tick error:', err);
    }
  }
}, 500);
turnTickInterval.unref();

process.on('uncaughtException', (err) => {
  console.error('[KaosPoly] Uncaught exception:', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[KaosPoly] Unhandled rejection:', err);
});

// Cleanup stale rooms where all humans have left for > 10 minutes
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const inactiveTooLong = !room.hasConnectedHumans() && now - room.lastHumanActivityAt > STALE_ROOM_MS;
    const isClosablePhase = room.phase === PHASES.LOBBY || room.phase === PHASES.GAME_OVER;
    if (inactiveTooLong && (isClosablePhase || room.players.every((p) => p.isBot || !p.connected))) {
      clearBotTimer(code);
      rooms.delete(code);
    }
  }
}, 60_000);
cleanupInterval.unref();

server.listen(PORT, () => {
  console.log(`[KaosPoly] Server listening on http://localhost:${PORT}`);
});
