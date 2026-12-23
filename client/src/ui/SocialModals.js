// KAOSPOLY 3D v2 — Interactive Modals for Bluff, Takeover, Sealed Auction, Treaties/Betrayal, Companies, Bounties, Secret Vote, Split or Steal & Match Summary
import { COLOR_GROUPS } from '../../../shared/boardConfig.js';
import { BOUNTY_MISSIONS, TREATY_TYPES } from '../../../shared/cards.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildTakeoverHtml(state, myId) {
  const pt = state.pendingTakeover;
  if (!pt) return '';
  const sym = state.boardConfig.currencySymbol;
  const tile = state.boardConfig.tiles[pt.tileId];
  const actor = state.players.find((p) => p.id === pt.playerId);
  const prevOwner = state.players.find((p) => p.id === pt.ownerId);
  const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';

  if (pt.playerId !== myId) {
    return `
      <div class="modal-floating-bottom glass-strong" style="border-color:#f43f5e;">
        <div class="prop-color-bar" style="background:${groupColor};"></div>
        <div style="font-size:0.86rem;">
          🏴 <strong style="color:${esc(actor?.color || '#fff')};">${esc(actor?.name)}</strong>,
          <strong>${esc(prevOwner?.name || 'Şirket')}</strong> elindeki <strong>${esc(tile.name)}</strong> mülkünü zorla ele geçirmeyi düşünüyor (${pt.cost}${esc(sym)})...
        </div>
      </div>
    `;
  }

  const remaining = (actor?.money || 0) - pt.cost;
  return `
    <div class="modal-floating-bottom glass-strong" style="border-color:#f43f5e;box-shadow:0 0 36px rgba(244,63,94,0.35);">
      <div class="deed-header" style="background:linear-gradient(135deg,#be123c,${groupColor});">
        <div>
          <div style="font-size:0.72rem;letter-spacing:0.08em;font-weight:800;">🏴 ZORLA MÜLK ELE GEÇİRME (2x YATIRIM)</div>
          <div style="font-size:1.3rem;font-weight:900;">${esc(tile.name)} ${pt.level > 0 ? `(Lv.${pt.level})` : ''}</div>
          <div style="font-size:0.78rem;opacity:0.9;">Mevcut Sahip: ${esc(prevOwner?.name || 'Şirket')} · Binalar sana geçer!</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:1.45rem;font-weight:900;color:#fef08a;">${pt.cost} ${esc(sym)}</div>
          <div style="font-size:0.72rem;opacity:0.85;">Kalan: ${remaining} ${esc(sym)}</div>
        </div>
      </div>
      <div style="display:flex;gap:10px;">
        <button id="btn-hostile-takeover" class="btn btn-danger btn-lg" style="flex:1.2;">🏴 Mülkü Ele Geçir (${pt.cost}${esc(sym)})</button>
        <button id="btn-decline-takeover" class="btn" style="flex:0.8;">Vazgeç</button>
      </div>
    </div>
  `;
}

export function buildRentDemandHtml(state, myId) {
  const rd = state.pendingRentDemand;
  if (!rd) return '';
  const sym = state.boardConfig.currencySymbol;
  const tile = state.boardConfig.tiles[rd.tileId];
  const landlord = state.players.find((p) => p.id === rd.landlordId);
  const payer = state.players.find((p) => p.id === rd.payerId);

  if (rd.landlordId !== myId) {
    return `
      <div class="modal-floating-bottom glass-strong" style="border-color:#a855f7;">
        <div style="font-weight:800;font-size:0.95rem;">
          🎭 <strong style="color:${esc(landlord?.color)}">${esc(landlord?.name)}</strong>,
          <strong>${esc(tile.name)}</strong> için kira talep ediyor (${esc(payer?.name)} bekliyor)...
        </div>
      </div>
    `;
  }

  return `
    <div class="modal-floating-bottom glass-strong" style="border-color:#f59e0b;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div>
          <div style="font-size:0.75rem;color:#fbbf24;font-weight:800;">🎭 KİRA TAHSİLATI — ${esc(tile.name)}</div>
          <div style="font-size:1.05rem;font-weight:900;">${esc(payer?.name)} senin mülküne düştü!</div>
        </div>
        ${rd.hasAuthorityDoc
          ? `<span class="mini-tag gold" style="font-size:0.78rem;">📄 Yetki Belgen VAR! (Blöf derse 3x!)</span>`
          : `<span class="mini-tag warn" style="font-size:0.76rem;">🎭 Belgen YOK (Yakalanırsan -${rd.baseRent}${esc(sym)})</span>`}
      </div>
      <div style="display:flex;gap:10px;">
        <button id="btn-rent-normal" class="btn btn-emerald" style="flex:1;">💵 Normal İste (${rd.baseRent}${esc(sym)})</button>
        <button id="btn-rent-double" class="btn btn-danger" style="flex:1.2;">🎭 2x İSTE! (${rd.baseRent * 2}${esc(sym)})</button>
      </div>
    </div>
  `;
}

