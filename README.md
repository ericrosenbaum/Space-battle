# ★ Lego Space Battle

A digital prototype of a tangible, two-player tabletop Lego space battle — the
kind of rules-light game you'd make up as a kid. **No lookup tables: the rules
live in the pieces.** You build ships out of stock parts, and what each part does
is always the same one simple thing.

This is the **2D prototype** (movement happens in the plane on a square grid),
built as a stepping stone toward a future three.js 3D version. The game rules are
isolated in pure modules and all drawing is in a single `renderer.js`, so the
board can later be re-rendered in 3D without touching the rules.

## The pieces (stock parts)

Every piece is one grid cell.

| Piece | Glyph | Rule |
| --- | --- | --- |
| **Core** | ★ | Cockpit. Exactly one per ship. Destroy it and the whole ship is lost. |
| **Hull** | ▢ | Structure. Connects pieces together. No special power. |
| **Engine** | ▲ | Each engine = **1 move or turn** per turn. |
| **Weapon** | ✖ | Each weapon fires **1 shot** per turn. |
| **Shield** | ◈ | Absorbs a hit aimed at an **adjacent** piece, sacrificing itself. |

## The whole ruleset

- **Movement budget = number of engines.** Spend 1 to step forward one cell, or
  1 to turn 90°. So a bulky, weapon-heavy ship is powerful but sluggish and a big
  target; a lean ship is nimble but fragile. The trade-off just emerges from
  counting pieces — nothing to look up.
- **Weapons** fire a straight shot in one of four directions. The shot hits the
  first solid thing in line.
- **Getting hit knocks pieces off.** A hit destroys the struck piece, and that
  piece becomes **debris** floating on the board (debris blocks movement and
  shots; a shot that hits debris clears it).
- **Shields** guard their neighbors: if the struck piece has an adjacent friendly
  shield, the shield is destroyed instead and the piece survives.
- **Sever a ship and parts drift away.** After any piece is removed, any pieces no
  longer connected to the core break off and become debris too.
- **Destroy the core to destroy the ship.** Last fleet with a surviving core wins.

## Play

1. **Build** — each player composes a fleet (up to 4 ships) from a shared parts
   budget. Click cells to place the selected part; click a part to remove it. Each
   ship needs exactly one core and all pieces must connect. Or hit **Quick Battle**
   for default fleets.
2. **Battle** — players alternate turns. Select one of your ships, then **Move**,
   **turn Left/Right**, and **Fire** each weapon in a direction. End your turn.

## Run it

It's plain HTML + ES modules + Canvas — no build step. ES modules need to be
served over http (not `file://`), so:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Test the rules engine

The game logic is DOM-free and has Node smoke tests:

```bash
node test/smoke.mjs
```

## Project layout

```
index.html        UI shell
styles.css        styling
src/
  constants.js    grid, piece types, colors, budgets
  ship.js         Ship: local-offset pieces, facing, move/rotate, connectivity
  board.js        grid occupancy, debris, raycast for weapons
  combat.js       resolve a shot: shield absorb -> destroy -> debris -> disconnect
  game.js         turn flow, win check, fleet placement, default fleets
  builder.js      ship-design screen (model + canvas drawing)
  renderer.js     ALL canvas drawing (swap this for three.js later)
  main.js         screen state machine, input, DOM wiring
test/
  smoke.mjs       rules-engine tests
```

## Not yet (future ideas)

three.js 3D renderer, ramming/collision damage, weapon range limits, save/load
fleets, an AI opponent, and animations.
