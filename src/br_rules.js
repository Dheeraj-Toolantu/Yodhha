// YODDHA Battle Royale ("Rann Bhoomi"): configurable rules.
// Everything that decides how a real map becomes a battlefield lives here as data, so mappings
// can be reviewed and changed per world theme without touching the generator:
//   FEATURES      – the geographic feature catalogue (section 9): real feature -> gameplay function
//   THEMES        – what each feature is called and how it looks in a given world theme
//   VALIDATION    – thresholds for the automated map checks (section 10.3)
//   FAMILIES, TIERS, ITEMS, LOOT_TABLES – weapons, rarity and loot (section 11)

export const RULES_VERSION = 'br-rules-1.0.0';

// ------------------------------------------------------------------ 9. geographic feature conversion
// kind: road | zone | poi | water. `fn` is the gameplay function; `notes` the design notes the
// generator follows (each one is implemented; see br_mapgen.js and br_game.js).
export const FEATURES = [
  { key: 'arterial', kind: 'road', real: 'Primary / arterial roads', fn: 'Main traversal routes and rotation corridors', notes: 'Readable width; gates, milestones and cover along the route.', width: 9 },
  { key: 'local', kind: 'road', real: 'Local roads / lanes', fn: 'Shortcuts, ambush routes and exploration', notes: 'Dead ends are joined to the network so lanes never trap players.', width: 5 },
  { key: 'highway', kind: 'road', real: 'Highways', fn: 'Fast rotations (no vehicles)', notes: 'Long sightlines are broken with ruins, rocks and arches.', width: 13 },
  { key: 'railway', kind: 'poi', real: 'Railway stations', fn: 'Weapon and armour loot hub', notes: 'Fictional armoury hall; no rail operations are reproduced.', risk: 3 },
  { key: 'metro', kind: 'poi', real: 'Metro stations', fn: 'High-value loot and underground route', notes: 'Fictional vault; tunnels link vaults to each other, not to real lines.', risk: 4 },
  { key: 'hospital', kind: 'poi', real: 'Hospitals / clinics', fn: 'Health recovery and support items', notes: 'Entirely fictional healing cave. Never a combat target; no medical advice.', risk: 1 },
  { key: 'school', kind: 'poi', real: 'Schools / colleges', fn: 'Training, ability scrolls and skill challenges', notes: 'Fictional open-air gurukul; no real school is depicted or targeted.', risk: 2 },
  { key: 'fuel', kind: 'poi', real: 'Fuel stations', fn: 'Fire resources and risk/reward encounters', notes: 'Magical fire braziers only; nothing resembles fuel.', risk: 3 },
  { key: 'park', kind: 'zone', real: 'Parks / gardens', fn: 'Stealth, herbs, hidden paths and nature encounters', notes: 'Foliage keeps trunks thin and canopies high so visibility stays fair.', risk: 1 },
  { key: 'commercial', kind: 'zone', real: 'Shopping / commercial areas', fn: 'Currency, crafting materials and trade quests', notes: 'Bazaars hold coins and materials, never weapons.', risk: 2 },
  { key: 'industrial', kind: 'zone', real: 'Industrial areas', fn: 'Weapon crafting and upgrade challenges', notes: 'Stylised anvils and forges.', risk: 3 },
  { key: 'bridge', kind: 'road', real: 'Bridges', fn: 'Chokepoints and tactical crossings', notes: 'Every crossing gets an alternative (another bridge, a ford or a swim).', risk: 3 },
  { key: 'water', kind: 'water', real: 'Lakes / rivers', fn: 'Water abilities and traversal constraints', notes: 'Swimming is slow, drains stamina and blocks weapons.', risk: 1 },
  { key: 'stadium', kind: 'poi', real: 'Stadiums / arenas', fn: 'High-visibility objective or boss arena', notes: 'Optional high-risk hotspot with a guardian.', risk: 5 },
  { key: 'hill', kind: 'poi', real: 'Hills / elevated terrain', fn: 'High-ground advantage and lookout quests', notes: 'Gentle slopes on every side and walls with several gates.', risk: 3 },
  { key: 'worship', kind: 'poi', real: 'Places of worship / heritage sites', fn: 'Story discovery / non-combat interaction', notes: 'Neutral sanctuary: no damage inside, no loot. Can be excluded from play.', risk: 0 },
];
export const FEATURE = Object.fromEntries(FEATURES.map((f) => [f.key, f]));

