import * as THREE from 'three';
import { ROSTER, ARENAS, byId } from './data.js';

// Local Wi-Fi multiplayer.
//
// Transport: on Android the app exposes window.YoddhaNet (Java): a TCP socket between
// two phones on the same network plus UDP broadcast so phones find each other. For
// development on the web, ?lan=test uses a BroadcastChannel between two browser tabs.
//
// Netcode: deterministic lockstep with a small input delay. Both phones run the same
// fixed-step simulation; each frame needs both players' inputs, which are sent a few
// frames ahead so a LAN round trip never stalls the game. Every second both sides
// compare a checksum of the fight; if they ever disagree the host sends a full state
// snapshot that both apply on an agreed frame.

const PROTO = 2;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ------------------------------------------------------------------ transports
class AndroidTransport {
  constructor() { this.api = window.YoddhaNet; this.kind = 'android'; }
  get available() { return !!this.api; }
  host() { return this.api.host(); }
  discover(on) { this.api.discover(!!on); }
  join(ip) { this.api.join(String(ip)); }
  send(obj) { this.api.send(JSON.stringify(obj)); }
  close() { this.api.close(); }
  localIp() { return this.api.localIp(); }
}

// Two tabs of the same browser talk over a BroadcastChannel (testing only).
class LoopTransport {
  constructor() {
    this.kind = 'loop'; this.id = Math.random().toString(36).slice(2, 8);
    this.ch = new BroadcastChannel('yoddha-lan'); this.peer = null; this.role = null;
    this.ch.onmessage = (e) => this.recv(e.data);
  }
  get available() { return true; }
  emit(type, data) { window.__net?.on(type, data); }
  recv(d) {
    if (d.to && d.to !== this.id) return;
    if (d.k === 'beacon' && this.scanning && !this.peer) this.emit('found', { ip: d.from, name: d.name });
    else if (d.k === 'join' && this.role === 'host' && !this.peer) { this.peer = d.from; this.ch.postMessage({ k: 'accept', from: this.id, to: d.from }); this.emit('connected', { ip: d.from }); }
    else if (d.k === 'accept' && this.role === 'client') { this.peer = d.from; this.emit('connected', { ip: d.from }); }
    else if (d.k === 'msg' && d.from === this.peer) this.emit('msg', d.m);
    else if (d.k === 'close' && d.from === this.peer) { this.peer = null; this.emit('closed', {}); }
  }
  host() {
    this.role = 'host';
    clearInterval(this.bt);
    this.bt = setInterval(() => { if (!this.peer) this.ch.postMessage({ k: 'beacon', from: this.id, name: window.__net?.name || 'Host' }); }, 500);
    return this.id;
  }
  discover(on) { this.scanning = on; }
  join(ip) { this.role = 'client'; this.ch.postMessage({ k: 'join', from: this.id, to: ip }); }
  send(obj) { if (this.peer) this.ch.postMessage({ k: 'msg', from: this.id, to: this.peer, m: JSON.stringify(obj) }); }
  close() { if (this.peer) this.ch.postMessage({ k: 'close', from: this.id, to: this.peer }); this.peer = null; this.role = null; clearInterval(this.bt); }
  localIp() { return this.id; }
}

// ------------------------------------------------------------------ helpers
export function makeRng(seed) {
  let s = seed >>> 0;
  const rng = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.get = () => s; rng.set = (v) => { s = v >>> 0; };
  return rng;
}

const BTNS = ['light', 'heavy', 'block', 'dodge', 'jump', 'special', 'ult'];
export function packInput(I) {
  let b = 0; BTNS.forEach((k, i) => { if (I[k]) b |= 1 << i; });
  return [Math.round(THREE.MathUtils.clamp(I.mx || 0, -1, 1) * 127), Math.round(THREE.MathUtils.clamp(I.mz || 0, -1, 1) * 127), b];
}
export function unpackInput(q, I) {
  I.mx = q[0] / 127; I.mz = q[1] / 127;
  BTNS.forEach((k, i) => { I[k] = !!(q[2] & (1 << i)); });
  return I;
}

