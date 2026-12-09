'use strict';
/* Śrubka – grafika w przeglądarce.
   1. Każdy arkusz z ART rysujemy na <canvas>, zamieniamy na PNG (data URL) i dopisujemy klasę CSS
      .s-<nazwa> z obrazkiem i wymiarami (--bw/--bh arkusz, --w/--h klatka) w pikselach gry.
   2. Element z klasą .spr pokazuje jedną klatkę: wybiera ją zmienna --f (kolumna) i --v (wiersz).
   3. Powiększenie robi CSS: wszystkie wymiary są mnożone przez --s (ile pikseli ekranu na piksel gry),
      a image-rendering: pixelated nie rozmywa pikseli. */

const PALETTE_RGB = Object.fromEntries(Object.entries(PALETTE).map(([k, hex]) =>
  [k, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))]));

function pixToDataURL(pix) {
  const c = document.createElement('canvas');
  c.width = pix.w; c.height = pix.h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(pix.w, pix.h);
  pix.d.forEach((ch, i) => {
    if (!ch) return;
    const [r, g, b] = PALETTE_RGB[ch];
    img.data.set([r, g, b, 255], i * 4);
  });
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

const Gfx = {
  urls: {},

  build() {
    const sheets = ART.buildAll();
    const rules = [];
    for (const [name, sh] of Object.entries(sheets)) {
      const url = pixToDataURL(sh.pix);
      this.urls[name] = url;
      if (name.startsWith('font_')) {
        rules.push(`.c-${name.slice(5)} .ch{background-image:url(${url})}`);
      } else {
        rules.push(`.s-${name}{background-image:url(${url});--bw:${sh.pix.w};--bh:${sh.pix.h};--w:${sh.fw};--h:${sh.fh}}`);
      }
    }
    rules.push(`.ch{--bw:${FONT_CHARS.length * FONT_CELL_W}}`);
    const style = document.createElement('style');
    style.id = 'gfx';
    style.textContent = rules.join('\n');
    document.head.appendChild(style);
  },

  // <div class="spr s-…"> w położeniu (x, y) pikseli gry; opcjonalnie klatka f i wariant v
  sprite(sheet, x, y, f = 0, v = 0, extra = '') {
    const el = document.createElement('div');
    el.className = `spr s-${sheet} ${extra}`.trim();
    setVars(el, { '--x': x, '--y': y });
    if (f) el.style.setProperty('--f', f);
    if (v) el.style.setProperty('--v', v);
    return el;
  },
};

function setVars(el, vars) {
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
}

// ---------- napisy z czcionki pikselowej: jeden <i> na znak ----------
function glyphIndex(ch) {
  return FONT_INDEX.has(ch) ? FONT_INDEX.get(ch) : FONT_INDEX.get('?');
}

function makeText(str, x, y, color = 'white', zoom = 1) {
  const el = document.createElement('div');
  el.className = 'txt c-' + color;
  setVars(el, { '--x': x, '--y': y, '--z': zoom });
  setText(el, str);
  return el;
}

function setText(el, str) {
  str = String(str).toLocaleUpperCase('pl-PL');
  if (el._text === str) return;
  el._text = str;
  const chars = [...str];
  while (el.children.length > chars.length) el.lastChild.remove();
  while (el.children.length < chars.length) {
    const i = document.createElement('i');
    i.className = 'ch';
    el.appendChild(i);
  }
  chars.forEach((ch, n) => el.children[n].style.setProperty('--f', glyphIndex(ch)));
}

function textWidth(str, zoom = 1) {
  return [...String(str)].length * FONT_CELL_W * zoom;
}

// dzieli napis na wiersze nie szersze niż maxW pikseli: łamie na spacjach, a zawsze na '\n'
function wrapText(str, maxW, zoom = 1) {
  const lines = [];
  for (const para of String(str).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && textWidth(next, zoom) > maxW) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

// napis wyśrodkowany w poziomie na ekranie 320 px
function centerText(str, y, color, zoom = 1) {
  return makeText(str, Math.round((CFG.SCREEN_W - textWidth(str, zoom)) / 2), y, color, zoom);
}
