// Poziom 17 (DOK STARTOWY): strażnik budzi się na arenie, kamera obejmuje arenę, pasek życia, pancerz z przodu,
// trafienia w plecy i w czasie ogłuszenia, wysokie kule od połowy życia, karta po zniszczeniu i wyjście.
// Współrzędne pól dotyczą mapy z js/levels.js – po zmianie poziomu trzeba je poprawić.
export default async function (t) {
  const P = 'Game.world.player', B = 'Game.world.boss';
  const st = () => t.eval(`(() => { const w = Game.world, p = w.player, b = w.boss, bar = document.querySelector('.bossbar-wrap');
    return { s: Game.state, px: p.x, b: b.state, bx: b.x, hp: b.hp, dead: b.dead, face: b.facing, cam: Math.round(w.cam.x),
             bar: !!bar && bar.style.display !== 'none', key: p.hasKey, keys: w.items.filter(i => i.kind === 'key').length,
             door: w.door.state, bullets: w.ebullets.map(e => Math.round(b.y + b.h - e.y)) }; })()`);
  const tp = (tx, ty, facing) => t.eval(`(() => { const p = ${P}; p.x = p.prevX = ${tx}*16+3; p.y = p.prevY = ${ty}*16+3;
    p.vx = p.vy = 0; p.facing = ${facing}; Game.world.snapCamera(); })()`);
  const fire = async n => { for (let i = 0; i < n; i++) { await t.tap('KeyX', 40); await t.sleep(230); } };
  let s;

  await t.open('#poziom=17');
  await t.sleep(400);
  await t.shot('boss_intro');
  await t.tap('Space');
  await t.sleep(300);
  await t.eval(`(() => { ${P}.invuln = 999; ${P}.hasGun = true; })()`);   // niezniszczalny, z blasterem

  s = await st();
  t.check(s.b === 'sleep' && !s.bar, `strażnik śpi, dopóki robot jest w korytarzu (${s.b})`);
  await tp(39, 6, 1);                                       // półka nad areną
  await t.sleep(300);
  s = await st();
  t.check(s.b === 'wake' && s.bar, `wejście na arenę budzi strażnika i pokazuje pasek życia (${s.b})`);
  await t.sleep(700);
  s = await st();
  t.check(s.cam === 608, `kamera obejmuje całą arenę (x kamery: ${s.cam})`);
  await t.shot('boss_pobudka');

  // pancerz z przodu: strażnik jedzie w stronę robota, strzały się odbijają
  await t.eval(`(() => { const b = ${B}; b.x = b.prevX = 47 * 16; b.go('walk', 99); })()`);
  await tp(41, 9, 1);
  await t.sleep(100);
  const hp0 = (await st()).hp;
  await fire(4);
  s = await st();
  t.check(s.face < 0 && s.hp === hp0, `strzały w przód odbijają się od pancerza (życie: ${hp0} -> ${s.hp})`);

  // ogłuszony: trafienia przechodzą także z przodu
  await t.eval(`${B}.go('stun', 99)`);
  await fire(3);
  s = await st();
  t.check(s.hp === hp0 - 3, `ogłuszony strażnik dostaje trafienia (życie: ${hp0} -> ${s.hp})`);
  await t.shot('boss_ogluszony');

  // w plecy: robot za strażnikiem, strażnik patrzy w drugą stronę (szarża)
  await t.eval(`(() => { const b = ${B}; b.x = b.prevX = 44 * 16; b.facing = 1; b.go('aim', 99); })()`);
  await tp(40, 9, 1);
  await t.sleep(100);
  const hp1 = (await st()).hp;
  await fire(2);
  s = await st();
  t.check(s.hp === hp1 - 2, `strzały w plecy trafiają (życie: ${hp1} -> ${s.hp})`);

  // od połowy życia salwa: nisko, wysoko, nisko
  await t.eval(`(() => { const b = ${B}; b.hp = 10; b.x = b.prevX = 50 * 16; b.go('walk', 0.05); })()`);
  await tp(41, 6, 1);                                       // na pomoście: kule lecą pod nim
  let heights = new Set();
  for (let i = 0; i < 12; i++) { (await st()).bullets.forEach(h => heights.add(h)); await t.sleep(100); }
  heights = [...heights].sort((a, b) => a - b);
  t.check(heights.includes(9) && heights.includes(24), `rozzłoszczony strażnik strzela nisko i wysoko (nad podłogą: ${heights.join(', ')} px)`);
  await t.shot('boss_salwa');

  // szarża do ściany kończy się ogłuszeniem
  await t.eval(`(() => { const b = ${B}; b.facing = -1; b.go('charge', 0); })()`);
  await t.sleep(1200);
  s = await st();
  t.check(s.b === 'stun' && s.bx === 39 * 16, `szarża kończy się na ścianie ogłuszeniem (${s.b}, x: ${s.bx / 16})`);

  // zniszczenie: karta na podłodze, pasek znika, kamera znów idzie za robotem
  await t.eval(`${B}.hp = 1`);
  await tp(44, 9, -1);
  await fire(1);
  await t.sleep(300);
  s = await st();
  t.check(s.dead && s.keys === 1 && !s.bar, `zniszczony strażnik zostawia kartę, pasek znika (karty: ${s.keys})`);
  await t.shot('boss_zniszczony');
  await tp(39, 9, 1);
  await t.sleep(300);
  s = await st();
  t.check(s.key && s.door !== 'closed', `karta podniesiona, drzwi się otwierają (${s.door})`);
  await tp(56, 9, 1);
  await t.sleep(1800);
  s = await st();
  t.check(s.s === 'tally', `wyjście kończy poziom (${s.s})`);
}
