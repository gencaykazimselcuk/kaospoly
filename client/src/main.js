import './ui/styles.css';
import { NetworkClient } from './network.js';
import { BoardScene } from './scene/BoardScene.js';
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

// Initialize 3D Three.js Board Scene immediately so the 3D world spins/glows right behind the Lobby!
const boardScene = new BoardScene(sceneContainer, {
  onTileClick: (tileId) => {
    if (!currentState || currentState.phase === PHASES.LOBBY) return;
    soundFX.playClick();
    modals.inspectTile(tileId);
  },
});

// Show default 3D board right away behind landing screen
boardScene.syncState({
  phase: PHASES.LOBBY,
  boardConfig: createDefaultBoardConfig(),
  pot: 150,
  players: [],
  properties: {},
  taxCollector: { active: false, position: 24, turnsLeft: 0 },
  activeChaos: [],
});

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

const leaveRoom = () => {
  net.clearSavedSession();
  currentState = null;
  window.history.replaceState({}, '', window.location.pathname);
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
      if (res.roomCode) {
        window.history.replaceState({}, '', `?room=${encodeURIComponent(res.roomCode)}`);
      }
    } catch {}
  },
  onJoinRoom: async (code, name) => {
    soundFX.playClick();
    try {
      const res = await net.joinRoom(code, name);
      if (res.roomCode) {
        window.history.replaceState({}, '', `?room=${encodeURIComponent(res.roomCode)}`);
      }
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
          title: '3D Tahta Güncellendi!',
          description: 'Tüm şehir ve bina isimleri odadaki herkeste yenilendi.',
          durationMs: 2600,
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
});

const modals = new Modals(modalRoot, toastRoot, {
  onHighlightTiles: (ids, color) => boardScene.setHighlightTiles(ids, color),
  onExecutePerk: (perkIndex, target) => {
    soundFX.playPerk();
    net.usePerk(perkIndex, target).catch(() => {});
  },
  onBuyProperty: () => {
    soundFX.playBuy();
    net.buyProperty().catch(() => {});
  },
  onDeclineBuy: () => {
    soundFX.playClick();
    net.declineBuy().catch(() => {});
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
    soundFX.playBuild();
    net.buildHouse(tileId).catch(() => {});
  },
  onSellHouse: (tileId) => {
    soundFX.playCash();
    net.sellHouse(tileId).catch(() => {});
  },
  onToggleMortgage: (tileId) => {
    soundFX.playCash();
    net.toggleMortgage(tileId).catch(() => {});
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
  const prevPhase = currentState?.phase;
  currentState = state;
  boardScene.syncState(state);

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

  switch (evt.type) {
    case 'dice_rolled':
      soundFX.playDice();
      break;
    case 'card_popup':
      if (evt.category === 'penalty') soundFX.playPenalty();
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
    case 'building_changed':
      if (evt.action === 'demolish') soundFX.playDemolish();
      else soundFX.playBuild();
      break;
    case 'teleport':
      if (evt.vfx === 'ufo') soundFX.playUfo();
      else soundFX.playPerk();
      break;
    case 'money_transfer':
      soundFX.playCash();
      break;
    case 'property_bought':
      soundFX.playBuy();
      break;
    case 'auction_won':
      soundFX.playWin();
      modals.showToast({
        category: 'info',
        emoji: '🔨',
        title: 'Açık Artırma Tamamlandı!',
        description: evt.description || '',
        durationMs: 3800,
      });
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
  if (e.key === 'Escape') {
    modals.cancelPerkTargeting();
    modals.closeAll();
  } else if (e.key === 'r' || e.key === 'R') {
    boardScene.resetCamera();
  }
});

// Render initial landing modal and connect socket
lobby.render(null, null);
net.connect();
