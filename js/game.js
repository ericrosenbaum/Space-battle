/* ==========================================================================
   game.js — LEGO fleet tactics with continuous maneuvers.

   Core constraint set: NO grid, NO discrete steps. Each activation you plot
   one continuous maneuver — the drag direction becomes the new heading
   (clamped to the ship's turn arc) and the drag length becomes the thrust
   distance (clamped to its drive rating) — then resolve gunnery.
   ========================================================================== */

const WORLD_W = 1700;
const WORLD_H = 1100;

const canvas = document.getElementById('battlefield');
const ctx = canvas.getContext('2d');

/* ---------- view transform (letterboxed world -> screen) ---------- */

let view = { scale: 1, ox: 0, oy: 0 };
const DPR = Math.min(window.devicePixelRatio || 1, 2.5); // cap for mobile GPU sanity

function resize() {
  canvas.width = window.innerWidth * DPR;
  canvas.height = window.innerHeight * DPR;
  const scale = Math.min(canvas.width / WORLD_W, canvas.height / WORLD_H);
  view.scale = scale;
  view.ox = (canvas.width - WORLD_W * scale) / 2;
  view.oy = (canvas.height - WORLD_H * scale) / 2;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));
resize();

function toWorld(clientX, clientY) {
  return {
    x: (clientX * DPR - view.ox) / view.scale,
    y: (clientY * DPR - view.oy) / view.scale,
  };
}

/* ---------- math helpers ---------- */

function normAng(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- persistent starfield ---------- */

const stars = [];
(function makeStars() {
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 4294967296);
  for (let i = 0; i < 260; i++) {
    stars.push({ x: rnd() * WORLD_W, y: rnd() * WORLD_H, r: rnd() * 1.4 + 0.3, a: 0.25 + rnd() * 0.6, tw: rnd() * 6 });
  }
})();

/* ---------- game state ---------- */

const state = {
  ships: [],
  debris: [],
  beams: [],
  sparks: [],
  floaters: [], // floating text
  phase: 'select', // select | move | fire | anim | gameover
  currentTeam: 0,
  round: 1,
  selected: null,
  hovered: null,
  ghost: null, // {x, y, angle, dist, valid}
  fireTargets: [],
  aiEnabled: true,
  aiTimers: [],
  animQueue: null,
  mouse: { x: -9999, y: -9999 },
};

function newGame() {
  state.aiTimers.forEach(clearTimeout);
  state.aiTimers = [];
  state.ships = [...buildFleet(0), ...buildFleet(1)];
  state.debris = [];
  state.beams = [];
  state.sparks = [];
  state.floaters = [];
  state.phase = 'select';
  state.currentTeam = 0;
  state.round = 1;
  state.selected = null;
  state.ghost = null;
  state.fireTargets = [];
  state.animQueue = null;
  document.getElementById('gameOver').hidden = true;
  updateHud();
  maybeRunAI();
}

/* ---------- HUD ---------- */

const teamChip = document.getElementById('teamChip');
const phaseText = document.getElementById('phaseText');
const roundText = document.getElementById('roundText');
const holdFireBtn = document.getElementById('holdFireBtn');
const panel = document.getElementById('panel');

function updateHud() {
  const pal = PALETTES[state.currentTeam];
  teamChip.textContent = pal.name;
  teamChip.className = `chip team${state.currentTeam}`;
  roundText.textContent = `Round ${state.round}`;
  holdFireBtn.hidden = state.phase !== 'fire' || isAITurn();

  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  let txt = '';
  if (state.phase === 'select') txt = isAITurn() ? 'enemy fleet maneuvering…' : (coarse ? 'tap a ship to activate' : 'select a ship to activate');
  else if (state.phase === 'move') txt = coarse ? 'drag the maneuver out, release to burn' : 'plot maneuver — drag sets heading (turn arc) and distance (drive rating), click to burn';
  else if (state.phase === 'fire') txt = state.fireTargets.length ? (coarse ? 'weapons hot — tap a highlighted target' : 'weapons hot — click a highlighted target') : 'no targets in arc';
  else if (state.phase === 'anim') txt = 'executing…';
  phaseText.textContent = txt;
}

