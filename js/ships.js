/* ==========================================================================
   ships.js — ship classes as LEGO parts manifests, plus the Ship object.

   A ship is nothing but its parts. Continuous-maneuver stats degrade as
   the relevant bricks are shot off:
     - engines drive max thrust distance
     - wings drive max turn arc
     - blaster/heavy bricks are the only way to shoot
     - lose the cockpit and the whole build scatters into loose bricks
   ========================================================================== */

/* Team palettes: Classic-Space grays and blues vs white/red raider colors */
const PALETTES = [
  { hull: '#9aa0aa', trim: '#3a6fd8', canopy: '#ffd23f', name: 'Federation' },
  { hull: '#e4e2dc', trim: '#d63a2f', canopy: '#8df04a', name: 'Raiders' },
];

/*
  Part fields:
    key      unique id within the ship
    name     label for the damage readout
    type     painter + gameplay role (plate/wing/cockpit/engine/blaster/heavy/grille/dish)
    cx, cy   part center in studs; +x forward, +y starboard
    w, h     size in studs (w along the forward axis)
    hp       hit points
    color    'hull' | 'trim' (plates & wings)
    side     -1 port / +1 starboard (wings)
    layer    draw order (0 under, 1 over)
    weapon   { range, dmg, arc } — arc is half-angle in degrees off the nose
*/