export function buildRentBluffHtml(state, myId) {
  const b = state.pendingBluff;
  if (!b) return '';
  const sym = state.boardConfig.currencySymbol;
  const tile = state.boardConfig.tiles[b.tileId];
  const landlord = state.players.find((p) => p.id === b.landlordId);
  const payer = state.players.find((p) => p.id === b.payerId);
  const isPayer = b.payerId === myId;
  const remSec = Math.max(0, Math.ceil((b.expiresAt - Date.now()) / 1000));

  return `
    <div class="modal-backdrop">
      <div class="modal-card narrow glass-strong" style="border-color:#f43f5e;text-align:center;">
        <div style="font-size:0.78rem;font-weight:900;letter-spacing:0.12em;color:#fb7185;">🎭 KİRA BLÖFÜ · ⏱️ ${remSec}s</div>
        <div class="bluff-sealed-card">🃏<div style="font-size:0.72rem;margin-top:4px;opacity:0.8;">KAPALI BELGE</div></div>
        <div style="font-size:1.25rem;font-weight:900;">
          <span style="color:${esc(landlord?.color)}">${esc(landlord?.name)}</span> 2x KİRA İSTEDİ!
        </div>
        <div style="font-size:0.88rem;color:var(--text-muted);">
          ${esc(tile.name)} gerçek kirası <strong>${b.baseRent}${esc(sym)}</strong> — Talep: <strong style="color:#fde047;">${b.demandedRent}${esc(sym)}</strong>
        </div>
        ${isPayer ? `
          <div style="display:flex;gap:10px;margin-top:6px;">
            <button id="btn-bluff-pay" class="btn btn-primary btn-lg" style="flex:1;">💸 ÖDE (${b.demandedRent}${esc(sym)})</button>
            <button id="btn-bluff-call" class="btn btn-danger btn-lg" style="flex:1;">🚨 BLÖF!</button>
          </div>
          <div style="font-size:0.75rem;color:var(--text-muted);">
            Belgesi yoksa <strong>0${esc(sym)} ödersin + ${b.baseRent}${esc(sym)} tazminat</strong> alırsın!<br/>
            Belgesi gerçekten varsa <strong>3x (${b.baseRent * 3}${esc(sym)})</strong> ödersin!
          </div>
        ` : `<div class="pill glass" style="justify-content:center;">⏳ ${esc(payer?.name)} karar veriyor...</div>`}
      </div>
    </div>
  `;
}

