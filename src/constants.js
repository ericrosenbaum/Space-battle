// constants.js — shared configuration. Pure data, no DOM.

export const GRID = {
  cols: 28,
  rows: 18,
  cell: 32, // pixel size, used by renderer only
};

// Piece types. Every piece occupies exactly one grid cell.
export const PIECE = {
  CORE: 'core', // cockpit — exactly one per ship; destroy it and the ship dies
  HULL: 'hull', // structure / mass only
  ENGINE: 'engine', // each one = 1 movement point per turn
  WEAPON: 'weapon', // each one = 1 shot per turn
  SHIELD: 'shield', // sacrificially absorbs a hit aimed at an adjacent piece
};

export const PIECE_LIST = [PIECE.CORE, PIECE.HULL, PIECE.ENGINE, PIECE.WEAPON, PIECE.SHIELD];

// Player-facing labels and one-line rules, surfaced in the builder palette.
export const PIECE_INFO = {
  [PIECE.CORE]: { label: 'Core', rule: 'Cockpit. One per ship. Destroyed = ship lost.' },
  [PIECE.HULL]: { label: 'Hull', rule: 'Structure. Connects pieces. No special power.' },
  [PIECE.ENGINE]: { label: 'Engine', rule: 'Each engine = 1 move or turn per turn.' },
  [PIECE.WEAPON]: { label: 'Weapon', rule: 'Each weapon fires 1 shot per turn.' },
  [PIECE.SHIELD]: { label: 'Shield', rule: 'Absorbs a hit aimed at an adjacent piece.' },
};

// Colors keyed by owner and piece type (renderer reads these).
export const PLAYER_COLOR = {
  0: { base: '#3da5ff', light: '#8fd0ff', name: 'Blue' },
  1: { base: '#ff5d5d', light: '#ff9d9d', name: 'Red' },
};

export const PIECE_GLYPH = {
  [PIECE.CORE]: '★', // star
  [PIECE.HULL]: '', // plain block
  [PIECE.ENGINE]: '▲', // triangle (thruster)
  [PIECE.WEAPON]: '✖', // heavy cross (gun)
  [PIECE.SHIELD]: '◈', // diamond
};

export const DEBRIS_COLOR = '#7c7f8a';

// How many pieces each player may place in the builder, across up to MAX_SHIPS ships.
export const FLEET = {
  partsBudget: 18,
  maxShips: 4,
  minShips: 1,
};

// The four orthogonal directions used for movement facing and weapon fire.
// Index 0=up,1=right,2=down,3=left so rotating right = +1 (mod 4).
export const DIRS = [
  { dx: 0, dy: -1, name: 'up' },
  { dx: 1, dy: 0, name: 'right' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
];