const SHIP_CLASSES = {
  interceptor: {
    name: 'Interceptor',
    move: 260,      // max continuous thrust distance, world px
    turn: 95,       // max continuous turn, degrees per activation
    parts: [
      { key: 'body',   name: 'Hull plate 2x2',      type: 'plate',   cx: 0,    cy: 0,  w: 2, h: 2, hp: 6, color: 'hull', layer: 0 },
      { key: 'wingL',  name: 'Port wing slope',     type: 'wing',    cx: -0.5, cy: -2, w: 3, h: 2, hp: 4, color: 'trim', side: -1, layer: 0 },
      { key: 'wingR',  name: 'Stbd wing slope',     type: 'wing',    cx: -0.5, cy: 2,  w: 3, h: 2, hp: 4, color: 'trim', side: 1,  layer: 0 },
      { key: 'ckpt',   name: 'Canopy cockpit',      type: 'cockpit', cx: 2,    cy: 0,  w: 2, h: 2, hp: 5, layer: 1 },
      { key: 'gunL',   name: 'Port blaster brick',  type: 'blaster', cx: 0.75, cy: -3, w: 2.5, h: 1, hp: 2, layer: 1,
        weapon: { range: 300, dmg: 2, arc: 55 } },
      { key: 'gunR',   name: 'Stbd blaster brick',  type: 'blaster', cx: 0.75, cy: 3,  w: 2.5, h: 1, hp: 2, layer: 1,
        weapon: { range: 300, dmg: 2, arc: 55 } },
      { key: 'eng',    name: 'Thruster bell',       type: 'engine',  cx: -2,   cy: 0,  w: 2, h: 2, hp: 4, layer: 1 },
    ],
  },

  cruiser: {
    name: 'Cruiser',
    move: 180,
    turn: 60,
    parts: [
      { key: 'body',   name: 'Hull plate 2x4',      type: 'plate',   cx: 0.5,  cy: 0,    w: 4, h: 2, hp: 9, color: 'hull', layer: 0 },
      { key: 'armL',   name: 'Port grille armor',   type: 'grille',  cx: 0.5,  cy: -1.5, w: 3, h: 1, hp: 5, layer: 0 },
      { key: 'armR',   name: 'Stbd grille armor',   type: 'grille',  cx: 0.5,  cy: 1.5,  w: 3, h: 1, hp: 5, layer: 0 },
      { key: 'wingL',  name: 'Port wing slope',     type: 'wing',    cx: -1.5, cy: -3,   w: 3, h: 2, hp: 5, color: 'trim', side: -1, layer: 0 },
      { key: 'wingR',  name: 'Stbd wing slope',     type: 'wing',    cx: -1.5, cy: 3,    w: 3, h: 2, hp: 5, color: 'trim', side: 1,  layer: 0 },
      { key: 'ckpt',   name: 'Canopy cockpit',      type: 'cockpit', cx: 3.5,  cy: 0,    w: 2, h: 2, hp: 6, layer: 1 },
      { key: 'dish',   name: 'Sensor dish 2x2',     type: 'dish',    cx: -1,   cy: 0,    w: 2, h: 2, hp: 3, layer: 1 },
      { key: 'gunL',   name: 'Port blaster brick',  type: 'blaster', cx: -0.25, cy: -3.5, w: 2.5, h: 1, hp: 2, layer: 1,
        weapon: { range: 330, dmg: 2, arc: 55 } },
      { key: 'gunR',   name: 'Stbd blaster brick',  type: 'blaster', cx: -0.25, cy: 3.5,  w: 2.5, h: 1, hp: 2, layer: 1,
        weapon: { range: 330, dmg: 2, arc: 55 } },
      { key: 'cann',   name: 'Heavy cannon',        type: 'heavy',   cx: 1.5,  cy: 0,    w: 2.6, h: 1.2, hp: 4, layer: 1,
        weapon: { range: 420, dmg: 4, arc: 32 } },
      { key: 'engL',   name: 'Port thruster bell',  type: 'engine',  cx: -2.5, cy: -1,   w: 2, h: 2, hp: 5, layer: 1 },
      { key: 'engR',   name: 'Stbd thruster bell',  type: 'engine',  cx: -2.5, cy: 1,    w: 2, h: 2, hp: 5, layer: 1 },
    ],
  },

  dreadnought: {
    name: 'Dreadnought',
    move: 120,
    turn: 38,
    parts: [
      { key: 'body',   name: 'Hull plate 6x4',      type: 'plate',   cx: 0,    cy: 0,    w: 6, h: 4, hp: 16, color: 'hull', layer: 0 },
      { key: 'nose',   name: 'Bow plate 2x2',       type: 'plate',   cx: 4,    cy: -1.5, w: 2, h: 1, hp: 6,  color: 'trim', layer: 0 },
      { key: 'nose2',  name: 'Bow plate 2x2 (s)',   type: 'plate',   cx: 4,    cy: 1.5,  w: 2, h: 1, hp: 6,  color: 'trim', layer: 0 },
      { key: 'podL',   name: 'Port wing pod',       type: 'wing',    cx: -1,   cy: -3.5, w: 4, h: 2, hp: 8,  color: 'trim', side: -1, layer: 0 },
      { key: 'podR',   name: 'Stbd wing pod',       type: 'wing',    cx: -1,   cy: 3.5,  w: 4, h: 2, hp: 8,  color: 'trim', side: 1,  layer: 0 },
      { key: 'armL',   name: 'Port grille armor',   type: 'grille',  cx: 0.5,  cy: -2.5, w: 4, h: 1, hp: 7,  layer: 1 },
      { key: 'armR',   name: 'Stbd grille armor',   type: 'grille',  cx: 0.5,  cy: 2.5,  w: 4, h: 1, hp: 7,  layer: 1 },
      { key: 'ckpt',   name: 'Command canopy',      type: 'cockpit', cx: 4,    cy: 0,    w: 2, h: 2, hp: 9,  layer: 1 },
      { key: 'dish',   name: 'Targeting dish 2x2',  type: 'dish',    cx: 0.5,  cy: 0,    w: 2, h: 2, hp: 5,  layer: 1 },
      { key: 'gunL',   name: 'Port blaster brick',  type: 'blaster', cx: 0.25, cy: -4,   w: 2.5, h: 1, hp: 3, layer: 1,
        weapon: { range: 330, dmg: 2, arc: 60 } },
      { key: 'gunR',   name: 'Stbd blaster brick',  type: 'blaster', cx: 0.25, cy: 4,    w: 2.5, h: 1, hp: 3, layer: 1,
        weapon: { range: 330, dmg: 2, arc: 60 } },
      { key: 'cannL',  name: 'Port heavy cannon',   type: 'heavy',   cx: 2.5,  cy: -1.5, w: 2.8, h: 1.2, hp: 5, layer: 1,
        weapon: { range: 450, dmg: 4, arc: 38 } },
      { key: 'cannR',  name: 'Stbd heavy cannon',   type: 'heavy',   cx: 2.5,  cy: 1.5,  w: 2.8, h: 1.2, hp: 5, layer: 1,
        weapon: { range: 450, dmg: 4, arc: 38 } },
      { key: 'eng1',   name: 'Port thruster bell',  type: 'engine',  cx: -3.5, cy: -1.4, w: 2, h: 1.4, hp: 6, layer: 1 },
      { key: 'eng2',   name: 'Center thruster bell',type: 'engine',  cx: -3.5, cy: 0,    w: 2, h: 1.4, hp: 6, layer: 1 },
      { key: 'eng3',   name: 'Stbd thruster bell',  type: 'engine',  cx: -3.5, cy: 1.4,  w: 2, h: 1.4, hp: 6, layer: 1 },
    ],
  },
};