export function buildSealedAuctionHtml(state, myId) {
  const sa = state.sealedAuction;
  if (!sa) return '';
  const sym = state.boardConfig.currencySymbol;
  const tile = state.boardConfig.tiles[sa.tileId];
  const me = state.players.find((p) => p.id === myId);
  const groupColor = tile.group && COLOR_GROUPS[tile.group] ? COLOR_GROUPS[tile.group].hex : '#64748b';
  const eligible = sa.eligibleIds.includes(myId) && !me?.bankrupt;
  const submitted = sa.submittedIds.includes(myId);
  const remSec = Math.max(0, Math.ceil((sa.expiresAt - Date.now()) / 1000));

  const fakeList = Object.entries(sa.fakeBids || {}).map(([pid, amt]) => {
    const p = state.players.find((x) => x.id === pid);
    return `<span class="mini-tag gold">🎭 ${esc(p?.name || 'Oyuncu')}: ${amt}${esc(sym)} ilan etti!</span>`;
  }).join('');

  return `
    <div class="modal-backdrop">
      <div class="modal-card narrow glass-strong" style="border-color:${groupColor};">
        <div class="deed-header" style="background:linear-gradient(135deg,${groupColor},rgba(15,23,42,0.9));margin-bottom:4px;">
          <div>
            <div style="font-size:0.72rem;letter-spacing:0.08em;">🔒 GİZLİ İHALE ${sa.round === 2 ? '(EŞİTLİK 2. TUR!)' : ''} · ⏱️ ${remSec}s</div>
            <div style="font-size:1.3rem;font-weight:900;">${esc(tile.name)}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:0.72rem;opacity:0.85;">Taban Teklif</div>
            <div style="font-size:1.25rem;font-weight:900;color:#fef08a;">${sa.minBid} ${esc(sym)}</div>
          </div>
        </div>

        <div style="font-size:0.82rem;color:var(--text-muted);display:flex;justify-content:space-between;">
          <span>Teklif verenler: <strong>${sa.submittedIds.length}/${sa.eligibleIds.length}</strong></span>
          <span>Bakiyen: <strong style="color:#4ade80;">${me?.money || 0} ${esc(sym)}</strong></span>
        </div>

        ${fakeList ? `<div style="display:flex;flex-wrap:wrap;gap:5px;">${fakeList}</div>` : ''}

        ${eligible && !submitted ? `
          <div class="section-box">
            <div class="section-label">🔒 Gizli Gerçek Teklifin (0 = Pas)</div>
            <div style="display:flex;gap:8px;">
              <input id="sealed-real-inp" type="number" min="0" max="${Math.max(0, me?.money || 0)}" value="${sa.minBid}" style="flex:1;font-weight:800;" />
              <button id="btn-sealed-submit" class="btn btn-emerald">🔒 Teklif Ver</button>
              <button id="btn-sealed-pass" class="btn btn-danger btn-sm">Pas (0)</button>
            </div>
          </div>
          <div class="section-box" style="border-color:rgba(245,158,11,0.35);">
            <div class="section-label" style="color:#fbbf24;">🎭 Opsiyonel: Sahte Teklif İlan Et (Blöf!)</div>
            <div style="display:flex;gap:8px;">
              <input id="sealed-fake-inp" type="number" min="${sa.minBid}" max="5000" value="${Math.round(tile.price * 1.1)}" style="flex:1;" />
              <button id="btn-sealed-fake" class="btn btn-purple btn-sm">🎭 İlan Et</button>
            </div>
            <div style="font-size:0.72rem;color:var(--text-muted);">Diğerlerini korkut! Ama en yüksek çıkarsa %15 sahte teklif cezası yersin.</div>
          </div>
        ` : `<div class="pill glass" style="justify-content:center;color:#4ade80;">${submitted ? `✅ Gizli teklifin kilitlendi (${sa.myBid}${esc(sym)}). Diğerleri bekleniyor...` : 'İhale izleniyor...'}</div>`}
      </div>
    </div>
  `;
}

export function buildSecretVoteHtml(state, myId) {
  const sv = state.secretVote;
  if (!sv) return '';
  const remSec = Math.max(0, Math.ceil((sv.expiresAt - Date.now()) / 1000));
  const myVote = sv.myVote;

  return `
    <div class="modal-backdrop">
      <div class="modal-card narrow glass-strong" style="border-color:#c084fc;text-align:center;">
        <div style="font-size:0.8rem;font-weight:900;color:#e9d5ff;letter-spacing:0.1em;">🗳️ GİZLİ HALK OYLAMASI · ⏱️ ${remSec}s</div>
        <div style="font-size:1.35rem;font-weight:900;">${esc(sv.topic.emoji)} ${esc(sv.topic.title)}</div>
        <div style="font-size:0.82rem;color:var(--text-muted);">
          Oylar anonimdir (İfşa Kartı kullanılmadıkça!) · Oy kullanan: <strong>${sv.votedCount}/${sv.totalCount}</strong>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;">
          ${sv.options.map((o) => `
            <button class="btn btn-cast-vote ${myVote === o.id ? 'btn-primary' : ''}" data-opt="${esc(o.id)}"
              style="border-left:4px solid ${esc(o.color)};justify-content:flex-start;" ${myVote ? 'disabled' : ''}>
              ${esc(o.label)}
            </button>
          `).join('')}
        </div>
        ${myVote ? `<div style="font-size:0.82rem;color:#4ade80;">✅ Gizli oyun kaydedildi! Sonuçlar sayılıyor...</div>` : ''}
      </div>
    </div>
  `;
}

