// game.js — overall game state, turn flow, win check, default fleets.
// Pure logic, no DOM (so it can be exercised from Node tests).

import { GRID, PIECE, FLEET } from './constants.js';
import { Board } from './board.js';
import { Ship } from './ship.js';
import { resolveShot } from './combat.js';

export class Game {
  constructor(ships) {
    this.board = new Board(GRID.cols, GRID.rows);
    this.ships = ships;
    this.currentPlayer = 0;
    this.lastEvent = null; // most recent combat event, for UI feedback
    this.startTurn(0);
  }

  aliveShips(player = null) {
    return this.ships.filter(
      (s) => !s.isDestroyed() && (player === null || s.owner === player)
    );
  }

  // Reset the per-turn budgets for the given player's ships.
  startTurn(player) {
    this.currentPlayer = player;
    for (const s of this.aliveShips(player)) {
      s.movesLeft = s.moveBudget;
      s.firedWeapons = new Set();
    }
  }

  endTurn() {
    this.startTurn(this.currentPlayer === 0 ? 1 : 0);
  }

  // --- movement ---------------------------------------------------------

  canMoveForward(ship) {
    if (ship.owner !== this.currentPlayer || ship.movesLeft <= 0) return false;
    const d = ship.forwardDir();
    const next = { x: ship.corePos.x + d.dx, y: ship.corePos.y + d.dy };
    return this.board.canOccupy(this.ships, ship, ship.projectCells(next, ship.facing));
  }

  moveForward(ship) {
    if (!this.canMoveForward(ship)) return false;
    const d = ship.forwardDir();
    ship.corePos.x += d.dx;
    ship.corePos.y += d.dy;
    ship.movesLeft -= 1;
    return true;
  }

  // turnDir: +1 = right (clockwise), -1 = left.
  canRotate(ship, turnDir) {
    if (ship.owner !== this.currentPlayer || ship.movesLeft <= 0) return false;
    const newFacing = (((ship.facing + turnDir) % 4) + 4) % 4;
    return this.board.canOccupy(
      this.ships,
      ship,
      ship.projectCells(ship.corePos, newFacing)
    );
  }

  rotate(ship, turnDir) {
    if (!this.canRotate(ship, turnDir)) return false;
    ship.facing = (((ship.facing + turnDir) % 4) + 4) % 4;
    ship.movesLeft -= 1;
    return true;
  }

  // --- combat -----------------------------------------------------------

  unfiredWeapons(ship) {
    return ship.pieces.filter(
      (p) => p.type === PIECE.WEAPON && !ship.firedWeapons.has(p)
    );
  }

  canFire(ship, weaponPiece) {
    return (
      ship.owner === this.currentPlayer &&
      !ship.isDestroyed() &&
      weaponPiece.type === PIECE.WEAPON &&
      !ship.firedWeapons.has(weaponPiece)
    );
  }

  // Fire one weapon in a direction {dx,dy}. Returns the combat event (or null).
  fireWeapon(ship, weaponPiece, dir) {
    if (!this.canFire(ship, weaponPiece)) return null;
    const origin = ship.worldCellOf(weaponPiece);
    ship.firedWeapons.add(weaponPiece);
    const event = resolveShot(this.board, this.ships, origin, dir);
    this.lastEvent = event;
    // Drop fully destroyed ships from the active list.
    this.ships = this.ships.filter((s) => !s.isDestroyed());
    return event;
  }

  // --- win check --------------------------------------------------------

  winner() {
    const p0 = this.aliveShips(0).length;
    const p1 = this.aliveShips(1).length;
    if (p0 === 0 && p1 === 0) return { draw: true };
    if (p0 === 0) return { player: 1 };
    if (p1 === 0) return { player: 0 };
    return null;
  }
}

// --- default fleets -----------------------------------------------------

const C = PIECE.CORE;
const H = PIECE.HULL;
const E = PIECE.ENGINE;
const W = PIECE.WEAPON;
const S = PIECE.SHIELD;

// Compact ship templates: list of [type, ox, oy]. Core must be at (0,0).
const TEMPLATES = {
  scout: [
    [C, 0, 0],
    [E, 0, 1],
    [W, 0, -1],
  ],
  cruiser: [
    [C, 0, 0],
    [S, 0, -1],
    [H, 0, 1],
    [E, 0, 2],
    [W, -1, 0],
    [W, 1, 0],
  ],
  gunship: [
    [C, 0, 0],
    [E, 0, 1],
    [H, 0, -1],
    [W, -1, -1],
    [W, 1, -1],
    [S, -1, 0],
    [S, 1, 0],
  ],
};

function makeShip(owner, name, corePos, facing) {
  const pieces = TEMPLATES[name].map(([type, ox, oy]) => ({ type, ox, oy }));
  return new Ship(owner, corePos, pieces, facing);
}

// Two mirrored fleets: player 0 on the left facing right, player 1 on the right
// facing left.
export function defaultFleet() {
  return [
    ...placeFleet(0, [TEMPLATES.cruiser, TEMPLATES.scout, TEMPLATES.gunship]),
    ...placeFleet(1, [TEMPLATES.cruiser, TEMPLATES.scout, TEMPLATES.gunship]),
  ];
}

// Auto-position a fleet for one player. Each entry is a list of {type,ox,oy}
// (or [type,ox,oy] tuples). Player 0 starts on the left facing right, player 1
// on the right facing left. Ships are stacked down their column, skipping rows
// that would collide with already-placed ships or the board edge.
export function placeFleet(owner, pieceSets) {
  const facing = owner === 0 ? 1 : 3;
  const columns = owner === 0 ? [5, 8, 3] : [GRID.cols - 6, GRID.cols - 9, GRID.cols - 4];
  const placed = [];
  const occupied = new Set();
  const fits = (ship) =>
    ship.cells().every(
      (c) =>
        c.x >= 0 &&
        c.y >= 0 &&
        c.x < GRID.cols &&
        c.y < GRID.rows &&
        !occupied.has(`${c.x},${c.y}`)
    );

  for (const set of pieceSets) {
    const pieces = set.map((p) =>
      Array.isArray(p) ? { type: p[0], ox: p[1], oy: p[2] } : { type: p.type, ox: p.ox, oy: p.oy }
    );
    let done = false;
    for (const col of columns) {
      for (let row = 2; row < GRID.rows - 2 && !done; row++) {
        const ship = new Ship(owner, { x: col, y: row }, pieces, facing);
        if (fits(ship)) {
          for (const c of ship.cells()) occupied.add(`${c.x},${c.y}`);
          placed.push(ship);
          done = true;
        }
      }
      if (done) break;
    }
  }
  return placed;
}

// Build a Game from two player fleets, each a list of piece-sets from the builder.
export function gameFromFleets(fleet0, fleet1) {
  return new Game([...placeFleet(0, fleet0), ...placeFleet(1, fleet1)]);
}

export { FLEET };
