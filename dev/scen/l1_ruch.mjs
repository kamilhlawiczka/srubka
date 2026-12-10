// Poziom 1: start, bieg w prawo, skok przez stopnie, wspinaczka po pomostach; tempo symulacji.
export default async function (t) {
  await t.open('#poziom=1');
  const st = () => t.eval(`(() => { const p = Game.world.player; return { s: Game.state, x: +p.x.toFixed(1), y: +p.y.toFixed(1), vx: +p.vx.toFixed(1), vy: +p.vy.toFixed(1), g: p.onGround, sc: Game.sess.score }; })()`);
  let s;
  t.check((await st()).s === 'intro', 'poziom zaczyna się od ekranu wstępu');
  while (await t.eval(`Game.state === 'intro' && Game.t < 0.45`)) await t.sleep(50);   // wstęp przez 0,4 s ignoruje klawisze
  await t.tap('Space');
  await t.sleep(300);
  t.check((await st()).s === 'play', 'skok pomija wstęp');

  const t0 = await t.eval('Game.time');
  await t.sleep(1000);
  const steps = Math.round(((await t.eval('Game.time')) - t0) * 60);
  t.check(steps >= 54 && steps <= 64, `ok. 60 kroków symulacji na sekundę (${steps})`);

  await t.down('ArrowRight');
  await t.sleep(700);
  s = await st();
  t.check(s.vx === 90 && s.g, `bieg: pełna prędkość 90 px/s (${s.vx})`);
  t.check(s.sc === 100, `nakrętki zebrane w biegu (punkty: ${s.sc})`);
  await t.tap('Space', 250);
  await t.sleep(120);
  s = await st();
  t.check(!s.g && s.y < 163 - 20, `skok: robot w powietrzu (y: ${s.y})`);
  await t.sleep(600);
  await t.up('ArrowRight');
  await t.sleep(400);
  s = await st();
  t.check(s.g && s.vx === 0, `lądowanie i hamowanie (x: ${s.x}, y: ${s.y})`);
  await t.shot('l1_a');

  // teleport pod pomosty, wspinaczka na półkę z kartą (pomosty przeskakuje się od dołu)
  await t.eval(`(() => { const p = Game.world.player; p.x = p.prevX = 31*16+3; p.y = p.prevY = 10*16+3; Game.world.snapCamera(); })()`);
  await t.sleep(200);
  await t.down('ArrowRight');
  for (let i = 0; i < 3; i++) { await t.tap('Space', 300); await t.sleep(i < 2 ? 450 : 700); }
  await t.up('ArrowRight');
  await t.sleep(300);
  s = await st();
  t.check(s.y === 67 && s.g, `wspinaczka po pomostach na półkę (y: ${s.y})`);
  await t.shot('l1_b');
}
