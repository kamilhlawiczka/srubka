'use strict';
/* Śrubka – pasek stanu i ekrany (menu, pomoc, wyniki…). Wszystko to zwykłe <div> w #hud i #overlay,
   ustawiane w pikselach gry przez zmienne --x/--y. */

const Store = {
  get(k, def) {
    try { const v = localStorage.getItem('srubka.' + k); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
  },
  set(k, v) { try { localStorage.setItem('srubka.' + k, JSON.stringify(v)); } catch (e) { /* tryb prywatny itp. */ } },
};

const DEFAULT_SCORES = [
  ['ZĘBATKA', 30000, 6], ['TRYBIK', 24000, 5], ['SPRĘŻYNA', 18000, 4], ['DIODA', 13000, 4],
  ['NAKRĘTKA', 9000, 3], ['KÓŁKO', 6000, 2], ['TRANZYSTOR', 3500, 2], ['ŚRUBOKRĘT', 1500, 1],
].map(([name, score, level]) => ({ name, score, level }));

const UI = {
  init() {
    this.overlay = document.getElementById('overlay');
    this.hudEl = document.getElementById('hud');
    this.buildHud();
  },

  clear() { this.overlay.textContent = ''; this.overlay.className = ''; },
  add(el) { this.overlay.appendChild(el); return el; },
  text(str, x, y, color, zoom) { return this.add(makeText(str, x, y, color, zoom)); },
  center(str, y, color, zoom) { return this.add(centerText(str, y, color, zoom)); },
  dim(on = true) { this.overlay.classList.toggle('dim', on); },

  panel(x, y, w, h) {
    const el = document.createElement('div');
    el.className = 'panel';
    setVars(el, { '--x': x, '--y': y, '--pw': w, '--ph': h });
    return this.add(el);
  },

  sprite(sheet, x, y, f, v) { return this.add(Gfx.sprite(sheet, x, y, f, v)); },

  // Menu: lista napisów jedna pod drugą, wyśrodkowana; wybrany jest żółty i ma strzałkę.
  menu(items, y, step = 14) {
    const w = Math.max(...items.map(s => textWidth(s.label || s)));
    const x = Math.round((CFG.SCREEN_W - w) / 2);
    return this.menuAt(items, items.map((_, i) => [x, y + i * step]));
  },

  // Menu z napisami w podanych miejscach pos[i] = [x, y], np. w dwóch kolumnach.
  // move(±1) – poprzednia / następna pozycja, side(±1) – najbliższa pozycja w kolumnie obok.
  menuAt(items, pos) {
    const m = { sel: 0, els: [], items };
    items.forEach((it, i) => m.els.push(this.text(it.label || it, pos[i][0], pos[i][1], it.disabled ? 'dim' : 'white')));
    m.arrow = this.text('→', pos[0][0] - 12, pos[0][1], 'yellow');
    m.set = sel => {
      m.sel = sel;
      m.els.forEach((el, i) => el.className = 'txt c-' + (items[i].disabled ? 'dim' : i === sel ? 'yellow' : 'white'));
      m.arrow.style.setProperty('--x', pos[sel][0] - 12);
      m.arrow.style.setProperty('--y', pos[sel][1]);
    };
    const go = s => { if (s !== m.sel) { m.set(s); Sfx.play('menu'); } };
    m.move = d => {
      let s = m.sel;
      do { s = (s + d + items.length) % items.length; } while (items[s].disabled && s !== m.sel);
      go(s);
    };
    m.side = d => {
      const [x, y] = pos[m.sel];
      const near = items.map((_, i) => i).filter(i => !items[i].disabled && Math.sign(pos[i][0] - x) === d)
        .sort((a, b) => Math.abs(pos[a][1] - y) - Math.abs(pos[b][1] - y) || Math.abs(pos[a][0] - x) - Math.abs(pos[b][0] - x));
      if (near.length) go(near[0]);
    };
    m.set(0);
    return m;
  },

  // ---------- pasek stanu ----------
  buildHud() {
    const h = this.hudEl;
    const add = el => { h.appendChild(el); return el; };
    add(Gfx.sprite('lifeIcon', 4, 4));
    this.hLives = add(makeText('×3', 14, 3, 'white'));
    add(makeText('PUNKTY', 36, 3, 'gray'));
    this.hScore = add(makeText('000000', 78, 3, 'white'));
    add(makeText('POZIOM', 126, 3, 'gray'));
    this.hLevel = add(makeText('1', 168, 3, 'white'));
    this.hKey = add(Gfx.sprite('i_key', 184, 0));
    this.hGun = add(Gfx.sprite('i_blaster', 202, 0));
    this.hJet = add(Gfx.sprite('i_jetpack', 220, 0));
    this.hFuel = add(document.createElement('div'));
    this.hFuel.className = 'fuel';
    setVars(this.hFuel, { '--x': 240, '--y': 6 });
    this.hFuel.innerHTML = '<div></div>';
  },

  showHud(on) { this.hudEl.style.visibility = on ? '' : 'hidden'; },

  updateHud(sess, w) {
    setText(this.hLives, '×' + sess.lives);
    setText(this.hScore, String(sess.score).padStart(6, '0'));
    setText(this.hLevel, String(sess.level + 1));
    const p = w.player;
    this.toggle(this.hKey, 'off', !p.hasKey);
    this.toggle(this.hGun, 'gone', !p.hasGun);
    this.toggle(this.hJet, 'gone', !p.hasJet);
    this.toggle(this.hFuel, 'gone', !p.hasJet);
    const fuel = Math.round((p.fuel / CFG.JET_FUEL) * 74);
    if (this.hFuel._v !== fuel) {
      this.hFuel._v = fuel;
      this.hFuel.firstChild.style.setProperty('--fw', fuel);
      this.toggle(this.hFuel, 'low', fuel < 18);
    }
  },
  toggle(el, cls, on) { if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on); },

  // ---------- ekrany ----------
  title() {
    this.sprite('logo', Math.round((CFG.SCREEN_W - ART.sheets.logo.fw) / 2), 14);
    this.center('PRZYGODA NA STACJI ORBITALNEJ', 70, 'cyan');
    const m = this.menu(['NOWA GRA', 'WYBÓR POZIOMU', 'POKAZ: JAK PRZEJŚĆ', 'STEROWANIE', 'NAJLEPSZE WYNIKI'], 86, 11);
    this.center('M – DŹWIĘK   F – PEŁNY EKRAN', 160, 'dim');
    this.center('ENTER LUB SPACJA – WYBÓR', 172, 'dim');
    m.robot = this.sprite('robot', -16, 142);
    return m;
  },

  // Poziomy w dwóch kolumnach (lewa ma o jeden więcej przy nieparzystej liczbie), pod nimi POWRÓT.
  levels(unlocked, demo) {
    this.center(demo ? 'POKAZ' : 'WYBÓR POZIOMU', 10, 'yellow', 2);
    const half = Math.ceil(LEVELS.length / 2), top = half > 8 ? 36 : 40, step = half > 8 ? 12 : 13;
    const items = LEVELS.map((l, i) => {
      const n = String(i + 1).padStart(2, ' ') + '. ';
      return i < unlocked ? { label: n + l.name } : { label: n + '??????', disabled: true };
    });
    items.push({ label: 'POWRÓT' });
    const pos = items.map((_, i) => i < LEVELS.length
      ? [i < half ? 22 : 170, top + (i % half) * step]
      : [Math.round((CFG.SCREEN_W - textWidth('POWRÓT')) / 2), top + half * step + 6]);
    const m = this.menuAt(items, pos);
    this.center(demo ? 'BOT PRZEJDZIE POZIOM I KOLEJNE' : 'NOWE POZIOMY ODBLOKOWUJESZ, PRZECHODZĄC GRĘ', 172, 'dim');
    return m;
  },

  help() {
    this.center('STEROWANIE', 6, 'yellow', 2);
    const rows = [
      ['← → A D', 'RUCH'], ['SPACJA Z ↑', 'SKOK'], ['↑ ↓', 'DRABINA'], ['↓ + SKOK', 'ZESKOK W DÓŁ'],
      ['X CTRL', 'STRZAŁ'], ['C SHIFT', 'PLECAK'], ['ESC P', 'PAUZA'], ['M / F', 'DŹWIĘK / EKRAN'],
    ];
    rows.forEach(([k, d], i) => { this.text(k, 19, 34 + i * 13, 'cyan'); this.text(d, 87, 34 + i * 13, 'white'); });
    const legend = [
      ['i_key', 'KARTA DOSTĘPU'], ['i_nut', 'NAKRĘTKA 50'], ['i_crystal', 'KRYSZTAŁ 100'],
      ['i_chip', 'CHIP 250'], ['i_gear', 'ZĘBATKA 500'], ['i_blaster', 'BLASTER'],
      ['i_jetpack', 'PLECAK ODRZUTOWY'], ['i_fuel', 'PALIWO'], ['i_life', 'DODATKOWE ŻYCIE'],
    ];
    legend.forEach(([s, d], i) => { this.sprite(s, 187, 30 + i * 15); this.text(d, 205, 33 + i * 15, 'white'); });
    this.center('DOWOLNY KLAWISZ – POWRÓT', 178, 'dim');
  },

  scores(list, highlight) {
    this.center('NAJLEPSZE WYNIKI', 12, 'yellow', 2);
    list.forEach((s, i) => {
      const c = i === highlight ? 'yellow' : 'white';
      const y = 46 + i * 14;
      this.text(`${i + 1}.`, 52, y, 'gray');
      this.text(s.name, 72, y, c);
      this.text(String(s.score).padStart(6, ' '), 196, y, c);
      this.text('POZ ' + s.level, 244, y, 'dim');
    });
    this.center('DOWOLNY KLAWISZ – POWRÓT', 172, 'dim');
  },

  intro(level, demo) {
    this.dim(true);
    const hint = wrapText(level.hint, 216), extra = (hint.length - 1) * 11;
    const y = 50 - Math.round(extra / 2);
    this.panel(32, y, 256, 84 + extra);
    this.center(`POZIOM ${level.index + 1}`, y + 10, 'yellow', 2);
    this.center(level.name, y + 38, 'white');
    hint.forEach((line, i) => this.center(line, y + 56 + i * 11, 'cyan'));
    return this.center(demo ? 'POKAZ: GRA BOT' : 'NACIŚNIJ SKOK', y + 70 + extra, demo ? 'yellow' : 'dim');
  },

  // Pasek pokazu: u dołu klawisze, które bot właśnie trzyma, i jego cel; u góry – jak wyjść.
  demoBar() {
    const bar = document.createElement('div');
    bar.className = 'demobar';
    this.add(bar);
    const label = 'POKAZ · ESC – KONIEC', lw = textWidth(label), lx = Math.round((CFG.SCREEN_W - lw) / 2);
    this.panel(lx - 5, 18, lw + 10, 13).classList.add('thin');
    this.text(label, lx, 19, 'gray');
    const keys = [['left', '←', 3], ['right', '→', 11], ['up', '↑', 19], ['down', '↓', 27],
      ['jump', 'SKOK', 39], ['fire', 'STRZAŁ', 69], ['jet', 'PLECAK', 111]];
    return {
      keys: keys.map(([k, label, x]) => ({ bit: DEMO_BIT[k], el: this.text(label, x, 180, 'dim'), lit: -1 })),
      goal: this.text('', 0, 180, 'cyan'),
    };
  },

  // Pasek życia strażnika (boss) u dołu pola gry; widać go tylko podczas walki.
  bossBar() {
    const el = document.createElement('div');
    el.className = 'bossbar-wrap';
    const back = document.createElement('div');
    back.className = 'panel thin';
    setVars(back, { '--x': 52, '--y': 161, '--pw': 216, '--ph': 15 });
    el.appendChild(back);
    el.appendChild(makeText('STRAŻNIK', 58, 163, 'red'));
    const bar = document.createElement('div');
    bar.className = 'bossbar';
    setVars(bar, { '--x': 110, '--y': 166 });
    bar.innerHTML = '<div></div>';
    el.appendChild(bar);
    this.add(el);
    return { el, fill: bar.firstChild, v: -1, on: null };
  },

  updateBossBar(bb, w) {
    const b = w.boss, on = !!b && !b.dead && b.awake;
    if (bb.on !== on) { bb.on = on; bb.el.style.display = on ? '' : 'none'; }
    if (!on) return;
    const v = Math.round((b.hp / b.maxHp) * 150);
    if (bb.v !== v) { bb.v = v; bb.fill.style.setProperty('--hw', v); }
  },

  updateDemoBar(bar, bot, w, time) {
    for (const k of bar.keys) {
      if (bot.bits & k.bit) k.lit = time;
      const on = k.lit >= 0 && time - k.lit < 0.12;       // krótkie wciśnięcia też mają być widoczne
      if (k.on !== on) { k.on = on; k.el.className = 'txt c-' + (on ? 'yellow' : 'dim'); }
    }
    const goal = 'CEL: ' + Demo.goalName(Demo.goal(bot.goals, w));
    if (bar.goal._text !== goal) {
      setText(bar.goal, goal);
      bar.goal.style.setProperty('--x', CFG.SCREEN_W - 3 - textWidth(goal));
    }
  },

  pause() {
    this.dim(true);
    this.panel(70, 60, 180, 68);
    this.center('PAUZA', 70, 'yellow', 2);
    this.center('ESC – GRAJ DALEJ', 98, 'white');
    this.center('Q – WYJŚCIE DO MENU', 112, 'white');
  },
};
