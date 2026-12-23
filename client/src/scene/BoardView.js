import { Board2D } from './Board2D.js';

const settingsKey = 'kaospoly_graphics';
const modes = {
  auto: 'Otomatik',
  high: '3D · Yüksek',
  medium: '3D · Orta',
  low: '3D · Düşük',
  '2d': '2D · Hafif',
};

function savedMode() {
  const override = new URLSearchParams(location.search).get('graphics');
  if (Object.keys(modes).includes(override)) return override;
  try {
    const saved = localStorage.getItem(settingsKey);
    if (Object.keys(modes).includes(saved)) return saved;
  } catch { /* Storage is optional. */ }
  return 'auto';
}

let preference = savedMode();

export function graphicsControl() {
  const options = Object.entries(modes).map(([key, label]) =>
    `<option value="${key}" ${preference === key ? 'selected' : ''}>${label}</option>`
  ).join('');
  return `<select class="graphics-mode" aria-label="Grafik kalitesi" title="Grafik kalitesi">${options}</select>`;
}

function automaticQuality() {
  if (navigator.connection?.saveData || navigator.deviceMemory <= 2) return '2d';
  if (navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4) return 'low';
  return matchMedia('(pointer: coarse)').matches ? 'medium' : 'high';
}

// The socket, UI and authoritative game state outlive every renderer.
export class BoardView {
  constructor(container, onTileClick, notify) {
    this.container = container;
    this.onTileClick = onTileClick;
    this.notify = notify;
    this.targets = [];
    this.requestId = 0;
    this.useFlatBoard();
    document.addEventListener('change', event => {
      if (!event.target.matches('.graphics-mode')) return;
      preference = event.target.value;
      const url = new URL(location.href);
      if (url.searchParams.has('graphics')) {
        url.searchParams.delete('graphics');
        history.replaceState({}, '', url);
      }
      try { localStorage.setItem(settingsKey, preference); } catch { /* Private browsing. */ }
      if (this.state?.roomCode) this.selectMode();
    });
  }

  useFlatBoard() {
    this.requestId++;
    if (this.view instanceof Board2D) return;
    this.view?.dispose();
    this.view = new Board2D(this.container, this.onTileClick);
    document.body.dataset.graphics = '2d';
    if (this.state) this.view.syncState(this.state);
    this.view.setHighlightTiles(this.targets, this.targetColor);
  }

  fallback(message, error) {
    if (error) console.warn('[Kaospoly] 2D', error);
    this.useFlatBoard();
    if (preference !== 'auto') {
      preference = '2d';
      document.querySelectorAll('.graphics-mode').forEach(select => { select.value = preference; });
    }
    this.notify(message);
  }

  async selectMode() {
    this.useFlatBoard();
    const mode = preference === 'auto' ? automaticQuality() : preference;
    if (mode === '2d') return;
    const requestId = this.requestId;
    const canvas = document.createElement('canvas');
    let context;
    try {
      context = canvas.getContext('webgl2', { antialias: mode === 'high', alpha: true });
      if (!context) {
        this.fallback('WebGL 2 kullanılamıyor. Hafif tahtada oynayabilirsin.');
        return;
      }
      const { BoardScene } = await import('./BoardScene.js');
      if (requestId !== this.requestId) {
        context.getExtension('WEBGL_lose_context')?.loseContext();
        return;
      }
      if (context.isContextLost()) {
        this.fallback('3D görüntü kullanılamıyor. Oyun 2D olarak devam ediyor.');
        return;
      }
      const onFailure = (message, error) => {
        if (requestId === this.requestId) this.fallback(message, error);
      };
      const scene = new BoardScene(this.container, {
        canvas, context, mode, onFailure, onTileClick: this.onTileClick,
        adaptive: preference === 'auto',
      });
      this.view.dispose();
      this.view = scene;
      document.body.dataset.graphics = mode;
      scene.syncState(this.state);
      if (this.targets.length) scene.setHighlightTiles(this.targets, this.targetColor);
    } catch (error) {
      if (this.view instanceof Board2D) {
        canvas.remove();
        context?.getExtension('WEBGL_lose_context')?.loseContext();
      }
      if (requestId !== this.requestId) return;
      this.fallback('3D tahta yüklenemedi. Oyun 2D olarak devam ediyor.', error);
    }
  }

  syncState(state) {
    this.state = state;
    document.body.toggleAttribute('data-lobby', state.phase === 'lobby');
    try {
      this.view.syncState(state);
    } catch (error) {
      if (this.view instanceof Board2D) throw error;
      this.fallback('3D tahta güncellenemedi. 2D görünüme geçildi.', error);
    }
  }

  handleGameEvent(event, state) {
    try {
      this.view.handleGameEvent(event, state);
    } catch (error) {
      this.fallback('Görüntü hatası oluştu. Oyun 2D olarak devam ediyor.', error);
    }
  }

  setHighlightTiles(ids, color = '#38bdf8') {
    this.targets = ids;
    this.targetColor = color;
    this.view.setHighlightTiles(ids, color);
  }

  focusTile(id) { this.view.focusTile(id); }
  resetCamera() { this.view.resetCamera?.(); }
}
