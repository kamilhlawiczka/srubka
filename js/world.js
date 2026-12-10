'use strict';
/* Śrubka – świat jednego poziomu: obiekty, krok symulacji, kamera.
   Nie zna DOM-u ani dźwięku: wszystko, co ma usłyszeć albo zobaczyć reszta gry,
   wrzuca do kolejki events ({type: 'sfx'|'score'|'life'|'key'|'died'|'exit', ...}).
   shake – czas wstrząsu ekranu (tylko obraz; na rozgrywkę nie wpływa). */

class World {
  constructor(levelIndex) {
    this.level = new Level(LEVELS[levelIndex], levelIndex);
    this.time = 0;
    this.events = [];
    this.enemies = []; this.items = []; this.platforms = []; this.lasers = []; this.checkpoints = [];
    this.shots = []; this.ebullets = []; this.fx = [];
    this.door = null; this.boss = null; this.shake = 0;
    this.totalTreasure = 0; this.treasure = 0;
    this.deathT = 0; this.finished = false;

    const L = this.level;
    for (const s of L.spawns) {
      const { ch, tx, ty } = s;
      if (ITEM_KINDS[ch]) {
        const it = new Item(ITEM_KINDS[ch], tx, ty);
        if (TREASURE.has(it.kind)) this.totalTreasure++;
        this.items.push(it);
      } else if (ch === 'E') this.door = new Door(tx, ty);
      else if (ch === 'C') this.checkpoints.push(new Checkpoint(tx, ty));
      else if (ch === 'c') this.enemies.push(new Crawler(tx, ty));
      else if (ch === 'd') this.enemies.push(new Drone(tx, ty));
      else if (ch === 't') this.enemies.push(new Turret(tx, ty));
      else if (ch === 'B') this.enemies.push(this.boss = new Boss(tx, ty, L));
      else if (ch === 'h') this.platforms.push(new Platform(tx, ty, 'x'));
      else if (ch === 'u') this.platforms.push(new Platform(tx, ty, 'y'));
    }
    let n = 0;
    for (let ty = 0; ty < L.h; ty++) for (let tx = 0; tx < L.w; tx++) {
      if (L.at(tx, ty) === '!') this.lasers.push(new Laser(tx, ty, L, (n++ % 3) * 0.9));
    }
    const st = L.start;
    this.respawnPoint = { x: st.tx * 16 + (16 - CFG.P_W) / 2, y: st.ty * 16 + 16 - CFG.P_H };
    this.player = new Player(this.respawnPoint.x, this.respawnPoint.y);
    this.player.invuln = 0;
    this.cam = { x: 0, y: 0, tx: 0, ty: 0, prevX: 0, prevY: 0 };
    this.snapCamera();
  }

  emit(type, data) { this.events.push(Object.assign({ type }, data)); }
  sfx(name) { this.emit('sfx', { name }); }

  update(dt, inp) {
    this.time += dt;
    if (this.shake > 0) this.shake -= dt;
    for (const p of this.platforms) p.update(dt, this);
    this.player.update(dt, inp, this);
    for (const e of this.enemies) e.update(dt, this);
    for (const l of this.lasers) l.update(dt, this);
    for (const s of this.shots) s.update(dt, this);
    for (const b of this.ebullets) b.update(dt, this);
    if (this.door) this.door.update(dt, this);
    for (const c of this.checkpoints) c.update(dt, this);
    for (const f of this.fx) f.update(dt, this);
    this.updateItems(dt);
    this.checkPlayer();
    this.enemies = this.enemies.filter(e => !e.dead);
    this.shots = this.shots.filter(e => !e.dead);
    this.ebullets = this.ebullets.filter(e => !e.dead);
    this.fx = this.fx.filter(e => !e.dead);
    this.items = this.items.filter(e => !e.dead);
    this.updateCamera(dt);
    if (this.player.dead && this.deathT > 0) {
      this.deathT -= dt;
      if (this.deathT <= 0) this.emit('died');
    }
  }

