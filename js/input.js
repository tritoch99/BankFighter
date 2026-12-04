// Keyboard + gamepad input. Each player reads from one or more "maps".
const KEYMAPS = {
  p1: { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
        punch: ['KeyF'], kick: ['KeyG'], special: ['KeyH'] },
  p2: { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
        punch: ['Numpad1', 'Comma', 'KeyJ'], kick: ['Numpad2', 'Period', 'KeyK'], special: ['Numpad3', 'Slash', 'KeyL'] },
};

const Input = {
  held: new Set(),
  pressed: new Set(),   // keys pressed since last logic frame
  typed: [],            // e.key values since last logic frame (for typing names)
  padPrev: [{}, {}],
  padNow: [{}, {}],

  init() {
    window.addEventListener('keydown', e => {
      SFX.init();
      if (!e.repeat) this.pressed.add(e.code);
      if (!e.repeat || e.key === 'Backspace') this.typed.push(e.key);
      this.held.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
    window.addEventListener('mousedown', () => SFX.init());
  },

  pollPads() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let n = 0;
    for (const p of pads) {
      if (!p || n > 1) continue;
      const b = i => p.buttons[i] && p.buttons[i].pressed;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      this.padPrev[n] = this.padNow[n];
      this.padNow[n] = {
        left: b(14) || ax < -0.5, right: b(15) || ax > 0.5,
        up: b(12) || ay < -0.5, down: b(13) || ay > 0.5,
        punch: b(2) || b(4), kick: b(0) || b(5), special: b(1) || b(3) || b(7),
        start: b(9),
      };
      n++;
    }
  },

  // Read a player's input. maps: array of keymap names; pad: gamepad index or -1
  read(maps, pad = -1) {
    const r = { left: false, right: false, up: false, down: false, punch: false, kick: false, special: false };
    for (const m of maps) {
      const km = KEYMAPS[m];
      for (const k of ['left', 'right', 'up', 'down']) if (km[k].some(c => this.held.has(c))) r[k] = true;
      for (const k of ['punch', 'kick', 'special']) if (km[k].some(c => this.pressed.has(c))) r[k] = true;
    }
    if (pad >= 0 && this.padNow[pad]) {
      const now = this.padNow[pad], prev = this.padPrev[pad] || {};
      for (const k of ['left', 'right', 'up', 'down']) if (now[k]) r[k] = true;
      for (const k of ['punch', 'kick', 'special']) if (now[k] && !prev[k]) r[k] = true;
    }
    return r;
  },

  // Menu helpers
  anyPressed(codes) { return codes.some(c => this.pressed.has(c)); },
  padPressed(i, k) { return this.padNow[i] && this.padNow[i][k] && !(this.padPrev[i] || {})[k]; },
  menu(which) {
    // which: 'p1' | 'p2' | 'any'
    const maps = which === 'any' ? ['p1', 'p2'] : [which];
    const pads = which === 'p1' ? [0] : which === 'p2' ? [1] : [0, 1];
    const out = { up: false, down: false, left: false, right: false, ok: false, back: false };
    for (const m of maps) {
      const km = KEYMAPS[m];
      for (const k of ['up', 'down', 'left', 'right']) if (this.anyPressed(km[k])) out[k] = true;
      if (this.anyPressed(km.punch) || this.anyPressed(km.kick)) out.ok = true;
    }
    if (which !== 'p2' && this.anyPressed(['Enter', 'Space'])) out.ok = true;
    if (which === 'p2' && this.anyPressed(['NumpadEnter'])) out.ok = true;
    if (this.anyPressed(['Escape', 'Backspace'])) out.back = true;
    for (const i of pads) {
      for (const k of ['up', 'down', 'left', 'right']) if (this.padPressed(i, k)) out[k] = true;
      if (this.padPressed(i, 'punch') || this.padPressed(i, 'kick') || this.padPressed(i, 'start')) out.ok = true;
      if (this.padPressed(i, 'special')) out.back = true;
    }
    return out;
  },

  endFrame() { this.pressed.clear(); this.typed.length = 0; },
};
