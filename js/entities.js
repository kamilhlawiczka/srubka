'use strict';
/* Śrubka – obiekty gry. Tylko logika: żadnego DOM-u.
   Każdy obiekt ma prostokąt kolizji (x, y, w, h) i opis wyglądu, który czyta render.js:
   sheet (nazwa arkusza), frame (klatka), flip (odbicie), ox/oy (przesunięcie sprite'a), visible.
   prevX/prevY = położenie z poprzedniego kroku – render interpoluje między nimi. */

class Entity {
  constructor(x, y, w, h) {
    this.x = this.prevX = x; this.y = this.prevY = y; this.w = w; this.h = h;
    this.vx = 0; this.vy = 0;
    this.dead = false; this.visible = true;
    this.sheet = null; this.frame = 0; this.flip = false; this.ox = 0; this.oy = 0;
    this.flash = 0; this.layer = 'ent';
  }
  save() { this.prevX = this.x; this.prevY = this.y; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
}

// ======================= gracz =======================
class Player extends Entity {
  constructor(x, y) {
    super(x, y, CFG.P_W, CFG.P_H);
    this.sheet = 'robot'; this.ox = CFG.P_SPR_X; this.oy = CFG.P_SPR_Y; this.layer = 'player';
    this.hasGun = false; this.hasJet = false; this.fuel = 0; this.hasKey = false;
    this.respawnAt(x, y);
  }

  respawnAt(x, y) {
    this.x = this.prevX = x; this.y = this.prevY = y;
    this.vx = this.vy = 0;
    this.onGround = false; this.climbing = false; this.platform = null;
    this.coyote = 0; this.jumpBuf = 0; this.jumping = false; this.dropT = 0;
    this.facing = 1; this.shotCd = 0; this.invuln = CFG.INVULN;
    this.anim = 0; this.blinkT = 2; this.thrusting = false;
    this.dead = false; this.visible = true;
  }

  kill(w, reason) {
    if (this.dead || (this.invuln > 0 && reason !== 'fall')) return;
    w.playerDied();
  }

  update(dt, inp, w) {
    const L = w.level, T = CFG.TILE;
    this.save();
    if (this.dead) return;
    this.anim += dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.shotCd > 0) this.shotCd -= dt;
    if (this.dropT > 0) this.dropT -= dt;

    // 1. ruchoma platforma niesie gracza, który na niej stoi
    const pf = this.platform;
    if (pf) {
      Phys.moveX(L, this, pf.dx);
      if (this.x + this.w > pf.x && this.x < pf.x + pf.w) Phys.moveY(L, this, pf.y - this.h - this.y, false);
    }

    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const col = Math.floor(this.cx / T);
    const feetRow = Math.floor((this.y + this.h - 0.01) / T);
    const onLadder = L.ladder(col, feetRow) || L.ladder(col, Math.floor(this.cy / T));
    const ladderBelow = this.onGround && L.ladder(col, feetRow + 1);

    // 2. wejście na drabinę: ↑ przy drabinie albo ↓ nad jej szczytem
    if (!this.climbing && ((inp.up && onLadder) || (inp.down && ((onLadder && !this.onGround) || ladderBelow)))) {
      this.climbing = true; this.platform = null; this.jumping = false; this.thrustOff(w);
      this.x = col * T + (T - this.w) / 2;
      this.vx = 0; this.vy = 0;
    }
    if (this.climbing) { this.climb(dt, inp, dir, w); return; }

    // 3. ruch poziomy z przyspieszeniem i hamowaniem
    if (dir) this.facing = dir;
    let acc;
    if (this.onGround) acc = dir && this.vx * dir >= 0 ? CFG.ACC_GROUND : CFG.DEC_GROUND;
    else acc = dir ? CFG.ACC_AIR : CFG.DEC_AIR;
    this.vx = approach(this.vx, dir * CFG.RUN_MAX, acc * dt);

