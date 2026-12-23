import './ui/styles.css';
import './ui/graphics.css';
import { NetworkClient } from './network.js';
import { BoardView } from './scene/BoardView.js';
import { soundFX } from './audio.js';
import { LobbyModal } from './ui/LobbyModal.js';
import { HudManager } from './ui/HudManager.js';
import { Modals } from './ui/Modals.js';
import { createDefaultBoardConfig } from '../../shared/boardConfig.js';
import { PHASES } from '../../shared/protocol.js';

const sceneContainer = document.getElementById('scene-container');
const hudRoot = document.getElementById('hud-root');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

const net = new NetworkClient();
let currentState = null;
let autoCameraEnabled = true;

const maybeFocusTile = (tileId) => {
  if (autoCameraEnabled && typeof tileId === 'number') {
    boardScene.focusTile(tileId);
  }
};

const boardScene = new BoardView(sceneContainer, (tileId) => {
  if (!currentState || currentState.phase === PHASES.LOBBY) return;
  soundFX.playClick();
  modals.inspectTile(tileId);
}, (description) => {
  modals.showToast({ category: 'info', title: '2D tahta', description, durationMs: 4800 });
});

const preview = {
  phase: PHASES.LOBBY,
  boardConfig: createDefaultBoardConfig(),
  pot: 150,
  players: [],
  properties: {},
  taxCollector: null,
  activeChaos: [],
};

const copyInvite = async (roomCode) => {
  const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;
  try {
    await navigator.clipboard.writeText(url);
    modals.showToast({
      category: 'info',
      emoji: '📋',
      title: `Oda Kodu: ${roomCode}`,
      description: 'Davet linki panoya kopyalandı! Arkadaşlarına gönderip katılmalarını iste.',
      durationMs: 3200,
    });
  } catch {
    modals.showToast({
      category: 'info',
      emoji: '🔗',
      title: `Oda Kodu: ${roomCode}`,
      description: url,
      durationMs: 4500,
    });
  }
};

function setRoomInUrl(roomCode) {
  const url = new URL(location.href);
  if (roomCode) url.searchParams.set('room', roomCode);
  else url.searchParams.delete('room');
  history.replaceState({}, '', url);
}

const leaveRoom = () => {
  net.clearSavedSession();
  currentState = null;
  boardScene.useFlatBoard();
  boardScene.syncState(preview);
  setRoomInUrl(null);
  modals.cancelPerkTargeting();
  modals.closeAll();
  hud.render(null, null);
  lobby.render(null, null);
};

const lobby = new LobbyModal(modalRoot, {
  onCreateRoom: async (name) => {
    soundFX.playClick();
    try {
      const res = await net.createRoom(name);
      if (res.roomCode) setRoomInUrl(res.roomCode);
    } catch {}
  },
  onJoinRoom: async (code, name) => {
    soundFX.playClick();
    try {
      const res = await net.joinRoom(code, name);
      if (res.roomCode) setRoomInUrl(res.roomCode);
    } catch {}
  },
  onUpdatePlayer: (patch) => {
    soundFX.playClick();
    net.updatePlayer(patch).catch(() => {});
  },
  onAddBot: () => {
    soundFX.playClick();
    net.addBot().catch(() => {});
  },
  onRemoveBot: (botId) => {
    soundFX.playClick();
    net.removeBot(botId).catch(() => {});
  },
  onUpdateBoardConfig: (cfg) => {
    soundFX.playClick();
    net.updateBoardConfig(cfg)
      .then(() => {
        modals.showToast({
          category: 'info',
          emoji: '🗺️',
          title: 'Tahta Güncellendi!',
          description: 'Tüm şehir ve bina isimleri odadaki herkeste yenilendi.',
          durationMs: 2600,
        });
      })
      .catch(() => {});
  },
  onUpdateRules: (rules) => {
    soundFX.playClick();
    net.updateRules(rules)
      .then(() => {
        modals.showToast({
          category: 'info',
          emoji: '⚙️',
          title: 'Oda Kuralları Güncellendi!',
          description: `Aktif mod: ${String(rules.modeId || 'chaos').toUpperCase()}`,
          durationMs: 2400,
        });
      })
      .catch(() => {});
  },
  onStartGame: () => {
    soundFX.playWin();
    net.startGame().catch(() => {});
  },
  onLeaveRoom: leaveRoom,
  onCopyInvite: copyInvite,
});

