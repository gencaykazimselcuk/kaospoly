import { graphicsControl } from '../scene/BoardView.js';
import {
  COLOR_GROUPS,
  MAX_PLAYERS,
  PAWN_STYLES,
  PLAYER_COLORS,
  SLOGAN,
  createDefaultBoardConfig,
} from '../../../shared/boardConfig.js';
import { GAME_MODES } from '../../../shared/rulesConfig.js';

const PRESETS = {
  default: () => createDefaultBoardConfig(),
  istanbul: () => {
    const cfg = createDefaultBoardConfig();
    cfg.themeName = 'İstanbul Kaos';
    cfg.currencySymbol = '₺';
    cfg.buildingNames = ['Gecekondu', 'Apartman', 'Site', 'Rezidans'];
    const names = {
      1: ['Esenler', 'Bağcılar Sınırı'],
      3: ['Güngören', 'Tekstil Çarşısı'],
      5: ['Metrobüs', 'Söğütlüçeşme Hattı'],
      6: ['Kadıköy', 'Moda Sahil'],
      7: ['Beşiktaş', 'Çarşı Meydanı'],
      9: ['Taksim', 'İstiklal Caddesi'],
      11: ['Karaköy', 'Liman Hattı'],
      12: ['Cihangir', 'Kedi Sokağı'],
      13: ['Marmaray', 'Boğaz Tüp Geçidi'],
      14: ['Bakırköy', 'Sahil Yolu'],
      17: ['Ataşehir', 'Finans Merkezi'],
      18: ['Şişli', 'Mecidiyeköy Kavşağı'],
      20: ['Levent', 'Plaza Hattı'],
      21: ['Vapur Hattı', 'Boğaz Turu'],
      22: ['Nişantaşı', 'Abdi İpekçi'],
      23: ['Etiler', 'Nispetiye'],
      25: ['Bebek', 'Sahil Kahvesi'],
      27: ['Ortaköy', 'Kumpir Meydanı'],
      29: ['İstanbul Havalimanı', 'Dış Hatlar'],
      30: ['Sarıyer Yalı', 'Boğaz Manzarası'],
      31: ['Kuruçeşme', 'Zirve Yalı'],
    };
    cfg.tiles.forEach((t) => {
      if (names[t.id]) {
        t.name = names[t.id][0];
        t.subtitle = names[t.id][1];
      }
    });
    return cfg;
  },
  campus: () => {
    const cfg = createDefaultBoardConfig();
    cfg.themeName = 'Kampüs Kaosu';
    cfg.currencySymbol = 'AKTS';
    cfg.buildingNames = ['Çadır', 'Yurt Odası', '1+1 Ev', 'Dekanlık'];
    const names = {
      1: ['Kantin', 'Tost & Çay'],
      3: ['Fotokopici', 'Çıkmış Sorular'],
      5: ['Ring Otobüsü', 'Sabah 8:30'],
      6: ['Kütüphane', 'Vize Haftası'],
      7: ['Çim Alan', 'Ders Arası'],
      9: ['Mühendislik', 'Amfi 101'],
      11: ['Bilgisayar Lab', 'Son Gece'],
      12: ['Yemekhane', 'Çorba Sırası'],
      13: ['Kampüs Tramvayı', 'Merkez Hat'],
      14: ['KYK Yurdu', 'Sıcak Su Yok'],
      17: ['Öğrenci İşleri', 'Sistem Çöktü'],
      18: ['Tıp Fakültesi', 'Nöbet Odası'],
      20: ['Hukuk Amfisi', 'Kalın Kitaplar'],
      21: ['Dolmuş Hattı', 'Ayakta Yolcu'],
      22: ['Spor Salonu', 'Yarım Dönem'],
      23: ['Teknokent', 'Staj Avı'],
      25: ['Rektörlük', 'Kırmızı Halı'],
      27: ['Konferans Salonu', 'Beleş İkram'],
      29: ['Şehirlerarası Otogar', 'Memleket Bileti'],
      30: ['VIP Kafe', 'V60 Kahve'],
      31: ['Mezuniyet Sahnesi', 'Kep Atma'],
    };
    cfg.tiles.forEach((t) => {
      if (names[t.id]) {
        t.name = names[t.id][0];
        t.subtitle = names[t.id][1];
      }
    });
    return cfg;
  },
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LobbyModal {
  constructor(rootEl, { onCreateRoom, onJoinRoom, onUpdatePlayer, onAddBot, onRemoveBot, onUpdateBoardConfig, onUpdateRules, onStartGame, onLeaveRoom, onCopyInvite }) {
    this.rootEl = rootEl;
    this.cb = {
      onCreateRoom,
      onJoinRoom,
      onUpdatePlayer,
      onAddBot,
      onRemoveBot,
      onUpdateBoardConfig,
      onUpdateRules,
      onStartGame,
      onLeaveRoom,
      onCopyInvite,
    };
    this.tab = 'players'; // 'players' | 'board'
    this.draftBoard = null;
    this.lastState = null;
    this.myId = null;
    this.initialName = '';
    try { this.initialName = localStorage.getItem('kaospoly_name') || ''; } catch {}
    const params = new URLSearchParams(window.location.search);
    this.initialRoomCode = (params.get('room') || '').toUpperCase().slice(0, 10);
  }

  render(state, myId) {
    this.lastState = state;
    this.myId = myId;

    if (!state) {
      this.draftBoard = null;
      this._renderLanding();
      return;
    }

    if (state.phase !== 'lobby') {
      this.draftBoard = null;
      this.rootEl.innerHTML = '';
      return;
    }

    if (!this.draftBoard) {
      this.draftBoard = JSON.parse(JSON.stringify(state.boardConfig));
    }

    // Do NOT wipe customizer text inputs while host is actively typing in the Board tab!
    if (this.tab === 'board' && this.rootEl.querySelector('.customizer-grid')) {
      const pTab = this.rootEl.querySelector('#tab-players');
      if (pTab) pTab.textContent = `👥 Oyuncular (${state.players.length}/${MAX_PLAYERS})`;
      const sBtn = this.rootEl.querySelector('#btn-start-game');
      if (sBtn) sBtn.disabled = state.players.length < 2;
      return;
    }

    this._renderRoomLobby(state, myId);
  }

  _saveName(name) {
    try { localStorage.setItem('kaospoly_name', name); } catch {}
  }

  _renderLanding() {
    this.rootEl.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card narrow glass-strong">
          <div>
            <div class="hero-title">KAOSPOLY 3D</div>
            <div style="font-size:0.8rem;font-weight:900;letter-spacing:0.14em;color:#facc15;margin-top:4px;">"${esc(SLOGAN)}"</div>
            <p class="hero-sub" style="margin-top:6px;">
              2–8 kişilik ekonomik savaş, blöf, ihanet, gizli anlaşmalar ve 3D mülk ele geçirme oyunu!
            </p>
          </div>

          <div class="section-box">
            <div class="landing-settings">
              <label class="section-label" for="landing-name">Oyuncu Adın</label>
              <label>Grafik ${graphicsControl()}</label>
            </div>
            <input id="landing-name" type="text" maxlength="18" placeholder="Örn: Kaptan Kaos" value="${esc(this.initialName)}" />
          </div>

          <div class="grid-2">
            <div class="section-box" style="justify-content:space-between;">
              <div>
                <div class="section-label">Yeni Oda Kur</div>
                <p style="font-size:0.8rem;color:var(--text-muted);margin-top:4px;">
                  Oda kodu al, arkadaşlarını çağır, şehir isimlerini istediğin gibi düzenle.
                </p>
              </div>
              <button id="btn-create-room" class="btn btn-primary" style="width:100%;">✨ Oda Oluştur</button>
            </div>

            <div class="section-box" style="justify-content:space-between;">
              <div style="display:flex;flex-direction:column;gap:8px;">
                <div class="section-label">Odaya Katıl</div>
                <input id="landing-code" type="text" maxlength="10" placeholder="Oda Kodu (örn: A7K2)" value="${esc(this.initialRoomCode)}" style="text-transform:uppercase;letter-spacing:0.12em;font-weight:800;" />
              </div>
              <button id="btn-join-room" class="btn btn-cyan" style="width:100%;">🚀 Odaya Gir</button>
            </div>
          </div>

          <div style="font-size:0.78rem;color:var(--text-muted);text-align:center;">
            İpucu: Tek başına denemek istersen oda kurup <strong>+ Bot Ekle</strong> diyebilirsin.
          </div>
        </div>
      </div>
    `;

    const nameInput = this.rootEl.querySelector('#landing-name');
    const codeInput = this.rootEl.querySelector('#landing-code');
    const saveName = () => {
      const n = nameInput.value.trim();
      this.initialName = n;
      if (n) this._saveName(n);
      return n || `Oyuncu ${Math.floor(10 + Math.random() * 89)}`;
    };

    this.rootEl.querySelector('#btn-create-room').addEventListener('click', () => {
      this.cb.onCreateRoom(saveName());
    });

    const doJoin = () => {
      const code = codeInput.value.trim().toUpperCase();
      if (!code) {
        codeInput.focus();
        return;
      }
      this.cb.onJoinRoom(code, saveName());
    };
    this.rootEl.querySelector('#btn-join-room').addEventListener('click', doJoin);
    codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doJoin();
    });
  }

  _renderRoomLobby(state, myId) {
    const me = state.players.find((p) => p.id === myId);
    const isHost = state.hostId === myId;
    const canStart = state.players.length >= 2;

    this.rootEl.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card wide glass-strong">
          <div class="modal-title">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <span class="hero-title" style="font-size:1.65rem;">ODA LOBİSİ</span>
              <span class="pill glass" style="font-size:0.9rem;">
                Kod: <strong style="color:var(--accent-cyan);letter-spacing:0.12em;">${esc(state.roomCode)}</strong>
              </span>
              <button id="btn-copy-invite" class="btn btn-sm">🔗 Davet Linki Kopyala</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button id="tab-players" class="btn btn-sm ${this.tab === 'players' ? 'btn-primary' : ''}">👥 Oyuncular (${state.players.length}/${MAX_PLAYERS})</button>
              <button id="tab-rules" class="btn btn-sm ${this.tab === 'rules' ? 'btn-primary' : ''}">⚙️ Mod & Kurallar</button>
              <button id="tab-board" class="btn btn-sm ${this.tab === 'board' ? 'btn-primary' : ''}">🗺️ Tahta</button>
              ${graphicsControl()}
              <button id="btn-leave-room" class="btn btn-sm btn-danger" title="Odadan Çık">✕</button>
            </div>
          </div>

          ${this.tab === 'players'
            ? this._buildPlayersTabHtml(state, me, isHost)
            : (this.tab === 'rules' ? this._buildRulesTabHtml(state, isHost) : this._buildBoardTabHtml(isHost))}

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-top:1px solid var(--glass-border);padding-top:14px;">
            <div style="font-size:0.84rem;color:var(--text-muted);">
              Tema: <strong style="color:var(--text-main);">${esc(state.boardConfig.themeName)}</strong> ·
              Başlangıç: <strong>${state.boardConfig.startMoney} ${esc(state.boardConfig.currencySymbol)}</strong> ·
              En az 2, en fazla ${MAX_PLAYERS} oyuncu
            </div>
            <div style="display:flex;gap:10px;align-items:center;">
              ${isHost
                ? `<button id="btn-start-game" class="btn btn-emerald btn-lg" ${canStart ? '' : 'disabled'}>🎮 Oyunu Başlat</button>`
                : `<span class="pill glass" style="color:var(--accent-gold);">⏳ Oda sahibinin başlatması bekleniyor...</span>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.rootEl.querySelector('#btn-copy-invite').addEventListener('click', () => {
      this.cb.onCopyInvite(state.roomCode);
    });
    this.rootEl.querySelector('#btn-leave-room').addEventListener('click', () => {
      this.cb.onLeaveRoom();
    });
    this.rootEl.querySelector('#tab-players').addEventListener('click', () => {
      this.tab = 'players';
      this._renderRoomLobby(state, myId);
    });
    this.rootEl.querySelector('#tab-rules')?.addEventListener('click', () => {
      this.tab = 'rules';
      this._renderRoomLobby(state, myId);
    });
    this.rootEl.querySelector('#tab-board').addEventListener('click', () => {
      this.tab = 'board';
      this.draftBoard = JSON.parse(JSON.stringify(state.boardConfig));
      this._renderRoomLobby(state, myId);
    });

    const startBtn = this.rootEl.querySelector('#btn-start-game');
    if (startBtn) {
      startBtn.addEventListener('click', () => this.cb.onStartGame());
    }

    if (this.tab === 'players') {
      this._bindPlayersTab(state, me, isHost);
    } else if (this.tab === 'rules') {
      this._bindRulesTab(state, isHost);
    } else {
      this._bindBoardTab(isHost);
    }
  }

  _buildRulesTabHtml(state, isHost) {
    const r = state.rules || state.boardConfig.rules || {};
    const dis = isHost ? '' : 'disabled';
    const toggles = [
      ['economicCrisis', '📉 Ekonomik Kriz & Ani Ölüm'],
      ['bluffEnabled', '🎭 Kira Blöfü Sistemi'],
      ['betrayalEnabled', '🐍 İhanet Sistemi'],
      ['treatiesEnabled', '📜 Gizli Anlaşmalar & Borç'],
      ['hostileTakeoverEnabled', '🏴 Zorla Mülk Ele Geçirme'],
      ['sealedAuctionEnabled', '🔒 Gizli İhale + Sahte Teklif'],
      ['companiesEnabled', '🏢 Ortak Şirket & Hisse'],
      ['bountiesEnabled', '🎯 Gizli Ödül Koyma'],
      ['altVictoryEnabled', '🏆 Alternatif Zafer Koşulları'],
    ];
    return `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="section-label">Hazır Oyun Modları</div>
        <div class="grid-2">
          ${Object.values(GAME_MODES).map((m) => `
            <button type="button" class="mode-card ${r.modeId === m.id ? 'selected' : ''}" data-mode="${m.id}" ${dis}>
              <div style="font-weight:900;font-size:0.95rem;">${m.emoji} ${esc(m.name)}</div>
              <div style="font-size:0.76rem;color:var(--text-muted);margin-top:3px;">${esc(m.description)}</div>
            </button>
          `).join('')}
        </div>
        <div class="grid-3">
          ${toggles.map(([key, label]) => `
            <label class="trade-pick-chip" style="justify-content:space-between;padding:8px 10px;">
              <span>${label}</span>
              <input type="checkbox" class="rule-toggle" data-key="${key}" ${r[key] !== false ? 'checked' : ''} ${dis} />
            </label>
          `).join('')}
        </div>
        <div class="grid-3">
          <label style="font-size:0.76rem;color:var(--text-muted);">Başlangıç (₺)<input id="rl-start" type="number" value="${r.startMoney ?? 1000}" min="500" max="10000" style="width:100%;margin-top:3px;" ${dis} /></label>
          <label style="font-size:0.76rem;color:var(--text-muted);">Kira Çarpanı<input id="rl-rent" type="number" step="0.1" value="${r.rentMultiplier ?? 1}" min="0.5" max="3" style="width:100%;margin-top:3px;" ${dis} /></label>
          <label style="font-size:0.76rem;color:var(--text-muted);">Maks. Tur (0=Sınırsız)<input id="rl-maxr" type="number" value="${r.maxRounds ?? 0}" min="0" max="100" style="width:100%;margin-top:3px;" ${dis} /></label>
        </div>
        ${isHost ? `<div style="display:flex;justify-content:flex-end;"><button id="btn-save-rules" class="btn btn-primary">💾 Kuralları Kaydet</button></div>` : ''}
      </div>
    `;
  }

  _bindRulesTab(state, isHost) {
    if (!isHost) return;
    this.rootEl.querySelectorAll('.mode-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = GAME_MODES[btn.dataset.mode];
        if (mode) this.cb.onUpdateRules?.({ modeId: mode.id, ...mode.rules });
      });
    });
    this.rootEl.querySelector('#btn-save-rules')?.addEventListener('click', () => {
      const next = { ...(state.rules || {}) };
      this.rootEl.querySelectorAll('.rule-toggle').forEach((inp) => {
        next[inp.dataset.key] = inp.checked;
      });
      next.startMoney = Number(this.rootEl.querySelector('#rl-start')?.value) || next.startMoney;
      next.rentMultiplier = Number(this.rootEl.querySelector('#rl-rent')?.value) || next.rentMultiplier;
      next.maxRounds = Number(this.rootEl.querySelector('#rl-maxr')?.value) || 0;
      this.cb.onUpdateRules?.(next);
    });
  }

  _buildPlayersTabHtml(state, me, isHost) {
    const playersHtml = state.players.map((p) => `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:rgba(255,255,255,0.05);border:1px solid ${p.id === me?.id ? 'rgba(245,158,11,0.55)' : 'rgba(255,255,255,0.08)'};">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <span class="player-swatch" style="background:${esc(p.color)};width:18px;height:18px;"></span>
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:0.92rem;display:flex;align-items:center;gap:6px;">
              <span>${esc(p.name)}</span>
              ${p.id === state.hostId ? '<span class="mini-tag gold">👑 Kurucu</span>' : ''}
              ${p.isBot ? '<span class="mini-tag buff">🤖 Bot</span>' : ''}
              ${p.id === me?.id ? '<span class="mini-tag">Sen</span>' : ''}
            </div>
            <div style="font-size:0.76rem;color:var(--text-muted);">
              Piyon: ${esc(PAWN_STYLES.find((s) => s.id === p.pawnStyle)?.label || p.pawnStyle)}
            </div>
          </div>
        </div>
        ${isHost && p.isBot ? `<button class="btn btn-sm btn-danger btn-rm-bot" data-bot-id="${esc(p.id)}">Çıkar</button>` : ''}
      </div>
    `).join('');

    return `
      <div class="grid-2">
        <div class="section-box">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <div class="section-label">Odadaki Oyuncular (${state.players.length}/${MAX_PLAYERS})</div>
            ${isHost && state.players.length < MAX_PLAYERS
              ? `<button id="btn-add-bot" class="btn btn-sm btn-cyan">+ Bot Ekle</button>`
              : ''
            }
          </div>
          <div style="display:flex;flex-direction:column;gap:7px;max-height:310px;overflow-y:auto;">
            ${playersHtml}
          </div>
        </div>

        <div class="section-box">
          <div class="section-label">Profilini Özelleştir</div>
          <div style="display:flex;gap:8px;">
            <input id="my-name-input" type="text" maxlength="18" value="${esc(me?.name || '')}" style="flex:1;" placeholder="İsmin" />
            <button id="btn-save-name" class="btn btn-sm btn-primary">Kaydet</button>
          </div>

          <div class="section-label" style="margin-top:6px;">Piyon Rengin</div>
          <div class="swatch-row">
            ${PLAYER_COLORS.map((hex) => `
              <button class="color-swatch ${me?.color === hex ? 'selected' : ''}" data-color="${hex}" style="background:${hex};" title="${hex}"></button>
            `).join('')}
          </div>

          <div class="section-label" style="margin-top:6px;">3D Piyon Modelin</div>
          <div class="swatch-row">
            ${PAWN_STYLES.map((s) => `
              <button class="pawn-chip ${me?.pawnStyle === s.id ? 'selected' : ''}" data-pawn="${s.id}">${esc(s.label)}</button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  _bindPlayersTab(state, me, isHost) {
    const addBotBtn = this.rootEl.querySelector('#btn-add-bot');
    if (addBotBtn) addBotBtn.addEventListener('click', () => this.cb.onAddBot());

    this.rootEl.querySelectorAll('.btn-rm-bot').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onRemoveBot(btn.dataset.botId));
    });

    const nameInput = this.rootEl.querySelector('#my-name-input');
    const saveNameBtn = this.rootEl.querySelector('#btn-save-name');
    if (saveNameBtn && nameInput) {
      saveNameBtn.addEventListener('click', () => {
        const n = nameInput.value.trim();
        if (n) {
          this._saveName(n);
          this.cb.onUpdatePlayer({ name: n });
        }
      });
    }

    this.rootEl.querySelectorAll('.color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onUpdatePlayer({ color: btn.dataset.color }));
    });

    this.rootEl.querySelectorAll('.pawn-chip').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onUpdatePlayer({ pawnStyle: btn.dataset.pawn }));
    });
  }

  _buildBoardTabHtml(isHost) {
    const cfg = this.draftBoard;
    const disabledAttr = isHost ? '' : 'disabled';

    const tilesHtml = cfg.tiles.map((t, idx) => {
      const groupColor = t.group && COLOR_GROUPS[t.group] ? COLOR_GROUPS[t.group].hex : '#64748b';
      const isProp = t.type === 'property';
      const canBuild = isProp && t.group !== 'transit';
      return `
        <div class="tile-edit-row" style="border-left-color:${groupColor};">
          <div class="tile-edit-row-top">
            <span style="font-size:0.72rem;color:var(--text-muted);width:22px;">#${idx}</span>
            <input type="text" class="tile-name-inp" data-idx="${idx}" value="${esc(t.name)}" maxlength="22" ${disabledAttr} />
          </div>
          ${isProp ? `
            <div class="tile-edit-nums">
              <label>Fiyat<input type="number" class="tile-price-inp" data-idx="${idx}" value="${t.price}" min="40" max="2000" ${disabledAttr} /></label>
              <label>Kira<input type="number" class="tile-rent-inp" data-idx="${idx}" value="${t.baseRent}" min="5" max="500" ${disabledAttr} /></label>
              ${canBuild
                ? `<label>Bina<input type="number" class="tile-build-inp" data-idx="${idx}" value="${t.buildCost}" min="20" max="1000" ${disabledAttr} /></label>`
                : `<label>Tür<input type="text" value="Ulaşım" disabled /></label>`
              }
            </div>
          ` : `<div style="font-size:0.72rem;color:var(--text-muted);padding-left:28px;">${esc(t.subtitle)} (${esc(t.type)})</div>`}
        </div>
      `;
    }).join('');

    return `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <span class="section-label">Hazır Şablon:</span>
            <button class="btn btn-sm preset-btn" data-preset="default" ${disabledAttr}>İstanbul × Bornova</button>
            <button class="btn btn-sm preset-btn" data-preset="istanbul" ${disabledAttr}>Klasik İstanbul</button>
            <button class="btn btn-sm preset-btn" data-preset="campus" ${disabledAttr}>Kampüs Kaosu</button>
          </div>
          <div style="display:flex;gap:6px;">
            <button id="btn-export-json" class="btn btn-sm">⬇️ JSON İndir</button>
            ${isHost ? `<button id="btn-import-json" class="btn btn-sm">⬆️ JSON Yükle</button><input id="import-json-file" type="file" accept=".json,application/json" style="display:none;" />` : ''}
          </div>
        </div>

        <div class="grid-3">
          <div class="section-box" style="padding:10px;">
            <div class="section-label">Tema & Para Birimi</div>
            <div style="display:flex;gap:6px;">
              <input id="cfg-theme" type="text" value="${esc(cfg.themeName)}" maxlength="36" placeholder="Tema adı" style="flex:1;min-width:0;" ${disabledAttr} />
              <input id="cfg-currency" type="text" value="${esc(cfg.currencySymbol)}" maxlength="6" placeholder="₺K" style="width:64px;" ${disabledAttr} />
            </div>
          </div>

          <div class="section-box" style="padding:10px;">
            <div class="section-label">Ekonomi (Başlangıç / Maaş)</div>
            <div style="display:flex;gap:6px;">
              <input id="cfg-start-money" type="number" value="${cfg.startMoney}" min="500" max="10000" style="width:50%;" ${disabledAttr} />
              <input id="cfg-pass-go" type="number" value="${cfg.passGoBonus}" min="50" max="2000" style="width:50%;" ${disabledAttr} />
            </div>
          </div>

          <div class="section-box" style="padding:10px;">
            <div class="section-label">Bina İsimleri (1-4. Seviye)</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
              ${cfg.buildingNames.map((bn, i) => `
                <input type="text" class="cfg-bname" data-bidx="${i}" value="${esc(bn)}" maxlength="18" style="padding:5px 7px;font-size:0.78rem;width:100%;min-width:0;" ${disabledAttr} />
              `).join('')}
            </div>
          </div>
        </div>

        <div class="customizer-grid">${tilesHtml}</div>

        ${isHost ? `
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button id="btn-apply-board" class="btn btn-primary">💾 Değişiklikleri Tahtaya Uygula</button>
          </div>
        ` : `<div style="font-size:0.8rem;color:var(--text-muted);text-align:right;">Sadece oda kurucusu tahtayı düzenleyebilir.</div>`}
      </div>
    `;
  }

  _bindBoardTab(isHost) {
    this.rootEl.querySelector('#btn-export-json').addEventListener('click', () => {
      const cfg = this._collectBoardDraft();
      const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kaospoly-tahta-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    if (!isHost) return;

    this.rootEl.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fn = PRESETS[btn.dataset.preset];
        if (fn) {
          this.draftBoard = fn();
          this.cb.onUpdateBoardConfig(this.draftBoard);
          this._renderRoomLobby(this.lastState, this.myId);
        }
      });
    });

    const importBtn = this.rootEl.querySelector('#btn-import-json');
    const importFile = this.rootEl.querySelector('#import-json-file');
    if (importBtn && importFile) {
      importBtn.addEventListener('click', () => importFile.click());
      importFile.addEventListener('change', async () => {
        const file = importFile.files?.[0];
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          this.draftBoard = parsed;
          this.cb.onUpdateBoardConfig(parsed);
        } catch (err) {
          alert('Geçersiz JSON dosyası: ' + err.message);
        }
      });
    }

    const applyBtn = this.rootEl.querySelector('#btn-apply-board');
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        const updated = this._collectBoardDraft();
        this.draftBoard = updated;
        this.cb.onUpdateBoardConfig(updated);
      });
    }
  }

  _collectBoardDraft() {
    const cfg = JSON.parse(JSON.stringify(this.draftBoard));
    const themeInp = this.rootEl.querySelector('#cfg-theme');
    const currInp = this.rootEl.querySelector('#cfg-currency');
    const startInp = this.rootEl.querySelector('#cfg-start-money');
    const goInp = this.rootEl.querySelector('#cfg-pass-go');

    if (themeInp) cfg.themeName = themeInp.value.trim() || cfg.themeName;
    if (currInp) cfg.currencySymbol = currInp.value.trim() || cfg.currencySymbol;
    if (startInp) cfg.startMoney = Number(startInp.value) || cfg.startMoney;
    if (goInp) cfg.passGoBonus = Number(goInp.value) || cfg.passGoBonus;

    this.rootEl.querySelectorAll('.cfg-bname').forEach((inp) => {
      const i = Number(inp.dataset.bidx);
      if (inp.value.trim()) cfg.buildingNames[i] = inp.value.trim();
    });

    this.rootEl.querySelectorAll('.tile-name-inp').forEach((inp) => {
      const i = Number(inp.dataset.idx);
      if (cfg.tiles[i] && inp.value.trim()) cfg.tiles[i].name = inp.value.trim();
    });
    this.rootEl.querySelectorAll('.tile-price-inp').forEach((inp) => {
      const i = Number(inp.dataset.idx);
      if (cfg.tiles[i]) cfg.tiles[i].price = Number(inp.value) || cfg.tiles[i].price;
    });
    this.rootEl.querySelectorAll('.tile-rent-inp').forEach((inp) => {
      const i = Number(inp.dataset.idx);
      if (cfg.tiles[i]) cfg.tiles[i].baseRent = Number(inp.value) || cfg.tiles[i].baseRent;
    });
    this.rootEl.querySelectorAll('.tile-build-inp').forEach((inp) => {
      const i = Number(inp.dataset.idx);
      if (cfg.tiles[i]) cfg.tiles[i].buildCost = Number(inp.value) || cfg.tiles[i].buildCost;
    });

    return cfg;
  }
}
