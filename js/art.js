'use strict';
/* Śrubka – grafika pikselowa, część 1: paleta, bufor pikseli, sprite'y rysowane ręcznie.
   Nie ma tu ani jednego pliku graficznego: wszystko to dane w kodzie.
   gfx.js zamienia te bufory na obrazki (canvas → data URL) i klasy CSS.
   Plik nie używa DOM, więc da się go wczytać w node (dev/check.js). */

// Jeden znak = jeden kolor. '.' = przezroczysty.
const PALETTE = {
  k: '#0f0e17', K: '#262335', g: '#3d3f5c', G: '#6b6f8e', h: '#a3a8c3', W: '#eef0f6',
  o: '#d9661f', O: '#f59a3b', y: '#ffd34d', Y: '#fff3a8',
  c: '#1fa6d9', C: '#6fe3ff', b: '#23408e', B: '#3f74e0',
  r: '#b8242f', R: '#f0484f', p: '#6a2fa6', P: '#b56cf0',
  n: '#1f7a3c', N: '#3fcf5e', M: '#8ff0a4',
  m: '#5a3d2b', u: '#93653f', s: '#0a0c1e',
};

// Bufor pikseli: tablica znaków palety (null = przezroczysty).
class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Array(w * h).fill(null); }
  get(x, y) { return (x < 0 || y < 0 || x >= this.w || y >= this.h) ? null : this.d[y * this.w + x]; }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); return this; }
  hline(x0, x1, y, c) { for (let x = x0; x <= x1; x++) this.set(x, y, c); return this; }
  vline(x, y0, y1, c) { for (let y = y0; y <= y1; y++) this.set(x, y, c); return this; }
  clone() { const p = new Pix(this.w, this.h); p.d = this.d.slice(); return p; }
  // nakłada nieprzezroczyste piksele innego bufora
  blit(src, dx = 0, dy = 0) {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const c = src.d[y * src.w + x];
      if (c !== null) this.set(dx + x, dy + y, c);
    }
    return this;
  }
  flipX() { const p = new Pix(this.w, this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) p.set(this.w - 1 - x, y, this.get(x, y)); return p; }
  flipY() { const p = new Pix(this.w, this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) p.set(x, this.h - 1 - y, this.get(x, y)); return p; }
  // obrys: każdy pusty piksel stykający się bokiem z wypełnionym dostaje kolor c
  outline(c = 'k') {
    const src = this.clone();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (src.get(x, y) !== null) continue;
      if (src.get(x - 1, y) || src.get(x + 1, y) || src.get(x, y - 1) || src.get(x, y + 1)) this.set(x, y, c);
    }
    return this;
  }
  // z tablicy napisów; każdy wiersz musi mieć tę samą długość
  static parse(rows, name = '?') {
    const w = rows[0].length;
    const p = new Pix(w, rows.length);
    rows.forEach((row, y) => {
      if (row.length !== w) throw new Error(`sprite ${name}: wiersz ${y} ma ${row.length} znaków zamiast ${w}`);
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        if (ch === '.') continue;
        if (!(ch in PALETTE)) throw new Error(`sprite ${name}: nieznany kolor '${ch}' (wiersz ${y})`);
        p.set(x, y, ch);
      }
    });
    return p;
  }
}

// Arkusz: klatki (kolumny) × warianty (wiersze), wszystkie tego samego rozmiaru.
function makeSheet(grid) {
  const rows = Array.isArray(grid[0]) ? grid : [grid];
  const fw = rows[0][0].w, fh = rows[0][0].h;
  const cols = Math.max(...rows.map(r => r.length));
  const sheet = new Pix(cols * fw, rows.length * fh);
  rows.forEach((r, j) => r.forEach((f, i) => sheet.blit(f, i * fw, j * fh)));
  return { pix: sheet, fw, fh, cols, rows: rows.length };
}

const E16 = '................';

// ---------- Śrubka (patrzy w prawo; w lewo odwraca go CSS) ----------
const ROBOT_TOP = [
  E16,
  '........R.......',   // żarówka na antenie
  '........G.......',
  '........G.......',
  '....OOOOOOOO....',
  '...OOOOOOOOOO...',
  '...OOKKKKKKKO...',
  '...OOKbbCbCKO...',   // wizjer z oczami
  '...OOKbbCbCKO...',
  '...OOKKKKKKKO...',
  '...oOOOOOOOOo...',
  '....oOOyyOOo....',   // tułów z lampką
  '...GoOOOOOOoG...',   // ramiona
  '....oooooooo....',
];
const ROBOT_BACK = [   // wiersze 6–9 widziane od tyłu (na drabinie)
  '...OOOOOOOOOO...',
  '...OOoOOOOoOO...',
  '...OOoOOOOoOO...',
  '...OOOOOOOOOO...',
];
const ROBOT_LEGS = {
  stand:  ['....GG....GG....', '....KKK...KKK...'],
  stride: ['...GG......GG...', '..KKK......KKK..'],
  pass:   ['......GGGG......', '......KKKKK.....'],
  jump:   ['...GG.....GG....', '...KK......KK...'],
};

