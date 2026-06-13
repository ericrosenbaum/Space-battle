// renderer.js — all Canvas 2D drawing. This is the ONLY module that touches the
// canvas; swapping in a three.js renderer later means replacing just this file.

import { GRID, PIECE, PLAYER_COLOR, PIECE_GLYPH, DEBRIS_COLOR, DIRS } from './constants.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cell = GRID.cell;
    this.cols = GRID.cols;
    this.rows = GRID.rows;
    this.origin = { x: 0, y: 0 };
  }

  size(cols = GRID.cols, rows = GRID.rows, cell = GRID.cell) {
    this.cols = cols;
    this.rows = rows;
    this.cell = cell;
    this.canvas.width = cols * cell;
    this.canvas.height = rows * cell;
  }

  // Pixel center of a grid cell.
  cellCenter(x, y) {
    return { px: x * this.cell + this.cell / 2, py: y * this.cell + this.cell / 2 };
  }

  // Convert a mouse event to a grid cell (or null if outside).
  cellAt(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor(((clientX - r.left) / r.width) * this.cols);
    const y = Math.floor(((clientY - r.top) / r.height) * this.rows);
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return null;
    return { x, y };
  }

  clear() {
    const { ctx } = this;
    ctx.fillStyle = '#0a0d1a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this._starfield();
  }

  _starfield() {
    const { ctx } = this;
    // Deterministic faint stars so the field doesn't shimmer each frame.
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < 90; i++) {
      const x = rnd() * this.canvas.width;
      const y = rnd() * this.canvas.height;
      const s = rnd() * 1.4;
      ctx.globalAlpha = 0.2 + rnd() * 0.6;
      ctx.fillRect(x, y, s, s);
    }
    ctx.restore();
  }

  drawGrid() {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(120,140,200,0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= this.cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * this.cell, 0);
      ctx.lineTo(x * this.cell, this.rows * this.cell);
      ctx.stroke();
    }
    for (let y = 0; y <= this.rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * this.cell);
      ctx.lineTo(this.cols * this.cell, y * this.cell);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw a single Lego-ish piece in cell (x,y).
  drawPiece(x, y, owner, type, opts = {}) {
    const { ctx, cell } = this;
    const pad = 2;
    const px = x * cell + pad;
    const py = y * cell + pad;
    const sz = cell - pad * 2;
    const col = PLAYER_COLOR[owner];

    ctx.save();
    // Body
    ctx.fillStyle = type === PIECE.CORE ? col.light : col.base;
    this._roundRect(px, py, sz, sz, 5);
    ctx.fill();
    // Top "stud" highlight to read as a Lego brick.
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(px + sz / 2, py + sz * 0.32, sz * 0.18, 0, Math.PI * 2);
    ctx.fill();
    // Border
    ctx.lineWidth = type === PIECE.CORE ? 2.5 : 1.5;
    ctx.strokeStyle = type === PIECE.CORE ? '#ffffff' : 'rgba(0,0,0,0.35)';
    this._roundRect(px, py, sz, sz, 5);
    ctx.stroke();
    // Type glyph
    const glyph = PIECE_GLYPH[type];
    if (glyph) {
      ctx.fillStyle = 'rgba(10,12,20,0.85)';
      ctx.font = `${Math.floor(sz * 0.5)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, px + sz / 2, py + sz / 2 + 1);
    }
    ctx.restore();
  }

  drawDebris(x, y) {
    const { ctx, cell } = this;
    const cx = x * cell + cell / 2;
    const cy = y * cell + cell / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = DEBRIS_COLOR;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    // A few jagged chunks.
    const chunks = [
      [-0.22, -0.18, 0.18],
      [0.16, 0.04, 0.13],
      [-0.05, 0.2, 0.1],
    ];
    for (const [dx, dy, r] of chunks) {
      ctx.beginPath();
      ctx.arc(dx * cell, dy * cell, r * cell, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Highlight a cell (selection, valid target, etc.).
  highlightCell(x, y, color, alpha = 0.35) {
    const { ctx, cell } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x * cell, y * cell, cell, cell);
    ctx.restore();
  }

  outlineCells(cells, color) {
    const { ctx, cell } = this;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    for (const c of cells) {
      ctx.strokeRect(c.x * cell + 1.5, c.y * cell + 1.5, cell - 3, cell - 3);
    }
    ctx.restore();
  }

  // A facing arrow drawn at the ship's core pointing in its forward direction.
  drawFacing(ship) {
    const { ctx, cell } = this;
    const d = DIRS[ship.facing % 4];
    const { px, py } = this.cellCenter(ship.corePos.x, ship.corePos.y);
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 2;
    const len = cell * 0.42;
    const tx = px + d.dx * len;
    const ty = py + d.dy * len;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    // arrowhead
    const ah = cell * 0.16;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - d.dx * ah - d.dy * ah, ty - d.dy * ah + d.dx * ah);
    ctx.lineTo(tx - d.dx * ah + d.dy * ah, ty - d.dy * ah - d.dx * ah);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Draw a laser line for a fired shot (transient effect).
  drawShot(from, to, color = '#fff7ad') {
    const { ctx } = this;
    const a = this.cellCenter(from.x, from.y);
    const b = this.cellCenter(to.x, to.y);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
    ctx.restore();
  }

  _roundRect(x, y, w, h, r) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
