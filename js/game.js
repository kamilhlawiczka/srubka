'use strict';
/* Śrubka – stany gry i główna pętla.
   Pętla: requestAnimationFrame mierzy czas klatki, dokłada go do akumulatora i wykonuje tyle
   stałych kroków symulacji (CFG.STEP = 1/60 s), ile się zmieści. Resztę (alpha) render używa
   do interpolacji położeń, więc ruch jest płynny przy 60, 75, 144 Hz i każdej innej częstotliwości. */

const STATES = {};

const Game = {
  state: null, t: 0, time: 0,
  world: null, sess: null, m: null,

  set(name, arg) {
    if (this.state && STATES[this.state].exit) STATES[this.state].exit.call(this);
    this.state = name; this.t = 0;
    UI.clear();
    STATES[name].enter.call(this, arg);
  },

  update(dt) {
    this.time += dt; this.t += dt;
    if (Input.hit('mute')) { Sfx.setMuted(!Sfx.muted); Store.set('muted', Sfx.muted); }
    if (Input.hit('fullscreen')) toggleFullscreen();
    STATES[this.state].update.call(this, dt);
  },

  render(alpha) {
    const s = STATES[this.state];
    if (this.world && s.world) {
      Render.frame(this.world, alpha, this.time);
      UI.updateHud(this.sess, this.world);
    } else {
      Render.stars(this.time * 30, 0);
    }
    if (s.render) s.render.call(this, alpha);
  },

  // demo = tryb pokazowy: gra bot (js/demo.js), wyniki i odblokowane poziomy się nie zapisują
  newGame(level, demo = false) {
    this.sess = { score: 0, lives: CFG.LIVES, level, nextLife: CFG.EXTRA_LIFE_EVERY, demo };
    this.set('intro');
  },

  addScore(n) {
    const s = this.sess;
    s.score += n;
    while (s.score >= s.nextLife) {
      s.nextLife += CFG.EXTRA_LIFE_EVERY;
      if (s.lives < CFG.MAX_LIVES) { s.lives++; Sfx.play('extra'); }
    }
  },

  scores() { return Store.get('scores', DEFAULT_SCORES); },
  qualifies() {
    const list = this.scores();
    return this.sess.score > 0 && (list.length < 8 || this.sess.score > list[list.length - 1].score);
  },
  afterGame() { this.set(this.sess.demo ? 'title' : this.qualifies() ? 'name' : 'scores'); },
  saveScore(name) {
    const list = this.scores().slice();
    const entry = { name: name.trim() || 'ŚRUBKA', score: this.sess.score, level: this.sess.level + 1 };
    list.push(entry);
    list.sort((a, b) => b.score - a.score);
    list.length = Math.min(list.length, 8);
    Store.set('scores', list);
    this.set('scores', { highlight: list.indexOf(entry) });
  },
};

// ---------------- menu ----------------
STATES.title = {
  enter() {
    this.world = null; Render.clearWorld(); UI.showHud(false);
    this.m = UI.title();
    Sfx.play('title');
  },
  update() {
    const m = this.m;
    if (Input.hit('up')) m.move(-1);
    if (Input.hit('down')) m.move(1);
    if (Input.any('start', 'jump')) {
      Sfx.play('select');
      if (m.sel === 0) this.newGame(0);
      else if (m.sel === 2) this.set('levels', { demo: true });
      else this.set(['', 'levels', '', 'help', 'scores'][m.sel]);
      return;
    }
    if (this.t > 25) this.set('scores', { attract: true });
  },
  render() {
    const r = this.m.robot, t = this.time;
    r.style.setProperty('--x', Math.round((t * 40) % 400) - 40);
    r.style.setProperty('--f', Math.floor(t * 10) % 2 ? ROBOT_FRAMES.run0 : ROBOT_FRAMES.run1);
  },
};

// Wybór poziomu; z { demo: true } – wybór poziomu do pokazu (wszystkie dostępne).
STATES.levels = {
  enter(arg = {}) {
    this.demoMenu = !!arg.demo;
    this.m = UI.levels(this.demoMenu ? LEVELS.length : Store.get('unlocked', 1), this.demoMenu);
  },
  update() {
    const m = this.m;
    if (Input.hit('up')) m.move(-1);
    if (Input.hit('down')) m.move(1);
    if (Input.hit('left')) m.side(-1);
    if (Input.hit('right')) m.side(1);
    if (Input.any('pause', 'back')) { this.set('title'); return; }
    if (Input.any('start', 'jump')) {
      Sfx.play('select');
      if (m.sel === LEVELS.length) this.set('title'); else this.newGame(m.sel, this.demoMenu);
    }
  },
};