  updateItems(dt) {
    const pl = this.player;
    for (const it of this.items) {
      it.save();
      if (!it.visible) {                                    // kanister paliwa odnawia się po chwili
        if ((it.respawn -= dt) <= 0) it.visible = true;
        continue;
      }
      if (it.bob) it.y = it.baseY + Math.round(Math.sin(this.time * 3 + it.x) * 1.5);
      if (!pl.dead && Phys.overlap(pl, it)) this.pickup(it);
    }
  }

  pickup(it) {
    const pl = this.player;
    switch (it.kind) {
      case 'nut': case 'crystal': case 'chip': case 'gear':
        this.treasure++;
        this.addScore(CFG.SCORE[it.kind], it, it.kind === 'chip' || it.kind === 'gear');
        this.sfx(it.kind);
        break;
      case 'key':
        pl.hasKey = true;
        this.addScore(CFG.SCORE.key, it, true);
        this.sfx('key'); this.emit('key');
        if (this.door) this.door.open(this);
        break;
      case 'blaster':
        pl.hasGun = true; this.sfx('powerup'); this.popup(it, 'BLASTER!', 'cyan');
        break;
      case 'jetpack':
        pl.hasJet = true; pl.fuel = CFG.JET_FUEL; this.sfx('powerup'); this.popup(it, 'PLECAK!', 'cyan');
        break;
      case 'fuel':
        if (!pl.hasJet || pl.fuel > CFG.JET_FUEL - 0.05) return;   // nie bierzemy, gdy nie trzeba
        pl.fuel = Math.min(CFG.JET_FUEL, pl.fuel + CFG.FUEL_CAN);
        it.visible = false; it.respawn = CFG.FUEL_RESPAWN;
        this.sfx('fuel');
        return;
      case 'life':
        this.emit('life'); this.sfx('life'); this.popup(it, '+1 ŻYCIE', 'green');
        break;
    }
    it.dead = true;
  }

  addScore(n, at, show) {
    this.emit('score', { n });
    if (show) this.popup(at, String(n), 'yellow');
  }

  popup(at, text, color) { this.fx.push(new Popup(at.cx, at.y - 4, text, color)); }

  checkPlayer() {
    const pl = this.player;
    if (pl.dead || this.finished) return;
    if (pl.y > this.level.ph + 24) { pl.kill(this, 'fall'); return; }
    if (pl.invuln <= 0) {
      if (this.level.hazardAt(pl)) { pl.kill(this); return; }
      for (const l of this.lasers) if (l.state === 'on' && Phys.overlap(pl, l)) { pl.kill(this); return; }
      const body = { x: pl.x + 1, y: pl.y + 1, w: pl.w - 2, h: pl.h - 2 };   // odrobina wyrozumiałości
      for (const e of this.enemies) if (Phys.overlap(body, e)) { pl.kill(this); return; }
    }
    for (const c of this.checkpoints) {
      if (!c.active && Phys.overlap(pl, c)) {
        for (const o of this.checkpoints) o.active = false;
        c.active = true;
        this.respawnPoint = { x: c.cx - pl.w / 2, y: c.y + c.h - pl.h };
        this.sfx('checkpoint'); this.popup(c, 'ZAPISANO', 'green');
      }
    }
    const d = this.door;
    // wejście w drzwi: robot stoi na ich progu (nie piętro niżej, pod drzwiami)
    if (d && d.state === 'open' && pl.onGround && Math.abs(pl.cx - d.cx) < 6 && Math.abs(pl.y + pl.h - (d.y + d.h)) < 1) {
      this.finished = true; pl.visible = false; pl.thrustOff(this);
      this.sfx('exit'); this.emit('exit');
    }
  }

  playerDied() {
    const pl = this.player;
    pl.thrustOff(this);
    pl.dead = true; pl.visible = false;
    this.explode(pl.cx, pl.cy, ['O', 'y', 'G', 'C']);
    this.sfx('death');
    this.deathT = 1.6;
  }

