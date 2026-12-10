// Pełny przebieg: karta -> drzwi -> wyjście -> podsumowanie -> poziom 2; śmierć i odrodzenie; koniec gry -> rekord.
// Współrzędne pól dotyczą poziomu 1 (ŚLUZA WEJŚCIOWA).
export default async function (t) {
  const st = () => t.eval(`(() => { const w = Game.world, p = w && w.player; return p ? { s: Game.state, x: +p.x.toFixed(1), y: +p.y.toFixed(1), g: p.onGround, dead: p.dead, sc: Game.sess.score, lives: Game.sess.lives, key: p.hasKey, door: w.door && w.door.state, lvl: Game.sess.level } : { s: Game.state }; })()`);
  const tp = (tx, ty) => t.eval(`(() => { const p = Game.world.player; p.x = p.prevX = ${tx}*16+3; p.y = p.prevY = ${ty}*16+3; p.vx = p.vy = 0; Game.world.snapCamera(); })()`);
  let s;

  await t.open('#poziom=1');
  await t.eval(`localStorage.clear()`);
  while (await t.eval(`Game.state === 'intro' && Game.t < 0.45`)) await t.sleep(50);   // wstęp przez 0,4 s ignoruje klawisze
  await t.tap('Space');
  await t.sleep(300);
  t.check((await st()).s === 'play', 'skok pomija ekran wstępu');

  // A. karta otwiera drzwi, wejście kończy poziom
  await tp(41, 4);                                         // półka z kartą
  await t.sleep(150);
  await t.hold('ArrowRight', 700);
  await t.sleep(900);
  s = await st();
  t.check(s.key && s.door === 'open', `karta zebrana, drzwi otwarte (${s.door})`);
  await tp(55, 10);                                        // dwa pola przed drzwiami
  await t.sleep(150);
  await t.hold('ArrowRight', 330);
  await t.sleep(200);
  t.check(await t.eval('Game.world.finished'), 'robot wszedł w drzwi');
  await t.shot('przebieg_drzwi');
  await t.sleep(1200);
  t.check((await st()).s === 'tally', 'po wyjściu jest podsumowanie poziomu');
  await t.sleep(2000);
  await t.shot('przebieg_tally');
  s = await st();
  t.check(s.sc >= 1000 + 1000, `bonus za poziom doliczony (punkty: ${s.sc})`);
  await t.sleep(3500);
  s = await st();
  t.check(s.s === 'intro' && s.lvl === 1, `podsumowanie przechodzi do wstępu poziomu 2 (${s.s}, ${s.lvl})`);
  t.check(await t.eval(`localStorage.getItem('srubka.unlocked')`) === '2', 'poziom 2 odblokowany w menu');
  await t.shot('przebieg_intro2');

  // B. śmierć na kolcach i odrodzenie
  await t.open('#poziom=1');
  while (await t.eval(`Game.state === 'intro' && Game.t < 0.45`)) await t.sleep(50);   // wstęp przez 0,4 s ignoruje klawisze
  await t.tap('Space');
  await t.sleep(300);
  await tp(18, 8);                                         // nad dołem z kolcami
  await t.sleep(500);
  t.check((await st()).dead, 'kolce zabijają');
  await t.shot('przebieg_smierc');
  await t.sleep(1700);
  s = await st();
  t.check(!s.dead && s.lives === 2 && s.x === 51, `odrodzenie na starcie z jednym życiem mniej (życia: ${s.lives}, x: ${s.x})`);

  // C. koniec gry z wynikiem do tabeli rekordów
  await t.sleep(1800);                                     // niezniszczalność po odrodzeniu mija
  await t.eval(`Game.sess.lives = 1; Game.sess.score = 31337`);
  await tp(18, 8);
  await t.sleep(2200);
  t.check((await st()).s === 'gameover', 'ostatnie życie stracone: koniec gry');
  await t.shot('przebieg_koniec');
  await t.sleep(4200);
  t.check((await st()).s === 'name', 'wynik kwalifikuje się do rekordów: wpisywanie imienia');
  for (const k of ['KeyA', 'KeyB', 'KeyA', 'Backspace', 'KeyA']) await t.tap(k, 40);
  await t.sleep(300);
  await t.shot('przebieg_imie');
  await t.tap('Enter');
  await t.sleep(400);
  const list = JSON.parse(await t.eval(`localStorage.getItem('srubka.scores')`) || '[]');
  t.check((await st()).s === 'scores', 'Enter zapisuje i pokazuje tabelę');
  t.check(list.length === 8 && list[0].name === 'ABA' && list[0].score === 31337, `rekord zapisany jako pierwszy: ${JSON.stringify(list[0])}`);
  await t.shot('przebieg_rekordy');
  await t.tap('Enter');
  await t.sleep(400);
  t.check((await st()).s === 'title', 'klawisz w tabeli wraca do menu');
}
