// main.js — app bootstrap: screen state machine (builder <-> battle), input
// handling, and DOM wiring. Game rules live in the pure modules; drawing lives
// in renderer.js. This file is the glue.

import {
  GRID,
  PIECE_LIST,
  PIECE_INFO,
  PIECE_GLYPH,
  PLAYER_COLOR,
  DIRS,
} from './constants.js';
import { Renderer } from './renderer.js';
import { Builder } from './builder.js';
import { Game, defaultFleet, gameFromFleets } from './game.js';

const $ = (id) => document.getElementById(id);

const canvas = $('canvas');
const renderer = new Renderer(canvas);
const builder = new Builder(renderer);

const state = {
  screen: 'builder', // 'builder' | 'battle'
  game: null,
  selected: null,
  shotFx: null, // { from, to, color, until }
};

// ---------------------------------------------------------------------------
// Builder screen
// ---------------------------------------------------------------------------

function buildPalette() {
  const wrap = $('palette');
  wrap.innerHTML = '';
  for (const type of PIECE_LIST) {
    const info = PIECE_INFO[type];
    const btn = document.createElement('button');
    btn.className = 'palette-item' + (type === builder.tool ? ' active' : '');
    btn.dataset.type = type;
    btn.innerHTML = `
      <span class="glyph">${PIECE_GLYPH[type] || '▢'}</span>
      <span><span class="pi-label">${info.label}</span>
      <span class="pi-rule">${info.rule}</span></span>`;
    btn.addEventListener('click', () => {
      builder.selectTool(type);
      updateBuilder();
    });
    wrap.appendChild(btn);
  }
}

function updateBuilder() {
  $('builder-who').textContent = PLAYER_COLOR[builder.buildingPlayer].name;
  $('parts-left').textContent = builder.partsLeft();
  $('ship-count').textContent = builder.fleets[builder.buildingPlayer].length;
  $('builder-status').textContent = builder.status;
  for (const btn of document.querySelectorAll('.palette-item')) {
    btn.classList.toggle('active', btn.dataset.type === builder.tool);
    btn.querySelector('.glyph').style.background = PLAYER_COLOR[builder.buildingPlayer].base;
  }
}

function bindBuilder() {
  buildPalette();

  canvas.addEventListener('click', (e) => {
    if (state.screen !== 'builder') return;
    const c = renderer.cellAt(e.clientX, e.clientY);
    if (c) {
      builder.clickCell(c.x, c.y);
      updateBuilder();
    }
  });

  $('btn-addship').addEventListener('click', () => {
    builder.addShip();
    updateBuilder();
  });
  $('btn-clear').addEventListener('click', () => {
    builder.clearGrid();
    updateBuilder();
  });
  $('btn-done').addEventListener('click', () => {
    const result = builder.finish();
    if (result === 'next') {
      updateBuilder();
    } else if (result === 'done') {
      startBattle(gameFromFleets(builder.fleets[0], builder.fleets[1]));
    } else {
      updateBuilder();
    }
  });
  $('btn-default').addEventListener('click', () => {
    startBattle(new Game(defaultFleet()));
  });
}

// ---------------------------------------------------------------------------
// Battle screen
// ---------------------------------------------------------------------------

function startBattle(game) {
  state.game = game;
  state.selected = null;
  state.screen = 'battle';
  state.shotFx = null;
  renderer.size(GRID.cols, GRID.rows, GRID.cell);
  $('panel-builder').classList.add('hidden');
  $('panel-battle').classList.remove('hidden');
  $('win-overlay').classList.add('hidden');
  fillLegend();
  setStatus('');
  updateBattle();
}

function fillLegend() {
  const ul = $('legend-list');
  ul.innerHTML = '';
  for (const type of PIECE_LIST) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${PIECE_INFO[type].label}:</strong> ${PIECE_INFO[type].rule}`;
    ul.appendChild(li);
  }
}

function setStatus(msg) {
  $('battle-status').textContent = msg;
}

function curPlayerName() {
  return PLAYER_COLOR[state.game.currentPlayer].name;
}

function selectShip(ship) {
  state.selected = ship && ship.owner === state.game.currentPlayer ? ship : null;
  updateBattle();
}

function updateBattle() {
  const g = state.game;
  const banner = $('turn-banner');
  banner.textContent = `${curPlayerName()}'s turn`;
  banner.className = `p${g.currentPlayer}`;

  const info = $('ship-info');
  const actions = $('actions');
  const s = state.selected;

  if (!s || s.isDestroyed()) {
    state.selected = null;
    info.innerHTML = '<p class="hint">Click one of your ships to select it.</p>';
    actions.classList.add('hidden');
  } else {
    info.innerHTML = `
      <strong>Selected ship</strong>
      <div class="stat-row">
        <span class="chip">⚙ Engines: ${s.engineCount}</span>
        <span class="chip">✖ Weapons: ${s.weaponCount}</span>
        <span class="chip">◈ Shields: ${s.shieldCount}</span>
        <span class="chip">Size: ${s.size}</span>
      </div>
      <div class="stat-row">
        <span class="chip">Moves left: <strong>${s.movesLeft}</strong> / ${s.moveBudget}</span>
      </div>`;
    actions.classList.remove('hidden');

    $('btn-move').disabled = !g.canMoveForward(s);
    $('btn-rotl').disabled = !g.canRotate(s, -1);
    $('btn-rotr').disabled = !g.canRotate(s, 1);
    const weaponsLeft = g.unfiredWeapons(s).length;
    $('weapons-left').textContent = weaponsLeft;
    for (const id of ['fire-up', 'fire-down', 'fire-left', 'fire-right']) {
      $(id).disabled = weaponsLeft === 0;
    }
  }

  checkWin();
}

