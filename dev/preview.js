'use strict';
// Podgląd grafiki: node dev/preview.js [plik.png] [skala]
// Rysuje wszystkie arkusze jeden pod drugim na szachownicy (widać przezroczystość).
const fs = require('fs');
const { load, encodePNG } = require('./load');

const out = process.argv[2] || 'preview.png';
const Z = +(process.argv[3] || 3);
const g = load(['config.js', 'art.js', 'art_proc.js']);
const sheets = g.get('ART.buildAll()');
const PALETTE = g.get('PALETTE');

const names = Object.keys(sheets);
const gap = 4;
const W = Math.max(...names.map(n => sheets[n].pix.w)) + gap * 2;
const H = names.reduce((s, n) => s + sheets[n].pix.h + gap, gap);
const rgba = Buffer.alloc(W * Z * H * Z * 4);

function put(x, y, hex) {
  const r = parseInt(hex.slice(1, 3), 16), gg = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  for (let dy = 0; dy < Z; dy++) for (let dx = 0; dx < Z; dx++) {
    const i = ((y * Z + dy) * W * Z + (x * Z + dx)) * 4;
    rgba[i] = r; rgba[i + 1] = gg; rgba[i + 2] = b; rgba[i + 3] = 255;
  }
}
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, ((x >> 2) + (y >> 2)) & 1 ? '#5a5a66' : '#4a4a55');

let y0 = gap;
const legend = [];
for (const n of names) {
  const { pix, fw, fh, cols, rows } = sheets[n];
  for (let y = 0; y < pix.h; y++) for (let x = 0; x < pix.w; x++) {
    const c = pix.get(x, y);
    if (c) put(gap + x, y0 + y, PALETTE[c]);
  }
  legend.push(`y=${String(y0 * Z).padStart(5)}  ${n}  ${cols}×${rows} klatek ${fw}×${fh}`);
  y0 += pix.h + gap;
}
fs.writeFileSync(out, encodePNG(W * Z, H * Z, rgba));
console.log(legend.join('\n'));
console.log(`zapisano ${out} (${W * Z}×${H * Z})`);