// --- state snapshot (for resync) and checksum
const F_SKIP = new Set(['g', 'def', 'opts', 'model', 'poses', 'cur', 'tmp', 'moves', 'trail', 'clones', 'move', 'idx', 'accent', 'boss', 'maxHp', 'radius', 'time', 'gait', 'flash', 'comboShow', 'ultPose']);
function ser(v, fighters) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;
  if (v.isVector3) return { v3: [v.x, v.y, v.z] };
  const fi = fighters.indexOf(v); if (fi >= 0) return { fref: fi };
  if (Array.isArray(v)) return undefined;
  const o = {};
  for (const k in v) { const x = v[k]; if (x === null || typeof x !== 'object') o[k] = x; else if (x.isVector3) o[k] = { v3: [x.x, x.y, x.z] }; }
  return { obj: o };
}
function deser(v, fighters, cur) {
  if (v === null || typeof v !== 'object') return v;
  if (v.v3) return cur && cur.isVector3 ? cur.set(...v.v3) : new THREE.Vector3(...v.v3);
  if ('fref' in v) return fighters[v.fref];
  if (v.obj) { const o = cur && typeof cur === 'object' && !cur.isVector3 ? cur : {}; for (const k in v.obj) { const x = v.obj[k]; o[k] = x && x.v3 ? new THREE.Vector3(...x.v3) : x; } return o; }
  return v;
}
export function snapshot(m) {
  const fs = m.fighters;
  const fighters = fs.map((f) => {
    const o = {};
    for (const k of Object.keys(f)) { if (F_SKIP.has(k)) continue; const s = ser(f[k], fs); if (s !== undefined) o[k] = s; }
    o.moveId = f.move ? f.moveId : null;
    return o;
  });
  const projectiles = m.projectiles.filter((p) => !p.dead).map((p) => {
    const o = { owner: p.owner.idx, spec: p.spec, pos: [p.pos.x, p.pos.y, p.pos.z], vel: [p.vel.x, p.vel.y, p.vel.z], prim: {} };
    for (const k of Object.keys(p)) { const x = p[k]; if (x === null || ['number', 'boolean', 'string'].includes(typeof x)) o.prim[k] = x; }
    return o;
  });
  return {
    fighters, projectiles, rng: m.rng.get(),
    match: { frame: m.frame, state: m.state, stateT: m.stateT, timer: m.timer, round: m.round, freeze: m.freeze, freezeOwner: m.freezeOwner ? m.freezeOwner.idx : -1 },
  };
}
export function applySnapshot(m, s) {
  const fs = m.fighters;
  s.fighters.forEach((o, i) => {
    const f = fs[i];
    for (const k in o) { if (k === 'moveId') continue; f[k] = deser(o[k], fs, f[k]); }
    f.move = o.moveId ? f.moves[o.moveId] : null; f.moveId = o.moveId;
  });
  m.projectiles.forEach((p) => p.kill(false)); m.projectiles.length = 0;
  for (const o of s.projectiles) {
    m.addProjectile(fs[o.owner], o.spec, new THREE.Vector3(...o.pos), new THREE.Vector3(...o.vel));
    const p = m.projectiles[m.projectiles.length - 1];
    if (p) Object.assign(p, o.prim);
  }
  Object.assign(m, { frame: s.match.frame, state: s.match.state, stateT: s.match.stateT, timer: s.match.timer, round: s.match.round, freeze: s.match.freeze });
  m.freezeOwner = s.match.freezeOwner >= 0 ? fs[s.match.freezeOwner] : null;
  m.rng.set(s.rng);
}
export function checksum(m) {
  let h = 2166136261 >>> 0;
  const mix = (n) => { h ^= (n | 0); h = Math.imul(h, 16777619) >>> 0; };
  const str = (t) => { for (let i = 0; i < t.length; i++) mix(t.charCodeAt(i)); };
  for (const f of m.fighters) {
    mix(Math.round(f.pos.x * 1000)); mix(Math.round(f.pos.y * 1000)); mix(Math.round(f.pos.z * 1000));
    mix(Math.round(f.hp * 100)); mix(Math.round(f.energy * 10)); mix(Math.round(f.ult * 10)); mix(Math.round(f.guard * 10));
    str(f.state); mix(f.mf || 0); mix(f.wins);
  }
  mix(m.projectiles.length); mix(m.timer); mix(m.round); mix(m.rng.get());
  return h;
}

// ------------------------------------------------------------------ session
export class Net {
  constructor(game) {
    this.g = game;
    const test = /[?&]lan=test/.test(location.search);
    this.t = window.YoddhaNet ? new AndroidTransport() : test ? new LoopTransport() : null;
    this.name = (game.save.settings.netName || (window.YoddhaNet?.deviceName?.() || 'Warrior')).slice(0, 16);
    this.state = 'idle'; // idle | hosting | joining | room | match
    this.role = null; this.found = new Map();
    this.pick = { id: game.save.settings.netPick || 'dhanurdhar', skin: 0 };
    this.rival = null; this.ready = false; this.rivalReady = false; this.arena = 'temple';
    this.delay = 3;
    window.__net = this;
  }
  get supported() { return !!this.t; }
  get active() { return this.state === 'match'; }

