import * as THREE from 'three';
import { mergeChildren } from './merge.js';

const rand = (a, b) => a + Math.random() * (b - a);
function seeded(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function canvasTex(size, draw, repeat = 1, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, s, n, cols, rmin, rmax, alpha) {
  const r = seeded(7);
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * (0.4 + r());
    g.fillStyle = cols[Math.floor(r() * cols.length)];
    g.beginPath(); g.arc(r() * s, r() * s, rmin + r() * (rmax - rmin), 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
}

function skyMaterial(o) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(o.top) }, mid: { value: new THREE.Color(o.mid) }, bot: { value: new THREE.Color(o.bot) },
      sunDir: { value: o.sunDir.clone().normalize() }, sunCol: { value: new THREE.Color(o.sunCol) }, sunSize: { value: o.sunSize },
      stars: { value: o.stars || 0 }, clouds: { value: o.clouds || 0 }, cloudCol: { value: new THREE.Color(o.cloudCol || 0x000000) }, uT: { value: 0 }, flash: { value: 0 },
    },
    vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z=gl_Position.w*0.9999; }',
    fragmentShader: `
      uniform vec3 top, mid, bot, sunDir, sunCol, cloudCol; uniform float sunSize, stars, clouds, uT, flash; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        float a=h(vec3(i,0.)), b=h(vec3(i+vec2(1,0),0.)), c=h(vec3(i+vec2(0,1),0.)), d=h(vec3(i+vec2(1,1),0.));
        return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
      float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*n2(p); p*=2.03; a*=.5;} return v; }
      void main(){
        float y=vD.y;
        vec3 col = y>0.0 ? mix(mid, top, pow(clamp(y,0.,1.),0.55)) : mix(mid, bot, clamp(-y*4.0,0.,1.));
        float sd=max(dot(vD, sunDir),0.0);
        col += sunCol*pow(sd, 6.0)*0.35 + sunCol*pow(sd, 60.0)*0.6;
        col += sunCol*smoothstep(1.0-sunSize, 1.0-sunSize*0.7, sd)*3.0;
        if(stars>0.0 && y>0.0){ vec3 q=floor(vD*260.0); float s=h(q); col += vec3(1.0)*step(0.9975,s)*stars*(0.5+0.5*sin(uT*3.0+s*100.0))*smoothstep(0.0,0.3,y); }
        if(clouds>0.0 && y>-0.05){ vec2 uv=vD.xz/(y+0.25)*1.4 + vec2(uT*0.01,0.0); float c=smoothstep(0.45,0.85,fbm(uv)); col=mix(col, cloudCol + sunCol*pow(sd,3.0)*0.4, c*clouds*smoothstep(-0.05,0.25,y)); }
        col += vec3(0.8,0.85,1.0)*flash;
        gl_FragColor=vec4(col,1.0);
      }`,
  });
}

function addSky(group, o) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), skyMaterial(o));
  m.renderOrder = -1; m.frustumCulled = false; group.add(m); return m;
}

function sunLight(group, color, intensity, pos, q) {
  const l = new THREE.DirectionalLight(color, intensity);
  l.position.copy(pos); l.target.position.set(0, 0, 0);
  l.castShadow = q.shadows > 0;
  if (l.castShadow) {
    l.shadow.mapSize.set(q.shadows, q.shadows);
    const c = l.shadow.camera; c.left = -11; c.right = 11; c.top = 11; c.bottom = -11; c.near = 1; c.far = 120;
    l.shadow.bias = -0.0004; l.shadow.normalBias = 0.03; l.shadow.radius = 3;
  }
  group.add(l); group.add(l.target); return l;
}

const M = (o) => new THREE.MeshStandardMaterial(o);
function put(group, geo, mat, p, r = [0, 0, 0], s = [1, 1, 1], shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s);
  m.castShadow = shadow; m.receiveShadow = true; group.add(m); return m;
}

