// Poziomy 2–5 i 16: drabina, blaster, plecak, platformy, lasery, działka; pauza i menu.
// Współrzędne pól dotyczą map z js/levels.js – po zmianie poziomów trzeba je poprawić.
export default async function (t) {
  const P = `Game.world.player`;
  const st = () => t.eval(`(() => { const w = Game.world, p = w && w.player; return p ? { s: Game.state, x: +p.x.toFixed(1), y: +p.y.toFixed(1), g: p.onGround, dead: p.dead, sc: Game.sess.score, gun: p.hasGun, jet: p.hasJet, fuel: +(p.fuel||0).toFixed(2) } : { s: Game.state }; })()`);
  const tp = (tx, ty) => t.eval(`(() => { const p = ${P}; p.x = p.prevX = ${tx}*16+3; p.y = p.prevY = ${ty}*16+3; p.vx = p.vy = 0; Game.world.snapCamera(); })()`);
  const start = async (n) => { await t.open('#poziom=' + n); await t.sleep(500); await t.shot('poziomy_intro' + n); await t.tap('Space'); await t.sleep(300); };
  const god = () => t.eval(`${P}.invuln = 999`);           // niezniszczalność na czas testu (robot miga)
  let s;

  // ---- poziom 2: drabina, blaster, strzał w pełzaka
  await start(2);
  await god();
  await tp(8, 14);                                         // u dołu drabiny
  await t.hold('ArrowUp', 2200);
  await t.sleep(200);
  s = await st();
  t.check(s.y === 99 && s.g, `drabina: robot stoi na jej szczycie (y: ${s.y})`);
  await t.hold('ArrowRight', 900);
  await t.sleep(200);
  t.check((await st()).gun, 'blaster podniesiony');
  const en0 = await t.eval(`Game.world.enemies.length`);
  await tp(24, 6);
  await t.sleep(100);
  for (let i = 0; i < 6; i++) { await t.tap('KeyX', 60); await t.sleep(250); }
  await t.sleep(300);
  const en1 = await t.eval(`Game.world.enemies.length`);
  t.check(en1 === en0 - 1 && (await st()).sc === 200, `pełzak zestrzelony za 200 punktów (wrogów: ${en0} -> ${en1})`);
  await t.shot('poziomy_l2');

  // ---- poziom 3: plecak, lot, platformy
  await start(3);
  await god();
  await tp(8, 14);
  await t.hold('ArrowRight', 250);
  await t.sleep(100);
  s = await st();
  t.check(s.jet && s.fuel === 4, 'plecak podniesiony z pełnym zbiornikiem');
  const plat0 = await t.eval(`Game.world.platforms.map(p => [Math.round(p.x), Math.round(p.y)])`);
  await t.down('KeyC');
  await t.sleep(900);
  s = await st();
  t.check(s.y < 227 - 60 && s.fuel < 4 && s.fuel > 2.5, `lot: robot wzniósł się, paliwo ubywa (y: ${s.y}, paliwo: ${s.fuel})`);
  await t.shot('poziomy_l3_lot');
  await t.up('KeyC');
  await t.sleep(1500);
  const plat1 = await t.eval(`Game.world.platforms.map(p => [Math.round(p.x), Math.round(p.y)])`);
  t.check(plat0.every((p, i) => p[0] !== plat1[i][0] || p[1] !== plat1[i][1]), `wszystkie platformy się ruszają ${JSON.stringify(plat0)} -> ${JSON.stringify(plat1)}`);
  // stań na platformie poziomej i sprawdź, czy wiezie
  await t.eval(`(() => { const pl = Game.world.platforms.find(p => p.axis === 'x'); const p = ${P}; p.x = p.prevX = pl.x + 8; p.y = p.prevY = pl.y - p.h - 1; p.vx = p.vy = 0; Game.world.snapCamera(); })()`);
  await t.sleep(200);
  const a = await t.eval(`[${P}.x, !!${P}.platform]`);
  await t.sleep(1000);
  const b = await t.eval(`[${P}.x, !!${P}.platform]`);
  t.check(a[1] && b[1] && Math.abs(Math.abs(b[0] - a[0]) - 32) < 4, `platforma wiezie robota ok. 32 px/s (${(b[0] - a[0]).toFixed(1)} px)`);
  await t.shot('poziomy_l3_plat');

  // ---- poziom 4: lasery (# włączony, w ostrzeżenie, . wyłączony)
  await start(4);
  await god();
  const seq = [];
  for (let i = 0; i < 14; i++) { seq.push(await t.eval(`Game.world.lasers.map(l => ({on: '#', warn: 'w', off: '.'})[l.state]).join('')`)); await t.sleep(250); }
  console.log('  stany laserów co 0,25 s:', seq.join(' '));
  const all = seq.join('');
  t.check(all.includes('#') && all.includes('w') && all.includes('.'), 'lasery przechodzą przez stany: włączony, ostrzeżenie, wyłączony');
  await t.shot('poziomy_l4');
  await tp(12, 22);
  await t.sleep(400);
  await t.shot('poziomy_l4_srodek');

  // ---- poziom 5
  await start(5);
  await god();
  await tp(40, 12);
  await t.sleep(500);
  await t.shot('poziomy_l5');

  // ---- poziom 16 (MOSTEK KAPITAŃSKI): działko strzela, gdy widzi robota
  await start(16);
  await god();
  await tp(27, 20);                                        // 7 pól na prawo od działka
  let seen = 0;
  for (let i = 0; i < 30; i++) { seen = Math.max(seen, await t.eval(`Game.world.ebullets.length`)); await t.sleep(100); }
  t.check(seen > 0, 'działko wystrzeliło w stronę robota');
  await t.shot('poziomy_l16');

  // ---- pauza i menu
  await t.tap('Escape');
  await t.sleep(300);
  t.check(await t.eval('Game.state') === 'pause', 'Esc włącza pauzę');
  await t.shot('poziomy_pauza');
  await t.tap('KeyQ');
  await t.sleep(400);
  t.check(await t.eval('Game.state') === 'title', 'Q w pauzie wraca do menu');
  await t.shot('poziomy_tytul');
  await t.tap('ArrowDown'); await t.sleep(100); await t.tap('Enter'); await t.sleep(400);
  t.check(await t.eval('Game.state') === 'levels', 'menu: wybór poziomu');
  await t.shot('poziomy_poziomy');
  await t.tap('Backspace'); await t.sleep(300);
  for (let i = 0; i < 3; i++) { await t.tap('ArrowDown'); await t.sleep(100); }
  await t.tap('Enter'); await t.sleep(400);
  t.check(await t.eval('Game.state') === 'help', 'menu: sterowanie');
  await t.shot('poziomy_pomoc');
  await t.tap('Enter'); await t.sleep(400);
  t.check(await t.eval('Game.state') === 'title', 'klawisz w ekranie sterowania wraca do menu');
}
