# Śrubka – ta gra powstała przypadkiem, jako halucynacja AI.

> **Jak zagrać:** wystarczy jeden plik [`dist/srubka.html`](dist/srubka.html). Pobierz go i otwórz w przeglądarce.
> Możesz też zagrać online: **https://kamilhlawiczka.github.io/srubka/**
## Śrubka – platformówka w przeglądarce

Mały robot Śrubka przywraca do działania stację orbitalną. Na każdym z 17 poziomów trzeba zdobyć kartę dostępu,
która otwiera wyjście; po drodze są znajdźki, wrogowie, lasery, kwas i ruchome platformy.

Gra jest napisana od zera w HTML, CSS i JavaScripcie: bez bibliotek, bez budowania i bez plików graficznych ani dźwiękowych.
Kafelki i postacie to bloki `<div>`, grafikę rysuje kod przy starcie, a dźwięki są syntezowane przez Web Audio.
Nie korzysta z niczego, co jest w `../orginal_game/` ani w `../src/`.

## Uruchomienie

Otwórz `index.html` w przeglądarce (Chrome, Firefox, Edge, Safari). Działa też bezpośrednio z dysku (`file://`),
bo skrypty są zwykłymi plikami `<script>`, a nie modułami.

Do testów: `index.html#poziom=4` od razu zaczyna grę na poziomie 4, a `index.html#pokaz=4` – pokaz bota na poziomie 4.

## Sterowanie

| Klawisz | Akcja |
|---|---|
| ← → (A D) | ruch |
| Spacja, Z, ↑ | skok (dłużej wciśnięty = wyższy skok) |
| ↑ ↓ (W S) | drabina |
| ↓ + skok | zeskok z pomostu lub szczytu drabiny |
| X, J, Ctrl | strzał (po zdobyciu blastera) |
| C, K, Shift (przytrzymaj) | plecak odrzutowy (po zdobyciu plecaka) |
| Esc, P | pauza (Q w pauzie – wyjście do menu) |
| M / F | dźwięk / pełny ekran |

Działa też pad (Gamepad API, standardowy układ): A – skok, X – strzał, B, RB lub RT – plecak, Start – pauza.

## Zasady

- Karta dostępu otwiera wyjście; bez niej drzwi są zamknięte.
- Znajdźki: nakrętka 50, kryształ 100, chip 250, zębatka 500 punktów. Zebranie wszystkich na poziomie daje bonus.
- Wrogowie (punkty / liczba trafień): pełzak 200 / 1, dron 300 / 2, działko 500 / 3. Działko strzela, gdy widzi robota.
- Na ostatnim poziomie kartę ma strażnik doku (boss, 5000 punktów, 24 trafienia). Budzi się, gdy robot wejdzie na arenę,
  i powtarza cykl: jazda w stronę robota, salwa, ostrzeżenie (oko świeci na żółto), szarża do ściany, chwila ogłuszenia.
  - Niskie kule trzeba przeskoczyć. Od połowy życia w salwie leci też kula wysoko: pod nią trzeba zostać na ziemi.
  - Pancerz z przodu odbija strzały. Strażnika trafia się w plecy, np. po przeskoczeniu jego szarży,
    albo wtedy, gdy po uderzeniu w ścianę stoi ogłuszony.
  - Na pomostach nad areną strażnik robota nie dosięgnie, ale stamtąd nie da się go też trafić.
  - Gdy robot zginie, strażnik zachowuje uszkodzenia i zasypia, dopóki robot nie wróci na arenę.
- Dodatkowe życie co 20 000 punktów i z zielonych baterii; najwyżej 9 żyć.
- Punkty kontrolne (słupki z lampką, która po dotknięciu zmienia kolor na zielony) zapamiętują miejsce odrodzenia.
- Kanistry paliwa odnawiają się po kilku sekundach.
- Przejście poziomu odblokowuje następny w menu „Wybór poziomu” (poziomy są w dwóch kolumnach, ← → zmienia kolumnę);
  8 najlepszych wyników zapisuje się w przeglądarce (`localStorage`, klucze `srubka.*`).