// Fantasy names and colours per world theme. Add a theme here to reskin every map.
export const THEMES = {
  itihasa: {
    name: 'Itihasa (epic India)',
    names: {
      arterial: 'Royal ancient highway', local: 'Stone alley', highway: "Grand King's Road", railway: 'Warrior Armoury', metro: 'Underground Weapon Vault',
      hospital: 'Healing Cave', school: 'Gurukul', fuel: 'Agni Shrine', park: 'Enchanted Forest', commercial: 'Royal Bazaar', industrial: 'Ancient Forge',
      bridge: 'Guarded Stone Bridge', water: 'Sacred Waters', stadium: 'Colosseum', hill: 'Hill Fortress', worship: 'Sanctuary of Lore', ruins: 'Forgotten Ruins',
    },
    prefixes: ['Surya', 'Chandra', 'Vayu', 'Indra', 'Megha', 'Hiranya', 'Kesari', 'Neela', 'Agni', 'Prithvi', 'Tara', 'Kanaka', 'Shila', 'Vana', 'Ratna', 'Dhruva', 'Simha', 'Garuda', 'Padma', 'Kaveri'],
    colors: { field: '#7f8a4a', field2: '#9a8f58', forest: '#3d5a2a', bazaar: '#b8875a', forge: '#5a4a44', village: '#8f7a5a', colosseum: '#a88a64', sanctuary: '#8fa070', road: '#b5a58a', roadEdge: '#7d6c55', highway: '#c9b89a', water: '#2d6f8a', excluded: '#3a4a3a' },
    sky: { top: 0x3f6fae, horizon: 0xf2c79a, fog: 0xd8b893 },
  },
  mistvale: {
    name: 'Mistvale (high fantasy)',
    names: {
      arterial: 'Old Imperial Road', local: 'Cobbled Lane', highway: 'Great Caravan Way', railway: 'Knight Armoury', metro: 'Deep Vault',
      hospital: 'Mending Grotto', school: 'Warrior Academy', fuel: 'Ember Temple', park: 'Faewood', commercial: 'Market Square', industrial: 'Dwarven Forge',
      bridge: 'Warden Bridge', water: 'Spirit Pools', stadium: 'Combat Pit', hill: 'Watchtower Keep', worship: 'Quiet Sanctuary', ruins: 'Old Ruins',
    },
    prefixes: ['Ash', 'Briar', 'Cinder', 'Dawn', 'Elder', 'Frost', 'Gale', 'Haven', 'Iron', 'Moss', 'Raven', 'Silver', 'Stone', 'Thorn', 'Willow', 'Amber', 'Mist', 'Oak', 'Storm', 'Wolf'],
    colors: { field: '#6f8a5a', field2: '#86906a', forest: '#2f5236', bazaar: '#a8906a', forge: '#4d4a50', village: '#857a66', colosseum: '#9a8a74', sanctuary: '#7f9a80', road: '#a8a090', roadEdge: '#6d675c', highway: '#bdb5a2', water: '#2a5f7a', excluded: '#34443a' },
    sky: { top: 0x4a6d96, horizon: 0xdcd6c8, fog: 0xc8c6b8 },
  },
};

export const DEFAULT_BR_OPTIONS = {
  theme: 'itihasa',
  sanctuary: 'neutral', // neutral (non-combat, story) | exclude (removed from the play area)
  areaKm: 5,
  bots: 15, // CPU warriors filling the match
  scale: 0.4, // game units per real metre: 5 km becomes a 2 km battlefield
  enabled: Object.fromEntries(FEATURES.map((f) => [f.key, true])),
};

