'use strict';
/* Śrubka – rysowanie w DOM.
   #world to jeden duży <div> z całym poziomem; kamera przesuwa go przez transform.
   - kafelki: statyczne <div> ustawione zmiennymi CSS --tx/--ty (powiększenie robi CSS),
   - tylna ściana: jeden <div> z powtarzanym tłem na każdy poziomy odcinek,
   - obiekty: <div> tworzone przy pierwszym rysowaniu i usuwane, gdy obiekt znika;
     położenie = interpolacja prevX→x (alpha = ułamek kroku fizyki, który już upłynął),
   - animacje kafelków i przedmiotów idą z jednego zegara: atrybuty data-a2/data-a4 na #world. */

const Z = { back: 0, tile: 1, beam: 2, door: 3, item: 4, platform: 5, enemy: 6, player: 7, shot: 8, liquid: 9, fx: 10 };

const Render = {
  S: 1,                 // pikseli CSS na piksel gry
  els: new Map(), stamp: 0,

  init() {
    this.root = document.getElementById('screen');
    this.view = document.getElementById('view');
    this.world = document.getElementById('world');
    this.far = document.getElementById('stars-far');
    this.near = document.getElementById('stars-near');
    this.resize();
    addEventListener('resize', () => this.resize());
  },

  // Skala: największa całkowita liczba pikseli URZĄDZENIA na piksel gry, która się mieści.
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min(innerWidth / CFG.SCREEN_W, innerHeight / CFG.SCREEN_H);
    const k = Math.floor(fit * dpr);
    this.S = k >= 1 ? k / dpr : fit;                        // bardzo małe okno: skala ułamkowa zamiast przycięcia
    document.documentElement.style.setProperty('--s', this.S);
  },

  clearWorld() {
    this.world.textContent = '';
    this.els.clear();
    this.level = null;
  },

  buildLevel(w) {
    this.clearWorld();
    const L = w.level;
    this.level = L;
    const frag = document.createDocumentFragment();
    setVars(this.world, { '--lw': L.pw, '--lh': L.ph });
    for (const r of L.backWallRuns()) {
      const el = document.createElement('div');
      el.className = 'bw s-backwall';
      setVars(el, { '--tx': r.tx, '--ty': r.ty, '--len': r.len, '--ox': (r.tx % 2) * 16, '--oy': (r.ty % 2) * 16 });
      frag.appendChild(el);
    }
    for (const t of L.visualTiles()) {
      const el = document.createElement('div');
      el.className = `spr tile s-${t.sheet}` + (t.anim ? ` a${t.anim}` : '');
      setVars(el, { '--tx': t.tx, '--ty': t.ty });
      if (t.f) el.style.setProperty('--f', t.f);
      if (t.v) el.style.setProperty('--v', t.v);
      el.style.zIndex = t.sheet.startsWith('t_acid') ? Z.liquid : Z.tile;
      frag.appendChild(el);
    }
    for (const l of w.lasers) {
      const el = document.createElement('div');
      el.className = 'beam a2';
      setVars(el, { '--tx': Math.floor(l.x / 16), '--ty': Math.floor(l.y / 16), '--len': l.len });
      el.style.zIndex = Z.beam;
      l.el = el;
      frag.appendChild(el);
    }
    this.world.appendChild(frag);
  },

  // ---- jedna klatka obrazu ----
  frame(w, alpha, time) {
    const S = this.S;
    const c = w.cam;
    const sh = w.shake > 0 ? Math.round(Math.sin(time * 75) * Math.min(2, w.shake * 5)) : 0;   // wstrząs (boss)
    const cx = Math.round(c.prevX + (c.x - c.prevX) * alpha) + sh;
    const cy = Math.round(c.prevY + (c.y - c.prevY) * alpha);
    this.world.style.transform = `translate3d(${-cx * S}px, ${-cy * S}px, 0)`;
    this.stars(cx, cy);
    const a2 = Math.floor(time * 3) % 2, a4 = Math.floor(time * 6) % 4;
    if (this.world.dataset.a2 != a2) this.world.dataset.a2 = a2;
    if (this.world.dataset.a4 != a4) this.world.dataset.a4 = a4;

    for (const l of w.lasers) {
      if (l.el._st === l.state) continue;
      l.el._st = l.state;
      l.el.className = 'beam a2 ' + (l.state === 'on' ? 's-beamOn' : l.state === 'warn' ? 's-beamWarn' : 'off');
    }

    this.stamp++;
    if (w.door) this.sync(w.door, alpha, Z.door);
    for (const e of w.checkpoints) this.sync(e, alpha, Z.door);
    for (const e of w.items) this.sync(e, alpha, Z.item);
    for (const e of w.platforms) this.sync(e, alpha, Z.platform);
    for (const e of w.enemies) this.sync(e, alpha, Z.enemy);
    this.syncPlayer(w.player, alpha, time);
    for (const e of w.shots) this.sync(e, alpha, Z.shot);
    for (const e of w.ebullets) this.sync(e, alpha, Z.shot);
    for (const e of w.fx) this.sync(e, alpha, Z.fx);
    for (const [ent, el] of this.els) {
      if (el._stamp !== this.stamp) { el.remove(); this.els.delete(ent); }
    }
  },

  stars(cx, cy) {
    const S = this.S;
    this.far.style.backgroundPosition = `${-Math.round(cx * 0.15) * S}px ${-Math.round(cy * 0.15) * S}px`;
    this.near.style.backgroundPosition = `${-Math.round(cx * 0.35) * S}px ${-Math.round(cy * 0.35) * S}px`;
  },

  create(e, z) {
    let el;
    if (e instanceof Popup) {
      el = makeText(e.text, 0, 0, e.color);
      el.classList.add('popup');
      e.tw = textWidth(e.text);
    } else if (e instanceof Particle) {
      el = document.createElement('div');
      el.className = 'particle';
      el.style.background = PALETTE[e.color];
    } else {
      el = document.createElement('div');
      el.className = `spr ent s-${e.sheet}` + (e.anim ? ` a${e.anim}` : '');
    }
    el.style.zIndex = z;
    this.world.appendChild(el);
    this.els.set(e, el);
    el._f = -1;
    return el;
  },

  sync(e, alpha, z) {
    const el = this.els.get(e) || this.create(e, z);
    el._stamp = this.stamp;
    const S = this.S;
    let x = e.prevX + (e.x - e.prevX) * alpha + e.ox;
    const y = e.prevY + (e.y - e.prevY) * alpha + e.oy;
    if (e.tw) x -= e.tw / 2;
    const tr = `translate3d(${Math.round(x) * S}px, ${Math.round(y) * S}px, 0)` + (e.flip ? ' scaleX(-1)' : '');
    if (el._tr !== tr) { el.style.transform = tr; el._tr = tr; }
    if (!e.anim && el._f !== e.frame) { el.style.setProperty('--f', e.frame); el._f = e.frame; }
    const vis = e.visible !== false;
    if (el._vis !== vis) { el.style.display = vis ? '' : 'none'; el._vis = vis; }
    const hit = e.flash > 0;
    if (el._hit !== hit) { el.classList.toggle('hit', hit); el._hit = hit; }
    return el;
  },

  // Gracz to kilka warstw w jednym kontenerze: plecak (z tyłu), ciało, blaster, płomień.
  syncPlayer(p, alpha, time) {
    let el = this.els.get(p);
    if (!el) {
      el = document.createElement('div');
      el.className = 'ent player';
      el.innerHTML = '<div class="spr s-jetpackOn"></div><div class="spr s-robot"></div>' +
        '<div class="spr s-gunOn"></div><div class="spr s-flame flame"></div>';
      el.style.zIndex = Z.player;
      [el._jet, el._body, el._gun, el._flame] = el.children;
      this.world.appendChild(el);
      this.els.set(p, el);
    }
    el._stamp = this.stamp;
    this.sync(p, alpha, Z.player);
    if (el._bf !== p.frame) { el._body.style.setProperty('--f', p.frame); el._bf = p.frame; }
    const blink = p.invuln > 0 && !p.dead && Math.floor(time * 12) % 2 === 0;
    el.style.opacity = blink ? '0.25' : '';
    el._jet.style.display = p.hasJet && !p.climbing ? '' : 'none';
    el._gun.style.display = p.hasGun && !p.climbing ? '' : 'none';
    el._flame.style.display = p.thrusting ? '' : 'none';
    el._flame.style.setProperty('--f', Math.floor(time * 20) % 2);
  },
};
