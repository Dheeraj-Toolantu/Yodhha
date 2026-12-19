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
      haze: { value: o.haze || 0 }, stars: { value: o.stars || 0 }, clouds: { value: o.clouds || 0 }, cloudCol: { value: new THREE.Color(o.cloudCol || 0x000000) }, uT: { value: 0 }, flash: { value: 0 },
    },
    vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z=gl_Position.w*0.9999; }',
    fragmentShader: `
      uniform vec3 top, mid, bot, sunDir, sunCol, cloudCol; uniform float sunSize, stars, clouds, uT, flash, haze; varying vec3 vD;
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
        if(haze>0.0){ // glowing horizon band, brightest toward the sun
          float hb=exp(-abs(y)*9.0); col += sunCol*hb*haze*(0.25+0.75*pow(sd,4.0))*0.55; }
        if(clouds>0.0 && y>-0.05){ vec2 uv=vD.xz/(y+0.25)*1.4 + vec2(uT*0.01,0.0); float f=fbm(uv); float c=smoothstep(0.45,0.85,f);
          float rim=smoothstep(0.5,0.75,f)-smoothstep(0.75,0.95,f); // sun-lit cloud edges
          vec3 cc=cloudCol + sunCol*pow(sd,3.0)*0.4 + sunCol*rim*haze*(0.35+pow(sd,2.0))*0.8;
          col=mix(col, cc, c*clouds*smoothstep(-0.05,0.25,y)); }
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

function lathe(points, seg = 20, folds = 0, amp = 0) {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  if (folds) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 + Math.sin(Math.atan2(z, x) * folds) * amp; p.setX(i, x * k); p.setZ(i, z * k); }
    g.computeVertexNormals();
  }
  return g;
}
// ---------------------------------------------------------------- textures for the battlefield
// Height map (0..1 per pixel) to a tangent-space normal map canvas.
function normalFromHeight(h, s, strength = 2) {
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), img = g.createImageData(s, s), d = img.data;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const l = h[y * s + ((x - 1 + s) % s)], r = h[y * s + ((x + 1) % s)];
    const u = h[((y - 1 + s) % s) * s + x], b = h[((y + 1) % s) * s + x];
    let nx = (l - r) * strength, ny = (u - b) * strength, nz = 1;
    const k = 1 / Math.hypot(nx, ny, nz); nx *= k; ny *= k; nz *= k;
    const i = (y * s + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
function toTex(canvas, repeat, srgb) {
  const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Tileable value noise (for texture detail).
function tileNoise(s, cells, seed) {
  const r = seeded(seed), grid = new Float32Array(cells * cells); for (let i = 0; i < grid.length; i++) grid[i] = r();
  return (x, y) => {
    const fx = (x / s) * cells, fy = (y / s) * cells, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const a = grid[(iy % cells) * cells + (ix % cells)], b = grid[(iy % cells) * cells + ((ix + 1) % cells)];
    const c = grid[((iy + 1) % cells) * cells + (ix % cells)], d = grid[((iy + 1) % cells) * cells + ((ix + 1) % cells)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
// Dry cracked earth: Voronoi plates with dark cracks, curled plate edges, fine grit.
// Returns albedo, normal and roughness textures (all tileable).
function crackedEarth(s, repeat) {
  const h = new Float32Array(s * s), col = new Uint8ClampedArray(s * s * 4);
  const layers = [{ n: 9, w: 0.03, seed: 3, k: 1 }, { n: 23, w: 0.026, seed: 8, k: 0.5 }];
  const crack = new Float32Array(s * s), plate = new Float32Array(s * s), edge = new Float32Array(s * s);
  for (const L of layers) {
    const r = seeded(L.seed), pts = [];
    for (let j = 0; j < L.n; j++) for (let i = 0; i < L.n; i++) pts.push([(i + 0.15 + r() * 0.7) / L.n, (j + 0.15 + r() * 0.7) / L.n, r()]);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const u = x / s, v = y / s, ci = Math.floor(u * L.n), cj = Math.floor(v * L.n);
      let f1 = 9, f2 = 9, id = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = (ci + di + L.n) % L.n, jj = (cj + dj + L.n) % L.n, p = pts[jj * L.n + ii];
        let dx = p[0] - u, dy = p[1] - v; if (dx > 0.5) dx -= 1; if (dx < -0.5) dx += 1; if (dy > 0.5) dy -= 1; if (dy < -0.5) dy += 1;
        const d = Math.hypot(dx, dy) * L.n;
        if (d < f1) { f2 = f1; f1 = d; id = p[2]; } else if (d < f2) f2 = d;
      }
      const e = f2 - f1, i = y * s + x;
      const c = 1 - Math.min(1, e / (L.w * L.n / 9 * 2.2));
      crack[i] = Math.max(crack[i], Math.pow(Math.max(0, c), 3) * L.k);
      if (L.k === 1) { plate[i] = id; edge[i] = Math.min(1, e * 2.2); }
    }
  }
  const nz = tileNoise(s, 16, 5), nz2 = tileNoise(s, 64, 6), nz3 = tileNoise(s, 6, 17), nzc = tileNoise(s, 40, 19), rr = seeded(13);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = y * s + x, n = nz(x, y), n2 = nz2(x, y), grit = rr();
    // Cracks fade in and out along their length; dusty drifts bury them in patches.
    const drift = THREE.MathUtils.smoothstep(nz3(x, y), 0.5, 0.75);
    crack[i] *= (0.25 + 0.75 * THREE.MathUtils.smoothstep(nzc(x, y), 0.25, 0.6)) * (1 - drift * 0.8);
    const curl = Math.pow(1 - edge[i], 4) * 0.25; // plates curl up at their edges
    h[i] = 0.55 + n * 0.12 + n2 * 0.08 + grit * 0.03 + curl - crack[i] * 0.85;
    const base = 0.86 + plate[i] * 0.12 + (n - 0.5) * 0.3 + (n2 - 0.5) * 0.12 + (grit - 0.5) * 0.08;
    let R = 146 * base, G = 98 * base, B = 66 * base;
    const dust = Math.max(0, n2 - 0.55) * 1.4 + drift * 0.9; R += dust * 38; G += dust * 30; B += dust * 22; // pale dust
    const cr = crack[i]; R = R * (1 - cr * 0.78) + 22 * cr; G = G * (1 - cr * 0.8) + 11 * cr; B = B * (1 - cr * 0.8) + 7 * cr;
    col[i * 4] = R; col[i * 4 + 1] = G; col[i * 4 + 2] = B; col[i * 4 + 3] = 255;
  }
  const mk = (fill) => { const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'); const im = g.createImageData(s, s); fill(im.data); g.putImageData(im, 0, 0); return c; };
  const albedo = mk((d) => d.set(col));
  const rough = mk((d) => { for (let i = 0; i < s * s; i++) { const v = 200 + crack[i] * 40 - edge[i] * 15; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } });
  return { map: toTex(albedo, repeat, true), normalMap: toTex(normalFromHeight(h, s, 4), repeat, false), roughnessMap: toTex(rough, repeat, false) };
}
// Sandstone blocks for forts, temples and ruins.
function sandstone(s, repeat, seed = 4, tone = [168, 104, 66]) {
  const h = new Float32Array(s * s), r = seeded(seed), nz = tileNoise(s, 24, seed + 1), nz2 = tileNoise(s, 96, seed + 2);
  const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'); const im = g.createImageData(s, s), d = im.data;
  const rows = 8, rh = s / rows, offs = [], cols = [];
  for (let j = 0; j < rows; j++) { offs.push(r() * s); const row = []; let x = 0; while (x < s) { const w = s / 4 + r() * s / 3; row.push([x, Math.min(s, x + w), 0.8 + r() * 0.35]); x += w; } cols.push(row); }
  for (let y = 0; y < s; y++) {
    const j = Math.floor(y / rh), yy = y - j * rh, row = cols[j];
    for (let x = 0; x < s; x++) {
      const xs = (x + offs[j]) % s; let blk = row[0], dx = 99;
      for (const b of row) if (xs >= b[0] && xs < b[1]) { blk = b; dx = Math.min(xs - b[0], b[1] - xs); }
      const dy = Math.min(yy, rh - yy), m = Math.min(dx, dy), i = y * s + x;
      const mortar = m < 3 ? 1 : m < 6 ? (6 - m) / 3 : 0;
      const n = nz(x, y), n2 = nz2(x, y), chip = n2 > 0.78 ? (n2 - 0.78) * 3 : 0;
      h[i] = 0.7 - mortar * 0.5 + n * 0.1 + n2 * 0.06 - chip * 0.3 - (m < 10 ? (10 - m) * 0.012 : 0);
      const k = blk[2] * (0.85 + n * 0.3 + (n2 - 0.5) * 0.15) * (1 - mortar * 0.45) * (1 - chip * 0.4);
      d[i * 4] = tone[0] * k; d[i * 4 + 1] = tone[1] * k; d[i * 4 + 2] = tone[2] * k; d[i * 4 + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return { map: toTex(c, repeat, true), normalMap: toTex(normalFromHeight(h, s, 4), repeat, false) };
}
// Breaks up texture tiling over large areas with a world-space tint.
function macroVariation(mat, scale = 0.035, amt = 0.28) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMacroW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMacroW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vMacroW;
      float mh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float mn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(mh(i),mh(i+vec2(1,0)),f.x),mix(mh(i+vec2(0,1)),mh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 q = vMacroW.xz * ${scale.toFixed(4)}; float m = mn(q) * 0.6 + mn(q * 3.1) * 0.3 + mn(q * 9.7) * 0.1;
        diffuseColor.rgb *= mix(1.0 - ${amt.toFixed(3)}, 1.0 + ${amt.toFixed(3)} * 0.6, m); }`);
  };
}
// Footprints, scuffs and scorch marks around the fighting circle (transparent decal).
function scuffDecal(s) {
  const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'); const r = seeded(31);
  g.translate(s / 2, s / 2); const k = s / 22;
  const foot = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(40,18,10,.32)'; g.beginPath(); g.ellipse(0, -k * 0.07, k * 0.075, k * 0.13, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, k * 0.12, k * 0.06, k * 0.07, 0, 0, 7); g.fill(); g.restore(); };
  for (let t = 0; t < 26; t++) { // footprint trails
    let x = (r() - 0.5) * 16 * k, y = (r() - 0.5) * 16 * k, a = r() * 6.28;
    for (let i = 0; i < 6; i++) { const side = i % 2 ? 1 : -1; foot(x + Math.cos(a) * side * k * 0.12, y + Math.sin(a) * side * k * 0.12, a + Math.PI / 2); x += Math.cos(a + Math.PI / 2) * k * 0.55; y += Math.sin(a + Math.PI / 2) * k * 0.55; a += (r() - 0.5) * 0.5; }
  }
  for (let i = 0; i < 18; i++) { // drag / slide marks
    const x = (r() - 0.5) * 15 * k, y = (r() - 0.5) * 15 * k, a = r() * 6.28, l = (0.8 + r() * 1.6) * k;
    g.strokeStyle = 'rgba(50,22,12,.22)'; g.lineWidth = k * (0.08 + r() * 0.12); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * k, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 7; i++) { // scorch and dust patches
    const x = (r() - 0.5) * 14 * k, y = (r() - 0.5) * 14 * k, rad = (0.6 + r() * 1.4) * k;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${r() < 0.5 ? '25,12,8' : '200,150,110'},.35)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function softTex(rgb) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, `rgba(${rgb},.55)`); gr.addColorStop(0.5, `rgba(${rgb},.2)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Irregular boulder: displaced icosphere.
const rockGeos = [];
function rockGeo(i) {
  if (rockGeos[i]) return rockGeos[i];
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, r = seeded(50 + i * 7);
  const seeds = [...Array(5)].map(() => new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize());
  const v = new THREE.Vector3();
  for (let k = 0; k < p.count; k++) {
    v.fromBufferAttribute(p, k); let d = 1;
    for (const s of seeds) d -= Math.max(0, v.dot(s) - 0.55) * 0.6; // flat facets
    d *= 0.9 + (Math.sin(v.x * 7.1 + i) * Math.sin(v.y * 6.3) * Math.sin(v.z * 5.7)) * 0.12;
    v.multiplyScalar(d); p.setXYZ(k, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return (rockGeos[i] = g);
}
// Mountain ridge: a curved strip whose top edge follows layered noise.
function ridge(radius, a0, a1, height, seed, segs = 90) {
  const r = seeded(seed), oct = [...Array(4)].map((_, i) => [r() * 10, 2 ** i * (2 + r())]);
  const pos = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, a = a0 + (a1 - a0) * t;
    let y = 0; oct.forEach(([ph, f], k) => { y += Math.sin(t * f * 6.28 + ph) * (0.5 ** k); });
    y = height * (0.55 + 0.45 * y) * (0.6 + 0.4 * Math.sin(t * Math.PI));
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    pos.push(x, -6, z, x, Math.max(2, y), z);
    if (i) { const b = i * 2; idx.push(b - 2, b, b - 1, b - 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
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
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { for (const k of ['map', 'normalMap', 'roughnessMap']) m[k]?.dispose(); m.dispose(); }); } });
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

  // Agni Rann: an ancient battlefield at sunset. Cracked earth, debris of the battle, burning
  // camps and torches, a sandstone fort, a temple tower and palace ruins, mountain ranges.
  buildRann(g, q) {
    const D = q.detail ?? 1; // 0 low, 1 medium, 2 high
    const T = D >= 2 ? 1024 : 512;
    this.scene.fog = new THREE.FogExp2(0xb08466, 0.0095);
    this.sky = addSky(g, { top: 0x1e1438, mid: 0xff7a34, bot: 0x8a4428, sunDir: new THREE.Vector3(-0.55, 0.055, -0.83), sunCol: 0xffa452, sunSize: 0.0028, clouds: 0.9, cloudCol: 0x5c2a3a, haze: 0.9 });
    this.hemi = new THREE.HemisphereLight(0xb0a4c8, 0x6a4a36, 1.05); g.add(this.hemi);
    this.sun = sunLight(g, 0xffbc80, 3.0, new THREE.Vector3(-20, 15, -30), q); // low sunset key: rims + long shadows
    // Front key from the camera side (fire-lit camp glow) so faces, gold and cloth read clearly.
    const fill = new THREE.DirectionalLight(0xffd6b0, 1.25); fill.position.set(10, 9, 22); g.add(fill);
    const sky = new THREE.DirectionalLight(0x8ea4d8, 0.35); sky.position.set(-12, 10, 16); g.add(sky); // cool counter-light
    this.grade = { contrast: 1.1, sat: 1.04, shadow: 0x18263c, high: 0xffd6a8, tint: 0.13, vignette: 0.34 };

    // --- ground: cracked earth with normal + roughness maps, macro variation, scuff decal
    const earth = crackedEarth(T, 40);
    const gm = M({ ...earth, color: 0xffffff, roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1) });
    macroVariation(gm);
    const gg = new THREE.PlaneGeometry(260, 260, 96, 96); gg.rotateX(-Math.PI / 2);
    { // gentle dunes beyond the arena, flat where people fight
      const p = gg.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z); const k = THREE.MathUtils.smoothstep(d, 22, 60); p.setY(i, k * (Math.sin(x * 0.07) * Math.cos(z * 0.06) * 2.2 + Math.sin(x * 0.19 + z * 0.13) * 0.8)); }
      gg.computeVertexNormals();
    }
    const ground = new THREE.Mesh(gg, gm); ground.receiveShadow = true; g.add(ground);
    const scuff = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshStandardMaterial({ map: scuffDecal(1024), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    scuff.rotation.x = -Math.PI / 2; scuff.position.y = 0.012; scuff.receiveShadow = true; g.add(scuff);
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.62, 8.82, 128), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6a20).multiplyScalar(1.5), transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);

    // --- materials
    const R = seeded(11);
    const ss = sandstone(T / 2, 1, 4), ssDark = sandstone(T / 2, 1, 9, [120, 72, 48]);
    const stoneM = (rep, dark) => { const t = dark ? ssDark : ss; const m = M({ map: t.map.clone(), normalMap: t.normalMap.clone(), roughness: 0.92, color: 0xffffff }); m.map.repeat.set(rep, rep); m.normalMap.repeat.set(rep, rep); m.map.needsUpdate = m.normalMap.needsUpdate = true; return m; };
    const fortM = stoneM(3), ruinM = stoneM(1), darkStone = stoneM(2, true);
    ruinM.map.repeat.set(2, 0.3); ruinM.normalMap.repeat.set(2, 0.3);
    const wood = M({ color: 0x4a2c16, roughness: 0.85 }), charred = M({ color: 0x1c120c, roughness: 1 });
    const gold = M({ color: 0xd8a63a, metalness: 1, roughness: 0.32 }), bronze = M({ color: 0x9a6a34, metalness: 1, roughness: 0.45 });
    const steel = M({ color: 0xb4bac4, metalness: 1, roughness: 0.28 }), rust = M({ color: 0x6a5a50, metalness: 0.8, roughness: 0.6 });
    const rockM = M({ color: 0x6e4430, roughness: 0.95, normalMap: earth.normalMap, normalScale: new THREE.Vector2(0.6, 0.6) });
    const clothCols = [0xe8dcc0, 0xc8641e, 0x8a1c22, 0xd8b060];

    // --- scattered stones (clusters) and broken weapons inside the battlefield
    const nRocks = [60, 140, 220][D];
    for (let i = 0; i < nRocks; i++) {
      const a = R() * Math.PI * 2, d = 9.4 + Math.pow(R(), 0.8) * 30, s = (R() < 0.85 ? 0.06 + R() * 0.25 : 0.4 + R() * 0.9);
      put(g, rockGeo(i % 6), rockM, [Math.cos(a) * d, s * 0.25, Math.sin(a) * d], [R() * 3, R() * 3, R() * 3], [s, s * (0.5 + R() * 0.4), s * (0.8 + R() * 0.4)], s > 0.3);
    }
    const blade = new THREE.BoxGeometry(0.06, 0.9, 0.012), guard = new THREE.BoxGeometry(0.24, 0.035, 0.04), hilt = new THREE.CylinderGeometry(0.018, 0.018, 0.2, 6);
    const shaft = new THREE.CylinderGeometry(0.011, 0.011, 0.75, 5), vane = new THREE.PlaneGeometry(0.035, 0.14), head = new THREE.ConeGeometry(0.02, 0.07, 4);
    const spearShaft = new THREE.CylinderGeometry(0.022, 0.022, 2.2, 6), spearTip = new THREE.ConeGeometry(0.045, 0.28, 4);
    const shieldG = new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), bossG = new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), rimG = new THREE.TorusGeometry(0.42, 0.025, 6, 24);
    const fletch = M({ color: 0xe8e0d0, roughness: 0.9, side: THREE.DoubleSide });
    const nArrows = [25, 60, 90][D];
    for (let i = 0; i < nArrows; i++) { // arrows stuck in the ground
      const a = R() * Math.PI * 2, d = 9.2 + R() * 18;
      const grp = new THREE.Group(); grp.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); grp.rotation.set((R() - 0.5) * 0.9, R() * 6, (R() - 0.5) * 0.9); g.add(grp);
      put(grp, shaft, wood, [0, 0.28, 0]); put(grp, head, steel, [0, -0.06, 0], [Math.PI, 0, 0]);
      for (let k = 0; k < 2; k++) put(grp, vane, fletch, [0, 0.58, 0], [0, k * Math.PI / 2, 0], [1, 1, 1], false);
    }
    for (let i = 0; i < [8, 16, 24][D]; i++) { // swords: planted or lying
      const a = R() * Math.PI * 2, d = 9.6 + R() * 14, planted = R() < 0.6;
      const grp = new THREE.Group(); grp.position.set(Math.cos(a) * d, planted ? 0.3 : 0.02, Math.sin(a) * d);
      grp.rotation.set(planted ? (R() - 0.5) * 0.5 : Math.PI / 2, R() * 6, planted ? (R() - 0.5) * 0.5 : 0); g.add(grp);
      put(grp, blade, R() < 0.4 ? rust : steel, [0, 0, 0]); put(grp, guard, bronze, [0, 0.46, 0]); put(grp, hilt, wood, [0, 0.57, 0]);
    }
    for (let i = 0; i < [6, 12, 18][D]; i++) { // fallen shields
      const a = R() * Math.PI * 2, d = 9.8 + R() * 16;
      const grp = new THREE.Group(); grp.position.set(Math.cos(a) * d, 0.05, Math.sin(a) * d); grp.rotation.set((R() - 0.5) * 0.5 + (R() < 0.3 ? 1.2 : 0), R() * 6, (R() - 0.5) * 0.4); g.add(grp);
      put(grp, shieldG, R() < 0.5 ? wood : bronze, [0, 0, 0]); put(grp, bossG, gold, [0, 0.025, 0]); put(grp, rimG, bronze, [0, 0.02, 0], [Math.PI / 2, 0, 0]);
    }
    for (let i = 0; i < [18, 34, 50][D]; i++) { // spears, some snapped
      const a = R() * Math.PI * 2, d = 10 + R() * 22, broken = R() < 0.35;
      const grp = new THREE.Group(); grp.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); grp.rotation.set((R() - 0.5) * 0.7, 0, (R() - 0.5) * 0.7); g.add(grp);
      put(grp, spearShaft, wood, [0, broken ? 0.5 : 1.0, 0], [0, 0, 0], [1, broken ? 0.45 : 1, 1]); if (!broken) put(grp, spearTip, steel, [0, 2.2, 0]);
    }
    // Broken chariots
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4, d = 12 + R() * 6, x = Math.cos(a) * d, z = Math.sin(a) * d;
      chariotWheel(g, x, z, 1.25 + R() * 0.3, wood, gold).position.y = 0.12;
      chariotWheel(g, x + 1.5, z + 0.6, 0.15, R() < 0.5 ? charred : wood, gold);
      put(g, new THREE.BoxGeometry(1.6, 0.8, 1.1), wood, [x + 0.9, 0.45, z + 0.2], [0.3, R() * 3, 0.35]);
      put(g, new THREE.BoxGeometry(1.7, 0.08, 0.06), gold, [x + 0.9, 0.86, z + 0.2], [0.3, R() * 3, 0.35]);
      put(g, new THREE.BoxGeometry(0.15, 0.15, 3), wood, [x + 0.4, 0.25, z - 1], [0.05, R() * 3, 0]);
    }
    const cols = [0xd8541a, 0x9a1622, 0xe8a42a];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.2, d = 13 + R() * 4; banner(g, cols[i % 3], Math.cos(a) * d, Math.sin(a) * d, 4 + R() * 2, this.cloths); }

    // --- carved stone pillars around the arena (some broken, with fallen drums)
    const drum = lathe([[0.42, 0], [0.38, 0.04], [0.36, 0.5], [0.36, 1.1], [0.38, 1.16], [0.42, 1.2]], 18, 16, 0.04);
    const plinth = new THREE.BoxGeometry(1.15, 0.55, 1.15), cap = new THREE.BoxGeometry(1.0, 0.3, 1.0), bracket = new THREE.BoxGeometry(1.35, 0.18, 0.4);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2, d = 11.2 + (i % 2) * 1.4, x = Math.cos(a) * d, z = Math.sin(a) * d;
      const n = 1 + Math.floor(R() * 4), whole = n >= 4;
      put(g, plinth, darkStone, [x, 0.27, z], [0, a, 0]);
      for (let k = 0; k < n; k++) put(g, drum, ruinM, [x, 0.55 + k * 1.2, z], [0, R() * 3, 0]);
      if (whole) { put(g, cap, darkStone, [x, 0.55 + n * 1.2 + 0.15, z], [0, a, 0]); put(g, bracket, darkStone, [x, 0.55 + n * 1.2 + 0.39, z], [0, a, 0]); }
      else for (let k = 0; k < 4 - n; k++) { const b = R() * 6; put(g, drum, ruinM, [x + Math.cos(b) * (1.2 + k), 0.36, z + Math.sin(b) * (1.2 + k)], [Math.PI / 2, b, 0.1 * R()]); }
    }

    // --- torches on bronze stands along the ring, and burning camps
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8, d = 9.8, x = Math.cos(a) * d, z = Math.sin(a) * d;
      put(g, new THREE.CylinderGeometry(0.05, 0.08, 2.4, 8), wood, [x, 1.2, z]);
      put(g, new THREE.CylinderGeometry(0.2, 0.09, 0.22, 12), bronze, [x, 2.45, z]);
      put(g, new THREE.TorusGeometry(0.2, 0.02, 6, 16), gold, [x, 2.56, z], [Math.PI / 2, 0, 0]);
      this.fires.push({ p: new THREE.Vector3(x, 2.55, z), s: 0.55 });
    }
    const tentCone = new THREE.ConeGeometry(2.0, 2.0, 12, 1, true), tentWall = new THREE.CylinderGeometry(2.0, 2.05, 1.6, 12, 1, true);
    this.smokers = [];
    const burnt = M({ color: 0x4a3426, roughness: 0.95, side: THREE.DoubleSide, emissive: 0x5a1a04, emissiveIntensity: 0.35 }); // scorched, ember-lit canvas
    const camps = [[-0.9, 24], [0.55, 27], [2.3, 22], [3.5, 26], [4.6, 23], [5.6, 28], [-2.0, 30]];
    camps.forEach(([a, d], i) => {
      const x = Math.cos(a) * d, z = Math.sin(a) * d, burning = i % 2 === 0;
      const cm = burning ? burnt : M({ color: clothCols[i % 4], roughness: 0.9, side: THREE.DoubleSide });
      put(g, tentWall, cm, [x, 0.8, z], [0, 0, 0], [1, 1, 1], false); put(g, tentCone, cm, [x, 2.6, z], [0, 0, 0], [1, 1, 1], false);
      put(g, new THREE.CylinderGeometry(0.05, 0.05, 4.2, 6), wood, [x, 2.1, z], [0, 0, 0], [1, 1, 1], false);
      if (burning) { this.fires.push({ p: new THREE.Vector3(x, 1.2, z), s: 2.2 }, { p: new THREE.Vector3(x + 1, 0.3, z + 0.6), s: 1.5 }); this.smokers.push(new THREE.Vector3(x, 3, z)); }
      else put(g, new THREE.ConeGeometry(0.1, 0.4, 6), gold, [x, 4.3, z]);
    });
    // Two warm lights for the nearest fires (lights are costly on phones)
    for (const i of [0, 4]) { const L = new THREE.PointLight(0xff7a30, 7, 15, 1.6); L.position.copy(this.fires[i].p).setY(2.8); g.add(L); this.flickers.push(L); }

    // --- sandstone fort on the horizon: walls, bastions with crenellations, chhatris, gate
    const fort = new THREE.Group(); fort.position.set(4, 0, -62); fort.rotation.y = 0.08; g.add(fort);
    const merlon = new THREE.BoxGeometry(0.8, 0.9, 0.9), tower = lathe([[3.2, 0], [3.0, 2], [2.8, 9], [3.1, 9.4], [3.1, 10.0]], 16);
    const dome = new THREE.SphereGeometry(1.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const x = -40 + i * 16;
      put(fort, tower, fortM, [x, 0, 0], [0, 0, 0], [1, 1, 1], false);
      for (let k = 0; k < 10; k++) { const b = (k / 10) * Math.PI * 2; put(fort, merlon, fortM, [x + Math.cos(b) * 2.9, 10.45, Math.sin(b) * 2.9], [0, -b, 0], [1, 1, 1], false); }
      // chhatri: four pillars and a dome with a gold finial
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(fort, new THREE.CylinderGeometry(0.12, 0.12, 1.8, 6), fortM, [x + dx, 10.9, dz], [0, 0, 0], [1, 1, 1], false);
      put(fort, new THREE.BoxGeometry(2.6, 0.25, 2.6), fortM, [x, 11.9, 0], [0, 0, 0], [1, 1, 1], false);
      put(fort, dome, fortM, [x, 12, 0], [0, 0, 0], [1, 1, 1], false);
      put(fort, new THREE.ConeGeometry(0.15, 0.8, 8), gold, [x, 13.8, 0], [0, 0, 0], [1, 1, 1], false);
      if (i < 5) {
        put(fort, new THREE.BoxGeometry(13, 7.5, 2.2), fortM, [x + 8, 3.75, 0], [0, 0, 0], [1, 1, 1], false);
        for (let k = 0; k < 8; k++) put(fort, merlon, fortM, [x + 2.5 + k * 1.6, 7.95, 0.6], [0, 0, 0], [1, 1, 1], false);
      }
    }
    put(fort, new THREE.BoxGeometry(5, 5.2, 2.6), darkStone, [0, 2.6, 0.3], [0, 0, 0], [1, 1, 1], false); // gate
    put(fort, new THREE.TorusGeometry(1.6, 0.35, 8, 16, Math.PI), gold, [0, 3.2, 1.7], [0, 0, 0], [1, 1, 1], false);
    put(fort, new THREE.BoxGeometry(70, 3, 12), darkStone, [0, -0.5, -4], [0, 0, 0], [1, 1, 1], false); // plinth/hill

    // --- temple shikhara on a rise (left) with a mandapa
    const temple = new THREE.Group(); temple.position.set(-44, 0, -30); temple.rotation.y = 0.6; g.add(temple);
    put(temple, new THREE.BoxGeometry(14, 2.2, 14), darkStone, [0, 1.1, 0], [0, 0, 0], [1, 1, 1], false);
    const shik = lathe([[4.2, 0], [4.1, 3], [3.7, 8], [2.9, 12], [1.9, 15], [1.1, 16.6], [0.0, 17]], 20, 12, 0.07);
    put(temple, shik, fortM, [0, 2.2, -1.5], [0, 0, 0], [1, 1, 1], false);
    for (let k = 0; k < 4; k++) { const b = k * Math.PI / 2 + Math.PI / 4; put(temple, lathe([[1.8, 0], [1.6, 3], [1.1, 6], [0.5, 7.4], [0, 7.6]], 14, 8, 0.07), fortM, [Math.cos(b) * 3.4, 2.2, -1.5 + Math.sin(b) * 3.4], [0, 0, 0], [1, 1, 1], false); }
    put(temple, lathe([[0.9, 0], [1.5, 0.25], [1.5, 0.5], [0.9, 0.75]], 20, 16, 0.12), fortM, [0, 18.9, -1.5], [0, 0, 0], [1, 1, 1], false); // amalaka
    put(temple, new THREE.SphereGeometry(0.42, 12, 10), gold, [0, 20.0, -1.5], [0, 0, 0], [1, 1, 1], false); // kalash
    put(temple, new THREE.ConeGeometry(0.18, 0.9, 8), gold, [0, 20.7, -1.5], [0, 0, 0], [1, 1, 1], false);
    for (let k = 0; k < 6; k++) put(temple, new THREE.CylinderGeometry(0.3, 0.3, 3.6, 8), fortM, [-3 + (k % 3) * 3, 4.0, 4.5 + Math.floor(k / 3) * 2.5], [0, 0, 0], [1, 1, 1], false);
    put(temple, new THREE.BoxGeometry(8, 0.6, 6), fortM, [0, 6.1, 5.7], [0, 0, 0], [1, 1, 1], false);
    put(temple, new THREE.ConeGeometry(4.6, 2.6, 4), fortM, [0, 7.7, 5.7], [0, Math.PI / 4, 0], [1, 1, 0.75], false);

    // --- ruined palace colonnades (right and behind the camera side)
    const ruin = (cx, cz, rot) => {
      const grp = new THREE.Group(); grp.position.set(cx, 0, cz); grp.rotation.y = rot; g.add(grp); grp.userData.noShadow = true;
      put(grp, new THREE.BoxGeometry(18, 0.8, 7), darkStone, [0, 0.4, 0]);
      for (let k = 0; k < 7; k++) for (const zz of [-2.4, 2.4]) {
        const h = R() < 0.35 ? 1 + R() * 2.5 : 5.2;
        put(grp, new THREE.CylinderGeometry(0.42, 0.46, h, 12), ruinM, [-7.5 + k * 2.5, 0.8 + h / 2, zz]);
        if (h > 5) put(grp, cap, darkStone, [-7.5 + k * 2.5, 6.15, zz]);
      }
      put(grp, new THREE.BoxGeometry(8, 0.7, 1.1), darkStone, [-5, 6.6, 2.4]); put(grp, new THREE.BoxGeometry(5.2, 0.7, 1.1), darkStone, [3.8, 6.6, -2.4], [0, 0, 0.06]);
      put(grp, new THREE.TorusGeometry(1.25, 0.32, 8, 16, Math.PI), ruinM, [1.25, 6.3, 2.4]);
      for (let k = 0; k < 5; k++) put(grp, rockGeo(k), ruinM, [(R() - 0.5) * 16, 0.4, 4 + R() * 3], [R(), R(), R()], [0.6 + R(), 0.4, 0.6 + R()]);
      return grp;
    };
    ruin(30, -18, -0.7); ruin(-30, 20, 2.4); ruin(26, 26, 3.9);
    g.traverse((o) => { if (o.isMesh && (o.parent?.userData.noShadow || o.position.length() > 24 && o.parent === g)) o.castShadow = false; });

    // --- mountain ranges, hazier with distance (fog does the atmospheric perspective)
    const mtn = [[110, 26, 0x5a2c30], [150, 40, 0x4a2434], [205, 60, 0x3c2038]];
    mtn.forEach(([rad, h, c], k) => { const m = new THREE.MeshLambertMaterial({ color: c }); put(g, ridge(rad, 0, Math.PI * 2, h, 70 + k), m, [0, 0, 0], [0, k * 0.7, 0], [1, 1, 1], false).castShadow = false; });

    // --- drifting dust banks (soft sprites lit by the sunset)
    this.dustBanks = [];
    const dt = softTex('255,190,140');
    for (let i = 0; i < [8, 18, 28][D]; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dt, color: 0xe09a68, transparent: true, depthWrite: false, opacity: 0.12 + R() * 0.12, fog: true }));
      const a = R() * Math.PI * 2, d = 9 + R() * 34, s = 6 + R() * 12;
      sp.position.set(Math.cos(a) * d, 0.6 + R() * 2.4, Math.sin(a) * d); sp.scale.set(s * 1.8, s * 0.55, 1);
      sp.userData.keep = true; sp.userData.v = 0.3 + R() * 0.6; sp.renderOrder = 3; g.add(sp); this.dustBanks.push(sp);
    }
    // God rays: faint additive shafts from the low sun
    const rayT = softTex('255,200,140');
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 80), new THREE.MeshBasicMaterial({ map: rayT, color: 0xffa060, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      m.position.set(-26 + i * 7, 18, -40 - i * 3); m.rotation.set(0, 0.5, 1.15 + i * 0.05); m.userData.keep = true; g.add(m);
    }
    this.dustColor = 0xa86a44; this.embers = 0xff8a30; this.ambient = 'embers';
  }

  buildTemple(g, q) {
    this.scene.fog = new THREE.FogExp2(0x0c1430, 0.03);
    this.grade = { contrast: 1.1, sat: 1.04, shadow: 0x0a1a3a, high: 0xffdcae, tint: 0.14, vignette: 0.38 };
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
    this.grade = { contrast: 1.08, sat: 0.96, shadow: 0x162838, high: 0xdfe8f2, tint: 0.12, vignette: 0.36 };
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
    if (this.dustBanks) for (const d of this.dustBanks) { d.position.x += d.userData.v * dt; if (d.position.x > 45) d.position.x = -45; }
    if (this.smokers) for (const p of this.smokers) if (Math.random() < 0.35) fx.smoke.emit(p.x + rand(-0.6, 0.6), p.y, p.z + rand(-0.6, 0.6), rand(0.1, 0.4), rand(1.2, 2.0), rand(-0.2, 0.2), rand(1.4, 2.2), 0.14, 0.11, 0.1, 0.42, rand(5, 8), -0.05, 0.05, 2.6);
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
      if (this.lightning < 0) { this.lightning = rand(5, 12); this.bolt = 0.35; setTimeout(() => this.audio?.thunder(), 300 + Math.random() * 700); }
      if (this.bolt > 0) { this.bolt -= dt; const k = Math.max(0, this.bolt) / 0.35 * (Math.random() < 0.6 ? 1 : 0.3); fl.value = k * 0.7; this.hemi.intensity = 0.9 + k * 4; } else { fl.value = 0; this.hemi.intensity = 0.9; }
    }
  }
}