## Poziomy

| | Poziom | Co nowego |
|---|---|---|
| 1 | Śluza wejściowa | karta i wyjście, pomosty, kolce |
| 2 | Magazyn | drabiny, blaster, pełzaki, dron |
| 3 | Hangar | plecak odrzutowy, platformy nad kwasem |
| 4 | Reaktor | lasery, działko, punkty kontrolne |
| 5 | Kanały chłodzenia | skała, kolce, kanistry paliwa, winda |
| 6 | Laboratorium | zeskok przez pomosty (↓ + skok) |
| 7 | Hydroponika | piętra z pomostów, platforma nad kwasem, skoki po słupkach |
| 8 | Szyb windy | poziom w pionie: winda, schody z pomostów, drony, działko przy wyjściu |
| 9 | Zbrojownia | cztery działka; skrzynie zasłaniają przed kulami |
| 10 | Zsyp odpadów | bez blastera; kolce na suficie, więc nad pełzakami trzeba skakać nisko |
| 11 | Maszt anteny | na zewnątrz stacji: plecak, wysięgniki, dziura w poszyciu |
| 12 | Serwerownia | ciągi laserów gasnących po kolei |
| 13 | Kopalnia asteroidy | winda w skale, ciasne tunele, lot nad przepaścią |
| 14 | Panele słoneczne | na zewnątrz: platformy, winda i działka nad pustką |
| 15 | Rdzeń stacji | wszystko naraz: lasery w szybach, kwas, działka, plecak |
| 16 | Mostek kapitański | działka, lasery i kwas na jednym poziomie |
| 17 | Dok startowy | finał: walka ze strażnikiem doku |

## Pokaz: bot przechodzi poziomy

W menu wybierz **POKAZ: JAK PRZEJŚĆ** i poziom. Wszystkie poziomy są tu dostępne, także te jeszcze nieodblokowane.
Robot przechodzi wybrany poziom sam, a potem kolejne. Pasek u dołu ekranu pokazuje klawisze, które bot właśnie wciska
(← → ↑ ↓, SKOK, STRZAŁ, PLECAK), i jego bieżący cel: blaster, plecak, działko, strażnik, karta albo wyjście.
Pokaz kończy Esc, Q, Enter albo Backspace. Pokaz nie zapisuje wyników i nie odblokowuje poziomów.

## Jak to jest zrobione

**Pętla ze stałym krokiem.** `requestAnimationFrame` mierzy czas klatki i dokłada go do akumulatora, a symulacja
wykonuje tyle kroków po 1/60 s, ile się zmieści (`js/game.js`). Resztę akumulatora render wykorzystuje do interpolacji
położeń, więc ruch jest płynny przy każdej częstotliwości odświeżania, a fizyka jest zawsze taka sama.

**Mapa z kafelków.** Poziom to tablica napisów, gdzie jeden znak oznacza jedno pole 16×16 px (`js/levels.js`, legenda na początku pliku).
`js/level.js` odpowiada na pytania „czy tu jest ściana / drabina / kolce” i dobiera odmianę kafelka do sąsiadów
(maska 4-bitowa: góra, prawo, dół, lewo).

**Kolizje z siatką.** Ruch jest rozdzielony na osie: najpierw X, potem Y. W każdej osi prostokąt gracza dosuwa się do
pierwszego pełnego pola (`js/physics.js`). Pomosty i szczyty drabin są „jednostronne”, czyli blokują tylko wtedy,
gdy w poprzednim kroku gracz był nad nimi.

**Ruch gracza** (`js/entities.js`, parametry w `js/config.js`):
- przyspieszanie i hamowanie zamiast stałej prędkości;
- *coyote time*: skok jeszcze chwilę po zejściu z krawędzi;
- bufor skoku: skok wciśnięty tuż przed lądowaniem;
- skok o zmiennej wysokości;
- drabiny, plecak z paliwem;
- przenoszenie przez ruchome platformy.

