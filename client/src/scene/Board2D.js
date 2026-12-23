import { getTileGridCoords } from '../../../shared/boardConfig.js';
import { createArenaCanvas, createTileCanvas } from './boardArt.js';

function makeElement(tag, className, parent) {
  const element = document.createElement(tag);
  element.className = className;
  parent.appendChild(element);
  return element;
}

function propertyStatus(prop) {
  if (!prop) return '';
  if (prop.mortgaged) return 'İpotek';
  if (prop.sealedTurns > 0) return 'Mühür';
  if (prop.shieldedTurns > 0) return 'Kalkan';
  if (prop.festivalTurns > 0) return 'Festival';
  if (prop.wiretapOwnerId) return 'Hat';
  return '';
}

// Only redraw changed cards. Moving a pawn never repaints the board artwork.
export class Board2D {
  constructor(container, onTileClick) {
    this.root = makeElement('div', 'flat-board', container);
    this.center = makeElement('div', 'flat-center', this.root);
    this.pot = makeElement('span', 'flat-pot', this.center);
    this.dice = makeElement('div', 'flat-dice', this.center);
    this.location = makeElement('div', 'flat-location', this.center);
    this.tiles = Array.from({ length: 32 }, (_, id) => {
      const button = makeElement('button', 'flat-tile', this.root);
      const { row, col } = getTileGridCoords(id);
      button.style.gridArea = `${row + 1} / ${col + 1}`;
      button.dataset.tileId = id;
      button.addEventListener('click', () => onTileClick(id));
      const tag = makeElement('span', 'flat-deed', button);
      const markers = makeElement('span', 'flat-pawns', button);
      return { button, tag, markers };
    });
  }

  syncState(state) {
    const { boardConfig, players, properties, lastDice } = state;
    const { currencySymbol, themeName } = boardConfig;
    if (this.theme !== themeName) {
      this.theme = themeName;
      this.center.querySelector('canvas')?.remove();
      this.center.prepend(createArenaCanvas(themeName));
    }
    const lobby = state.phase === 'lobby';
    this.pot.textContent = lobby ? '' : 'Kaos Potu  ·  ' + state.pot + ' ' + currencySymbol;
    this.dice.textContent = lastDice ? String.fromCodePoint(0x267f + lastDice.d1, 0x267f + lastDice.d2) : '';
    const active = players[state.currentPlayerIndex];
    this.location.textContent = lobby || !active
      ? ''
      : active.name + ' · ' + boardConfig.tiles[active.position].name;
    for (const tile of boardConfig.tiles) {
      const record = this.tiles[tile.id];
      const { button, tag, markers } = record;
      const signature = JSON.stringify([tile, currencySymbol]);
      if (record.signature !== signature) {
        record.signature = signature;
        button.querySelector('canvas')?.remove();
        button.prepend(createTileCanvas(tile, currencySymbol, true));
      }
      button.disabled = lobby;
      const prop = properties[tile.id];
      const owner = prop?.companyId
        ? state.companies?.find(c => c.id === prop.companyId)
        : players.find(p => p.id === prop?.ownerId);
      const status = propertyStatus(prop);
      const occupants = players.filter(p => !p.bankrupt && p.position === tile.id);
      if (state.taxCollector?.tileId === tile.id) {
        occupants.push({ color: '#334155', name: 'Maliyeci', symbol: '!' });
      }
      const level = prop?.level ? boardConfig.buildingNames[prop.level - 1] : '';
      const description = [tile.name, owner?.name, level, status, ...occupants.map(p => p.name)]
        .filter(Boolean).join(' · ');
      button.title = description;
      button.setAttribute('aria-label', description);
      button.classList.toggle('threat', Boolean(state.victoryThreat?.tileIds?.includes(tile.id)));
      button.classList.toggle('owned', Boolean(owner));
      button.style.setProperty('--owner', owner?.color || '#64748b');
      tag.textContent = status || (owner ? (prop.level ? '★ ' + prop.level : '◆') : '');
      const pawnKey = JSON.stringify(occupants.map(p => [p.name, p.color, p === active]));
      if (record.pawnKey === pawnKey) continue;
      record.pawnKey = pawnKey;
      markers.replaceChildren();
      for (const player of occupants) {
        const marker = makeElement('span', 'flat-pawn', markers);
        marker.style.backgroundColor = player.color;
        marker.classList.toggle('active', player === active);
        marker.textContent = player.symbol || player.name.slice(0, 1).toLocaleUpperCase('tr');
        marker.title = player.name;
      }
    }
  }

  setHighlightTiles(ids, color) {
    this.tiles.forEach(({ button }, id) => {
      button.classList.toggle('target', ids.includes(id));
      button.style.setProperty('--target', color);
    });
  }

  focusTile(id) {
    this.tiles[id]?.button.animate?.([
      { transform: 'scale(1)' }, { transform: 'scale(1.13)', filter: 'brightness(1.35)' },
      { transform: 'scale(1)' },
    ], 650);
  }

  handleGameEvent(event) {
    if (event.type === 'dice_rolled') {
      this.dice.animate?.([{ transform: 'scale(.5) rotate(-30deg)' }, { transform: 'scale(1)' }], 350);
    }
  }

  dispose() {
    this.root.remove();
  }
}