function robotFrame(legs, opt = {}) {
  const rows = ROBOT_TOP.slice();
  if (opt.bulb) rows[1] = rows[1].replace('R', opt.bulb);
  if (opt.blink) { rows[7] = '...OOKbbbbbKO...'; rows[8] = '...OOKbbBbBKO...'; }
  if (opt.back) for (let i = 0; i < 4; i++) rows[6 + i] = ROBOT_BACK[i];
  rows.push(...ROBOT_LEGS[legs]);
  return Pix.parse(rows, 'robot').outline('k');
}

// kolejność klatek – używa jej entities.js (Player.frame)
const ROBOT_FRAMES = {
  idle: 0, idle2: 1, blink: 2, run0: 3, run1: 4, jump: 5, fall: 6, climb0: 7, climb1: 8,
};

const SPRITE_ROWS = {
  jetpack: [
    E16, E16, E16, E16, E16, E16, E16, E16, E16,
    '.hh.............',
    '.hG.............',
    '.hG.............',
    '.GG.............',
    '.gG.............',
    '..g.............',
    E16,
  ],
  gun: [
    E16, E16, E16, E16, E16, E16, E16, E16, E16, E16, E16,
    '............hh..',
    '...........GGGhW',
    '............g...',
    E16, E16,
  ],
  flameA: ['.YY.', 'YyyY', '.yy.', '.OO.', '.oo.', '..o.', '....'],
  flameB: ['.YY.', '.yy.', 'YyyY', '.Oo.', '..o.', '.o..', '....'],
  lifeIcon: [
    '........',
    '..OOOO..',
    '.OKKKKO.',
    '.OKCKCO.',
    '.OKKKKO.',
    '.oOOOOo.',
    '..oooo..',
    '........',
  ],
  // ---------- wrogowie ----------
  crawlerA: [
    E16, E16, E16, E16, E16, E16, E16,
    '.....PPPPP......',
    '...PPPPPPPPP....',
    '..PPPpPPPpPPP...',
    '..PPPPPPPPPPPRR.',
    '..pppppppppppRR.',
    '..GGGGGGGGGGGGG.',
    '...h..h..h..h...',
    '..h..h..h..h....',
    E16,
  ],
  crawlerB: [
    E16, E16, E16, E16, E16, E16, E16,
    '.....PPPPP......',
    '...PPPPPPPPP....',
    '..PPPpPPPpPPP...',
    '..PPPPPPPPPPPRR.',
    '..pppppppppppRR.',
    '..GGGGGGGGGGGGG.',
    '...h..h..h..h...',
    '....h..h..h..h..',
    E16,
  ],
  droneA: [
    E16,
    '..hhhhh.hhhhh...',
    '.......GG.......',
    '.....BBBBBB.....',
    '....BBBBBBBB....',
    '...BBBKKKKBBB...',
    '...BBKRRyRKBB...',
    '...BBKRRRRKBB...',
    '...BBBKKKKBBB...',
    '....bBBBBBBb....',
    '.....bbbbbb.....',
    '......G..G......',
    '......c..c......',
    E16, E16, E16,
  ],
  droneB: [
    E16,
    '......hhhh......',
    '.......GG.......',
    '.....BBBBBB.....',
    '....BBBBBBBB....',
    '...BBBKKKKBBB...',
    '...BBKRyRRKBB...',
    '...BBKRRRRKBB...',
    '...BBBKKKKBBB...',
    '....bBBBBBBb....',
    '.....bbbbbb.....',
    '......G..G......',
    '......C..C......',
    E16, E16, E16,
  ],
  turretA: [
    E16, E16, E16, E16, E16, E16, E16,
    '......hhhh......',
    '.....hGGGGh.....',
    '....hGGRRGGhhhh.',
    '....GGGGGGGGGGW.',
    '....GGGGGGGG....',
    '...gggggggggg...',
    '..gggggggggggg..',
    '..KKKKKKKKKKKK..',
    '..KKKKKKKKKKKK..',
  ],
  turretB: [
    E16, E16, E16, E16, E16, E16, E16,
    '......hhhh......',
    '.....hGGGGh.....',
    '....hGGyyGGhhhhy',
    '....GGGGGGGGGGWy',
    '....GGGGGGGG....',
    '...gggggggggg...',
    '..gggggggggggg..',
    '..KKKKKKKKKKKK..',
    '..KKKKKKKKKKKK..',
  ],
  shotA: ['.cCCCCc.', 'cCWWWWCc', '.cCCCCc.'],
  shotB: ['..cCCc..', 'cCWWWWWc', '..cCCc..'],
  ebulletA: ['.RR.', 'RyyR', 'RyyR', '.RR.'],
  ebulletB: ['.rr.', 'rYYr', 'rYYr', '.rr.'],
  // ---------- znajdźki ----------
  nutA: [
    E16, E16, E16, E16, E16,
    '......hhhh......',
    '.....hWhhhG.....',
    '....hWh..hGG....',
    '....hhh..GGG....',
    '.....hGGGGG.....',
    '......GGGG......',
    E16, E16, E16, E16, E16,
  ],
  nutB: [
    E16, E16, E16, E16, E16,
    '......hhhh......',
    '.....hhhWhG.....',
    '....hhh..WGG....',
    '....hhh..GGG....',
    '.....hGGGGG.....',
    '......GGGG......',
    E16, E16, E16, E16, E16,
  ],
  crystalA: [
    E16, E16, E16, E16,
    '.....CCCCCC.....',
    '....CWCCCCWC....',
    '...cCCCCCCCCc...',
    '....cCCCCCCc....',
    '.....cCCCCc.....',
    '......cCCc......',
    '.......cc.......',
    E16, E16, E16, E16, E16,
  ],
  crystalB: [
    E16, E16, E16, E16,
    '.....CCCCCC.....',
    '....CCCWCCCC....',
    '...cCCCCCCWCc...',
    '....cCCCCCCc....',
    '.....cCCCCc.....',
    '......cCCc......',
    '.......cc.......',
    E16, E16, E16, E16, E16,
  ],
  chipA: [
    E16, E16, E16, E16,
    '.....y.y.y......',
    '....NNNNNNN.....',
    '...yNnnnnnNy....',
    '....NnKKKnN.....',
    '...yNnKKKnNy....',
    '....NnnnnnN.....',
    '...yNNNNNNNy....',
    '.....y.y.y......',
    E16, E16, E16, E16,
  ],
  chipB: [
    E16, E16, E16, E16,
    '.....y.y.y......',
    '....NNNNNNN.....',
    '...yNnnnnnNy....',
    '....NnKCKnN.....',
    '...yNnCWCnNy....',
    '....NnnnnnN.....',
    '...yNNNNNNNy....',
    '.....y.y.y......',
    E16, E16, E16, E16,
  ],
  gearA: [
    E16, E16, E16,
    '.......yy.......',
    '...y..yyyy..y...',
    '...yyyyyyyyyy...',
    '....yyYYYYyy....',
    '..yyyYy..yYyyy..',
    '..yyyYy..yYyyy..',
    '....yyYYYYyy....',
    '...yyyyyyyyyy...',
    '...y..yyyy..y...',
    '.......yy.......',
    E16, E16, E16,
  ],
  gearB: [
    E16, E16, E16,
    '.......yy.......',
    '...y..yyyy..y...',
    '...yyyyyyyyyy...',
    '....yyWYYYyy....',
    '..yyyYy..yYyyy..',
    '..yyyYy..yYyyy..',
    '....yyYYYYyy....',
    '...yyyyyyyyyy...',
    '...y..yyyy..y...',
    '.......yy.......',
    E16, E16, E16,
  ],
  keyA: [
    E16, E16, E16, E16,
    '...WWWWWWWWWW...',
    '...WRRRRRRRRW...',
    '...WRRRRRRRRW...',
    '...WWWWWWWWWW...',
    '...WyyWhhhhhW...',
    '...WyyWWWWWWW...',
    '...hhhhhhhhhh...',
    E16, E16, E16, E16, E16,
  ],
  keyB: [
    E16, E16, E16, E16,
    '...WWWWWWWWWW...',
    '...WRRRRRRYRW...',
    '...WRRRRRYRRW...',
    '...WWWWWWWWWW...',
    '...WyyWhhhhhW...',
    '...WyyWWWWWWW...',
    '...hhhhhhhhhh...',
    E16, E16, E16, E16, E16,
  ],
  blasterA: [
    E16, E16, E16, E16, E16, E16,
    '...GGGGGGGGGh...',
    '..GhhhhhhhhhCW..',
    '..GGGGCCGGGGG...',
    '..GGG...........',
    '..GGG...........',
    '..gg............',
    E16, E16, E16, E16,
  ],
  blasterB: [
    E16, E16, E16, E16, E16, E16,
    '...GGGGGGGGGh...',
    '..GhhhhhhhhhCW..',
    '..GGGGWCGGGGG...',
    '..GGG...........',
    '..GGG...........',
    '..gg............',
    E16, E16, E16, E16,
  ],
  jetpackA: [
    E16, E16, E16,
    '.....hh..hh.....',
    '....hWGhhWGh....',
    '....hGGhhGGh....',
    '....hGGhhGGh....',
    '....hGGRRGGh....',
    '....hGGRRGGh....',
    '....hGGhhGGh....',
    '....hGGhhGGh....',
    '.....gg..gg.....',
    '.....oo..oo.....',
    E16, E16, E16,
  ],
  jetpackB: [
    E16, E16, E16,
    '.....hh..hh.....',
    '....hWGhhWGh....',
    '....hGGhhGGh....',
    '....hGGhhGGh....',
    '....hGGyyGGh....',
    '....hGGyyGGh....',
    '....hGGhhGGh....',
    '....hGGhhGGh....',
    '.....gg..gg.....',
    '.....oo..oo.....',
    E16, E16, E16,
  ],
  fuel: [
    E16, E16, E16,
    '.....GGG........',
    '....RRRRRRR.....',
    '...RRRRRRRRR....',
    '...RRyyyyRRR....',
    '...RRyRRRRRR....',
    '...RRyyyRRRR....',
    '...RRyRRRRRR....',
    '...RRyRRRRRR....',
    '...RRRRRRRRR....',
    '...rrrrrrrrr....',
    E16, E16, E16,
  ],
  lifeA: [
    E16, E16,
    '......hhhh......',
    '....NNNNNNNN....',
    '....NMNNNNNN....',
    '....NMNNWNNN....',
    '....NMNWWWNN....',
    '....NMNNWNNN....',
    '....NMNNNNNN....',
    '....NMNNNNNN....',
    '....NNNNNNNN....',
    '....nnnnnnnn....',
    '....nnnnnnnn....',
    E16, E16, E16,
  ],
  lifeB: [
    E16, E16,
    '......hhhh......',
    '....NNNNNNNN....',
    '....NMNNNNNN....',
    '....NMNNYNNN....',
    '....NMNYYYNN....',
    '....NMNNYNNN....',
    '....NMNNNNNN....',
    '....NMNNNNNN....',
    '....NNNNNNNN....',
    '....nnnnnnnn....',
    '....nnnnnnnn....',
    E16, E16, E16,
  ],
  checkpoint: [
    E16,
    '......hhhh......',
    '.....hRRRRh.....',
    '.....hRRRRh.....',
    '......hhhh......',
    '.......GG.......',
    '.......GG.......',
    '.......GG.......',
    '.......GG.......',
    '.......GG.......',
    '.......GG.......',
    '.......GG.......',
    '.......GG.......',
    '.....gggggg.....',
    '....GGGGGGGG....',
    '....gggggggg....',
  ],
};