**Strażnik (boss)** (`Boss` w `js/entities.js`) to automat stanów z zegarem: sen → pobudka → jazda → salwa →
ostrzeżenie → szarża → ogłuszenie → jazda… Tor jazdy wyznacza się przy wczytaniu poziomu: od miejsca startu w lewo
i w prawo do ściany, znacznika `:` albo krawędzi podłogi. Jak wszystko w grze, strażnik nie używa losowości,
więc nagranie bota odtwarza walkę zawsze tak samo.

**Rysowanie blokami `<div>`.** Każdy kafelek, postać i znak napisu to `<div>` (litera to `<i>`) z tłem z arkusza grafiki.
Położenie, klatkę i odmianę ustawiają zmienne CSS `--x --y --f --v`, a rozmiary liczy `calc()`.
- **Skala:** `--s` to całkowita wielokrotność w pikselach urządzenia, z `image-rendering: pixelated`.
- **Kamera:** przesuwa cały `#world` jednym `transform`. W walce ze strażnikiem obejmuje całą arenę (ze ścianami),
  żeby szarża nie zaczynała się poza ekranem; wstrząs ekranu dotyczy tylko obrazu.
- **Animacje kafelków:** kwas, lasery i lampy animuje CSS po atrybutach `data-a2`/`data-a4` na `#world`, więc
  w każdej klatce nie trzeba dotykać tysięcy kafelków.
- **Obiekty ruchome:** tworzone są w DOM przy pierwszym pokazaniu, a usuwane, gdy znikną z gry (`js/render.js`).

**Grafika w kodzie.**
- `js/art.js`: ręcznie narysowane sprite'y jako napisy, w których jeden znak oznacza jeden kolor palety.
- `js/art_proc.js`: kafelki generowane proceduralnie, font 5×7 z polskimi literami i logo.
- `js/gfx.js`: zamienia arkusze na obrazy PNG (canvas → `data:` URL) i wstawia klasy CSS `.s-<nazwa>`.

**Bot** (`dev/bot.js`). Trasy pokazu liczy się zawczasu, w Node.js, a gra je tylko odtwarza (`js/demo.js`).
Symulacja ma stały krok i nie używa losowości, więc te same klawisze zawsze dają ten sam przebieg.
- Bot klonuje cały świat gry (gracza, wrogów, pociski, lasery, platformy) i sprawdza, co się stanie po wciśnięciu
  danych klawiszy. Używa przy tym prawdziwego kodu gry (`World`, `Player`).
- Poziom dzieli na etapy: najpierw potrzebny sprzęt (blaster, plecak), potem karta, na końcu wyjście.
  Jeśli kartę ma strażnik, przed nią jest etap „pokonaj strażnika”. Pole karty wychodzi dopiero po walce,
  bo karta zostaje tam, gdzie strażnik zginął.
  Z blasterem w ręku dochodzą etapy „zniszcz działko” dla działek leżących po drodze (z plecakiem „po drodze”
  liczy się także w locie), bo działko strzela robotowi w plecy, gdy ten czeka np. na platformę. Każdy etap przeszukuje algorytmem A*. Jeden ruch to 8 kroków symulacji z jednym zestawem klawiszy: bieg, skok krótki
  albo długi, drabina, zeskok, plecak, czekanie (także czekanie na platformę jako jeden długi ruch).
  Strzał jest odruchem: bot strzela, gdy wróg jest przed nim na linii strzału.
- Heurystyka to odległość do celu po siatce kafelków z przybliżoną fizyką: skok najwyżej 2 pola w górę, drabiny,
  pomosty, a z plecakiem lot w dowolną stronę. Jazda platformą i windą kosztuje tyle, ile naprawdę trwa,
  a podskakiwanie na jadącej platformie nie skraca drogi. Do tego kara za życie działek, na których linii
  strzału stoi robot.