  // Events from the transport.
  on(type, data) {
    try {
      if (type === 'found') { if (this.found.get(data.ip) !== data.name) { this.found.set(data.ip, data.name); this.renderList(); } }
      else if (type === 'connected') this.connected(data);
      else if (type === 'msg') { const arr = Array.isArray(data) ? data : [data]; for (const s of arr) this.msg(typeof s === 'string' ? JSON.parse(s) : s); }
      else if (type === 'closed') this.peerLost('Your rival left the battle.');
      else if (type === 'error') this.status(data.message || 'Connection failed', true);
      else if (type === 'hosting') this.status(`Waiting for a rival… Your address: ${data.ip}`);
    } catch (e) { console.error(e); }
  }
  send(o) { this.t?.send(o); }

  // ---------- lobby
  open() {
    this.g.show('online');
    $('#olNo').hidden = this.supported; $('#olStart').hidden = !this.supported; $('#olRoom').hidden = true;
    $('#olName').value = this.name;
    if (!this.supported) return;
    this.found.clear(); this.renderList();
    this.t.discover(true);
    this.status('Both phones must be on the same Wi-Fi network (or one phone\'s hotspot).');
    if (this.t.kind === 'android') $('#olMyIp').textContent = 'This phone: ' + (this.t.localIp() || 'no Wi-Fi');
  }
  setName(v) { this.name = (v || 'Warrior').slice(0, 16); this.g.save.settings.netName = this.name; this.g.persist(); }
  hostGame() {
    this.leave(true);
    this.role = 'host'; this.state = 'hosting';
    const ip = this.t.host();
    this.status(`Waiting for a rival to join… Your address: ${ip}`);
    this.showRoom();
  }
  joinGame(ip) {
    if (!ip) return;
    this.leave(true);
    this.role = 'client'; this.state = 'joining';
    this.status('Connecting…');
    this.t.discover(false);
    this.t.join(ip);
  }
  connected() {
    this.state = 'room'; this.t.discover(false);
    this.rival = null; this.ready = false; this.rivalReady = false;
    this.send({ t: 'hello', v: PROTO, name: this.name, pick: this.pick });
    this.pingT0 = performance.now(); this.send({ t: 'ping', at: this.pingT0 });
    this.showRoom();
    this.status('Connected! Choose your warrior and press Ready.');
    this.g.audio.play('uiBig');
  }
  leave(silent) {
    if (this.t && this.state !== 'idle') { this.send({ t: 'leave' }); this.t.close(); }
    this.state = 'idle'; this.role = null; this.rival = null; this.ready = this.rivalReady = false;
    if (!silent) this.g.toMenu();
  }
  peerLost(text) {
    const wasMatch = this.state === 'match';
    this.state = 'idle'; this.t?.close(); this.rival = null;
    if (wasMatch || this.g.match?.cfg.online) { this.g.endMatchCleanup(); }
    this.g.toast(text);
    this.open();
  }
  status(t, err) { const s = $('#olStatus'); if (s) { s.textContent = t; s.style.color = err ? '#ff8a7a' : ''; } }
  renderList() {
    const el = $('#olList'); if (!el) return;
    if (!this.found.size) { el.innerHTML = '<p class="note">Looking for battles on this Wi-Fi…</p>'; return; }
    el.innerHTML = [...this.found].map(([ip, name]) => `<button class="btn olJoin" data-ip="${esc(ip)}">Join ${esc(name)}</button>`).join('');
    el.querySelectorAll('.olJoin').forEach((b) => (b.onclick = () => this.joinGame(b.dataset.ip)));
  }
  showRoom() {
    $('#olStart').hidden = true; $('#olRoom').hidden = false;
    const picks = $('#olPicks');
    picks.innerHTML = ROSTER.map((d) => `<button class="olPick" data-id="${d.id}" style="--c:#${d.colors.accent.toString(16).padStart(6, '0')}">${esc(d.name)}<small>${esc(d.archetype.split(' ')[0])}</small></button>`).join('');
    picks.querySelectorAll('.olPick').forEach((b) => (b.onclick = () => { if (this.ready) return; this.pick = { id: b.dataset.id, skin: 0 }; this.g.save.settings.netPick = b.dataset.id; this.g.persist(); this.send({ t: 'pick', pick: this.pick }); this.g.audio.play('ui'); this.renderRoom(); }));
    $('#olArena').innerHTML = ARENAS.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
    $('#olArena').value = this.arena;
    this.renderRoom();
  }
  renderRoom() {
    const host = this.role === 'host';
    document.querySelectorAll('.olPick').forEach((b) => b.classList.toggle('on', b.dataset.id === this.pick.id));
    const def = byId(this.pick.id);
    $('#olSkin').textContent = 'Colours: ' + (def.skins[this.pick.skin]?.label || 'Classic');
    $('#olArena').disabled = !host || this.ready;
    $('#olRival').innerHTML = this.rival ? `<b>${esc(this.rival.name)}</b> picked <b>${esc(byId(this.rival.pick.id)?.name || '?')}</b> ${this.rivalReady ? '<span class="olOk">READY</span>' : '<span class="note">choosing…</span>'}` : '<span class="note">No rival yet</span>';
    const rb = $('#olReady');
    rb.disabled = !this.rival; rb.textContent = this.ready ? 'Cancel ready' : 'Ready!';
    rb.classList.toggle('main', !this.ready);
  }
  cycleSkin() {
    if (this.ready) return;
    const def = byId(this.pick.id); const m = this.g.masteryOf ? this.g.masteryOf(def.id) : 99;
    const ok = def.skins.map((s, i) => i).filter((i) => !def.skins[i].unlock || def.skins[i].unlock <= m);
    this.pick.skin = ok[(ok.indexOf(this.pick.skin) + 1) % ok.length];
    this.send({ t: 'pick', pick: this.pick }); this.renderRoom();
  }
  toggleReady() {
    if (!this.rival) return;
    this.ready = !this.ready; this.send({ t: 'ready', on: this.ready, pick: this.pick });
    this.g.audio.play(this.ready ? 'uiBig' : 'ui');
    this.renderRoom(); this.maybeStart();
  }
  setArena(id) { this.arena = id; this.send({ t: 'arena', id }); }
  maybeStart() {
    if (this.role !== 'host' || !this.ready || !this.rivalReady || this.state !== 'room') return;
    const rtt = this.rtt || 30;
    const delay = Math.max(2, Math.min(8, Math.ceil(rtt / 2 / 16.7) + 2));
    const s = this.g.save.settings;
    const cfg = { t: 'start', seed: (Math.random() * 2 ** 31) | 0, arena: this.arena, rounds: s.rounds || 2, time: s.time || 60, delay, picks: [this.pick, this.rival.pick], names: [this.name, this.rival.name] };
    this.send(cfg); this.begin(cfg);
  }

