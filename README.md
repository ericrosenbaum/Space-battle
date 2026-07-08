# Space Battle — LEGO Fleet Tactics

A turn-based space battle reimagined around two core constraints:

1. **Continuous distance movements and turns.** There is no grid and there are
   no discrete steps. Each activation you plot one continuous maneuver: the
   direction you drag becomes the ship's new heading (clamped to its turn
   arc), and the length of the drag becomes its thrust distance (clamped to
   its drive rating). Turn 12.7°, burn 183.4 units — every value in between
   the limits is legal.

2. **Ships are detailed LEGO parts.** Every ship is an assembly of individual
   bricks — studded hull plates, swept wing slopes, trans-canopy cockpits,
   grille armor tiles, radar dishes, blaster bricks, heavy cannons and
   thruster bells — and each part has its own hit points. The parts *are* the
   damage model:

   - lose **thruster bells** → your continuous move distance shrinks
   - lose **wing slopes** → your continuous turn arc shrinks
   - lose **blaster/cannon bricks** → those guns are gone
   - lose the **cockpit** → the whole build scatters into loose bricks

   Destroyed parts pop off and tumble away as debris, because it's LEGO all
   the way down.

## Playing

Open `index.html` in a browser. No build step, no dependencies.

- **Activate:** click one of your un-activated ships (alternating
  activations, Federation vs. Raiders).
- **Maneuver:** move the mouse to plot — the shaded wedge is everything your
  ship can reach this turn (turn arc × drive rating). The readout shows the
  exact distance and turn you've plotted. Click to burn. Hover near the ship
  to turn in place; Esc / right-click cancels.
- **Fire:** enemies inside a live weapon's range *and* firing arc pulse red.
  Click one to shoot everything that bears; Space/Enter holds fire.

### Touch (iOS / Android)

The game is fully playable on phones and tablets — landscape recommended.

- **Press your ship and drag** the maneuver out; the wedge, path and
  readout follow your finger. **Release to burn.** Releasing without
  plotting anything keeps the ship selected so you can drag again.
- **Tap a pulsing enemy** to fire; the **Hold fire** button skips shooting.
- Tap any ship between activations to inspect it. On small screens the
  parts readout lists only damaged and destroyed bricks.
- Rounds continue until one fleet is reduced to bricks. Toggle **AI
  opponent** off for hot-seat play.

## Fleet manifest

| Class       | Drive | Turn arc | Armament                       |
|-------------|-------|----------|--------------------------------|
| Interceptor | 260u  | 95°      | 2 blaster bricks               |
| Cruiser     | 180u  | 60°      | 2 blasters + 1 heavy cannon    |
| Dreadnought | 120u  | 38°      | 2 blasters + 2 heavy cannons   |

Heavier hulls hit harder and soak more, but their tighter turn arcs and
shorter burns mean nimble ships can stay out of their forward guns — the
whole game lives in that continuous-maneuver trade-off.

## Code layout

- `js/parts.js` — canvas renderers for each LEGO element (studs, slopes,
  canopies, grilles, dishes, thrusters), plus damage scorch overlays
- `js/ships.js` — ship classes as LEGO parts manifests; stats derive from
  surviving parts
- `js/game.js` — continuous maneuver plotting, gunnery, per-brick damage,
  debris physics, simple AI, rendering and input