const hud = new HudManager(hudRoot, {
  onCopyInvite: copyInvite,
  onToggleAutoCamera: (enabled) => {
    autoCameraEnabled = enabled;
    soundFX.playClick();
  },
  onResetCamera: () => {
    soundFX.playClick();
    boardScene.resetCamera();
  },
  onToggleMute: (muted) => soundFX.setMuted(muted),
  onOpenHelp: () => {
    soundFX.playClick();
    modals.openHelp();
  },
  onFocusTile: (tileId) => {
    soundFX.playClick();
    boardScene.focusTile(tileId);
  },
  onRollDice: () => {
    soundFX.playClick();
    net.rollDice().catch(() => {});
  },
  onPayBail: () => {
    soundFX.playCash();
    net.payBail().catch(() => {});
  },
  onEndTurn: () => {
    soundFX.playClick();
    net.endTurn().catch(() => {});
  },
  onDeclareBankruptcy: () => {
    if (confirm('İflas ilan etmek istediğine emin misin? Oyundan çıkacaksın.')) {
      net.declareBankruptcy().catch(() => {});
    }
  },
  onOpenTrade: () => {
    soundFX.playClick();
    modals.openTrade();
  },
  onOpenTreaties: () => {
    soundFX.playClick();
    modals.openTreaties();
  },
  onOpenCompanies: () => {
    soundFX.playClick();
    modals.openCompanies();
  },
  onOpenBounties: () => {
    soundFX.playClick();
    modals.openBounties();
  },
  onOpenMyProps: () => {
    soundFX.playClick();
    modals.openMyProps();
  },
  onClickPerk: (perkIndex, perkId) => {
    soundFX.playClick();
    modals.startPerkTargeting(perkIndex, perkId, currentState, net.playerId);
  },
  onSendChat: (text) => {
    net.sendChat(text).catch(() => {});
  },
  onSendEmote: (emoteId) => {
    net.sendEmote(emoteId).catch(() => {});
  },
});