let shipSeedCounter = 1;

class Ship {
  constructor(team, clsKey, x, y, angle, label) {
    const cls = SHIP_CLASSES[clsKey];
    this.team = team;
    this.clsKey = clsKey;
    this.cls = cls;
    this.label = label;
    this.x = x;
    this.y = y;
    this.angle = angle; // radians, 0 = +X
    this.activated = false;
    this.alive = true;
    this.thrust = 0; // 0..1, drives engine flame while animating

    this.parts = cls.parts.map((def) => ({
      ...def,
      maxHp: def.hp,
      hp: def.hp,
      seed: (shipSeedCounter++ * 7919 + def.cx * 31 + def.cy * 17) & 0x7fffffff,
    }));

    // bounding radius from part extents (for collision + selection)
    let r = 0;
    for (const p of this.parts) {
      const d = Math.hypot(p.cx, p.cy) + Math.hypot(p.w, p.h) / 2;
      r = Math.max(r, d);
    }
    this.radius = r * STUD;
  }

  livingParts() {
    return this.parts.filter((p) => p.hp > 0);
  }

  fracAlive(type) {
    const all = this.parts.filter((p) => p.type === type);
    if (!all.length) return 1;
    return all.filter((p) => p.hp > 0).length / all.length;
  }

  /* Continuous-maneuver envelope, degraded by lost bricks */
  maxMove() {
    const f = this.fracAlive('engine');
    return f === 0 ? 30 : this.cls.move * (0.25 + 0.75 * f); // dead engines: drift only
  }

  maxTurnRad() {
    const f = this.fracAlive('wing');
    const deg = this.cls.turn * (0.35 + 0.65 * f);
    return (deg * Math.PI) / 180;
  }

  weapons() {
    return this.parts.filter((p) => p.weapon && p.hp > 0);
  }

  /* world position of a part's center */
  partWorldPos(p) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const lx = p.cx * STUD;
    const ly = p.cy * STUD;
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  /* world position of a weapon's muzzle */
  muzzleWorldPos(p) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const lx = (p.cx + p.w / 2) * STUD;
    const ly = p.cy * STUD;
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }
}

function buildFleet(team) {
  const left = team === 0;
  const x = left ? 220 : WORLD_W - 220;
  const angle = left ? 0 : Math.PI;
  const pal = PALETTES[team];
  const rows = [
    ['interceptor', 190], ['cruiser', 380], ['dreadnought', 580], ['cruiser', 780], ['interceptor', 950],
  ];
  return rows.map(([cls, y], i) => {
    // stagger columns a little so fleets aren't a flat wall
    const dx = (i % 2 === 0 ? -40 : 40) * (left ? 1 : -1);
    return new Ship(team, cls, x + dx, y, angle, `${pal.name} ${SHIP_CLASSES[cls].name} ${i + 1}`);
  });
}
