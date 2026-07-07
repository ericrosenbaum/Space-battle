/* ==========================================================================
   parts.js — LEGO part rendering
   Every ship component is a discrete LEGO element drawn top-down on canvas:
   studded plates, swept wing slopes, trans canopy cockpits, grille tiles,
   radar dishes, blaster bricks and thruster bells. Parts are drawn in the
   ship's local frame: +X is forward, +Y is starboard, origin at ship center.
   Positions/sizes are expressed in studs (1 stud = STUD world px).
   ========================================================================== */

const STUD = 11; // world pixels per stud

/* ---------- small color helpers ---------- */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex, amt) {
  // amt in [-1, 1]: negative darkens, positive lightens toward white
  const [r, g, b] = hexToRgb(hex);
  const f = (c) => {
    const v = amt >= 0 ? c + (255 - c) * amt : c * (1 + amt);
    return Math.round(Math.max(0, Math.min(255, v)));
  };
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/* Deterministic tiny RNG so damage scorch marks stay put between frames */
function seededRand(seed) {
  let s = seed >>> 0 || 1;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ---------- shared primitives ---------- */

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStud(ctx, sx, sy, baseColor) {
  const r = STUD * 0.30;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fillStyle = shade(baseColor, 0.14);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = shade(baseColor, -0.32);
  ctx.stroke();
  // top-left highlight arc, like light catching the stud rim
  ctx.beginPath();
  ctx.arc(sx - r * 0.18, sy - r * 0.18, r * 0.62, Math.PI * 0.7, Math.PI * 1.6);
  ctx.strokeStyle = rgba('#ffffff', 0.55);
  ctx.lineWidth = 1.1;
  ctx.stroke();
}

/* Stud grid across a rectangular part. `inside` (optional) filters cells. */
function drawStudGrid(ctx, x, y, wStuds, hStuds, baseColor, inside) {
  for (let i = 0; i < Math.floor(wStuds); i++) {
    for (let j = 0; j < Math.floor(hStuds); j++) {
      const sx = x + (i + 0.5) * STUD;
      const sy = y + (j + 0.5) * STUD;
      if (inside && !inside(sx, sy)) continue;
      drawStud(ctx, sx, sy, baseColor);
    }
  }
}

/* Local pixel rect of a part (center-origin stud coords) */
function partRect(p) {
  return {
    x: (p.cx - p.w / 2) * STUD,
    y: (p.cy - p.h / 2) * STUD,
    w: p.w * STUD,
    h: p.h * STUD,
  };
}

/* ---------- damage overlay: scorch spots and cracks ---------- */

function drawDamage(ctx, p, r) {
  const frac = p.hp / p.maxHp;
  if (frac >= 1) return;
  const rand = seededRand(p.seed);
  const area = p.w * p.h;
  const nSpots = Math.max(1, Math.round((1 - frac) * area * 1.4));
  ctx.save();
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 2);
  ctx.clip();
  for (let i = 0; i < nSpots; i++) {
    const sx = r.x + rand() * r.w;
    const sy = r.y + rand() * r.h;
    const sr = STUD * (0.18 + rand() * 0.3);
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(20,16,14,${0.35 + 0.3 * (1 - frac)})`;
    ctx.fill();
  }
  if (frac < 0.55) {
    ctx.strokeStyle = 'rgba(10,8,8,0.6)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 2; i++) {
      let cx = r.x + rand() * r.w;
      let cy = r.y + rand() * r.h;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let k = 0; k < 3; k++) {
        cx += (rand() - 0.5) * STUD * 1.6;
        cy += (rand() - 0.5) * STUD * 1.6;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------- individual part types ---------- */

function drawPlate(ctx, p, pal) {
  const r = partRect(p);
  const col = p.color === 'trim' ? pal.trim : pal.hull;
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 2.5);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = shade(col, -0.4);
  ctx.stroke();
  // beveled top edge highlight
  ctx.beginPath();
  ctx.moveTo(r.x + 2, r.y + 1.5);
  ctx.lineTo(r.x + r.w - 2, r.y + 1.5);
  ctx.strokeStyle = rgba('#ffffff', 0.28);
  ctx.stroke();
  drawStudGrid(ctx, r.x, r.y, p.w, p.h, col);
  drawDamage(ctx, p, r);
}

/* Swept wing slope. side: -1 = port (−Y), +1 = starboard (+Y).
   Leading (front-outer) corner is swept back so the wing tapers outward. */
function wingPolygon(p) {
  const r = partRect(p);
  const xF = r.x + r.w;          // forward edge
  const xR = r.x;                // rear edge
  const yIn = p.side < 0 ? r.y + r.h : r.y;   // edge against the hull
  const yOut = p.side < 0 ? r.y : r.y + r.h;  // outer wingtip edge
  const sweep = r.w * 0.55;
  return { pts: [[xF, yIn], [xF - sweep, yOut], [xR, yOut], [xR, yIn]], xF, xR, yIn, yOut, sweep };
}

function drawWing(ctx, p, pal) {
  const r = partRect(p);
  const col = p.color === 'hull' ? pal.hull : pal.trim;
  const g = wingPolygon(p);
  ctx.beginPath();
  ctx.moveTo(g.pts[0][0], g.pts[0][1]);
  for (let i = 1; i < g.pts.length; i++) ctx.lineTo(g.pts[i][0], g.pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = shade(col, -0.4);
  ctx.stroke();
  // slope face: lighter band along the swept leading edge
  ctx.beginPath();
  ctx.moveTo(g.xF, g.yIn);
  ctx.lineTo(g.xF - g.sweep, g.yOut);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = rgba('#ffffff', 0.22);
  ctx.stroke();
  // studs only where the wing actually is
  const inside = (sx, sy) => {
    const t = Math.abs(sy - g.yIn) / Math.abs(g.yOut - g.yIn || 1);
    return sx < g.xF - g.sweep * t - STUD * 0.35 && sx > g.xR + STUD * 0.2;
  };
  drawStudGrid(ctx, r.x, r.y, p.w, p.h, col, inside);
  drawDamage(ctx, p, r);
}

/* Trans-colored canopy over a gray frame, rounded nose, cross ribs. */
function drawCockpit(ctx, p, pal) {
  const r = partRect(p);
  const frame = '#5a5e66';
  const noseR = r.h / 2;
  // frame base
  ctx.beginPath();
  ctx.moveTo(r.x, r.y);
  ctx.lineTo(r.x + r.w - noseR, r.y);
  ctx.quadraticCurveTo(r.x + r.w + noseR * 0.35, r.y + r.h / 2, r.x + r.w - noseR, r.y + r.h);
  ctx.lineTo(r.x, r.y + r.h);
  ctx.closePath();
  ctx.fillStyle = frame;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = shade(frame, -0.4);
  ctx.stroke();
  // trans canopy, inset
  const inset = STUD * 0.22;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(r.x + inset, r.y + inset);
  ctx.lineTo(r.x + r.w - noseR, r.y + inset);
  ctx.quadraticCurveTo(r.x + r.w + noseR * 0.1, r.y + r.h / 2, r.x + r.w - noseR, r.y + r.h - inset);
  ctx.lineTo(r.x + inset, r.y + r.h - inset);
  ctx.closePath();
  const grad = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
  grad.addColorStop(0, rgba(pal.canopy, 0.95));
  grad.addColorStop(1, rgba(pal.canopy, 0.55));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();
  // darker rear of canopy for depth
  ctx.fillStyle = rgba('#000000', 0.25);
  ctx.fillRect(r.x, r.y, r.w * 0.3, r.h);
  // canopy ribs
  ctx.strokeStyle = rgba('#000000', 0.3);
  ctx.lineWidth = 1;
  for (let i = 1; i <= 2; i++) {
    const rx = r.x + (r.w * i) / 3;
    ctx.beginPath();
    ctx.moveTo(rx, r.y + inset * 0.5);
    ctx.lineTo(rx, r.y + r.h - inset * 0.5);
    ctx.stroke();
  }
  // glass highlight streak
  ctx.beginPath();
  ctx.moveTo(r.x + r.w * 0.25, r.y + r.h * 0.2);
  ctx.lineTo(r.x + r.w * 0.75, r.y + r.h * 0.38);
  ctx.lineWidth = STUD * 0.28;
  ctx.strokeStyle = rgba('#ffffff', 0.5);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
  drawDamage(ctx, p, r);
}

/* Thruster bell: dark housing, metallic bell, exhaust hole. */
function drawEngine(ctx, p, pal) {
  const r = partRect(p);
  const housing = '#43464d';
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 3);
  ctx.fillStyle = housing;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = shade(housing, -0.45);
  ctx.stroke();
  const bx = r.x + r.w / 2;
  const by = r.y + r.h / 2;
  const br = Math.min(r.w, r.h) * 0.42;
  const grad = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.15, bx, by, br);
  grad.addColorStop(0, '#b7bcc6');
  grad.addColorStop(0.7, '#7c828e');
  grad.addColorStop(1, '#3a3d44');
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#24262b';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(bx, by, br * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = '#1a1b1f';
  ctx.fill();
  // corner rivets
  ctx.fillStyle = shade(housing, 0.25);
  const off = STUD * 0.22;
  [[r.x + off, r.y + off], [r.x + r.w - off, r.y + off], [r.x + off, r.y + r.h - off], [r.x + r.w - off, r.y + r.h - off]].forEach(([px, py]) => {
    ctx.beginPath();
    ctx.arc(px, py, 1.4, 0, Math.PI * 2);
    ctx.fill();
  });
  drawDamage(ctx, p, r);
}

/* Exhaust flame trailing behind an engine (drawn under parts, flickers). */
function drawEngineFlame(ctx, p, t, power) {
  const r = partRect(p);
  const by = r.y + r.h / 2;
  const flick = 0.8 + 0.2 * Math.sin(t * 0.03 + p.seed);
  const len = r.w * (1.1 + power * 1.6) * flick;
  const half = r.h * 0.32 * flick;
  const grad = ctx.createLinearGradient(r.x, by, r.x - len, by);
  grad.addColorStop(0, 'rgba(255,246,180,0.95)');
  grad.addColorStop(0.4, 'rgba(255,150,40,0.8)');
  grad.addColorStop(1, 'rgba(255,60,10,0)');
  ctx.beginPath();
  ctx.moveTo(r.x + 1, by - half);
  ctx.quadraticCurveTo(r.x - len * 0.6, by, r.x - len, by);
  ctx.quadraticCurveTo(r.x - len * 0.6, by, r.x + 1, by + half);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
}

/* Blaster: 1x1 mount plate with stud + slim barrel + trans muzzle tip. */
function drawBlaster(ctx, p, pal) {
  const r = partRect(p);
  const mountW = Math.min(r.h, r.w * 0.45);
  // mount plate at rear
  roundRectPath(ctx, r.x, r.y, mountW, r.h, 2);
  ctx.fillStyle = pal.trim;
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = shade(pal.trim, -0.4);
  ctx.stroke();
  drawStud(ctx, r.x + mountW / 2, r.y + r.h / 2, pal.trim);
  // barrel
  const by = r.y + r.h / 2;
  const bh = r.h * 0.3;
  ctx.fillStyle = '#33363c';
  ctx.fillRect(r.x + mountW - 1, by - bh / 2, r.w - mountW - STUD * 0.25, bh);
  ctx.strokeStyle = '#191b1e';
  ctx.strokeRect(r.x + mountW - 1, by - bh / 2, r.w - mountW - STUD * 0.25, bh);
  // barrel ring
  ctx.fillStyle = '#55595f';
  ctx.fillRect(r.x + mountW + (r.w - mountW) * 0.45, by - bh * 0.75, 2, bh * 1.5);
  // trans-red muzzle tip
  ctx.beginPath();
  ctx.arc(r.x + r.w - STUD * 0.18, by, STUD * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = rgba('#ff3b30', 0.9);
  ctx.fill();
  ctx.strokeStyle = '#7a100a';
  ctx.stroke();
  drawDamage(ctx, p, r);
}

/* Heavy cannon: chunky ribbed barrel, trans-orange muzzle. */
function drawHeavy(ctx, p, pal) {
  const r = partRect(p);
  const by = r.y + r.h / 2;
  // breech block
  const breechW = r.w * 0.4;
  roundRectPath(ctx, r.x, r.y, breechW, r.h, 2);
  ctx.fillStyle = '#4a4e55';
  ctx.fill();
  ctx.strokeStyle = '#232529';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  drawStud(ctx, r.x + breechW / 2, by, '#4a4e55');
  // barrel
  const bh = r.h * 0.55;
  ctx.fillStyle = '#33363c';
  ctx.fillRect(r.x + breechW - 1, by - bh / 2, r.w - breechW - STUD * 0.2, bh);
  ctx.strokeStyle = '#191b1e';
  ctx.strokeRect(r.x + breechW - 1, by - bh / 2, r.w - breechW - STUD * 0.2, bh);
  // cooling ribs
  ctx.fillStyle = '#5d626a';
  for (let i = 1; i <= 3; i++) {
    const rx = r.x + breechW + ((r.w - breechW) * i) / 4.4;
    ctx.fillRect(rx, by - bh * 0.72, 2, bh * 1.44);
  }
  // trans-orange muzzle
  ctx.beginPath();
  ctx.arc(r.x + r.w - STUD * 0.15, by, STUD * 0.26, 0, Math.PI * 2);
  ctx.fillStyle = rgba('#ff8c1a', 0.92);
  ctx.fill();
  ctx.strokeStyle = '#8a4200';
  ctx.stroke();
  drawDamage(ctx, p, r);
}

/* Grille tile: armor slat with parallel ridges. */
function drawGrille(ctx, p, pal) {
  const r = partRect(p);
  const col = '#585d66';
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 1.5);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = shade(col, -0.42);
  ctx.stroke();
  // ridges run along the long (x) axis
  const n = Math.max(2, Math.round(p.h * 3));
  ctx.strokeStyle = rgba('#ffffff', 0.22);
  for (let i = 1; i <= n; i++) {
    const ry = r.y + (r.h * i) / (n + 1);
    ctx.beginPath();
    ctx.moveTo(r.x + 2, ry);
    ctx.lineTo(r.x + r.w - 2, ry);
    ctx.stroke();
  }
  drawDamage(ctx, p, r);
}

/* Radar dish: concentric rings on a light dish, center stud. */
function drawDish(ctx, p, pal) {
  const r = partRect(p);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const rad = (Math.min(r.w, r.h) / 2) * 0.95;
  const col = '#c9cdd4';
  const grad = ctx.createRadialGradient(cx - rad * 0.25, cy - rad * 0.25, rad * 0.1, cx, cy, rad);
  grad.addColorStop(0, shade(col, 0.25));
  grad.addColorStop(1, shade(col, -0.2));
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = shade(col, -0.45);
  ctx.stroke();
  ctx.strokeStyle = rgba('#000000', 0.2);
  ctx.lineWidth = 1;
  for (let i = 1; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, (rad * i) / 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawStud(ctx, cx, cy, col);
  drawDamage(ctx, p, r);
}

/* ---------- dispatcher ---------- */

const PART_PAINTERS = {
  plate: drawPlate,
  wing: drawWing,
  cockpit: drawCockpit,
  engine: drawEngine,
  blaster: drawBlaster,
  heavy: drawHeavy,
  grille: drawGrille,
  dish: drawDish,
};

function drawPart(ctx, p, pal) {
  const painter = PART_PAINTERS[p.type];
  if (painter) painter(ctx, p, pal);
}