STATES.help = {
  enter() { UI.help(); },
  update() { if (this.t > 0.2 && Input.any('start', 'jump', 'pause', 'back', 'fire')) this.set('title'); },
};

STATES.scores = {
  enter(arg = {}) { this.attract = !!arg.attract; UI.scores(this.scores(), arg.highlight); },
  update() {
    if ((this.t > 0.3 && Input.any('start', 'jump', 'pause', 'back', 'fire')) || this.t > (this.attract ? 10 : 30)) this.set('title');
  },
};

// ---------------- gra ----------------
STATES.intro = {
  world: true,
  enter() {
    this.world = new World(this.sess.level);
    this.exitT = -1;
    this.bot = this.sess.demo ? Demo.player(this.sess.level) : null;
    Render.buildLevel(this.world);
    UI.showHud(true);
    this.blink = UI.intro(this.world.level, this.sess.demo);
  },
  update() {
    this.blink.style.visibility = Math.floor(this.t * 2) % 2 ? 'hidden' : '';
    if (this.sess.demo && this.t > 0.2 && Input.any('pause', 'quit', 'back')) { this.set('title'); return; }
    if ((this.t > 0.4 && Input.any('jump', 'start', 'fire')) || this.t > (this.sess.demo ? 3 : 4)) this.set('play');
  },
};

// Gra. W pokazie klawisze bierzemy z nagrania bota, a Esc / Q / Enter kończy pokaz.
STATES.play = {
  world: true,
  enter() {
    if (this.sess.demo) this.botBar = UI.demoBar();
    this.bossBar = this.world.boss ? UI.bossBar() : null;
  },
  update(dt) {
    const demo = this.sess.demo;
    if (demo && Input.any('pause', 'quit', 'back', 'start')) { this.set('title'); return; }
    if (Input.hit('pause')) { this.set('pause'); return; }
    const w = this.world;
    w.update(dt, demo ? this.bot.next() : Input.player());
    for (const e of w.events) {
      switch (e.type) {
        case 'sfx': Sfx.play(e.name); break;
        case 'score': this.addScore(e.n); break;
        case 'life': if (this.sess.lives < CFG.MAX_LIVES) this.sess.lives++; break;
        case 'exit': this.exitT = 1.0; break;
        case 'died':
          if (demo) { this.set('title'); return; }          // nagranie nie pasuje do poziomu (zmieniona mapa?)
          this.sess.lives--;
          if (this.sess.lives > 0) w.respawn(); else { this.set('gameover'); return; }
          break;
      }
    }
    w.events.length = 0;
    if (this.exitT > 0 && (this.exitT -= dt) <= 0) this.set('tally');
  },
  render() {
    if (this.sess.demo) UI.updateDemoBar(this.botBar, this.bot, this.world, this.time);
    if (this.bossBar) UI.updateBossBar(this.bossBar, this.world);
  },
};

STATES.pause = {
  world: true,
  enter() {
    UI.pause();
    if (this.world.player.thrusting) { this.world.player.thrusting = false; Sfx.jetOff(); }
  },
  update() {
    if (this.t > 0.1 && Input.any('pause', 'start')) this.set('play');
    else if (Input.hit('quit')) this.set('title');
  },
};

STATES.tally = {
  world: true,
  enter() {
    const w = this.world, s = this.sess;
    if (!s.demo) Store.set('unlocked', Math.max(Store.get('unlocked', 1), Math.min(LEVELS.length, s.level + 2)));
    UI.dim(true);
    UI.panel(40, 34, 240, 124);
    UI.center('POZIOM UKOŃCZONY!', 44, 'green', 2);
    UI.text('ZNAJDŹKI', 64, 78, 'gray');
    UI.text(`${w.treasure}/${w.totalTreasure}`, 200, 78, w.treasure === w.totalTreasure ? 'yellow' : 'white');
    UI.text('BONUS ZA POZIOM', 64, 94, 'gray');
    this.bonus = [{ n: CFG.LEVEL_BONUS * (s.level + 1), el: UI.text('0', 200, 94, 'white') }];
    if (w.treasure === w.totalTreasure) {
      UI.text('KOMPLET', 64, 110, 'gray');
      this.bonus.push({ n: CFG.ALL_BONUS, el: UI.text('0', 200, 110, 'white') });
    }
    UI.text('PUNKTY', 64, 132, 'gray');
    this.scoreEl = UI.text(String(s.score), 200, 132, 'yellow');
    this.bonus.forEach(b => (b.shown = 0));
    this.done = -1;
  },
  update(dt) {
    const b = this.bonus.find(b => b.shown < b.n);
    if (b && this.t > 0.6) {
      const step = Math.min(b.n - b.shown, 50);
      b.shown += step; this.addScore(step);
      setText(b.el, String(b.shown));
      setText(this.scoreEl, String(this.sess.score));
      if (Math.floor(this.t * 30) % 2) Sfx.play('tick');
    } else if (!b && this.done < 0) this.done = this.t;
    if (this.done >= 0 && (this.t - this.done > 2.5 || Input.any('jump', 'start', 'fire'))) {
      if (this.sess.level + 1 < LEVELS.length) { this.sess.level++; this.set('intro'); } else this.set('victory');
    }
  },
};

