// builder.js — the ship-design screen. Each player composes a fleet of ships by
// placing stock parts on a build grid; battle positions are auto-assigned later.
// Model + canvas drawing live here; main.js wires the DOM palette/buttons.

import { PIECE, FLEET } from './constants.js';

const BUILD_COLS = 11;
const BUILD_ROWS = 11;
const BUILD_CELL = 40;

export class Builder {
  constructor(renderer) {
    this.renderer = renderer;
    this.reset();
  }

  reset() {
    this.buildingPlayer = 0;
    this.fleets = [[], []]; // piece-sets per player
    this.tool = PIECE.CORE;
    this.grid = new Map(); // "x,y" -> type, current ship under design
    this.status = '';
  }

  key(x, y) {
    return `${x},${y}`;
  }

  // Parts already committed to this player's fleet.
  fleetParts(player) {
    return this.fleets[player].reduce((n, set) => n + set.length, 0);
  }

  partsUsed() {
    return this.fleetParts(this.buildingPlayer) + this.grid.size;
  }

  partsLeft() {
    return FLEET.partsBudget - this.partsUsed();
  }

  hasCore() {
    for (const t of this.grid.values()) if (t === PIECE.CORE) return true;
    return false;
  }

  selectTool(type) {
    this.tool = type;
  }

  // Left-click a build cell: toggle (remove if occupied, else place current tool).
  clickCell(x, y) {
    if (x < 0 || y < 0 || x >= BUILD_COLS || y >= BUILD_ROWS) return;
    const k = this.key(x, y);
    if (this.grid.has(k)) {
      this.grid.delete(k);
      this.status = '';
      return;
    }
    if (this.partsLeft() <= 0) {
      this.status = 'Out of parts — add this ship or remove pieces.';
      return;
    }
    if (this.tool === PIECE.CORE && this.hasCore()) {
      this.status = 'A ship has exactly one core.';
      return;
    }
    // Must connect to the existing cluster (except the very first piece).
    if (this.grid.size > 0 && !this._adjacentToCluster(x, y)) {
      this.status = 'Pieces must touch the ship.';
      return;
    }
    this.grid.set(k, this.tool);
    this.status = '';
  }

  _adjacentToCluster(x, y) {
    return [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => this.grid.has(this.key(x + dx, y + dy)));
  }

  _connected() {
    if (this.grid.size === 0) return false;
    let core = null;
    for (const [k, t] of this.grid) if (t === PIECE.CORE) core = k;
    if (!core) return false;
    const seen = new Set([core]);
    const stack = [core];
    while (stack.length) {
      const [cx, cy] = stack.pop().split(',').map(Number);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nk = this.key(cx + dx, cy + dy);
        if (this.grid.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }
    return seen.size === this.grid.size;
  }

  // Commit the current design to the fleet. Returns true on success.
  addShip() {
    if (this.grid.size === 0) {
      this.status = 'Place some pieces first.';
      return false;
    }
    if (!this.hasCore()) {
      this.status = 'Every ship needs a core.';
      return false;
    }
    if (!this._connected()) {
      this.status = 'All pieces must connect to the core.';
      return false;
    }
    if (this.fleets[this.buildingPlayer].length >= FLEET.maxShips) {
      this.status = `Max ${FLEET.maxShips} ships per fleet.`;
      return false;
    }
    // Offsets relative to the core.
    let coreX = 0;
    let coreY = 0;
    for (const [k, t] of this.grid) {
      if (t === PIECE.CORE) {
        [coreX, coreY] = k.split(',').map(Number);
      }
    }
    const set = [];
    for (const [k, t] of this.grid) {
      const [x, y] = k.split(',').map(Number);
      set.push({ type: t, ox: x - coreX, oy: y - coreY });
    }
    this.fleets[this.buildingPlayer].push(set);
    this.grid.clear();
    this.status = `Ship added (${this.fleets[this.buildingPlayer].length}/${FLEET.maxShips}).`;
    return true;
  }

  clearGrid() {
    this.grid.clear();
    this.status = '';
  }

  // Advance to the next player or signal completion. If the current design is a
  // valid unsaved ship, auto-commit it first. Returns 'next' | 'done' | null.
  finish() {
    if (this.grid.size > 0) {
      if (!this.addShip()) return null; // invalid pending design blocks finishing
    }
    if (this.fleets[this.buildingPlayer].length === 0) {
      this.status = 'Build at least one ship.';
      return null;
    }
    if (this.buildingPlayer === 0) {
      this.buildingPlayer = 1;
      this.status = '';
      return 'next';
    }
    return 'done';
  }

  // --- drawing ----------------------------------------------------------

  draw() {
    const r = this.renderer;
    r.size(BUILD_COLS, BUILD_ROWS, BUILD_CELL);
    r.clear();
    r.drawGrid();
    for (const [k, t] of this.grid) {
      const [x, y] = k.split(',').map(Number);
      r.drawPiece(x, y, this.buildingPlayer, t);
    }
  }
}

export const BUILD = { cols: BUILD_COLS, rows: BUILD_ROWS, cell: BUILD_CELL };
