'use strict';
/* Bot do trybu pokazowego: wylicza przejście poziomów i zapisuje nagrania klawiszy do js/demo_data.js.
   Użycie: node dev/bot.js [numery poziomów, np. 3 5]   (domyślnie wszystkie; pozostałe nagrania zostają bez zmian)

   Jak to działa:
   - Gra symuluje świat stałym krokiem i bez losowości, więc bot może ją „przewijać”: klonuje cały świat
     (gracz, wrogowie, pociski, lasery, platformy) i sprawdza, co się stanie po wciśnięciu danych klawiszy.
   - Poziom dzielimy na etapy: najpierw potrzebny sprzęt (blaster, plecak), potem karta, na końcu wyjście,
     a z blasterem w ręku także „zniszcz działko” dla działek leżących po drodze.
   - Każdy etap to przeszukiwanie A*: ruch = 8 kroków symulacji z jednym zestawem klawiszy
     (bieg, skok krótki / długi, drabina, zeskok, plecak, czekanie) albo czekanie na platformę.
     Strzał to odruch: bot strzela, gdy wróg jest przed nim na linii strzału.
   - Heurystyka: odległość do celu po siatce kafelków z przybliżoną fizyką (skok najwyżej 2 pola w górę,
     drabiny, pomosty, jazda platformą i windą w jej tempie; z plecakiem – lot w dowolną stronę) plus kara
     za wrogów na linii strzału. Czekanie na platformę liczy się jak jeden ruch – jest nieuniknione.
     W etapie „zniszcz działko” celem są pola, z których da się je trafić (ten sam rząd, w zasięgu blastera,
     bez przeszkody), a życie tego działka liczy się zawsze, nie tylko na jego linii strzału.
     W etapie „pokonaj strażnika” (karta pojawia się dopiero po walce) celem jest podłoga jego toru, a heurystyka
     to jego życie plus czas do najbliższej chwili, w której da się go trafić (ogłuszenie albo plecy w szarży).
   - Ruch, po którym robot ginie (wróg, laser, kolce, kwas, upadek), odpada. Od dronów bot trzyma
     dodatkowy margines 1,5 px, bo ich falowanie liczy Math.sin, który w innych przeglądarkach może się
     różnić na ostatnim bicie. Cel etapu (np. karta) liczy się dopiero wtedy, gdy z tego miejsca robot
     może jeszcze przeżyć kilka kolejnych ruchów – inaczej następny etap zaczynałby się w pułapce.
   - Gotowe nagranie jest jeszcze raz odtwarzane od początku poziomu (tak jak w grze) i sprawdzane. */
const fs = require('fs');
const path = require('path');
const { load } = require('./load');

const g = load(['config.js', 'art.js', 'art_proc.js', 'levels.js', 'level.js', 'physics.js', 'entities.js', 'world.js', 'demo.js']);
const { CFG, LEVELS, World, Level, Phys, Demo, DEMO_BIT: BIT } = g.get('({ CFG, LEVELS, World, Level, Phys, Demo, DEMO_BIT })');

const DT = CFG.STEP, T = CFG.TILE;
const CHUNK = 8;                         // tyle kroków symulacji trwa jeden ruch bota
// Waga heurystyki (A* ważone) i limit rozwinięć. Najpierw szukamy trasy prawie najkrótszej;
// jeśli to za trudne, kolejne próby są coraz bardziej zachłanne.
const TRIES = [{ weight: 1.6, limit: 40000 }, { weight: 3, limit: 120000 }, { weight: 6, limit: 400000 }];
// Walka ze strażnikiem trwa kilka cykli, a postęp mierzą trafienia, nie droga – od razu zachłannie.
const BOSS_TRIES = TRIES.slice(2);
const WAIT_MAX = 16 * 60;                // najdłuższe czekanie na platformę
const TRACE = !!process.env.BOT_TRACE;    // BOT_TRACE=1: po porażce wypisz, gdzie przeszukiwanie spędziło czas
const DATA_FILE = path.join(__dirname, '..', 'js', 'demo_data.js');

// ---------------- klonowanie świata ----------------
// Głęboka kopia z zachowaniem klas i wspólnych odwołań (gracz.platform wskazuje na obiekt z w.platforms).
// Mapa poziomu się nie zmienia, więc jest wspólna.
function deepClone(root) {
  const memo = new Map();
  const cl = o => {
    if (o === null || typeof o !== 'object') return o;
    if (o instanceof Level) return o;
    let c = memo.get(o);
    if (c) return c;
    if (Array.isArray(o)) {
      c = new Array(o.length); memo.set(o, c);
      for (let i = 0; i < o.length; i++) c[i] = cl(o[i]);
      return c;
    }
    c = Object.create(Object.getPrototypeOf(o)); memo.set(o, c);
    for (const k of Object.keys(o)) c[k] = cl(o[k]);
    return c;
  };
  return cl(root);
}

