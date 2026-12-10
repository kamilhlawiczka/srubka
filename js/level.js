'use strict';
/* Śrubka – mapa poziomu.
   Poziom to tablica napisów, jeden znak = jedno pole 16×16 px (legenda w levels.js).
   Znaki obiektów (gracz, wrogowie, znajdźki…) są wyjmowane z siatki do listy spawns,
   a ich pole staje się puste. */

const TILE_INFO = {
  '#': { solid: true, sheet: 't_metal', auto: 'solid' },
  '%': { solid: true, sheet: 't_rock', auto: 'solid', variants: 4 },
  'X': { solid: true, sheet: 't_crate' },
  '!': { solid: true, sheet: 't_emitter' },
  '=': { oneWay: true, sheet: 't_girder' },
  'H': { ladder: true, sheet: 't_ladder' },
  '^': { sheet: 't_spikes', hazard: [2, 7, 12, 9] },
  'v': { sheet: 't_spikesDown', hazard: [2, 0, 12, 9] },
  '~': { sheet: 't_acid', hazard: [0, 6, 16, 10], liquid: true },
  'w': { sheet: 't_window', auto: 'window', space: true },
  '-': { sheet: 't_pipe' },
  'i': { sheet: 't_pipeV' },
  'l': { sheet: 't_lamp', anim: 2 },
  's': { sheet: 't_sign' },
  'n': { sheet: 't_vent' },
  ',': { space: true },        // otwarta przestrzeń: brak tylnej ściany, widać gwiazdy
  ':': {},                     // niewidzialny znacznik: zawraca platformy, drony i pełzaki
  '.': {},
};

const SPAWN_CHARS = new Set(['@', 'E', 'k', 'o', '*', '$', '&', 'G', 'J', 'F', 'L', 'C', 'c', 'd', 't', 'B', 'h', 'u']);

class Level {
  constructor(def, index) {
    this.index = index;
    this.name = def.name;
    this.hint = def.hint || '';
    const rows = def.map;
    this.h = rows.length;
    this.w = Math.max(...rows.map(r => r.length));
    this.grid = rows.map(r => r.padEnd(this.w, '.').split(''));
    for (let ty = 0; ty < this.h; ty++) for (let tx = 0; tx < this.w; tx++) {
      const ch = this.grid[ty][tx];
      if (!(ch in TILE_INFO) && !SPAWN_CHARS.has(ch)) throw new Error(`poziom ${index + 1}: nieznany znak '${ch}' w (${tx},${ty})`);
    }
    this.open = this.grid.map((r, ty) => r.map((ch, tx) => this.openBg(tx, ty)));
    this.spawns = [];
    for (let ty = 0; ty < this.h; ty++) for (let tx = 0; tx < this.w; tx++) {
      const ch = this.grid[ty][tx];
      if (SPAWN_CHARS.has(ch)) { this.spawns.push({ ch, tx, ty }); this.grid[ty][tx] = this.open[ty][tx] ? ',' : '.'; }
    }
    const starts = this.spawns.filter(s => s.ch === '@');
    if (starts.length !== 1) throw new Error(`poziom ${index + 1}: musi być dokładnie jeden start '@'`);
    this.start = starts[0];
    this.pw = this.w * CFG.TILE;
    this.ph = this.h * CFG.TILE;
  }