function banner(group, color, x, z, h = 4.5, list) {
  const pole = put(group, new THREE.CylinderGeometry(0.05, 0.06, h, 6), M({ color: 0x3a2412, roughness: 0.8 }), [x, h / 2, z], [rand(-0.08, 0.08), 0, rand(-0.08, 0.08)]);
  const geo = new THREE.PlaneGeometry(1.4, 0.9, 10, 5); geo.translate(0.7, 0, 0);
  // Tattered bottom edge
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.4) p.setY(i, p.getY(i) + Math.random() * 0.25);
  const cloth = new THREE.Mesh(geo, M({ color, roughness: 0.85, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.08 }));
  cloth.castShadow = true; cloth.position.set(x, h - 0.6, z); cloth.rotation.y = rand(0, 6.28);
  cloth.userData.rest = Float32Array.from(p.array); cloth.userData.ph = rand(0, 6);
  group.add(cloth); list.push(cloth);
  put(group, new THREE.ConeGeometry(0.08, 0.25, 6), M({ color: 0xd4a23a, metalness: 1, roughness: 0.3 }), [x, h + 0.1, z]);
  return pole;
}
function waveCloth(c, t, amp = 0.18) {
  const p = c.geometry.attributes.position, r = c.userData.rest;
  for (let i = 0; i < p.count; i++) {
    const x = r[i * 3], y = r[i * 3 + 1];
    p.setZ(i, Math.sin(t * 3.5 + x * 3 + c.userData.ph) * amp * x + Math.sin(t * 5 + y * 4) * 0.03 * x);
  }
  p.needsUpdate = true; c.geometry.computeVertexNormals();
}

function chariotWheel(group, x, z, tilt, mat, gold) {
  const w = new THREE.Group(); group.add(w);
  w.position.set(x, 0.55, z); w.rotation.set(tilt, rand(0, 6), 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.06, 8, 28), mat); rim.castShadow = true; w.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 10), gold); hub.rotation.x = Math.PI / 2; w.add(hub);
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 5), mat);
    s.rotation.z = (i / 8) * Math.PI; s.castShadow = true; w.add(s);
  }
  return w;
}