function checkWin() {
  const w = state.game.winner();
  if (!w) return;
  const overlay = $('win-overlay');
  $('win-text').textContent = w.draw
    ? 'Mutual destruction — draw!'
    : `${PLAYER_COLOR[w.player].name} wins!`;
  overlay.classList.remove('hidden');
}

// Fire the next ready weapon of the selected ship in direction index dirIdx.
function fireDir(dirIdx) {
  const g = state.game;
  const s = state.selected;
  if (!s) return;
  const ready = g.unfiredWeapons(s);
  if (ready.length === 0) return;
  const weapon = ready[0];
  const origin = s.worldCellOf(weapon);
  const dir = DIRS[dirIdx];
  const ev = g.fireWeapon(s, weapon, dir);
  if (!ev) return;

  // Shot effect: laser from the weapon to where it landed (or off-board edge).
  let end;
  if (ev.result === 'miss') {
    end = edgeCell(origin, dir);
    setStatus('Shot missed into open space.');
  } else if (ev.result === 'debris-cleared') {
    end = { x: ev.x, y: ev.y };
    setStatus('Cleared some debris.');
  } else {
    end = { x: ev.x, y: ev.y };
    if (ev.shielded) setStatus('Hit absorbed by a shield!');
    else if (ev.destroyedShip) setStatus('Direct hit — enemy ship destroyed!');
    else setStatus(`Knocked off a ${ev.targetType} — it becomes debris.`);
  }
  state.shotFx = {
    from: origin,
    to: end,
    color: PLAYER_COLOR[s.owner].light,
    until: performance.now() + 320,
  };
  updateBattle();
}

function edgeCell(origin, dir) {
  let x = origin.x;
  let y = origin.y;
  while (x + dir.dx >= 0 && y + dir.dy >= 0 && x + dir.dx < GRID.cols && y + dir.dy < GRID.rows) {
    x += dir.dx;
    y += dir.dy;
  }
  return { x, y };
}

function bindBattle() {
  canvas.addEventListener('click', (e) => {
    if (state.screen !== 'battle') return;
    const c = renderer.cellAt(e.clientX, e.clientY);
    if (!c) return;
    const occ = state.game.board.occupantAt(state.game.ships, c.x, c.y);
    if (occ && occ.kind === 'ship') selectShip(occ.ship);
  });

  $('btn-move').addEventListener('click', () => {
    state.game.moveForward(state.selected);
    updateBattle();
  });
  $('btn-rotl').addEventListener('click', () => {
    state.game.rotate(state.selected, -1);
    updateBattle();
  });
  $('btn-rotr').addEventListener('click', () => {
    state.game.rotate(state.selected, 1);
    updateBattle();
  });
  $('fire-up').addEventListener('click', () => fireDir(0));
  $('fire-right').addEventListener('click', () => fireDir(1));
  $('fire-down').addEventListener('click', () => fireDir(2));
  $('fire-left').addEventListener('click', () => fireDir(3));

  $('btn-endturn').addEventListener('click', () => {
    state.game.endTurn();
    state.selected = null;
    setStatus('');
    updateBattle();
  });

  $('btn-rematch').addEventListener('click', () => {
    builder.reset();
    state.screen = 'builder';
    $('panel-battle').classList.add('hidden');
    $('panel-builder').classList.remove('hidden');
    $('win-overlay').classList.add('hidden');
    updateBuilder();
  });
}

// ---------------------------------------------------------------------------
// Render loop
// ---------------------------------------------------------------------------

function drawBattle() {
  const g = state.game;
  renderer.size(GRID.cols, GRID.rows, GRID.cell);
  renderer.clear();
  renderer.drawGrid();

  for (const d of g.board.debris.values()) renderer.drawDebris(d.x, d.y);

  for (const s of g.ships) {
    for (const cell of s.cells()) renderer.drawPiece(cell.x, cell.y, s.owner, cell.type);
    renderer.drawFacing(s);
  }

  if (state.selected && !state.selected.isDestroyed()) {
    renderer.outlineCells(state.selected.cells(), '#ffd166');
    if (g.canMoveForward(state.selected)) {
      const d = state.selected.forwardDir();
      const cells = state.selected.projectCells(
        { x: state.selected.corePos.x + d.dx, y: state.selected.corePos.y + d.dy },
        state.selected.facing
      );
      renderer.outlineCells(cells, 'rgba(120,255,160,0.5)');
    }
  }

  if (state.shotFx) {
    if (performance.now() < state.shotFx.until) {
      renderer.drawShot(state.shotFx.from, state.shotFx.to, state.shotFx.color);
    } else {
      state.shotFx = null;
    }
  }
}

function loop() {
  if (state.screen === 'builder') builder.draw();
  else if (state.game) drawBattle();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

bindBuilder();
bindBattle();
updateBuilder();
requestAnimationFrame(loop);