// ------------------------------------------------------------------ 10.3 validation thresholds
export const VALIDATION = {
  escapeRoutes: 2, // every spawn needs at least this many separate ways out
  escapeRadius: 46, // game units checked around a spawn
  minLandShare: 0.3, // reject areas that are mostly water
  mainComponentShare: 0.7, // walkable land must mostly be one connected region
  zoneMinPlayable: 0.55, // each safe zone circle must be at least this playable
  zoneMinConnected: 0.8, // ...and its playable part mostly connected
  maxSightline: 230, // longest open straight road run before cover is added
  budget: { high: { structures: 2600, trees: 5200, props: 2400 }, medium: { structures: 1500, trees: 2800, props: 1400 }, low: { structures: 900, trees: 1500, props: 800 } },
  maxRegenerations: 2,
};

// ------------------------------------------------------------------ 11.1 weapon families
// Stats: dmg per hit, range (units), rate (attacks per second), stam (stamina per attack),
// cd (cooldown in seconds, ranged/ability), proj (projectile speed), dur (hits before it breaks; 0 = never).
// model: which hand weapons the warrior holds. pose: attack animation from anim.js.
export const FAMILIES = {
  fists: { name: 'Bare hands', role: 'Last resort', kind: 'melee', dmg: 6, range: 1.6, rate: 2.4, stam: 6, model: {}, pose: 'jabR', heavyPose: 'roundhouse', counter: 'Anything outranges you.' },
  sword: { name: 'Sword', role: 'Fast melee damage and combos', kind: 'melee', dmg: 12, range: 2.2, rate: 2.2, stam: 9, combo: 3, model: { R: 'talwar' }, pose: 'slashR', heavyPose: 'spinSlash', counter: 'Short range; keep your distance and punish missed swings.' },
  gada: { name: 'Gada', role: 'High impact, guard break and area impact', kind: 'melee', dmg: 24, range: 2.5, rate: 0.85, stam: 18, guardBreak: true, area: 2.2, model: { R: 'gada' }, pose: 'overhead', heavyPose: 'slam', counter: 'Slow wind-up; dodge it and strike while it recovers.' },
  dhal: { name: 'Dhal', role: 'Block, parry and counter', kind: 'shield', block: 0.75, parry: 0.25, model: { L: 'shield' }, counter: 'Only covers the front, and blocking drains stamina; flank or break it with a gada.' },
  bhala: { name: 'Bhala', role: 'Reach, thrust and spacing control', kind: 'melee', dmg: 15, range: 3.4, rate: 1.4, stam: 11, cramped: 0.7, model: { R: 'spear' }, pose: 'thrust', heavyPose: 'thrust', counter: 'Weaker in tight spaces; fight it between walls.' },
  bow: { name: 'Bow', role: 'Precision ranged attacks', kind: 'ranged', dmg: 18, range: 70, rate: 1.0, stam: 5, draw: 0.45, proj: 55, ammo: true, model: { L: 'bow', back: 'quiver' }, pose: 'bowShot', heavyPose: 'bowShot', counter: 'Limited arrows, draw time and travel time; close in behind cover.' },
  chakra: { name: 'Chakra', role: 'Skill-shot that returns', kind: 'ranged', dmg: 16, range: 34, rate: 0.9, stam: 8, cd: 1.6, proj: 30, returns: true, model: { R: 'chakram' }, pose: 'cast', heavyPose: 'cast', counter: 'Flies straight with no tracking and has a cooldown; sidestep it.' },
  staff: { name: 'Staff', role: 'Balanced reach and combo utility', kind: 'melee', dmg: 11, range: 2.8, rate: 1.7, stam: 8, combo: 3, model: { R: 'staff' }, pose: 'slashR', heavyPose: 'spinSlash', counter: 'Good at everything, best at nothing.' },
  relic: { name: 'Elemental relic', role: 'Ability modifier or power source', kind: 'relic', model: {}, counter: 'Every relic power is telegraphed, has a cooldown and can be resisted with wards.' },
};

