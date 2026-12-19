import * as THREE from 'three';
import { JOINTS } from './anim.js';
import { mergeChildren } from './merge.js';
import { buildSkinnedBody, bindBody, buildCuirass, buildHead, buildFist, buildFoot, animateFace, hairTexture, skinTexture } from './human.js';

// Procedural, rigged warrior models: everything is built from primitives at runtime,
// so the game ships with no external art assets.

const std = (o) => new THREE.MeshStandardMaterial(o);

function mesh(parent, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p); m.rotation.set(...r); m.scale.set(...s);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function joint(parent, name, p, rig) {
  const o = new THREE.Bone(); o.name = name; o.position.set(...p); parent.add(o); rig[name] = o; return o;
}

// Shared geometry cache (models are rebuilt between rounds/menus).
const G = {};
const geo = (key, make) => G[key] || (G[key] = make());

function lathe(points, seg = 20, folds = 0, amp = 0) {
  const pts = points.map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, seg);
  if (folds) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
      const a = Math.atan2(z, x); const k = 1 + Math.sin(a * folds) * amp * Math.min(1, Math.abs(y) * 3);
      pos.setX(i, x * k); pos.setZ(i, z * k);
    }
    g.computeVertexNormals();
  }
  return g;
}

function bladeGeo(len, width, curve, wavy = 0) {
  const s = new THREE.Shape();
  const n = 14;
  const top = [], bot = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; const y = t * len;
    const c = curve * t * t * len;
    const w = width * (1 - t * 0.85) + (wavy ? Math.sin(t * 18) * wavy * (1 - t) : 0);
    top.push([c + w * 0.5, y]); bot.push([c - w * 0.5, y]);
  }
  s.moveTo(...bot[0]);
  bot.forEach((p) => s.lineTo(...p));
  s.lineTo(curve * len + 0.002, len + width * 0.6);
  for (let i = top.length - 1; i >= 0; i--) s.lineTo(...top[i]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
  g.translate(0, 0, -0.003);
  return g;
}

export function makeMaterials(colors, skin) {
  const c = { ...colors, ...(skin || {}) };
  return {
    skin: new THREE.MeshPhysicalMaterial({ color: c.skin, map: skinTexture(), roughness: 0.56, metalness: 0, sheen: 0.18, sheenColor: new THREE.Color(0xff8866), sheenRoughness: 0.45, clearcoat: 0.06, clearcoatRoughness: 0.6 }),
    lip: std({ color: new THREE.Color(c.skin).multiply(new THREE.Color(0xc07a74)), roughness: 0.42 }),
    sclera: std({ color: 0xece6dc, roughness: 0.18 }),
    iris: std({ color: c.iris || 0x2a1608, roughness: 0.15, emissive: c.irisGlow ? c.accent : 0x000000, emissiveIntensity: c.irisGlow ? 1.2 : 0 }),
    pupil: std({ color: 0x050403, roughness: 0.1 }),
    cloth: std({ color: c.cloth, roughness: 0.82, side: THREE.DoubleSide }),
    cloth2: std({ color: c.cloth2, roughness: 0.78, side: THREE.DoubleSide }),
    gold: std({ color: c.metal, roughness: 0.25, metalness: 1 }),
    trim: std({ color: c.trim ?? c.metal, roughness: 0.28, metalness: 1 }),
    pants: std({ color: c.pants ?? c.cloth, roughness: 0.86 }),
    leather: std({ color: 0x3a2416, roughness: 0.7, metalness: 0.05 }),
    hair: std({ color: c.hair, map: hairTexture(), roughness: 0.55, metalness: 0.05 }),
    steel: std({ color: 0xdfe4ec, roughness: 0.14, metalness: 1 }),
    wood: std({ color: 0x5a3518, roughness: 0.6 }),
    glow: std({ color: c.accent, emissive: c.accent, emissiveIntensity: 2.6, roughness: 0.4 }),
    eye: std({ color: 0xffffff, emissive: c.accent, emissiveIntensity: 3.5 }),
    accent: c.accent,
  };
}