const modals = new Modals(modalRoot, toastRoot, {
  onHighlightTiles: (ids, color) => boardScene.setHighlightTiles(ids, color),
  onExecutePerk: (perkIndex, target) => {
    soundFX.playPerk();
    net.usePerk(perkIndex, target).catch(() => {});
  },
  onBuyProperty: (buildLevel = 0) => {
    soundFX.playBuy();
    net.buyProperty(buildLevel).catch(() => {});
  },
  onDeclineBuy: () => {
    soundFX.playClick();
    net.declineBuy().catch(() => {});
  },
  onHostileTakeover: () => {
    soundFX.playTakeover();
    net.hostileTakeover().catch(() => {});
  },
  onDeclineTakeover: () => {
    soundFX.playClick();
    net.declineTakeover().catch(() => {});
  },
  onSubmitRentDemand: (mode) => {
    soundFX.playClick();
    net.submitRentDemand(mode).catch(() => {});
  },
  onRespondRentBluff: (action) => {
    soundFX.playCardFlip();
    net.respondRentBluff(action).catch(() => {});
  },
  onSubmitSealedBid: (amount) => {
    soundFX.playAuctionBid();
    net.submitSealedBid(amount).catch(() => {});
  },
  onSubmitSealedFakeBid: (amount) => {
    soundFX.playClick();
    net.submitSealedFakeBid(amount).catch(() => {});
  },
  onCastVote: (opt) => {
    soundFX.playClick();
    net.castVote(opt).catch(() => {});
  },
  onDecideSplitOrSteal: (choice) => {
    soundFX.playCardFlip();
    net.decideSplitOrSteal(choice).catch(() => {});
  },
  onReactSplitOrSteal: (emoji) => {
    net.reactSplitOrSteal(emoji).catch(() => {});
  },
  onProposeTreaty: (payload) => {
    soundFX.playClick();
    net.proposeTreaty(payload).catch(() => {});
  },
  onRespondTreaty: (tid, accept) => {
    soundFX.playClick();
    net.respondTreaty(tid, accept).catch(() => {});
  },
  onBetrayTreaty: (tid) => {
    soundFX.playBetrayal();
    net.betrayTreaty(tid).catch(() => {});
  },
  onRepayLoan: (tid) => {
    soundFX.playCashCount();
    net.repayLoan(tid).catch(() => {});
  },
  onCreateCompany: (payload) => {
    soundFX.playBuy();
    net.createCompany(payload).catch(() => {});
  },
  onBuyCompanyShares: (payload) => {
    soundFX.playCashCount();
    net.buyCompanyShares(payload).catch(() => {});
  },
  onPlaceBounty: (payload) => {
    soundFX.playCrisisHorn();
    net.placeBounty(payload).catch(() => {});
  },
  onRematch: () => {
    soundFX.playWin();
    net.rematch().catch(() => {});
  },
  onAuctionBid: (amount) => {
    soundFX.playAuctionBid();
    net.auctionBid(amount).catch(() => {});
  },
  onAuctionPass: () => {
    soundFX.playClick();
    net.auctionPass().catch(() => {});
  },
  onBuildHouse: (tileId) => {
    soundFX.playBuildHammer();
    net.buildHouse(tileId).catch(() => {});
  },
  onSellHouse: (tileId) => {
    soundFX.playCashCount();
    net.sellHouse(tileId).catch(() => {});
  },
  onToggleMortgage: (tileId) => {
    soundFX.playCashCount();
    net.toggleMortgage(tileId).catch(() => {});
  },
  onEndTurn: () => {
    soundFX.playClick();
    net.endTurn().catch(() => {});
  },
  onProposeTrade: (trade) => {
    soundFX.playClick();
    net.proposeTrade(trade).catch(() => {});
  },
  onRespondTrade: (tradeId, accept) => {
    soundFX.playClick();
    net.respondTrade(tradeId, accept).catch(() => {});
  },
  onLeaveRoom: leaveRoom,
});

// Wire network events
net.on('state', (state) => {
  const enteredRoom = state.roomCode !== currentState?.roomCode;
  const prevPhase = currentState?.phase;
  currentState = state;
  try {
    boardScene.syncState(state);
  } catch (err) {
    console.error('[BoardScene syncState error]', err);
  }

  if (enteredRoom) boardScene.selectMode();
  if (state.phase === PHASES.LOBBY) {
    hud.render(state, net.playerId);
    lobby.render(state, net.playerId);
  } else {
    if (prevPhase === PHASES.LOBBY) {
      boardScene.resetCamera();
    }
    hud.render(state, net.playerId);
    modals.render(state, net.playerId);
  }
});