// Elemental relic powers: clear telegraph, cooldown and a matching resistance (wards).
export const ELEMENTS = {
  fire: { name: 'Fire', color: 0xff6a1a, power: 'Flame Ring', desc: 'After a short glow, a ring of fire burns everyone close by.', tele: 0.6, cd: 14, dmg: 26, radius: 6 },
  water: { name: 'Water', color: 0x3ac8ff, power: 'Healing Tide', desc: 'Restores health over 4 seconds and lets you swim fast.', tele: 0.2, cd: 22, heal: 40 },
  wind: { name: 'Wind', color: 0xb8f5e8, power: 'Gale Step', desc: 'A long dash that pushes enemies aside.', tele: 0.15, cd: 9, dash: 16 },
  thunder: { name: 'Thunder', color: 0xc9a6ff, power: 'Vajra Strike', desc: 'Marks a spot where you aim; lightning hits it a second later.', tele: 1.0, cd: 16, dmg: 34, radius: 4, range: 30 },
};

// ------------------------------------------------------------------ 11.2 loot rarity
export const TIERS = [
  { id: 'common', name: 'Common', color: '#c9c3b5', mult: 1.0, durMul: 1 },
  { id: 'rare', name: 'Rare', color: '#4ea8ff', mult: 1.18, durMul: 1.4 },
  { id: 'epic', name: 'Epic', color: '#b46bff', mult: 1.36, durMul: 1.8 },
  { id: 'legendary', name: 'Legendary', color: '#ffb22e', mult: 1.55, durMul: 0 },
  { id: 'mythic', name: 'Mythic', color: '#ff4a6a', mult: 1.8, durMul: 0 },
];
export const TIER = Object.fromEntries(TIERS.map((t, i) => [t.id, { ...t, rank: i }]));