function cloneWorld(w) {
  w.fx.length = 0;                       // efekty (wybuchy, napisy) nie wpływają na rozgrywkę
  return deepClone(w);
}

// ---------------- odruchy i bezpieczeństwo ----------------
const isTurret = e => e.constructor.name === 'Turret';
const isBoss = e => e.constructor.name === 'Boss';
function wantFire(w, dir) {
  const p = w.player;
  if (!p.hasGun || p.climbing) return false;
  const facing = dir || p.facing;
  const sy = p.y + 6;
  for (const e of w.enemies) {
    const dx = (e.cx - p.cx) * facing;
    if (dx <= 0 || dx > CFG.SHOT_RANGE - 20) continue;
    if (e.y + e.h + 2 < sy || e.y - 2 > sy + 3) continue;
    if (w.lineOfSight(p.cx, sy + 1, e.cx)) return true;
  }
  return false;
}

function droneTooClose(w) {
  const p = w.player, m = 1.5;
  const body = { x: p.x + 1 - m, y: p.y + 1 - m, w: p.w - 2 + 2 * m, h: p.h - 2 + 2 * m };
  return w.enemies.some(e => e.constructor.name === 'Drone' && Phys.overlap(body, e));
}

// Czy jakaś platforma jest tuż obok gracza (można na nią wejść albo wskoczyć).
function platformClose(w) {
  const p = w.player;
  return w.platforms.some(pf => pf !== p.platform && Math.abs(pf.y - (p.y + p.h)) < 40 &&
    Math.max(pf.x - (p.x + p.w), p.x - (pf.x + pf.w)) < 28);
}

// Jeden ruch: kroki symulacji z podanymi klawiszami (plus odruch strzału).
// plan to tablica klawiszy na kolejne kroki albo { waitPlatform: true } – stanie w miejscu, aż podjedzie platforma.
// Zwraca { bits, dead, goal } – bits to klawisze faktycznie użyte w każdym kroku.
function run(w, plan, prev, goalFn) {
  const bits = [];
  const n = plan.waitPlatform ? WAIT_MAX : plan.length;
  for (let i = 0; i < n; i++) {
    if (plan.waitPlatform && i > 0 && platformClose(w)) break;
    let b = plan.waitPlatform ? 0 : plan[i];
    const dir = (b & BIT.right ? 1 : 0) - (b & BIT.left ? 1 : 0);
    if (wantFire(w, dir)) b |= BIT.fire;
    w.update(DT, Demo.input(b, prev));
    w.events.length = 0;
    w.fx.length = 0;
    bits.push(b); prev = b;
    if (w.player.dead || droneTooClose(w)) return { bits, dead: true };
    if (goalFn(w)) return { bits, goal: true };
  }
  return { bits };
}

// ---------------- ruchy do wyboru ----------------
function actions(w, prev) {
  const p = w.player, L = w.level;
  const hold = (b, n = CHUNK) => new Array(n).fill(b);
  // wciśnięcie skoku: jeśli skok był trzymany, najpierw jeden krok puszczenia (wciśnięcie = zmiana stanu)
  const press = (d, holdN, extra = 0) => {
    const out = [];
    if (prev & BIT.jump) out.push(d);
    while (out.length < CHUNK) out.push(out.length - (prev & BIT.jump ? 1 : 0) < holdN ? d | BIT.jump | extra : d);
    return out;
  };
  const D = [0, BIT.left, BIT.right];
  const acts = [];
  const col = Math.floor(p.cx / T), feet = Math.floor((p.y + p.h - 0.01) / T), mid = Math.floor(p.cy / T);

  if (p.climbing) {
    acts.push(hold(BIT.up), hold(BIT.down), hold(0), hold(BIT.left), hold(BIT.right));
    acts.push(press(BIT.left, CHUNK), press(BIT.right, CHUNK));
    return acts;
  }
  for (const d of D) acts.push(hold(d));                              // bieg albo czekanie
  if (p.jumping && (prev & BIT.jump)) for (const d of D) acts.push(hold(d | BIT.jump));   // dłuższy skok
  if (p.onGround || p.coyote > 0) {
    for (const d of D) acts.push(press(d, CHUNK));
    acts.push(press(BIT.left, 3), press(BIT.right, 3));                // krótki skok
  }
  const ladderHere = L.ladder(col, feet) || L.ladder(col, mid);
  if (ladderHere) acts.push(hold(BIT.up));
  if (ladderHere || (p.onGround && L.ladder(col, feet + 1))) acts.push(hold(BIT.down));
  if (p.onGround && Phys.onOneWay(L, p) && !L.ladder(col, feet + 1)) acts.push(press(0, 3, BIT.down));   // zeskok z pomostu
  if (p.hasJet && p.fuel > 0) for (const d of D) acts.push(hold(d | BIT.jet));
  // długie czekanie jako jeden ruch: inaczej każdy krok czekania byłby osobnym stanem do sprawdzenia.
  // Na platformę poziomą czeka się na jej wysokości, na windę – obok jej szybu, gdziekolwiek akurat jest.
  const waitable = pf => pf.axis === 'y' ? Math.abs(pf.cx - p.cx) < 64
    : Math.abs(pf.cx - p.cx) < 240 && Math.abs(pf.y - (p.y + p.h)) < 40;
  if (p.onGround && !p.platform && w.platforms.some(waitable) && !platformClose(w)) acts.push({ waitPlatform: true });
  return acts;
}

