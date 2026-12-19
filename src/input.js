// Keyboard (two players), on-screen touch controls and gamepads.
// Each player state: x (screen right), y (screen up / into the scene) and buttons.
const ACTIONS = ['light', 'heavy', 'block', 'dodge', 'jump', 'special', 'ult'];
export const KEYMAP = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], light: ['KeyJ'], heavy: ['KeyK'], block: ['KeyL'], dodge: ['ShiftLeft'], jump: ['Space'], special: ['KeyU'], ult: ['KeyI'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], light: ['Numpad1', 'Comma'], heavy: ['Numpad2', 'Period'], block: ['Numpad3', 'Slash'], dodge: ['Numpad0', 'ShiftRight'], jump: ['Numpad5', 'Enter'], special: ['Numpad4', 'Semicolon'], ult: ['Numpad6', 'Quote'] },
];
// When only one human is playing, they can also use the arrow keys.
const SOLO_EXTRA = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] };

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { x: 0, y: 0 }; this.touchBtn = {};
    this.solo = true;
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Quote', 'Slash'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code); this.lastDevice = 'keys';
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.touchBtn = {}; this.touch.x = this.touch.y = 0; });
  }
  any(codes) { return codes && codes.some((c) => this.keys.has(c)); }

  read(player) {
    const s = { x: 0, y: 0 };
    const map = KEYMAP[player];
    const extra = this.solo && player === 0 ? SOLO_EXTRA : {};
    const k = (n) => this.any(map[n]) || this.any(extra[n]);
    s.x = (k('right') ? 1 : 0) - (k('left') ? 1 : 0);
    s.y = (k('up') ? 1 : 0) - (k('down') ? 1 : 0);
    for (const a of ACTIONS) s[a] = k(a);
    if (player === 0) {
      if (Math.abs(this.touch.x) + Math.abs(this.touch.y) > 0.01) { s.x = this.touch.x; s.y = this.touch.y; }
      for (const a of ACTIONS) s[a] = s[a] || !!this.touchBtn[a];
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[player];
    if (pad && pad.connected) {
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      if (Math.abs(ax) > 0.2) s.x = ax; if (Math.abs(ay) > 0.2) s.y = -ay;
      const B = (i) => pad.buttons[i] && pad.buttons[i].pressed;
      if (B(14)) s.x = -1; if (B(15)) s.x = 1; if (B(12)) s.y = 1; if (B(13)) s.y = -1;
      s.light = s.light || B(2); s.heavy = s.heavy || B(3); s.jump = s.jump || B(0); s.dodge = s.dodge || B(1);
      s.block = s.block || B(4) || B(6); s.special = s.special || B(5); s.ult = s.ult || B(7);
      if (B(9)) this.padPause = true;
    }
    return s;
  }

  // On-screen controls: floating joystick on the left half, buttons on the right.
  bindTouch(root, stickEl, knobEl) {
    let id = null, ox = 0, oy = 0;
    const R = 55;
    const zone = root.querySelector('.stick-zone');
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return; id = e.pointerId; ox = e.clientX; oy = e.clientY;
      zone.setPointerCapture(id);
      stickEl.style.left = ox + 'px'; stickEl.style.top = oy + 'px'; stickEl.classList.add('on');
      this.lastDevice = 'touch'; e.preventDefault();
    });
    const move = (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / R, ny = -dy / R;
      this.touch.x = Math.abs(nx) > 0.22 ? nx : 0; this.touch.y = Math.abs(ny) > 0.35 ? ny : 0;
    };
    const end = (e) => {
      if (e.pointerId !== id) return; id = null; this.touch.x = this.touch.y = 0;
      knobEl.style.transform = ''; stickEl.classList.remove('on');
    };
    zone.addEventListener('pointermove', move); zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    root.querySelectorAll('[data-act]').forEach((b) => {
      const a = b.dataset.act;
      const down = (e) => { e.preventDefault(); this.touchBtn[a] = true; b.classList.add('down'); this.lastDevice = 'touch'; if (navigator.vibrate) try { navigator.vibrate(8); } catch (_) {} };
      const up = (e) => { e.preventDefault(); this.touchBtn[a] = false; b.classList.remove('down'); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
    });
  }
}