// Item catalogue. Weapons carry a family and tier; stats derive from the family, times the tier
// multiplier, plus any overrides. Legendary items have one signature effect; mythic relics have
// strict charges. Duplicates convert to crafting fragments (see LOOT_RULES).
export const ITEMS = [
  // swords
  { id: 'sword_c', fam: 'sword', tier: 'common', name: 'Basic sword', dur: 60 },
  { id: 'sword_r', fam: 'sword', tier: 'rare', name: 'Curved talwar', dur: 60 },
  { id: 'sword_e', fam: 'sword', tier: 'epic', name: 'Khanda of the Vanguard', dur: 60 },
  { id: 'sword_l', fam: 'sword', tier: 'legendary', name: 'Dawnbreaker', sig: 'Every third hit releases a crescent of light (ranged).', unique: true },
  // gada
  { id: 'gada_r', fam: 'gada', tier: 'rare', name: 'Iron gada', dur: 40 },
  { id: 'gada_e', fam: 'gada', tier: 'epic', name: 'Heavy gada', dur: 40 },
  { id: 'gada_l', fam: 'gada', tier: 'legendary', name: 'Thunderfall', sig: 'Heavy slams send out a shockwave that knocks foes down.', unique: true },
  // dhal (shields)
  { id: 'dhal_c', fam: 'dhal', tier: 'common', name: 'Wooden shield', dur: 30 },
  { id: 'dhal_r', fam: 'dhal', tier: 'rare', name: 'Reinforced shield', dur: 45 },
  { id: 'dhal_e', fam: 'dhal', tier: 'epic', name: 'Sun-boss dhal', dur: 60 },
  { id: 'dhal_l', fam: 'dhal', tier: 'legendary', name: 'Mirror of Surya', sig: 'Perfect parries reflect arrows and chakras.', unique: true },
  // bhala
  { id: 'bhala_c', fam: 'bhala', tier: 'common', name: 'Ash spear', dur: 50 },
  { id: 'bhala_r', fam: 'bhala', tier: 'rare', name: 'Iron spear', dur: 50 },
  { id: 'bhala_e', fam: 'bhala', tier: 'epic', name: 'Bhala of the Plains', dur: 50 },
  { id: 'bhala_l', fam: 'bhala', tier: 'legendary', name: 'Skyreach', sig: 'Heavy thrusts lunge forward a long way.', unique: true },
  // bows
  { id: 'bow_c', fam: 'bow', tier: 'common', name: 'Hunting bow' },
  { id: 'bow_r', fam: 'bow', tier: 'rare', name: 'Improved bow' },
  { id: 'bow_e', fam: 'bow', tier: 'epic', name: 'Recurve of the Hills' },
  { id: 'bow_l', fam: 'bow', tier: 'legendary', name: 'Windwhisper', sig: 'Arrows pierce through the first target.', unique: true },
  // chakra
  { id: 'chakra_r', fam: 'chakra', tier: 'rare', name: 'Steel chakra' },
  { id: 'chakra_e', fam: 'chakra', tier: 'epic', name: 'Singing chakra' },
  { id: 'chakra_l', fam: 'chakra', tier: 'legendary', name: 'Ember Wheel', sig: 'Sets targets alight on the way out and back.', unique: true },
  // staff
  { id: 'staff_c', fam: 'staff', tier: 'common', name: 'Bamboo staff', dur: 70 },
  { id: 'staff_r', fam: 'staff', tier: 'rare', name: 'Bound staff', dur: 70 },
  { id: 'staff_e', fam: 'staff', tier: 'epic', name: 'Enhanced staff', dur: 70 },
  // relics
  { id: 'relic_fire', fam: 'relic', tier: 'epic', el: 'fire', name: 'Agni relic' },
  { id: 'relic_water', fam: 'relic', tier: 'epic', el: 'water', name: 'Varuna relic' },
  { id: 'relic_wind', fam: 'relic', tier: 'epic', el: 'wind', name: 'Vayu relic' },
  { id: 'relic_thunder', fam: 'relic', tier: 'epic', el: 'thunder', name: 'Indra relic' },
  { id: 'relic_mythic', fam: 'relic', tier: 'mythic', el: 'thunder', name: 'Relic of the Seven Storms', sig: 'Thunder strikes three times. Only 3 charges.', charges: 3, unique: true },
  // ammunition, armour, consumables, scrolls, currency and materials
  { id: 'arrows', kind: 'ammo', tier: 'common', name: 'Standard arrows', qty: 15 },
  { id: 'arrows_el', kind: 'ammo', tier: 'epic', name: 'Elemental arrow set', qty: 8, el: 'fire' },
  { id: 'kavach_c', kind: 'armour', tier: 'common', name: 'Leather kavach', armour: 0.12 },
  { id: 'kavach_r', kind: 'armour', tier: 'rare', name: 'Scale kavach', armour: 0.22 },
  { id: 'kavach_e', kind: 'armour', tier: 'epic', name: 'Gilded kavach', armour: 0.32 },
  { id: 'herb', kind: 'heal', tier: 'common', name: 'Healing herbs', heal: 20, time: 1.6 },
  { id: 'vial', kind: 'heal', tier: 'rare', name: 'Restorative vial', heal: 50, time: 3 },
  { id: 'tonic', kind: 'stam', tier: 'common', name: 'Prana tonic', time: 1 },
  { id: 'ward_fire', kind: 'ward', tier: 'rare', el: 'fire', name: 'Fire ward' },
  { id: 'ward_storm', kind: 'ward', tier: 'rare', el: 'thunder', name: 'Storm ward' },
  { id: 'scroll_swift', kind: 'scroll', tier: 'rare', name: 'Scroll of Swift Feet', desc: '+10% run speed', perk: 'speed' },
  { id: 'scroll_iron', kind: 'scroll', tier: 'rare', name: 'Scroll of Iron Skin', desc: '+8% damage reduction', perk: 'armour' },
  { id: 'scroll_breath', kind: 'scroll', tier: 'rare', name: 'Scroll of Deep Breath', desc: '+25% stamina', perk: 'stamina' },
  { id: 'scroll_eye', kind: 'scroll', tier: 'epic', name: 'Scroll of the Keen Eye', desc: 'Enemies within 40 m show on your map', perk: 'sense' },
  { id: 'mudra', kind: 'coin', tier: 'common', name: 'Gold mudras', qty: 12 },
  { id: 'ore', kind: 'mat', tier: 'common', name: 'Star iron ore', qty: 2 },
  { id: 'cloth', kind: 'mat', tier: 'common', name: 'Silk bundle', qty: 2 },
];
export const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Stats of a weapon item, for the HUD, tooltips and combat.
export function weaponStats(item) {
  const f = FAMILIES[item?.fam || 'fists'], t = TIER[item?.tier || 'common'];
  const s = { ...f, tierMul: t.mult };
  if (f.dmg) s.dmg = Math.round(f.dmg * t.mult * 10) / 10;
  if (f.block) s.block = Math.min(0.92, f.block + (t.rank * 0.04));
  s.durability = item?.dur ? Math.round(item.dur * (t.durMul || 1)) : 0;
  return s;
}