// ---------------- heurystyka: odległość do celu w krokach symulacji ----------------
const RUN_F = T / CFG.RUN_MAX * 60;                                    // ok. 10,7 kroku na pole
function platformStands(w) {
  const cells = new Set();
  for (const p0 of w.platforms) {
    const p = deepClone(p0);
    for (let i = 0; i < 60 * 40; i++) {
      p.update(DT, { level: w.level, time: 0 });
      const r = Math.floor((p.y - 0.01) / T);
      for (let c = Math.floor(p.x / T); c <= Math.floor((p.x + p.w - 0.01) / T); c++) cells.add(c + ',' + r);
    }
  }
  return cells;
}

// Graf pól: (kolumna, wiersz stóp, zapas skoku). Zapas skoku = ile pól jeszcze w górę (0–2)
// i ile w bok (0–4) da się przelecieć w powietrzu; na podłodze i drabinie odnawia się, spadanie dokłada ruch w bok.
// Z plecakiem zapas jest nieograniczony (paliwo pomijamy – pilnuje go symulacja).
const UPS = 2, SIDE = 4;
function makeField(w, target, jet, stands) {
  const L = w.level, W = L.w, H = L.h, B = jet ? 1 : (UPS + 1) * (SIDE + 1);
  const pass = (c, r) => c >= 0 && c < W && r >= 0 && r < H && !L.solid(c, r) && !'^v~'.includes(L.at(c, r));
  const support = (c, r) => L.solid(c, r + 1) || L.oneWay(c, r + 1) || stands.has(c + ',' + r);
  const grounded = (c, r) => support(c, r) || L.ladder(c, r);
  // po samej trasie platformy się jedzie, nie biegnie: 16 px przy 32 px/s = 30 kroków na pole (w bok i w górę)
  const ride = (c, r) => stands.has(c + ',' + r) && !L.solid(c, r + 1) && !L.oneWay(c, r + 1);
  const RIDE_F = T / CFG.PLATFORM_V * 60;
  const id = (c, r, b) => (r * W + c) * B + b;
  const bud = (u, s) => u * (SIDE + 1) + s;
  const FULL = bud(UPS, SIDE);
  const N = W * H * B;
  const rev = Array.from({ length: N }, () => []);
  const edge = (from, c, r, b, cost) => {
    if (pass(c, r)) rev[id(c, r, jet || grounded(c, r) ? (jet ? 0 : FULL) : b)].push(from, cost);
  };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (!pass(c, r)) continue;
    for (let b = 0; b < B; b++) {
      const from = id(c, r, b);
      if (jet) {
        edge(from, c - 1, r, 0, RUN_F); edge(from, c + 1, r, 0, RUN_F);
        edge(from, c, r - 1, 0, 10); edge(from, c, r + 1, 0, L.oneWay(c, r + 1) ? 10 : 5);
        continue;
      }
      // Z platformy skok nie daje zapasu w bok: platforma i tak jedzie swoim tempem, a podskakując nad kwasem
      // nie da się jej wyprzedzić. Bez tego heurystyka uznawałaby skakanie wzdłuż trasy za szybsze od jazdy.
      const gr = grounded(c, r), onRide = ride(c, r);
      const u = gr ? UPS : Math.floor(b / (SIDE + 1)), s = gr ? (onRide ? 0 : SIDE) : b % (SIDE + 1);
      if (gr || s > 0) for (const dc of [-1, 1]) edge(from, c + dc, r, bud(u, gr ? Math.max(0, s - 1) : s - 1), onRide && ride(c + dc, r) ? RIDE_F : RUN_F);
      if (L.ladder(c, r) || L.ladder(c, r - 1)) edge(from, c, r - 1, FULL, 15);
      else if (u > 0) edge(from, c, r - 1, bud(u - 1, s), ride(c, r) && ride(c, r - 1) ? RIDE_F : RUN_F);   // winda jedzie powoli
      if (L.ladder(c, r + 1)) edge(from, c, r + 1, FULL, 15);
      else edge(from, c, r + 1, bud(0, Math.min(SIDE, s + 1)), L.oneWay(c, r + 1) ? 10 : 5);
    }
  }
  // Dijkstra od celu po krawędziach odwróconych
  const dist = new Float64Array(N).fill(Infinity);
  const heap = new Heap();
  for (const t of [].concat(target)) for (let b = 0; b < B; b++) { dist[id(t.c, t.r, b)] = 0; heap.push(0, id(t.c, t.r, b)); }
  while (heap.size) {
    const [d, v] = heap.pop();
    if (d > dist[v]) continue;
    const list = rev[v];
    for (let i = 0; i < list.length; i += 2) {
      const u = list[i], nd = d + list[i + 1];
      if (nd < dist[u]) { dist[u] = nd; heap.push(nd, u); }
    }
  }
  return p => {
    const c = Math.max(0, Math.min(W - 1, Math.floor(p.cx / T)));
    const r = Math.max(0, Math.min(H - 1, Math.floor((p.y + p.h - 0.01) / T)));
    let b = 0;
    if (!jet) b = p.onGround || p.climbing || p.vy < -150 ? FULL : p.vy < 0 ? bud(1, 3) : bud(0, 2);
    const d = dist[id(c, r, b)];
    return Number.isFinite(d) ? d : 5000;
  };
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = [k[0], v[0]];
    const lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

