'use strict';
/* Śrubka – kolizje prostokątów z siatką kafelków.
   Ruch rozbijamy na dwie osie: najpierw X, potem Y. Po każdym kroku sprawdzamy tylko kafelki,
   na które wszedł przód prostokąta, i dosuwamy go do krawędzi kafelka.
   W jednym kroku nic nie przesuwa się o więcej niż 16 px, więc nie ma „przenikania” przez ściany. */

const EPS = 0.001;

const Phys = {
  // Zwraca 1/-1, gdy prostokąt uderzył w ścianę po prawej/lewej, inaczej 0.
  moveX(level, b, dx) {
    if (dx === 0) return 0;
    const T = CFG.TILE;
    b.x += dx;
    const y0 = Math.floor(b.y / T), y1 = Math.floor((b.y + b.h - EPS) / T);
    if (dx > 0) {
      const tx = Math.floor((b.x + b.w - EPS) / T);
      for (let ty = y0; ty <= y1; ty++) if (level.solid(tx, ty)) { b.x = tx * T - b.w; return 1; }
    } else {
      const tx = Math.floor(b.x / T);
      for (let ty = y0; ty <= y1; ty++) if (level.solid(tx, ty)) { b.x = (tx + 1) * T; return -1; }
    }
    return 0;
  },

  // Zwraca 1 przy lądowaniu (podłoga), -1 przy uderzeniu głową, inaczej 0.
  // oneWay = czy pomosty i szczyty drabin zatrzymują spadanie.
  moveY(level, b, dy, oneWay) {
    if (dy === 0) return 0;
    const T = CFG.TILE;
    const prevBottom = b.y + b.h;
    b.y += dy;
    const x0 = Math.floor(b.x / T), x1 = Math.floor((b.x + b.w - EPS) / T);
    if (dy > 0) {
      const ty = Math.floor((b.y + b.h - EPS) / T);
      for (let tx = x0; tx <= x1; tx++) {
        if (level.solid(tx, ty) || (oneWay && level.oneWay(tx, ty) && prevBottom <= ty * T + EPS)) {
          b.y = ty * T - b.h;
          return 1;
        }
      }
    } else {
      const ty = Math.floor(b.y / T);
      for (let tx = x0; tx <= x1; tx++) if (level.solid(tx, ty)) { b.y = (ty + 1) * T; return -1; }
    }
    return 0;
  },

  overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  },

  // Czy któryś kafelek tuż pod stopami jest pomostem (do zeskoku w dół: ↓ + skok).
  onOneWay(level, b) {
    const T = CFG.TILE;
    const ty = Math.floor((b.y + b.h + 0.5) / T);
    const x0 = Math.floor(b.x / T), x1 = Math.floor((b.x + b.w - EPS) / T);
    let any = false;
    for (let tx = x0; tx <= x1; tx++) {
      if (level.solid(tx, ty)) return false;
      if (level.oneWay(tx, ty)) any = true;
    }
    return any;
  },
};

function approach(v, target, delta) {
  return v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);
}