export function buildSplitOrStealHtml(state, myId) {
  const sos = state.splitOrSteal;
  if (!sos) return '';
  const sym = state.boardConfig.currencySymbol;
  const [p1, p2] = sos.playerIds.map((id) => state.players.find((p) => p.id === id));
  const isParticipant = sos.playerIds.includes(myId);
  const myChoice = sos.myChoice;
  const remSec = Math.max(0, Math.ceil((sos.expiresAt - Date.now()) / 1000));

  return `
    <div class="modal-backdrop">
      <div class="modal-card narrow glass-strong" style="border-color:#facc15;text-align:center;">
        <div style="font-size:0.8rem;font-weight:900;color:#fde047;letter-spacing:0.1em;">💰 PAYLAŞ VEYA ÇAL · ⏱️ ${remSec}s</div>
        <div style="font-size:2.3rem;font-weight:900;color:#fde047;">${sos.prize} ${esc(sym)}</div>
        <div style="display:flex;justify-content:center;align-items:center;gap:14px;font-weight:800;font-size:1rem;">
          <span style="color:${esc(p1?.color)}">${esc(p1?.name)} ${sos.decidedIds.includes(p1?.id) ? '✅' : '⏳'}</span>
          <span style="opacity:0.6;">VS</span>
          <span style="color:${esc(p2?.color)}">${esc(p2?.name)} ${sos.decidedIds.includes(p2?.id) ? '✅' : '⏳'}</span>
        </div>
        <div style="font-size:0.78rem;color:var(--text-muted);">
          İkisi de PAYLAŞ → Yarı yarıya · Biri ÇAL → Hepsini alır · İkisi de ÇAL → İkisi de 0!
        </div>
        ${isParticipant ? (
          myChoice
            ? `<div class="pill glass" style="justify-content:center;color:#4ade80;">✅ Kararın kilitlendi (${myChoice === 'split' ? '🤝 PAYLAŞ' : '🐍 ÇAL'}). Rakip bekleniyor...</div>`
            : `<div style="display:flex;gap:12px;margin-top:6px;">
                <button id="btn-sos-split" class="btn btn-emerald btn-lg" style="flex:1;padding:18px;">🤝 PAYLAŞ</button>
                <button id="btn-sos-steal" class="btn btn-danger btn-lg" style="flex:1;padding:18px;">🐍 ÇAL</button>
              </div>`
        ) : `
          <div style="font-size:0.82rem;color:var(--text-muted);">Canlı izliyorsun! Tepki gönder:</div>
          <div style="display:flex;justify-content:center;gap:8px;">
            ${['🤝', '🐍', '🔥', '😂', '💀', '👀'].map((em) => `<button class="btn btn-sm btn-sos-react" data-em="${em}">${em}</button>`).join('')}
          </div>
        `}
        ${sos.reactions?.length ? `
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:5px;margin-top:4px;">
            ${sos.reactions.slice(-8).map((r) => `<span class="mini-tag">${esc(r.emoji)} ${esc(r.playerName)}</span>`).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

export function buildTreatiesModalHtml(state, myId) {
  const sym = state.boardConfig.currencySymbol;
  const others = state.players.filter((p) => p.id !== myId && !p.bankrupt);
  const myTreaties = state.treaties || [];
  const activeList = myTreaties.filter((t) => t.status === 'active');
  const pendingList = myTreaties.filter((t) => t.status === 'pending');

  return `
    <div class="modal-backdrop modal-dismiss">
      <div class="modal-card wide glass-strong" style="width:min(820px,100%);">
        <div class="modal-title">
          <span>📜 Gizli Anlaşmalar, Borçlar & İhanet</span>
          <button class="btn btn-sm btn-close-modal">✕</button>
        </div>

        ${pendingList.length ? `
          <div class="section-box" style="border-color:rgba(56,189,248,0.5);">
            <div class="section-label" style="color:#38bdf8;">Bekleyen Gizli Teklifler</div>
            ${pendingList.map((t) => {
              const from = state.players.find((p) => p.id === t.fromPlayerId);
              const to = state.players.find((p) => p.id === t.toPlayerId);
              const isReceiver = t.toPlayerId === myId;
              return `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;background:rgba(255,255,255,0.05);border-radius:10px;">
                  <div style="font-size:0.84rem;">
                    <strong>${esc(t.emoji)} ${esc(t.name)}</strong> (${t.duration} tur) ·
                    ${esc(from?.name)} → ${esc(to?.name)}
                    ${t.loanAmount ? ` · <strong>${t.loanAmount}${esc(sym)}</strong> (Geri: ${t.repayAmount}${esc(sym)})` : ''}
                  </div>
                  ${isReceiver ? `
                    <div style="display:flex;gap:6px;">
                      <button class="btn btn-sm btn-emerald btn-treaty-resp" data-tid="${esc(t.id)}" data-acc="1">Kabul</button>
                      <button class="btn btn-sm btn-danger btn-treaty-resp" data-tid="${esc(t.id)}" data-acc="0">Red</button>
                    </div>
                  ` : `<span class="mini-tag">Onay bekleniyor</span>`}
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        <div class="grid-2">
          <div class="section-box">
            <div class="section-label">Aktif Gizli Anlaşmaların (${activeList.length})</div>
            ${activeList.length ? activeList.map((t) => {
              const partnerId = t.fromPlayerId === myId ? t.toPlayerId : t.fromPlayerId;
              const partner = state.players.find((p) => p.id === partnerId);
              const isBorrower = (t.type === 'loan' || t.type === 'interest_loan') && t.toPlayerId === myId;
              return `
                <div style="padding:9px 10px;background:rgba(255,255,255,0.05);border-radius:10px;display:flex;flex-direction:column;gap:6px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${esc(t.emoji)} ${esc(t.name)}</strong>
                    <span class="mini-tag">${t.turnsLeft} tur kaldı</span>
                  </div>
                  <div style="font-size:0.78rem;color:var(--text-muted);">
                    Ortak: <strong style="color:${esc(partner?.color)}">${esc(partner?.name)}</strong>
                    ${t.loanAmount ? ` · Geri ödeme: <strong>${t.repayAmount}${esc(sym)}</strong>` : ''}
                  </div>
                  <div style="display:flex;gap:6px;">
                    ${isBorrower ? `<button class="btn btn-sm btn-emerald btn-repay-loan" data-tid="${esc(t.id)}">💵 Borcu Öde (${t.repayAmount}${esc(sym)})</button>` : ''}
                    ${state.rules?.betrayalEnabled !== false ? `<button class="btn btn-sm btn-danger btn-betray-treaty" data-tid="${esc(t.id)}">🐍 İHANET ET</button>` : ''}
                  </div>
                </div>
              `;
            }).join('') : `<div style="font-size:0.8rem;color:var(--text-muted);">Henüz aktif gizli anlaşman yok.</div>`}
          </div>

          <div class="section-box">
            <div class="section-label">Yeni Gizli Anlaşma Teklif Et</div>
            <select id="trt-partner">${others.map((o) => `<option value="${esc(o.id)}">${esc(o.name)} (${o.money}${esc(sym)})</option>`).join('')}</select>
            <select id="trt-type">${TREATY_TYPES.map((t) => `<option value="${t.id}">${t.emoji} ${esc(t.name)}</option>`).join('')}</select>
            <div style="display:flex;gap:8px;">
              <label style="flex:1;font-size:0.76rem;color:var(--text-muted);">Süre (1-5 Tur)
                <input id="trt-dur" type="number" min="1" max="5" value="3" style="width:100%;margin-top:3px;" />
              </label>
              <label style="flex:1;font-size:0.76rem;color:var(--text-muted);">Borç Tutarı (${esc(sym)})
                <input id="trt-amt" type="number" min="50" max="2000" value="200" style="width:100%;margin-top:3px;" />
              </label>
            </div>
            <select id="trt-target">
              <option value="">(İttifak için hedef rakip seç)</option>
              ${others.map((o) => `<option value="${esc(o.id)}">Hedef: ${esc(o.name)}</option>`).join('')}
            </select>
            <button id="btn-send-treaty" class="btn btn-primary" style="width:100%;">🤝 Gizli Teklif Gönder</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function buildCompaniesModalHtml(state, myId) {
  const sym = state.boardConfig.currencySymbol;
  const others = state.players.filter((p) => p.id !== myId && !p.bankrupt);
  const companies = state.companies || [];

  return `
    <div class="modal-backdrop modal-dismiss">
      <div class="modal-card wide glass-strong" style="width:min(820px,100%);">
        <div class="modal-title">
          <span>🏢 Ortak Şirketler & Hisse Borsası</span>
          <button class="btn btn-sm btn-close-modal">✕</button>
        </div>
        <div class="grid-2">
          <div class="section-box">
            <div class="section-label">Aktif Şirketler (${companies.length})</div>
            ${companies.length ? companies.map((c) => {
              const sharesText = Object.entries(c.shares).map(([pid, pct]) => {
                const p = state.players.find((x) => x.id === pid);
                return `${esc(p?.name || pid)} %${pct}`;
              }).join(' · ');
              const otherSeller = Object.entries(c.shares).find(([pid, pct]) => pid !== myId && pct >= 10);
              return `
                <div style="padding:10px;background:rgba(255,255,255,0.05);border-radius:10px;border-left:4px solid ${esc(c.color)};display:flex;flex-direction:column;gap:5px;">
                  <div style="display:flex;justify-content:space-between;font-weight:800;">
                    <span>🏢 ${esc(c.name)}</span>
                    <span style="color:#fde047;">Kasa: ${c.treasury}${esc(sym)}</span>
                  </div>
                  <div style="font-size:0.78rem;color:var(--text-muted);">${sharesText} · Değer: ${c.valuation}${esc(sym)}</div>
                  ${otherSeller ? `<button class="btn btn-sm btn-cyan btn-buy-share" data-cid="${esc(c.id)}" data-seller="${esc(otherSeller[0])}">📈 %10 Hisse Al</button>` : ''}
                </div>
              `;
            }).join('') : `<div style="font-size:0.8rem;color:var(--text-muted);">Henüz kurulu şirket yok. Sağdan ilk şirketi kur!</div>`}
          </div>

          <div class="section-box">
            <div class="section-label">Yeni Ortak Şirket Kur</div>
            <input id="cmp-name" type="text" maxlength="22" placeholder="Şirket Adı (örn: Boğaz Holding)" />
            <select id="cmp-partner">${others.map((o) => `<option value="${esc(o.id)}">Ortak: ${esc(o.name)} (${o.money}${esc(sym)})</option>`).join('')}</select>
            <div style="display:flex;gap:8px;">
              <label style="flex:1;font-size:0.76rem;color:var(--text-muted);">Senin Sermayen
                <input id="cmp-fdep" type="number" min="100" max="2000" value="250" style="width:100%;margin-top:3px;" />
              </label>
              <label style="flex:1;font-size:0.76rem;color:var(--text-muted);">Ortak Sermayesi
                <input id="cmp-pdep" type="number" min="100" max="2000" value="200" style="width:100%;margin-top:3px;" />
              </label>
            </div>
            <button id="btn-create-company" class="btn btn-emerald" style="width:100%;">🏢 Şirketi Kur</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function buildBountiesModalHtml(state, myId) {
  const sym = state.boardConfig.currencySymbol;
  const others = state.players.filter((p) => p.id !== myId && !p.bankrupt);
  const bounties = state.bounties || [];

  return `
    <div class="modal-backdrop modal-dismiss">
      <div class="modal-card wide glass-strong" style="width:min(780px,100%);">
        <div class="modal-title">
          <span>🎯 Gizli Ödül Avı (Bounty)</span>
          <button class="btn btn-sm btn-close-modal">✕</button>
        </div>
        <div class="grid-2">
          <div class="section-box">
            <div class="section-label">Aktif Ödüller (${bounties.length})</div>
            ${bounties.length ? bounties.map((b) => {
              const target = state.players.find((p) => p.id === b.targetPlayerId);
              return `
                <div style="padding:10px;background:rgba(244,63,94,0.1);border:1px solid rgba(251,113,133,0.4);border-radius:10px;">
                  <div style="display:flex;justify-content:space-between;font-weight:800;">
                    <span>${esc(b.emoji)} Hedef: <span style="color:${esc(target?.color)}">${esc(target?.name)}</span></span>
                    <span style="color:#fde047;">${b.amount} ${esc(sym)}</span>
                  </div>
                  <div style="font-size:0.78rem;color:var(--text-muted);margin-top:3px;">
                    Görev: <strong>${esc(b.missionName)}</strong> · ${b.turnsLeft} tur kaldı · Koyan: <em>GİZLİ</em>
                  </div>
                </div>
              `;
            }).join('') : `<div style="font-size:0.8rem;color:var(--text-muted);">Şu an kimsenin başında ödül yok.</div>`}
          </div>

          <div class="section-box">
            <div class="section-label">Birinin Başına Gizli Ödül Koy</div>
            <select id="bnt-target">${others.map((o) => `<option value="${esc(o.id)}">Hedef: ${esc(o.name)}</option>`).join('')}</select>
            <select id="bnt-mission">${BOUNTY_MISSIONS.map((m) => `<option value="${m.id}">${m.emoji} ${esc(m.name)}</option>`).join('')}</select>
            <div style="display:flex;gap:8px;">
              <label style="flex:1;font-size:0.76rem;color:var(--text-muted);">Ödül (${esc(sym)})
                <input id="bnt-amt" type="number" min="50" max="1500" value="200" style="width:100%;margin-top:3px;" />
              </label>
              <label style="flex:1;font-size:0.76rem;color:var(--text-muted);">Süre (2-6 Tur)
                <input id="bnt-turns" type="number" min="2" max="6" value="3" style="width:100%;margin-top:3px;" />
              </label>
            </div>
            <button id="btn-place-bounty" class="btn btn-danger" style="width:100%;">🎯 Gizli Ödülü Koy</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function buildMatchSummaryHtml(state, myId) {
  const summary = state.matchSummary;
  const sym = state.boardConfig.currencySymbol;
  const winner = state.players.find((p) => p.id === state.winnerId);
  const isHost = state.hostId === myId;
  const rankings = summary?.rankings || state.players.map((p) => ({
    id: p.id, name: p.name, color: p.color, bankrupt: p.bankrupt, netWorth: p.netWorth || p.money, stats: p.stats || {}, titles: [],
  }));

  return `
    <div class="modal-backdrop">
      <div class="modal-card wide glass-strong" style="text-align:center;border-color:#facc15;">
        <div style="font-size:2.8rem;">🏆</div>
        <div class="hero-title" style="font-size:2.1rem;">${esc(winner?.name || 'KAZANAN')} KAZANDI!</div>
        <div style="font-size:0.95rem;color:#fde68a;font-weight:700;">
          ${esc(summary?.victoryLabel || state.victoryLabel || 'Ekonomik Hakimiyet')} · ${state.roundNumber} Tur
        </div>
        <div style="font-size:0.78rem;color:var(--text-muted);letter-spacing:0.12em;">"DOST GİRİLİR, ALACAKLI ÇIKILIR."</div>

        <div style="overflow-x:auto;text-align:left;">
          <table class="rent-table" style="font-size:0.8rem;">
            <thead>
              <tr style="color:var(--text-muted);">
                <td>Oyuncu & Unvanlar</td>
                <td>Net Servet</td>
                <td>Kira +/-</td>
                <td>Blöf</td>
                <td>İhanet</td>
                <td>El Koyma</td>
              </tr>
            </thead>
            <tbody>
              ${rankings.map((r, idx) => `
                <tr class="${idx === 0 ? 'current-level' : ''}">
                  <td>
                    <strong>#${idx + 1}</strong> <span style="color:${esc(r.color)}">●</span> <strong>${esc(r.name)}</strong>
                    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:3px;">
                      ${(r.titles || []).map((t) => `<span class="mini-tag gold">${esc(t)}</span>`).join('')}
                    </div>
                  </td>
                  <td><strong>${r.bankrupt ? '💀 İflas' : `${r.netWorth} ${esc(sym)}`}</strong></td>
                  <td>+${r.stats?.rentCollected || 0} / -${r.stats?.rentPaid || 0}</td>
                  <td>🎭 ${r.stats?.bluffsSucceeded || 0} / 🤡 ${r.stats?.bluffsCaught || 0}</td>
                  <td>🐍 ${r.stats?.betrayals || 0}</td>
                  <td>🏴 ${r.stats?.takeovers || 0}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div style="display:flex;gap:10px;justify-content:center;margin-top:6px;">
          ${isHost ? `<button id="btn-rematch" class="btn btn-emerald btn-lg" style="flex:1;">🔄 Aynı Oyuncularla Rövanş</button>` : ''}
          <button id="btn-new-session" class="btn btn-primary btn-lg" style="flex:1;">🏠 Ana Menüye Dön</button>
        </div>
      </div>
    </div>
  `;
}