// ---------------- klucz stanu (te same klucze = ten sam stan, drugi raz go nie rozwijamy) ----------------
// Położenie i prędkość gracza w przybliżeniu + to, co zmienia się w czasie tuż obok niego
// (wrogowie, pociski, faza lasera, platforma, paliwo). Tylko w pobliżu – inaczej każdy krok czekania
// byłby nowym stanem i przeszukiwanie utonęłoby w wariantach. Platformy liczą się z daleka, bo na nie
// się czeka (z plecakiem także w powietrzu); długie czekanie na platformę z ziemi to osobny ruch.
function stateKey(w, prev) {
  const p = w.player;
  const near = (o, dx, dy) => Math.abs(o.cx - p.cx) < dx && Math.abs(o.cy - p.cy) < dy;
  const parts = [
    Math.round(p.x / 3), Math.round(p.y / 3), Math.round(p.vx / 30), Math.round(p.vy / 60),
    (p.onGround ? 1 : 0) | (p.climbing ? 2 : 0) | (p.jumping ? 4 : 0) | (prev & BIT.jump ? 8 : 0) |
      (p.hasKey ? 16 : 0) | (p.hasGun ? 32 : 0) | (p.hasJet ? 64 : 0),
    p.hasJet ? Math.round(p.fuel * 2) : 0,
    w.enemies.reduce((n, e) => n + e.hp, 0),                         // trafienia we wrogów to trwały postęp
  ];
  for (const e of w.enemies) {
    if (isBoss(e)) {                                                  // strażnik: zawsze – faza i zegar mówią, co zaraz zrobi
      parts.push('B' + Math.floor(e.x / 4) + e.state + Math.floor(e.t * 7.5) + '.' + e.volley + (e.facing > 0 ? '+' : '-'));
    } else if (isTurret(e)) {                                         // działko: liczy się tylko, gdy może strzelić
      if (near(e, CFG.TURRET_RANGE + 24, 32)) parts.push('t' + e.hp + '.' + Math.floor(e.cd / 0.5));
    } else if (near(e, 80, 56)) {
      parts.push(e.sheet[0] + Math.floor(e.x / 8) + '.' + Math.floor(e.y / 8) + (e.vx > 0 ? '+' : '-') + e.hp);
    }
  }
  for (const b of w.ebullets) if (near(b, 100, 32)) parts.push('b' + Math.floor(b.x / 16) + '.' + Math.floor(b.y / 16));
  for (const l of w.lasers) {
    if (Math.abs(l.cx - p.cx) < 56 && p.y + p.h > l.y - 40 && p.y < l.y + l.h) {
      parts.push('l' + Math.floor(((w.time + l.phase) % CFG.LASER_PERIOD) / 0.25));
      break;                              // wszystkie lasery mają wspólny zegar
    }
  }
  // Platforma tuż obok liczy się dokładnie (od niej zależy skok); na dalszą czeka się osobnym ruchem,
  // więc jej położenie pomijamy – inaczej każdy skok w miejscu podczas czekania byłby nowym stanem.
  for (const pf of w.platforms) {
    if (pf === p.platform) parts.push('P' + pf.dir);
    else if (near(pf, 72, 56)) parts.push('p' + Math.floor(pf.x / 8) + '.' + Math.floor(pf.y / 8) + pf.dir);
  }
  for (const it of w.items) if (it.kind === 'fuel' && near(it, 64, 64)) parts.push('f' + (it.visible ? 0 : Math.ceil(it.respawn)));
  return parts.join(',');
}

