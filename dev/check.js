'use strict';
/* Kontrola gry bez przeglądarki: node dev/check.js [numery poziomów, np. 7 9]   (domyślnie wszystkie)
   1) grafika się buduje (sprite'y mają poprawne wiersze),
   2) każdy poziom się wczytuje i ma start, kartę (albo strażnika, który ją zostawia) i wyjście,
   3) przeszukanie osiągalności prawdziwą fizyką gracza: z każdego miejsca, w którym da się stać,
      próbujemy zestawu ruchów (chód, skoki, drabina, zeskok, plecak) i zapisujemy, gdzie gracz wylądował.
      Ruchome platformy zastępujemy pomostami wzdłuż ich trasy (przybliżenie), wrogów i lasery pomijamy.
   4) każdy poziom przez 60 s z losowym sterowaniem – szukamy wyjątków,
   5) napisy: wszystkie znaki są w foncie, podpowiedzi mieszczą się w panelu,
   6) pokaz: nagranie bota z js/demo_data.js, odtworzone od startu, kończy się w drzwiach bez śmierci. */
const { load } = require('./load');
const bot = require('./bot');

const g = load(['config.js', 'art.js', 'art_proc.js', 'levels.js', 'level.js', 'physics.js', 'entities.js', 'world.js', 'demo_data.js', 'demo.js']);
const { CFG, LEVELS, World, Player, Phys, Demo, DEMO_RUNS } = g.get('({ CFG, LEVELS, World, Player, Phys, Demo, DEMO_RUNS })');

let failed = false;
const fail = msg => { failed = true; console.log('  BŁĄD: ' + msg); };

g.get('ART.buildAll()');
console.log('grafika: OK');

const DT = CFG.STEP;
const NO_INPUT = { left: false, right: false, up: false, down: false, jump: false, jumpPressed: false, upPressed: false, fire: false, jet: false };

function platformPaths(w) {
  const L = w.level;
  for (const p of w.platforms) {
    const cells = new Set();
    for (let i = 0; i < 60 * 40; i++) {
      p.update(DT, { level: L, time: 0 });
      cells.add(`${Math.floor(p.x / 16)},${Math.floor(p.y / 16)}`);
      cells.add(`${Math.floor((p.x + 31) / 16)},${Math.floor(p.y / 16)}`);
    }
    for (const c of cells) {
      const [tx, ty] = c.split(',').map(Number);
      if ('.:,~'.includes(L.grid[ty][tx])) L.grid[ty][tx] = '=';   // także w kosmosie i tuż nad kwasem
    }
  }
}

