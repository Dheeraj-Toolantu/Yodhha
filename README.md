# YODDHA – Rise of Legends

A playable 3D fighting game built from the *YODDHA – Rise of Legends* BRD. It runs in any modern browser on desktop or phone, using Three.js (WebGL) with no build step and no art assets: characters, arenas, effects, music and sound are all generated in code.

## Run it

ES modules need to be served over HTTP:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Three.js loads from the jsDelivr CDN, so you need an internet connection.

## Android app

`dist/YODDHA.apk` is a ready-to-install Android build (Android 7.0 or newer, landscape, works offline). Copy it to the phone, open it and allow "install unknown apps" when asked.

The app wraps the same game in a full-screen WebView and bundles Three.js and the fonts, so it needs no internet. It adds a native Wi-Fi link for two-phone battles (`android/src/com/yoddha/game/NetBridge.java`).

To rebuild it (no Gradle or Android Studio needed):

```bash
sudo apt-get install aapt zipalign apksigner dalvik-exchange openjdk-17-jdk
```

```bash
./android/build.sh
```

The first run downloads `android.jar` (API 34), Three.js 0.170.0 and the fonts into `android/build/cache`, then writes `dist/YODDHA.apk`. It creates a signing key at `android/yoddha-release.jks` if none exists. Keep that file (it is git-ignored): Android only installs an update over an existing copy if it is signed with the same key.

## Expo hosting (web)

The site can also be served by EAS Hosting at an `expo.app` address (`expo/`):

- **From GitHub:** add a repository secret `EXPO_TOKEN` (expo.dev → Account settings → Access tokens). Every push to `main` deploys via `.github/workflows/expo-hosting.yml`.
- **From your computer:** `cd expo && npm install && npx eas login && npm run deploy`. The first run asks to create the project and pick a subdomain.

Wi-Fi battles need the Android app; everything else plays in the browser.

## Wi-Fi battle (Android)

1. Put both phones on the same Wi-Fi network, or turn on one phone's hotspot and connect the other to it.
2. On both phones open **Wi-Fi battle**.
3. One phone taps **Host a battle**. The other sees it under *Battles on this Wi-Fi* and taps **Join**. If it does not appear (some routers block broadcasts), type the address shown on the host phone and tap **Join**.
4. Both pick a warrior and colours, the host picks the arena, and both tap **Ready!**

Each player sees their own warrior on the left. Rematch or change fighters from the results screen.

How it works: both phones run the same fixed-step simulation in lockstep. Each phone sends its inputs a few frames ahead over TCP (port 47615), so a normal Wi-Fi round trip never stalls the fight. Hosts announce themselves with UDP broadcasts on port 47616. Once a second the phones compare a checksum of the fight; if they ever disagree, the host sends its full state and both continue from it. For testing on a computer, open two browser tabs at `index.html?lan=test`; they connect through a BroadcastChannel.

## What's in it

| Area | Included |
| --- | --- |
| Fighters | 6 original warriors (BRD §8.1): Dhanurdhar (ranged), Vajra (heavy), Twinblade (speed), Suryaveer (balanced), Vayurakshak (aerial), Chhayaketu (trickster). Each has its own stats, stance, weapons, combos, special and cinematic ultimate (Astra), plus 3 colour schemes. |
| Combat | 3D movement with sidesteps, light/heavy combo chains, launchers and juggles, air attacks, block, parry (also reflects projectiles), dodge with invulnerability, guard break, armour, counter hits, special and Astra cancels, combo damage scaling, hitstop, camera shake and slow motion. |
| Arenas | Agni Rann (battlefield at dusk), Chandrashila (moonlit temple), Varsha Ghats (river steps in monsoon rain, with lightning). |
| Modes | Story (Chapter I, 5 stages with a boss), Quick fight vs CPU (4 difficulties), Versus (2 players on one device), Training (10-step interactive tutorial), Practice (dummy settings, infinite meters, move list). |
| Progression | Warrior level, per-fighter mastery that unlocks colours (nothing for sale), 8 achievements, match stats. Saved in the browser's local storage. |
| Characters | Anatomical human bodies: one smooth skinned mesh per fighter (chest, abs, shoulders, biceps, calves) that bends at the joints, sculpted heads with jaw, cheekbones, nose, lips and ears, real eyes that blink, eyebrows, tapered hairlines and beards, closed fists with fingers, bare feet in sandals. |
| Multiplayer | Wi-Fi battles between two Android phones (lockstep netcode with desync repair), plus Versus on one device. |
| Controls | Touch (floating stick + buttons, adjustable size and opacity), keyboard for two players, gamepads. |
| Settings | Music/effects volume, graphics quality (low/medium/high), camera shake and flashes, touch layout, round time, rounds to win. |

### Keyboard

- **Player 1:** WASD move (W/S sidestep) · J light · K heavy · L block (tap to parry) · Shift dodge · Space jump · U special · I Astra
- **Player 2:** arrows · Numpad 1 light, 2 heavy, 3 block, 0 dodge, 5 jump, 4 special, 6 Astra (or `,` `.` `/` Right Shift, Enter, `;` `'`)
- Esc or P pauses.

## Not in this build

Wi-Fi battles cover local multiplayer. The BRD's internet and live-service items need servers and accounts, so they are not here: online ranked 1v1 over the internet, matchmaking, authentication, server-side validation and anti-cheat, analytics, remote config, purchases. The BRD proposes Unity for the shipping client; this is a browser prototype of the combat and content, useful for playtesting the vertical slice.

## Code map

- `index.html` – UI screens, HUD, touch controls, styles
- `src/main.js` – renderer, post-processing, camera, menus, modes, HUD, progression
- `src/combat.js` – fighter state machine, hit resolution, projectiles, ultimates, match flow
- `src/data.js` – roster, frame data, arenas, story, achievements
- `src/anim.js` – pose library and blending
- `src/model.js` – procedural rigged character models, armour and weapons
- `src/human.js` – skinned human body, sculpted head, eyes, hair, hands and feet
- `src/net.js` – Wi-Fi lobby, lockstep netcode, checksums and state resync
- `src/arena.js` – the three arenas
- `src/fx.js` – particles, trails, impact effects, beams
- `src/audio.js` – synthesised sound effects and music
- `src/ai.js` – CPU opponent and practice dummy
- `src/input.js` – keyboard, touch and gamepad input
- `src/merge.js` – static mesh merging to keep draw calls low
- `android/` – Android app (manifest, WebView activity, Wi-Fi bridge, icons, `build.sh`)