function buildWeapon(type, M, side) {
  const g = new THREE.Group();
  const tip = new THREE.Object3D(); const base = new THREE.Object3D();
  g.add(tip); g.add(base);
  // Weapons point along the hand's -Y, tilted slightly forward (+Z).
  if (type === 'talwar') {
    // Curved Indian sabre: disc pommel, knuckle guard, broad curved blade.
    const len = 0.88, curve = 0.3;
    const hilt = new THREE.Group(); g.add(hilt);
    hilt.rotation.x = -0.35 * Math.PI;
    mesh(hilt, geo('tGrip', () => new THREE.CylinderGeometry(0.017, 0.02, 0.13, 10)), M.leather, [0, 0, 0]);
    mesh(hilt, geo('tGuard', () => new THREE.BoxGeometry(0.15, 0.022, 0.035)), M.trim, [0, 0.075, 0]);
    mesh(hilt, geo('tQuill', () => new THREE.SphereGeometry(0.016, 8, 6)), M.trim, [0.075, 0.075, 0]);
    mesh(hilt, geo('tQuill', () => new THREE.SphereGeometry(0.016, 8, 6)), M.trim, [-0.075, 0.075, 0]);
    mesh(hilt, geo('tPommel', () => new THREE.CylinderGeometry(0.038, 0.038, 0.012, 16)), M.trim, [0, -0.075, 0]);
    mesh(hilt, geo('tKnuckle', () => new THREE.TorusGeometry(0.075, 0.006, 5, 16, Math.PI)), M.trim, [0, 0, 0.012], [0, Math.PI / 2, -Math.PI / 2], [1, 1, 1]);
    const bl = mesh(hilt, geo('tBlade', () => bladeGeo(len, 0.062, curve, 0)), M.steel, [0, 0.085, 0]);
    bl.rotation.y = Math.PI / 2;
    hilt.add(tip); tip.position.set(0, 0.085 + len, curve * len * 0.85);
    hilt.add(base); base.position.set(0, 0.12, 0);
  } else if (type === 'sword' || type === 'dagger') {
    const len = type === 'sword' ? 0.82 : 0.42;
    const hilt = new THREE.Group(); g.add(hilt);
    hilt.rotation.x = -0.35 * Math.PI;
    mesh(hilt, geo('grip', () => new THREE.CylinderGeometry(0.018, 0.02, 0.14, 8)), M.leather, [0, 0, 0]);
    mesh(hilt, geo('guard', () => new THREE.BoxGeometry(0.16, 0.025, 0.04)), M.gold, [0, 0.08, 0]);
    mesh(hilt, geo('pommel', () => new THREE.SphereGeometry(0.028, 10, 8)), M.gold, [0, -0.08, 0]);
    const bl = mesh(hilt, geo('blade' + type, () => bladeGeo(len, type === 'sword' ? 0.06 : 0.05, type === 'sword' ? 0.12 : 0, type === 'dagger' ? 0.01 : 0)), M.steel, [0, 0.085, 0]);
    bl.rotation.y = Math.PI / 2;
    const edge = mesh(hilt, geo('edge' + type, () => new THREE.BoxGeometry(0.006, len * 0.85, 0.008)), M.glow, [0, 0.085 + len * 0.45, type === 'sword' ? -0.035 : -0.02]);
    edge.castShadow = false;
    hilt.add(tip); tip.position.set(0, 0.085 + len, type === 'sword' ? 0.1 : 0);
    hilt.add(base); base.position.set(0, 0.1, 0);
  } else if (type === 'gada') {
    const h = new THREE.Group(); g.add(h);
    h.rotation.x = -0.42 * Math.PI;
    mesh(h, geo('gadaShaft', () => new THREE.CylinderGeometry(0.03, 0.035, 1.0, 10)), M.wood, [0, 0.35, 0]);
    mesh(h, geo('gadaRing', () => new THREE.TorusGeometry(0.04, 0.012, 6, 14)), M.gold, [0, 0.0, 0], [Math.PI / 2, 0, 0]);
    const headGeo = geo('gadaHead', () => {
      const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push([Math.sin(t * Math.PI) * 0.2 * (1 + 0.06 * Math.sin(t * 40)), t * 0.42 - 0.21]); }
      return lathe(pts, 24, 10, 0.08);
    });
    mesh(h, headGeo, M.gold, [0, 0.95, 0]);
    const band = mesh(h, geo('gadaBand', () => new THREE.TorusGeometry(0.2, 0.014, 6, 32)), M.glow, [0, 0.95, 0], [Math.PI / 2, 0, 0]);
    band.castShadow = false;
    mesh(h, geo('gadaTip', () => new THREE.ConeGeometry(0.05, 0.16, 10)), M.gold, [0, 1.22, 0]);
    h.add(tip); tip.position.set(0, 1.15, 0); h.add(base); base.position.set(0, 0.6, 0);
  } else if (type === 'spear') {
    const h = new THREE.Group(); g.add(h);
    h.rotation.x = -0.5 * Math.PI;
    mesh(h, geo('spearShaft', () => new THREE.CylinderGeometry(0.02, 0.022, 2.0, 8)), M.wood, [0, 0.35, 0]);
    const head = mesh(h, geo('spearHead', () => bladeGeo(0.36, 0.09, 0, 0)), M.steel, [0, 1.33, 0]);
    head.rotation.y = Math.PI / 2;
    mesh(h, geo('spearCollar', () => new THREE.CylinderGeometry(0.032, 0.028, 0.08, 8)), M.gold, [0, 1.32, 0]);
    const tassel = mesh(h, geo('tassel', () => new THREE.ConeGeometry(0.05, 0.16, 8, 1, true)), M.glow, [0, 1.24, 0], [Math.PI, 0, 0]);
    tassel.castShadow = false;
    h.add(tip); tip.position.set(0, 1.7, 0); h.add(base); base.position.set(0, 1.1, 0);
  } else if (type === 'bow') {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, -0.72), new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 0, 0.72));
    const pts = curve.getPoints(24);
    // Recurve tips
    pts[0].y += 0.06; pts[pts.length - 1].y += 0.06;
    const bowCurve = new THREE.CatmullRomCurve3(pts);
    mesh(g, geo('bowLimb', () => new THREE.TubeGeometry(bowCurve, 40, 0.018, 6, false)), M.wood, [0, 0.12, 0]);
    mesh(g, geo('bowInlay', () => new THREE.TubeGeometry(bowCurve, 40, 0.008, 4, false)), M.glow, [0.012, 0.12, 0]).castShadow = false;
    mesh(g, geo('bowGrip', () => new THREE.CylinderGeometry(0.026, 0.026, 0.14, 8)), M.gold, [0, -0.17, 0], [Math.PI / 2, 0, 0]);
    const sg = geo('bowString', () => new THREE.CylinderGeometry(0.003, 0.003, 1.42, 4));
    const str = mesh(g, sg, std({ color: 0xf0e8d0, emissive: 0x403020 }), [0, 0.17, 0], [Math.PI / 2, 0, 0]);
    str.castShadow = false;
    g.add(tip); tip.position.set(0, 0.1, 0.72); g.add(base); base.position.set(0, 0.1, -0.72);
  } else if (type === 'shield') {
    const s = new THREE.Group(); g.add(s);
    s.position.set(0.05, 0.14, 0); s.rotation.set(0, Math.PI / 2, 0);
    mesh(s, geo('shield', () => new THREE.SphereGeometry(0.34, 28, 10, 0, Math.PI * 2, 0, 0.55)), M.gold, [0, 0, -0.15], [Math.PI / 2, 0, 0], [1, 0.35, 1]);
    const sun = mesh(s, geo('shieldSun', () => new THREE.CircleGeometry(0.1, 24)), M.glow, [0, 0, 0.012]);
    sun.castShadow = false;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const ray = mesh(s, geo('ray', () => new THREE.ConeGeometry(0.025, 0.12, 4)), M.glow, [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.008], [0, 0, a - Math.PI / 2]);
      ray.castShadow = false;
    }
    mesh(s, geo('shieldRim', () => new THREE.TorusGeometry(0.335, 0.016, 6, 40)), M.leather, [0, 0, -0.012]);
    g.add(tip); tip.position.set(0, 0, 0.3); g.add(base); base.position.set(0, 0, 0);
  } else if (type === 'chakram') {
    const r = new THREE.Group(); g.add(r);
    r.position.set(0, -0.05, 0); r.rotation.set(0, 0, Math.PI / 2);
    mesh(r, geo('chakram', () => new THREE.TorusGeometry(0.17, 0.018, 8, 36)), M.steel);
    mesh(r, geo('chakramGlow', () => new THREE.TorusGeometry(0.13, 0.008, 6, 36)), M.glow).castShadow = false;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      mesh(r, geo('chSpike', () => new THREE.ConeGeometry(0.02, 0.07, 4)), M.steel, [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], [0, 0, a - Math.PI / 2]);
    }
    r.userData.spin = true;
    g.userData.spinner = r;
    g.add(tip); tip.position.set(0, -0.25, 0.1); g.add(base); base.position.set(0, 0.05, 0);
  }
  return { group: g, tip, base };
}