function checkLevel(i) {
  const w = new World(i);
  const L = w.level;
  const items = w.items;
  let key = items.findIndex(it => it.kind === 'key');
  // Kartę ma strażnik: zostawia ją tam, gdzie zginie, czyli w dowolnym polu swojego toru.
  // Każde z tych pól musi być osiągalne – zamiast karty sprawdzamy więc cały tor.
  const bossCells = [];
  if (key < 0 && w.boss) {
    const b = w.boss, ty = Math.floor((b.y + b.h - 1) / 16);
    for (let tx = b.arena.x0 / 16; tx < b.arena.x1 / 16; tx++) {
      bossCells.push(items.length);
      items.push({ kind: 'bossKey', x: tx * 16 + 2, y: ty * 16 + 2, w: 12, h: 12 });
    }
    checkBoss(i);
  } else if (key < 0) fail('brak karty dostępu');
  if (!w.door) { fail('brak wyjścia'); return; }
  if (L.solid(Math.floor(w.door.x / 16), Math.floor(w.door.y / 16))) fail('nad drzwiami jest ściana');
  const hasJet = items.some(it => it.kind === 'jetpack');
  platformPaths(w);

  const fake = { level: L, platforms: [], shots: [], sfx() {}, spawnShot() {} };
  const macros = [];
  for (const dir of [-1, 1]) macros.push({ dir, run: 14 });
  for (const dir of [-1, 0, 1]) for (const run of [0, 12]) for (const hold of [4, 60]) macros.push({ dir, run, hold });
  macros.push({ climb: -1 }, { climb: 1 }, { drop: true });
  if (hasJet) for (const dir of [-1, 0, 1]) for (const jet of [15, 40, 80, 150]) if (dir || jet < 150) macros.push({ dir, run: 0, jet });

  const touched = new Set();
  const doorReach = { ok: false };
  const seen = new Set();
  const queue = [];
  const push = (x, y, jet) => {
    const k = `${Math.round(x / 6)},${Math.round(y)},${jet ? 1 : 0}`;
    if (seen.has(k)) return;
    seen.add(k); queue.push({ x, y, jet });
    const pl = { x, y, w: CFG.P_W, h: CFG.P_H };
    // stoi w drzwiach: środek na wprost drzwi, stopy na ich progu (nie piętro niżej pod drzwiami)
    if (Math.abs(x + CFG.P_W / 2 - w.door.cx) < 6 && Math.abs(y + CFG.P_H - (w.door.y + w.door.h)) < 1) doorReach.ok = true;
  };

  function simulate(s, m) {
    const pl = new Player(s.x, s.y);
    pl.invuln = 0; pl.onGround = true; pl.hasJet = s.jet; pl.fuel = 99;
    let airborne = false;
    for (let f = 0; f < 300; f++) {
      const inp = Object.assign({}, NO_INPUT);
      if (m.climb) { inp.up = m.climb < 0; inp.down = m.climb > 0; if (f > 0 && !pl.climbing) { inp.up = inp.down = false; } }
      else if (m.drop) { inp.down = f < 3; inp.jumpPressed = f === 0; inp.jump = f < 3; }
      else {
        const active = m.hold || m.jet ? true : f < m.run;
        if (active && m.dir < 0) inp.left = true;
        if (active && m.dir > 0) inp.right = true;
        if (m.hold && f >= m.run) { inp.jumpPressed = f === m.run; inp.jump = f < m.run + m.hold; }
        if (m.jet && f < m.jet) inp.jet = true;
      }
      pl.update(DT, inp, fake);
      if (pl.y > L.ph + 24 || L.hazardAt(pl)) return null;
      items.forEach((it, idx) => { if (Phys.overlap(pl, it)) touched.add(idx); });
      if (!pl.onGround && !pl.climbing) airborne = true;
      if (m.climb && f > 0 && !pl.climbing && pl.onGround) return pl;
      if (m.climb && f === 0 && !pl.climbing) return null;
      if (!m.climb && f > 2 && pl.onGround && (airborne || f >= m.run) && Math.abs(pl.vx) < 1 && !inp.left && !inp.right) return pl;
      if (!m.climb && pl.onGround && airborne && f > 2) {          // wylądował – dohamuj bez wejścia
        for (let k = 0; k < 40 && Math.abs(pl.vx) > 0.5; k++) {
          pl.update(DT, NO_INPUT, fake);
          if (pl.y > L.ph + 24 || L.hazardAt(pl)) return null;
        }
        return pl.onGround ? pl : null;
      }
    }
    return pl.onGround ? pl : null;
  }

  // gracz zaczyna nad podłogą – niech stanie
  const start = new Player(w.player.x, w.player.y);
  for (let f = 0; f < 30; f++) start.update(DT, NO_INPUT, fake);
  push(start.x, start.y, false);
  let sims = 0;
  while (queue.length) {
    const s = queue.shift();
    items.forEach((it, idx) => { if (Phys.overlap({ x: s.x, y: s.y, w: CFG.P_W, h: CFG.P_H }, it)) touched.add(idx); });
    const gotJet = s.jet || [...touched].some(idx => items[idx].kind === 'jetpack');
    for (const m of macros) {
      if (m.jet && !gotJet) continue;
      sims++;
      const r = simulate({ x: s.x, y: s.y, jet: gotJet }, m);
      if (r && r.onGround) push(r.x, r.y, gotJet);
    }
  }
  const treasure = items.filter(it => ['nut', 'crystal', 'chip', 'gear'].includes(it.kind));
  const got = [...touched].filter(idx => ['nut', 'crystal', 'chip', 'gear'].includes(items[idx].kind)).length;
  const missing = items.filter((it, idx) => !touched.has(idx)).map(it => `${it.kind}@${Math.floor(it.x / 16)},${Math.floor(it.y / 16)}`);
  console.log(`  ${L.w}×${L.h}, stanów ${seen.size}, symulacji ${sims}; znajdźki ${got}/${treasure.length}` +
    (missing.length ? `; nieosiągalne: ${missing.join(' ')}` : ''));
  if (key >= 0 && !touched.has(key)) fail('karta dostępu nieosiągalna');
  const lost = bossCells.filter(idx => !touched.has(idx)).map(idx => Math.floor(items[idx].x / 16));
  if (lost.length) fail(`strażnik może zostawić kartę poza zasięgiem (kolumny ${lost.join(', ')})`);
  if (!doorReach.ok) fail('wyjście nieosiągalne');
}

