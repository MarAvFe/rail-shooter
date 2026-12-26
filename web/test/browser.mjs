// Opens the real page in headless Chrome: every level starts and draws, buttons, keys and touch work, saving works.
// Usage: node web/test/browser.mjs controls|low|high|end|pad|sunrise [screenshot folder]   (test.sh runs all parts at once; CHROME=/path if not found)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const root = new URL('..', import.meta.url).pathname, [part, shots] = process.argv.slice(2);
const chrome = process.env.CHROME ?? globSync(join(homedir(), '.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell')).sort().at(-1);
if (!chrome) { console.log('BROWSER FAIL no Chrome found; set CHROME'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const server = createServer((q, a) => {
  const path = normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html');
  try { const b = readFileSync(join(root, path)); a.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain' }).end(b); } catch { a.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), 'rail-shooter-'));
const proc = spawn(chrome, ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=0', `--window-size=${shots ? '1280,720' : '800,450'}`,
  '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let failed = 0;
const end = () => { proc.once('exit', () => { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); process.exit(failed ? 1 : 0); }); proc.kill(); };
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${part}: ${name} ${more}`); };
setTimeout(() => { check('time', false, 'over 110 s'); end(); }, 110000);
process.on('uncaughtException', (e) => { check('run', false, e.stack); end(); });

const wsUrl = await new Promise((r) => { let b = ''; proc.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) r(m[0]); }); });
const page = (await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json/list`)).json()).find((p) => p.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const waiting = new Map(), errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 600));
  waiting.get(m.id)?.(m.result); waiting.delete(m.id);
});
const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description}`);
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await js(what)) return true; return false; };
const shot = async (name) => { if (shots) { await sleep(700); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); } };
const key = async (code, ms = 60) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: code }); await sleep(ms); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code }); };
const open = async (path = '') => { await send('Page.navigate', { url: base + path }); await until(path ? 'document.readyState === "complete"' : '!!window.game'); };
const visible = (q) => `!document.querySelector('${q}').hidden`;
const press = async (q) => { const [x, y] = await js(`(() => { const b = document.querySelector('${q}').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };

await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: 'if (!sessionStorage.kept) { localStorage.clear(); sessionStorage.kept = 1; }' });
if (part === 'controls') {
if (shots) { await open('gallery.html'); await sleep(2500); await shot('gallery'); }

await open(); await sleep(800); await shot('title');
check('only level 1 is open at first', await js('[...document.querySelectorAll("#levels button")].map((b) => +!b.disabled).join("")') === '100000');
await press('#go');
check('play starts level 1', await until('game.run?.L.id === 1'));
await until('game.run.t > 0.5');
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowRight', key: 'ArrowRight' });
check('arrow key steers right', await until('game.run.ship.x > 3'));
await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowRight', key: 'ArrowRight' });
await key('Escape');
check('Escape pauses', await js(visible('#paused')));
const s = await js('game.run.s'); await sleep(400);
check('nothing moves while paused', await js('game.run.s') === s);
await key('Escape');
check('Escape again goes on', await until(`game.run.s > ${s}`));
await send('Emulation.setTouchEmulationEnabled', { enabled: true });
const x0 = await js('game.run.ship.x');
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 400, y: 250 }] });
await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 250 }] });
check('dragging a finger left steers left and shoots', await until(`game.run.ship.x < ${x0} - 3 && game.run.fired`));
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await send('Emulation.setTouchEmulationEnabled', { enabled: false });
await js('window.dispatchEvent(new Event("blur"))');
check('leaving the window pauses', await js(visible('#paused')));
await press('#home');
check('home goes back to the title', await until('!game.run'));
await sleep(600);
await key('F1', 1500);
check('a short hold does not open the grown-up menu', !await js(visible('#parent')));
await key('F1', 4000);
check('a 3 second hold opens it', await js(visible('#parent')));
await shot('grown-ups');
await press('#openAll'); await press('#done');
await open(); await sleep(500);
check('settings survive a reload', await js('[...document.querySelectorAll("#levels button")].every((b) => !b.disabled)'));

}

if (part === 'low' || part === 'high') {
  await open();
  for (const n of part === 'low' ? [1, 2, 3] : [4, 5, 6]) {
    await until('!document.getElementById("fade").className');
    await js(`game.start(${n})`);
    const at = await js(`(() => { const r = game.run; for (let i = 0; i < 7200 && r.s < ${[395, 290, 1070, 700, 610, 2060][n - 1]}; i++) {
      const g = r.gaps.find((w) => !w.passed && w.s - r.s < 160), aim = (v) => g ? Math.max(-1, Math.min(1, v / 6)) : 0;
      r.step(1 / 60, { x: g ? aim(g.centre[0] + g.dx - r.ship.x) : 0, y: g ? aim(g.centre[1] - r.ship.y) : 0, fire: false }); if (${n} === 6 && r.s < 1200) r.s++; }
      return r.s | 0; })()`);
    await sleep(1200);
    check(`level ${n} draws`, at > 200, `at ${at} m, ${await js('game.drawn()')}`);
    await shot(`level-${n}`);
  }
}

