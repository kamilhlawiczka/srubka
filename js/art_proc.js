'use strict';
/* Śrubka – grafika pikselowa, część 2: rzeczy generowane kodem.
   Autotiling: ściana ma 16 wariantów zależnie od tego, z których stron (góra, prawo, dół, lewo)
   sąsiaduje z pustym polem. Bit 1 = góra odsłonięta, 2 = prawo, 4 = dół, 8 = lewo. */

// Prosty generator liczb pseudolosowych (mulberry32) – ta sama grafika przy każdym uruchomieniu.
function rng(seed) {
  return function () {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function metalTile(mask) {
  const p = new Pix(16, 16).rect(0, 0, 16, 16, 'g');
  p.hline(1, 14, 1, 'G'); p.vline(1, 1, 14, 'G');        // faza płyty
  p.hline(1, 14, 14, 'K'); p.vline(14, 1, 14, 'K');
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { p.set(x, y, 'h'); p.set(x + 1, y + 1, 'K'); }
  if (mask & 1) { p.hline(0, 15, 0, 'h'); p.hline(0, 15, 1, 'G'); p.hline(0, 15, 2, 'g'); }
  if (mask & 8) p.vline(0, 0, 15, 'G');
  if (mask & 2) p.vline(15, 0, 15, 'k');
  if (mask & 4) p.hline(0, 15, 15, 'k');
  if ((mask & 9) === 9) p.set(0, 0, 'W');
  return p;
}

function rockTile(mask, v) {
  const r = rng(7001 + v * 131);
  const p = new Pix(16, 16).rect(0, 0, 16, 16, 'm');
  for (let i = 0; i < 9; i++) {                          // grudki
    const x = (r() * 15) | 0, y = (r() * 15) | 0;
    p.set(x, y, 'u'); p.set(x + 1, y, 'u'); p.set(x, y + 1, 'K'); p.set(x + 1, y + 1, 'K');
  }
  for (let i = 0; i < 14; i++) p.set((r() * 16) | 0, (r() * 16) | 0, r() < 0.5 ? 'K' : 'u');
  if (mask & 1) {
    for (let x = 0; x < 16; x++) {
      const d = (r() * 2) | 0;
      p.set(x, 0, d ? 'O' : 'u'); p.set(x, 1, 'u'); p.set(x, 2, d ? 'm' : 'u'); p.set(x, 3, 'K');
    }
  }
  if (mask & 8) p.vline(0, (mask & 1) ? 1 : 0, 15, 'K');
  if (mask & 2) p.vline(15, 0, 15, 'k');
  if (mask & 4) { p.hline(0, 15, 15, 'k'); p.hline(0, 15, 14, 'K'); }
  return p;
}

function crateTile() {
  const p = new Pix(16, 16).rect(0, 0, 16, 16, 'u');
  for (let i = 0; i < 16; i++) { p.set(i, i, 'm'); p.set(15 - i, i, 'm'); }
  p.rect(0, 0, 16, 2, 'm').rect(0, 14, 16, 2, 'm').rect(0, 0, 2, 16, 'm').rect(14, 0, 2, 16, 'm');
  p.hline(0, 15, 0, 'y'); p.vline(0, 0, 15, 'y');
  p.hline(0, 15, 15, 'k'); p.vline(15, 0, 15, 'k');
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) p.set(x, y, 'h');
  return p;
}

function girderTile() {
  const p = new Pix(16, 16);
  p.hline(0, 15, 0, 'h'); p.hline(0, 15, 1, 'G');
  for (let y = 2; y <= 4; y++) for (let x = 0; x < 16; x++) if ((x + y) % 6 === 0 || (x - y + 12) % 6 === 0) p.set(x, y, 'G');
  p.hline(0, 15, 5, 'G'); p.hline(0, 15, 6, 'k');
  return p;
}

function ladderTile() {
  const p = new Pix(16, 16);
  p.vline(2, 0, 15, 'h'); p.vline(3, 0, 15, 'G'); p.vline(12, 0, 15, 'h'); p.vline(13, 0, 15, 'G');
  for (const y of [2, 7, 12]) { p.hline(4, 11, y, 'h'); p.hline(4, 11, y + 1, 'g'); }
  return p;
}

function spikesTile() {
  const p = new Pix(16, 16);
  for (let i = 0; i < 3; i++) {
    const cx = i * 5 + 3;
    for (let y = 5; y <= 14; y++) {
      const half = Math.round(((y - 5) / 9) * 2.4);
      for (let x = cx - half; x <= cx + half; x++) p.set(x, y, x < cx ? 'h' : x === cx ? 'W' : 'G');
    }
  }
  p.hline(0, 15, 15, 'g');
  return p.outline('k');
}

function acidTile(frame, surface) {
  const p = new Pix(16, 16);
  for (let x = 0; x < 16; x++) {
    const wy = surface ? 4 + Math.round(Math.sin((x / 16 + frame / 4) * Math.PI * 2) * 1.2) : -2;
    if (surface) { p.set(x, wy, 'M'); p.set(x, wy + 1, 'N'); }
    for (let y = wy + 2; y < 16; y++) p.set(x, y, 'n');
  }
  const bubbles = [[3, 13], [10, 9], [7, 15], [13, 14]];
  for (const [bx, by] of bubbles) {
    const y = by - frame * 3;
    if (y > (surface ? 7 : 0)) p.set(bx, y, 'N');
  }
  return p;
}

function emitterTile() {
  const p = new Pix(16, 16);
  p.rect(2, 0, 12, 6, 'G'); p.hline(2, 13, 0, 'h'); p.hline(2, 13, 5, 'K');
  p.rect(4, 6, 8, 2, 'g'); p.rect(6, 8, 4, 2, 'R'); p.set(7, 8, 'W');
  return p.outline('k');
}

function beamTile(frame, warn) {
  const p = new Pix(16, 16);
  if (warn) {
    for (let y = frame; y < 16; y += 2) { p.set(7, y, 'r'); p.set(8, y, 'r'); }
  } else {
    p.vline(7, 0, 15, 'W'); p.vline(8, 0, 15, frame ? 'Y' : 'W');
    p.vline(6, 0, 15, 'R'); p.vline(9, 0, 15, 'R');
    if (!frame) { p.vline(5, 0, 15, 'r'); p.vline(10, 0, 15, 'r'); }
  }
  return p;
}

// Okno: ramka tylko od strony, gdzie sąsiad nie jest oknem; środek przezroczysty (widać gwiazdy).
function windowTile(mask) {
  const p = new Pix(16, 16);
  if (mask & 1) { p.hline(0, 15, 0, 'g'); p.hline(0, 15, 1, 'G'); }
  if (mask & 4) { p.hline(0, 15, 15, 'g'); p.hline(0, 15, 14, 'h'); }
  if (mask & 8) { p.vline(0, 0, 15, 'g'); p.vline(1, 0, 15, 'G'); }
  if (mask & 2) { p.vline(15, 0, 15, 'g'); p.vline(14, 0, 15, 'G'); }
  return p;
}

function pipeTile(vertical) {
  const p = new Pix(16, 16);
  p.hline(0, 15, 5, 'g'); p.hline(0, 15, 6, 'h'); p.hline(0, 15, 7, 'G'); p.hline(0, 15, 8, 'G'); p.hline(0, 15, 9, 'g'); p.hline(0, 15, 10, 'k');
  p.rect(12, 4, 2, 8, 'G'); p.vline(12, 4, 11, 'h');
  return vertical ? transpose(p) : p;
}

function transpose(p) {
  const q = new Pix(p.h, p.w);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) q.set(y, x, p.get(x, y));
  return q;
}