// Sprite z SPRITE_ROWS, z obrysem albo bez.
function spr(name, outline = true) {
  const p = Pix.parse(SPRITE_ROWS[name], name);
  return outline ? p.outline('k') : p;
}

// Zamienia kolor w kopii bufora (np. lampka punktu kontrolnego).
function recolor(p, from, to) {
  const q = p.clone();
  q.d = q.d.map(c => (c === from ? to : c));
  return q;
}

// Strażnik doku (boss): 32×24, przodem w prawo. Prostokąt kolizji to x 2–29, y 4–23 (nad nim tylko antena).
// opt: eye – kolor oka, lamp – lampa na antenie, tread – faza gąsienic (0/1), muzzle – błysk z działa,
// smoke – dym z tyłu (szarża), stun – zgaszone oko i iskry.
function bossFrame(opt = {}) {
  const p = new Pix(32, 24);
  const eye = opt.eye || 'R';
  const dots = (list, c) => list.forEach(([x, y]) => p.set(x, y, c));
  // antena z lampą
  p.vline(7, 1, 4, 'h').rect(6, 0, 3, 2, opt.lamp || 'r');
  // kadłub: jasny wierzch, ciemniejszy spód, nity, pas ostrzegawczy
  p.rect(3, 5, 17, 12, 'G').hline(4, 19, 5, 'h').vline(3, 6, 16, 'g').rect(3, 13, 22, 4, 'g');
  dots([[5, 7], [10, 7], [15, 7]], 'h');
  for (let x = 3; x < 26; x++) p.set(x, 12, (x >> 1) % 2 ? 'y' : 'K');
  p.rect(5, 9, 3, 2, 'r');                                  // tylne światło
  // kabina ze ściętym przodem: pancerne „czoło”, wąski wizjer, kratka
  for (let y = 3; y < 12; y++) p.hline(17, Math.min(28, 22 + y), y, 'G');
  p.hline(17, 24, 3, 'h');
  for (let y = 5; y < 7; y++) p.hline(19, Math.min(28, 22 + y), y, 'g');
  p.rect(20, 7, 9, 2, 'K').hline(23, 27, 7, eye).hline(24, 27, 8, eye);
  if (!opt.stun) p.set(27, 7, 'W');
  dots([[22, 10], [24, 10], [26, 10]], 'K');
  // działo nisko z przodu
  p.rect(24, 13, 6, 3, 'g').hline(24, 29, 13, 'h');
  dots([[30, 14]], 'K');
  if (opt.muzzle) { p.rect(30, 12, 2, 5, 'y'); p.rect(31, 13, 1, 3, 'Y'); }
  // gąsienice: obudowa, koła, bieżnik przesuwany o fazę
  p.rect(2, 17, 28, 6, 'K').hline(3, 28, 17, 'g').hline(3, 28, 22, 'k');
  for (let i = 0; i < 5; i++) { p.rect(4 + i * 5, 19, 3, 2, 'G'); p.set(5 + i * 5, 19, 'h'); }
  for (let x = 3; x < 29; x++) if ((x + (opt.tread ? 2 : 0)) % 4 === 0) { p.set(x, 17, 'h'); p.set(x, 22, 'g'); }
  if (opt.smoke) { p.rect(0, 13, 2, 2, 'g'); dots([[1, 11], [0, 16]], 'G'); }
  if (opt.stun) { dots([[12, 2], [21, 1]], 'y'); dots([[16, 1]], 'C'); dots([[14, 3]], 'W'); }
  return p.outline('k');
}