function showPanel(ship) {
  if (!ship) { panel.hidden = true; return; }
  panel.hidden = false;
  document.getElementById('panelName').textContent = ship.label;
  document.getElementById('panelClass').textContent =
    `${ship.cls.name} — ${PALETTES[ship.team].name}`;
  document.getElementById('panelStats').innerHTML =
    `Drive: <b>${Math.round(ship.maxMove())}</b> units &nbsp; Turn arc: <b>${Math.round((ship.maxTurnRad() * 180) / Math.PI)}&deg;</b><br>` +
    `Weapons: <b>${ship.weapons().length}</b> live`;
  const ul = document.getElementById('panelParts');
  ul.innerHTML = '';
  for (const p of ship.parts) {
    const li = document.createElement('li');
    const frac = p.hp / p.maxHp;
    if (p.hp <= 0) li.className = 'dead';
    else if (frac < 1) li.className = 'hurt';
    const hue = Math.round(frac * 110);
    li.innerHTML = `<span style="width:118px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.name}</span>` +
      `<span class="hpBar"><span class="hpFill" style="width:${Math.max(0, frac) * 100}%;background:hsl(${hue},70%,50%)"></span></span>`;
    ul.appendChild(li);
  }
}

/* ---------- turn / activation flow ---------- */

function isAITurn() {
  return state.aiEnabled && state.currentTeam === 1;
}

function teamShips(team) {
  return state.ships.filter((s) => s.alive && s.team === team);
}

function unactivated(team) {
  return teamShips(team).filter((s) => !s.activated);
}

function endActivation(ship) {
  ship.activated = true;
  state.selected = null;
  state.ghost = null;
  state.fireTargets = [];

  // victory check
  for (const t of [0, 1]) {
    if (teamShips(t).length === 0) {
      gameOver(1 - t);
      return;
    }
  }

  // next team: alternate if the other side still has ships to activate
  const other = 1 - state.currentTeam;
  if (unactivated(other).length) state.currentTeam = other;
  else if (!unactivated(state.currentTeam).length) {
    // round over — everyone reset, alternate the initiative
    state.ships.forEach((s) => (s.activated = false));
    state.round++;
    state.currentTeam = (state.round + 1) % 2;
  }
  state.phase = 'select';
  updateHud();
  maybeRunAI();
}

function gameOver(winner) {
  state.phase = 'gameover';
  const el = document.getElementById('gameOver');
  el.hidden = false;
  document.getElementById('gameOverTitle').textContent = `${PALETTES[winner].name} fleet wins!`;
  document.getElementById('gameOverSub').textContent =
    `The ${PALETTES[1 - winner].name} fleet has been reduced to loose bricks. Round ${state.round}.`;
  updateHud();
}

/* ---------- continuous maneuver plotting ----------
   The single mechanic at the heart of the game: mouse position defines a
   desired displacement; heading clamps to the turn arc, length clamps to
   the drive rating. Turning in place = short drag. */

function computeGhost(ship, mx, my) {
  const dx = mx - ship.x;
  const dy = my - ship.y;
  const rawDist = Math.hypot(dx, dy);
  const maxTurn = ship.maxTurnRad();
  const maxMove = ship.maxMove();

  const desired = rawDist < 4 ? ship.angle : Math.atan2(dy, dx);
  const delta = clamp(normAng(desired - ship.angle), -maxTurn, maxTurn);
  const heading = ship.angle + delta;
  // dead zone near the ship = turn in place
  const d = rawDist < ship.radius * 0.8 ? 0 : clamp(rawDist, 0, maxMove);

  const gx = ship.x + Math.cos(heading) * d;
  const gy = ship.y + Math.sin(heading) * d;

  // validity: inside world, not overlapping another ship
  let valid = gx > 60 && gx < WORLD_W - 60 && gy > 60 && gy < WORLD_H - 60;
  if (valid) {
    for (const o of state.ships) {
      if (o === ship || !o.alive) continue;
      if (Math.hypot(o.x - gx, o.y - gy) < (o.radius + ship.radius) * 0.85) { valid = false; break; }
    }
  }
  return { x: gx, y: gy, angle: heading, dist: d, delta, valid };
}