function lampTile(frame) {
  const p = new Pix(16, 16);
  p.rect(4, 0, 8, 2, 'G'); p.rect(5, 2, 6, 2, 'g');
  p.rect(6, 4, 4, 2, frame ? 'Y' : 'y');
  p.outline('k');
  if (frame) { p.set(5, 7, 'y'); p.set(10, 7, 'y'); p.set(7, 8, 'y'); }
  return p;
}

function signTile() {
  const p = new Pix(16, 16);
  for (let y = 3; y <= 13; y++) {
    const half = ((y - 3) / 10) * 6;
    for (let x = Math.round(7.5 - half); x <= Math.round(7.5 + half); x++) p.set(x, y, 'y');
  }
  p.vline(7, 6, 10, 'k'); p.vline(8, 6, 10, 'k'); p.set(7, 12, 'k'); p.set(8, 12, 'k');
  return p.outline('k');
}

function ventTile() {
  const p = new Pix(16, 16).rect(2, 3, 12, 10, 'G');
  for (let y = 5; y <= 11; y += 2) p.hline(3, 12, y, 'k');
  p.hline(2, 13, 3, 'h');
  return p.outline('k');
}

function backWallPattern() {
  const p = new Pix(32, 32).rect(0, 0, 32, 32, 'K');
  for (const o of [0, 16]) { p.hline(0, 31, o, 's'); p.vline(o, 0, 31, 's'); }
  p.hline(1, 15, 1, 'g'); p.vline(1, 1, 15, 'g');
  p.rect(20, 20, 8, 1, 's'); p.rect(20, 23, 8, 1, 's'); p.rect(20, 26, 8, 1, 's');
  for (const [x, y] of [[3, 3], [13, 3], [3, 13], [13, 13], [19, 19], [29, 29]]) p.set(x, y, 'g');
  return p;
}