// Działko na linii strzału to kłopot: strzela w plecy, gdy robot czeka (na platformę, na laser).
// Każde jego życie dolicza się do heurystyki, więc bot woli je zestrzelić albo się od niego oddalić.
function threat(w, target) {
  const p = w.player;
  if (!p.hasGun) return 0;
  let hp = 0;
  for (const e of w.enemies) {
    if (target && isBoss(e) && target(e)) { hp += e.hp; continue; }
    if (!isTurret(e)) continue;
    // działko, które jest celem etapu, liczy się zawsze – wejście na jego linię strzału nie może być karą,
    // bo tylko stamtąd da się je zestrzelić
    if (target && target(e)) hp += e.hp;
    else if (Math.abs(e.cy - p.cy) < 24 && Math.abs(e.cx - p.cx) < 200 && w.lineOfSight(p.cx, p.y + 7, e.cx)) hp += e.hp;
  }
  return hp * 60;
}

// Ile sekund do chwili, w której strażnika da się trafić: stoi ogłuszony albo robot jest za jego plecami
// (w czasie ostrzeżenia i szarży strażnik się nie obraca). Bez tego heurystyka stałaby w miejscu przez cały
// cykl, w którym pancerz odbija strzały, a z tym czekanie na okno jest postępem, jak jazda windą.
function bossWait(w) {
  const b = w.boss, B = CFG.BOSS, p = w.player;
  if (!b || b.dead) return 0;
  const k = b.angry ? B.ANGRY : 1, shots = b.angry ? 3 : 2;
  const behind = Math.sign(p.cx - b.cx) === -b.facing;
  const wall = b.facing > 0 ? b.arena.x1 - (b.x + b.w) : b.x - b.arena.x0;
  const charge = d => d / (B.CHARGE_V * k);
  const avg = charge((b.arena.x1 - b.arena.x0 - b.w) / 2);
  const volley = 0.2 + shots * B.SHOT_GAP;
  switch (b.state) {
    case 'stun': return 0;
    case 'charge': return behind ? 0 : charge(wall);
    case 'aim': return behind ? 0 : Math.max(0, b.t) + charge(wall);
    case 'shoot': return Math.max(0, b.t) + (shots - b.volley) * B.SHOT_GAP + B.AIM_T + avg;
    case 'walk': return Math.max(0, b.t) + volley + B.AIM_T + avg;
    case 'wake': return Math.max(0, b.t) + B.WALK_T + volley + B.AIM_T + avg;
    default: return B.WAKE_T + B.WALK_T + volley + B.AIM_T + avg;
  }
}

// Czy z tego stanu istnieje ciąg `depth` ruchów, po którym robot żyje.
const SAFE_DEPTH = 4;
function survives(w, prev, depth) {
  if (depth === 0) return true;
  for (const plan of actions(w, prev)) {
    const w2 = cloneWorld(w);
    const r = run(w2, plan, prev, () => false);
    if (!r.dead && survives(w2, r.bits[r.bits.length - 1], depth - 1)) return true;
  }
  return false;
}

