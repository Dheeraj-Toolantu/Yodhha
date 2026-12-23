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

The app wraps the same game in a full-screen WebView and bundles Three.js and the fonts, so it needs no internet (except for internet battles). It adds a native Wi-Fi link for two-phone battles (`android/src/com/yoddha/game/NetBridge.java`).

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

Internet battles work in the browser and in the app. Wi-Fi battles without internet need the Android app.

## Internet battle (browser or app)

1. Both players open **Online battle**.
2. One taps **Create room** and sends the 5-letter room code to the other (**Copy** or **Share**).
3. The other types the code under **Join with code** and taps **Join**.
4. Both pick a warrior, the host picks the arena, and both tap **Ready!** The room shows your ping.

Tap 😊 (in the room, or next to Pause during the fight) to send an emoji; it pops up over your warrior on both screens.

The fight runs directly between the two devices over a WebRTC data channel, with the same lockstep netcode as Wi-Fi battles. The input delay is picked from the measured ping (up to 12 frames), so it stays smooth on normal home and mobile connections. The public PeerJS server (0.peerjs.com) only introduces the two players; no account is needed. A few strict networks (some offices, some mobile carriers) block direct connections; then the join times out with a message, and another network usually works. Options in the page URL:

- `?peerhost=example.com&peerport=443&peerpath=/` – use your own PeerJS server (`npx peer --port 9000`), add `&peersecure=0` for plain HTTP.
- `?turn=turn:turn.example.com:3478&turnuser=…&turnpass=…` – add a TURN relay for networks that block direct connections.

## Wi-Fi battle (Android)

1. Put both phones on the same Wi-Fi network, or turn on one phone's hotspot and connect the other to it.
2. On both phones open **Online battle**.
3. One phone taps **Host on Wi-Fi**. The other sees it under *Battles on this Wi-Fi* and taps **Join**. If it does not appear (some routers block broadcasts), type the address shown on the host phone and tap **Join**.
4. Both pick a warrior and colours, the host picks the arena, and both tap **Ready!**

Each player sees their own warrior on the left. Rematch or change fighters from the results screen.

How it works: both phones run the same fixed-step simulation in lockstep. Each phone sends its inputs a few frames ahead over TCP (port 47615), so a normal Wi-Fi round trip never stalls the fight. Hosts announce themselves with UDP broadcasts on port 47616. Once a second the phones compare a checksum of the fight; if they ever disagree, the host sends its full state and both continue from it. For testing on a computer, open two browser tabs at `index.html?lan=test`; they connect through a BroadcastChannel.

## Rann Bhoomi (battle royale on a real-world map)

Menu → **Rann Bhoomi**. Up to 24 warriors (you, friends and CPU warriors) jump from a flying vimana onto a battlefield built from a real place, loot weapons and fight until one is left, while the Maya barrier closes in.

1. **Pick the area.** The world map is the same one the AR kite battle game uses: MapLibre GL with free OpenStreetMap vector tiles from OpenFreeMap in the game palette, 3D buildings and a tilted view with sky haze, falling back to the standard OSM tiles. Move it so the gold square covers the 5 km × 5 km area you want, or search for a place, use your location or pick a famous city. Choose your warrior, the battlefield theme, how places of worship are handled and how many CPU warriors join.
2. **Smart battle conversion, on the same map.** The battlefield is built from the map features already loaded for that square (roads, railways, stations, hospitals, schools, fuel stations, parks, shops, industry, bridges, water, stadiums, hills and places of worship); if the map shows too little, or only the fallback tiles loaded, the game asks the OpenStreetMap Overpass API instead. Each feature becomes a fantasy place. The converted battlefield is then laid over that same map, which tilts to 3D with a pin and fantasy name for every place and the first barrier ring; a slider blends between the real map and the battlefield. The battlefield is drawn under the real roads, 3D buildings and labels, so street and area names stay readable and it still looks like the real map; every pin shows its fantasy name with the real landmark or area under it. A 5 km square becomes a 2 km battlefield. If the map servers can't be reached, it builds a fictional land for that spot and says so.
In the match the real names come along: a strip at the top shows the real area and road you are on, an "Entering …" banner marks each new area, street names float over nearby roads, and the minimap and big map show road and area names.
3. **Validation report.** Before the match you see what each feature became and the result of every check. A map that fails is repaired, regenerated (up to 2 more tries) or rejected.

