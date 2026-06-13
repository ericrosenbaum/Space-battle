// ship.js — Ship model. Pure logic, no DOM, unit-testable in Node.
//
// A ship is a connected cluster of single-cell pieces. Pieces are stored as
// LOCAL offsets from the core (which sits at offset 0,0). The ship's world
// footprint is those offsets rotated by `facing` (0..3 = right-turns) and
// translated by the core's world position. This keeps move/rotate/damage cheap
// and makes connectivity rotation-invariant.

import { PIECE, DIRS } from './constants.js';

let nextId = 1;

// Rotate a local offset clockwise (screen y-down) `times` quarter-turns.
// One clockwise step: (x, y) -> (-y, x).
export function rotateOffset(ox, oy, times) {
  let x = ox;
  let y = oy;
  const t = ((times % 4) + 4) % 4;
  for (let i = 0; i < t; i++) {
    const nx = -y;
    const ny = x;
    x = nx;
    y = ny;
  }
  return { x, y };
}

export class Ship {
  // pieces: array of { ox, oy, type }. Must contain exactly one CORE at (0,0).
  constructor(owner, corePos, pieces, facing = 0) {
    this.id = nextId++;
    this.owner = owner; // 0 or 1
    this.corePos = { x: corePos.x, y: corePos.y };
    this.facing = facing; // 0..3
    this.pieces = pieces.map((p) => ({ ox: p.ox, oy: p.oy, type: p.type }));
  }

  // World cell {x,y} for a given local piece.
  worldCellOf(piece) {
    const r = rotateOffset(piece.ox, piece.oy, this.facing);
    return { x: this.corePos.x + r.x, y: this.corePos.y + r.y };
  }

  // All occupied world cells, each annotated with its piece + type.
  cells() {
    return this.pieces.map((p) => {
      const c = this.worldCellOf(p);
      return { x: c.x, y: c.y, type: p.type, piece: p };
    });
  }

  // Hypothetical world cells if the ship had the given corePos/facing — used to
  // validate a move or rotation before committing it.
  projectCells(corePos, facing) {
    return this.pieces.map((p) => {
      const r = rotateOffset(p.ox, p.oy, facing);
      return { x: corePos.x + r.x, y: corePos.y + r.y, type: p.type };
    });
  }

  hasCore() {
    return this.pieces.some((p) => p.type === PIECE.CORE);
  }

  isDestroyed() {
    return !this.hasCore();
  }

  countType(type) {
    return this.pieces.filter((p) => p.type === type).length;
  }

  get engineCount() {
    return this.countType(PIECE.ENGINE);
  }
  get weaponCount() {
    return this.countType(PIECE.WEAPON);
  }
  get shieldCount() {
    return this.countType(PIECE.SHIELD);
  }
  get size() {
    return this.pieces.length;
  }

  // Movement points available for a fresh turn = number of engines.
  get moveBudget() {
    return this.engineCount;
  }

  // The forward unit direction for the current facing (facing 0 = up).
  forwardDir() {
    return DIRS[this.facing % 4];
  }

  // --- mutation ---------------------------------------------------------

  // Remove the piece occupying world cell (wx,wy). Returns the removed piece
  // (or null). Caller is responsible for turning it into debris and for calling
  // pruneDisconnected() afterward.
  removePieceAt(wx, wy) {
    const idx = this.pieces.findIndex((p) => {
      const c = this.worldCellOf(p);
      return c.x === wx && c.y === wy;
    });
    if (idx === -1) return null;
    const [removed] = this.pieces.splice(idx, 1);
    return removed;
  }

  // Find a piece (object) at a world cell, without removing it.
  pieceAt(wx, wy) {
    return this.pieces.find((p) => {
      const c = this.worldCellOf(p);
      return c.x === wx && c.y === wy;
    });
  }

  // Is there a friendly SHIELD orthogonally adjacent (in local space, which
  // equals world adjacency under rotation) to the given piece?
  adjacentShield(piece) {
    return this.pieces.find(
      (p) =>
        p.type === PIECE.SHIELD &&
        Math.abs(p.ox - piece.ox) + Math.abs(p.oy - piece.oy) === 1
    );
  }

  // After a removal, drop any pieces no longer connected to the core (4-conn in
  // local space). Returns the pruned pieces WITH their world cells so the caller
  // can spawn debris. If the core itself is gone, returns all remaining pieces.
  pruneDisconnected() {
    if (!this.hasCore()) {
      const all = this.cells();
      this.pieces = [];
      return all;
    }
    const key = (ox, oy) => `${ox},${oy}`;
    const present = new Map();
    for (const p of this.pieces) present.set(key(p.ox, p.oy), p);

    const seen = new Set();
    const stack = [key(0, 0)]; // core is always at local (0,0)
    seen.add(key(0, 0));
    while (stack.length) {
      const k = stack.pop();
      const [cx, cy] = k.split(',').map(Number);
      for (const d of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nk = key(cx + d[0], cy + d[1]);
        if (present.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }

    const pruned = [];
    const kept = [];
    for (const p of this.pieces) {
      if (seen.has(key(p.ox, p.oy))) {
        kept.push(p);
      } else {
        const c = this.worldCellOf(p);
        pruned.push({ x: c.x, y: c.y, type: p.type, piece: p });
      }
    }
    this.pieces = kept;
    return pruned;
  }
}