    // 4. skok: bufor wciśnięcia (wciśnięty chwilę przed lądowaniem też działa)
    //    i „czas kojota” (można skoczyć chwilę po zejściu z krawędzi)
    if (this.onGround) this.coyote = CFG.COYOTE; else this.coyote -= dt;
    const pressed = inp.jumpPressed || (inp.upPressed && !onLadder);
    this.jumpBuf = pressed ? CFG.JUMP_BUFFER : this.jumpBuf - dt;
    if (this.jumpBuf > 0 && this.coyote > 0) {
      this.jumpBuf = 0; this.coyote = 0;
      if (inp.down && this.onGround && Phys.onOneWay(L, this)) {
        this.dropT = CFG.DROP_THROUGH;                       // ↓ + skok = zeskok przez pomost
      } else {
        this.vy = -CFG.JUMP_V; this.jumping = true; w.sfx('jump');
      }
      this.onGround = false; this.platform = null;
    }
    // puszczenie klawisza w czasie wznoszenia skraca skok
    if (this.jumping && (this.vy >= 0 || this.thrusting)) this.jumping = false;
    if (this.jumping && !(inp.jump || inp.up)) { this.vy *= CFG.JUMP_CUT; this.jumping = false; }

    // 5. plecak odrzutowy i grawitacja
    const thrust = this.hasJet && inp.jet && this.fuel > 0;
    if (thrust) {
      this.vy = Math.max(this.vy - CFG.JET_ACC * dt, -CFG.JET_MAX_UP);
      this.fuel = Math.max(0, this.fuel - dt);
      this.platform = null;
    }
    if (thrust !== this.thrusting) { this.thrusting = thrust; w.sfx(thrust ? 'jetOn' : 'jetOff'); }
    this.vy = Math.min(this.vy + CFG.GRAVITY * dt, CFG.MAX_FALL);

    // 6. ruch z kolizjami: najpierw X, potem Y
    if (Phys.moveX(L, this, this.vx * dt)) this.vx = 0;
    const prevBottom = this.y + this.h;
    const wasGround = this.onGround;
    this.onGround = false; this.platform = null;
    const hit = Phys.moveY(L, this, this.vy * dt, this.dropT <= 0);
    if (hit === 1) {
      if (!wasGround && this.vy > 150) w.sfx('land');
      this.vy = 0; this.onGround = true;
    } else if (hit === -1) {
      this.vy = 0; this.jumping = false;
    }
    if (this.vy >= 0 && this.dropT <= 0) {
      for (const p of w.platforms) {
        if (this.x + this.w > p.x && this.x < p.x + p.w &&
            prevBottom <= Math.max(p.y, p.prevY) + 0.5 && this.y + this.h >= p.y) {
          this.y = p.y - this.h; this.vy = 0; this.onGround = true; this.platform = p;
        }
      }
    }

    // 7. strzał (przytrzymanie = seria co SHOT_COOLDOWN)
    if (inp.fire && this.hasGun && this.shotCd <= 0 && w.shots.length < CFG.SHOT_MAX) {
      this.shotCd = CFG.SHOT_COOLDOWN;
      w.spawnShot(this);
    }
    this.pickFrame(dt);
  }

  climb(dt, inp, dir, w) {
    const L = w.level, T = CFG.TILE;
    if (inp.jumpPressed) {                                  // zeskok z drabiny skokiem
      this.climbing = false; this.vy = -CFG.JUMP_V * 0.7; this.jumping = true; w.sfx('jump');
      this.pickFrame(dt);
      return;
    }
    this.vx = dir * 45;
    this.vy = ((inp.down ? 1 : 0) - (inp.up ? 1 : 0)) * CFG.CLIMB_V;
    if (dir) this.facing = dir;
    Phys.moveX(L, this, this.vx * dt);
    const hit = Phys.moveY(L, this, this.vy * dt, false);
    const col = Math.floor(this.cx / T);
    const fr = Math.floor((this.y + this.h - 0.01) / T);
    if (hit === 1) {                                        // zszedł na podłogę
      this.climbing = false; this.onGround = true; this.vy = 0;
    } else if (this.vy < 0 && !L.ladder(col, fr) && L.ladder(col, fr + 1)) {
      this.y = (fr + 1) * T - this.h;                       // wyszedł nad drabinę: staje na szczycie
      this.climbing = false; this.onGround = true; this.vy = 0;
    } else if (!L.ladder(col, fr) && !L.ladder(col, Math.floor(this.cy / T))) {
      this.climbing = false;                                // zsunął się z drabiny
    }
    this.pickFrame(dt);
  }

  thrustOff(w) { if (this.thrusting) { this.thrusting = false; w.sfx('jetOff'); } }

