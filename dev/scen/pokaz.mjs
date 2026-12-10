// Tryb pokazowy: menu → POKAZ → poziom 1; bot przechodzi poziom 1 i zaczyna poziom 2, a nic się nie zapisuje.
// Potem każdy poziom z adresu #pokaz=N: bot dochodzi do podsumowania bez utraty życia.
export default async function (t) {
  const st = () => t.eval(`(() => { const s = Game.sess, w = Game.world, p = w && w.player;
    return { s: Game.state, lvl: s && s.level, lives: s && s.lives, demo: s && s.demo, key: p && p.hasKey,
             frame: Game.bot && Game.bot.i, frames: Game.bot && Game.bot.frames.length }; })()`);
  // czeka, aż stan gry spełni warunek (albo minie limit czasu); zwraca ostatni odczyt
  const until = async (cond, ms) => {
    let s;
    for (let end = Date.now() + ms; Date.now() < end;) { s = await st(); if (cond(s)) break; await t.sleep(250); }
    return s;
  };
  let s;

  // ---- z menu: trzecia pozycja, wszystkie poziomy dostępne mimo czystego zapisu
  await t.open();
  await t.eval(`localStorage.clear()`);
  await t.tap('ArrowDown'); await t.sleep(100); await t.tap('ArrowDown'); await t.sleep(100);
  await t.shot('pokaz_menu');
  await t.tap('Enter'); await t.sleep(400);
  t.check(await t.eval(`Game.state === 'levels' && Game.demoMenu`), 'menu: wybór poziomu do pokazu');
  t.check(await t.eval(`Game.m.items.every(it => !it.disabled)`), 'w pokazie dostępne są wszystkie poziomy');
  await t.shot('pokaz_poziomy');
  const half = Math.ceil(await t.eval('LEVELS.length') / 2);
  await t.tap('ArrowRight'); await t.sleep(100);
  t.check(await t.eval('Game.m.sel') === half, `→ przechodzi do drugiej kolumny (poziom ${half + 1})`);
  await t.tap('ArrowLeft'); await t.sleep(100);
  t.check(await t.eval('Game.m.sel') === 0, '← wraca do poziomu 1');
  await t.tap('Enter');
  s = await until(s => s.s === 'play', 5000);
  t.check(s.s === 'play' && s.demo && s.lvl === 0, 'pokaz poziomu 1 sam przechodzi do gry');
  await t.sleep(5000);
  await t.shot('pokaz_l1');
  s = await until(s => s.s !== 'play', 30000);
  t.check(s.s === 'tally' && s.lives === 3, `bot przeszedł poziom 1 bez straty życia (${s.s}, życia: ${s.lives})`);
  s = await until(s => s.s === 'intro', 15000);
  t.check(s.s === 'intro' && s.lvl === 1, 'po podsumowaniu pokaz idzie dalej, do poziomu 2');
  t.check(await t.eval(`localStorage.getItem('srubka.unlocked')`) === null, 'pokaz nie odblokowuje poziomów');
  await t.shot('pokaz_intro2');
  await t.sleep(3500);
  t.check((await st()).s === 'play', 'wstęp w pokazie znika sam');
  await t.tap('Escape'); await t.sleep(300);
  t.check((await st()).s === 'title', 'Esc kończy pokaz i wraca do menu');

  // ---- każdy poziom od adresu #pokaz=N
  const count = await t.eval('LEVELS.length');
  for (let n = 1; n <= count; n++) {
    await t.open('#pokaz=' + n);
    s = await until(s => s.s === 'play', 5000);
    const total = s.frames;
    s = await until(s => s.s === 'play' && s.frame > total / 2, 60000);
    await t.shot('pokaz_poziom' + n);
    s = await until(s => s.s !== 'play', 60000);
    // życia: 3 na start; więcej, jeśli bot po drodze zebrał dodatkowe życie (np. na poziomie 11)
    t.check(s.s === 'tally' && s.lives >= 3 && s.lvl === n - 1,
      `poziom ${n}: bot dochodzi do wyjścia bez straty życia (${s.s}, życia: ${s.lives}, nagranie ${(total / 60).toFixed(1)} s)`);
  }
}