function commitMove(ship, ghost) {
  state.phase = 'anim';
  updateHud();
  const from = { x: ship.x, y: ship.y, angle: ship.angle };
  const durTurn = 260 + (Math.abs(ghost.delta) * 500) / Math.PI;
  const durMove = 260 + ghost.dist * 2.2;
  state.animQueue = {
    ship, from, to: ghost,
    t0: performance.now(),
    durTurn, durMove,
    done: () => beginFirePhase(ship),
  };
}

function stepAnim(now) {
  const a = state.animQueue;
  if (!a) return;
  const t = now - a.t0;
  const s = a.ship;
  if (t < a.durTurn) {
    // rotate first…
    const k = easeInOut(t / a.durTurn);
    s.angle = a.from.angle + normAng(a.to.angle - a.from.angle) * k;
    s.thrust = 0.25;
  } else if (t < a.durTurn + a.durMove) {
    // …then burn along the new heading
    s.angle = a.to.angle;
    const k = easeInOut((t - a.durTurn) / a.durMove);
    s.x = lerp(a.from.x, a.to.x, k);
    s.y = lerp(a.from.y, a.to.y, k);
    s.thrust = a.to.dist > 1 ? 1 : 0.25;
  } else {
    s.x = a.to.x; s.y = a.to.y; s.angle = a.to.angle; s.thrust = 0;
    const done = a.done;
    state.animQueue = null;
    done();
  }
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/* ---------- gunnery ---------- */

function targetsInEnvelope(ship) {
  const out = [];
  for (const e of state.ships) {
    if (!e.alive || e.team === ship.team) continue;
    const d = dist(ship, e);
    const bearing = Math.abs(normAng(Math.atan2(e.y - ship.y, e.x - ship.x) - ship.angle));
    const can = ship.weapons().some((w) =>
      d <= w.weapon.range + e.radius * 0.5 && bearing <= (w.weapon.arc * Math.PI) / 180);
    if (can) out.push(e);
  }
  return out;
}

function beginFirePhase(ship) {
  state.fireTargets = targetsInEnvelope(ship);
  if (!state.fireTargets.length) {
    state.phase = 'anim';
    updateHud();
    setTimeout(() => endActivation(ship), 350);
    return;
  }
  state.phase = 'fire';
  updateHud();
  if (isAITurn()) return; // AI picks its own target
}

function fireAt(ship, target) {
  state.phase = 'anim';
  state.fireTargets = [];
  updateHud();
  const shots = [];
  for (const w of ship.weapons()) {
    const d = dist(ship, target);
    const bearing = Math.abs(normAng(Math.atan2(target.y - ship.y, target.x - ship.x) - ship.angle));
    if (d > w.weapon.range + target.radius * 0.5) continue;
    if (bearing > (w.weapon.arc * Math.PI) / 180) continue;
    shots.push(w);
  }
  shots.forEach((w, i) => {
    const timer = setTimeout(() => resolveShot(ship, w, target), i * 160);
    state.aiTimers.push(timer);
  });
  const endTimer = setTimeout(() => endActivation(ship), shots.length * 160 + 600);
  state.aiTimers.push(endTimer);
}

function resolveShot(ship, w, target) {
  if (!ship.alive || !target.alive || w.hp <= 0) return;
  const m = ship.muzzleWorldPos(w);
  const d = dist(ship, target);
  const acc = clamp(0.97 - 0.6 * (d / w.weapon.range), 0.25, 0.97);
  const hit = Math.random() < acc;
  const color = w.type === 'heavy' ? '#ff8c1a' : '#ff4b3a';

  if (hit) {
    // impact on target rim toward the shooter
    const ang = Math.atan2(m.y - target.y, m.x - target.x);
    const ix = target.x + Math.cos(ang) * target.radius * 0.5 + (Math.random() - 0.5) * 10;
    const iy = target.y + Math.sin(ang) * target.radius * 0.5 + (Math.random() - 0.5) * 10;
    state.beams.push({ x1: m.x, y1: m.y, x2: ix, y2: iy, color, t0: performance.now(), life: 320 });
    spawnSparks(ix, iy, color, 10);
    applyDamage(target, w.weapon.dmg, m.x, m.y);
  } else {
    // beam sails past the target
    const ang = Math.atan2(target.y - m.y, target.x - m.x) + (Math.random() - 0.5) * 0.22;
    const over = d + 120 + Math.random() * 120;
    state.beams.push({ x1: m.x, y1: m.y, x2: m.x + Math.cos(ang) * over, y2: m.y + Math.sin(ang) * over, color, t0: performance.now(), life: 320 });
    addFloater(target.x, target.y - target.radius - 8, 'miss', '#9aa5bc');
  }
}

/* Damage lands on a random living brick, weighted toward the impact side. */
function applyDamage(ship, dmg, fromX, fromY) {
  const living = ship.livingParts();
  if (!living.length) return;
  const entryAng = Math.atan2(fromY - ship.y, fromX - ship.x);
  const ex = ship.x + Math.cos(entryAng) * ship.radius;
  const ey = ship.y + Math.sin(entryAng) * ship.radius;

  let total = 0;
  const weights = living.map((p) => {
    const wp = ship.partWorldPos(p);
    const w = 1 / (1 + Math.hypot(wp.x - ex, wp.y - ey) / STUD);
    total += w;
    return w;
  });
  let roll = Math.random() * total;
  let part = living[living.length - 1];
  for (let i = 0; i < living.length; i++) {
    roll -= weights[i];
    if (roll <= 0) { part = living[i]; break; }
  }

  part.hp -= dmg;
  const wp = ship.partWorldPos(part);
  addFloater(wp.x, wp.y - 12, `-${dmg}`, '#ffb03a');

  if (part.hp <= 0) {
    part.hp = 0;
    breakOffPart(ship, part);
    if (part.type === 'cockpit') destroyShip(ship);
  }
  if (state.selected === ship || state.hovered === ship) showPanel(ship);
}

/* A destroyed brick pops off and tumbles away — it's LEGO all the way down. */
function breakOffPart(ship, part, boost) {
  const wp = ship.partWorldPos(part);
  const away = Math.atan2(wp.y - ship.y, wp.x - ship.x) + (Math.random() - 0.5) * 1.2;
  const sp = (boost ? 60 : 26) + Math.random() * 40;
  state.debris.push({
    part: { ...part, hp: part.maxHp * 0.4 }, // draw it scuffed
    pal: PALETTES[ship.team],
    x: wp.x, y: wp.y,
    vx: Math.cos(away) * sp, vy: Math.sin(away) * sp,
    angle: ship.angle, vr: (Math.random() - 0.5) * 3.4,
    t0: performance.now(), life: 6000 + Math.random() * 4000,
  });
  spawnSparks(wp.x, wp.y, '#ffc266', 6);
}

function destroyShip(ship) {
  ship.alive = false;
  for (const p of ship.parts) {
    if (p.hp > 0) { p.hp = 0; breakOffPart(ship, p, true); }
  }
  spawnSparks(ship.x, ship.y, '#ffdd88', 26);
  state.beams.push({ // white flash ring drawn as a special beam
    ring: true, x1: ship.x, y1: ship.y, r: ship.radius * 2.2, t0: performance.now(), life: 500,
  });
  addFloater(ship.x, ship.y, `${ship.label} destroyed`, '#ff6b5e');
  if (state.fireTargets.includes(ship)) state.fireTargets = state.fireTargets.filter((s) => s !== ship);
}

function spawnSparks(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 30 + Math.random() * 140;
    state.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, t0: performance.now(), life: 350 + Math.random() * 450 });
  }
}