// Arkusze z postaciami i przedmiotami. Część proceduralną dopisuje art_proc.js.
const ART = { sheets: {} };

ART.buildSprites = function () {
  const S = ART.sheets;
  const R = robotFrame;
  S.robot = makeSheet([
    R('stand'), R('stand', { bulb: 'y' }), R('stand', { blink: true }),
    R('stride'), R('pass'), R('jump'), R('stride', { bulb: 'y' }),
    R('stride', { back: true }), R('pass', { back: true }),
  ]);
  S.jetpackOn = makeSheet([spr('jetpack')]);
  S.gunOn = makeSheet([spr('gun')]);
  S.flame = makeSheet([spr('flameA', false), spr('flameB', false)]);
  S.lifeIcon = makeSheet([spr('lifeIcon')]);
  S.crawler = makeSheet([spr('crawlerA'), spr('crawlerB')]);
  S.drone = makeSheet([spr('droneA'), spr('droneB')]);
  S.turret = makeSheet([spr('turretA'), spr('turretB')]);
  // klatki strażnika: 0 sen, 1–2 jazda, 3 strzał, 4 ostrzeżenie, 5–6 szarża, 7 ogłuszenie
  S.boss = makeSheet([
    bossFrame({ eye: 'g', lamp: 'g' }), bossFrame(), bossFrame({ tread: 1 }), bossFrame({ muzzle: true }),
    bossFrame({ eye: 'Y', lamp: 'R' }), bossFrame({ eye: 'Y', lamp: 'R', smoke: true }),
    bossFrame({ eye: 'Y', lamp: 'R', smoke: true, tread: 1 }), bossFrame({ eye: 'K', lamp: 'g', stun: true }),
  ]);
  S.shot = makeSheet([spr('shotA', false), spr('shotB', false)]);
  S.ebullet = makeSheet([spr('ebulletA', false), spr('ebulletB', false)]);
  for (const n of ['nut', 'crystal', 'chip', 'gear', 'key', 'blaster', 'jetpack', 'life']) {
    S['i_' + n] = makeSheet([spr(n + 'A'), spr(n + 'B')]);
  }
  S.i_fuel = makeSheet([spr('fuel'), spr('fuel')]);
  const cp = spr('checkpoint');
  S.checkpoint = makeSheet([cp, recolor(cp, 'R', 'N'), recolor(cp, 'R', 'M')]);
};
