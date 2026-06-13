// combat.js — resolve a single weapon shot. Pure logic, no DOM.
//
// Rules:
//   * The shot travels straight until it hits the first solid object.
//   * Debris: the shot clears that debris cell.
//   * Ship piece: if a friendly SHIELD sits orthogonally adjacent, the shield is
//     consumed instead (it becomes debris) and the piece survives. Otherwise the
//     piece itself is destroyed (becomes debris).
//   * Destroying the CORE destroys the whole ship (every remaining piece -> debris).
//   * After any removal, pieces no longer connected to the core break off and
//     also become debris.
//
// All removed pieces are turned into debris on the board.

import { PIECE } from './constants.js';

// board: Board, ships: Ship[], origin: {x,y} (the firing weapon cell), dir: {dx,dy}
// Returns an event object describing the outcome (for UI/log).
export function resolveShot(board, ships, origin, dir) {
  const hit = board.raycast(ships, origin.x, origin.y, dir);

  if (hit.kind === 'miss') {
    return { result: 'miss', from: origin, dir };
  }

  if (hit.kind === 'debris') {
    board.removeDebris(hit.x, hit.y);
    return { result: 'debris-cleared', from: origin, dir, x: hit.x, y: hit.y };
  }

  // hit.kind === 'ship'
  const ship = hit.ship;
  const target = hit.piece;
  const event = {
    result: 'hit',
    from: origin,
    dir,
    x: hit.x,
    y: hit.y,
    targetType: target.type,
    shielded: false,
    destroyedShip: false,
    debris: [],
  };

  const shield = ship.adjacentShield(target);
  if (shield) {
    // Shield sacrifices itself; the targeted piece survives.
    const sc = ship.worldCellOf(shield);
    ship.removePieceAt(sc.x, sc.y);
    board.addDebris(sc.x, sc.y, shield.type);
    event.shielded = true;
    event.debris.push({ x: sc.x, y: sc.y, type: shield.type });
  } else {
    // The piece is destroyed.
    const wasCore = target.type === PIECE.CORE;
    ship.removePieceAt(hit.x, hit.y);
    board.addDebris(hit.x, hit.y, target.type);
    event.debris.push({ x: hit.x, y: hit.y, type: target.type });
    if (wasCore) event.destroyedShip = true;
  }

  // Pieces severed from the core (or everything, if the core is gone) drift off
  // as debris.
  const pruned = ship.pruneDisconnected();
  for (const p of pruned) {
    board.addDebris(p.x, p.y, p.type);
    event.debris.push({ x: p.x, y: p.y, type: p.type });
  }
  if (ship.isDestroyed()) event.destroyedShip = true;

  return event;
}