  pickFrame(dt) {
    const F = ROBOT_FRAMES;
    this.flip = this.facing < 0;
    if (this.climbing) {
      const moving = this.vx !== 0 || this.vy !== 0;
      this.frame = moving && Math.floor(this.anim * 8) % 2 ? F.climb1 : F.climb0;
      this.flip = false;
    } else if (!this.onGround) {
      this.frame = this.vy < 0 ? F.jump : F.fall;
    } else if (Math.abs(this.vx) > 8) {
      this.frame = Math.floor(this.anim * 10) % 2 ? F.run1 : F.run0;
    } else {
      this.blinkT -= dt;
      if (this.blinkT < 0) {
        this.frame = F.blink;
        if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 2;
      } else {
        this.frame = Math.floor(this.anim * 1.6) % 2 ? F.idle2 : F.idle;
      }
    }
  }
}

// ======================= wrogowie =======================
class Enemy extends Entity {
  constructor(x, y, w, h, hp, score) {
    super(x, y, w, h);
    this.hp = hp; this.score = score; this.layer = 'enemy';
  }
  hit(w) {
    this.hp--;
    this.flash = 0.1;
    if (this.hp <= 0) { this.dead = true; w.enemyKilled(this); } else w.sfx('hit');
  }
}

// Pełzak: chodzi po podłodze, zawraca przy ścianie, krawędzi, zagrożeniu i znaczniku ':'.
class Crawler extends Enemy {
  constructor(tx, ty) {
    super(tx * 16 + 2, ty * 16 + 8, 12, 8, 1, CFG.SCORE.crawler);
    this.sheet = 'crawler'; this.ox = -2; this.oy = -7;
    this.vx = -CFG.CRAWLER_V; this.anim = (tx % 5) * 0.1;
  }
  update(dt, w) {
    const L = w.level, T = CFG.TILE;
    this.save();
    this.anim += dt;
    if (this.flash > 0) this.flash -= dt;
    this.vy = Math.min(this.vy + CFG.GRAVITY * dt, CFG.MAX_FALL);
    const hit = Phys.moveY(L, this, this.vy * dt, true);
    if (hit) this.vy = 0;
    if (hit === 1) {
      const ahead = this.vx > 0 ? this.x + this.w + 1 : this.x - 1;
      const tx = Math.floor(ahead / T);
      const ty = Math.floor((this.y + this.h - 1) / T);
      const below = Math.floor((this.y + this.h + 1) / T);
      const blocked = L.solid(tx, ty) || L.marker(tx, ty) || TILE_INFO[L.at(tx, ty)].hazard ||
        !(L.solid(tx, below) || L.oneWay(tx, below));
      if (blocked || Phys.moveX(L, this, this.vx * dt)) this.vx = -this.vx;
    }
    this.flip = this.vx < 0;
    this.frame = Math.floor(this.anim * 6) % 2;
  }
}

// Dron: lata poziomo z falowaniem, zawraca przy ścianie i znaczniku ':'.
class Drone extends Enemy {
  constructor(tx, ty) {
    super(tx * 16 + 3, ty * 16 + 4, 10, 8, 2, CFG.SCORE.drone);
    this.sheet = 'drone'; this.ox = -3; this.oy = -3;
    this.baseY = this.y; this.row = ty;
    this.vx = CFG.DRONE_V * (tx % 2 ? 1 : -1);
    this.t = (tx * 0.37) % 6.28;
  }
  update(dt, w) {
    const L = w.level, T = CFG.TILE;
    this.save();
    this.t += dt;
    if (this.flash > 0) this.flash -= dt;
    const nx = this.x + this.vx * dt;
    const tx = Math.floor((this.vx > 0 ? nx + this.w : nx) / T);
    if (L.solid(tx, this.row) || L.marker(tx, this.row)) this.vx = -this.vx; else this.x = nx;
    this.y = this.baseY + Math.sin(this.t * 4.5) * CFG.DRONE_BOB;
    this.frame = Math.floor(this.t * 12) % 2;
  }
}

// Działko: stoi, obraca się do gracza i strzela, gdy widzi go na tej samej wysokości.
class Turret extends Enemy {
  constructor(tx, ty) {
    super(tx * 16 + 2, ty * 16 + 7, 12, 9, 3, CFG.SCORE.turret);
    this.sheet = 'turret'; this.ox = -2; this.oy = -7;
    this.cd = 1 + (tx % 3) * 0.4; this.fireT = 0; this.facing = -1;
  }
  update(dt, w) {
    this.save();
    if (this.flash > 0) this.flash -= dt;
    const pl = w.player;
    if (!pl.dead) this.facing = pl.cx < this.cx ? -1 : 1;
    this.flip = this.facing < 0;
    this.cd -= dt; this.fireT -= dt;
    const gy = this.y + 3;
    if (this.cd <= 0 && !pl.dead && Math.abs(pl.cx - this.cx) < CFG.TURRET_RANGE &&
        Math.abs(pl.cy - gy) < 20 && w.lineOfSight(this.cx, gy, pl.cx)) {
      this.cd = CFG.TURRET_COOLDOWN; this.fireT = 0.15;
      w.spawnEBullet(this.facing > 0 ? this.x + this.w : this.x - 4, this.y + 1, this.facing);
    }
    this.frame = this.fireT > 0 ? 1 : 0;
  }
}

