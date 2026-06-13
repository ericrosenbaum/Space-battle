// board.js — grid model: bounds, debris, occupancy + collision queries, and the
// straight-line raycast used by weapons. Pure logic, no DOM.

export class Board {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.debris = new Map(); // "x,y" -> { x, y, type }
  }

  static key(x, y) {
    return `${x},${y}`;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  debrisAt(x, y) {
    return this.debris.get(Board.key(x, y)) || null;
  }

  addDebris(x, y, type) {
    if (this.inBounds(x, y)) this.debris.set(Board.key(x, y), { x, y, type });
  }

  removeDebris(x, y) {
    this.debris.delete(Board.key(x, y));
  }

  // What occupies a cell? Returns { kind:'ship', ship, piece } | { kind:'debris' } | null.
  occupantAt(ships, x, y) {
    for (const s of ships) {
      if (s.isDestroyed()) continue;
      const p = s.pieceAt(x, y);
      if (p) return { kind: 'ship', ship: s, piece: p };
    }
    if (this.debrisAt(x, y)) return { kind: 'debris' };
    return null;
  }

  // Is the cell available for `ship` to occupy? In bounds, no debris, and no
  // OTHER ship's piece there (a ship may overlap its own current footprint).
  isFreeFor(ships, ship, x, y) {
    if (!this.inBounds(x, y)) return false;
    if (this.debrisAt(x, y)) return false;
    for (const s of ships) {
      if (s === ship || s.isDestroyed()) continue;
      if (s.pieceAt(x, y)) return false;
    }
    return true;
  }

  // Can `ship` occupy every one of the given projected cells?
  canOccupy(ships, ship, projected) {
    return projected.every((c) => this.isFreeFor(ships, ship, c.x, c.y));
  }

  // Fire a ray from (sx,sy) stepping by dir until it hits the first solid object
  // or leaves the board. The origin cell is skipped (that's the firing piece).
  // Returns { kind:'ship', ship, piece, x, y } | { kind:'debris', x, y } | { kind:'miss' }.
  raycast(ships, sx, sy, dir) {
    let x = sx + dir.dx;
    let y = sy + dir.dy;
    while (this.inBounds(x, y)) {
      const occ = this.occupantAt(ships, x, y);
      if (occ) {
        if (occ.kind === 'ship') return { kind: 'ship', ship: occ.ship, piece: occ.piece, x, y };
        return { kind: 'debris', x, y };
      }
      x += dir.dx;
      y += dir.dy;
    }
    return { kind: 'miss' };
  }
}