| Real feature | Becomes | Role in the match |
| --- | --- | --- |
| Primary / arterial roads | Royal ancient highways | Main routes, wide and readable, with gates, milestones and cover |
| Local roads | Stone alleys | Shortcuts and ambush routes; dead ends are joined up |
| Highways | Grand king's roads | Fast rotation (more cars and mopeds parked along them); long sightlines broken with ruins and rocks |
| Railway stations | Warrior armouries | Weapon and armour hubs |
| Metro stations | Underground weapon vaults | High-value loot and fictional tunnels between vaults |
| Hospitals / clinics | Healing caves | Healing items and a healing aura |
| Schools / colleges | Gurukuls | Training trials and ability scrolls |
| Fuel stations | Agni shrines | Fire relics and fire arrows; risky flame challenge |
| Parks / gardens | Enchanted forests | Stealth (harder to spot), herbs, hidden paths |
| Shopping / commercial | Royal bazaars | Coins, crafting materials and trading (no weapons sold) |
| Industrial | Ancient forges | Weapon upgrades with fragments and star iron |
| Bridges | Guarded stone bridges | Chokepoints, always with a ford or second crossing |
| Lakes / rivers | Sacred waters | Swimming drains stamina; water relic, spirit pools |
| Stadiums | Colosseum | Optional boss (the Guardian) with a mythic reward |
| Hills | Hill fortresses / watchtowers | High ground; scouting reveals nearby warriors |
| Places of worship / heritage | Sanctuaries of lore | No fighting inside, or left out of the play area (your choice) |

Real names are never shown; every place gets a fictional name. Every feature can be switched off in *Conversion rules*.

**Checks (all automatic):** enough land to play on; draw-call and object budgets for your graphics setting; long sightlines broken with cover; every bridge has an alternative crossing; walkable areas are connected; every required objective is reachable; no loot in unreachable places; every landing spot has at least 2 escape routes; every barrier stage leaves enough connected land.