function addFloater(x, y, text, color) {
  state.floaters.push({ x, y, text, color, t0: performance.now(), life: 1300 });
}

/* ---------- simple AI for team 1 ---------- */

function maybeRunAI() {
  if (state.phase !== 'select' || !isAITurn()) return;
  const timer = setTimeout(aiActivate, 650);
  state.aiTimers.push(timer);
}

function aiActivate() {
  if (state.phase !== 'select' || !isAITurn()) return;
  const pool = unactivated(1);
  if (!pool.length) return;
  const enemies = teamShips(0);
  if (!enemies.length) return;

  // activate the ship closest to an enemy
  let ship = pool[0], best = Infinity;
  for (const s of pool) {
    for (const e of enemies) {
      const d = dist(s, e);
      if (d < best) { best = d; ship = s; }
    }
  }
  let target = enemies[0];
  best = Infinity;
  for (const e of enemies) {
    const d = dist(ship, e);
    if (d < best) { best = d; target = e; }
  }

  state.selected = ship;
  showPanel(ship);

  // ideal standoff: ~65% of the longest gun's range
  const ranges = ship.weapons().map((w) => w.weapon.range);
  const standoff = ranges.length ? Math.max(...ranges) * 0.65 : 200;
  const dToT = dist(ship, target);
  const advance = clamp(dToT - standoff, 0, ship.maxMove());

  // probe along the clamped heading, backing off if the spot is blocked
  let ghost = null;
  for (const frac of [1, 0.75, 0.5, 0.25, 0]) {
    const desired = Math.atan2(target.y - ship.y, target.x - ship.x);
    const delta = clamp(normAng(desired - ship.angle), -ship.maxTurnRad(), ship.maxTurnRad());
    const heading = ship.angle + delta;
    const d = advance * frac;
    const g = {
      x: clamp(ship.x + Math.cos(heading) * d, 70, WORLD_W - 70),
      y: clamp(ship.y + Math.sin(heading) * d, 70, WORLD_H - 70),
      angle: heading, dist: d, delta, valid: true,
    };
    let blocked = false;
    for (const o of state.ships) {
      if (o === ship || !o.alive) continue;
      if (Math.hypot(o.x - g.x, o.y - g.y) < (o.radius + ship.radius) * 0.85) { blocked = true; break; }
    }
    if (!blocked) { ghost = g; break; }
  }
  if (!ghost) ghost = { x: ship.x, y: ship.y, angle: ship.angle, dist: 0, delta: 0, valid: true };

  commitMove(ship, ghost);
  // after the move animation, beginFirePhase runs; hook AI target choice
  const origDone = state.animQueue.done;
  state.animQueue.done = () => {
    origDone();
    if (state.phase === 'fire') {
      const targets = state.fireTargets;
      if (targets.length) {
        // prefer the target it can hurt hardest (closest)
        let t = targets[0], bd = Infinity;
        for (const e of targets) {
          const d = dist(ship, e);
          if (d < bd) { bd = d; t = e; }
        }
        const timer = setTimeout(() => fireAt(ship, t), 420);
        state.aiTimers.push(timer);
      }
    }
  };
}