// Strażnik doku (boss): duży robot na gąsienicach. Jeździ tylko po podłodze swojej areny – od ściany do ściany
// (albo do znacznika ':'). Śpi, dopóki gracz nie wejdzie na arenę, a potem w kółko:
//   jazda w stronę gracza → salwa nisko (od połowy życia: nisko, wysoko, nisko) → ostrzeżenie (oko świeci)
//   → szarża do ściany → po uderzeniu chwilę stoi ogłuszony.
// Niski pocisk trzeba przeskoczyć, pod wysokim – zostać na ziemi. Nad szarżującym strażnikiem da się przeskoczyć
// (ma 20 px wysokości), a pomosty nad areną są poza jego zasięgiem. Pancerz z przodu odbija strzały:
// trafia się go w plecy albo wtedy, gdy stoi ogłuszony. Po zniszczeniu zostawia kartę (world.js).
class Boss extends Enemy {
  constructor(tx, ty, level) {
    super(tx * 16 + 2, ty * 16 - 4, 28, 20, CFG.BOSS.HP, CFG.SCORE.boss);
    this.sheet = 'boss'; this.ox = -2; this.oy = -4;
    this.maxHp = this.hp;
    this.facing = -1; this.anim = 0; this.fireT = 0; this.volley = 0;
    this.sleep();
    let a = tx, b = tx;
    while (!this.blocked(level, a - 1, ty)) a--;
    while (!this.blocked(level, b + 1, ty)) b++;
    this.arena = { x0: a * 16, x1: (b + 1) * 16 };          // tor jazdy w pikselach
  }
  blocked(L, tx, ty) {
    return L.solid(tx, ty) || L.solid(tx, ty - 1) || L.marker(tx, ty) || !(L.solid(tx, ty + 1) || L.oneWay(tx, ty + 1));
  }
  get angry() { return this.hp <= this.maxHp / 2; }
  get awake() { return this.state !== 'sleep'; }
  go(state, t) { this.state = state; this.t = t; }
  // strzał z przodu odbija się od pancerza (iskra, brzęk); z tyłu i w czasie ogłuszenia – trafienie
  hit(w, shot) {
    if (shot && this.state !== 'stun' && Math.sign(shot.vx) !== this.facing) {
      w.spark(shot.vx > 0 ? shot.x + shot.w : shot.x, shot.y + 1);
      w.sfx('clank');
      return;
    }
    super.hit(w);
  }
  sleep() { this.go('sleep', 0); }                          // też po śmierci gracza: czeka, aż ten wróci na arenę

  // jazda w granicach toru; true = dojechał do ściany
  move(dt) {
    const nx = this.x + this.vx * dt, a = this.arena;
    if (nx < a.x0) { this.x = a.x0; return true; }
    if (nx + this.w > a.x1) { this.x = a.x1 - this.w; return true; }
    this.x = nx;
    return false;
  }