**Real ground.** The battlefield keeps the real shape of the land. While the area is converted, the game reads the real elevation for the square (open Terrarium elevation tiles on AWS, the same data MapLibre's terrain uses) and keeps its hills, ridges and valleys, scaled to fit: gentle places get a little exaggeration, mountain towns are capped so they stay playable. Natural landforms are layered on top: broad rolling hills, sharp ridgelines, small undulations, banks that slope down to rivers and lakes, and a mountain rim at the edge of the world. Towns, bazaars and the colosseum are kept flatter, house plots are levelled, and roads are smoothed, so everything stays walkable; the validation report shows how much real relief the area has. Steep slopes turn to bare, streaked rock, the highest ground to scree (and snow in the snow theme), and the ground has fine surface relief that catches the light. Beyond the edge, a range of mountains with rock faces and snowy peaks fades into the haze. If the elevation tiles can't be reached, the natural landforms are used on their own. In an online match the host sends the elevation with the map, so every player walks the same hills.

**Sky and weather.** The sun crosses the sky: the light warms at sunset, then the moon takes over with cool light, stars and darker fog, and the day comes back (one day is 16 minutes; switch it off in *Settings*). The moonlit theme keeps its night. In the monsoon theme thunderstorms roll through: lightning flashes over the land, bolts strike in the distance, and the thunder arrives after the light.

**Battlefield sound.** The ambience follows where you stand: wind that grows on high ground and in the snow and dust, leaves rustling in woods, rivers when you are near water, rain in the monsoon, songbirds and a distant koel by day, crickets and frogs at night. Footsteps match the ground: grass, paved roads and bazaars, sand or snow, wading in water, and wooden floors in houses. Other warriors' footsteps can be heard close by.

**Houses you can walk into.** Villages along the lanes and havelis in the bazaars are real buildings with rooms: walls with door gaps, framed doors and windows, a plinth and floor, and furniture (charpai beds, chests, tables, shelves, a chulha stove, pots, lamps and rugs). Huts have one room, most houses two or three (a hall at the front, a bedroom and a kitchen or store behind), and havelis four, with front and back doors. Loot lies on the rugs inside. Step in and the roof lifts away and the walls drop to waist height, so you can see the whole room from above. Walls stop movement, arrows and melee swings, and spears are weaker in tight rooms. CPU warriors go in and out by the doors. Stalls and trees are kept off the doorsteps, and the ground under each house is levelled.

**Loot you can recognise:** every item is a small 3D model of what it is: a curved talwar, a gada with a ribbed gold head, a round leather dhal with bosses, a spear with a red tassel, a recurved bow, a toothed chakra, a staff with a gem, a caged elemental relic, a kavach breastplate, a bundle of herbs, a red vial, a blue tonic bottle, a bundle of arrows, a stack of mudras, star-iron ore, a bolt of silk and a rolled scroll. Each one floats over a ring in its rarity colour (rare and better items add a light beam), and its name appears above it when you are close.

**Weapons:** sword, gada (breaks guards, hits an area), dhal shield (bigger parry window), bhala spear (longest reach, weaker indoors), bow (needs arrows), chakra (returning disc), staff, and elemental relics: fire (Flame Ring), water (Healing Tide), wind (Gale Step), thunder (Vajra Strike, telegraphed). Rarities: common, rare, epic, legendary (unique named weapons with one signature effect each) and mythic (limited charges, only from the Colosseum Guardian). Better loot comes from riskier places and objectives, not from richer real-world areas. Duplicates become crafting fragments. Loot tables are versioned and rolled only by the match authority.

**Themes:** each theme renames every place and changes the whole look of the battlefield: sky, light, colour grade, ground, trees, grass and flowers, water and weather. Pick one on a theme card before you generate, or restyle the same battlefield from the report.

| Theme | Look |
|---|---|
| Itihasa (epic India) | Golden afternoon, temples, banyans, marigold fields, drifting petals |
| Mistvale (high fantasy) | Cool misty vale, stone keeps, pine woods, light motes |
| Marubhumi (desert kingdom) | Dunes, sandstone forts, date palms, dust storms |
| Himagiri (snow peaks) | Snowfields, snow-capped pines, frozen lakes, snowfall |
| Varsha (monsoon jungle) | Lush rain-soaked jungle, swollen rivers, rain |
| Chandraratri (moonlit night) | Stars and moon, glowing lamps and braziers, fireflies |
| Kurukshetra (war at dusk) | Blood-red sunset over a scorched plain, embers |

**Vehicles on the roads.** Bicycles, tricycles with a cargo box, Luna mopeds and small cars stand along the road edges (about 20 to 50 per map, more cars on the big roads and more cycles in the lanes). Walk up and press F (*Ride* on touch) to get on, steer with the stick, and F (*Get off*) to step down to the side. Each rides at full speed only on roads: bicycle up to 40 km/h, tricycle 30, Luna 55, car 75, all slower on open ground, and none crosses deep water or enters a house. While riding you can't attack or block. A hit knocks you off a cycle or moped; a car takes half the damage and, at speed, a moped or car knocks down warriors in its way. Riders pedal, steer and lean into turns; the camera pulls back while you ride. Online, your own device steers your vehicle and the host moves everyone else's.

**Throwing.** With a bhala or a gada in hand press G (*Throw* on touch, shown only when you hold one). The spear flies flat and far (about 34 m, almost twice its blow's damage); the gada is heavy and short (about 16 m) and knocks the target down. Aim snaps to a foe in front of you. The weapon leaves your hand (you switch to your other weapon) and lands as loot where it falls, so you can run and pick it up again; in deep water it is lost. CPU warriors throw too when they carry a spare weapon.

**Walls protect.** Nothing passes between the inside of a house and the outside through a wall: swings, arrows, thrown weapons, chakras, Specials, Astras and relic blasts are all stopped (a message tells the attacker). Arrows and thrown weapons hit the wall itself; an open doorway in a straight line is still open.

**A natural run.** Warriors run with a real stride: it lengthens with speed so the feet keep pace with the ground, the swinging knee folds high and the back foot pushes off the toes, the arms pump against the legs, the shoulders turn against the hips, the body leans forward, rises through each stride and banks into turns. Slow steps blend back into a relaxed walk. Quick fight keeps its own fighting-stance footwork.

**Runs cool on phones.** The battlefield's houses, trees, rocks and props are batched per 320 m tile, so only the tiles in view and inside the fog are drawn, and the shadow pass only draws the tiles near you (about 4 to 5 times fewer triangles per frame than one batch for the whole map). Frames are capped: 60 a second on phones and tablets (90 and 120 Hz screens would otherwise draw twice as often), 30 in menus everywhere, and *Settings → Frame rate* offers 30 (battery saver), 60 or the screen's maximum. On touch devices, at any graphics preset, shadows use cheaper filtering and are redrawn every other frame, and adaptive resolution steps down sooner (to 70%) when the phone can't hold the frame rate.

**Smooth view, bigger warriors.** The battle runs at 30 steps a second, and every frame draws the warriors and the camera between the last two steps, so running looks smooth at any frame rate; the camera also follows the rise and fall of the ground smoothly instead of bobbing. Warriors are drawn a quarter larger than in the arena so they read well on the open land (reach and hit areas are unchanged). Warriors have bodies and push each other apart instead of standing inside one another (a dodge still slips past).

**In a fight** a bar at the top shows the warrior you are fighting: name, health (with a pale trail that shows the damage you just dealt), weapon, armour and whether they are guarding. When you aren't turning the camera yourself it eases round to keep your foe in front and pulls back a little so both warriors stay in frame. CPU warriors look for fights from further away, so you meet them more often.

**Fighting** works like Quick fight, with the same keys and touch buttons. Lights chain into a three-hit combo (the finisher knocks down), a heavy right after a light is a launcher, and swings lunge toward the target. Each warrior has a Special on a cooldown (U) and an Astra (I) that charges as you deal and take damage: Agni Baan and Gandiva Varsha, Gada Prahar and Prithvi Kampan, Vidyut Kadam and Sahasra Dhaar, Surya Chakra and Surya Kiran, Vayu Chakra and Pralay Bavandar, Chhaya Gaman and Maya Pratibimb. A Special or Astra pressed during a move comes out when the move ends. Every blow you land or take has weight: a short freeze, a camera kick that grows with heavy hits, finishers and knockdowns, an impact burst and dust, steel clangs and gada thuds, stronger knockback, bigger damage numbers for heavy hits, and your own damage shown in red. A red ring marks the foe your melee attacks will snap to, and a defeat lands with a longer freeze, a flash and a boom. CPU warriors fight like people: they read a wind-up after a short delay, punish missed swings, keep a landed combo going, use heavy attacks to break a raised guard and back off when out of stamina.

**Controls:** WASD move · mouse look (click to lock) · J or left click light · K or right click heavy · L or C block (just before a hit: parry) · Shift dodge · Space jump / leave the vimana · U Special · I Astra · F use, pick up, ride or get off · G throw a bhala or gada · R swap weapon · Q relic · H heal · M map · Esc menu. Touch: the Quick fight buttons (Light, Heavy, Block, Jump, Dodge, Special, Astra) in an arc around Light, with Pick up (shown only when there is something to pick up; it reads Ride or Get off by a vehicle), Relic, Heal, Swap and Throw (shown only with a bhala or gada) beside them. Nothing overlaps on phones or tablets: the minimap shrinks above the buttons, the weapon slots and health bar sit between the stick and the buttons, and the kill feed moves under the barrier timer.

**With friends:** *Host a room* gives a code; friends tap *Join with code*. The host picks the area and starts; everyone builds the same battlefield on their own device. The host's device runs the match (loot, damage, CPU warriors, barrier); the others move their own warrior and send their actions. Needs internet (PeerJS, like Internet battles).

## What's in it

| Area | Included |
| --- | --- |
| Fighters | 6 original warriors (BRD §8.1): Dhanurdhar (ranged), Vajra (heavy), Twinblade (speed), Suryaveer (balanced), Vayurakshak (aerial), Chhayaketu (trickster). Each has its own stats, stance, weapons, combos, special and cinematic ultimate (Astra), plus 3 colour schemes. |
| Combat | 3D movement with sidesteps, light/heavy combo chains, launchers and juggles, air attacks, block, parry (also reflects projectiles), dodge with invulnerability, guard break, armour, counter hits, special and Astra cancels, combo damage scaling, hitstop, camera shake and slow motion. |
| Arenas | Agni Rann (Kurukshetra-style battlefield at sunset: cracked earth with normal maps, footprints and scorch marks, stones, broken swords, spears, shields and arrows, chariots, banners, carved pillars and ruins, a fort with chhatris, a temple shikhara, burning war camps with smoke and embers, torches, drifting dust banks and sun shafts), Chandrashila (moonlit temple courtyard: polished granite strewn with marigold petals, kumkum and rice, a glowing mandala, carved pillars hung with marigold garlands and brass bells, brass lamp towers with incense smoke, a carved enclosure wall lined with diyas, three gopuram gateways, the main shikhara and side shrines, banyan trees, mist and moonbeams), Varsha Ghats (river steps in the monsoon: rain-soaked stone with puddles that catch the lantern light and moss in the joints, a long flight of steps with diyas, chhatri pavilions with bells, bamboo parasols over priests' platforms, saffron flags, marigold baskets, boats bobbing on a rain-dimpled river, havelis with lit windows and balconies, riverside temples, rain splashes, mist and lightning). |
| Graphics | Physically based materials, soft shadows, sunset sky reflections on gold and bronze, bloom, per-arena colour grading (contrast, split toning, vignette, film grain), contact shadows and a rim light on the fighters (cool against Agni Rann's warm sunset, moonlit in the temple) that keeps their silhouettes clear in every arena. Dhanurdhar wears a dhoti with a woven gold zari border that sways with his legs, gold bajubands, leather wrist guards and a carved bow with gold fittings; the string and inlay light up as he draws, and the arrow leaves with a burst of sparks and a glowing trail. Faces frown when attacking and wince when hit. The Emerald Forest skin has a magic bow with green energy. The other warriors have their own outfits too: Vajra a cape-like angavastram, lion buckle and armoured tassets; Twinblade a woven patka sash and twin scabbards; Suryaveer sun-disc pauldrons and a pearl mala; Vayurakshak feather fans and arm wraps; Chhayaketu a dark mantle, silver chain and thigh knives. All arenas are lit brighter so the fighters stand out. |
| Players | Player 1 is always blue and Player 2 always red (online: you are blue). The colour shows on the ring under each fighter, the name plates (with clearer names and P1/P2 or YOU/CPU tags), and every hit: sparks, flashes and a ground ring under the fighter who was struck take the attacker's colour. |
| Victory | Each warrior ends the match with a signature winning pose: Dhanurdhar's Arrow to the Heavens, Vajra's Earthshaker Roar, Twinblade's Crossed Lightning, Suryaveer's Salute to Surya, Vayurakshak's Eye of the Storm and Chhayaketu's Shadow Veil. |
| Modes | Story (Chapter I, 5 stages with a boss), Quick fight vs CPU (4 difficulties), Versus (2 players on one device), Training (10-step interactive tutorial), Practice (dummy settings, infinite meters, move list). |
| Progression | Warrior level, per-fighter mastery that unlocks colours (nothing for sale), 8 achievements, match stats. Saved in the browser's local storage. |
| Characters | Anatomical human bodies: one smooth skinned mesh per fighter (chest, abs, shoulders, biceps, calves) that bends at the joints, sculpted heads with jaw, cheekbones, nose, lips and ears, real eyes that blink, eyebrows, tapered hairlines and beards, closed fists with fingers, bare feet in sandals. |
| Sound | Synthesised music with its own theme for each arena (war drums and shehnai, tabla and bansuri, pakhawaj and santoor), arena ambience (wind and fire, crickets and temple bells, rain and thunder) and footsteps on each surface. |
| Multiplayer | Internet battles with room codes and emoji chat (WebRTC, browser or app) and Wi-Fi battles between two Android phones, both with lockstep netcode and desync repair; plus Versus on one device. |
| Controls | Touch (floating stick + buttons, adjustable size and opacity), keyboard for two players, gamepads. |
| Settings | Music/effects volume, graphics quality (low: no shadows or post effects; medium: phones; high: sharper shadows, more battlefield detail; ultra: the sharpest shadows and full resolution on high-density screens), adaptive resolution (only when frames really struggle, under about 24 per second, the render scale drops a step, never below 80%, and climbs back when there is headroom), Rann Bhoomi day and night cycle, camera shake and flashes, touch layout, round time, rounds to win. |

### Keyboard

- **Player 1:** WASD move (W/S sidestep) · J light · K heavy · L block (tap to parry) · Shift dodge · Space jump · U special · I Astra
- **Player 2:** arrows · Numpad 1 light, 2 heavy, 3 block, 0 dodge, 5 jump, 4 special, 6 Astra (or `,` `.` `/` Right Shift, Enter, `;` `'`)
- Esc or P pauses.

## Not in this build

Internet and Wi-Fi battles cover friendly 1v1 with a room code. The BRD's live-service items need servers and accounts, so they are not here: ranked play, random matchmaking, authentication, server-side validation and anti-cheat, analytics, remote config, purchases. The BRD proposes Unity for the shipping client; this is a browser prototype of the combat and content, useful for playtesting the vertical slice.

## Code map

- `index.html` – UI screens, HUD, touch controls, styles
- `src/main.js` – renderer, post-processing, camera, menus, modes, HUD, progression
- `src/combat.js` – fighter state machine, hit resolution, projectiles, ultimates, match flow
- `src/data.js` – roster, frame data, arenas, story, achievements
- `src/anim.js` – pose library and blending
- `src/model.js` – procedural rigged character models, armour and weapons
- `src/human.js` – skinned human body, sculpted head, eyes, hair, hands and feet
- `src/net.js` – online lobby (internet room codes via PeerJS, Wi-Fi), lockstep netcode, checksums and state resync
- `src/arena.js` – the three arenas
- `src/fx.js` – particles, trails, impact effects, beams
- `src/audio.js` – synthesised sound effects and music
- `src/ai.js` – CPU opponent and practice dummy
- `src/input.js` – keyboard, touch and gamepad input
- `src/br_rules.js` – Rann Bhoomi conversion rules and themes, validation thresholds, weapon families, rarities, items and versioned loot tables
- `src/br_worldmap.js` – the world map (MapLibre GL + OpenFreeMap vector tiles, game palette, raster fallback), the 5 km square, reading its features, and the battlefield overlay
- `src/br_geo.js` – place search, map-tile and Overpass features to battlefield input, offline fictional land
- `src/br_mapgen.js` – smart battle conversion (grid, terrain, places, structures, loot, spawns) and map validation with repair, regeneration or rejection
- `src/br_world.js` – battlefield rendering (terrain, instanced buildings and trees, walk-in houses with roofs that lift away inside, bridges, water, sky, Maya barrier)
- `src/br_house.js` – walk-in house plans (rooms, doors, furniture, loot spots) and room-to-room routing for CPU warriors
- `src/br_items.js` – 3D models and name tags for every loot item
- `src/br_vehicles.js` – vehicle kinds (speed, handling, ramming) and where they are parked along the roads
- `src/br_vehicle_models.js` – procedural bicycle, tricycle, Luna moped and car models
- `src/br_sim.js` – battle royale simulation: drop, movement, weapons, relics, loot, objectives, barrier, CPU warriors
- `src/br_view.js` – puppets, camera, controls, HUD, minimap
- `src/br_net.js` – host-authoritative rooms, snapshots and inventory sync
- `src/br_ui.js` – area picker, conversion report, match flow, results
- `src/merge.js` – static mesh merging to keep draw calls low
- `android/` – Android app (manifest, WebView activity, Wi-Fi bridge, icons, `build.sh`)