- W etapie „pokonaj strażnika” celem jest podłoga jego toru. Heurystyka to jego życie plus czas do najbliższej chwili,
  w której da się go trafić: ogłuszenia albo szarży, gdy robot jest już za jego plecami. Bez tego drugiego składnika
  heurystyka stałaby w miejscu przez cały cykl, w którym pancerz odbija strzały, a przeszukiwanie błądziłoby na ślepo.
  Stan strażnika (faza i zegar) jest częścią stanu przeszukiwania, bo od niego zależy, co strażnik zrobi za chwilę.
  Walka trwa kilka cykli, a postęp mierzą trafienia, nie droga, więc ten etap od razu szuka zachłannie (waga 6).
- W etapie „zniszcz działko” celem nie jest pole działka, tylko pola, z których da się je trafić: ten sam rząd,
  w zasięgu blastera, bez ściany i skrzyni pomiędzy. Życie tego działka liczy się w heurystyce zawsze, nie tylko
  na jego linii strzału, bo inaczej bot unikałby jedynego miejsca, z którego może je zestrzelić.
- Czekanie na platformę liczy się w przeszukiwaniu jak jeden zwykły ruch. Gdyby liczyło się w całości,
  A* najpierw sprawdzałby każdy skok w miejscu, jaki da się w tym czasie wykonać.
- Ruch, po którym robot ginie, odpada. Od dronów bot trzyma margines 1,5 px, bo ich falowanie liczy `Math.sin`,
  a ta funkcja w różnych przeglądarkach może się różnić na ostatnim bicie.
- Cel etapu zalicza się dopiero wtedy, gdy robot może z tego miejsca przeżyć jeszcze kilka ruchów. Karta wzięta
  w skoku między dwoma pełzakami pod kolcami byłaby pułapką, z której następny etap nie miałby wyjścia.
- Gotowe nagranie bot odtwarza jeszcze raz od startu poziomu, tak jak gra. Potem zapisuje je w `js/demo_data.js`
  jako odcinki „klawisze × liczba kroków”.

**Dźwięk** (`js/audio.js`): krótkie efekty z oscylatorów i filtrowanego szumu, bez plików audio.
Zgodnie z zasadami przeglądarek dźwięk włącza się po pierwszym klawiszu lub kliknięciu.

## Pliki

```
index.html        szkielet: #view (gwiazdy, #world), #hud, #overlay; skrypty w kolejności zależności
style.css         skalowanie, warstwy, sprite'y, napisy, HUD
js/config.js      wszystkie stałe: rozmiary, fizyka, punktacja
js/art.js         paleta, klasa Pix, sprite'y rysowane ręcznie
js/art_proc.js    kafelki proceduralne, font, logo
js/levels.js      mapy 17 poziomów (do edycji w zwykłym edytorze)
js/level.js       mapa poziomu: typy pól, autotiling
js/physics.js     kolizje prostokąt–siatka
js/entities.js    gracz, wrogowie, pociski, przedmioty, drzwi, lasery, platformy, efekty
js/world.js       stan poziomu: aktualizacja, zbieranie, śmierć, kamera
js/gfx.js         arkusze → CSS, napisy z fontu bitmapowego
js/audio.js       efekty dźwiękowe (Web Audio)
js/input.js       klawiatura i pad, buforowane na krok symulacji
js/render.js      DOM: budowa poziomu, synchronizacja obiektów, kamera
js/ui.js          menu, ekrany, HUD, zapis wyników, pasek pokazu
js/demo.js        tryb pokazowy: format nagrań i odtwarzanie
js/demo_data.js   nagrania bota dla każdego poziomu (plik generowany przez dev/bot.js)
js/game.js        stany gry i główna pętla
dev/check.js      kontrola bez przeglądarki (opis niżej)
dev/bot.js        bot: liczy przejścia poziomów do pokazu
dev/browser.mjs   testy w headless Chrome: klawisze, stan gry, zrzuty ekranu
dev/scen/*.mjs    scenariusze testów w przeglądarce
dev/preview.js    podgląd całej grafiki w PNG
dev/mapa.js       podgląd całego poziomu w PNG
dev/load.js       wczytywanie skryptów gry w Node (vm) i prosty koder PNG
```

