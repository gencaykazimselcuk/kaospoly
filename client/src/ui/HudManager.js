import { graphicsControl } from '../scene/BoardView.js';
import { PERK_BY_ID } from '../../../shared/cards.js';
import { PHASES } from '../../../shared/protocol.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class HudManager {
  constructor(rootEl, callbacks) {
    this.rootEl = rootEl;
    this.cb = callbacks;
    this.muted = false;
    this.autoCamera = true;
    this.logCollapsed = false;
    this.chatCollapsed = false;
    this.lastState = null;
    this._timerHandle = null;
  }

  _startTimerLoop() {
    if (this._timerHandle) return;
    this._timerHandle = setInterval(() => this._updateTimerDom(), 120);
  }

  _updateTimerDom() {
    const st = this.lastState;
    if (!st || st.phase === PHASES.LOBBY || st.phase === PHASES.GAME_OVER) return;
    const badge = this.rootEl.querySelector('#hud-turn-timer');
    const fill = this.rootEl.querySelector('#hud-turn-fill');
    if (!badge || !fill || !st.turnExpiresAt) return;

    const total = st.turnDurationMs || 25000;
    const remMs = Math.max(0, st.turnExpiresAt - Date.now());
    const remSec = Math.ceil(remMs / 1000);
    const pct = Math.max(0, Math.min(100, (remMs / total) * 100));

    badge.textContent = `⏱️ ${remSec}s`;
    fill.style.width = `${pct}%`;
    const urgent = remSec <= 7;
    badge.classList.toggle('urgent', urgent);
    fill.classList.toggle('urgent', urgent);
  }

  render(state, myId) {
    this.lastState = state;
    if (!state || state.phase === PHASES.LOBBY) {
      this.rootEl.innerHTML = '';
      return;
    }
    this._startTimerLoop();

    // Preserve chat input draft & focus if user is currently typing
    const prevInput = this.rootEl.querySelector('#hud-chat-input');
    const draftChat = prevInput ? prevInput.value : '';
    const hadChatFocus = prevInput && document.activeElement === prevInput;

    const cur = state.players[state.currentPlayerIndex];
    const me = state.players.find((p) => p.id === myId);
    const isMyTurn = Boolean(cur && cur.id === myId && !cur.bankrupt);
    const sym = state.boardConfig.currencySymbol;

    const crisisPillHtml = state.crisis && state.crisis.stage !== 'normal'
      ? `<span class="pill glass chaos-banner-pill" title="${esc(state.crisis.label)}">${state.crisis.suddenDeath ? '☠️' : '📉'} ${esc(state.crisis.label)}</span>`
      : '';

    const victoryThreatHtml = state.victoryThreat
      ? `<div class="victory-threat-bar">⚠️ ${esc(state.victoryThreat.playerName.toUpperCase())} ${esc(state.victoryThreat.label)} ZAFERİNE ÇOK YAKIN! 1 tur korursa kazanacak!</div>`
      : '';

    const pendingTreatiesCount = (state.treaties || []).filter((t) => t.status === 'pending' && t.toPlayerId === myId).length;

    const myOwnedProps = Object.entries(state.properties || {})
      .filter(([, prop]) => prop.ownerId === myId);
    const activeChaosHtml = (state.activeChaos || []).map((c) => `
      <span class="pill glass chaos-banner-pill" title="${esc(c.name)}">
        ${esc(c.emoji || '⚡')} ${esc(c.name)} (${c.turnsLeft}t)
      </span>
    `).join('');

    const tcActive = Boolean(state.taxCollector && (state.taxCollector.active ?? true));
    const tcPos = state.taxCollector?.tileId ?? state.taxCollector?.position;
    const taxmanHtml = tcActive
      ? `<span class="pill glass chaos-banner-pill">🕵️ Maliyeci #${tcPos} (${state.taxCollector.turnsLeft}t)</span>`
      : '';

    const rosterHtml = state.players.map((p, idx) => {
      const ownedProps = Object.entries(state.properties || {}).filter(([, pr]) => pr.ownerId === p.id);
      const propWealth = ownedProps.reduce((sum, [tid, pr]) => {
        const t = state.boardConfig.tiles[Number(tid)];
        return sum + (t ? (pr.mortgaged ? Math.floor(t.price * 0.5) : t.price) + pr.level * (t.buildCost || 0) : 0);
      }, 0);
      const netWorth = p.money + propWealth;
      const isActive = idx === state.currentPlayerIndex && state.phase !== PHASES.GAME_OVER;
      const tags = [];
      tags.push(`<span class="mini-tag" title="Sahip olunan mülk / Toplam servet">🏠 ${ownedProps.length} · 💎 ${netWorth}${esc(sym)}</span>`);
      if (p.jailTurns > 0) tags.push(`<span class="mini-tag warn">🔒 Karantina (${p.jailTurns})</span>`);
      if (p.debuffs?.crabWalkTurns > 0) tags.push(`<span class="mini-tag warn">🦀 Ters (${p.debuffs.crabWalkTurns})</span>`);
      if (p.debuffs?.heavyWeightTurns > 0) tags.push(`<span class="mini-tag warn">🏋️ Ağır (${p.debuffs.heavyWeightTurns})</span>`);
      if (p.buffs?.loadedDice) tags.push(`<span class="mini-tag gold">🎲 Torpil</span>`);
      if (p.buffs?.mafiaShield) tags.push(`<span class="mini-tag buff">🕶️ Kalkan</span>`);
      if (p.buffs?.haggler) tags.push(`<span class="mini-tag gold">🤝 -%25</span>`);
      if (p.buffs?.garnishedBy) tags.push(`<span class="mini-tag warn">💼 Hacizli</span>`);
      if (p.badges?.length) tags.push(`<span class="mini-tag nft">📉 ${esc(p.badges[0])}</span>`);
      const bountyAmt = (state.bounties || []).filter((b) => b.targetPlayerId === p.id).reduce((s, b) => s + b.amount, 0);
      if (bountyAmt > 0) tags.push(`<span class="mini-tag warn">🎯 Ödül: ${bountyAmt}${esc(sym)}</span>`);
      if (state.victoryThreat?.playerId === p.id) tags.push(`<span class="mini-tag gold">⚠️ ZAFERE YAKIN!</span>`);
      if (p.targetShieldTurns > 0) tags.push(`<span class="mini-tag buff">🛡️ Koruma</span>`);
      if (p.bankrupt) tags.push(`<span class="mini-tag warn">💀 İFLAS</span>`);
      if (!p.connected && !p.isBot) tags.push(`<span class="mini-tag warn">⚡ Kopuk</span>`);

      // Show ACTUAL perk cards of every player (including enemies!) so everyone can plan around them!
      const enemyPerksHtml = (p.perks || []).map((entry) => {
        const pid = typeof entry === 'string' ? entry : entry?.id;
        const card = PERK_BY_ID[pid] || entry;
        if (!card) return '';
        return `<span class="mini-tag buff" title="${esc(card.name)}: ${esc(card.shortDesc || '')}">${esc(card.emoji || '✨')} ${esc(card.name)}</span>`;
      }).join('');

      return `
        <div class="player-card glass ${isActive ? 'active-turn' : ''} ${p.bankrupt ? 'is-bankrupt' : ''}" data-player-pos="${p.position}">
          <div class="player-card-head">
            <div class="player-ident">
              <span class="player-swatch" style="background:${esc(p.color)};"></span>
              <span class="player-name">${esc(p.name)}${p.isBot ? ' 🤖' : ''}${p.id === myId ? ' (Sen)' : ''}</span>
            </div>
            <span class="player-cash ${p.money < 0 ? 'negative' : ''}">${p.money} ${esc(sym)}</span>
          </div>
          <div class="player-meta">${tags.join('')}${enemyPerksHtml}</div>
        </div>
      `;
    }).join('');

    const logHtml = (state.log || []).slice(-35).map((entry) => `
      <div class="log-item kind-${esc(entry.kind || 'info')}">
        ${entry.emoji ? `<span>${esc(entry.emoji)}</span> ` : ''}${esc(entry.text)}
      </div>
    `).join('');

    const chatHtml = (state.chatLog || []).slice(-30).map((msg) => `
      <div class="chat-msg">
        <strong style="color:${esc(msg.color || '#f8fafc')};">${esc(msg.playerName)}:</strong>
        ${esc(msg.text)}
      </div>
    `).join('') || `<div style="font-size:0.75rem;color:var(--text-muted);text-align:center;padding:12px 4px;">Henüz mesaj yok.</div>`;

    // Perk cards in my hand
    const perksHtml = (me && !me.bankrupt && me.perks?.length)
      ? `<div class="perk-hand">
          ${me.perks.map((perkEntry, i) => {
            const perkId = typeof perkEntry === 'string' ? perkEntry : perkEntry?.id;
            const card = PERK_BY_ID[perkId] || (typeof perkEntry === 'object' ? perkEntry : null);
            if (!card) return '';
            const isPassive = card.timing === 'passive';
            const canUseNow = !isPassive && isMyTurn &&
              (state.phase === PHASES.WAITING_ROLL || state.phase === PHASES.TURN_ACTIONS) &&
              !(card.timing === 'before_roll' && state.phase !== PHASES.WAITING_ROLL);
            const rarity = card.rarity || 'normal';
            return `
              <button class="perk-chip rarity-${esc(rarity)} ${isPassive ? 'passive' : ''}" data-perk-idx="${i}" data-perk-id="${esc(perkId)}"
                title="${esc(card.shortDesc)}" ${canUseNow ? '' : 'disabled'}>
                <span>${esc(card.emoji)}</span>
                <span>${esc(card.name)}</span>
                ${isPassive ? '<span style="font-size:0.68rem;opacity:0.8;">(Pasif)</span>' : ''}
              </button>
            `;
          }).join('')}
        </div>`
      : '';

    const canRoll = isMyTurn && (state.phase === PHASES.WAITING_ROLL || (state.phase === PHASES.TURN_ACTIONS && state.canRollAgain));
    const canPayBail = isMyTurn && state.phase === PHASES.WAITING_ROLL && me?.jailTurns > 0 && me.money >= state.boardConfig.jailBail;
    const canEndTurn = isMyTurn && state.phase === PHASES.TURN_ACTIONS && !state.canRollAgain && me.money >= 0;
    const inDebt = Boolean(me && !me.bankrupt && me.money < 0);
    const canTrade = Boolean(me && !me.bankrupt && state.phase !== PHASES.GAME_OVER && state.phase !== PHASES.AUCTION);

    const lastDiceHtml = state.lastDice
      ? `<span class="dice-badge" title="Son Zar">🎲 ${state.lastDice.d1} + ${state.lastDice.d2}${state.lastDice.direction === -1 ? ' 🦀' : ''}</span>`
      : '';

    const remSecInit = state.turnExpiresAt ? Math.max(0, Math.ceil((state.turnExpiresAt - Date.now()) / 1000)) : 25;

    this.rootEl.innerHTML = `
      ${victoryThreatHtml}
      <div class="top-bar">
        <div class="top-bar-group">
          <span class="pill glass brand-pill">KAOSPOLY</span>
          <button id="hud-room-code" class="pill glass room-code-pill" title="Davet linkini kopyala">
            Oda: <strong>${esc(state.roomCode)}</strong> 📋
          </button>
          <span class="pill glass pot-pill" title="Kaos Meydanı Potu">
            💰 Pot: <strong>${state.pot} ${esc(sym)}</strong>
          </span>
        </div>

        <div class="top-bar-group">
          ${cur ? `
            <span class="pill glass turn-pill ${isMyTurn ? 'is-mine' : ''}">
              <span class="turn-dot" style="background:${esc(cur.color)};color:${esc(cur.color)};"></span>
              <span>${isMyTurn ? '🎯 <strong>SENİN SIRAN!</strong>' : `Sıra: <strong>${esc(cur.name)}</strong>`}</span>
              <span style="color:var(--text-muted);font-size:0.78rem;">· Tur ${state.roundNumber}</span>
              ${!cur.isBot ? `<span id="hud-turn-timer" class="turn-timer-badge">⏱️ ${remSecInit}s</span>` : ''}
              <span class="turn-timer-track"><span id="hud-turn-fill" class="turn-timer-fill"></span></span>
            </span>
          ` : ''}
          ${crisisPillHtml}
          ${activeChaosHtml}
          ${taxmanHtml}
        </div>

        <div class="top-bar-group">
          ${graphicsControl()}
          <button id="hud-btn-autocam" class="btn btn-sm glass" title="Hamlelerde kamerayı otomatik odakla">${this.autoCamera ? '🎯 Oto-Kamera' : '✋ Serbest'}</button>
          <button id="hud-btn-cam" class="btn btn-icon glass" title="Kamerayı Sıfırla (R)">🎥</button>
          <button id="hud-btn-mute" class="btn btn-icon glass" title="Ses Aç/Kapat">${this.muted ? '🔇' : '🔊'}</button>
          <button id="hud-btn-help" class="btn btn-icon glass" title="Kurallar & Kartlar">❓</button>
        </div>
      </div>

      <div class="roster-panel">${rosterHtml}</div>

      <div class="right-panels">
        <div class="log-panel glass">
          <div class="log-header">
            <span>📜 Canlı Olaylar</span>
            <button id="hud-toggle-log" class="btn btn-sm" style="padding:2px 7px;">${this.logCollapsed ? 'Aç' : 'Gizle'}</button>
          </div>
          ${this.logCollapsed ? '' : `<div id="hud-log-list" class="log-list">${logHtml}</div>`}
        </div>

        <div class="chat-panel glass">
          <div class="log-header">
            <span>💬 Sohbet</span>
            <button id="hud-toggle-chat" class="btn btn-sm" style="padding:2px 7px;">${this.chatCollapsed ? 'Aç' : 'Gizle'}</button>
          </div>
          ${this.chatCollapsed ? '' : `
            <div id="hud-chat-list" class="chat-list">${chatHtml}</div>
            <form id="hud-chat-form" class="chat-form">
              <input id="hud-chat-input" type="text" maxlength="120" placeholder="Sohbete yaz..." value="${esc(draftChat)}" autocomplete="off" />
              <button type="submit" class="btn btn-sm btn-primary">➤</button>
            </form>
          `}
        </div>
      </div>

      <div class="bottom-dock-wrap">
        ${perksHtml}
        <div class="action-dock glass-strong ${isMyTurn ? 'my-turn-dock' : ''}">
          ${lastDiceHtml}
          ${canRoll ? `<button id="act-roll" class="btn btn-roll-hero">🎲 ${state.canRollAgain ? 'ÇİFT! TEKRAR ZAR AT' : 'ZAR AT'} <span class="kbd-hint">SPACE</span></button>` : ''}
          ${canPayBail ? `<button id="act-bail" class="btn btn-cyan">🔓 Kefaret (${state.boardConfig.jailBail}${esc(sym)})</button>` : ''}
          ${canEndTurn ? `<button id="act-end-turn" class="btn btn-emerald btn-lg">⏭️ ${state.autoEndAt ? 'Hemen Geç (Oto...)' : 'Turu Bitir'}</button>` : ''}
          ${inDebt ? `<span class="mini-tag warn" style="font-size:0.84rem;padding:6px 10px;">⚠️ Borçtasın! Mülkünü ipotek et veya iflas et.</span>` : ''}
          ${inDebt ? `<button id="act-bankrupt" class="btn btn-danger">💀 İflas Et</button>` : ''}
          ${canTrade ? `<button id="act-trade" class="btn btn-purple btn-sm">🤝 Takas</button>` : ''}
          ${canTrade && state.rules?.treatiesEnabled !== false ? `<button id="act-treaties" class="btn btn-sm">📜 Anlaşma${pendingTreatiesCount ? ` (${pendingTreatiesCount}!)` : ''}</button>` : ''}
          ${canTrade && state.rules?.companiesEnabled !== false ? `<button id="act-companies" class="btn btn-sm">🏢 Şirket</button>` : ''}
          ${canTrade && state.rules?.bountiesEnabled !== false ? `<button id="act-bounties" class="btn btn-sm btn-danger">🎯 Ödül</button>` : ''}
          ${myOwnedProps.length > 0 ? `<button id="act-my-props" class="btn btn-sm">🏙️ Mülkler (${myOwnedProps.length})</button>` : ''}
          ${!isMyTurn && state.phase !== PHASES.GAME_OVER && state.phase !== PHASES.AUCTION
            ? `<span style="font-size:0.86rem;color:var(--text-muted);padding:0 10px;">⏳ <strong style="color:${esc(cur?.color || '#fff')};">${esc(cur?.name || 'Rakip')}</strong> hamlesini yapıyor...</span>`
            : ''
          }
        </div>
      </div>
    `;

    const logList = this.rootEl.querySelector('#hud-log-list');
    if (logList) logList.scrollTop = logList.scrollHeight;
    const chatList = this.rootEl.querySelector('#hud-chat-list');
    if (chatList) chatList.scrollTop = chatList.scrollHeight;

    if (hadChatFocus) {
      const nextInput = this.rootEl.querySelector('#hud-chat-input');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(draftChat.length, draftChat.length);
      }
    }

    this._updateTimerDom();

    // Bind events
    this.rootEl.querySelector('#hud-room-code')?.addEventListener('click', () => this.cb.onCopyInvite(state.roomCode));
    this.rootEl.querySelector('#hud-btn-autocam')?.addEventListener('click', () => {
      this.autoCamera = !this.autoCamera;
      this.cb.onToggleAutoCamera?.(this.autoCamera);
      this.render(state, myId);
    });
    this.rootEl.querySelector('#hud-btn-cam')?.addEventListener('click', () => this.cb.onResetCamera());
    this.rootEl.querySelector('#hud-btn-mute')?.addEventListener('click', () => {
      this.muted = !this.muted;
      this.cb.onToggleMute(this.muted);
      this.render(state, myId);
    });
    this.rootEl.querySelector('#hud-btn-help')?.addEventListener('click', () => this.cb.onOpenHelp());
    this.rootEl.querySelector('#hud-toggle-log')?.addEventListener('click', () => {
      this.logCollapsed = !this.logCollapsed;
      this.render(state, myId);
    });
    this.rootEl.querySelector('#hud-toggle-chat')?.addEventListener('click', () => {
      this.chatCollapsed = !this.chatCollapsed;
      this.render(state, myId);
    });

    this.rootEl.querySelector('#act-roll')?.addEventListener('click', () => this.cb.onRollDice());
    this.rootEl.querySelector('#act-bail')?.addEventListener('click', () => this.cb.onPayBail());
    this.rootEl.querySelector('#act-end-turn')?.addEventListener('click', () => this.cb.onEndTurn());
    this.rootEl.querySelector('#act-bankrupt')?.addEventListener('click', () => this.cb.onDeclareBankruptcy());
    this.rootEl.querySelector('#act-trade')?.addEventListener('click', () => this.cb.onOpenTrade());
    this.rootEl.querySelector('#act-treaties')?.addEventListener('click', () => this.cb.onOpenTreaties?.());
    this.rootEl.querySelector('#act-companies')?.addEventListener('click', () => this.cb.onOpenCompanies?.());
    this.rootEl.querySelector('#act-bounties')?.addEventListener('click', () => this.cb.onOpenBounties?.());
    this.rootEl.querySelector('#act-my-props')?.addEventListener('click', () => this.cb.onOpenMyProps());

    this.rootEl.querySelectorAll('.player-card').forEach((el) => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => {
        const pos = Number(el.dataset.playerPos);
        if (Number.isFinite(pos)) this.cb.onFocusTile(pos);
      });
    });

    this.rootEl.querySelectorAll('.perk-chip:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onClickPerk(Number(btn.dataset.perkIdx), btn.dataset.perkId);
      });
    });

    const chatForm = this.rootEl.querySelector('#hud-chat-form');
    const chatInput = this.rootEl.querySelector('#hud-chat-input');
    if (chatForm && chatInput) {
      chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = chatInput.value.trim();
        if (text) {
          this.cb.onSendChat(text);
          chatInput.value = '';
        }
      });
    }
  }
}
