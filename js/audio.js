'use strict';
/* Śrubka – dźwięk. Wszystkie efekty są syntezowane na bieżąco przez Web Audio:
   oscylator (fala prostokątna jak w głośniczku PC) z obwiednią głośności i zmianą częstotliwości,
   do tego szum przez filtr dolnoprzepustowy (wybuchy, plecak odrzutowy).
   Przeglądarka pozwala włączyć dźwięk dopiero po geście użytkownika – stąd Sfx.unlock(). */

const Sfx = {
  ctx: null, master: null, noiseBuf: null, jet: null,
  muted: false,

  // Wołane z obsługi klawiszy, więc nie może rzucić wyjątku: bez dźwięku gra działa dalej.
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.22;
        this.master.connect(ctx.destination);
        const n = ctx.sampleRate;
        this.noiseBuf = ctx.createBuffer(1, n, n);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        this.ctx = ctx;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) { /* np. przeglądarka bez Web Audio albo odmowa w ramce */ }
  },

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.22, this.ctx.currentTime, 0.02);   // ctx jest ustawiany jako ostatni
  },

  get ready() { return this.ctx && this.ctx.state === 'running'; },

  tone(freq, dur, { type = 'square', slide = 0, vol = 0.4, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },

  noise(dur, { vol = 0.5, freq = 3000, slide = 150, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = this.noiseBuf;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  },

  seq(notes, step, opt = {}) {
    notes.forEach((n, i) => { if (n) this.tone(n, step * 0.9, Object.assign({}, opt, { delay: (opt.delay || 0) + i * step })); });
  },

  // ciągły syk plecaka odrzutowego
  jetOn() {
    if (this.jet) return;
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = this.noiseBuf; src.loop = true;
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
    g.gain.setValueAtTime(0, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(0.35, this.ctx.currentTime + 0.05);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    this.jet = { src, g };
  },
  jetOff() {
    if (!this.jet) return;
    const { src, g } = this.jet, t = this.ctx.currentTime;
    g.gain.setTargetAtTime(0, t, 0.03);
    src.stop(t + 0.2);
    this.jet = null;
  },

  play(name) {
    if (!this.ready) return;
    switch (name) {
      case 'jump': this.tone(320, 0.12, { slide: 640, vol: 0.25 }); break;
      case 'land': this.tone(110, 0.05, { type: 'triangle', vol: 0.35 }); break;
      case 'nut': this.tone(880, 0.05, { vol: 0.2 }); this.tone(1320, 0.06, { vol: 0.2, delay: 0.05 }); break;
      case 'crystal': this.seq([988, 1319], 0.05, { vol: 0.25 }); break;
      case 'chip': this.seq([784, 988, 1175], 0.045, { vol: 0.25 }); break;
      case 'gear': this.seq([523, 659, 784, 1047, 1319], 0.04, { vol: 0.25 }); break;
      case 'key': this.seq([523, 659, 784, 1047], 0.07, { vol: 0.3 }); break;
      case 'door': this.tone(110, 0.45, { type: 'sawtooth', slide: 330, vol: 0.2 }); break;
      case 'powerup': this.seq([392, 523, 659, 784, 1047, 1319], 0.05, { vol: 0.25 }); break;
      case 'fuel': this.tone(300, 0.15, { type: 'triangle', slide: 900, vol: 0.4 }); break;
      case 'life': this.seq([523, 784, 1047, 1568, 2093], 0.06, { vol: 0.25 }); break;
      case 'shoot': this.tone(1500, 0.09, { slide: 250, vol: 0.18 }); break;
      case 'eshoot': this.tone(500, 0.1, { type: 'sawtooth', slide: 150, vol: 0.12 }); break;
      case 'hit': this.tone(220, 0.05, { vol: 0.3 }); this.noise(0.05, { vol: 0.3 }); break;
      case 'explode': this.noise(0.4, { vol: 0.6, freq: 3500, slide: 80 }); break;
      case 'death':
        this.tone(700, 0.8, { type: 'sawtooth', slide: 50, vol: 0.25 });
        this.noise(0.6, { vol: 0.5, freq: 2500, slide: 60 });
        break;
      case 'checkpoint': this.seq([659, 988, 1319], 0.08, { vol: 0.25 }); break;
      // strażnik (boss)
      case 'roar':
        this.tone(90, 0.9, { type: 'sawtooth', slide: 45, vol: 0.35 });
        this.tone(135, 0.9, { type: 'square', slide: 60, vol: 0.12 });
        this.noise(0.8, { vol: 0.3, freq: 900, slide: 100 });
        break;
      case 'clank': this.tone(1900, 0.05, { type: 'triangle', vol: 0.25 }); this.tone(2600, 0.08, { type: 'triangle', vol: 0.15, delay: 0.02 }); break;
      case 'alarm': this.seq([880, 660, 880, 660], 0.09, { vol: 0.18 }); break;
      case 'charge': this.tone(80, 0.5, { type: 'sawtooth', slide: 240, vol: 0.3 }); break;
      case 'thud': this.tone(70, 0.3, { type: 'triangle', slide: 35, vol: 0.6 }); this.noise(0.3, { vol: 0.5, freq: 1200, slide: 60 }); break;
      case 'bossdie':
        for (let i = 0; i < 5; i++) this.noise(0.5, { vol: 0.5, freq: 3000 - i * 400, slide: 60, delay: i * 0.18 });
        this.tone(400, 1.4, { type: 'sawtooth', slide: 30, vol: 0.25 });
        break;
      case 'laser': this.tone(1800, 0.06, { slide: 1100, vol: 0.05 }); break;
      case 'exit': this.seq([523, 659, 784, 1047, 784, 1047], 0.08, { vol: 0.25 }); break;
      case 'jetOn': this.jetOn(); break;
      case 'jetOff': this.jetOff(); break;
      case 'menu': this.tone(660, 0.03, { vol: 0.15 }); break;
      case 'select': this.tone(990, 0.07, { vol: 0.2 }); break;
      case 'tick': this.tone(1200, 0.02, { vol: 0.08 }); break;
      case 'extra': this.seq([1047, 1319, 1568, 2093], 0.07, { vol: 0.25 }); break;
      case 'gameover': this.seq([392, 330, 262, 196], 0.28, { type: 'triangle', vol: 0.4 }); break;
      case 'victory': this.seq([523, 523, 784, 784, 880, 1047, 880, 784, 0, 659, 784, 1047], 0.12, { vol: 0.25 }); break;
      case 'title': this.seq([392, 0, 523, 0, 659, 587, 523, 440, 494, 523, 0, 784], 0.11, { vol: 0.2 }); break;
    }
  },
};