  // Poza mapą: z lewej, z prawej i od góry – ściana; od dołu – pustka (spadnięcie = śmierć).
  at(tx, ty) {
    if (tx < 0 || tx >= this.w || ty < 0) return '#';
    if (ty >= this.h) return '.';
    return this.grid[ty][tx];
  }
  info(tx, ty) { return TILE_INFO[this.at(tx, ty)]; }
  solid(tx, ty) { return !!TILE_INFO[this.at(tx, ty)].solid; }
  ladder(tx, ty) { return this.at(tx, ty) === 'H'; }
  marker(tx, ty) { return this.at(tx, ty) === ':'; }
  // Pomost albo szczebel na samej górze drabiny: można na nim stanąć, można przez niego przeskoczyć od dołu.
  oneWay(tx, ty) {
    const c = this.at(tx, ty);
    return c === '=' || (c === 'H' && this.at(tx, ty - 1) !== 'H' && !this.solid(tx, ty - 1));
  }
  // Czy prostokąt (x,y,w,h) dotyka strefy zagrożenia któregoś kafelka (kolce, kwas).
  hazardAt(b) {
    const T = CFG.TILE;
    const x0 = Math.floor(b.x / T), x1 = Math.floor((b.x + b.w - 0.01) / T);
    const y0 = Math.floor(b.y / T), y1 = Math.floor((b.y + b.h - 0.01) / T);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const hz = TILE_INFO[this.at(tx, ty)].hazard;
      if (!hz) continue;
      let [hx, hy, hw, hh] = hz;
      if (this.at(tx, ty) === '~' && this.at(tx, ty - 1) === '~') { hy = 0; hh = 16; }   // kwas pod powierzchnią
      const ax = tx * T + hx, ay = ty * T + hy;
      if (b.x < ax + hw && b.x + b.w > ax && b.y < ay + hh && b.y + b.h > ay) return this.at(tx, ty);
    }
    return null;
  }

  // ---- wygląd: które kafelki narysować i w jakim wariancie ----
  // maska odsłoniętych boków: 1 góra, 2 prawo, 4 dół, 8 lewo
  autoMask(tx, ty, kind) {
    const closed = kind === 'solid'
      ? (x, y) => this.solid(x, y)
      : (x, y) => this.at(x, y) === 'w';
    let m = 0;
    if (!closed(tx, ty - 1)) m |= 1;
    if (!closed(tx + 1, ty)) m |= 2;
    if (!closed(tx, ty + 1) && ty + 1 < this.h) m |= 4;
    if (!closed(tx - 1, ty)) m |= 8;
    return m;
  }

  // Lista kafelków do narysowania: {tx, ty, sheet, f (klatka), v (wariant), anim}
  visualTiles() {
    const out = [];
    for (let ty = 0; ty < this.h; ty++) for (let tx = 0; tx < this.w; tx++) {
      const ch = this.grid[ty][tx];
      const inf = TILE_INFO[ch];
      if (!inf.sheet) continue;
      const t = { tx, ty, sheet: inf.sheet, f: 0, v: 0, anim: inf.anim || 0 };
      if (inf.auto) t.f = this.autoMask(tx, ty, inf.auto);
      if (inf.variants) t.v = ((tx * 7 + ty * 13) ^ (tx >> 1)) % inf.variants;
      if (ch === '~') { t.anim = 4; if (this.at(tx, ty - 1) !== '~') t.sheet = 't_acidTop'; }
      out.push(t);
    }
    return out;
  }

  // Czy za polem widać gwiazdy (bez tylnej ściany). ',' i okna – tak, '.' i ściany – nie.
  // Pozostałe pola (pomost, drabina, kolce, rura, znacznik, obiekty…) biorą tło od najbliższego pola '.' albo ','
  // w tym samym wierszu, a gdy go tam nie ma – w kolumnie. Dzięki temu pomost czy nakrętka w kosmosie
  // nie mają za sobą kwadratu ściany.
  openBg(tx, ty) {
    const g = this.grid, ch = g[ty][tx];
    if (ch === '.' || ch === ',' || (TILE_INFO[ch] && (TILE_INFO[ch].space || TILE_INFO[ch].solid))) return !!(TILE_INFO[ch] && TILE_INFO[ch].space);
    const look = (dx, dy) => {
      for (let k = 1, x = tx + dx, y = ty + dy; x >= 0 && y >= 0 && x < this.w && y < this.h; k++, x += dx, y += dy) {
        const c = g[y][x];
        if (c === '.' || c === ',') return { k, open: c === ',' };
        if (TILE_INFO[c] && TILE_INFO[c].solid) return null;
      }
      return null;
    };
    for (const [a, b] of [[look(-1, 0), look(1, 0)], [look(0, -1), look(0, 1)]]) {
      const best = a && b ? (a.k === b.k ? { open: a.open && b.open } : a.k < b.k ? a : b) : a || b;
      if (best) return best.open;
    }
    return false;
  }

  // Poziome odcinki tylnej ściany: wszystkie pola oprócz otwartych (openBg). Jeden <div> na odcinek.
  backWallRuns() {
    const runs = [];
    for (let ty = 0; ty < this.h; ty++) {
      let start = -1;
      for (let tx = 0; tx <= this.w; tx++) {
        const open = tx === this.w || this.open[ty][tx];
        if (!open && start < 0) start = tx;
        if (open && start >= 0) { runs.push({ tx: start, ty, len: tx - start }); start = -1; }
      }
    }
    return runs;
  }
}
