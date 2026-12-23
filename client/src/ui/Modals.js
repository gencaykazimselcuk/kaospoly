import { COLOR_GROUPS } from '../../../shared/boardConfig.js';
import { PERK_BY_ID, PERK_CARDS, PENALTY_CARDS, CHAOS_EVENTS } from '../../../shared/cards.js';
import { PHASES } from '../../../shared/protocol.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const RENT_MULTS = [1, 2.2, 4.2, 6.8, 10];

export class Modals {
  constructor(modalRoot, toastRoot, callbacks) {
    this.modalRoot = modalRoot;
    this.toastRoot = toastRoot;
    this.cb = callbacks;

    this.inspectedTileId = null;
    this.showTradeModal = false;
    this.showMyPropsModal = false;
    this.showHelpModal = false;
    this.perkTargeting = null; // { perkIndex, perkId, card, validTileIds, validPlayerIds }
    this.lastState = null;
    this.myId = null;
  }

  showTurnSplash(text = '🎯 SENİN SIRAN!') {
    const el = document.createElement('div');
    el.className = 'turn-splash';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2250);
  }

  showEmoteBurst({ playerName, color, emoji, text }) {
    const el = document.createElement('div');
    el.className = 'emote-burst';
    el.style.borderColor = color || '#f59e0b';
    el.innerHTML = `
      <span class="emote-burst-emoji">${esc(emoji)}</span>
      <div>
        <div style="font-size:0.75rem;color:${esc(color || '#fde68a')};font-weight:800;">${esc(playerName)}</div>
        <div style="font-size:1.05rem;font-weight:900;letter-spacing:0.03em;">${esc(text)}</div>
      </div>
    `;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3250);
  }

  showToast({ category = 'info', emoji = '✨', title = '', description = '', durationMs = 5200 }) {
    const el = document.createElement('div');
    el.className = `event-toast cat-${esc(category)}`;
    el.innerHTML = `
      <div class="toast-emoji">${esc(emoji)}</div>
      <div class="toast-body">
        <div class="toast-title">${esc(title)}</div>
        ${description ? `<div class="toast-desc">${esc(description)}</div>` : ''}
      </div>
    `;
    const remove = () => {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.addEventListener('click', remove);
    this.toastRoot.prepend(el);
    while (this.toastRoot.children.length > 3) {
      this.toastRoot.lastChild.remove();
    }
    setTimeout(remove, durationMs);
  }

  inspectTile(tileId) {
    if (this.perkTargeting && this.perkTargeting.validTileIds?.length) {
      if (this.perkTargeting.validTileIds.includes(tileId)) {
        const { perkIndex } = this.perkTargeting;
        this.cancelPerkTargeting();
        this.cb.onExecutePerk(perkIndex, { tileId });
        return;
      }
      this.showToast({ category: 'error', emoji: '⚠️', title: 'Geçersiz Kare', description: 'Parlayan karelerden birini seç!', durationMs: 2500 });
      return;
    }
    this.inspectedTileId = tileId;
    this.render(this.lastState, this.myId);
  }

  startPerkTargeting(perkIndex, perkId, state, myId) {
    const card = PERK_BY_ID[perkId];
    if (!card) return;
    if (card.targetType === 'none') {
      this.cb.onExecutePerk(perkIndex, null);
      return;
    }

    let validTileIds = [];
    let validPlayerIds = [];
    const props = state.properties || {};

    if (card.targetType === 'any_tile') {
      validTileIds = state.boardConfig.tiles.map((t) => t.id);
    } else if (card.targetType === 'opponent_property') {
      validTileIds = Object.entries(props)
        .filter(([, p]) => p.ownerId && p.ownerId !== myId)
        .map(([id]) => Number(id));
    } else if (card.targetType === 'own_property') {
      validTileIds = Object.entries(props)
        .filter(([, p]) => p.ownerId === myId && !p.mortgaged)
        .map(([id]) => Number(id));
    } else if (card.targetType === 'own_buildable_property') {
      validTileIds = Object.entries(props)
        .filter(([id, p]) => {
          const t = state.boardConfig.tiles[Number(id)];
          return p.ownerId === myId && !p.mortgaged && t?.group !== 'transit' && p.level < 4;
        })
        .map(([id]) => Number(id));
    } else if (card.targetType === 'opponent_player') {
      validPlayerIds = state.players.filter((p) => p.id !== myId && !p.bankrupt).map((p) => p.id);
    }

    if (card.targetType !== 'opponent_player' && validTileIds.length === 0) {
      this.showToast({ category: 'error', emoji: '⚠️', title: 'Uygun Hedef Yok', description: `${card.name} için şu an seçilebilir uygun bir kare bulunmuyor.` });
      return;
    }
    if (card.targetType === 'opponent_player' && validPlayerIds.length === 0) {
      this.showToast({ category: 'error', emoji: '⚠️', title: 'Hedef Rakip Yok', description: 'Aktif rakip bulunamadı.' });
      return;
    }

    this.perkTargeting = { perkIndex, perkId, card, validTileIds, validPlayerIds };
    this.cb.onHighlightTiles(validTileIds, '#38bdf8');
    this.render(state, myId);
  }

  cancelPerkTargeting() {
    this.perkTargeting = null;
    this.cb.onHighlightTiles([], '#38bdf8');
    if (this.lastState) this.render(this.lastState, this.myId);
  }

  openTrade() {
    this.showTradeModal = true;
    this.inspectedTileId = null;
    this.showMyPropsModal = false;
    this.render(this.lastState, this.myId, { force: true });
  }

  openMyProps() {
    this.showMyPropsModal = true;
    this.inspectedTileId = null;
    this.showTradeModal = false;
    this.render(this.lastState, this.myId, { force: true });
  }

  openHelp() {
    this.showHelpModal = true;
    this.render(this.lastState, this.myId, { force: true });
  }

  closeAll() {
    this.inspectedTileId = null;
    this.showTradeModal = false;
    this.showMyPropsModal = false;
    this.showHelpModal = false;
    this.render(this.lastState, this.myId, { force: true });
  }

  render(state, myId, { force = false } = {}) {
    this.lastState = state;
    this.myId = myId;
    if (!state || state.phase === PHASES.LOBBY) {
      return; // LobbyModal owns modalRoot during lobby
    }

    // Do NOT wipe an open interactive Trade or Help modal when background STATE_SYNC arrives
    // (e.g. chat messages, emotes, or other players' rolls) unless game ended or auction started!
    if (
      !force &&
      (this.showTradeModal || this.showHelpModal) &&
      state.phase !== PHASES.GAME_OVER &&
      state.phase !== PHASES.AUCTION
    ) {
      return;
    }

    const parts = [];

    // 1. Game Over Victory Modal
    if (state.phase === PHASES.GAME_OVER) {
      parts.push(this._buildGameOverHtml(state));
    }
    // 2. Live Auction Modal
    else if (state.phase === PHASES.AUCTION && state.auction) {
      parts.push(this._buildAuctionHtml(state, myId));
    }
    // 3. Buy Decision Floating Card (active player gets buttons; other players see live spectator card!)
    else if (state.phase === PHASES.BUY_DECISION && state.pendingBuy) {
      if (state.pendingBuy.playerId === myId) {
        parts.push(this._buildBuyDecisionHtml(state));
      } else {
        parts.push(this._buildSpectatorBuyHtml(state));
      }
    }
    // 3b. Business Tour Floating Build Card when landing on own buildable property!
    else if (state.phase === PHASES.TURN_ACTIONS && state.pendingBuild) {
      if (state.pendingBuild.playerId === myId) {
        parts.push(this._buildPendingBuildHtml(state));
      } else {
        parts.push(this._buildSpectatorBuildHtml(state));
      }
    }

    // 4. Incoming Trade Offer Banner (floating bottom-right/center)
    const incomingTrade = (state.pendingTrades || []).find((tr) => (tr.toPlayerId || tr.toId) === myId);
    if (incomingTrade && state.phase !== PHASES.GAME_OVER) {
      parts.push(this._buildIncomingTradeHtml(state, incomingTrade));
    }

    // 5. Perk Target Picker Banner
    if (this.perkTargeting) {
      parts.push(this._buildTargetBannerHtml(state));
    }

    // 6. On-demand overlays (Help, Trade Composer, My Properties, Tile Inspector)
    if (this.showHelpModal) {
      parts.push(this._buildHelpHtml(state));
    } else if (this.showTradeModal) {
      parts.push(this._buildTradeComposerHtml(state, myId));
    } else if (this.showMyPropsModal) {
      parts.push(this._buildMyPropsHtml(state, myId));
    } else if (this.inspectedTileId !== null) {
      parts.push(this._buildTileInspectorHtml(state, myId, this.inspectedTileId));
    }

    this.modalRoot.innerHTML = parts.join('');
    this._bindEvents(state, myId);
  }

  _buildBuyDecisionHtml(state) {
    const pb = state.pendingBuy;
    const tile = state.boardConfig.tiles[pb.tileId];
    const sym = state.boardConfig.currencySymbol;
    const bNames = state.boardConfig.buildingNames;
    const me = state.players.find((p) => p.id === pb.playerId);
    const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';
    const canAfford = (me?.money || 0) >= pb.discountedPrice;
    const hasDiscount = pb.discountedPrice < pb.price;

    return `
      <div class="modal-floating-bottom glass-strong" style="border-color:${groupColor};">
        <div class="deed-header" style="background:linear-gradient(135deg, ${groupColor}, rgba(15,23,42,0.88));">
          <div>
            <div style="font-size:0.72rem;opacity:0.85;text-transform:uppercase;letter-spacing:0.08em;">TAPU SÖZLÜĞÜ · #${pb.tileId}</div>
            <div style="font-size:1.3rem;font-weight:900;">${esc(tile.name)}</div>
            <div style="font-size:0.78rem;opacity:0.9;">${esc(tile.subtitle)}</div>
          </div>
          <div style="text-align:right;">
            ${hasDiscount ? `<div style="font-size:0.75rem;text-decoration:line-through;opacity:0.75;">${pb.price} ${esc(sym)}</div>` : ''}
            <div style="font-size:1.45rem;font-weight:900;color:#fef08a;">${pb.discountedPrice} ${esc(sym)}</div>
            ${hasDiscount ? `<div style="font-size:0.7rem;color:#7dd3fc;">🤝 -%25 İndirim</div>` : ''}
          </div>
        </div>
        ${tile.group !== 'transit' ? `
          <div class="deed-mini-rents">
            <div class="deed-rent-pill">Arsa<strong>${tile.baseRent}${esc(sym)}</strong></div>
            <div class="deed-rent-pill">${esc(bNames[0])}<strong>${Math.round(tile.baseRent * 2.2)}${esc(sym)}</strong></div>
            <div class="deed-rent-pill">${esc(bNames[1])}<strong>${Math.round(tile.baseRent * 4.2)}${esc(sym)}</strong></div>
            <div class="deed-rent-pill">${esc(bNames[3])}<strong>${Math.round(tile.baseRent * 10)}${esc(sym)}</strong></div>
          </div>
        ` : `<div style="font-size:0.8rem;color:var(--text-muted);text-align:center;">Ulaşım Kirası: 1→${tile.baseRent}${esc(sym)} · 2→${tile.baseRent * 2}${esc(sym)} · 3→${tile.baseRent * 4}${esc(sym)} · 4→${tile.baseRent * 8}${esc(sym)}</div>`}
        <div style="display:flex;gap:10px;margin-top:14px;">
          <button id="btn-buy-prop" class="btn btn-emerald btn-lg" style="flex:1.2;" ${canAfford ? '' : 'disabled'}>
            🏠 Satın Al (${pb.discountedPrice}${esc(sym)})
          </button>
          <button id="btn-decline-buy" class="btn btn-purple" style="flex:1;">
            🔨 Açık Artırma
          </button>
        </div>
      </div>
    `;
  }

  _buildSpectatorBuyHtml(state) {
    const pb = state.pendingBuy;
    const tile = state.boardConfig.tiles[pb.tileId];
    const actor = state.players.find((p) => p.id === pb.playerId);
    const sym = state.boardConfig.currencySymbol;
    const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';
    const hasDiscount = pb.discountedPrice < pb.price;

    return `
      <div class="modal-floating-bottom glass-strong" style="border-color:${esc(actor?.color || 'rgba(255,255,255,0.2)')};">
        <div class="prop-color-bar" style="background:${groupColor};"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:2px;">
              🤔 <strong style="color:${esc(actor?.color || '#fff')};">${esc(actor?.name || 'Oyuncu')}</strong> satın alma kararı veriyor...
            </div>
            <div style="font-size:1.15rem;font-weight:900;">#${pb.tileId} ${esc(tile.name)}</div>
          </div>
          <div style="text-align:right;">
            ${hasDiscount ? `<div style="font-size:0.72rem;text-decoration:line-through;color:var(--text-muted);">${pb.price} ${esc(sym)}</div>` : ''}
            <div style="font-size:1.2rem;font-weight:900;color:var(--accent-gold);">${pb.discountedPrice} ${esc(sym)}</div>
          </div>
        </div>
      </div>
    `;
  }

  _buildPendingBuildHtml(state) {
    const pb = state.pendingBuild;
    const tile = state.boardConfig.tiles[pb.tileId];
    const me = state.players.find((p) => p.id === pb.playerId);
    const sym = state.boardConfig.currencySymbol;
    const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';
    const canAfford = (me?.money || 0) >= pb.cost;

    return `
      <div class="modal-floating-bottom glass-strong" style="border-color:rgba(16,185,129,0.65);">
        <div class="prop-color-bar" style="background:${groupColor};"></div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <div style="font-size:0.78rem;color:#34d399;font-weight:800;">🏗️ KENDİ MÜLKÜNE İNDİN (Business Tour İnşa)</div>
            <div style="font-size:1.2rem;font-weight:900;margin-top:2px;">${esc(tile.name)}</div>
            <div style="font-size:0.82rem;color:var(--text-muted);">
              Seviye ${pb.currentLevel} → <strong>Seviye ${pb.nextLevel} (${esc(pb.nextBuildingName)})</strong> · Turda 1 kez
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:1.28rem;font-weight:900;color:var(--accent-gold);">${pb.cost} ${esc(sym)}</div>
          </div>
        </div>
        <div style="display:flex;gap:10px;margin-top:14px;">
          <button id="btn-quick-build" data-tid="${pb.tileId}" class="btn btn-emerald" style="flex:1;" ${canAfford ? '' : 'disabled'}>
            🏗️ ${esc(pb.nextBuildingName)} Dik (${pb.cost} ${esc(sym)})
          </button>
          <button id="btn-skip-build" class="btn" style="flex:0.7;">
            ⏭️ Geç
          </button>
        </div>
      </div>
    `;
  }

  _buildSpectatorBuildHtml(state) {
    const pb = state.pendingBuild;
    const tile = state.boardConfig.tiles[pb.tileId];
    const actor = state.players.find((p) => p.id === pb.playerId);
    const sym = state.boardConfig.currencySymbol;
    const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';

    return `
      <div class="modal-floating-bottom glass-strong" style="border-color:${esc(actor?.color || 'rgba(255,255,255,0.2)')};">
        <div class="prop-color-bar" style="background:${groupColor};"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:2px;">
              🏗️ <strong style="color:${esc(actor?.color || '#fff')};">${esc(actor?.name || 'Oyuncu')}</strong> kendi mülkünde inşaat düşünüyor...
            </div>
            <div style="font-size:1.1rem;font-weight:900;">${esc(tile.name)} → ${esc(pb.nextBuildingName)}</div>
          </div>
          <div style="font-size:1.15rem;font-weight:900;color:var(--accent-gold);">${pb.cost} ${esc(sym)}</div>
        </div>
      </div>
    `;
  }

  _buildAuctionHtml(state, myId) {
    const auc = state.auction;
    const tile = state.boardConfig.tiles[auc.tileId];
    const sym = state.boardConfig.currencySymbol;
    const me = state.players.find((p) => p.id === myId);
    const leader = state.players.find((p) => p.id === auc.highestBidderId);
    const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';
    const isPassed = (auc.passedIds || []).includes(myId) || me?.bankrupt;
    const isLeader = auc.highestBidderId === myId;
    const minNext = auc.highestBidderId ? auc.highestBid + 10 : auc.highestBid;

    return `
      <div class="modal-backdrop">
        <div class="modal-card narrow glass-strong">
          <div class="prop-color-bar" style="background:${groupColor};margin-bottom:0;"></div>
          <div class="modal-title">
            <span>🔨 CANLI AÇIK ARTIRMA</span>
            <span class="mini-tag gold">${esc(tile.name)}</span>
          </div>

          <div class="section-box" style="align-items:center;text-align:center;">
            <div class="section-label">En Yüksek Teklif</div>
            <div style="font-size:2.2rem;font-weight:900;color:var(--accent-gold);">${auc.highestBid} ${esc(sym)}</div>
            <div style="font-size:0.88rem;color:var(--text-muted);">
              ${leader ? `Lider: <strong style="color:${esc(leader.color)};">${esc(leader.name)}</strong>` : 'Henüz teklif veren yok (Açılış fiyatı)'}
            </div>
            <div style="font-size:0.78rem;color:var(--text-muted);">
              Kalan katılımcı: ${auc.activeIds.length} kişi · Liste Fiyatı: ${tile.price} ${esc(sym)}
            </div>
          </div>

          ${!isPassed ? `
            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">
              ${[0, 15, 40, 100].map((inc) => {
                const amt = minNext + inc;
                const canAfford = (me?.money || 0) >= amt && !isLeader;
                return `<button class="btn btn-emerald btn-auc-bid" data-amt="${amt}" ${canAfford ? '' : 'disabled'}>${amt} ${esc(sym)}</button>`;
              }).join('')}
            </div>
            <button id="btn-auc-pass" class="btn btn-danger" style="width:100%;" ${isLeader ? 'disabled' : ''}>
              ${isLeader ? '👑 Şu an en yüksek teklif sende!' : '🏳️ Çekil (Pas)'}
            </button>
          ` : `<div style="text-align:center;color:var(--text-muted);font-size:0.9rem;">Açık artırmadan çekildin. Sonuç bekleniyor...</div>`}
        </div>
      </div>
    `;
  }

  _buildTargetBannerHtml(state) {
    const { card, validTileIds, validPlayerIds } = this.perkTargeting;
    let quickButtons = '';
    if (card.targetType === 'opponent_player') {
      quickButtons = validPlayerIds.map((pid) => {
        const p = state.players.find((pl) => pl.id === pid);
        if (!p) return '';
        return `<button class="btn btn-sm btn-pick-player" data-pid="${esc(pid)}" style="border-color:${esc(p.color)};">🎯 ${esc(p.name)}</button>`;
      }).join('');
    } else {
      quickButtons = validTileIds.slice(0, 16).map((tid) => {
        const t = state.boardConfig.tiles[tid];
        return `<button class="btn btn-sm btn-pick-tile" data-tid="${tid}">#${tid} ${esc(t.name)}</button>`;
      }).join('');
    }

    return `
      <div class="target-banner glass-strong">
        <div style="display:flex;align-items:center;gap:10px;width:100%;justify-content:space-between;">
          <div>
            <strong>${esc(card.emoji)} ${esc(card.name)}</strong>
            <span style="font-size:0.84rem;color:var(--text-muted);margin-left:6px;">
              ${card.targetType === 'opponent_player' ? 'Hedef oyuncuyu seç:' : 'Parlayan 3D kareye tıkla veya aşağıdan seç:'}
            </span>
          </div>
          <button id="btn-cancel-target" class="btn btn-sm btn-danger">İptal</button>
        </div>
        <div class="target-quick-list">${quickButtons}</div>
      </div>
    `;
  }

  _buildTileInspectorHtml(state, myId, tileId) {
    const tile = state.boardConfig.tiles[tileId];
    if (!tile) return '';
    const prop = state.properties?.[tileId];
    const owner = prop?.ownerId ? state.players.find((p) => p.id === prop.ownerId) : null;
    const sym = state.boardConfig.currencySymbol;
    const cur = state.players[state.currentPlayerIndex];
    const isMyTurn = cur?.id === myId;
    const isOwner = owner?.id === myId;
    const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';
    const bNames = state.boardConfig.buildingNames;

    const onThisTile = cur?.position === tileId;
    const canBuild = isOwner && isMyTurn && onThisTile && !state.builtThisTurn && !prop.mortgaged && prop.level < 4 && (cur?.money || 0) >= tile.buildCost;
    const canSell = isOwner && isMyTurn && prop.level > 0;
    const canMortgage = isOwner && isMyTurn && prop.level === 0;

    return `
      <div class="modal-backdrop modal-dismiss">
        <div class="modal-card narrow glass-strong">
          <div class="prop-color-bar" style="background:${groupColor};margin-bottom:0;"></div>
          <div class="modal-title">
            <span>#${tileId} ${esc(tile.name)}</span>
            <button class="btn btn-sm btn-close-modal">✕</button>
          </div>
          <div style="font-size:0.86rem;color:var(--text-muted);">${esc(tile.subtitle)}</div>

          ${tile.type === 'property' ? `
            <div class="section-box">
              <div style="display:flex;justify-content:space-between;font-size:0.88rem;">
                <span>Sahip:</span>
                <strong>${owner ? `<span style="color:${esc(owner.color)};">${esc(owner.name)}</span>` : 'Sahipsiz'}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:0.88rem;">
                <span>Fiyat:</span>
                <strong>${tile.price} ${esc(sym)}</strong>
              </div>
              ${prop?.sealedTurns > 0 ? `<div class="mini-tag warn">🚫 MÜHÜRLÜ (${prop.sealedTurns} tur kira yok)</div>` : ''}
              ${prop?.festivalTurns > 0 ? `<div class="mini-tag gold">🎉 TURİST AKINI (${prop.festivalTurns} tur +%50 kira)</div>` : ''}
              ${prop?.wiretapOwnerId ? `<div class="mini-tag buff">⚡ Kaçak Elektrik Hattı Aktif!</div>` : ''}
              ${prop?.mortgaged ? `<div class="mini-tag warn">🏦 İPOTEKLİ (Kira alınmaz)</div>` : ''}
            </div>

            ${tile.group !== 'transit' ? `
              <table class="rent-table">
                <tr class="${prop?.level === 0 ? 'current-level' : ''}"><td>Arsa (Tam set 1.5x)</td><td>${tile.baseRent} ${esc(sym)}</td></tr>
                ${bNames.map((bn, idx) => `
                  <tr class="${prop?.level === idx + 1 ? 'current-level' : ''}">
                    <td>Lv.${idx + 1} ${esc(bn)}</td>
                    <td>${Math.round(tile.baseRent * RENT_MULTS[idx + 1])} ${esc(sym)}</td>
                  </tr>
                `).join('')}
              </table>
            ` : `
              <table class="rent-table">
                <tr><td>1 Durak</td><td>${tile.baseRent} ${esc(sym)}</td></tr>
                <tr><td>2 Durak</td><td>${tile.baseRent * 2} ${esc(sym)}</td></tr>
                <tr><td>3 Durak</td><td>${tile.baseRent * 4} ${esc(sym)}</td></tr>
                <tr><td>4 Durak</td><td>${tile.baseRent * 8} ${esc(sym)}</td></tr>
              </table>
            `}

            ${isOwner ? `
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${tile.group !== 'transit' ? `
                  <button id="btn-prop-build" class="btn btn-emerald" style="flex:1;" ${canBuild ? '' : 'disabled'} title="${onThisTile ? '' : 'Business Tour kuralı: Sadece bu karenin üzerindeyken turda 1 kez inşa edebilirsin!'}">
                    🏗️ İnşa Et (${tile.buildCost} ${esc(sym)})
                  </button>
                  <button id="btn-prop-sell" class="btn btn-sm" ${canSell ? '' : 'disabled'}>
                    🔨 Bina Sat (+${Math.floor(tile.buildCost * 0.5)})
                  </button>
                ` : ''}
                <button id="btn-prop-mortgage" class="btn btn-sm ${prop.mortgaged ? 'btn-cyan' : 'btn-danger'}" ${canMortgage ? '' : 'disabled'}>
                  ${prop.mortgaged ? `🏦 İpoteği Kaldır (-${Math.ceil(tile.price * 0.55)})` : `🏦 İpotek Et (+${Math.floor(tile.price * 0.5)})`}
                </button>
              </div>
              ${tile.group !== 'transit' && !onThisTile ? `<div style="font-size:0.75rem;color:var(--text-muted);">İpucu: İnşa etmek için kendi mülkünün üzerine gel (turda 1 kez, tek tek) veya <strong>🏗️ Beleş Müteahhit</strong> kartı kullan.</div>` : ''}
            ` : ''}
          ` : `
            <div class="section-box" style="font-size:0.9rem;">
              Bu özel bir aksiyon karesidir. Üzerine basan oyuncu otomatik olarak kare olayını tetikler!
            </div>
          `}
        </div>
      </div>
    `;
  }

  _buildMyPropsHtml(state, myId) {
    const sym = state.boardConfig.currencySymbol;
    const bNames = state.boardConfig.buildingNames;
    const owned = Object.entries(state.properties || {})
      .filter(([, p]) => p.ownerId === myId)
      .map(([id, p]) => ({ id: Number(id), prop: p, tile: state.boardConfig.tiles[Number(id)] }));

    return `
      <div class="modal-backdrop modal-dismiss">
        <div class="modal-card glass-strong">
          <div class="modal-title">
            <span>🏙️ Mülklerim (${owned.length})</span>
            <button class="btn btn-sm btn-close-modal">✕</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;">
            ${owned.map(({ id, prop, tile }) => {
              const col = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';
              return `
                <div class="section-box btn-open-tile" data-tid="${id}" style="cursor:pointer;border-left:4px solid ${col};gap:5px;">
                  <div style="font-weight:800;">${esc(tile.name)}</div>
                  <div style="font-size:0.78rem;color:var(--text-muted);">
                    ${prop.level > 0 ? `Seviye ${prop.level} (${esc(bNames[prop.level - 1])})` : 'Boş Arsa'} · Değer: ${tile.price} ${esc(sym)}
                  </div>
                  <div style="display:flex;gap:4px;flex-wrap:wrap;">
                    ${prop.mortgaged ? '<span class="mini-tag warn">İpotekli</span>' : ''}
                    ${prop.sealedTurns > 0 ? '<span class="mini-tag warn">Mühürlü</span>' : ''}
                    ${prop.festivalTurns > 0 ? '<span class="mini-tag gold">Festival</span>' : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  _buildTradeComposerHtml(state, myId) {
    const me = state.players.find((p) => p.id === myId);
    const others = state.players.filter((p) => p.id !== myId && !p.bankrupt);
    const sym = state.boardConfig.currencySymbol;
    const myUnbuilt = Object.entries(state.properties || {})
      .filter(([, p]) => p.ownerId === myId && p.level === 0)
      .map(([id]) => state.boardConfig.tiles[Number(id)]);

    return `
      <div class="modal-backdrop modal-dismiss">
        <div class="modal-card wide glass-strong" style="width:min(820px,100%);">
          <div class="modal-title">
            <span style="display:flex;align-items:center;gap:10px;">
              <span>🤝 TAKAS MASASI</span>
              <span class="mini-tag buff">Nakit + Arsa + Kart</span>
            </span>
            <button class="btn btn-sm btn-close-modal">✕</button>
          </div>

          <div style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,0.04);padding:10px 14px;border-radius:12px;">
            <span class="section-label">Takas Ortağı:</span>
            <select id="trade-partner" style="flex:1;font-weight:700;">
              ${others.map((o) => `<option value="${esc(o.id)}">${esc(o.name)} (${o.money} ${esc(sym)})</option>`).join('')}
            </select>
          </div>

          <div class="trade-layout">
            <div class="trade-col" style="border-color:${esc(me?.color || 'rgba(255,255,255,0.16)')};">
              <div class="trade-col-head">
                <span style="color:${esc(me?.color || '#fff')};">● ${esc(me?.name || 'Sen')} (Vereceğin)</span>
                <span style="font-size:0.8rem;color:#4ade80;">${me?.money || 0} ${esc(sym)}</span>
              </div>
              <div>
                <div class="section-label" style="margin-bottom:4px;">Nakit Teklifi (${esc(sym)})</div>
                <input id="trade-offer-money" type="number" min="0" max="${Math.max(0, me?.money || 0)}" value="0" style="width:100%;font-weight:800;" />
                <div class="trade-quick-cash">
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-offer-money" data-add="50">+50</button>
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-offer-money" data-add="100">+100</button>
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-offer-money" data-add="250">+250</button>
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-offer-money" data-add="0">0</button>
                </div>
              </div>
              <div>
                <div class="section-label" style="margin-bottom:5px;">Binasız Mülklerin</div>
                <div class="trade-chip-grid">
                  ${myUnbuilt.length
                    ? myUnbuilt.map((t) => {
                        const col = t.group && COLOR_GROUPS[t.group] ? COLOR_GROUPS[t.group].hex : '#64748b';
                        return `<label class="trade-pick-chip" style="border-left:4px solid ${col};"><input type="checkbox" class="tr-off-tile" value="${t.id}" /> ${esc(t.name)} <span style="opacity:0.65;">${t.price}${esc(sym)}</span></label>`;
                      }).join('')
                    : '<span style="font-size:0.78rem;color:var(--text-muted);">Uygun mülk yok</span>'}
                </div>
              </div>
              <div>
                <div class="section-label" style="margin-bottom:5px;">Avantaj Kartların</div>
                <div class="trade-chip-grid">
                  ${(me?.perks || []).length
                    ? me.perks.map((perkEntry, idx) => {
                        const pid = typeof perkEntry === 'string' ? perkEntry : perkEntry?.id;
                        const c = PERK_BY_ID[pid] || perkEntry;
                        return `<label class="trade-pick-chip"><input type="checkbox" class="tr-off-perk" value="${idx}" /> ${esc(c?.emoji || '')} ${esc(c?.name || pid)}</label>`;
                      }).join('')
                    : '<span style="font-size:0.78rem;color:var(--text-muted);">Kart yok</span>'}
                </div>
              </div>
            </div>

            <div class="trade-swap-divider">⇄</div>

            <div class="trade-col" style="border-color:rgba(56,189,248,0.45);">
              <div class="trade-col-head">
                <span id="trade-partner-title">● Rakip (İstediğin)</span>
                <span id="trade-partner-cash" style="font-size:0.8rem;color:#4ade80;"></span>
              </div>
              <div>
                <div class="section-label" style="margin-bottom:4px;">İstediğin Nakit (${esc(sym)})</div>
                <input id="trade-req-money" type="number" min="0" value="0" style="width:100%;font-weight:800;" />
                <div class="trade-quick-cash">
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-req-money" data-add="50">+50</button>
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-req-money" data-add="100">+100</button>
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-req-money" data-add="250">+250</button>
                  <button type="button" class="btn btn-sm tr-add-cash" data-target="trade-req-money" data-add="0">0</button>
                </div>
              </div>
              <div>
                <div class="section-label" style="margin-bottom:5px;">Rakip Mülkleri</div>
                <div id="trade-partner-props" class="trade-chip-grid"></div>
              </div>
              <div>
                <div class="section-label" style="margin-bottom:5px;">Rakip Kartları</div>
                <div id="trade-partner-perks" class="trade-chip-grid"></div>
              </div>
            </div>
          </div>

          <button id="btn-send-trade" class="btn btn-primary btn-lg" style="width:100%;">📨 Takas Teklifini Gönder</button>
        </div>
      </div>
    `;
  }

  _buildIncomingTradeHtml(state, tr) {
    const fromId = tr.fromPlayerId || tr.fromId;
    const from = state.players.find((p) => p.id === fromId);
    const sym = state.boardConfig.currencySymbol;
    const fmtSide = (money, tiles, perks) => {
      const list = [];
      if (money > 0) list.push(`💵 ${money} ${sym}`);
      (tiles || []).forEach((tid) => list.push(`🏠 ${state.boardConfig.tiles[tid]?.name || '#' + tid}`));
      (perks || []).forEach((pid) => {
        const id = typeof pid === 'string' ? pid : pid?.id;
        list.push(`✨ ${PERK_BY_ID[id]?.name || id}`);
      });
      return list.length ? list.join(', ') : 'Hiçbir şey';
    };

    return `
      <div class="modal-floating-bottom glass-strong" style="bottom:150px;border-color:var(--accent-cyan);">
        <div style="font-weight:900;margin-bottom:6px;">🤝 ${esc(from?.name || 'Oyuncu')} sana takas teklif etti!</div>
        <div style="font-size:0.84rem;display:flex;flex-direction:column;gap:4px;margin-bottom:12px;">
          <div><strong style="color:#4ade80;">Alacağın:</strong> ${esc(fmtSide(tr.offerMoney, tr.offerTiles, tr.offerPerkIds || tr.offerPerks))}</div>
          <div><strong style="color:#fb7185;">Vereceğin:</strong> ${esc(fmtSide(tr.requestMoney, tr.requestTiles, tr.requestPerkIds || tr.requestPerks))}</div>
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-emerald btn-trade-resp" data-tid="${esc(tr.id)}" data-accept="1" style="flex:1;">✅ Kabul Et</button>
          <button class="btn btn-danger btn-trade-resp" data-tid="${esc(tr.id)}" data-accept="0" style="flex:1;">❌ Reddet</button>
        </div>
      </div>
    `;
  }

  _buildHelpHtml() {
    return `
      <div class="modal-backdrop modal-dismiss">
        <div class="modal-card wide glass-strong">
          <div class="modal-title">
            <span>📖 KaosPoly Rehberi — Ödüller, Absürt Cezalar & Kaos</span>
            <button class="btn btn-sm btn-close-modal">✕</button>
          </div>
          <div class="grid-3">
            <div class="section-box">
              <div class="section-label" style="color:#38bdf8;">✨ Ödül / Avantaj Kartları (Max 2)</div>
              ${PERK_CARDS.map((c) => `<div style="font-size:0.78rem;"><strong>${c.emoji} ${esc(c.name)}:</strong> ${esc(c.shortDesc)}</div>`).join('')}
            </div>
            <div class="section-box">
              <div class="section-label" style="color:#fb7185;">💀 Absürt Cezalar</div>
              ${PENALTY_CARDS.map((c) => `<div style="font-size:0.78rem;"><strong>${c.emoji} ${esc(c.name)}:</strong> ${esc(c.shortDesc)}</div>`).join('')}
            </div>
            <div class="section-box">
              <div class="section-label" style="color:#c084fc;">🌀 Grup Kaos Olayları</div>
              ${CHAOS_EVENTS.map((c) => `<div style="font-size:0.78rem;"><strong>${c.emoji} ${esc(c.name)}:</strong> ${esc(c.shortDesc)}</div>`).join('')}
              <div style="margin-top:8px;font-size:0.74rem;color:var(--text-muted);border-top:1px solid var(--glass-border);padding-top:8px;">
                3D Varlıklar: Patch.gg (CC0 — Poly Haven & Kenney). Kamera: Sol tık döndür, sağ tık kaydır, tekerlek yakınlaştır.
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  _buildGameOverHtml(state) {
    const winner = state.players.find((p) => p.id === state.winnerId);
    const sym = state.boardConfig.currencySymbol;
    const ranked = [...state.players].sort((a, b) => (a.bankrupt ? 1 : 0) - (b.bankrupt ? 1 : 0) || b.money - a.money);

    return `
      <div class="modal-backdrop">
        <div class="modal-card narrow glass-strong" style="text-align:center;">
          <div style="font-size:3rem;">🏆</div>
          <div class="hero-title" style="font-size:2rem;">${esc(winner?.name || 'Kazanan')} KAZANDI!</div>
          <p class="hero-sub">Kaos Şehri'nin yeni patronu belli oldu.</p>
          <div class="section-box" style="text-align:left;">
            ${ranked.map((p, idx) => `
              <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
                <span><strong>#${idx + 1}</strong> <span style="color:${esc(p.color)};">●</span> ${esc(p.name)}</span>
                <span>${p.bankrupt ? '💀 İflas' : `${p.money} ${esc(sym)}`}</span>
              </div>
            `).join('')}
          </div>
          <button id="btn-new-session" class="btn btn-primary btn-lg" style="width:100%;">🔄 Yeni Oyun / Lobiye Dön</button>
        </div>
      </div>
    `;
  }

  _bindEvents(state, myId) {
    // Backdrop dismiss
    this.modalRoot.querySelectorAll('.modal-dismiss').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target === el) this.closeAll();
      });
    });
    this.modalRoot.querySelectorAll('.btn-close-modal').forEach((btn) => {
      btn.addEventListener('click', () => this.closeAll());
    });

    // Buy decision
    this.modalRoot.querySelector('#btn-buy-prop')?.addEventListener('click', () => this.cb.onBuyProperty());
    this.modalRoot.querySelector('#btn-decline-buy')?.addEventListener('click', () => this.cb.onDeclineBuy());

    // Business Tour quick build card
    this.modalRoot.querySelector('#btn-quick-build')?.addEventListener('click', (e) => {
      const tid = Number(e.currentTarget.dataset.tid);
      this.cb.onBuildHouse(tid);
    });
    this.modalRoot.querySelector('#btn-skip-build')?.addEventListener('click', () => this.cb.onEndTurn());

    // Auction
    this.modalRoot.querySelectorAll('.btn-auc-bid').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onAuctionBid(Number(btn.dataset.amt)));
    });
    this.modalRoot.querySelector('#btn-auc-pass')?.addEventListener('click', () => this.cb.onAuctionPass());

    // Target picker
    this.modalRoot.querySelector('#btn-cancel-target')?.addEventListener('click', () => this.cancelPerkTargeting());
    this.modalRoot.querySelectorAll('.btn-pick-tile').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number(btn.dataset.tid);
        const { perkIndex } = this.perkTargeting;
        this.cancelPerkTargeting();
        this.cb.onExecutePerk(perkIndex, { tileId: tid });
      });
    });
    this.modalRoot.querySelectorAll('.btn-pick-player').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.pid;
        const { perkIndex } = this.perkTargeting;
        this.cancelPerkTargeting();
        this.cb.onExecutePerk(perkIndex, { playerId: pid });
      });
    });

    // Property actions
    this.modalRoot.querySelector('#btn-prop-build')?.addEventListener('click', () => this.cb.onBuildHouse(this.inspectedTileId));
    this.modalRoot.querySelector('#btn-prop-sell')?.addEventListener('click', () => this.cb.onSellHouse(this.inspectedTileId));
    this.modalRoot.querySelector('#btn-prop-mortgage')?.addEventListener('click', () => this.cb.onToggleMortgage(this.inspectedTileId));

    // My props list click
    this.modalRoot.querySelectorAll('.btn-open-tile').forEach((el) => {
      el.addEventListener('click', () => {
        this.showMyPropsModal = false;
        this.inspectedTileId = Number(el.dataset.tid);
        this.render(state, myId);
      });
    });

    // Incoming trade response
    this.modalRoot.querySelectorAll('.btn-trade-resp').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onRespondTrade(btn.dataset.tid, btn.dataset.accept === '1');
      });
    });

    // Trade composer dynamic partner refresh + quick cash buttons
    this.modalRoot.querySelectorAll('.tr-add-cash').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = this.modalRoot.querySelector(`#${btn.dataset.target}`);
        if (!inp) return;
        const add = Number(btn.dataset.add);
        inp.value = add === 0 ? 0 : Math.max(0, (Number(inp.value) || 0) + add);
      });
    });

    const partnerSel = this.modalRoot.querySelector('#trade-partner');
    if (partnerSel) {
      const sym = state.boardConfig.currencySymbol;
      const populatePartner = () => {
        const partnerId = partnerSel.value;
        const partner = state.players.find((p) => p.id === partnerId);
        const pTitle = this.modalRoot.querySelector('#trade-partner-title');
        const pCash = this.modalRoot.querySelector('#trade-partner-cash');
        if (pTitle && partner) {
          pTitle.innerHTML = `<span style="color:${esc(partner.color)};">● ${esc(partner.name)}</span> (İstediğin)`;
        }
        if (pCash && partner) {
          pCash.textContent = `${partner.money} ${sym}`;
        }
        const pProps = Object.entries(state.properties || {})
          .filter(([, p]) => p.ownerId === partnerId && p.level === 0)
          .map(([id]) => state.boardConfig.tiles[Number(id)]);
        const propsBox = this.modalRoot.querySelector('#trade-partner-props');
        const perksBox = this.modalRoot.querySelector('#trade-partner-perks');
        if (propsBox) {
          propsBox.innerHTML = pProps.length
            ? pProps.map((t) => {
                const col = t.group && COLOR_GROUPS[t.group] ? COLOR_GROUPS[t.group].hex : '#64748b';
                return `<label class="trade-pick-chip" style="border-left:4px solid ${col};"><input type="checkbox" class="tr-req-tile" value="${t.id}" /> ${esc(t.name)} <span style="opacity:0.65;">${t.price}${esc(sym)}</span></label>`;
              }).join('')
            : '<span style="font-size:0.78rem;color:var(--text-muted);">Uygun mülk yok</span>';
        }
        if (perksBox) {
          perksBox.innerHTML = (partner?.perks || []).length
            ? partner.perks.map((perkEntry, idx) => {
                const pid = typeof perkEntry === 'string' ? perkEntry : perkEntry?.id;
                const c = PERK_BY_ID[pid] || perkEntry;
                return `<label class="trade-pick-chip"><input type="checkbox" class="tr-req-perk" value="${idx}" /> ${esc(c?.emoji || '')} ${esc(c?.name || pid)}</label>`;
              }).join('')
            : '<span style="font-size:0.78rem;color:var(--text-muted);">Kart yok</span>';
        }
      };
      populatePartner();
      partnerSel.addEventListener('change', populatePartner);

      this.modalRoot.querySelector('#btn-send-trade')?.addEventListener('click', () => {
        const toPlayerId = partnerSel.value;
        const offerMoney = Math.max(0, Number(this.modalRoot.querySelector('#trade-offer-money')?.value) || 0);
        const requestMoney = Math.max(0, Number(this.modalRoot.querySelector('#trade-req-money')?.value) || 0);
        const offerTiles = [...this.modalRoot.querySelectorAll('.tr-off-tile:checked')].map((i) => Number(i.value));
        const requestTiles = [...this.modalRoot.querySelectorAll('.tr-req-tile:checked')].map((i) => Number(i.value));
        const offerPerkIndices = [...this.modalRoot.querySelectorAll('.tr-off-perk:checked')].map((i) => Number(i.value));
        const requestPerkIndices = [...this.modalRoot.querySelectorAll('.tr-req-perk:checked')].map((i) => Number(i.value));
        this.cb.onProposeTrade({ toPlayerId, offerMoney, requestMoney, offerTiles, requestTiles, offerPerkIndices, requestPerkIndices });
        this.showTradeModal = false;
        this.render(state, myId);
      });
    }

    // Game over reset
    this.modalRoot.querySelector('#btn-new-session')?.addEventListener('click', () => this.cb.onLeaveRoom());
  }
}