function doorFrame(open) {
  const p = new Pix(16, 32).rect(0, 0, 16, 32, 'g');
  p.vline(0, 0, 31, 'h'); p.hline(0, 15, 0, 'h'); p.vline(15, 0, 31, 'k');
  p.rect(2, 4, 12, 28, 's');
  p.rect(6, 1, 4, 2, open === 3 ? 'N' : 'R');
  const w = 6 - open * 2;
  if (w > 0) {
    for (const [x0, edge] of [[2, 2 + w - 1], [14 - w, 14 - w]]) {
      p.rect(x0, 4, w, 28, 'G');
      for (let y = 8; y < 32; y += 6) p.hline(x0, x0 + w - 1, y, 'h');
      for (let y = 4; y < 32; y++) p.set(edge, y, ((y >> 1) & 1) ? 'y' : 'k');
    }
  } else {
    p.rect(3, 24, 10, 8, 'n'); p.rect(4, 28, 8, 4, 'N');
  }
  return p;
}

function platformFrame(frame) {
  const p = new Pix(32, 8).rect(0, 0, 32, 6, 'G');
  p.hline(0, 31, 0, 'h');
  for (let y = 2; y <= 3; y++) for (let x = 1; x < 31; x++) p.set(x, y, (((x + y) >> 2) & 1) ? 'y' : 'k');
  p.hline(0, 31, 5, 'k'); p.vline(0, 0, 5, 'k'); p.vline(31, 0, 5, 'k');
  for (const x of [4, 26]) { p.rect(x, 6, 2, 1, frame ? 'C' : 'c'); if (frame) p.set(x, 7, 'c'); }
  return p;
}

function explosionFrame(f) {
  const p = new Pix(16, 16), r = rng(99 + f);
  const rad = 3 + f * 1.4;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5) / rad;
    if (d > 1) continue;
    if (f >= 3 && r() < (f - 2) * 0.33) continue;
    let c = d < 0.35 ? (f < 2 ? 'W' : 'Y') : d < 0.6 ? 'y' : d < 0.85 ? 'O' : 'r';
    if (f === 4) c = d < 0.5 ? 'G' : 'g';
    p.set(x, y, c);
  }
  return p;
}

function starfield(n, colors, seed, big) {
  const p = new Pix(128, 128), r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = (r() * 128) | 0, y = (r() * 128) | 0, c = colors[(r() * colors.length) | 0];
    p.set(x, y, c);
    if (big && r() < 0.25) { p.set(x - 1, y, 'g'); p.set(x + 1, y, 'g'); p.set(x, y - 1, 'g'); p.set(x, y + 1, 'g'); }
  }
  return p;
}