export class Arena {
  constructor(scene, id, quality, audio) {
    this.scene = scene; this.id = id; this.q = quality; this.audio = audio;
    this.group = new THREE.Group(); scene.add(this.group);
    this.cloths = []; this.fires = []; this.flickers = []; this.t = 0; this.radius = 8.5;
    this.build();
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); } });
    if (this.rain) { this.scene.remove(this.rain); }
    this.scene.fog = null;
  }
  build() {
    const g = this.group, q = this.q;
    if (this.id === 'rann') this.buildRann(g, q);
    else if (this.id === 'temple') this.buildTemple(g, q);
    else this.buildGhats(g, q);
    // Mark animated parts, then merge the static scenery by material.
    for (const c of this.cloths) c.userData.keep = true;
    (this.diyas || []).forEach((d) => (d.userData.keep = true));
    for (const m of [this.sky, this.water, this.mandala]) if (m) m.userData.keep = true;
    mergeChildren(g, true);
  }

  buildRann(g, q) {
    this.scene.fog = new THREE.FogExp2(0x9a4f35, 0.022);
    this.sky = addSky(g, { top: 0x2a1840, mid: 0xff8a3d, bot: 0x6a3020, sunDir: new THREE.Vector3(-0.6, 0.1, -0.8), sunCol: 0xffb060, sunSize: 0.0016, clouds: 0.75, cloudCol: 0x5a2a3a });
    g.add(new THREE.HemisphereLight(0x8a5aa0, 0x5a2a14, 0.9));
    this.sun = sunLight(g, 0xffa060, 3.0, new THREE.Vector3(-24, 9, -30), q);
    const ground = canvasTex(1024, (c, s) => {
      c.fillStyle = '#7a4128'; c.fillRect(0, 0, s, s);
      speckle(c, s, 3000, ['#5e2f1c', '#8f5532', '#6b3a22', '#a06440'], 2, 30, 0.35);
      speckle(c, s, 6000, ['#3d1e12', '#b07a52'], 0.5, 2.5, 0.6);
      c.strokeStyle = 'rgba(40,18,10,.65)'; c.lineWidth = 2;
      const r = seeded(3);
      for (let k = 0; k < 60; k++) { let x = r() * s, y = r() * s; c.beginPath(); c.moveTo(x, y); for (let i = 0; i < 12; i++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; c.lineTo(x, y); } c.stroke(); }
    }, 12);
    put(g, new THREE.PlaneGeometry(200, 200), M({ map: ground, roughness: 0.95, color: 0xffffff }), [0, 0, 0], [-Math.PI / 2, 0, 0], [1, 1, 1], false);
    // Fighting circle of scorched earth with a faint ring of embers
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.6, 8.9, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6a20).multiplyScalar(1.6), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
    const wood = M({ color: 0x4a2c16, roughness: 0.85 }), gold = M({ color: 0xc9962e, metalness: 1, roughness: 0.35 });
    const R = seeded(11);
    // Broken chariots
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4, d = 11 + R() * 5;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      chariotWheel(g, x, z, 1.2 + R() * 0.3, wood, gold).position.y = 0.12;
      chariotWheel(g, x + 1.5, z + 0.6, 0.15, wood, gold);
      put(g, new THREE.BoxGeometry(1.6, 0.8, 1.1), wood, [x + 0.9, 0.5, z + 0.2], [0.3, R() * 3, 0.35]);
      put(g, new THREE.BoxGeometry(0.15, 0.15, 3), wood, [x + 0.4, 0.25, z - 1], [0.05, R() * 3, 0]);
    }
    // Spears planted in the earth
    const shaft = new THREE.CylinderGeometry(0.025, 0.025, 2.4, 5), tip = new THREE.ConeGeometry(0.05, 0.25, 4);
    const steel = M({ color: 0xaab0b8, metalness: 1, roughness: 0.3 });
    for (let i = 0; i < 40; i++) {
      const a = R() * Math.PI * 2, d = 10 + R() * 14;
      const rx = (R() - 0.5) * 0.7, rz = (R() - 0.5) * 0.7;
      const grp = new THREE.Group(); grp.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); grp.rotation.set(rx, 0, rz); g.add(grp);
      put(grp, shaft, wood, [0, 1.0, 0]); put(grp, tip, steel, [0, 2.3, 0]);
    }
    // Banners
    const cols = [0xd8541a, 0x9a1622, 0xe8a42a];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, d = 12 + R() * 4; banner(g, cols[i % 3], Math.cos(a) * d, Math.sin(a) * d, 4 + R() * 2, this.cloths); }
    // Rocks + distant hills
    const rock = M({ color: 0x5a3626, roughness: 0.95 });
    for (let i = 0; i < 30; i++) { const a = R() * Math.PI * 2, d = 10 + R() * 25, s = 0.3 + R() * 1.2; put(g, new THREE.DodecahedronGeometry(1, 0), rock, [Math.cos(a) * d, s * 0.3, Math.sin(a) * d], [R(), R(), R()], [s, s * 0.6, s]); }
    const hill = M({ color: 0x3a1c22, roughness: 1 });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, d = 70 + R() * 30, s = 15 + R() * 20; put(g, new THREE.ConeGeometry(1, 1, 7), hill, [Math.cos(a) * d, s * 0.35, Math.sin(a) * d], [0, R(), 0], [s, s * 0.7, s], false); }
    // Fires
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.9, d = 10.5;
      const p = new THREE.Vector3(Math.cos(a) * d, 0.1, Math.sin(a) * d);
      put(g, new THREE.CylinderGeometry(0.5, 0.7, 0.3, 8), M({ color: 0x2a1a10, roughness: 1, emissive: 0xff4010, emissiveIntensity: 0.4 }), [p.x, 0.15, p.z]);
      this.fires.push({ p, s: 1.3 });
    }
    for (const i of [0, 2]) { const L = new THREE.PointLight(0xff7a30, 6, 14, 1.6); L.position.copy(this.fires[i].p).setY(1.2); g.add(L); this.flickers.push(L); }
    this.dustColor = 0x9a5a3a; this.embers = 0xff8a30; this.ambient = 'embers';
  }

  buildTemple(g, q) {
    this.scene.fog = new THREE.FogExp2(0x0c1430, 0.03);
    this.sky = addSky(g, { top: 0x02040d, mid: 0x1a2a55, bot: 0x0a0c18, sunDir: new THREE.Vector3(0.45, 0.45, -0.75), sunCol: 0xcfe0ff, sunSize: 0.004, stars: 1.2, clouds: 0.35, cloudCol: 0x101a38 });
    g.add(new THREE.HemisphereLight(0x3a5090, 0x1a120c, 0.7));
    this.sun = sunLight(g, 0xa8c0ff, 1.8, new THREE.Vector3(18, 22, -28), q);
    const stone = canvasTex(1024, (c, s) => {
      c.fillStyle = '#6d6458'; c.fillRect(0, 0, s, s);
      const r = seeded(5), n = 8, w = s / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const v = 90 + r() * 40; c.fillStyle = `rgb(${v + 10},${v},${v - 12})`; c.fillRect(i * w + 3, j * w + 3, w - 6, w - 6);
      }
      speckle(c, s, 8000, ['#4d463e', '#8b8273', '#5c544a'], 0.5, 3, 0.5);
      c.strokeStyle = 'rgba(20,16,12,.8)'; c.lineWidth = 6;
      for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * w, 0); c.lineTo(i * w, s); c.stroke(); c.beginPath(); c.moveTo(0, i * w); c.lineTo(s, i * w); c.stroke(); }
    }, 10);
    put(g, new THREE.PlaneGeometry(200, 200), M({ map: stone, roughness: 0.75, color: 0xb0a898 }), [0, 0, 0], [-Math.PI / 2, 0, 0], [1, 1, 1], false);
    // Glowing mandala inlay
    const mand = canvasTex(1024, (c, s) => {
      c.clearRect(0, 0, s, s); c.translate(s / 2, s / 2); c.strokeStyle = '#ffd27a'; c.lineCap = 'round';
      for (const [r, w] of [[490, 6], [470, 2], [380, 4], [250, 3], [120, 4], [60, 2]]) { c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
      for (let k = 0; k < 16; k++) { c.save(); c.rotate((k / 16) * Math.PI * 2); c.lineWidth = 3; c.beginPath(); c.moveTo(0, 120); c.quadraticCurveTo(60, 250, 0, 380); c.quadraticCurveTo(-60, 250, 0, 120); c.stroke(); c.beginPath(); c.moveTo(0, 380); c.quadraticCurveTo(40, 430, 0, 470); c.quadraticCurveTo(-40, 430, 0, 380); c.stroke(); c.restore(); }
      for (let k = 0; k < 8; k++) { c.save(); c.rotate((k / 8) * Math.PI * 2 + 0.2); c.lineWidth = 2; c.beginPath(); c.moveTo(0, 60); c.lineTo(40, 120); c.lineTo(0, 250); c.lineTo(-40, 120); c.closePath(); c.stroke(); c.restore(); }
    }, 1);
    const mm = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), new THREE.MeshBasicMaterial({ map: mand, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(0xffb84a).multiplyScalar(0.9) }));
    mm.rotation.x = -Math.PI / 2; mm.position.y = 0.015; g.add(mm); this.mandala = mm;
    // Pillars + lintels
    const pstone = M({ color: 0x8a7e6c, roughness: 0.8 }), carved = M({ color: 0x6e6252, roughness: 0.85 });
    const N = 12, PR = 11.5;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, x = Math.cos(a) * PR, z = Math.sin(a) * PR;
      put(g, new THREE.BoxGeometry(1.1, 0.5, 1.1), carved, [x, 0.25, z], [0, -a, 0]);
      put(g, new THREE.CylinderGeometry(0.38, 0.42, 4.4, 8), pstone, [x, 2.7, z]);
      for (const y of [1.1, 2.2, 3.4]) put(g, new THREE.TorusGeometry(0.42, 0.07, 6, 8), carved, [x, y, z], [Math.PI / 2, 0, 0]);
      put(g, new THREE.BoxGeometry(1.2, 0.35, 1.2), carved, [x, 5.05, z], [0, -a, 0]);
      const b = ((i + 1) / N) * Math.PI * 2, x2 = Math.cos(b) * PR, z2 = Math.sin(b) * PR;
      const len = Math.hypot(x2 - x, z2 - z);
      put(g, new THREE.BoxGeometry(len + 0.6, 0.5, 0.8), pstone, [(x + x2) / 2, 5.45, (z + z2) / 2], [0, -Math.atan2(z2 - z, x2 - x), 0]);
    }
    // Shikhara tower silhouette
    const tower = new THREE.Group(); tower.position.set(0, 0, -34); g.add(tower);
    const tmat = M({ color: 0x5a5046, roughness: 0.9 });
    put(tower, new THREE.BoxGeometry(16, 4, 12), tmat, [0, 2, 0]);
    for (let i = 0; i < 9; i++) { const s = 11 - i * 1.1; put(tower, new THREE.BoxGeometry(s, 2.2, s), i % 2 ? tmat : pstone, [0, 5 + i * 2.1, 0], [0, (i % 2) * 0.12, 0]); }
    put(tower, new THREE.TorusGeometry(1.4, 0.55, 8, 16), pstone, [0, 24.4, 0], [Math.PI / 2, 0, 0]);
    put(tower, new THREE.ConeGeometry(0.5, 1.8, 10), M({ color: 0xd4a23a, metalness: 1, roughness: 0.3, emissive: 0x402000 }), [0, 25.9, 0]);
    // Lamp stands with warm light
    const lampPos = [[-6.5, -9.5], [6.5, -9.5], [-9.5, 6], [9.5, 6]];
    lampPos.forEach(([x, z], i) => {
      put(g, new THREE.CylinderGeometry(0.15, 0.3, 2.2, 8), carved, [x, 1.1, z]);
      put(g, new THREE.CylinderGeometry(0.45, 0.2, 0.2, 10), M({ color: 0xc9962e, metalness: 1, roughness: 0.35 }), [x, 2.25, z]);
      this.fires.push({ p: new THREE.Vector3(x, 2.35, z), s: 0.55 });
      if (i < (q.shadows ? 4 : 2)) { const L = new THREE.PointLight(0xffa040, 7, 12, 1.7); L.position.set(x, 2.8, z); g.add(L); this.flickers.push(L); }
    });
    // Small diyas around the mandala
    const diya = new THREE.SphereGeometry(0.05, 6, 4), dm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(4) });
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const m = new THREE.Mesh(diya, dm); m.position.set(Math.cos(a) * 9.2, 0.08, Math.sin(a) * 9.2); g.add(m); }
    this.dustColor = 0x8a8070; this.embers = 0xc8ff7a; this.ambient = 'fireflies';
  }

  buildGhats(g, q) {
    this.scene.fog = new THREE.FogExp2(0x2a3644, 0.032);
    this.sky = addSky(g, { top: 0x18222e, mid: 0x4a5866, bot: 0x1a2028, sunDir: new THREE.Vector3(0.2, 0.3, -1), sunCol: 0x8090a0, sunSize: 0.0, clouds: 0.95, cloudCol: 0x2a323c });
    this.hemi = new THREE.HemisphereLight(0x8aa0b8, 0x1a1a1a, 0.9); g.add(this.hemi);
    this.sun = sunLight(g, 0xb8c8dc, 1.4, new THREE.Vector3(10, 25, 18), q);
    const wet = canvasTex(1024, (c, s) => {
      c.fillStyle = '#4a4440'; c.fillRect(0, 0, s, s);
      const r = seeded(9);
      for (let j = 0; j < 10; j++) { let x = 0; while (x < s) { const w = 60 + r() * 120; const v = 55 + r() * 30; c.fillStyle = `rgb(${v + 8},${v + 2},${v - 4})`; c.fillRect(x + 2, j * (s / 10) + 2, w - 4, s / 10 - 4); x += w; } }
      speckle(c, s, 5000, ['#2e2a26', '#6a625a'], 0.5, 3, 0.5);
    }, 9);
    const rough = canvasTex(512, (c, s) => { c.fillStyle = '#9a9a9a'; c.fillRect(0, 0, s, s); speckle(c, s, 900, ['#5a5a5a', '#707070', '#c0c0c0'], 3, 16, 0.6); }, 9, false);
    put(g, new THREE.PlaneGeometry(60, 26), M({ map: wet, roughnessMap: rough, roughness: 0.7, metalness: 0.05, color: 0xa0a0a0 }), [0, 0, 2], [-Math.PI / 2, 0, 0], [1, 1, 1], false);
    // Steps down to the river (behind the fighters, -Z side)
    const sm = M({ color: 0x5a524a, roughness: 0.5, metalness: 0.1 });
    for (let i = 0; i < 10; i++) put(g, new THREE.BoxGeometry(60, 0.35, 1.2), sm, [0, -0.17 - i * 0.35, -11.6 - i * 1.2]);
    // River
    const water = new THREE.Mesh(new THREE.PlaneGeometry(240, 120, 1, 1), new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, fogColor: { value: new THREE.Color(0x2a3644) } }, fog: false,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float uT; uniform vec3 fogColor; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){ vec2 p=vW.xz*0.6; float r=sin(p.x*2.0+uT*1.3)*sin(p.y*3.0-uT*0.9)+sin((p.x+p.y)*5.0+uT*2.0)*0.4;
          vec3 c=mix(vec3(0.05,0.08,0.1), vec3(0.18,0.24,0.3), 0.5+0.25*r);
          float d=length(vW.xz-vec2(0.0,-20.0)); c+=vec3(1.0,0.55,0.2)*0.05*smoothstep(0.6,1.0,sin(vW.x*1.7+r))*smoothstep(40.0,10.0,d);
          float f=1.0-exp(-pow(length(vW.xz)*0.032,2.0)); gl_FragColor=vec4(mix(c,fogColor,f),1.0); }`,
    }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, -3.6, -60); g.add(water); this.water = water;
    // Chhatri pavilions on the ghat edges
    const pm = M({ color: 0x8a7a68, roughness: 0.7 }), dome = M({ color: 0x9a8a76, roughness: 0.6 });
    for (const x of [-13, 13]) {
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(g, new THREE.CylinderGeometry(0.14, 0.16, 3, 8), pm, [x + dx * 1.2, 1.5, -8 + dz * 1.2]);
      put(g, new THREE.BoxGeometry(3.2, 0.3, 3.2), pm, [x, 3.15, -8]);
      put(g, new THREE.SphereGeometry(1.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), dome, [x, 3.3, -8]);
      put(g, new THREE.ConeGeometry(0.15, 0.6, 8), M({ color: 0xd4a23a, metalness: 1, roughness: 0.3 }), [x, 4.9, -8]);
    }
    // Back wall / city silhouette
    const wall = M({ color: 0x3a3632, roughness: 0.9 });
    const R = seeded(21);
    for (let i = 0; i < 14; i++) { const w = 3 + R() * 5, h = 4 + R() * 9; put(g, new THREE.BoxGeometry(w, h, 4), wall, [-30 + i * 4.6, h / 2, 16 + R() * 4]); }
    // Bells and lamps on posts
    const lp = [[-8, -9], [8, -9], [0, 12]];
    lp.forEach(([x, z], i) => {
      put(g, new THREE.CylinderGeometry(0.08, 0.1, 2.6, 6), M({ color: 0x2a2018 }), [x, 1.3, z]);
      put(g, new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(3) }), [x, 2.7, z], [0, 0, 0], [1, 1, 1], false);
      const L = new THREE.PointLight(0xff9a40, 6, 12, 1.6); L.position.set(x, 2.8, z); g.add(L); this.flickers.push(L);
    });
    // Floating diyas on the river
    this.diyas = [];
    const dg = new THREE.SphereGeometry(0.08, 6, 4), dmat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(4) });
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(dg, dmat); m.position.set(rand(-40, 40), -3.5, rand(-60, -25)); g.add(m); this.diyas.push(m); }
    // Rain streaks
    const n = q.shadows ? 2200 : 1100; const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = rand(-20, 20), y = rand(0, 18), z = rand(-16, 16); pos.set([x, y, z, x + 0.03, y + 0.45, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaabbd0, transparent: true, opacity: 0.35, depthWrite: false }));
    this.rain.frustumCulled = false; g.add(this.rain);
    this.dustColor = 0x5a6470; this.embers = 0xffffff; this.ambient = 'rain'; this.lightning = 4;
  }

  update(dt, fx, cam) {
    this.t += dt;
    if (this.sky) { this.sky.material.uniforms.uT.value = this.t; if (cam) this.sky.position.copy(cam.position); }
    for (const c of this.cloths) waveCloth(c, this.t);
    for (const f of this.fires) if (Math.random() < 0.9) fx.fire(f.p, f.s);
    for (const L of this.flickers) L.intensity = (L.userData.base ??= L.intensity) * (0.82 + Math.random() * 0.25);
    if (this.mandala) this.mandala.material.opacity = 0.45 + Math.sin(this.t * 1.3) * 0.12;
    if (this.water) this.water.material.uniforms.uT.value = this.t;
    if (this.diyas) this.diyas.forEach((d, i) => { d.position.x += dt * 0.3; if (d.position.x > 40) d.position.x = -40; d.position.y = -3.5 + Math.sin(this.t * 2 + i) * 0.04; });
    if (this.ambient === 'embers' && Math.random() < 0.5) {
      fx.add.emit(rand(-12, 12), 0.2, rand(-12, 12), rand(-0.3, 0.3), rand(0.5, 1.4), rand(-0.3, 0.3), rand(0.04, 0.09), 2, 0.7, 0.2, 1, rand(2, 4), -0.05, 0.2);
    } else if (this.ambient === 'fireflies' && Math.random() < 0.15) {
      fx.add.emit(rand(-11, 11), rand(0.3, 3), rand(-11, 11), rand(-0.3, 0.3), rand(-0.1, 0.2), rand(-0.3, 0.3), rand(0.05, 0.1), 0.9, 1.6, 0.4, 1, rand(2, 5), 0, 0.1);
    } else if (this.ambient === 'rain') {
      const p = this.rain.geometry.attributes.position, a = p.array;
      for (let i = 0; i < a.length; i += 6) {
        a[i + 1] -= 22 * dt; a[i + 4] -= 22 * dt; a[i] -= 1.2 * dt; a[i + 3] -= 1.2 * dt;
        if (a[i + 1] < 0) { const y = 18 + Math.random() * 2; a[i + 1] = y; a[i + 4] = y + 0.45; a[i] += 1.2 * 0.8; a[i + 3] = a[i] + 0.03; }
      }
      p.needsUpdate = true;
      if (Math.random() < 0.6) fx.smoke.emit(rand(-10, 10), 0.03, rand(-10, 10), 0, 0.3, 0, 0.12, 0.7, 0.75, 0.8, 0.35, 0.25, 0, 0, 1.5);
      this.lightning -= dt;
      const fl = this.sky.material.uniforms.flash;
      if (this.lightning < 0) { this.lightning = rand(5, 12); this.bolt = 0.35; setTimeout(() => this.audio?.play('boom', 1), 300 + Math.random() * 700); }
      if (this.bolt > 0) { this.bolt -= dt; const k = Math.max(0, this.bolt) / 0.35 * (Math.random() < 0.6 ? 1 : 0.3); fl.value = k * 0.7; this.hemi.intensity = 0.9 + k * 4; } else { fl.value = 0; this.hemi.intensity = 0.9; }
    }
  }
}
