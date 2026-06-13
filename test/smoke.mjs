// smoke.mjs — DOM-free tests for the rules engine. Run: node test/smoke.mjs
import { Board } from '../src/board.js';
import { Ship } from '../src/ship.js';
import { resolveShot } from '../src/combat.js';
import { Game } from '../src/game.js';
import { PIECE } from '../src/constants.js';

let passed = 0;
let failed = 0;
function ok(name, cond) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}`);
  }
}

const C = PIECE.CORE;
const H = PIECE.HULL;
const E = PIECE.ENGINE;
const W = PIECE.WEAPON;
const S = PIECE.SHIELD;

function makeBoard(ships) {
  const b = new Board(28, 18);
  return b;
}

// 1. Move budget equals engine count.
{
  const s = new Ship(0, { x: 5, y: 5 }, [
    { type: C, ox: 0, oy: 0 },
    { type: E, ox: 0, oy: 1 },
    { type: E, ox: 1, oy: 0 },
    { type: W, ox: 0, oy: -1 },
  ]);
  ok('move budget == engine count', s.moveBudget === 2);
}

// 2. A plain hit removes a piece and spawns debris.
{
  const s = new Ship(0, { x: 10, y: 10 }, [
    { type: C, ox: 0, oy: 0 },
    { type: H, ox: 1, oy: 0 }, // world (11,10)
  ]);
  const b = makeBoard([s]);
  const ev = resolveShot(b, [s], { x: 15, y: 10 }, { dx: -1, dy: 0 });
  ok('hit registered', ev.result === 'hit' && ev.targetType === H);
  ok('piece removed', s.pieceAt(11, 10) === undefined);
  ok('debris spawned at hit cell', b.debrisAt(11, 10) !== null);
}

// 3. An adjacent shield absorbs the hit; the targeted piece survives.
{
  const s = new Ship(0, { x: 10, y: 10 }, [
    { type: C, ox: 0, oy: 0 },
    { type: E, ox: 1, oy: 0 }, // world (11,10) — the target
    { type: S, ox: 1, oy: 1 }, // world (11,11) — adjacent shield
  ]);
  const b = makeBoard([s]);
  const ev = resolveShot(b, [s], { x: 15, y: 10 }, { dx: -1, dy: 0 });
  ok('shot was shielded', ev.shielded === true);
  ok('target engine survived', s.pieceAt(11, 10) !== undefined);
  ok('shield consumed', s.pieceAt(11, 11) === undefined);
  ok('shield became debris', b.debrisAt(11, 11) !== null);
}

// 4. Destroying the core destroys the whole ship (everything -> debris).
{
  const s = new Ship(0, { x: 10, y: 10 }, [
    { type: C, ox: 0, oy: 0 }, // world (10,10)
    { type: E, ox: 0, oy: 1 }, // world (10,11)
  ]);
  const b = makeBoard([s]);
  const ev = resolveShot(b, [s], { x: 10, y: 5 }, { dx: 0, dy: 1 });
  ok('ship destroyed via core', ev.destroyedShip === true && s.isDestroyed());
  ok('core -> debris', b.debrisAt(10, 10) !== null);
  ok('remaining piece -> debris', b.debrisAt(10, 11) !== null);
}

// 5. Severing a connector drifts the disconnected cluster into debris.
{
  const s = new Ship(0, { x: 10, y: 10 }, [
    { type: C, ox: 0, oy: 0 }, // (10,10)
    { type: H, ox: 0, oy: 1 }, // (10,11) — connector
    { type: E, ox: 0, oy: 2 }, // (10,12) — only attached via the hull
  ]);
  const b = makeBoard([s]);
  // Approach from the left along row 11 so we hit the hull, not the core.
  const ev = resolveShot(b, [s], { x: 5, y: 11 }, { dx: 1, dy: 0 });
  ok('hull removed', s.pieceAt(10, 11) === undefined);
  ok('disconnected engine pruned', s.pieceAt(10, 12) === undefined);
  ok('engine drifted to debris', b.debrisAt(10, 12) !== null);
  ok('core survives', !s.isDestroyed() && s.pieceAt(10, 10) !== undefined);
}

// 6. Game movement + turn flow + win check.
{
  const a = new Ship(0, { x: 5, y: 5 }, [
    { type: C, ox: 0, oy: 0 },
    { type: E, ox: 0, oy: 1 },
  ]);
  const enemy = new Ship(1, { x: 20, y: 5 }, [{ type: C, ox: 0, oy: 0 }]);
  const g = new Game([a, enemy]);
  ok('budget set at turn start', a.movesLeft === 1);
  const before = a.corePos.x;
  // ship a faces up (0) by default; rotate to face right then move.
  g.rotate(a, 1); // costs the 1 move
  ok('rotation consumed move', a.movesLeft === 0);
  ok('cannot move with no budget', g.moveForward(a) === false);
  g.startTurn(0); // refresh
  ok('budget refreshed', a.movesLeft === 1);
  ok('move forward advances east', g.moveForward(a) && a.corePos.x === before + 1);
  ok('no winner yet', g.winner() === null);
  // Wipe enemy core directly to test win detection.
  enemy.removePieceAt(20, 5);
  g.ships = g.ships.filter((sh) => !sh.isDestroyed());
  ok('player 0 wins when enemy core gone', g.winner() && g.winner().player === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
