// All audio is synthesised with Web Audio: impacts, whooshes, a gong, and a
// procedural drone + tabla/dhol score that intensifies during fights.
export class AudioEngine {
  constructor() { this.ctx = null; this.musicVol = 0.6; this.sfxVol = 0.85; this.mode = 'off'; this.step = 0; }

  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx;
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.comp);
    this.mus = c.createGain(); this.mus.gain.value = this.musicVol * 0.55; this.mus.connect(this.comp);
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.6, 2.2);
    this.verbOut = c.createGain(); this.verbOut.gain.value = 0.32; this.verb.connect(this.verbOut); this.verbOut.connect(this.comp);
    const n = c.sampleRate * 2; this.noise = c.createBuffer(1, n, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.timer = setInterval(() => this.schedule(), 60);
    this.nextT = c.currentTime + 0.1;
  }
  setVolumes(m, s) {
    this.musicVol = m; this.sfxVol = s;
    if (this.ctx) { this.mus.gain.value = m * 0.55; this.sfx.gain.value = s; }
  }
  impulse(sec, decay) {
    const c = this.ctx, len = c.sampleRate * sec, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  get t() { return this.ctx ? this.ctx.currentTime : 0; }
  ok() { return this.ctx && this.ctx.state === 'running'; }

  env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  noiseHit(t, { freq = 1200, q = 0.8, type = 'bandpass', vol = 0.5, a = 0.002, dec = 0.12, out, rate = 1, sweep }) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + a + dec);
    const g = c.createGain(); this.env(g, t, a, vol, dec);
    s.connect(f); f.connect(g); g.connect(out || this.sfx);
    s.start(t, Math.random() * 1.5); s.stop(t + a + dec + 0.05);
    return g;
  }
  tone(t, { f = 220, f2, type = 'sine', vol = 0.4, a = 0.003, dec = 0.3, out, detune = 0 }) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + dec);
    const g = c.createGain(); this.env(g, t, a, vol, dec);
    o.connect(g); g.connect(out || this.sfx); o.start(t); o.stop(t + a + dec + 0.05);
    return g;
  }

  // ---- SFX ----
  play(name, power = 1) {
    if (!this.ok()) return;
    const t = this.t, p = power;
    switch (name) {
      case 'swish': this.noiseHit(t, { freq: 900 + Math.random() * 600, sweep: 3500, q: 1.2, vol: 0.16, a: 0.02, dec: 0.12 }); break;
      case 'heavy': this.noiseHit(t, { freq: 400, sweep: 1800, q: 1, vol: 0.24, a: 0.05, dec: 0.2 }); break;
      case 'wind': this.noiseHit(t, { freq: 300, sweep: 2400, q: 2, vol: 0.3, a: 0.08, dec: 0.45 }); break;
      case 'bow': this.tone(t, { f: 180, f2: 90, type: 'triangle', vol: 0.25, dec: 0.12 }); this.noiseHit(t, { freq: 3000, q: 3, vol: 0.12, dec: 0.08 }); break;
      case 'charge': this.tone(t, { f: 120, f2: 520, type: 'sawtooth', vol: 0.08, a: 0.25, dec: 0.15 }); break;
      case 'zap': this.tone(t, { f: 1400, f2: 120, type: 'sawtooth', vol: 0.12, dec: 0.25 }); this.noiseHit(t, { freq: 5000, q: 1, vol: 0.12, dec: 0.15 }); break;
      case 'hit': {
        const v = 0.35 + p * 0.15;
        this.tone(t, { f: 150 - p * 20, f2: 40, vol: v, dec: 0.12 + p * 0.06 });
        this.noiseHit(t, { freq: 1800 - p * 300, q: 0.7, vol: v * 0.9, dec: 0.06 + p * 0.03 });
        if (p >= 2) { const g = this.noiseHit(t, { freq: 600, type: 'lowpass', q: 0.5, vol: 0.4, dec: 0.3 }); g.connect(this.verb); }
        break;
      }
      case 'block':
        this.tone(t, { f: 1250 + Math.random() * 200, type: 'square', vol: 0.06, dec: 0.18 }).connect(this.verb);
        this.tone(t, { f: 2600, type: 'sine', vol: 0.08, dec: 0.25 });
        this.noiseHit(t, { freq: 4000, q: 2, vol: 0.18, dec: 0.05 });
        break;
      case 'parry':
        for (const f of [880, 1320, 1760]) this.tone(t, { f, vol: 0.12, dec: 0.8 }).connect(this.verb);
        this.noiseHit(t, { freq: 6000, q: 1, vol: 0.2, dec: 0.08 });
        break;
      case 'guardBreak':
        this.tone(t, { f: 300, f2: 60, type: 'sawtooth', vol: 0.2, dec: 0.4 }).connect(this.verb);
        this.noiseHit(t, { freq: 2000, q: 0.5, vol: 0.4, dec: 0.2 });
        break;
      case 'boom': {
        this.tone(t, { f: 90, f2: 28, vol: 0.7, dec: 0.9 });
        const g = this.noiseHit(t, { freq: 900, sweep: 80, type: 'lowpass', q: 0.4, vol: 0.6, a: 0.005, dec: 0.9 }); g.connect(this.verb);
        break;
      }
      case 'land': this.tone(t, { f: 90, f2: 45, vol: 0.2, dec: 0.1 }); this.noiseHit(t, { freq: 500, type: 'lowpass', vol: 0.15, dec: 0.08 }); break;
      case 'dodge': this.noiseHit(t, { freq: 1800, sweep: 600, q: 0.8, vol: 0.14, a: 0.01, dec: 0.16 }); break;
      case 'jump': this.noiseHit(t, { freq: 700, sweep: 1500, q: 1, vol: 0.08, a: 0.01, dec: 0.1 }); break;
      case 'teleport': this.tone(t, { f: 200, f2: 1600, type: 'sine', vol: 0.15, a: 0.01, dec: 0.18 }).connect(this.verb); break;
      case 'super':
        this.tone(t, { f: 55, f2: 110, type: 'sawtooth', vol: 0.25, a: 0.3, dec: 0.6 });
        for (const f of [440, 660, 880]) this.tone(t + 0.1, { f, vol: 0.06, a: 0.2, dec: 1.0 }).connect(this.verb);
        this.noiseHit(t, { freq: 200, sweep: 6000, q: 1, vol: 0.25, a: 0.6, dec: 0.2 });
        break;
      case 'gong': {
        const parts = [[110, 0.5], [229, 0.3], [347, 0.2], [512, 0.12], [690, 0.08]];
        for (const [f, v] of parts) this.tone(t, { f: f * (0.99 + Math.random() * 0.02), vol: v * 0.6, a: 0.005, dec: 3.2 }).connect(this.verb);
        this.noiseHit(t, { freq: 300, type: 'lowpass', vol: 0.3, dec: 0.2 });
        break;
      }
      case 'ko':
        this.play('boom');
        this.tone(t, { f: 220, f2: 55, type: 'sawtooth', vol: 0.18, dec: 1.4 }).connect(this.verb);
        break;
      case 'ui': this.tone(t, { f: 660, type: 'triangle', vol: 0.08, dec: 0.08 }); break;
      case 'uiBig': this.tone(t, { f: 440, type: 'triangle', vol: 0.1, dec: 0.15 }); this.tone(t + 0.06, { f: 880, type: 'triangle', vol: 0.08, dec: 0.25 }); break;
    }
  }

  // ---- Music ----
  setMusic(mode) { this.mode = mode; }
  schedule() {
    if (!this.ok()) return;
    const c = this.ctx;
    const bpm = this.mode === 'fight' ? 112 : 84;
    const stepDur = 60 / bpm / 4;
    if (this.nextT < c.currentTime - 0.5) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.25) {
      this.musicStep(this.nextT, this.step, stepDur);
      this.nextT += stepDur; this.step++;
    }
  }
  musicStep(t, s, sd) {
    if (this.mode === 'off') return;
    const fight = this.mode === 'fight';
    const sa = 130.81; // C3 tonic
    const bar = s % 16;
    // Tanpura-like drone: Pa, Sa, Sa, Sa(low) plucked across each bar.
    if (bar % 4 === 0) {
      const seq = [sa * 1.5, sa * 2, sa * 2, sa];
      const f = seq[(bar / 4) | 0];
      const g = this.tone(t, { f, type: 'sawtooth', vol: 0.035, a: 0.02, dec: sd * 7, out: this.mus });
      const g2 = this.tone(t, { f: f * 1.003, type: 'triangle', vol: 0.03, a: 0.02, dec: sd * 7, out: this.mus });
      g.connect(this.verb); g2.connect(this.verb);
    }
    // Tabla theka (teentaal-inspired). dha = bass + treble, na = treble, ge = bass.
    const pat = fight ? 'D.dDN.D.D.dDN.TN' : 'D..NN.D.D..NT.N.';
    const ch = pat[bar];
    const dayan = (v) => this.tone(t, { f: sa * 4 * (1 + Math.random() * 0.01), f2: sa * 3.9, vol: v, dec: 0.12, out: this.mus });
    const bayan = (v) => this.tone(t, { f: 110, f2: 62, vol: v, dec: 0.25, out: this.mus });
    if (ch === 'D') { dayan(0.12); bayan(0.22); }
    else if (ch === 'd') bayan(0.16);
    else if (ch === 'N') dayan(0.1);
    else if (ch === 'T') this.noiseHit(t, { freq: 3500, q: 3, vol: 0.09, dec: 0.04, out: this.mus });
    if (fight) {
      // Dhol pulse and a low bass for drive.
      if (bar % 4 === 0) this.tone(t, { f: 65, f2: 40, vol: 0.32, dec: 0.22, out: this.mus });
      if (bar % 8 === 6) this.noiseHit(t, { freq: 1200, q: 0.6, vol: 0.12, dec: 0.08, out: this.mus });
      if (bar === 0 || bar === 10) this.tone(t, { f: sa / 2, type: 'sawtooth', vol: 0.05, a: 0.01, dec: sd * 5, out: this.mus });
    }
    // Shehnai-ish melody: random walk on a Bhairavi-flavoured scale, sparse.
    const scale = [1, 16 / 15, 6 / 5, 4 / 3, 3 / 2, 8 / 5, 9 / 5, 2];
    if ((fight ? s % 2 === 0 : s % 4 === 0) && Math.random() < (fight ? 0.45 : 0.35)) {
      this.mel = Math.max(0, Math.min(7, (this.mel ?? 4) + Math.floor(Math.random() * 3) - 1));
      const f = sa * 2 * scale[this.mel];
      const c = this.ctx, o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), fl = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = f; lfo.frequency.value = 5.5; lg.gain.value = f * 0.012;
      lfo.connect(lg); lg.connect(o.frequency);
      fl.type = 'bandpass'; fl.frequency.value = f * 2.5; fl.Q.value = 1.4;
      const d = sd * (fight ? 2 : 3.5);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(fl); fl.connect(g); g.connect(this.mus); g.connect(this.verb);
      o.start(t); lfo.start(t); o.stop(t + d + 0.05); lfo.stop(t + d + 0.05);
    }
  }
}