  // ---------- messages
  msg(o) {
    switch (o.t) {
      case 'hello':
        if (o.v !== PROTO) { this.status('Your rival has a different game version. Update both phones.', true); return; }
        this.rival = { name: o.name, pick: o.pick }; this.renderRoom(); break;
      case 'ping': this.send({ t: 'pong', at: o.at }); break;
      case 'pong': this.rtt = performance.now() - o.at; break;
      case 'pick': if (this.rival) { this.rival.pick = o.pick; this.renderRoom(); } break;
      case 'ready': if (this.rival) { this.rivalReady = o.on; if (o.pick) this.rival.pick = o.pick; this.renderRoom(); this.maybeStart(); } break;
      case 'arena': this.arena = o.id; if ($('#olArena')) $('#olArena').value = o.id; break;
      case 'start': if (this.role === 'client') this.begin(o); break;
      case 'i': this.inputs[this.remoteIdx].set(o.f, o.q); break;
      case 'ck': this.onChecksum(o); break;
      case 'rs': this.resyncAt = o.f; break;
      case 'snap': this.pendingSnap = o; break;
      case 'rematch': this.rivalRematch = true; this.maybeRematch(); break;
      case 'room': this.backToRoom(true); break;
      case 'leave': this.peerLost('Your rival left the battle.'); break;
    }
  }