  respawn() {
    const r = this.respawnPoint;
    this.player.respawnAt(r.x, r.y);
    this.shots = []; this.ebullets = [];
    if (this.boss && !this.boss.dead) this.boss.sleep();     // życie zostaje, ale walka zaczyna się od nowa
    this.snapCamera();
  }

  enemyKilled(e) {
    this.explode(e.cx, e.cy, ['P', 'R', 'G', 'y']);
    this.addScore(e.score, e, true);
    this.sfx('explode');
    if (e === this.boss) this.bossDown(e);
  }

  // Strażnik pokonany: seria wybuchów, a na podłodze, gdzie stał, zostaje karta dostępu.
  bossDown(b) {
    for (const [dx, dy] of [[-9, -3], [9, 3], [0, -7], [-4, 6]]) this.explode(b.cx + dx, b.cy + dy, ['O', 'y', 'R', 'W']);
    this.shake = 0.8;
    this.sfx('bossdie');
    this.items.push(new Item('key', Math.floor(b.cx / 16), Math.floor((b.y + b.h - 1) / 16)));
  }

  explode(cx, cy, colors) {
    this.fx.push(new Explosion(cx, cy));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.5;
      const v = 50 + Math.random() * 60;
      this.fx.push(new Particle(cx, cy, Math.cos(a) * v, Math.sin(a) * v - 60, colors[i % colors.length]));
    }
  }

  spark(x, y) {
    for (let i = 0; i < 3; i++) this.fx.push(new Particle(x, y, (Math.random() - 0.5) * 80, -Math.random() * 60, 'y'));
  }

  spawnShot(pl) {
    const x = pl.facing > 0 ? pl.x + pl.w : pl.x - 8;
    this.shots.push(new Shot(x, pl.y + 6, pl.facing));
    this.sfx('shoot');
  }

  spawnEBullet(x, y, dir) {
    this.ebullets.push(new EBullet(x, y, dir));
    if (Math.abs(this.player.cx - x) < 200) this.sfx('eshoot');
  }

  lineOfSight(x0, y, x1) {
    const T = CFG.TILE, ty = Math.floor(y / T);
    const a = Math.floor(Math.min(x0, x1) / T), b = Math.floor(Math.max(x0, x1) / T);
    for (let tx = a; tx <= b; tx++) if (this.level.solid(tx, ty)) return false;
    return true;
  }

  // ---- kamera: martwa strefa wokół gracza + wygładzanie, przycięta do granic poziomu ----
  camTarget() {
    const pl = this.player, c = this.cam;
    const x = pl.cx - CFG.VIEW_W / 2, y = pl.cy - CFG.VIEW_H / 2 - 8;
    if (x > c.tx + 16) c.tx = x - 16;
    if (x < c.tx - 16) c.tx = x + 16;
    if (y > c.ty + 10) c.ty = y - 10;
    if (y < c.ty - 24) c.ty = y + 24;
    const b = this.boss;
    if (b && !b.dead && b.awake) {                            // walka: cała arena (ze ścianami) na ekranie
      const lo = b.arena.x0 - 16, hi = b.arena.x1 + 16 - CFG.VIEW_W;
      c.tx = hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, c.tx));
    }
    c.tx = this.clampCam(c.tx, this.level.pw, CFG.VIEW_W);
    c.ty = this.clampCam(c.ty, this.level.ph, CFG.VIEW_H);
  }
  clampCam(v, size, view) {
    if (size <= view) return (size - view) / 2;
    return Math.max(0, Math.min(size - view, v));
  }
  updateCamera(dt) {
    const c = this.cam;
    c.prevX = c.x; c.prevY = c.y;
    if (!this.player.dead) this.camTarget();
    const k = Math.min(1, dt * 8);
    c.x += (c.tx - c.x) * k;
    c.y += (c.ty - c.y) * k;
  }
  snapCamera() {
    const c = this.cam, pl = this.player;
    c.tx = pl.cx - CFG.VIEW_W / 2; c.ty = pl.cy - CFG.VIEW_H / 2 - 8;
    this.camTarget();
    c.x = c.prevX = c.tx; c.y = c.prevY = c.ty;
  }
}