/* ---------- input: mouse and touch through pointer events ----------
   Mouse keeps the desktop flow (click to select, glide, click to burn).
   Touch is drag-native: press your ship, drag the maneuver out, release
   to burn. A release that plots nothing keeps the ship selected so you
   can drag again. */

let touchDrag = false;

function pickShip(w, slopPx, pred) {
  const slop = (slopPx * DPR) / view.scale; // css px -> world units
  let best = null, bestD = Infinity;
  for (const s of state.ships) {
    if (!s.alive || (pred && !pred(s))) continue;
    const d = dist(s, w);
    if (d < s.radius + slop && d < bestD) { best = s; bestD = d; }
  }
  return best;
}

const isRealManeuver = (g) => g && (g.dist >= 6 || Math.abs(g.delta) >= (3 * Math.PI) / 180);

canvas.addEventListener('pointermove', (e) => {
  if (!e.isPrimary) return;
  const w = toWorld(e.clientX, e.clientY);
  state.mouse = w;
  const isTouch = e.pointerType === 'touch';
  if (state.phase === 'move' && state.selected && (!isTouch || touchDrag)) {
    state.ghost = computeGhost(state.selected, w.x, w.y);
  } else if (!isTouch && (state.phase === 'select' || state.phase === 'fire')) {
    const hov = pickShip(w, 6);
    if (hov !== state.hovered) {
      state.hovered = hov;
      showPanel(hov || state.selected);
    }
  }
});

canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return;
  e.preventDefault();
  if (isAITurn() && state.phase !== 'gameover') return;
  const isTouch = e.pointerType === 'touch';
  const slop = isTouch ? 22 : 6;
  const w = toWorld(e.clientX, e.clientY);

  if (state.phase === 'select') {
    const own = pickShip(w, slop, (s) => s.team === state.currentTeam && !s.activated);
    if (own) {
      state.selected = own;
      state.phase = 'move';
      state.ghost = computeGhost(own, w.x, w.y);
      showPanel(own);
      updateHud();
      if (isTouch) {
        touchDrag = true;
        canvas.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (isTouch) {
      // tap anything else to inspect it
      const any = pickShip(w, slop);
      state.hovered = any;
      showPanel(any);
    }
  } else if (state.phase === 'move' && state.selected) {
    if (isTouch) {
      // switching to a different unactivated ship?
      const other = pickShip(w, slop, (s) => s.team === state.currentTeam && !s.activated && s !== state.selected);
      if (other) {
        state.selected = other;
        showPanel(other);
      }
      touchDrag = true;
      canvas.setPointerCapture(e.pointerId);
      state.ghost = computeGhost(state.selected, w.x, w.y);
    } else if (state.ghost && state.ghost.valid) {
      commitMove(state.selected, state.ghost);
      state.ghost = null;
    }
  } else if (state.phase === 'fire' && state.selected) {
    const t = pickShip(w, slop + 6, (s) => state.fireTargets.includes(s));
    if (t) fireAt(state.selected, t);
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (!e.isPrimary || e.pointerType !== 'touch' || !touchDrag) return;
  touchDrag = false;
  if (state.phase !== 'move' || !state.selected) return;
  const g = state.ghost;
  if (g && g.valid && isRealManeuver(g)) {
    commitMove(state.selected, g);
    state.ghost = null;
  } else {
    // nothing plotted — keep the ship selected, show its reach, drag again
    state.ghost = null;
  }
});

canvas.addEventListener('pointercancel', () => {
  touchDrag = false;
  if (state.phase === 'move') state.ghost = null;
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  cancelPlot();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') cancelPlot();
  if ((e.key === ' ' || e.key === 'Enter') && state.phase === 'fire' && state.selected && !isAITurn()) {
    e.preventDefault();
    endActivation(state.selected);
  }
});

function cancelPlot() {
  if (state.phase === 'move' && state.selected && !isAITurn()) {
    state.selected = null;
    state.ghost = null;
    state.phase = 'select';
    updateHud();
  }
}

holdFireBtn.addEventListener('click', () => {
  if (state.phase === 'fire' && state.selected) endActivation(state.selected);
});
document.getElementById('restartBtn').addEventListener('click', newGame);
document.getElementById('playAgainBtn').addEventListener('click', newGame);
document.getElementById('aiToggle').addEventListener('change', (e) => {
  state.aiEnabled = e.target.checked;
  updateHud();
  maybeRunAI();
});

/* ---------- rendering ---------- */

function drawShip(s, now, ghostAlpha) {
  const pal = PALETTES[s.team];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  if (ghostAlpha !== undefined) ctx.globalAlpha = ghostAlpha;
  else if (s.activated && state.phase !== 'gameover') ctx.globalAlpha = 0.72;

  // engine flames go underneath the bricks
  if (s.thrust > 0) {
    for (const p of s.parts) {
      if (p.type === 'engine' && p.hp > 0) drawEngineFlame(ctx, p, now, s.thrust);
    }
  }
  for (const layer of [0, 1]) {
    for (const p of s.parts) {
      if (p.hp <= 0 || (p.layer || 0) !== layer) continue;
      drawPart(ctx, p, pal);
    }
  }
  ctx.restore();
}

function drawEnvelope(s, valid) {
  // reachable envelope: wedge between the turn-arc extremes out to max thrust
  const maxTurn = s.maxTurnRad();
  const maxMove = s.maxMove();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.arc(s.x, s.y, maxMove, s.angle - maxTurn, s.angle + maxTurn);
  ctx.closePath();
  ctx.fillStyle = valid ? 'rgba(90,150,255,0.07)' : 'rgba(255,90,80,0.07)';
  ctx.fill();
  ctx.strokeStyle = valid ? 'rgba(120,170,255,0.35)' : 'rgba(255,110,100,0.4)';
  ctx.setLineDash([5, 5]);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawGhost(s, g, now) {
  drawEnvelope(s, g.valid);
  ctx.save();

  // plotted path: curve out of the current heading into the new one
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  const c1x = s.x + Math.cos(s.angle) * g.dist * 0.35;
  const c1y = s.y + Math.sin(s.angle) * g.dist * 0.35;
  ctx.quadraticCurveTo(c1x, c1y, g.x, g.y);
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = g.valid ? 'rgba(140,200,255,0.8)' : 'rgba(255,110,100,0.8)';
  ctx.stroke();
  ctx.setLineDash([]);

  // ghost ship at destination
  drawShip({ ...s, x: g.x, y: g.y, angle: g.angle, parts: s.parts, thrust: 0 }, now, 0.4);

  // readout
  ctx.fillStyle = 'rgba(200,220,255,0.9)';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'center';
  const turnDeg = Math.round((Math.abs(g.delta) * 180) / Math.PI);
  ctx.fillText(`${Math.round(g.dist)}u  ·  ${turnDeg}°`, g.x, g.y - s.radius - 12);
  ctx.restore();
}

function render(now) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);

  // deep-space backdrop
  ctx.fillStyle = '#080b18';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (const st of stars) {
    const tw = 0.75 + 0.25 * Math.sin(now * 0.001 + st.tw);
    ctx.globalAlpha = st.a * tw;
    ctx.fillStyle = '#cfd8ea';
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // arena rim
  ctx.strokeStyle = 'rgba(70,90,140,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(30, 30, WORLD_W - 60, WORLD_H - 60);

  // debris (tumbling loose bricks)
  for (const d of state.debris) {
    const age = (now - d.t0) / d.life;
    if (age >= 1) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.globalAlpha = 1 - age * age;
    drawPart(ctx, { ...d.part, cx: 0, cy: 0 }, d.pal);
    ctx.restore();
  }

  // ships
  for (const s of state.ships) {
    if (!s.alive) continue;
    drawShip(s, now);

    // selection / target rings
    if (s === state.selected) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius + 8, 0, Math.PI * 2);
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(140,200,255,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (state.fireTargets.includes(s)) {
      const pulse = 0.6 + 0.4 * Math.sin(now * 0.008);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius + 9, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,90,70,${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else if (s === state.hovered && state.phase === 'select' && s.team === state.currentTeam && !s.activated && !isAITurn()) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius + 8, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(180,200,240,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // activation tick
    if (s.activated && state.phase !== 'gameover') {
      ctx.fillStyle = 'rgba(130,140,160,0.9)';
      ctx.beginPath();
      ctx.arc(s.x + s.radius * 0.85, s.y - s.radius * 0.85, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // move plot (envelope alone while a touch player hasn't started a drag)
  if (state.phase === 'move' && state.selected) {
    if (state.ghost) drawGhost(state.selected, state.ghost, now);
    else drawEnvelope(state.selected, true);
  }

  // beams and explosion rings
  for (const b of state.beams) {
    const age = (now - b.t0) / b.life;
    if (age >= 1) continue;
    if (b.ring) {
      ctx.beginPath();
      ctx.arc(b.x1, b.y1, b.r * age, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,235,180,${1 - age})`;
      ctx.lineWidth = 4 * (1 - age) + 1;
      ctx.stroke();
      continue;
    }
    ctx.globalAlpha = 1 - age;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.globalAlpha = (1 - age) * 0.25;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // sparks
  for (const sp of state.sparks) {
    const age = (now - sp.t0) / sp.life;
    if (age >= 1) continue;
    ctx.globalAlpha = 1 - age;
    ctx.fillStyle = sp.color;
    ctx.fillRect(sp.x - 1.5, sp.y - 1.5, 3, 3);
  }
  ctx.globalAlpha = 1;

  // floating text
  for (const f of state.floaters) {
    const age = (now - f.t0) / f.life;
    if (age >= 1) continue;
    ctx.globalAlpha = 1 - age;
    ctx.fillStyle = f.color;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y - age * 22);
  }
  ctx.globalAlpha = 1;
}

/* ---------- main loop ---------- */

let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;

  stepAnim(now);

  // physics for debris & sparks
  for (const d of state.debris) {
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.angle += d.vr * dt;
    d.vx *= 0.995;
    d.vy *= 0.995;
  }
  state.debris = state.debris.filter((d) => now - d.t0 < d.life);
  for (const sp of state.sparks) {
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
  }
  state.sparks = state.sparks.filter((sp) => now - sp.t0 < sp.life);
  state.beams = state.beams.filter((b) => now - b.t0 < b.life);
  state.floaters = state.floaters.filter((f) => now - f.t0 < f.life);

  render(now);
  requestAnimationFrame(frame);
}

newGame();
requestAnimationFrame(frame);