net.on('event', (evt) => {
  boardScene.handleGameEvent(evt, currentState);

  const sym = currentState?.boardConfig?.currencySymbol || '₺K';
  const playerName = (id) => currentState?.players?.find((p) => p.id === id)?.name || 'Oyuncu';
  const tileName = (id) => currentState?.boardConfig?.tiles?.[id]?.name || `Kare #${id}`;

  switch (evt.type) {
    case 'dice_rolled':
      soundFX.playDice();
      if (evt.inJail && !evt.isDouble) {
        modals.showToast({
          category: 'info',
          emoji: '🎲',
          title: `${playerName(evt.playerId)} zar attı: ${evt.d1} + ${evt.d2}`,
          description: 'Karantina devam ediyor (çift gelmedi).',
          durationMs: 2800,
        });
      }
      break;
    case 'player_moved': {
      maybeFocusTile(evt.toTile);
      const ld = currentState?.lastDice;
      const diceTxt = ld && ld.playerId === evt.playerId ? `${ld.d1} + ${ld.d2}` : `${evt.steps} adım`;
      const extra = evt.direction === -1 ? ' (🦀 Ters Yön!)' : '';
      modals.showToast({
        category: 'info',
        emoji: '🎲',
        title: `${playerName(evt.playerId)} → ${tileName(evt.toTile)}`,
        description: `Zar: ${diceTxt}${extra}`,
        durationMs: 3000,
      });
      break;
    }
    case 'economic_crisis':
      soundFX.playCrisisHorn();
      break;
    case 'rent_bluff_started':
      soundFX.playBluffTension();
      maybeFocusTile(evt.tileId);
      break;
    case 'rent_bluff_resolved':
      soundFX.playCardFlip();
      break;
    case 'hostile_takeover':
      soundFX.playTakeover();
      maybeFocusTile(evt.tileId);
      break;
    case 'betrayal':
      soundFX.playBetrayal();
      modals.triggerBetrayalFlash();
      break;
    case 'victory_threat':
      soundFX.playCrisisHorn();
      break;
    case 'turn_changed':
      if (evt.playerId === net.playerId) {
        soundFX.playYourTurn();
        modals.showTurnSplash('🎯 SENİN SIRAN! ZAR AT!');
      }
      break;
    case 'emote':
      soundFX.playEmote();
      modals.showEmoteBurst(evt);
      break;
    case 'gold_rain':
      soundFX.playCashCount();
      break;
    case 'card_popup':
      if (evt.category === 'penalty') soundFX.playPenaltyByVfx(evt.vfx);
      else if (evt.category === 'chaos') soundFX.playChaos();
      else soundFX.playPerk();
      modals.showToast({
        category: evt.category || 'info',
        emoji: evt.emoji || '✨',
        title: evt.title || 'Olay!',
        description: evt.description || '',
        durationMs: 5600,
      });
      break;
    case 'perk_used':
      soundFX.playPerk();
      maybeFocusTile(evt.target?.tileId);
      modals.showToast({
        category: 'perk',
        emoji: evt.emoji || '✨',
        title: `${playerName(evt.playerId)}: ${evt.title || 'Avantaj Kartı'}`,
        description: typeof evt.target?.tileId === 'number'
          ? `Hedef: ${tileName(evt.target.tileId)}`
          : (evt.target?.playerId ? `Hedef: ${playerName(evt.target.playerId)}` : 'Avantaj kartı aktif edildi!'),
        durationMs: 3600,
      });
      break;
    case 'building_changed':
      maybeFocusTile(evt.tileId);
      if (evt.action === 'demolish') {
        soundFX.playDemolish();
        modals.showToast({
          category: 'penalty',
          emoji: '💥',
          title: `${tileName(evt.tileId)} binası yıkıldı!`,
          description: `${playerName(evt.playerId)} 1 bina seviyesi kaybetti.`,
          durationMs: 3800,
        });
      } else if (evt.action === 'sell') {
        soundFX.playCash();
        modals.showToast({
          category: 'info',
          emoji: '🔨',
          title: `${playerName(evt.playerId)} bina sattı`,
          description: `${tileName(evt.tileId)} (Yeni seviye: ${evt.level})`,
          durationMs: 3200,
        });
      } else {
        soundFX.playBuildHammer();
        modals.showToast({
          category: 'money',
          emoji: '🏗️',
          title: `${playerName(evt.playerId)} inşaat yaptı!`,
          description: `${tileName(evt.tileId)} → Lv.${evt.level} ${evt.buildingName || ''}`,
          durationMs: 3600,
        });
      }
      break;
    case 'teleport':
      maybeFocusTile(evt.toTile);
      if (evt.vfx === 'ufo') soundFX.playUfo();
      else soundFX.playPerk();
      modals.showToast({
        category: 'info',
        emoji: evt.vfx === 'ufo' ? '🛸' : (evt.vfx === 'jail' ? '🔒' : '🌀'),
        title: `${playerName(evt.playerId)} → ${tileName(evt.toTile)}`,
        description: evt.reason || 'Işınlandı!',
        durationMs: 3400,
      });
      break;
    case 'rent_paid': {
      if (evt.fromPlayerId === net.playerId) soundFX.playRentPay();
      else if (evt.toPlayerId === net.playerId || evt.wiretapPlayerId === net.playerId) soundFX.playCashCount();
      else soundFX.playCash();
      maybeFocusTile(evt.tileId);
      const notes = [];
      if (evt.shieldUsed) notes.push('🕶️ %50 kalkan');
      if (evt.wiretapPlayerId) notes.push(`⚡ ${playerName(evt.wiretapPlayerId)} %30 çaldı!`);
      modals.showToast({
        category: 'money',
        emoji: '💸',
        title: `${playerName(evt.fromPlayerId)} → ${playerName(evt.toPlayerId)}: ${evt.amount} ${sym}`,
        description: `${tileName(evt.tileId)} kirası${notes.length ? ' · ' + notes.join(', ') : ''}`,
        durationMs: 3800,
      });
      break;
    }
    case 'money_transfer':
      soundFX.playCash();
      break;
    case 'property_bought':
      soundFX.playBuy();
      maybeFocusTile(evt.tileId);
      modals.showToast({
        category: 'money',
        emoji: evt.viaAuction ? '🔨' : '🏠',
        title: `${playerName(evt.playerId)} mülk satın aldı!`,
        description: `${evt.tileName || tileName(evt.tileId)} — ${evt.price} ${sym}${evt.viaAuction ? ' (Açık Artırma)' : ''}`,
        durationMs: 4000,
      });
      break;
    case 'trade_proposed':
      if (evt.trade) {
        modals.showToast({
          category: 'info',
          emoji: '🤝',
          title: 'Yeni Takas Teklifi!',
          description: `${playerName(evt.trade.fromPlayerId)} → ${playerName(evt.trade.toPlayerId)}`,
          durationMs: 3200,
        });
      }
      break;
    case 'trade_resolved':
      modals.showToast({
        category: evt.accepted ? 'money' : 'info',
        emoji: evt.accepted ? '🤝' : '❌',
        title: evt.accepted ? 'Takas Gerçekleşti!' : 'Takas Reddedildi',
        description: `${playerName(evt.fromPlayerId)} ↔ ${playerName(evt.toPlayerId)}`,
        durationMs: 3400,
      });
      break;
    case 'auction_ended':
    case 'auction_won':
      soundFX.playWin();
      if (!evt.winnerId) {
        modals.showToast({
          category: 'info',
          emoji: '🔨',
          title: 'Açık Artırma İptal',
          description: `${tileName(evt.tileId)} için kimse teklif vermedi.`,
          durationMs: 3200,
        });
      }
      break;
    case 'game_over':
      soundFX.playWin();
      break;
    default:
      break;
  }
});

