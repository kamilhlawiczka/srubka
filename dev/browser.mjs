// Testy w prawdziwej przeglądarce: node dev/browser.mjs dev/scen/<scenariusz>.mjs
// Uruchamia headless Chrome, otwiera grę i wykonuje scenariusz przez Chrome DevTools Protocol:
// naciska klawisze, czyta stan gry (window.Game), sprawdza warunki (t.check) i zapisuje zrzuty ekranu
// do dev/out/ (albo do $OUT). Kod wyjścia 1: wyjątek w scenariuszu, błąd w konsoli strony albo niespełniony warunek.
// Wymaga: google-chrome (albo $CHROME) i Node.js 22+ (wbudowany WebSocket).
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT || path.join(HERE, 'out');
const GAME = pathToFileURL(path.join(HERE, '..', 'index.html')).href;
const PORT = 9333;
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(path.join(tmpdir(), 'srubka-chrome-'));

const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=960,576',
  '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });

let ws, id = 0;
const pending = new Map();
const errors = [], failures = [];
async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise(r => ws.addEventListener('open', r, { once: true }));
        ws.addEventListener('message', ev => {
          const m = JSON.parse(ev.data);
          if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
          if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
          if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
            errors.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' '));
        });
        return;
      }
    } catch (e) { /* Chrome jeszcze nie wstał */ }
    await sleep(200);
  }
  throw new Error('Chrome nie odpowiada');
}
function send(method, params = {}) {
  return new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
}

const KEYS = {
  ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40],
  Space: [' ', 32], KeyX: ['x', 88], KeyC: ['c', 67], Enter: ['Enter', 13], Escape: ['Escape', 27], KeyQ: ['q', 81],
  KeyA: ['a', 65], KeyB: ['b', 66], Backspace: ['Backspace', 8],
};

// API dla scenariuszy (pierwszy argument funkcji eksportowanej przez scenariusz)
const api = {
  sleep, nav: 0,
  async key(code, type) {
    const [key, vk] = KEYS[code];
    await send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
      text: type === 'keyDown' && key.length === 1 ? key : undefined });
  },
  down(code) { return api.key(code, 'keyDown'); },
  up(code) { return api.key(code, 'keyUp'); },
  async tap(code, ms = 80) { await api.down(code); await sleep(ms); await api.up(code); },
  async hold(code, ms) { await api.down(code); await sleep(ms); await api.up(code); },
  check(cond, what) {                                        // asercja: niespełniona = kod wyjścia 1
    console.log((cond ? '  tak: ' : '  NIE: ') + what);
    if (!cond) failures.push(what);
  },
  async eval(expr) {                                         // wyrażenie JS w stronie gry, wynik jako wartość
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
    return r.result.result.value;
  },
  async shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(OUT, name + '.png');
    writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    console.log('zrzut:', file);
  },
  // Ten sam adres różniący się tylko #hash nie przeładowałby strony – stąd zmienny parametr ?r=N.
  async open(hash = '') {
    await send('Page.navigate', { url: GAME + '?r=' + (++api.nav) + hash });
    await sleep(800);
  },
};

let ok = true;
try {
  if (!process.argv[2]) throw new Error('podaj scenariusz, np. node dev/browser.mjs dev/scen/przebieg.mjs');
  await connect();
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const scen = await import(pathToFileURL(path.resolve(process.argv[2])).href);
  await scen.default(api);
} catch (e) {
  ok = false;
  console.log('BŁĄD SCENARIUSZA:', e.message);
} finally {
  console.log(errors.length ? 'błędy w konsoli:\n  ' + errors.join('\n  ') : 'konsola: bez błędów');
  console.log(failures.length ? `niespełnione warunki: ${failures.length}` : 'wszystkie warunki spełnione');
  ws && ws.close();
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
process.exit(ok && !errors.length && !failures.length ? 0 : 1);