  update(dt, w) {
    const B = CFG.BOSS, pl = w.player, k = this.angry ? B.ANGRY : 1;
    const face = () => { if (!pl.dead) this.facing = pl.cx < this.cx ? -1 : 1; };
    this.save();
    if (this.flash > 0) this.flash -= dt;
    this.t -= dt; this.fireT -= dt;
    this.vx = 0;
    switch (this.state) {
      case 'sleep':
        if (!pl.dead && pl.cx > this.arena.x0 && pl.cx < this.arena.x1 && Math.abs(pl.cy - this.cy) < 80) {
          face(); this.go('wake', B.WAKE_T);
          w.sfx('roar'); w.shake = 0.5;
        }
        break;
      case 'wake':
        if (this.t <= 0) this.go('walk', B.WALK_T);
        break;
      case 'walk':
        face();
        if (Math.abs(pl.cx - this.cx) > 2) { this.vx = this.facing * B.WALK_V * k; this.move(dt); }   // stoi tylko pod robotem
        if (this.t <= 0) { this.volley = 0; this.go('shoot', 0.2); }
        break;
      case 'shoot':
        face();
        if (this.t > 0) break;
        if (this.volley < (this.angry ? 3 : 2)) {
          const high = this.angry && this.volley === 1;
          const floor = this.y + this.h;
          w.spawnEBullet(this.facing > 0 ? this.x + this.w : this.x - 4, high ? floor - 24 : floor - 9, this.facing);
          this.volley++; this.fireT = 0.12; this.t = B.SHOT_GAP;
        } else {
          face(); this.go('aim', B.AIM_T); w.sfx('alarm');
        }
        break;
      case 'aim':                                           // kierunek szarży jest już ustalony
        if (this.t <= 0) { this.go('charge', 0); w.sfx('charge'); }
        break;
      case 'charge':
        this.vx = this.facing * B.CHARGE_V * k;
        if (this.move(dt)) { this.vx = 0; this.go('stun', B.STUN_T); w.sfx('thud'); w.shake = 0.4; }
        break;
      case 'stun':
        if (this.t <= 0) this.go('walk', B.WALK_T);
        break;
    }
    if (this.vx) this.anim += dt * Math.abs(this.vx) / 30;
    const tread = Math.floor(this.anim * 6) % 2;
    const blink = Math.floor(this.t * 10) % 2;
    this.flip = this.facing < 0;
    this.frame = { sleep: 0, wake: 4 - 3 * blink, walk: 1 + tread, shoot: this.fireT > 0 ? 3 : 1,
      aim: 4 - 3 * blink, charge: 5 + tread, stun: 7 }[this.state];
  }
}

// ======================= pociski =======================
class Shot extends Entity {
  constructor(x, y, dir) {
    super(x, y, 8, 3);
    this.vx = dir * CFG.SHOT_V; this.dist = 0;
    this.sheet = 'shot'; this.flip = dir < 0; this.layer = 'shot';
  }
  update(dt, w) {
    const T = CFG.TILE;
    this.save();
    const dx = this.vx * dt;
    this.x += dx; this.dist += Math.abs(dx);
    this.frame = Math.floor(w.time * 20) % 2;
    const fx = this.vx > 0 ? this.x + this.w : this.x;
    if (w.level.solid(Math.floor(fx / T), Math.floor((this.y + 1) / T))) { this.dead = true; w.spark(fx, this.y + 1); return; }
    if (this.dist > CFG.SHOT_RANGE) { this.dead = true; return; }
    for (const e of w.enemies) {
      if (!e.dead && Phys.overlap(this, e)) { this.dead = true; e.hit(w, this); return; }
    }
  }
}

class EBullet extends Entity {
  constructor(x, y, dir) {
    super(x, y, 4, 4);
    this.vx = dir * CFG.EBULLET_V; this.life = 3;
    this.sheet = 'ebullet'; this.layer = 'shot';
  }
  update(dt, w) {
    const T = CFG.TILE;
    this.save();
    this.x += this.vx * dt;
    this.life -= dt;
    this.frame = Math.floor(w.time * 10) % 2;
    if (this.life <= 0 || w.level.solid(Math.floor(this.cx / T), Math.floor(this.cy / T))) {
      this.dead = true; w.spark(this.cx, this.cy); return;
    }
    if (!w.player.dead && Phys.overlap(this, w.player)) { this.dead = true; w.player.kill(w); }
  }
}

// ======================= otoczenie =======================
const ITEM_KINDS = { o: 'nut', '*': 'crystal', $: 'chip', '&': 'gear', k: 'key', G: 'blaster', J: 'jetpack', F: 'fuel', L: 'life' };
const TREASURE = new Set(['nut', 'crystal', 'chip', 'gear']);

class Item extends Entity {
  constructor(kind, tx, ty) {
    super(tx * 16 + 2, ty * 16 + 2, 12, 12);
    this.kind = kind; this.sheet = 'i_' + kind; this.ox = -2; this.oy = -2;
    this.layer = 'item'; this.anim = 2;                    // klatki z globalnego zegara animacji
    this.baseY = this.y; this.bob = !TREASURE.has(kind); this.respawn = 0;
  }
}