net.on('error', (msg) => {
  modals.showToast({
    category: 'error',
    emoji: '⚠️',
    title: 'Uyarı',
    description: msg,
    durationMs: 3500,
  });
});

// Keyboard shortcuts (Space to roll / end turn, R to reset camera, Esc to close modal)
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.code === 'Space' && e.target?.tagName === 'BUTTON') return;
  if (e.key === 'Escape') {
    modals.cancelPerkTargeting();
    modals.closeAll();
  } else if (e.key === 'r' || e.key === 'R') {
    boardScene.resetCamera();
  } else if (e.code === 'Space' && currentState && currentState.phase !== PHASES.LOBBY) {
    const cur = currentState.players[currentState.currentPlayerIndex];
    if (cur?.id !== net.playerId) return;
    if (currentState.phase === PHASES.WAITING_ROLL || (currentState.phase === PHASES.TURN_ACTIONS && currentState.canRollAgain)) {
      e.preventDefault();
      soundFX.playClick();
      net.rollDice().catch(() => {});
    } else if (currentState.phase === PHASES.TURN_ACTIONS && !currentState.pendingBuild && cur.money >= 0) {
      e.preventDefault();
      soundFX.playClick();
      net.endTurn().catch(() => {});
    }
  }
});

// Render initial landing modal and connect socket
const connectionNotice = document.getElementById('connection-notice');
net.on('connection', ({ connected, failed }) => {
  connectionNotice.hidden = connected;
  connectionNotice.textContent = failed
    ? 'Sunucuya ulaşılamadı. Tekrar bağlan'
    : 'Sunucuya bağlanılıyor…';
  connectionNotice.disabled = !failed;
});
connectionNotice.addEventListener('click', () => net.socket.connect());
lobby.render(null, null);
net.connect();
boardScene.syncState(preview);
