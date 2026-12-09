'use strict';
/* Śrubka – klawiatura i pad.
   held     – akcje trzymane teraz,
   pressed  – akcje wciśnięte od poprzedniego kroku symulacji.
   Zdarzenia klawiatury przychodzą w dowolnej chwili, a symulacja liczy się stałymi krokami,
   więc wciśnięcia zbieramy w buforze i oddajemy na początku najbliższego kroku (beginStep). */

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  Space: 'jump', KeyZ: 'jump',
  KeyX: 'fire', KeyJ: 'fire', ControlLeft: 'fire', ControlRight: 'fire',
  KeyC: 'jet', KeyK: 'jet', ShiftLeft: 'jet', ShiftRight: 'jet',
  Enter: 'start', NumpadEnter: 'start', Escape: 'pause', KeyP: 'pause',
  KeyM: 'mute', KeyF: 'fullscreen', KeyQ: 'quit', Backspace: 'back',
};
const PREVENT = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Backspace']);

const Input = {
  keys: new Set(), held: new Set(), buf: new Set(), pressed: new Set(),
  pad: new Set(),
  text: [], textMode: false,

  init() {
    addEventListener('keydown', e => {
      Sfx.unlock();
      if (this.textMode) {
        if (e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Escape') this.text.push(e.key);
        else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) this.text.push(e.key);
        if (e.key === 'Backspace' || e.key === ' ') e.preventDefault();
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
      }
      const a = KEYMAP[e.code];
      if (!a) return;
      if (PREVENT.has(e.code)) e.preventDefault();
      if (!e.repeat) this.buf.add(a);
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('pointerdown', () => Sfx.unlock());
  },

  beginStep() {
    this.held.clear();
    for (const k of this.keys) this.held.add(KEYMAP[k]);
    this.pollPad();
    for (const a of this.pad) this.held.add(a);
    const p = this.pressed;
    this.pressed = this.buf;
    this.buf = p; this.buf.clear();
  },

  // Gamepad API: standardowy układ przycisków (A skok, X strzał, B/RT plecak, Start pauza)
  padPrev: new Set(),
  pollPad() {
    this.pad.clear();
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const b = i => gp.buttons[i] && gp.buttons[i].pressed;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (b(14) || ax < -0.4) this.pad.add('left');
      if (b(15) || ax > 0.4) this.pad.add('right');
      if (b(12) || ay < -0.5) this.pad.add('up');
      if (b(13) || ay > 0.5) this.pad.add('down');
      if (b(0)) { this.pad.add('jump'); this.pad.add('start'); }
      if (b(2)) this.pad.add('fire');
      if (b(1) || b(7) || b(5)) this.pad.add('jet');
      if (b(9)) this.pad.add('pause');
    }
    for (const a of this.pad) if (!this.padPrev.has(a)) this.buf.add(a);
    this.padPrev = new Set(this.pad);
  },

  down(a) { return this.held.has(a); },
  hit(a) { return this.pressed.has(a); },
  any(...as) { return as.some(a => this.pressed.has(a)); },

  player() {
    return {
      left: this.down('left'), right: this.down('right'), up: this.down('up'), down: this.down('down'),
      jump: this.down('jump'), jumpPressed: this.hit('jump'), upPressed: this.hit('up'),
      fire: this.down('fire'), jet: this.down('jet'),
    };
  },
};