STATES.gameover = {
  world: true,
  enter() {
    Sfx.jetOff();
    UI.dim(true);
    UI.center('KONIEC GRY', 76, 'red', 3);
    Sfx.play('gameover');
  },
  update() {
    if (this.t > 4 || (this.t > 1 && Input.any('jump', 'start', 'fire'))) this.afterGame();
  },
};

STATES.victory = {
  enter() {
    this.world = null; Render.clearWorld(); UI.showHud(false);
    UI.center('BRAWO!', 20, 'yellow', 3);
    UI.center('ŚRUBKA POKONAŁ STRAŻNIKA DOKU.', 64, 'white');
    UI.center('STACJA ORBITALNA ZNÓW DZIAŁA,', 78, 'white');
    UI.center('A NASZ ROBOT LECI DO DOMU.', 92, 'white');
    UI.center(`WYNIK: ${this.sess.score}`, 116, 'cyan', 2);
    this.robot = UI.sprite('robot', 152, 146);
    Sfx.play('victory');
  },
  update() { if (this.t > 2 && Input.any('jump', 'start', 'fire')) this.afterGame(); },
  render() {
    this.robot.style.setProperty('--f', Math.floor(this.time * 4) % 2 ? ROBOT_FRAMES.jump : ROBOT_FRAMES.idle);
    this.robot.style.setProperty('--y', 146 - Math.abs(Math.sin(this.time * 6)) * 10);
  },
};

STATES.name = {
  enter() {
    this.world = null; Render.clearWorld(); UI.showHud(false);
    UI.center('NOWY REKORD!', 30, 'yellow', 2);
    UI.center(`${this.sess.score} PUNKTÓW`, 62, 'white');
    UI.center('WPISZ SWOJE IMIĘ:', 88, 'cyan');
    this.nameEl = UI.text('', 100, 108, 'yellow', 2);
    UI.center('ENTER – ZAPISZ', 160, 'dim');
    this.name = '';
    Input.textMode = true; Input.text.length = 0;
  },
  exit() { Input.textMode = false; },
  update() {
    for (const k of Input.text.splice(0)) {
      if (k === 'Enter' || k === 'Escape') { this.saveScore(this.name); return; }
      if (k === 'Backspace') this.name = this.name.slice(0, -1);
      else if (/^[0-9A-ZĄĆĘŁŃÓŚŹŻ .-]$/i.test(k) && this.name.length < 10) this.name += k.toLocaleUpperCase('pl-PL');
    }
    const shown = this.name + (Math.floor(this.time * 3) % 2 ? '_' : ' ');
    setText(this.nameEl, shown);
    this.nameEl.style.setProperty('--x', Math.round((CFG.SCREEN_W - textWidth(this.name + '_', 2)) / 2));
  },
};

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}

// ---------------- start ----------------
function boot() {
  Gfx.build();
  Render.init();
  UI.init();
  Input.init();
  Sfx.muted = Store.get('muted', false);
  addEventListener('blur', () => { if (Game.state === 'play') Game.set('pause'); });

  const m = /(poziom|pokaz)=(\d+)/.exec(location.hash);    // np. index.html#poziom=3, index.html#pokaz=3
  if (m) Game.newGame(Math.max(0, Math.min(LEVELS.length - 1, +m[2] - 1)), m[1] === 'pokaz');
  else Game.set('title');

  let last = performance.now(), acc = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    acc += Math.min(CFG.MAX_FRAME, Math.max(0, (now - last) / 1000));
    last = now;
    while (acc >= CFG.STEP) {
      Input.beginStep();
      Game.update(CFG.STEP);
      acc -= CFG.STEP;
    }
    Game.render(acc / CFG.STEP);
  }
  requestAnimationFrame(loop);
  window.Game = Game;                                       // do zabawy w konsoli przeglądarki
}

boot();