// ------------------------------------------------------------------ 11.3 loot rules + tables
// Server-authoritative and versioned: only the match authority (the host, or this device in an
// offline match) rolls these tables, and every match records LOOT_TABLES.version.
// High tiers are placed by risk and objective difficulty (POI risk from FEATURES, boss and
// contested objectives), never by how wealthy the real-world area is.
export const LOOT_RULES = {
  duplicates: 'fragments', // fragments | exclude: duplicate non-unique items become crafting fragments
  fragmentsPerDuplicate: { common: 1, rare: 2, epic: 3, legendary: 5, mythic: 5 },
  upgradeCost: { fragments: 4, ore: 2 }, // forge: one tier up (common->rare->epic)
  uniquePerMatch: true, // legendary and mythic items appear at most once per match
};
export const LOOT_TABLES = {
  version: 'lt-2026.12-1',
  // tierWeights by risk level 0..5, then which item kinds each place may hold.
  tierWeights: [
    { common: 100 },
    { common: 78, rare: 20, epic: 2 },
    { common: 60, rare: 32, epic: 8 },
    { common: 40, rare: 40, epic: 18, legendary: 2 },
    { common: 22, rare: 42, epic: 30, legendary: 6 },
    { common: 10, rare: 35, epic: 40, legendary: 15 },
  ],
  pools: {
    field: { weapons: 3, armour: 1, heal: 2, ammo: 2, mat: 1 },
    ruins: { weapons: 4, armour: 2, heal: 1, ammo: 2, scroll: 0.3 },
    village: { weapons: 2, heal: 2, ammo: 1, mat: 1, coin: 1 },
    railway: { weapons: 6, armour: 4, ammo: 3 },
    metro: { weapons: 6, armour: 3, relic: 1.5, ammo: 2 },
    hospital: { heal: 6, stam: 2, ward: 1 },
    school: { scroll: 5, stam: 1 },
    fuel: { relicFire: 3, ammoFire: 2, wardFire: 1 },
    park: { heal: 4, stam: 1, mat: 1 },
    commercial: { coin: 5, mat: 4 },
    industrial: { mat: 4, weapons: 1 },
    water: { relicWater: 2, heal: 1 },
    stadium: { weapons: 4, armour: 2, relic: 1 },
    hill: { weapons: 3, ammo: 3, armour: 1, wardStorm: 1 },
  },
  boss: ['relic_mythic', 'gada_l', 'sword_l'], // colosseum guardian reward
};

// Bazaar trades (coins -> goods) and the forge.
export const TRADES = [
  { give: { mudra: 10 }, get: 'herb', label: 'Healing herbs' },
  { give: { mudra: 18 }, get: 'arrows', label: '15 arrows' },
  { give: { mudra: 25 }, get: 'vial', label: 'Restorative vial' },
  { give: { mudra: 30, cloth: 2 }, get: 'kavach_r', label: 'Scale kavach' },
];

export const BOTS = ['Arjun', 'Meera', 'Kabir', 'Devika', 'Rohan', 'Ishani', 'Vikram', 'Tara', 'Aditya', 'Nila', 'Karan', 'Lakshmi', 'Dev', 'Asha', 'Bhim', 'Gauri', 'Yash', 'Priya', 'Arnav', 'Saanvi', 'Omkar', 'Zoya', 'Hari', 'Rani'];