ART.buildProcedural = function () {
  const S = ART.sheets;
  const masks = [...Array(16).keys()];
  S.t_metal = makeSheet(masks.map(metalTile));
  S.t_rock = makeSheet([0, 1, 2, 3].map(v => masks.map(m => rockTile(m, v))));
  S.t_window = makeSheet(masks.map(windowTile));
  S.t_crate = makeSheet([crateTile()]);
  S.t_girder = makeSheet([girderTile()]);
  S.t_ladder = makeSheet([ladderTile()]);
  S.t_spikes = makeSheet([spikesTile()]);
  S.t_spikesDown = makeSheet([spikesTile().flipY()]);
  S.t_acidTop = makeSheet([0, 1, 2, 3].map(f => acidTile(f, true)));
  S.t_acid = makeSheet([0, 1, 2, 3].map(f => acidTile(f, false)));
  S.t_emitter = makeSheet([emitterTile()]);
  S.beamOn = makeSheet([beamTile(0, false), beamTile(1, false)]);
  S.beamWarn = makeSheet([beamTile(0, true), beamTile(1, true)]);
  S.t_pipe = makeSheet([pipeTile(false)]);
  S.t_pipeV = makeSheet([pipeTile(true)]);
  S.t_lamp = makeSheet([lampTile(0), lampTile(1)]);
  S.t_sign = makeSheet([signTile()]);
  S.t_vent = makeSheet([ventTile()]);
  S.backwall = makeSheet([backWallPattern()]);
  S.door = makeSheet([0, 1, 2, 3].map(doorFrame));
  S.platform = makeSheet([platformFrame(0), platformFrame(1)]);
  S.explosion = makeSheet([0, 1, 2, 3, 4].map(explosionFrame));
  S.starsFar = makeSheet([starfield(70, ['g', 'G', 'G', 'b'], 11, false)]);
  S.starsNear = makeSheet([starfield(26, ['W', 'h', 'C', 'Y'], 23, true)]);
};

// ---------- czcionka 5×7 z polskimi znakami ----------
// Komórka 6×11: wiersze 0–1 na akcenty, 2–8 litera, 9 ogonek, 10 cień.
const FONT_GLYPHS = {
  ' ': '..... ..... ..... ..... ..... ..... .....',
  A: '.###. #...# #...# ##### #...# #...# #...#', B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.###. #...# #.... #.... #.... #...# .###.', D: '####. #...# #...# #...# #...# #...# ####.',
  E: '##### #.... #.... ####. #.... #.... #####', F: '##### #.... #.... ####. #.... #.... #....',
  G: '.###. #...# #.... #.### #...# #...# .###.', H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.', J: '..### ...#. ...#. ...#. ...#. #..#. .##..',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#', L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#', N: '#...# #...# ##..# #.#.# #..## #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.', P: '####. #...# #...# ####. #.... #.... #....',
  Q: '.###. #...# #...# #...# #.#.# #..#. .##.#', R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.###. #...# #.... .###. ....# #...# .###.', T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.', V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# #.#.# .#.#.', X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..', Z: '##### ....# ...#. ..#.. .#... #.... #####',
  'Ł': '.#... .#... .#.#. .##.. ##... .#... .####',
  0: '.###. #...# #..## #.#.# ##..# #...# .###.', 1: '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.',
  2: '.###. #...# ....# ...#. ..#.. .#... #####', 3: '##### ...#. ..#.. ...#. ....# #...# .###.',
  4: '...#. ..##. .#.#. #..#. ##### ...#. ...#.', 5: '##### #.... ####. ....# ....# #...# .###.',
  6: '..##. .#... #.... ####. #...# #...# .###.', 7: '##### ....# ...#. ..#.. .#... .#... .#...',
  8: '.###. #...# #...# .###. #...# #...# .###.', 9: '.###. #...# #...# .#### ....# ...#. .##..',
  '.': '..... ..... ..... ..... ..... .##.. .##..', ',': '..... ..... ..... ..... .##.. ..#.. .#...',
  ':': '..... .##.. .##.. ..... .##.. .##.. .....', ';': '..... .##.. .##.. ..... .##.. ..#.. .#...',
  '!': '..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..', '?': '.###. #...# ....# ...#. ..#.. ..... ..#..',
  '-': '..... ..... ..... .###. ..... ..... .....', '–': '..... ..... ..... ##### ..... ..... .....',
  '+': '..... ..#.. ..#.. ##### ..#.. ..#.. .....',
  '/': '....# ....# ...#. ..#.. .#... #.... #....', "'": '..#.. ..#.. .#... ..... ..... ..... .....',
  '"': '.#.#. .#.#. ..... ..... ..... ..... .....', '(': '...#. ..#.. .#... .#... .#... ..#.. ...#.',
  ')': '.#... ..#.. ...#. ...#. ...#. ..#.. .#...', '%': '##..# ##..# ...#. ..#.. .#... #..## #..##',
  '*': '..... ..#.. #.#.# .###. #.#.# ..#.. .....', '=': '..... ..... ##### ..... ##### ..... .....',
  '<': '...#. ..#.. .#... #.... .#... ..#.. ...#.', '>': '.#... ..#.. ...#. ....# ...#. ..#.. .#...',
  '_': '..... ..... ..... ..... ..... ..... #####', '×': '..... ..... #...# .#.#. ..#.. .#.#. #...#',
  '←': '..... ..#.. .#... ##### .#... ..#.. .....', '→': '..... ..#.. ...#. ##### ...#. ..#.. .....',
  '↑': '..#.. .###. #.#.# ..#.. ..#.. ..#.. .....', '↓': '..... ..#.. ..#.. ..#.. #.#.# .###. ..#..',
  '#': '.#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.', '·': '..... ..... ..... ..#.. ..... ..... .....',
};
// litery z akcentem: [podstawa, akcent]; akcent: ' = kreska, . = kropka, , = ogonek
const FONT_ACCENTED = { 'Ą': ['A', ','], 'Ć': ['C', "'"], 'Ę': ['E', ','], 'Ń': ['N', "'"], 'Ó': ['O', "'"], 'Ś': ['S', "'"], 'Ź': ['Z', "'"], 'Ż': ['Z', '.'] };
const FONT_CHARS = Object.keys(FONT_GLYPHS).concat(Object.keys(FONT_ACCENTED));
const FONT_INDEX = new Map(FONT_CHARS.map((c, i) => [c, i]));
const FONT_CELL_W = 6, FONT_CELL_H = 11;

