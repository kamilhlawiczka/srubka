'use strict';
/* Śrubka – tryb pokazowy: bot przechodzi poziomy, a gra pokazuje, które klawisze wciska.
   Trasy wylicza zawczasu dev/bot.js (przeszukiwanie A* na prawdziwej fizyce gry) i zapisuje w js/demo_data.js
   jako nagrania klawiszy: jeden zestaw wciśniętych klawiszy na każdy krok symulacji.
   Symulacja ma stały krok i nie korzysta z losowości, więc te same klawisze dają ten sam przebieg.

   Nagranie to tablica liczb; każda opisuje odcinek kroków z tymi samymi klawiszami: bity + 128 × liczba kroków.
   Bity (kolejność DEMO_KEYS): 1 lewo, 2 prawo, 4 góra, 8 dół, 16 skok, 32 strzał, 64 plecak.
   „Wciśnięcie” skoku i ↑ (jumpPressed, upPressed) to zmiana z puszczonego na trzymany – jak na klawiaturze. */

const DEMO_KEYS = ['left', 'right', 'up', 'down', 'jump', 'fire', 'jet'];
const DEMO_BIT = Object.fromEntries(DEMO_KEYS.map((k, i) => [k, 1 << i]));

const Demo = {
  input(bits, prev) {
    const inp = {};
    for (const k of DEMO_KEYS) inp[k] = (bits & DEMO_BIT[k]) !== 0;
    inp.jumpPressed = inp.jump && !(prev & DEMO_BIT.jump);
    inp.upPressed = inp.up && !(prev & DEMO_BIT.up);
    return inp;
  },

  encode(frames) {
    const runs = [];
    for (let i = 0; i < frames.length;) {
      let n = 1;
      while (i + n < frames.length && frames[i + n] === frames[i]) n++;
      runs.push(frames[i] + 128 * n);
      i += n;
    }
    return runs;
  },

  decode(runs) {
    const out = [];
    for (const r of runs) for (let n = Math.floor(r / 128); n > 0; n--) out.push(r % 128);
    return Uint8Array.from(out);
  },

  // Odtwarzacz nagrania jednego poziomu. next() oddaje wejście na kolejny krok; po końcu nagrania – nic nie wciska.
  player(levelIndex) {
    const rec = typeof DEMO_RUNS !== 'undefined' && DEMO_RUNS[levelIndex];
    return {
      frames: rec ? this.decode(rec.runs) : new Uint8Array(0),
      goals: rec ? rec.goals : ['key', 'door'],
      i: 0, prev: 0, bits: 0,
      next() {
        this.bits = this.i < this.frames.length ? this.frames[this.i] : 0;
        this.i++;
        const inp = Demo.input(this.bits, this.prev);
        this.prev = this.bits;
        return inp;
      },
    };
  },

  // Cel, do którego bot teraz zmierza (kolejność z nagrania): pierwszy jeszcze nieosiągnięty.
  // 'turret@x,y' = zniszczyć działko stojące w polu (x, y), 'boss' = pokonać strażnika.
  goal(goals, w) {
    const p = w.player;
    const done = g => {
      if (g.startsWith('turret@')) {
        const [tx, ty] = g.slice(7).split(',').map(Number);
        return !w.enemies.some(e => e instanceof Turret && Math.floor(e.x / 16) === tx && Math.floor(e.y / 16) === ty);
      }
      if (g === 'boss') return !w.boss || w.boss.dead;
      return { blaster: p.hasGun, jetpack: p.hasJet, key: p.hasKey, door: w.finished }[g];
    };
    return goals.find(g => !done(g)) || 'door';
  },

  goalName(goal) { return DEMO_GOAL_NAMES[goal.split('@')[0]]; },
};

const DEMO_GOAL_NAMES = { blaster: 'BLASTER', jetpack: 'PLECAK', key: 'KARTA DOSTĘPU', door: 'WYJŚCIE', turret: 'DZIAŁKO',
  boss: 'STRAŻNIK' };