// ---------------- przeszukiwanie jednego etapu ----------------
// Węzeł w kolejce nie trzyma własnej kopii świata (za dużo pamięci): ma rodzica i klawisze ruchu,
// a świat odtwarza się przy rozwijaniu. Rodzic oddaje swój świat, gdy wszystkie dzieci zejdą z kolejki.
function searchLeg(start, prev0, goalFn, fields, { weight: WEIGHT, limit: MAX_EXPAND }) {
  const h = w => (w.player.hasJet && w.player.fuel > 0.2 ? fields.jet : fields.walk)(w.player) + threat(w, fields.target) +
    (fields.extra ? fields.extra(w) : 0);
  const t0 = Date.now();
  const best = new Map();
  const open = new Heap();
  const root = { parent: null, bits: [], g: 0, w: start, prev: prev0, live: 0 };
  open.push(WEIGHT * h(start), root);
  let expanded = 0, generated = 0, bestH = { h: Infinity };
  const trace = new Map();
  const release = n => { if (n.parent && --n.parent.live === 0 && n.parent.parent) n.parent.w = null; };
  while (open.size) {
    const [, n] = open.pop();
    if (best.get(n.key) < n.g) { release(n); continue; }
    if (!n.w) {
      n.w = cloneWorld(n.parent.w);
      run(n.w, n.bits, n.parent.prev, () => false);
    }
    release(n);
    if (++expanded > MAX_EXPAND) break;
    if (TRACE) { const p = n.w.player, k = Math.floor(p.cx / T) + ',' + Math.floor(p.cy / T); trace.set(k, (trace.get(k) || 0) + 1); }
    for (const plan of actions(n.w, n.prev)) {
      const w2 = cloneWorld(n.w);
      const r = run(w2, plan, n.prev, goalFn);
      if (r.dead) continue;
      generated++;
      // Czekanie na platformę liczy się jak jeden zwykły ruch: i tak jest nieuniknione, a liczone w całości
      // sprawiałoby, że A* najpierw sprawdzałby każdy skok w miejscu, jaki da się zrobić w tym czasie.
      const cost = plan.waitPlatform ? Math.min(CHUNK, r.bits.length) : r.bits.length;
      const child = { parent: n, bits: r.bits, g: n.g + cost, prev: r.bits[r.bits.length - 1], live: 0 };
      // Cel zaliczony tylko wtedy, gdy da się z niego jeszcze uciec – np. karta wzięta między dwoma pełzakami
      // pod kolcami bywa pułapką i następny etap nie miałby żadnego ruchu.
      if (r.goal && !survives(w2, child.prev, SAFE_DEPTH)) continue;
      if (r.goal) {
        const frames = [];
        for (let m = child; m; m = m.parent) frames.unshift(...m.bits);
        console.log(`    rozwinięto ${expanded}, wygenerowano ${generated}, ${((Date.now() - t0) / 1000).toFixed(1)} s obliczeń, ${(frames.length / 60).toFixed(1)} s gry`);
        return { frames, w: w2, prev: child.prev };
      }
      const hc = h(w2);
      if (hc < bestH.h) bestH = { h: hc, g: child.g, p: { cx: w2.player.cx, cy: w2.player.cy } };
      child.key = stateKey(w2, child.prev);
      if (best.has(child.key) && best.get(child.key) <= child.g) continue;
      best.set(child.key, child.g);
      n.live++;
      open.push(child.g + WEIGHT * hc, child);
    }
    if (n.live === 0 && n.parent) n.w = null;
    if (expanded % 20000 === 0 && bestH.p) {
      const p = bestH.p;
      console.log(`    … ${expanded} rozwiniętych, w kolejce ${open.size}, g ${n.g}, ${((Date.now() - t0) / 1000).toFixed(0)} s; ` +
        `najbliżej celu: pole (${(p.cx / T).toFixed(1)}, ${(p.cy / T).toFixed(1)}), h ${bestH.h.toFixed(0)}, g ${bestH.g}`);
    }
  }
  console.log(`    porażka po ${expanded} rozwinięciach`);
  if (TRACE) console.log('    najczęściej rozwijane pola:', [...trace].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${k}:${v}`).join(' '));
  return null;
}

// ---------------- cały poziom ----------------
// Etapy: sprzęt (blaster, plecak – bliższy pierwszy), karta, wyjście. Jeśli bot ma blaster, przed etapem wstawiamy
// „zniszcz działko” dla każdego działka leżącego po drodze: działko strzela w plecy, a czekanie
// (na platformę, na laser) obok niego kończy się źle. Etap działka, którego nie da się zniszczyć, pomijamy.
const cellOf = e => ({ c: Math.floor(e.cx / T), r: Math.floor(e.cy / T) });

function planGoals(w0, fieldTo, jetTo) {
  const st = w0.level.start;
  const far = it => Math.abs(it.cx / T - st.tx) + Math.abs(it.cy / T - st.ty);
  const gear = ['blaster', 'jetpack'].map(k => w0.items.find(it => it.kind === k)).filter(Boolean).sort((a, b) => far(a) - far(b));
  const key = w0.items.find(it => it.kind === 'key');
  // Kartę może mieć strażnik: wtedy najpierw etap „boss”, a pole karty wyjdzie dopiero po walce (cell: null).
  const boss = !key && w0.boss ? { name: 'boss', cell: cellOf(w0.boss) } : null;
  const base = [...gear.map(it => ({ name: it.kind, cell: cellOf(it) })), ...(boss ? [boss] : []),
    { name: 'key', cell: key ? cellOf(key) : null },
    { name: 'door', cell: { c: Math.floor(w0.door.cx / T), r: Math.floor((w0.door.y + w0.door.h - 1) / T) } }];
  const turrets = w0.enemies.filter(isTurret).map(e => ({ name: `turret@${Math.floor(e.x / T)},${Math.floor(e.y / T)}`, cell: cellOf(e) }));
  const dist = (field, cell) => field({ cx: cell.c * T + 8, y: cell.r * T + 3, h: CFG.P_H, onGround: true });
  // odległość z pola from do pola to: pieszo, a po zdobyciu plecaka – krótsza z dróg pieszej i w locie
  let jet = false;
  const distTo = (to, from) => {
    const d = dist(fieldTo(to), from);
    return jet && jetTo ? Math.min(d, dist(jetTo(to), from)) : d;
  };
  const goals = [];
  let from = { c: st.tx, r: st.ty }, gun = false;
  for (const g of base) {
    if (!g.cell) { goals.push(g); continue; }                         // karta od strażnika: leży tam, gdzie on
    const direct = gun ? distTo(g.cell, from) : 0;
    if (gun && direct < 5000) {                                      // 5000 = nieosiągalne: nie wiadomo, co jest „po drodze”
      const onWay = turrets.filter(t => !t.used)
        .map(t => ({ t, a: distTo(t.cell, from), b: distTo(g.cell, t.cell) }))
        .filter(x => x.a + x.b <= direct * 1.2 + 150)
        .sort((x, y) => x.a - y.a);
      for (const x of onWay) { x.t.used = true; goals.push(x.t); }
    }
    goals.push(g);
    from = g.cell;
    if (g.name === 'blaster') gun = true;
    if (g.name === 'jetpack') jet = true;
  }
  return goals;
}

// Działko o nazwie turret@x,y (pole, na którym stoi).
function turretMatch(name) {
  const [tx, ty] = name.slice(7).split(',').map(Number);
  return e => isTurret(e) && Math.floor(e.x / T) === tx && Math.floor(e.y / T) === ty;
}

// Pola, z których bot zestrzeli działko: ten sam rząd (strzał na wysokości działka), w zasięgu blastera,
// bez ściany ani skrzyni pomiędzy, z podłożem pod nogami.
function firingCells(L, cell) {
  const out = [];
  const reach = Math.floor((CFG.SHOT_RANGE - 20) / T) - 1;
  for (const dir of [-1, 1]) {
    for (let k = 1; k <= reach; k++) {
      const c = cell.c + dir * k;
      if (c < 0 || c >= L.w || L.solid(c, cell.r)) break;
      if ('^v~'.includes(L.at(c, cell.r))) continue;
      if (L.solid(c, cell.r + 1) || L.oneWay(c, cell.r + 1)) out.push({ c, r: cell.r });
    }
  }
  return out.length ? out : [cell];
}

function goalDone(name) {
  if (name === 'boss') return w => !w.boss || w.boss.dead;
  if (name.startsWith('turret@')) {
    const match = turretMatch(name);
    return w => !w.enemies.some(match);
  }
  return { blaster: w => w.player.hasGun, jetpack: w => w.player.hasJet, key: w => w.player.hasKey, door: w => w.finished }[name];
}

// opts (do badania bota): tries – inne próby niż TRIES, stopAfter – zakończ po tym etapie
function solveLevel(i, opts = {}) {
  const w0 = new World(i);
  const stands = platformStands(w0);
  const walkFields = new Map();
  const fieldTo = cell => {
    const k = cell.c + ',' + cell.r;
    if (!walkFields.has(k)) walkFields.set(k, makeField(w0, cell, false, stands));
    return walkFields.get(k);
  };
  const jetFields = new Map();
  const jetTo = cell => {
    const k = cell.c + ',' + cell.r;
    if (!jetFields.has(k)) jetFields.set(k, makeField(w0, cell, true, stands));
    return jetFields.get(k);
  };
  const plan = planGoals(w0, fieldTo, jetTo);
  const goals = [];
  let w = w0, prev = 0;
  const frames = [];
  for (const goal of plan) {
    if (!goal.cell) {                                                 // karta zostawiona przez strażnika
      const it = w.items.find(it => it.kind === goal.name);
      if (!it) { console.log(`    brak celu: ${goal.name}`); return null; }
      goal.cell = cellOf(it);
    }
    let fields = { walk: fieldTo(goal.cell), jet: jetTo(goal.cell) };
    if (goal.name.startsWith('turret@')) {
      const cells = firingCells(w0.level, goal.cell);
      fields = { walk: makeField(w0, cells, false, stands), jet: makeField(w0, cells, true, stands), target: turretMatch(goal.name) };
    }
    if (goal.name === 'boss') {                                       // walczy się z podłogi toru strażnika
      const b = w0.boss, r = goal.cell.r, cells = [];
      for (let c = b.arena.x0 / T; c < b.arena.x1 / T; c++) cells.push({ c, r });
      fields = { walk: makeField(w0, cells, false, stands), jet: makeField(w0, cells, true, stands), target: isBoss,
        extra: w => bossWait(w) * 60 };
    }
    console.log(`  etap: ${goal.name} (pole ${goal.cell.c},${goal.cell.r})`);
    const done = goalDone(goal.name);
    let r = null;
    if (done(w)) r = { frames: [], w, prev };                         // np. działko zestrzelone po drodze
    const tries = opts.tries || (goal.name === 'boss' ? BOSS_TRIES : TRIES);
    for (const t of tries) {
      if (r) break;
      if (t !== tries[0]) console.log(`    nowa próba: waga ${t.weight}`);
      r = searchLeg(cloneWorld(w), prev, done, fields, t);
    }
    if (!r && goal.name.startsWith('turret@')) { console.log('    pomijam ten etap'); continue; }
    if (!r) return null;
    goals.push(goal.name);
    frames.push(...r.frames);
    w = r.w; prev = r.prev;
    if (goal.name === opts.stopAfter) break;
  }
  return { goals, frames };
}

// Odtworzenie nagrania od początku poziomu – dokładnie tak, jak robi to gra.
function replay(i, frames) {
  const w = new World(i);
  let prev = 0;
  for (let f = 0; f < frames.length; f++) {
    w.update(DT, Demo.input(frames[f], prev));
    prev = frames[f];
    w.events.length = 0;
    if (w.player.dead) return { ok: false, why: `robot ginie w kroku ${f}` };
  }
  return w.finished ? { ok: true, w } : { ok: false, why: 'nagranie nie kończy się w drzwiach' };
}

function readData() {
  if (!fs.existsSync(DATA_FILE)) return [];
  return load(['demo_data.js']).get('DEMO_RUNS').map(r => r && { goals: [...r.goals], runs: [...r.runs] });
}

// Zapis jednego poziomu; pozostałe nagrania czytamy z pliku tuż przed zapisem (można liczyć kilka poziomów naraz).
function writeData(i, rec) {
  const recs = readData();
  recs[i] = rec;
  for (let k = 0; k < recs.length; k++) if (recs[k] === undefined) recs[k] = null;
  const lines = [
    "'use strict';",
    '/* Śrubka – nagrania trybu pokazowego. PLIK GENEROWANY: node dev/bot.js (opis formatu w js/demo.js). */',
    '',
    'const DEMO_RUNS = [',
  ];
  recs.forEach((r, i) => {
    if (!r) { lines.push('  null,'); return; }
    lines.push(`  // ${i + 1}. ${LEVELS[i].name}: ${(Demo.decode(r.runs).length / 60).toFixed(1)} s`);
    lines.push(`  { goals: ${JSON.stringify(r.goals).replace(/","/g, '", "')}, runs: [`);
    for (let k = 0; k < r.runs.length; k += 16) lines.push('    ' + r.runs.slice(k, k + 16).join(', ') + ',');
    lines.push('  ] },');
  });
  lines.push('];', '');
  fs.writeFileSync(DATA_FILE, lines.join('\n'));
}

function main() {
  const want = process.argv.slice(2).map(Number).filter(n => n >= 1 && n <= LEVELS.length);
  const todo = want.length ? want.map(n => n - 1) : LEVELS.map((_, i) => i);
  let failed = false;
  for (const i of todo) {
    console.log(`poziom ${i + 1}: ${LEVELS[i].name}`);
    const t0 = Date.now();
    const sol = solveLevel(i);
    if (!sol) { console.log('  BŁĄD: bot nie znalazł przejścia'); failed = true; continue; }
    const check = replay(i, sol.frames);
    if (!check.ok) { console.log('  BŁĄD: ' + check.why); failed = true; continue; }
    const rec = { goals: sol.goals, runs: Demo.encode(sol.frames) };
    console.log(`  gotowe: ${(sol.frames.length / 60).toFixed(1)} s gry, ${rec.runs.length} odcinków, ` +
      `znajdźki ${check.w.treasure}/${check.w.totalTreasure}, obliczenia ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    writeData(i, rec);
  }
  process.exit(failed ? 1 : 0);
}

if (require.main === module) main();
module.exports = { replay, solveLevel, planGoals, makeField, platformStands, cloneWorld, searchLeg, World, CFG };
