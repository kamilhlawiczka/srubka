'use strict';
// Podgląd całego poziomu: node dev/mapa.js N [plik.png] [skala]
// Rysuje mapę poziomu N (od 1) tak jak gra: tylna ściana, kafelki, lasery, przedmioty, wrogowie, platformy, drzwi, robot.
// Niewidoczne w grze znaczniki ':' są tu różowymi kropkami.
const fs = require('fs');
const { load, encodePNG } = require('./load');

const n = +process.argv[2];
const g = load(['config.js', 'art.js', 'art_proc.js', 'levels.js', 'level.js', 'physics.js', 'entities.js', 'world.js']);
const { LEVELS, World, PALETTE } = g.get('({ LEVELS, World, PALETTE })');
if (!(n >= 1 && n <= LEVELS.length)) { console.log(`użycie: node dev/mapa.js N [plik.png] [skala], N = 1–${LEVELS.length}`); process.exit(1); }
const out = process.argv[3] || `mapa${n}.png`;
const Z = +(process.argv[4] || 1);
const sheets = g.get('ART.buildAll()');
const w = new World(n - 1);
const L = w.level;
const W = L.pw, H = L.ph;
const rgba = Buffer.alloc(W * Z * H * Z * 4);

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
function put(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  for (let dy = 0; dy < Z; dy++) for (let dx = 0; dx < Z; dx++) {
    const i = ((y * Z + dy) * W * Z + (x * Z + dx)) * 4;
    rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = 255;
  }
}
// klatka f (kolumna), wariant v (wiersz) arkusza w miejscu (x, y)
function blit(name, x, y, f = 0, v = 0, flip = false) {
  const { pix, fw, fh } = sheets[name];
  for (let py = 0; py < fh; py++) for (let px = 0; px < fw; px++) {
    const c = pix.get(f * fw + (flip ? fw - 1 - px : px), v * fh + py);
    if (c) put(Math.round(x) + px, Math.round(y) + py, rgb(PALETTE[c]));
  }
}

// tło: kosmos z rzadkimi gwiazdami, na nim tylna ściana
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const star = ((x * 7919 + y * 104729) % 997) === 0;
  put(x, y, star ? [200, 200, 230] : [8, 8, 26]);
}
const bw = sheets.backwall.pix;
for (const r of L.backWallRuns()) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < r.len * 16; x++) {
    const c = bw.get((r.tx * 16 + x) % bw.w, (r.ty * 16 + y) % bw.h);
    if (c) put(r.tx * 16 + x, r.ty * 16 + y, rgb(PALETTE[c]));
  }
}
for (const t of L.visualTiles()) blit(t.sheet, t.tx * 16, t.ty * 16, t.f, t.v);
for (const l of w.lasers) for (let k = 0; k < l.len; k++) blit('beamOn', Math.floor(l.x / 16) * 16, l.y + k * 16);
for (let ty = 0; ty < L.h; ty++) for (let tx = 0; tx < L.w; tx++) {
  if (L.marker(tx, ty)) for (let d = 0; d < 4; d++) put(tx * 16 + 6 + (d & 1), ty * 16 + 6 + (d >> 1), [255, 80, 200]);
}
const ents = [w.door, ...w.checkpoints, ...w.items, ...w.platforms, ...w.enemies, w.player].filter(Boolean);
for (const e of ents) blit(e.sheet, e.x + e.ox, e.y + e.oy, e.frame || 0, 0, e.flip);

fs.writeFileSync(out, encodePNG(W * Z, H * Z, rgba));
console.log(`poziom ${n}: ${L.name}, ${L.w}×${L.h} pól, zapisano ${out} (${W * Z}×${H * Z})`);