  // ---------- match
  begin(cfg) {
    this.state = 'match'; this.ready = this.rivalReady = false; this.rivalRematch = this.wantRematch = false;
    this.localIdx = this.role === 'host' ? 0 : 1; this.remoteIdx = 1 - this.localIdx;
    this.delay = cfg.delay || 3;
    this.inputs = [new Map(), new Map()];
    for (let f = 1; f <= this.delay; f++) { this.inputs[0].set(f, [0, 0, 0]); this.inputs[1].set(f, [0, 0, 0]); }
    this.nextLocal = this.delay + 1;
    this.checks = new Map(); this.remoteChecks = new Map(); this.acc = 0; this.resyncAt = null; this.pendingSnap = null; this.stallT = 0; this.desyncs = 0;
    const [a, b] = cfg.picks;
    this.g.startMatch({
      mode: 'online', online: true, seed: cfg.seed, arena: cfg.arena, rounds: cfg.rounds, time: cfg.time, names: cfg.names,
      p1: { def: byId(a.id), skin: a.skin || 0, ctrl: { type: 'net', idx: 0 } },
      p2: { def: byId(b.id), skin: b.skin || 0, ctrl: { type: 'net', idx: 1 } },
    });
  }
  // Called by the game loop instead of stepping the match directly.
  pump(sdt) {
    const m = this.g.match; if (!m) return 0;
    this.acc = Math.min((this.acc || 0) + sdt, 6 / 60);
    let n = 0;
    while (this.acc >= 1 / 60 && n < 5) {
      const F = m.frame + 1;
      // Sample and send our own input for frame F + delay.
      while (this.nextLocal <= F + this.delay) {
        const q = packInput(this.g.sampleLocal(m.fighters[this.localIdx]));
        this.inputs[this.localIdx].set(this.nextLocal, q);
        this.send({ t: 'i', f: this.nextLocal, q });
        this.nextLocal++;
      }
      if (this.resyncAt != null && m.frame === this.resyncAt && this.role === 'client') {
        if (!this.pendingSnap) break; // wait for the host's snapshot
        applySnapshot(m, this.pendingSnap.s); this.pendingSnap = null; this.resyncAt = null;
      }
      if (!this.inputs[this.remoteIdx].has(F)) break; // waiting for rival's input
      m.step();
      this.inputs[0].delete(F - 240); this.inputs[1].delete(F - 240);
      this.afterStep(m);
      this.acc -= 1 / 60; n++;
    }
    if (n === 0 && this.acc >= 1 / 60) this.stallT += sdt; else this.stallT = 0;
    $('#netWait').classList.toggle('show', this.stallT > 0.6);
    if (this.stallT > 12) this.peerLost('Connection to your rival was lost.');
    return n;
  }
  afterStep(m) {
    const F = m.frame;
    if (this.resyncAt === F) {
      if (this.role === 'host') { this.send({ t: 'snap', f: F, s: snapshot(m) }); this.resyncAt = null; }
    }
    if (F % 60 === 0) {
      const h = checksum(m);
      if (this.role === 'client') this.send({ t: 'ck', f: F, h });
      else { this.checks.set(F, h); this.checkPending(); for (const k of this.checks.keys()) if (k < F - 600) this.checks.delete(k); }
    }
  }
  onChecksum(o) {
    if (this.role !== 'host') return;
    (this.remoteChecks ||= new Map()).set(o.f, o.h);
    this.checkPending();
  }
  checkPending() {
    if (!this.remoteChecks) return;
    for (const [f, h] of this.remoteChecks) {
      if (!this.checks.has(f)) continue;
      this.remoteChecks.delete(f);
      if (this.checks.get(f) !== h && this.resyncAt == null) {
        // Agree on a frame a little ahead and send the host's state at that frame.
        this.desyncs++;
        this.resyncAt = this.g.match.frame + this.delay + 20;
        this.send({ t: 'rs', f: this.resyncAt });
        console.warn('Desync at frame', f, '- resyncing at', this.resyncAt);
      }
    }
  }
  requestRematch() {
    this.wantRematch = true; this.send({ t: 'rematch' });
    this.maybeRematch();
  }
  maybeRematch() {
    if (this.wantRematch && this.rivalRematch) {
      this.state = 'room'; this.ready = true; this.rivalReady = true;
      if (this.role === 'host') this.maybeStart();
    } else if (this.wantRematch) $('#rStatus') && ($('#rStatus').textContent = 'Waiting for your rival…');
    else if (this.rivalRematch) $('#rStatus') && ($('#rStatus').textContent = 'Your rival wants a rematch!');
  }
  backToRoom(fromPeer) {
    if (!fromPeer) this.send({ t: 'room' });
    this.g.overlay('results', false);
    this.g.endMatchCleanup();
    this.state = 'room'; this.ready = this.rivalReady = false;
    this.g.show('online'); $('#olNo').hidden = true; $('#olStart').hidden = true; this.showRoom();
    this.status('Choose your warrior and press Ready.');
  }
}
