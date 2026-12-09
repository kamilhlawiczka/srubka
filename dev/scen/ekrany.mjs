// Zrzuty ekranów do obejrzenia: tytuł (robot biegnie pod menu), sterowanie, wstępy poziomów 1, 2 i 4.
export default async function (t) {
  await t.open('');
  t.check(await t.eval('Game.state') === 'title', 'bez #poziom gra zaczyna od menu');
  await t.sleep(3800);
  await t.shot('ekrany_tytul');
  await t.tap('ArrowDown'); await t.sleep(80); await t.tap('ArrowDown'); await t.sleep(80); await t.tap('Enter');
  await t.sleep(400);
  t.check(await t.eval('Game.state') === 'help', 'trzecia pozycja menu to sterowanie');
  await t.shot('ekrany_pomoc');
  for (const n of [1, 2, 4]) { await t.open('#poziom=' + n); await t.sleep(500); await t.shot('ekrany_intro' + n); }
}