## Narzędzia deweloperskie (Node.js)

```
node dev/check.js                          # grafika, poziomy, osiągalność, test losowy, napisy; kod wyjścia 1 = błąd
node dev/check.js 7 9                      # to samo tylko dla poziomów 7 i 9
node dev/preview.js podglad.png 3          # wszystkie arkusze grafiki w skali 3
node dev/mapa.js 7 mapa7.png               # cały poziom 7 w PNG (niewidoczne znaczniki ':' jako różowe kropki)
node dev/browser.mjs dev/scen/przebieg.mjs # scenariusz w headless Chrome; zrzuty w dev/out/
node dev/bot.js                            # nagrania pokazu dla wszystkich poziomów (kilka–kilkanaście minut)
node dev/bot.js 4                          # tylko poziom 4 (pozostałe nagrania zostają)
```

`dev/check.js` dla każdego poziomu sprawdza, czy z miejsca startu da się dojść do karty, wyjścia i wszystkich znajdziek.
Używa prawdziwej fizyki gracza (`Player` z gry), przeszukując ruchy: chód, skoki, drabina, zeskok, plecak.
Ruchome platformy przybliża pomostami wzdłuż ich trasy. Jeśli kartę ma strażnik, osiągalne musi być każde pole
jego toru (karta zostaje tam, gdzie zginie); do tego test: strażnik śpi, dopóki robot nie wejdzie na arenę,
a zniszczony zostawia kartę na podłodze.
Potem każdy poziom przez 60 s dostaje losowe sterowanie, co ma wyłapać wyjątki. Sprawdza też,
czy nagranie bota, odtworzone od startu, kończy się w drzwiach. Na koniec sprawdza, czy każdy znak napisów ma glif w foncie.

`dev/browser.mjs` uruchamia headless Chrome (wymaga `google-chrome` albo zmiennej `CHROME` oraz Node.js 22+)
i wykonuje scenariusz przez Chrome DevTools Protocol. Scenariusz naciska klawisze, czyta stan gry (`window.Game`)
i sprawdza warunki (`t.check`). Kod wyjścia 1 oznacza wyjątek w scenariuszu, błąd w konsoli strony albo niespełniony warunek. Scenariusze:

| Plik | Co sprawdza |
|---|---|
| `l1_ruch.mjs` | bieg, skok, zbieranie, liczba kroków symulacji na sekundę |
| `przebieg.mjs` | karta → drzwi → podsumowanie → poziom 2; śmierć i odrodzenie; koniec gry → wpis do rekordów |
| `poziomy.mjs` | drabina, blaster, plecak, platformy, lasery, działka; pauza i menu |
| `ekrany.mjs` | zrzuty ekranu tytułowego, sterowania i wstępów |
| `boss.mjs` | strażnik na poziomie 17: pobudka, kamera na arenie, pasek życia, pancerz z przodu, trafienia w plecy i w czasie ogłuszenia, salwa nisko i wysoko, karta po zniszczeniu |
| `pokaz.mjs` | pokaz z menu: poziom 1 → podsumowanie → poziom 2, nic się nie zapisuje; każdy poziom z `#pokaz=N` dochodzi do wyjścia |

Scenariusze teleportują robota w konkretne pola map, więc po zmianie poziomów trzeba poprawić w nich współrzędne.

Po zmianie mapy w `js/levels.js` uruchom `node dev/check.js`. Jeśli zgłosi, że pokaz nie kończy się w drzwiach,
policz nagranie tego poziomu od nowa: `node dev/bot.js N`. To samo po zmianie fizyki w `js/config.js` albo w `js/entities.js`.