function glyphPix(ch, color) {
  const p = new Pix(FONT_CELL_W, FONT_CELL_H);
  const acc = FONT_ACCENTED[ch];
  const rows = FONT_GLYPHS[acc ? acc[0] : ch].split(' ');
  rows.forEach((row, y) => { for (let x = 0; x < 5; x++) if (row[x] === '#') p.set(x, y + 2, color); });
  if (acc) {
    if (acc[1] === "'") { p.set(3, 0, color); p.set(2, 1, color); }
    if (acc[1] === '.') p.set(2, 0, color);
    if (acc[1] === ',') { p.set(4, 9, color); p.set(3, 9, color); }
  }
  // cień o 1 piksel w prawo i w dół
  const out = new Pix(FONT_CELL_W, FONT_CELL_H);
  for (let y = 0; y < FONT_CELL_H; y++) for (let x = 0; x < FONT_CELL_W; x++) if (p.get(x - 1, y - 1) && !p.get(x, y)) out.set(x, y, 'k');
  return out.blit(p);
}

const FONT_COLORS = { white: 'W', yellow: 'y', cyan: 'C', red: 'R', gray: 'h', green: 'N', orange: 'O', dim: 'G' };

ART.buildFont = function () {
  for (const [name, col] of Object.entries(FONT_COLORS)) {
    ART.sheets['font_' + name] = makeSheet(FONT_CHARS.map(ch => glyphPix(ch, col)));
  }
};

// Logo: litery czcionki powiększone 4×, z gradientem, podwójnym obrysem i cieniem.
ART.buildLogo = function (text) {
  const Z = 4, pad = 4;
  const w = text.length * FONT_CELL_W * Z + pad * 2, h = 10 * Z + pad * 2;
  const shape = new Pix(w, h);
  const grad = ['Y', 'Y', 'y', 'y', 'y', 'O', 'O', 'O', 'o', 'o'];
  [...text].forEach((ch, i) => {
    const g = glyphPix(ch, 'W');
    for (let y = 0; y < 10; y++) for (let x = 0; x < 5; x++) {
      if (g.get(x, y) !== 'W') continue;
      const c = grad[y];
      for (let dy = 0; dy < Z; dy++) for (let dx = 0; dx < Z; dx++) {
        const px = pad + (i * FONT_CELL_W + x) * Z + dx, py = pad + y * Z + dy;
        shape.set(px, py, dy === 0 && y > 0 && g.get(x, y - 1) !== 'W' ? 'W' : c);
      }
    }
  });
  shape.outline('k').outline('K');
  const out = new Pix(w + 3, h + 3);
  const shadow = new Pix(w, h); shadow.d = shape.d.map(c => (c ? 'p' : null));
  out.blit(shadow, 3, 3).blit(shape, 0, 0);
  ART.sheets.logo = makeSheet([out]);
};

ART.buildAll = function () {
  ART.sheets = {};
  ART.buildSprites();
  ART.buildProcedural();
  ART.buildFont();
  ART.buildLogo('ŚRUBKA');
  return ART.sheets;
};