if (part === 'end') {
  await open();
  await js('game.start(1)');
  await js('game.run.gaps.forEach((g) => g.passed = true); game.run.s = game.run.length - 1');
  check('the end of a level celebrates', await until('game.run.finished'));
  await until('game.run.partyT > 4.8', 30000); await shot('celebration');
  check('and is saved', (await js('localStorage["rail-shooter"]')).includes('"cleared":[1]'));
  check('then goes back to the title', await until('!game.run', 40000));
  check('level 2 is now open', await js('!document.querySelectorAll("#levels button")[1].disabled'));
}

if (part === 'pad') { // a fake PS2 adapter: d-pad is one axis resting at 1.28, buttons are in odd places
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.fake = { connected: true, mapping: '', axes: [0, 0, 1.28], buttons: Array.from({ length: 12 }, () => ({ pressed: false })) };
    navigator.getGamepads = () => [window.fake];` });
  await open();
  const frames = () => js('new Promise((r) => { let n = 4; const f = () => (n-- ? requestAnimationFrame(f) : r()); f(); })'); // the game reads the pad once per frame
  const b = async (i) => { await js(`fake.buttons[${i}].pressed = true`); await frames(); await js(`fake.buttons[${i}].pressed = false`); await frames(); };
  const hat = async (v) => { await js(`fake.axes[2] = ${v}`); await frames(); await js('fake.axes[2] = 1.28'); await frames(); };
  await sleep(500);
  for (const i of [9, 5]) { // straight out of the box
    await b(i);
    check(`button ${i} starts the game on a pad nobody has set up`, await until('!!game.run && !document.getElementById("fade").className'));
    await js('game.pause()'); await press('#home');
    await until('!game.run && !document.getElementById("fade").className');
  }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'F1', key: 'F1' });
  await until(visible('#parent'));
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'F1', key: 'F1' });
  await press('#teach'); await frames();
  await hat(0.71); await hat(-0.43); await hat(-1); await hat(0.14);
  await b(7); await b(7); // the same button twice must not be taken for pause as well
  check('teaching waits for a button not used yet', (await js('document.getElementById("say").textContent')).includes('PAUSE'));
  await b(3);
  check('the controller is learned', await js('JSON.stringify(Object.keys(game.save.pad))') === '["left","right","up","down","fire","pause"]');
  await shot('controller');
  await press('#done'); await sleep(300);
  await b(7);
  check('its shoot button presses play', await until('game.run && game.run.t > 0.3'));
  await js('fake.axes[2] = -0.43');
  check('its d-pad steers right', await until('game.run.ship.x > 3'));
  await js('fake.axes[2] = 0.71');
  check('and left', await until('game.run.ship.x < -1'));
  await js('fake.axes[2] = 1.28');
  await b(3); check('its pause button pauses', await js(visible('#paused')));
  await b(3); check('and goes on', !await js(visible('#paused')));
  await js('fake.buttons[3].pressed = true');
  check('holding pause opens the grown-up menu', await until(visible('#parent'), 9000));
  await js('fake.buttons[3].pressed = false'); await sleep(300);
  await press('#usual');
  await js('fake.axes = [0, 0]; fake.mapping = "standard"; fake.buttons = Array.from({ length: 17 }, () => ({ pressed: false }))'); await sleep(200);
  await press('#done'); await sleep(200);
  await b(9); await js('fake.axes[0] = 1');
  const x = await js('game.run.ship.x');
  check('a normal controller works again', await until(`game.run.ship.x > ${x} + 3`));
}

if (part === 'sunrise') {
  await open();
  check('one ship colour at first', await js('[...document.querySelectorAll("#colours button")].map((b) => +!b.disabled).join("")') === '100');
  await js('localStorage["rail-shooter"] = JSON.stringify({ cleared: [1, 2, 3, 4, 5], colour: 7, pad: { left: 3 } })');
  await open(); await sleep(400);
  check('all colours after levels 2 and 4, and a damaged save is repaired', await js('[...document.querySelectorAll("#colours button")].every((b) => !b.disabled) && game.save.colour === 0'));
  await press('#colours button:nth-child(3)');
  check('picking a colour is saved', (await js('localStorage["rail-shooter"]')).includes('"colour":2'));
  await shot('colours');
  await js('game.start(1)');
  await js('game.run.s = 822; game.run.place(); game.run.follow(0, true); game.run.ship.x = 16; game.run.ship.y = -6'); await js('game.pause()'); await js('document.getElementById("paused").style.background = "none"'); await shot('crashed-ship');
  await js('document.getElementById("resume").click(); 0');
  await js('game.start(6)');
  await until('game.run.L.id === 6');
  await js('game.run.guardian.state = "asleep"; game.run.gaps.forEach((g) => g.passed = true); game.run.s = game.run.length - 1; 0');
  check('the last level leads to the sunrise', await until('!!game.ending', 45000));
  await js('game.ending.t = 9; 0'); await shot('sunrise');
  await key('KeyX');
  check('any press skips it', await until('!game.ending && !document.getElementById("title").hidden'));
}

check('no errors in the console', errors.length === 0, errors.join('\n'));
end();