export function buildFighterModel(def, skinIdx = 0, opts = {}) {
  const M = makeMaterials(def.colors, def.skins[skinIdx] || def.skins[0]);
  if (opts.shadow) {
    // Shadow clone / boss variant: dark translucent body with glowing edges.
    const dark = std({ color: 0x1a1024, roughness: 0.3, metalness: 0.6, emissive: def.colors.accent, emissiveIntensity: 0.12, transparent: opts.alpha != null, opacity: opts.alpha ?? 1 });
    for (const k of ['skin', 'cloth', 'cloth2', 'gold', 'trim', 'pants', 'leather', 'hair', 'steel', 'wood', 'lip', 'pupil']) M[k] = dark;
    M.sclera = M.iris = M.eye;
    if (opts.alpha != null) { M.glow = M.glow.clone(); M.glow.transparent = true; M.glow.opacity = opts.alpha; }
  }
  const rig = {};
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const b = def.bulk || 1;
  const look = def.look || {};

  const hips = joint(body, 'hips', [0, 0.98, 0], rig);
  const spine = joint(hips, 'spine', [0, 0.1, 0], rig);
  const chest = joint(spine, 'chest', [0, 0.17, 0], rig);
  const neck = joint(chest, 'neck', [0, 0.3, 0], rig);
  const head = joint(neck, 'head', [0, 0.07, 0], rig);

  // Belt / waist sash
  const kit = look.kit === 'warrior';
  if (kit) {
    // Broad gold belt with a round medallion buckle.
    mesh(hips, geo('beltWide', () => new THREE.CylinderGeometry(0.163, 0.168, 0.07, 32, 1, true)), M.trim, [0, 0.05, 0], [0, 0, 0], [b, 1, 0.76 * b]);
    mesh(hips, geo('medal', () => new THREE.CylinderGeometry(0.042, 0.042, 0.014, 24)), M.trim, [0, 0.05, 0.13 * b], [Math.PI / 2, 0, 0]);
    mesh(hips, geo('medalRing', () => new THREE.TorusGeometry(0.03, 0.005, 5, 20)), M.steel, [0, 0.05, 0.139 * b]);
    mesh(hips, geo('medalGem', () => new THREE.CircleGeometry(0.014, 16)), M.glow, [0, 0.05, 0.1395 * b]).castShadow = false;
  } else {
    mesh(hips, geo('belt', () => new THREE.TorusGeometry(0.158, 0.03, 8, 28)), M.gold, [0, 0.05, 0], [Math.PI / 2, 0, 0], [b, 0.75 * b, 1]);
    mesh(hips, geo('beltGem', () => new THREE.OctahedronGeometry(0.03)), M.glow, [0, 0.05, 0.125 * b]).castShadow = false;
  }

  // Skirt (dhoti) and front flap
  const long = look.skirt === 'long';
  const skirtGeo = geo('skirt' + (long ? 'L' : 'S'), () => lathe(long ? [[0.165, 0.04], [0.19, -0.1], [0.25, -0.3], [0.29, -0.5], [0.3, -0.54]] : [[0.165, 0.04], [0.2, -0.1], [0.25, -0.26], [0.27, -0.3]], 26, 9, 0.06));
  mesh(hips, skirtGeo, M.cloth, [0, 0, 0], [0, 0, 0], [b, 1, 0.82 * b]);
  let flap;
  if (kit) {
    // Gold hem on the skirt and a pointed white front panel with a gold border.
    mesh(hips, geo('hem', () => new THREE.TorusGeometry(0.268, 0.009, 6, 40)), M.trim, [0, -0.29, 0], [Math.PI / 2, 0, 0], [b, 0.82 * b, 1]);
    const panel = (w, l) => { const s = new THREE.Shape(); s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, -l * 0.8); s.lineTo(0, -l); s.lineTo(-w, -l * 0.8); s.closePath(); return new THREE.ShapeGeometry(s); };
    flap = mesh(hips, panel(0.075, 0.4), M.cloth2, [0, 0.02, 0.165 * b]);
    flap.material = M.cloth2;
    const border = mesh(flap, panel(0.086, 0.43), M.trim, [0, 0.005, -0.003]);
    const dia = new THREE.Shape(); dia.moveTo(0, 0.03); dia.lineTo(0.022, 0); dia.lineTo(0, -0.03); dia.lineTo(-0.022, 0); dia.closePath();
    mesh(flap, new THREE.ShapeGeometry(dia), M.cloth, [0, -0.24, 0.002]);
    border.castShadow = false;
  } else {
    const flapGeo = new THREE.PlaneGeometry(0.16, long ? 0.6 : 0.42, 1, 6);
    flapGeo.translate(0, -(long ? 0.3 : 0.21), 0);
    flap = mesh(hips, flapGeo, M.cloth2, [0, 0.02, 0.16 * b]);
  }
  rig.flap = flap;

  buildHead(head, M, look, rig);
  if (look.head === 'mukut') {
    mesh(head, geo('crown', () => new THREE.CylinderGeometry(0.075, 0.1, 0.12, 16, 1, true)), M.gold, [0, 0.2, 0]);
    mesh(head, geo('crownTop', () => new THREE.ConeGeometry(0.075, 0.16, 16)), M.gold, [0, 0.33, 0]);
    mesh(head, geo('crownGem', () => new THREE.OctahedronGeometry(0.026)), M.glow, [0, 0.21, 0.095]).castShadow = false;
    mesh(head, geo('crownBand', () => new THREE.TorusGeometry(0.1, 0.01, 6, 24)), M.glow, [0, 0.15, 0], [Math.PI / 2, 0, 0]).castShadow = false;
    mesh(head, geo('hairLong', () => new THREE.CylinderGeometry(0.08, 0.05, 0.3, 10)), M.hair, [0, -0.05, -0.08], [0.3, 0, 0]);
  } else if (look.head === 'beard') {
    mesh(head, geo('topknot', () => new THREE.SphereGeometry(0.05, 10, 8)), M.hair, [0, 0.21, -0.03]);
    mesh(head, geo('headband', () => new THREE.TorusGeometry(0.104, 0.014, 6, 24)), M.gold, [0, 0.14, 0], [Math.PI / 2 - 0.15, 0, 0]);
  } else if (look.head === 'bun') {
    mesh(head, geo('bun', () => new THREE.SphereGeometry(0.055, 12, 10)), M.hair, [0, 0.19, -0.07]);
    mesh(head, geo('bunRing', () => new THREE.TorusGeometry(0.04, 0.009, 6, 16)), M.gold, [0, 0.17, -0.06], [0.9, 0, 0]);
    mesh(head, geo('headwrap', () => new THREE.TorusGeometry(0.104, 0.016, 6, 24)), M.cloth, [0, 0.13, 0], [Math.PI / 2 - 0.1, 0, 0]);
  } else if (look.head === 'turban') {
    // Navy pagdi: crown, layered wraps tilted low at the front, gold trim and emblem, topknot.
    mesh(head, geo('pagdiTop', () => new THREE.SphereGeometry(0.108, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), M.cloth, [0, 0.15, -0.008], [-0.12, 0, 0], [1.04, 0.62, 1.08]);
    const wraps = [[0.138, 0.104, 0.024, -0.24, 0.05], [0.158, 0.106, 0.022, -0.16, -0.07], [0.176, 0.1, 0.02, -0.06, 0.06]];
    wraps.forEach(([y, r, t, tx, tz], i) => mesh(head, geo('pagdiWrap' + i, () => new THREE.TorusGeometry(r, t, 8, 36)), M.cloth, [0, y, -0.004], [Math.PI / 2 + tx, tz, 0], [1, 1.08, 1]));
    mesh(head, geo('pagdiBadge', () => new THREE.CylinderGeometry(0.02, 0.02, 0.008, 16)), M.trim, [0, 0.142, 0.134], [Math.PI / 2 - 0.3, 0, 0]);
    mesh(head, geo('pagdiGem', () => new THREE.OctahedronGeometry(0.011)), M.glow, [0, 0.143, 0.141]).castShadow = false;
    mesh(head, geo('topknot2', () => new THREE.SphereGeometry(0.04, 12, 10)), M.hair, [0, 0.235, -0.01], [0, 0, 0], [1, 0.9, 1]);
    mesh(head, geo('knotRing', () => new THREE.TorusGeometry(0.032, 0.007, 6, 16)), M.trim, [0, 0.212, -0.01], [Math.PI / 2, 0, 0]);
  } else if (look.head === 'helm') {
    mesh(head, geo('helm', () => new THREE.SphereGeometry(0.122, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)), M.gold, [0, 0.1, 0], [0, 0, 0], [0.95, 1.1, 1.05]);
    mesh(head, geo('helmCrest', () => new THREE.ConeGeometry(0.04, 0.2, 8)), M.gold, [0, 0.31, 0]);
    mesh(head, geo('helmSun', () => new THREE.CircleGeometry(0.035, 16)), M.glow, [0, 0.19, 0.115]).castShadow = false;
    const plume = mesh(head, geo('plume', () => new THREE.ConeGeometry(0.06, 0.32, 8, 1, true)), M.cloth, [0, 0.3, -0.12], [-2.2, 0, 0]);
    rig.plume = plume;
  } else if (look.head === 'mohawk') {
    for (let i = 0; i < 6; i++) mesh(head, geo('spike', () => new THREE.ConeGeometry(0.022, 0.13, 5)), M.hair, [0, 0.2 - i * 0.005, 0.06 - i * 0.04], [-0.4 - i * 0.18, 0, 0]);
    mesh(head, geo('circlet', () => new THREE.TorusGeometry(0.104, 0.01, 6, 24)), M.glow, [0, 0.13, 0], [Math.PI / 2 - 0.1, 0, 0]).castShadow = false;
  } else if (look.head === 'hood') {
    // Hood open at the front so the face shows.
    mesh(head, geo('hood', () => new THREE.SphereGeometry(0.128, 24, 16, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.66)), M.cloth, [0, 0.09, -0.012], [-0.12, 0, 0], [1, 1.12, 1.08]);
    mesh(head, geo('hoodTip', () => new THREE.ConeGeometry(0.08, 0.2, 10)), M.cloth, [0, 0.12, -0.13], [-2.0, 0, 0]);
  }
  if (look.mask) {
    mesh(head, geo('mask', () => new THREE.SphereGeometry(0.1, 18, 10, Math.PI * 0.1, Math.PI * 0.8, Math.PI * 0.42, Math.PI * 0.35)), M.gold, [0, 0.06, 0.012], [0, 0, 0], [0.98, 1, 1.12]);
  }

  // Necklace
  if (!kit) {
    mesh(chest, geo('necklace', () => new THREE.TorusGeometry(0.11, 0.012, 6, 24)), M.gold, [0, 0.3, 0.02], [Math.PI / 2 + 0.5, 0, 0], [b, 0.8, 1]);
    mesh(chest, geo('pendant', () => new THREE.OctahedronGeometry(0.022)), M.glow, [0, 0.235, 0.115 * b]).castShadow = false;
  }

  // Armour styles
  if (look.armor === 'plate') {
    buildCuirass(chest, M, b).userData.owned = true;
    mesh(chest, geo('plateSun', () => new THREE.CircleGeometry(0.035, 18)), M.glow, [0, 0.16, 0.162 * b]).castShadow = false;
  } else if (look.armor === 'harness') {
    // Leather sword harness: one diagonal strap in front, crossed straps on the back.
    mesh(chest, geo('hStrap', () => new THREE.BoxGeometry(0.05, 0.58, 0.012)), M.leather, [0, 0.15, 0.162 * b], [-0.12, 0, 0.62]);
    for (const r of [0.62, -0.62]) mesh(chest, geo('hStrap', () => new THREE.BoxGeometry(0.05, 0.58, 0.012)), M.leather, [0, 0.16, -0.158 * b], [0.12, 0, r]);
    mesh(chest, geo('hBuckle', () => new THREE.CylinderGeometry(0.022, 0.022, 0.01, 16)), M.trim, [0.005, 0.16, 0.172 * b], [Math.PI / 2, 0, 0]);
    mesh(chest, geo('hBuckleB', () => new THREE.CylinderGeometry(0.026, 0.026, 0.01, 16)), M.trim, [0, 0.16, -0.168 * b], [Math.PI / 2, 0, 0]);
  } else {
    // Cross-body leather baldric, front and back.
    for (const z of [1, -1]) mesh(chest, geo('strap', () => new THREE.BoxGeometry(0.055, 0.56, 0.012)), M.leather, [0, 0.15, z * 0.158 * b], [z * -0.12, 0, 0.62]);
  }

  // Arms
  const arm = (side) => {
    const sx = side === 'L' ? 1 : -1;
    const sh = joint(chest, 'sh' + side, [sx * 0.215 * b, 0.25, 0], rig);
    if (kit) {
      // Layered steel pauldron with gold rims, gold armband.
      const p = new THREE.Group(); sh.add(p); p.position.set(sx * 0.014, 0.004, 0); p.rotation.set(0, 0, sx * -0.42); p.scale.set(b, 0.78 * b, 1.08 * b);
      const capH = Math.cos(Math.PI * 0.42);
      mesh(p, geo('pCap', () => new THREE.SphereGeometry(0.094, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.42)), M.steel);
      mesh(p, geo('pRim', () => new THREE.TorusGeometry(0.094 * Math.sin(Math.PI * 0.42), 0.008, 6, 28)), M.trim, [0, 0.094 * capH, 0], [Math.PI / 2, 0, 0]);
      mesh(p, geo('pLame', () => new THREE.CylinderGeometry(0.093, 0.1, 0.045, 24, 1, true, Math.PI * 0.15, Math.PI * 1.1)), M.steel, [sx * 0.006, -0.03, 0], [0, sx > 0 ? 0 : Math.PI, 0]);
      mesh(p, geo('pBoss', () => new THREE.SphereGeometry(0.016, 10, 8)), M.trim, [0, 0.094, 0]);
      mesh(sh, geo('armband', () => new THREE.TorusGeometry(0.06, 0.009, 6, 18)), M.trim, [0, -0.2, 0], [Math.PI / 2, 0, 0], [b, b, 1]);
    } else {
      mesh(sh, geo('pauldron', () => new THREE.SphereGeometry(0.085, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45)), M.gold, [sx * 0.012, 0.0, 0], [0, 0, sx * -0.35], [b, b, b]);
      mesh(sh, geo('armlet', () => new THREE.TorusGeometry(0.06, 0.009, 6, 16)), M.glow, [0, -0.2, 0], [Math.PI / 2, 0, 0], [b, b, 1]).castShadow = false;
    }
    const el = joint(sh, 'el' + side, [0, -0.29, 0], rig);
    if (kit) {
      // Navy cloth bracers with gold rims.
      mesh(el, geo('kBracer', () => new THREE.CylinderGeometry(0.053, 0.046, 0.14, 14)), M.cloth, [0, -0.165, 0], [0, 0, 0], [b, 1, b]);
      for (const y of [-0.098, -0.232]) mesh(el, geo('kBracerRim', () => new THREE.TorusGeometry(0.05, 0.007, 6, 18)), M.trim, [0, y, 0], [Math.PI / 2, 0, 0], [b * (y < -0.2 ? 0.94 : 1.05), b * (y < -0.2 ? 0.94 : 1.05), 1]);
    } else mesh(el, geo('bracer', () => new THREE.CylinderGeometry(0.052, 0.047, 0.13, 12)), M.gold, [0, -0.16, 0], [0, 0, 0], [b, 1, b]);
    const ha = joint(el, 'ha' + side, [0, -0.27, 0], rig);
    buildFist(ha, M, side, b);
  };
  arm('L'); arm('R');

  // Legs
  const leg = (side) => {
    const sx = side === 'L' ? 1 : -1;
    const th = joint(hips, 'th' + side, [sx * 0.1 * b, -0.04, 0], rig);
    const kn = joint(th, 'kn' + side, [0, -0.45, 0], rig);
    if (kit) {
      // Round steel knee guard with gold rim; steel greave banded in gold.
      mesh(kn, geo('kGuard', () => new THREE.SphereGeometry(0.058, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), M.steel, [0, 0.005, 0.03], [Math.PI / 2, 0, 0], [b, b, 0.75 * b]);
      mesh(kn, geo('kGuardRim', () => new THREE.TorusGeometry(0.057, 0.007, 6, 22)), M.trim, [0, 0.005, 0.03], [0, 0, 0], [b, b, b]);
      mesh(kn, geo('kGreave', () => new THREE.CylinderGeometry(0.061, 0.052, 0.24, 16)), M.steel, [0, -0.25, 0.004], [0, 0, 0], [b, 1, b]);
      for (const [y, r] of [[-0.135, 1.04], [-0.25, 0.98], [-0.365, 0.9]]) mesh(kn, geo('kGreaveBand', () => new THREE.TorusGeometry(0.058, 0.007, 6, 22)), M.trim, [0, y, 0.004], [Math.PI / 2, 0, 0], [b * r, b * r, 1]);
    } else {
      mesh(kn, geo('kneeCap', () => new THREE.SphereGeometry(0.05, 10, 8)), M.gold, [0, 0, 0.03], [0, 0, 0], [b, b, b]);
      mesh(kn, geo('greave', () => new THREE.CylinderGeometry(0.06, 0.052, 0.22, 12)), M.gold, [0, -0.25, 0.005], [0, 0, 0], [b, 1, b]);
    }
    const ft = joint(kn, 'ft' + side, [0, -0.44, 0], rig);
    buildFoot(ft, M, b);
    mesh(ft, geo('anklet', () => new THREE.TorusGeometry(0.05, 0.008, 6, 14)), M.glow, [0, 0.02, 0], [Math.PI / 2, 0, 0]).castShadow = false;
  };
  leg('L'); leg('R');

  // Cape / scarf: animated cloth strip hanging from the shoulders.
  if (look.cape && look.cape !== 'none') {
    const w = look.cape === 'scarf' ? 0.2 : 0.42 * b, h = look.cape === 'scarf' ? 0.8 : 0.95;
    const cg = new THREE.PlaneGeometry(w, h, 4, 12);
    cg.translate(0, -h / 2, 0);
    const cape = mesh(chest, cg, look.cape === 'scarf' ? M.cloth2 : M.cloth, [look.cape === 'scarf' ? 0.08 : 0, 0.3, -0.158 * b]);
    cape.userData.rest = Float32Array.from(cg.attributes.position.array);
    cape.userData.h = h;
    rig.cape = cape;
  }
  if (def.weapons?.back === 'quiver') {
    const q = new THREE.Group(); chest.add(q); q.position.set(-0.08, 0.15, -0.16 * b); q.rotation.set(0.2, 0, 0.45);
    mesh(q, geo('quiver', () => new THREE.CylinderGeometry(0.06, 0.05, 0.45, 12)), M.leather);
    for (let i = 0; i < 5; i++) mesh(q, geo('qArrow', () => new THREE.ConeGeometry(0.02, 0.1, 4)), M.glow, [Math.cos(i * 1.3) * 0.025, 0.27, Math.sin(i * 1.3) * 0.025]).castShadow = false;
  }

  // Weapons + trail anchor points
  const trails = {};
  for (const side of ['L', 'R']) {
    const type = def.weapons?.[side];
    const hand = rig['ha' + side];
    if (type) {
      const w = buildWeapon(type, M, side);
      hand.add(w.group);
      trails[side] = { base: w.base, tip: w.tip, weapon: type };
      if (w.group.userData.spinner) (rig.spinners ||= []).push(w.group.userData.spinner);
    } else {
      const tip = new THREE.Object3D(); tip.position.set(0, -0.06, 0.04); hand.add(tip);
      const base = new THREE.Object3D(); base.position.set(0, 0.12, 0); hand.add(base);
      trails[side] = { base, tip, weapon: null };
    }
  }
  for (const side of ['L', 'R']) {
    const ft = rig['ft' + side]; const tip = new THREE.Object3D(); tip.position.set(0, -0.03, 0.16); ft.add(tip);
    trails['F' + side] = { base: rig['kn' + side], tip, weapon: null };
  }
  // Weapon held in both hands ("W") uses the right hand trail.
  trails.W = trails.R.weapon ? trails.R : trails.L;

  // Merge static parts per joint to keep draw calls low on phones.
  for (const k of ['cape', 'flap', 'plume']) if (rig[k]) rig[k].userData.keep = true;
  for (const n of JOINTS) mergeChildren(rig[n], true);

  // Smooth skinned body (torso, neck, arms, legs) bound to the joints in rest pose.
  const skinned = buildSkinnedBody(rig, M, b, look);
  body.add(skinned);
  bindBody(skinned, rig);
  rig.skinned = skinned;

  root.scale.setScalar(def.scale || 1);
  // Collect body materials for hit flashes.
  const flashMats = [...new Set(Object.values(M).filter((m) => m && m.isMaterial && m !== M.glow && m !== M.eye && m !== M.pupil))];
  flashMats.forEach((m) => { m.emissive = m.emissive || new THREE.Color(0); m.userData.baseEm = m.emissive.clone(); m.userData.baseEI = m.emissiveIntensity; });

  const joints = JOINTS.map((n) => rig[n]);
  return { root, body, rig, joints, trails, M, flashMats };
}

// Per-frame cloth and accessory animation.
export function animateCloth(model, t, speed, lean) {
  const cape = model.rig.cape;
  if (cape) {
    const pos = cape.geometry.attributes.position; const rest = cape.userData.rest; const h = cape.userData.h;
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1];
      const v = -y / h; // 0 at top, 1 at bottom
      const flow = 0.12 + speed * 0.22;
      const z = -(v * v) * flow - Math.sin(t * 3.2 + v * 5 + x * 6) * 0.035 * v - lean * v * 0.4;
      pos.setXYZ(i, x + Math.sin(t * 2.1 + v * 4) * 0.02 * v, y + v * v * flow * 0.3, z);
    }
    pos.needsUpdate = true;
    cape.geometry.computeVertexNormals();
  }
  animateFace(model, t);
  if (model.rig.flap) model.rig.flap.rotation.x = -0.08 - Math.min(0.9, speed * 0.25) + Math.sin(t * 4) * 0.05;
  if (model.rig.plume) model.rig.plume.rotation.x = -2.2 + Math.sin(t * 3) * 0.1 - speed * 0.1;
  if (model.rig.spinners) for (const s of model.rig.spinners) s.rotation.z += 0.05 + speed * 0.05;
}
