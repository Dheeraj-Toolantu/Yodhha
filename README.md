# YODDHA – Rise of Legends

A playable 3D fighting game built from the *YODDHA – Rise of Legends* BRD. It runs in any modern browser on desktop or phone, using Three.js (WebGL) with no build step and no art assets: characters, arenas, effects, music and sound are all generated in code.

## Run it

ES modules need to be served over HTTP:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Three.js loads from the jsDelivr CDN, so you need an internet connection.

## What's in it

| Area | Included |
| --- | --- |
| Fighters | 6 original warriors (BRD §8.1): Dhanurdhar (ranged), Vajra (heavy), Twinblade (speed), Suryaveer (balanced), Vayurakshak (aerial), Chhayaketu (trickster). Each has its own stats, stance, weapons, combos, special and cinematic ultimate (Astra), plus 3 colour schemes. |
| Combat | 3D movement with sidesteps, light/heavy combo chains, launchers and juggles, air attacks, block, parry (also reflects projectiles), dodge with invulnerability, guard break, armour, counter hits, special and Astra cancels, combo damage scaling, hitstop, camera shake and slow motion. |
| Arenas | Agni Rann (battlefield at dusk), Chandrashila (moonlit temple), Varsha Ghats (river steps in monsoon rain, with lightning). |
| Modes | Story (Chapter I, 5 stages with a boss), Quick fight vs CPU (4 difficulties), Versus (2 players on one device), Training (10-step interactive tutorial), Practice (dummy settings, infinite meters, move list). |
| Progression | Warrior level, per-fighter mastery that unlocks colours (nothing for sale), 8 achievements, match stats. Saved in the browser's local storage. |
| Controls | Touch (floating stick + buttons, adjustable size and opacity), keyboard for two players, gamepads. |
| Settings | Music/effects volume, graphics quality (low/medium/high), camera shake and flashes, touch layout, round time, rounds to win. |

### Keyboard

- **Player 1:** WASD move (W/S sidestep) · J light · K heavy · L block (tap to parry) · Shift dodge · Space jump · U special · I Astra
- **Player 2:** arrows · Numpad 1 light, 2 heavy, 3 block, 0 dodge, 5 jump, 4 special, 6 Astra (or `,` `.` `/` Right Shift, Enter, `;` `'`)
- Esc or P pauses.

## Not in this build

The BRD's online and live-service items need servers and accounts, so they are not here: online ranked/private 1v1, matchmaking, authentication, server-side validation and anti-cheat, analytics, remote config, purchases. The BRD proposes Unity for the shipping client; this is a browser prototype of the combat and content, useful for playtesting the vertical slice.

## Code map

- `index.html` – UI screens, HUD, touch controls, styles
- `src/main.js` – renderer, post-processing, camera, menus, modes, HUD, progression
- `src/combat.js` – fighter state machine, hit resolution, projectiles, ultimates, match flow
- `src/data.js` – roster, frame data, arenas, story, achievements
- `src/anim.js` – pose library and blending
- `src/model.js` – procedural rigged character models and weapons
- `src/arena.js` – the three arenas
- `src/fx.js` – particles, trails, impact effects, beams
- `src/audio.js` – synthesised sound effects and music
- `src/ai.js` – CPU opponent and practice dummy
- `src/input.js` – keyboard, touch and gamepad input
- `src/merge.js` – static mesh merging to keep draw calls low