// Strażnik: budzi się, gdy gracz wejdzie na arenę, a zniszczony zostawia kartę na podłodze swojego toru.
function checkBoss(i) {
  const w = new World(i), b = w.boss;
  if (b.arena.x1 - b.arena.x0 < 64) fail('tor strażnika jest krótszy niż 4 pola');
  w.update(DT, NO_INPUT);
  if (b.awake) fail('strażnik budzi się, zanim gracz wejdzie na arenę');
  w.player.x = b.arena.x0 + 8;
  w.player.y = b.y + b.h - CFG.P_H;
  w.player.invuln = 99;
  w.update(DT, NO_INPUT);
  if (!b.awake) fail('strażnik nie budzi się, gdy gracz jest na arenie');
  for (let n = b.hp; n > 0; n--) b.hit(w);
  w.update(DT, NO_INPUT);
  const key = w.items.find(it => it.kind === 'key');
  if (!b.dead || !key) { fail('zniszczony strażnik nie zostawia karty'); return; }
  const kx = Math.floor(key.cx / 16), ky = Math.floor(key.cy / 16);
  if (!w.level.solid(kx, ky + 1)) fail(`karta od strażnika wisi w powietrzu (${kx},${ky})`);
  console.log(`  strażnik: tor ${(b.arena.x1 - b.arena.x0) / 16} pól, ${b.maxHp} trafień, karta zostaje w (${kx},${ky})`);
}

function smoke(i) {
  const w = new World(i);
  let seed = 1234 + i;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let inp = Object.assign({}, NO_INPUT);
  let deaths = 0;
  for (let f = 0; f < 60 * 60; f++) {
    if (f % 20 === 0) {
      inp = { left: rnd() < 0.3, right: rnd() < 0.5, up: rnd() < 0.15, down: rnd() < 0.1, jump: rnd() < 0.4,
        jumpPressed: false, upPressed: false, fire: rnd() < 0.5, jet: rnd() < 0.3 };
      inp.jumpPressed = inp.jump; inp.upPressed = inp.up;
    } else { inp.jumpPressed = false; inp.upPressed = false; }
    w.player.hasGun = true; w.player.hasJet = true; w.player.fuel = 2;
    w.update(DT, inp);
    for (const e of w.events) if (e.type === 'died') { deaths++; w.respawn(); }
    w.events.length = 0;
  }
  console.log(`  test losowy: 60 s bez wyjątków, śmierci: ${deaths}`);
}

// Napisy: każdy znak musi mieć glif w foncie (inaczej pokaże się „?”), podpowiedź mieści się w panelu wstępu.
// Nazwy i podpowiedzi bierzemy z LEVELS, a literały z kodu zgrubnie: napisy bez małych liter, z co najmniej dwiema wielkimi.
function checkTexts() {
  const fs = require('fs'), path = require('path');
  const t = load(['config.js', 'art.js', 'art_proc.js', 'levels.js', 'gfx.js']);
  const { FONT_INDEX, wrapText, textWidth } = t.get('({ FONT_INDEX, wrapText, textWidth })');
  const texts = new Set();
  for (const def of LEVELS) { texts.add(def.name); texts.add(def.hint.replace(/\n/g, ' ')); }
  for (const f of ['ui.js', 'game.js', 'world.js', 'demo.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
    for (const m of src.matchAll(/'([^'\n]*)'|`([^`]*)`/g)) {
      const str = (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, '').replace(/\\n/g, ' ');
      if (!/\p{Ll}/u.test(str) && (str.match(/\p{Lu}/gu) || []).length >= 2) texts.add(str);
    }
  }
  const missing = new Set();
  for (const str of texts) for (const ch of str) if (!FONT_INDEX.has(ch)) missing.add(ch);
  if (missing.size) fail('znaki bez glifu w foncie: ' + [...missing].join(' '));
  for (const def of LEVELS) for (const line of wrapText(def.hint, 216)) {
    if (textWidth(line) > 216) fail(`za długi wiersz podpowiedzi (${textWidth(line)} px): ${line}`);
  }
  console.log(`napisy: ${texts.size} sprawdzonych` + (missing.size ? '' : ', wszystkie znaki są w foncie'));
}
checkTexts();

// Nagranie bota musi pasować do obecnej mapy i fizyki – po ich zmianie trzeba je wyliczyć od nowa.
function checkDemo(i) {
  const rec = DEMO_RUNS[i];
  if (!rec) { fail(`brak nagrania pokazu – uruchom: node dev/bot.js ${i + 1}`); return; }
  const frames = Demo.decode(rec.runs);
  const r = bot.replay(i, frames);
  if (!r.ok) fail(`pokaz: ${r.why} – wylicz go od nowa: node dev/bot.js ${i + 1}`);
  else console.log(`  pokaz bota: ${(frames.length / 60).toFixed(1)} s, kończy się w drzwiach`);
}

const only = process.argv.slice(2).map(Number).filter(n => n >= 1 && n <= LEVELS.length);
LEVELS.forEach((def, i) => {
  if (only.length && !only.includes(i + 1)) return;
  console.log(`poziom ${i + 1}: ${def.name}`);
  try { checkLevel(i); smoke(i); checkDemo(i); } catch (e) { fail(e.stack); }
});
process.exit(failed ? 1 : 0);
