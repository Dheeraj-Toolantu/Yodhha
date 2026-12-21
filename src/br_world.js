// Builds the 3D battlefield for a generated map (br_mapgen.js): painted terrain, water, sky,
// instanced landmarks, houses, trees and props, bridges and fords, and the shrinking Maya barrier.
import * as THREE from 'three';
import { Z, RD, DECK_Y } from './br_mapgen.js';
import { THEMES } from './br_rules.js';
import { makeRng } from './net.js';

const UNIT = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10).translate(0, 0.5, 0);
const CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6).translate(0, 0.5, 0);
const CONE4 = new THREE.ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
const CONE8 = new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0);
const DOME = new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const BALL = new THREE.IcosahedronGeometry(0.5, 1);
const ROCK = new THREE.DodecahedronGeometry(0.5, 0);
const BOWL = new THREE.CylinderGeometry(0.5, 0.25, 0.4, 10).translate(0, 0.2, 0);
const FLAME = new THREE.ConeGeometry(0.3, 1, 6).translate(0, 0.5, 0);

function mat(color, o = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o }); }

export class BRWorld {
  constructor(scene, map, q) {
    this.scene = scene; this.map = map; this.q = q; this.group = new THREE.Group(); scene.add(this.group);
    this.theme = THEMES[map.theme] || THEMES.itihasa;
    this.flames = []; this.t = 0; this.tv = new THREE.Vector3();
    const M = this.M = {
      plaster: mat(0xe8d9bc), stone: mat(0xb9a48a), dark: mat(0x5b4f49), roof: mat(0x9a4a2e), wood: mat(0x6e4a2c), cloth: mat(0xffffff),
      gold: mat(0xd9a63a, { metalness: 0.7, roughness: 0.35 }), moss: mat(0x7f8a6a), rock: mat(0x8e8578, { flatShading: true }), sand: mat(0xcdb48c),
      leaf: mat(0x3f6a2c), leaf2: mat(0x58782f), bark: mat(0x5a4330), bush: mat(0x4f6e2f), black: mat(0x0a0810, { roughness: 1 }),
      glowBlue: mat(0x101820, { emissive: 0x3aa8ff, emissiveIntensity: 2.2 }), glowGreen: mat(0x10201a, { emissive: 0x58ffb0, emissiveIntensity: 1.6 }),
      fire: new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false }), rune: mat(0x40382f, { emissive: 0xffc870, emissiveIntensity: 0.9 }),
      water: new THREE.MeshStandardMaterial({ color: 0x2a6f8c, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.82 }),
    };
    this.buildSky();
    this.buildTerrain();
    this.buildStructures();
    this.buildTrees();
    this.buildBridges();
    this.buildBarrier();
  }
  dispose() {
    this.scene.remove(this.group); this.scene.fog = null; this.scene.background = null;
    this.group.traverse((o) => { if (o.geometry && ![UNIT, CYL, CYL6, CONE4, CONE8, DOME, BALL, ROCK, BOWL, FLAME].includes(o.geometry)) o.geometry.dispose(); });
    Object.values(this.M).forEach((m) => m.dispose()); this.groundTex?.dispose(); this.detail?.dispose();
    for (const m of this.extraMats || []) m.dispose();
  }

  // ---------------------------------------------------------------- sky + light
  buildSky() {
    const T = this.theme.sky;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(T.top) }, hor: { value: new THREE.Color(T.horizon) }, sun: { value: new THREE.Vector3(0.5, 0.42, -0.6).normalize() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }',
      fragmentShader: 'uniform vec3 top, hor, sun; varying vec3 vD; void main(){ float h = clamp(vD.y,0.0,1.0); vec3 c = mix(hor, top, pow(h,0.6)); float s = max(dot(normalize(vD), sun),0.0); c += vec3(1.0,0.85,0.6)*(pow(s,600.0)*4.0 + pow(s,8.0)*0.25); if (vD.y<0.0) c = hor*0.85; gl_FragColor = vec4(c,1.0); }',
    }));
    sky.scale.setScalar(2400); sky.frustumCulled = false; sky.renderOrder = -1; this.sky = sky; this.group.add(sky);
    this.scene.fog = new THREE.Fog(T.fog, 140, this.q.detail >= 2 ? 720 : this.q.detail === 1 ? 520 : 380);
    const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x6a5a40, 1.15); this.group.add(hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(60, 70, -80);
    if (this.q.shadows) { sun.castShadow = true; sun.shadow.mapSize.set(this.q.shadows, this.q.shadows); const c = sun.shadow.camera; c.left = c.bottom = -70; c.right = c.top = 70; c.near = 1; c.far = 300; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.6; }
    this.group.add(sun); this.group.add(sun.target);
  }
  follow(p) { // keep the shadow box around the local player
    this.sun.position.set(p.x + 60, p.y + 70, p.z - 80); this.sun.target.position.set(p.x, p.y, p.z);
    this.sky.position.copy(p);
  }

  // ---------------------------------------------------------------- terrain
  paintGround(size) {
    const map = this.map, N = map.N, C = this.theme.colors;
    const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const col = { [Z.FIELD]: rgb(C.field), [Z.FOREST]: rgb(C.forest), [Z.BAZAAR]: rgb(C.bazaar), [Z.FORGE]: rgb(C.forge), [Z.WATER]: rgb(C.water), [Z.COLOSSEUM]: rgb(C.colosseum), [Z.SANCT]: rgb(C.sanctuary), [Z.EXCLUDED]: rgb(C.excluded), [Z.VILLAGE]: rgb(C.village) };
    const f2 = rgb(C.field2), sandy = [196, 176, 132];
    const small = document.createElement('canvas'); small.width = small.height = N; const sx = small.getContext('2d'); const img = sx.createImageData(N, N);
    const R = makeRng(map.seed);
    for (let k = 0; k < N * N; k++) {
      const z = map.zone[k], h = map.h[k]; let c = col[z] || col[0];
      if (z === Z.FIELD) { const t = (Math.sin(k * 0.013) + Math.sin(k * 0.0007 + 3)) * 0.25 + 0.5; c = c.map((v, i) => v + (f2[i] - v) * t); }
      if (z !== Z.WATER && h < 0.8 && h >= -0.7) c = c.map((v, i) => v + (sandy[i] - v) * 0.55); // banks and fords
      if (z === Z.WATER && h > -0.7) c = sandy;
      if (z !== Z.WATER) { const hi = Math.min(1, Math.max(0, (h - 3) / 12)); c = c.map((v) => v * (1 - hi * 0.25) + 120 * hi * 0.25); }
      const n = (R() - 0.5) * 14;
      img.data[k * 4] = c[0] + n; img.data[k * 4 + 1] = c[1] + n; img.data[k * 4 + 2] = c[2] + n; img.data[k * 4 + 3] = 255;
    }
    sx.putImageData(img, 0, 0);
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d');
    g.imageSmoothingEnabled = true; g.drawImage(small, 0, 0, size, size);
    const s = size / map.W, P = (v) => (v + map.W / 2) * s;
    // Roads: stone edge, paved centre; royal roads get a central line of slabs.
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const pass of [0, 1, 2]) for (const rd of map.roads) {
      const w = rd.w * s; if (pass === 2 && rd.cls === 'local') continue;
      g.strokeStyle = pass === 0 ? C.roadEdge : pass === 1 ? (rd.cls === 'highway' ? C.highway : C.road) : 'rgba(255,240,210,0.35)';
      g.lineWidth = pass === 0 ? w + 2 * s : pass === 1 ? w : Math.max(1, w * 0.12);
      if (pass === 2) g.setLineDash([3 * s, 4 * s]); else g.setLineDash([]);
      g.beginPath(); for (let i = 0; i < rd.pts.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, P(rd.pts[i]), P(rd.pts[i + 1])); g.stroke();
    }
    g.setLineDash([]);
    // Bazaar paving and courtyard rings around landmarks
    for (const p of map.pois) {
      if (p.cat === 'worship' && p.excluded) continue;
      const r = (p.cat === 'stadium' ? p.r : Math.min(p.r, 16)) * s;
      g.fillStyle = p.cat === 'stadium' ? '#b89a70' : p.cat === 'hill' ? 'rgba(150,130,100,0.55)' : 'rgba(205,185,150,0.45)';
      g.beginPath(); g.arc(P(p.x), P(p.z), r, 0, Math.PI * 2); g.fill();
    }
    return cv;
  }
  buildTerrain() {
    const map = this.map, q = this.q;
    const size = q.detail >= 2 ? 4096 : 2048;
    const cv = this.paintGround(size); this.groundCanvas = cv;
    const tex = this.groundTex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    // fine detail (tiled noise), sampled in world space
    const dc = document.createElement('canvas'); dc.width = dc.height = 256; const dg = dc.getContext('2d'); const id = dg.createImageData(256, 256); const R = makeRng(5);
    for (let i = 0; i < 256 * 256; i++) { const v = 150 + (R() - 0.5) * 120; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    dg.putImageData(id, 0, 0); dg.filter = 'blur(1px)'; dg.drawImage(dc, 0, 0);
    const det = this.detail = new THREE.CanvasTexture(dc); det.wrapS = det.wrapT = THREE.RepeatWrapping;
    const seg = q.detail >= 2 ? map.N - 1 : q.detail === 1 ? Math.round(map.N / 1.5) : Math.round(map.N / 2);
    const geo = new THREE.PlaneGeometry(map.W, map.W, seg, seg); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, map.terrain(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.detailMap = { value: det };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform sampler2D detailMap;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n float dd = texture2D(detailMap, vWp.xz / 7.0).r * 0.6 + texture2D(detailMap, vWp.xz / 31.0).r * 0.4; diffuseColor.rgb *= 0.7 + dd * 0.6;');
    };
    (this.extraMats ||= []).push(m);
    const ground = new THREE.Mesh(geo, m); ground.receiveShadow = true; this.group.add(ground); this.ground = ground;
    // water surface (gently animated by the shader time)
    const wm = this.M.water;
    wm.onBeforeCompile = (sh) => {
      sh.uniforms.uT = this.waterT = { value: 0 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uT;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + vec3(sin(vWp.x*0.35+uT*1.3)*0.06 + sin(vWp.z*0.9+uT*2.1)*0.03, 0.0, cos(vWp.z*0.4-uT*1.1)*0.06));');
    };
    const water = new THREE.Mesh(new THREE.PlaneGeometry(map.W, map.W).rotateX(-Math.PI / 2), wm); water.position.y = 0; this.group.add(water);
    // world edge: misty cliffs so the battlefield reads as an island of land
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(map.W * 0.78, map.W * 0.78, 60, 48, 1, true), new THREE.MeshBasicMaterial({ color: this.theme.sky.fog, side: THREE.BackSide, fog: true, transparent: true, opacity: 0.6 }));
    edge.position.y = 20; this.group.add(edge); this.extraMats.push(edge.material);
  }

  // ---------------------------------------------------------------- instanced structures
  buildStructures() {
    const map = this.map, M = this.M, R = makeRng(map.seed + 3);
    const buckets = new Map(); // key -> { geo, mat, list: [Matrix4], colors: [] }
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sv = new THREE.Vector3();
    const push = (geo, mt, s, dx, dy, dz, sx, sy, sz, color, ry = 0, rx = 0, rz = 0, shadow = true) => {
      const key = geo.uuid + mt.uuid; let b = buckets.get(key); if (!b) buckets.set(key, (b = { geo, mt, list: [], colors: [], shadow }));
      const c = Math.cos(s.rot), sn = Math.sin(s.rot);
      v.set(s.x + dx * c + dz * sn, s.y0 + dy, s.z - dx * sn + dz * c);
      e.set(rx, s.rot + ry, rz); q4.setFromEuler(e); sv.set(sx, sy, sz);
      b.list.push(m4.compose(v, q4, sv).clone()); b.colors.push(color ?? null);
    };
    const tint = (base, amt) => new THREE.Color(base).offsetHSL((R() - 0.5) * 0.04, (R() - 0.5) * 0.1, (R() - 0.5) * amt);
    const cloths = [0xc0392b, 0xe67e22, 0xf1c40f, 0x8e44ad, 0x16a085, 0x2980b9, 0xd35400];
    for (const s of map.structures) {
      s.y0 = Math.min(map.terrain(s.x, s.z), map.terrain(s.x + s.w / 2, s.z), map.terrain(s.x - s.w / 2, s.z), map.terrain(s.x, s.z + s.d / 2), map.terrain(s.x, s.z - s.d / 2)) - 0.15;
      const { w, d, h } = s;
      switch (s.k) {
        case 'house': {
          push(UNIT, M.plaster, s, 0, 0, 0, w, h, d, tint(0xe8d9bc, 0.12));
          push(CONE4, M.roof, s, 0, h, 0, w * 1.05, h * 0.55, d * 1.05, tint(0x9a4a2e, 0.12));
          push(UNIT, M.dark, s, 0, 0, d / 2, 1.3, 2.2, 0.12); break;
        }
        case 'haveli': {
          push(UNIT, M.plaster, s, 0, 0, 0, w, h, d, tint(0xe3c9a0, 0.1));
          push(UNIT, M.stone, s, 0, h, 0, w + 0.4, 0.6, d + 0.4);
          push(DOME, M.plaster, s, 0, h + 0.6, 0, 3, 2.6, 3);
          for (const sx of [-1, 1]) push(UNIT, M.wood, s, sx * w * 0.25, h * 0.55, d / 2 + 0.4, w * 0.3, 0.3, 0.8); break;
        }
        case 'stall': {
          const c = new THREE.Color(cloths[Math.floor(R() * cloths.length)]);
          for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) push(CYL6, M.wood, s, a * w * 0.45, 0, b * d * 0.45, 0.16, h, 0.16);
          push(UNIT, M.cloth, s, 0, h, 0, w * 1.1, 0.14, d * 1.1, c, 0, 0.12);
          push(UNIT, M.wood, s, 0, 0, d * 0.25, w * 0.9, 1, 0.8);
          push(BALL, M.cloth, s, -w * 0.25, 1, d * 0.25, 0.7, 0.5, 0.7, new THREE.Color(cloths[Math.floor(R() * 7)]));
          break;
        }
        case 'forgehall': case 'kiln': {
          push(UNIT, M.dark, s, 0, 0, 0, w, h, d, tint(0x5b4f49, 0.1));
          push(UNIT, M.stone, s, 0, h, 0, w + 0.6, 0.5, d + 0.6);
          push(CYL, M.dark, s, w * 0.3, h, -d * 0.2, 1.3, 6, 1.3);
          const fl = { x: 0, z: 0 }; push(UNIT, M.fire, s, 0, 0.3, d / 2 + 0.05, w * 0.3, 1.6, 0.1, null, 0, 0, 0, false);
          this.smoke(s, w * 0.3, h + 6, -d * 0.2); void fl; break;
        }
        case 'hall': {
          push(UNIT, M.stone, s, 0, 0, 0, w + 2, 0.8, d + 2);
          push(UNIT, M.plaster, s, 0, 0.8, -d * 0.3, w, h - 0.8, d * 0.4, tint(0xd8c8a8, 0.08));
          for (let i = 0; i < 7; i++) push(CYL, M.stone, s, -w / 2 + 1 + i * (w - 2) / 6, 0.8, d * 0.35, 0.9, h - 1.6, 0.9);
          push(UNIT, M.roof, s, 0, h - 0.8, 0, w + 1.2, 0.9, d + 1.2, tint(0x8a3a22, 0.05));
          push(UNIT, M.gold, s, 0, h + 0.1, 0, w * 0.5, 0.4, 0.4); break;
        }
        case 'rack': {
          push(UNIT, M.wood, s, 0, 0, 0, w, 0.15, 0.3); push(UNIT, M.wood, s, 0, h * 0.8, 0, w, 0.15, 0.3);
          for (let i = 0; i < 5; i++) push(CYL6, M.stone, s, -w / 2 + 0.3 + i * (w - 0.6) / 4, 0, 0.1, 0.07, h * 1.05, 0.07, null, 0, 0.12); break;
        }
        case 'banner': push(CYL6, M.wood, s, 0, 0, 0, 0.18, h, 0.18); push(UNIT, M.cloth, s, 0.6, h * 0.45, 0, 1.2, h * 0.45, 0.05, new THREE.Color(0xd94a1a)); break;
        case 'vault': {
          push(UNIT, M.stone, s, 0, 0, 0, w + 2, 0.5, d + 2); push(UNIT, M.stone, s, 0, 0.5, -0.5, w, 0.5, d - 1);
          for (const sx of [-1, 1]) push(UNIT, M.dark, s, sx * w * 0.35, 1, d * 0.1, 1.2, h + 1.4, 1.2);
          push(UNIT, M.dark, s, 0, h + 2.2, d * 0.1, w * 0.95, 1, 1.4);
          push(UNIT, M.glowBlue, s, 0, 1, d * 0.1, w * 0.5, h + 1, 0.2, null, 0, 0, 0, false);
          push(UNIT, M.gold, s, 0, h + 3.2, d * 0.1, 1.2, 0.8, 0.5); break;
        }
        case 'cave': {
          push(BALL, M.rock, s, 0, -1, 0, w, h * 1.6, d, tint(0x8e8578, 0.1));
          push(BALL, M.rock, s, w * 0.35, -1, -d * 0.1, w * 0.6, h, d * 0.7, tint(0x7e7568, 0.1));
          push(DOME, M.glowGreen, s, 0, 0, d * 0.45, 3.6, 3.4, 1.6, null, 0, 0, 0, false); break;
        }
        case 'lamp': push(CYL6, M.dark, s, 0, 0, 0, 0.14, 1.8, 0.14); push(FLAME, M.fire, s, 0, 1.8, 0, 0.5, 0.6, 0.5, null, 0, 0, 0, false); this.flamesAt(s, 0, 2.1, 0); break;
        case 'pavilion': push(UNIT, M.stone, s, 0, 0, 0, w + 1, 0.4, d + 1); push(CONE4, M.roof, s, 0, h, 0, w * 1.2, h * 0.6, d * 1.2, tint(0x7a5a2e, 0.06)); push(UNIT, M.gold, s, 0, 0.4, 0, 1.4, 1, 1); push(UNIT, M.rune, s, 0, 1.4, 0, 1, 0.2, 0.7); break;
        case 'pillar': push(CYL, M.stone, s, 0, 0, 0, w, h, w); break;
        case 'pillarc': push(CYL, M.stone, s, 0, 0, 0, w, h, w, tint(0xc2a878, 0.06)); push(UNIT, M.gold, s, 0, h, 0, w * 1.3, 0.5, w * 1.3); break;
        case 'dummy': push(CYL6, M.wood, s, 0, 0, 0, 0.22, h, 0.22); push(UNIT, M.wood, s, 0, h * 0.7, 0, 1.4, 0.16, 0.16); push(CYL, M.sand, s, 0, h * 0.5, 0, 0.6, h * 0.45, 0.6); push(BALL, M.sand, s, 0, h, 0, 0.5, 0.5, 0.5); break;
        case 'shrine': {
          push(UNIT, M.stone, s, 0, 0, 0, w, 1, d); push(UNIT, M.plaster, s, 0, 1, 0, w * 0.7, 3, d * 0.7, tint(0xdcc6a0, 0.06));
          push(CONE8, M.stone, s, 0, 4, 0, w * 0.75, h - 4, d * 0.75, tint(0xc8a070, 0.06)); push(BALL, M.gold, s, 0, h, 0, 0.8, 0.8, 0.8);
          push(FLAME, M.fire, s, 0, 1, d * 0.36, 0.9, 1.4, 0.4, null, 0, 0, 0, false); this.flamesAt(s, 0, 1.8, d * 0.4); break;
        }
        case 'brazier': push(CYL, M.dark, s, 0, 0, 0, 0.5, h - 0.4, 0.5); push(BOWL, M.gold, s, 0, h - 0.4, 0, 1.6, 1, 1.6); push(FLAME, M.fire, s, 0, h, 0, 1.4, 1.6, 1.4, null, 0, 0, 0, false); this.flamesAt(s, 0, h + 0.6, 0, true); break;
        case 'colwall': push(UNIT, M.stone, s, 0, 0, 0, w, h, d, tint(0xc4a67c, 0.05)); push(UNIT, M.sand, s, 0, h, 0, w, 0.6, d + 0.4); for (let i = -1; i <= 1; i++) push(UNIT, M.black, s, i * w / 3.2, 1.5, d / 2 + 0.01, 1.6, 3.6, 0.05, null, 0, 0, 0, false); break;
        case 'fwall': push(UNIT, M.stone, s, 0, 0, 0, w, h, d, tint(0xa89478, 0.06)); for (let i = -2; i <= 2; i++) push(UNIT, M.stone, s, i * w / 5, h, 0, w / 9, 0.9, d); break;
        case 'tower': {
          push(UNIT, M.stone, s, 0, 0, 0, w, h, d, tint(0xa89478, 0.05)); push(UNIT, M.stone, s, 0, h, 0, w + 1.6, 0.8, d + 1.6);
          for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) push(UNIT, M.stone, s, a * (w / 2 + 0.5), h + 0.8, b * (d / 2 + 0.5), 0.8, 1, 0.8);
          push(CYL6, M.wood, s, 0, h + 0.8, 0, 0.2, 5, 0.2); push(UNIT, M.cloth, s, 0.9, h + 4.2, 0, 1.8, 1.1, 0.05, new THREE.Color(0xff8a1f));
          push(UNIT, M.dark, s, 0, 0, d / 2 + 0.01, 1.6, 2.6, 0.06, null, 0, 0, 0, false); break;
        }
        case 'fence': push(UNIT, M.moss, s, 0, 0, 0, w, h, d, tint(0x9a9478, 0.05)); break;
        case 'lorestone': push(BALL, M.stone, s, 0, 0, 0, w, h * 2, d, tint(0x8a8274, 0.05)); push(UNIT, M.rune, s, 0, h * 0.35, d * 0.45, w * 0.5, h * 0.4, 0.05, null, 0, 0, 0, false); for (const a of [-1.5, 1.5]) { push(FLAME, M.fire, s, a, 0, 1.4, 0.2, 0.3, 0.2, null, 0, 0, 0, false); } break;
        case 'banyan': push(CYL, M.bark, s, 0, 0, 0, 2.2, h * 0.6, 2.2); push(BALL, M.leaf, s, 0, h * 0.55, 0, 16, 6, 14, tint(0x3f6a2c, 0.08)); for (let i = 0; i < 5; i++) push(CYL6, M.bark, s, Math.cos(i * 1.3) * 5, 0, Math.sin(i * 1.3) * 4, 0.25, h * 0.6, 0.25); break;
        case 'ruin': push(UNIT, M.moss, s, 0, 0, 0, w, h, d, tint(0x9a9078, 0.1), 0, 0, (R() - 0.5) * 0.1); push(UNIT, M.stone, s, w * 0.3, 0, 1.2, 1.2, 0.8, 1, null, 0.4); break;
        case 'trader': push(CONE8, M.cloth, s, 0, 0, 0, w * 1.2, h, d * 1.2, new THREE.Color(0xc0392b)); push(UNIT, M.wood, s, 0, 0, d * 0.6, w * 0.8, 1, 0.8); push(UNIT, M.gold, s, 0, 1, d * 0.6, 0.6, 0.4, 0.5); break;
        case 'anvil': push(UNIT, M.dark, s, 0, 0, 0, 0.6, 0.6, 0.5); push(UNIT, M.dark, s, 0, 0.6, 0, w, 0.4, d); push(BOWL, M.gold, s, 1.4, 0, 0, 1.2, 1.5, 1.2); push(FLAME, M.fire, s, 1.4, 0.6, 0, 0.8, 0.8, 0.8, null, 0, 0, 0, false); this.flamesAt(s, 1.4, 1, 0, true); break;
        case 'pooldais': push(CYL, M.stone, s, 0, 0, 0, w, 0.6, w); push(BALL, M.glowBlue, s, 0, 1, 0, 0.8, 0.8, 0.8, null, 0, 0, 0, false); break;
        case 'arch': push(UNIT, M.stone, s, 0, s.h - 1.2, 0, w, 1.1, 1.4, tint(0xc2a878, 0.05)); push(UNIT, M.gold, s, 0, s.h - 0.1, 0, w * 0.6, 0.5, 0.6); push(UNIT, M.cloth, s, 0, s.h - 2.2, 0.4, w * 0.6, 0.7, 0.05, new THREE.Color(0xff8a1f), 0, 0, 0, false); break;
        case 'milestone': push(UNIT, M.stone, s, 0, 0, 0, w, h, d, tint(0xd8c8a0, 0.05)); push(UNIT, M.roof, s, 0, h, 0, w, 0.2, d); break;
        case 'guardpost': push(UNIT, M.stone, s, 0, 0, 0, w, h, d, tint(0xb09a7a, 0.05)); push(CONE4, M.roof, s, 0, h, 0, w * 1.3, 1.6, d * 1.3); push(FLAME, M.fire, s, 0, h * 0.6, d / 2 + 0.1, 0.25, 0.4, 0.25, null, 0, 0, 0, false); break;
        case 'ruinarch': push(UNIT, M.moss, s, -w / 2 + 0.6, 0, 0, 1.2, h, d); push(UNIT, M.moss, s, w / 2 - 0.6, 0, 0, 1.2, h * 0.6, d); push(UNIT, M.moss, s, -0.5, h, 0, w * 0.7, 0.9, d, null, 0, 0, -0.1); break;
        case 'boulders': for (let i = 0; i < 3; i++) push(ROCK, M.rock, s, (i - 1) * 1.6, 0.4, (R() - 0.5), 2.2 + R(), 2.6 + R() * 1.2, 2.2, tint(0x8e8578, 0.12), R() * 3); break;
      }
    }
    // props: bushes and rocks
    for (const p of map.props) {
      const s = { x: p.x, z: p.z, rot: p.rot, y0: map.terrain(p.x, p.z) - 0.1 };
      if (p.k === 'bush') push(BALL, M.bush, s, 0, 0.4 * p.s, 0, 1.6 * p.s, 1.1 * p.s, 1.5 * p.s, tint(0x4f6e2f, 0.1), 0, 0, 0, false);
      else push(ROCK, M.rock, s, 0, 0.2, 0, 1.2 * p.s, 0.9 * p.s, 1.1 * p.s, tint(0x8e8578, 0.12), p.rot);
    }
    for (const b of buckets.values()) {
      const im = new THREE.InstancedMesh(b.geo, b.mt, b.list.length);
      b.list.forEach((m, i) => im.setMatrixAt(i, m));
      if (b.colors.some((c) => c)) b.colors.forEach((c, i) => im.setColorAt(i, c || new THREE.Color(1, 1, 1)));
      im.castShadow = b.shadow && this.q.shadows > 0; im.receiveShadow = true; im.computeBoundingSphere();
      this.group.add(im);
    }
    // landmark lights: a few glowing points at vaults, caves, shrines (cheap emissive, no real lights)
  }
  flamesAt(s, dx, dy, dz, big) { if (this.flames.length > 300) return; const c = Math.cos(s.rot), sn = Math.sin(s.rot); this.flames.push({ x: s.x + dx * c + dz * sn, y: s.y0 + dy, z: s.z - dx * sn + dz * c, big }); }
  smoke(s, dx, dy, dz) { (this.smokes ||= []).push({ x: s.x + dx * Math.cos(s.rot) + dz * Math.sin(s.rot), y: s.y0 + dy, z: s.z - dx * Math.sin(s.rot) + dz * Math.cos(s.rot) }); }

  buildTrees() {
    const map = this.map, M = this.M, R = makeRng(map.seed + 9);
    const T = map.trees, n = T.length; if (!n) return;
    const trunk = new THREE.InstancedMesh(CYL6, M.bark, n), crown = new THREE.InstancedMesh(BALL, M.leaf, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    T.forEach((t, i) => {
      const y = map.terrain(t.x, t.z) - 0.2, s = t.s, tall = t.kind === 1;
      const th = (tall ? 7 : 4.6) * s;
      trunk.setMatrixAt(i, m4.compose(p.set(t.x, y, t.z), q.identity(), sc.set(0.55 * s, th, 0.55 * s)));
      q.setFromAxisAngle(sc.set(0, 1, 0), R() * 6.28);
      crown.setMatrixAt(i, m4.compose(p.set(t.x, y + th + (tall ? 0.5 : 0.8) * s, t.z), q, sc.set((tall ? 3.6 : 5.4) * s, (tall ? 5.2 : 3.8) * s, (tall ? 3.6 : 5.0) * s)));
      c.set(t.kind === 2 ? 0x6a8a34 : tall ? 0x2f5a2a : 0x3f6a2c).offsetHSL((R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.12); crown.setColorAt(i, c);
    });
    for (const im of [trunk, crown]) { im.castShadow = this.q.shadows > 0; im.receiveShadow = true; im.computeBoundingSphere(); this.group.add(im); }
  }

  buildBridges() {
    const map = this.map, M = this.M;
    for (const b of map.bridges) {
      const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
      const deck = new THREE.Mesh(UNIT, M.stone); deck.scale.set(b.len, 0.7, b.w); deck.position.y = DECK_Y - 0.7; g.add(deck);
      for (const sd of [-1, 1]) { const r = new THREE.Mesh(UNIT, M.sand); r.scale.set(b.len, 1, 0.5); r.position.set(0, DECK_Y, sd * (b.w / 2 - 0.25)); g.add(r); }
      const piers = Math.max(1, Math.floor(b.len / 14));
      for (let i = 1; i <= piers; i++) { const pr = new THREE.Mesh(UNIT, M.stone); pr.scale.set(2, 5, b.w * 0.8); pr.position.set(-b.len / 2 + i * b.len / (piers + 1), -4, 0); g.add(pr); }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = this.q.shadows > 0; o.receiveShadow = true; } });
      g.rotation.y = -b.rot;
      this.group.add(g);
    }
    for (const f of map.fords) {
      const n = Math.max(3, Math.round(f.len / 2.6));
      const im = new THREE.InstancedMesh(CYL6, M.stone, n); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
      for (let i = 0; i < n; i++) { const t = (i / (n - 1) - 0.5) * f.len; const x = f.x - Math.sin(f.rot) * t, z = f.z + Math.cos(f.rot) * t; im.setMatrixAt(i, m4.compose(p.set(x, -0.6, z), q.identity(), s.set(1.8, 0.75, 1.8))); }
      this.group.add(im);
    }
  }

  // The Maya barrier: the safe zone wall (shrinks over the match).
  buildBarrier() {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, 0.5, 0);
    const mt = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(0x63b8ff) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }',
      fragmentShader: 'uniform float uT; uniform vec3 uC; varying vec2 vUv; varying vec3 vW; void main(){ float a = 0.18 + 0.12*sin(vUv.x*600.0 + uT*2.0) * sin(vUv.y*20.0 - uT*3.0); a *= 1.0 - vUv.y*0.7; float band = smoothstep(0.0, 0.04, abs(fract(vUv.y*6.0 - uT*0.3) - 0.5)); a += (1.0 - band) * 0.12; gl_FragColor = vec4(uC * 1.6, a); }',
    });
    this.extraMats.push(mt);
    this.barrier = new THREE.Mesh(geo, mt); this.barrier.renderOrder = 5; this.barrier.frustumCulled = false; this.group.add(this.barrier);
  }
  setBarrier(x, z, r) { this.barrier.position.set(x, -5, z); this.barrier.scale.set(Math.max(0.1, r), 160, Math.max(0.1, r)); }

  update(dt, fx, camPos) {
    this.t += dt;
    if (this.waterT) this.waterT.value = this.t;
    this.barrier.material.uniforms.uT.value = this.t;
    // flame particles and forge smoke near the camera only
    if (fx) {
      for (const f of this.flames) {
        const dx = f.x - camPos.x, dz = f.z - camPos.z; if (dx * dx + dz * dz > 3600) continue;
        if (Math.random() < (f.big ? 0.5 : 0.15)) fx.fire(this.tv.set(f.x, f.y, f.z), f.big ? 1.1 : 0.45);
      }
      for (const s of this.smokes || []) { const dx = s.x - camPos.x, dz = s.z - camPos.z; if (dx * dx + dz * dz > 14400 || Math.random() > 0.2) continue; fx.smoke.emit(s.x, s.y, s.z, 0.3, 1.2, 0.1, 1.2, 0.2, 0.18, 0.17, 0.5, 3, 0, 0.3, 1.2); }
    }
  }
}