class Door extends Entity {
  constructor(tx, ty) {
    super(tx * 16, (ty - 1) * 16, 16, 32);
    this.sheet = 'door'; this.layer = 'door'; this.state = 'closed'; this.t = 0;
  }
  open(w) { if (this.state === 'closed') { this.state = 'opening'; this.t = 0; w.sfx('door'); } }
  update(dt) {
    this.save();
    if (this.state !== 'opening') return;
    this.t += dt;
    this.frame = Math.min(3, 1 + Math.floor(this.t / 0.15));
    if (this.t > 0.45) { this.state = 'open'; this.frame = 3; }
  }
}

class Checkpoint extends Entity {
  constructor(tx, ty) {
    super(tx * 16 + 4, ty * 16, 8, 16);
    this.sheet = 'checkpoint'; this.ox = -4; this.layer = 'door'; this.active = false;
  }
  update(dt, w) { this.save(); this.frame = this.active ? 1 + (Math.floor(w.time * 4) % 2) : 0; }
}

// Laser: promień od emitera '!' w dół do pierwszej ściany; cyklicznie wł. / ostrzeżenie / wył.
class Laser extends Entity {
  constructor(tx, ty, level, phase) {
    let len = 0;
    while (ty + 1 + len < level.h && !level.solid(tx, ty + 1 + len)) len++;
    super(tx * 16 + 5, (ty + 1) * 16, 6, len * 16);
    this.len = len; this.phase = phase; this.state = 'off'; this.layer = 'beam';
  }
  update(dt, w) {
    const P = CFG.LASER_PERIOD;
    const t = (w.time + this.phase) % P;
    const st = t < CFG.LASER_ON ? 'on' : t > P - CFG.LASER_WARN ? 'warn' : 'off';
    if (st !== this.state) {
      if (st === 'on' && Math.abs(w.player.cx - this.cx) < 160) w.sfx('laser');
      this.state = st;
    }
  }
}

// Ruchoma platforma 32×8: jeździ w poziomie ('h') albo w pionie ('u'), zawraca przy ścianie lub ':'.
class Platform extends Entity {
  constructor(tx, ty, axis) {
    super(tx * 16, ty * 16, 32, 8);
    this.axis = axis; this.dir = axis === 'x' ? 1 : -1; this.dx = 0; this.dy = 0;
    this.sheet = 'platform'; this.layer = 'platform';
  }
  update(dt, w) {
    const L = w.level, T = CFG.TILE;
    this.save();
    const d = this.dir * CFG.PLATFORM_V * dt;
    const blocked = (tx, ty) => L.solid(tx, ty) || L.marker(tx, ty);
    let block = false;
    if (this.axis === 'x') {
      const nx = this.x + d;
      const c = Math.floor((d > 0 ? nx + this.w - 0.01 : nx) / T);
      for (let r = Math.floor(this.y / T); r <= Math.floor((this.y + this.h - 0.01) / T); r++) if (blocked(c, r)) block = true;
      if (block) this.dir = -this.dir; else this.x = nx;
    } else {
      const ny = this.y + d;
      const r = Math.floor((d > 0 ? ny + this.h - 0.01 : ny) / T);
      for (let c = Math.floor(this.x / T); c <= Math.floor((this.x + this.w - 0.01) / T); c++) if (blocked(c, r)) block = true;
      if (block) this.dir = -this.dir; else this.y = ny;
    }
    this.dx = this.x - this.prevX; this.dy = this.y - this.prevY;
    this.frame = Math.floor(w.time * 8) % 2;
  }
}

// ======================= efekty =======================
class Explosion extends Entity {
  constructor(cx, cy) { super(cx - 8, cy - 8, 16, 16); this.sheet = 'explosion'; this.layer = 'fx'; this.t = 0; }
  update(dt) { this.save(); this.t += dt; this.frame = Math.floor(this.t * 14); if (this.frame > 4) this.dead = true; }
}

class Popup extends Entity {
  constructor(cx, y, text, color) { super(cx, y, 0, 0); this.text = text; this.color = color || 'yellow'; this.layer = 'fx'; this.t = 0; }
  update(dt) { this.save(); this.t += dt; this.y -= 18 * dt; if (this.t > 0.9) this.dead = true; }
}

class Particle extends Entity {
  constructor(x, y, vx, vy, color) {
    super(x, y, 2, 2);
    this.vx = vx; this.vy = vy; this.color = color; this.layer = 'fx'; this.t = 0;
    this.life = 0.6 + Math.random() * 0.6;
  }
  update(dt) {
    this.save();
    this.t += dt;
    this.vy += CFG.GRAVITY * 0.6 * dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.t > this.life) this.dead = true;
  }
}
