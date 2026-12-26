// The page: screens, buttons, keyboard, gamepad, touch, saving. The game itself is in game.js.
import * as T from './vendor/three.module.js';
import { Run } from './game.js';
import { kite, sled, HULLS, lights, model, SCENERY } from './art.js';
import { sky, clamp, random } from './world.js';
import { Ending } from './ending.js';
import * as padMap from './pad.js';
import * as sound from './sound.js';

const $ = (id) => document.getElementById(id), KEY = 'rail-shooter';
const SKIES = ['#8ec9f0,#b3d892', '#f5b39a,#e7cba2', '#7fb4ea,#eef5fb', '#c9a3e8,#f3a8d6', '#a99ad6,#aaceb8', '#5d5a8f,#f6a98f'];

// ---------- saving ----------
const save = { cleared: [], speed: 1, music: 0.8, sfx: 0.9, invert: false, openAll: false, colour: 0, pad: {} };
try { // a damaged or old save falls back to the defaults, field by field
  const old = JSON.parse(localStorage.getItem(KEY)) ?? {};
  for (const k in save) if (typeof old[k] === typeof save[k] && Array.isArray(old[k]) === Array.isArray(save[k])) save[k] = old[k];
} catch { /* defaults */ }
if (![0, 1, 2].includes(save.colour)) save.colour = 0;
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private window: play without saving */ } };
const isOpen = (n) => n === 1 || save.openAll || save.cleared.includes(n - 1) || save.cleared.includes(n);

// ---------- drawing ----------
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); // shortcut: fixed quality; lower it from measured frame time if a phone struggles
const lobby = (() => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(40, 1, 0.5, 1200), ships = [new T.Group(), new T.Group()];
  scene.add(sky({ sky: ['#8ec9f0', '#fde9d6'], fog: '#fbdcc8' }), ...ships);
  [[-34, 2, -50], [30, -6, -40], [2, -11, -34], [-17, -9, -22], [21, 13, -60]].forEach((at, i) => { const c = model(SCENERY.cloud({}, random(i)), 0); c.position.set(...at); scene.add(c); });
  lights(scene, '#fff4e0');
  return { scene, camera, ships };
})();
function dressShips() {
  [kite, sled].forEach((make, i) => {
    lobby.ships[i].traverse((o) => o.geometry?.dispose());
    lobby.ships[i].clear().add(make(save.colour));
  });
}
let run = null, ending = null, level = 0, paused = false, busy = false, t = 0, before = 0;

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  for (const c of [lobby.camera, run?.camera, ending?.camera]) if (c) {
    c.aspect = innerWidth / innerHeight;
    c.fov = c === lobby.camera ? 40 : c === ending?.camera ? 55 : clamp(70 + (1.4 - c.aspect) * 30, 70, 95); // upright phone: see a bit more
    c.updateProjectionMatrix();
  }
}
addEventListener('resize', resize);

function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - before) / 1000, dt = Math.min(real, 0.05); // after a hiccup the game slows down instead of jumping
  before = now; t += dt;
  readPad();
  watchHold(Math.min(real, 0.5));
  if (run) {
    if (!paused) {
      run.step(dt, input());
      if (run.partyT > 7.5) change(level === 6 ? sunrise : leave);
      if (!run.finished) sound.wind(run.speed / run.L.speed, run.hover ? 1.25 : 1);
    }
    renderer.render(run.scene, run.camera);
    return;
  }
  if (ending) {
    ending.step(dt);
    if (ending.t > 17) change(leave);
    renderer.render(ending.scene, ending.camera);
    return;
  }
  const wide = clamp(lobby.camera.aspect, 0.6, 1.6);
  lobby.ships.forEach((s, i) => {
    s.position.set((i ? 1 : -1) * 3.1 * wide, 4.2 + Math.sin(t * 2 + i * 1.3) * 0.35, 0);
    s.rotation.set(0.12, (i ? -0.55 : 0.55) + Math.PI + Math.sin(t * 0.6 + i) * 0.25, Math.sin(t * 1.5 + i) * 0.08);
    s.children[0].userData.flame.children.forEach((f) => f.scale.set(1, 1, 0.8 + 0.15 * Math.sin(t * 9)));
  });
  lobby.camera.position.set(0, 4, 23);
  lobby.camera.lookAt(0, 2, 0);
  renderer.render(lobby.scene, lobby.camera);
}

// ---------- screens ----------
const later = (ms) => new Promise((r) => setTimeout(r, ms));
async function change(to) { // fade out, swap, fade in; presses in between are ignored
  if (busy) return;
  busy = true;
  $('fade').className = 'on';
  await later(420);
  try { await to(); } catch (e) { console.error(e); leave(); }
  before = performance.now();
  $('fade').className = '';
  busy = false;
}
function sunrise() {
  leave();
  ending = new Ending(save.colour);
  resize();
  $('title').hidden = true;
  sound.music('music_ending');
}
const skipEnding = () => { if (ending?.t > 3) change(leave); };
function leave() {
  run?.dispose(); ending?.dispose();
  run = ending = null; paused = false;
  sound.wind(null);
  sound.music('music_title');
  document.body.classList.remove('playing');
  $('paused').hidden = true;
  $('title').hidden = false;
  drawLevels();
  $('go').focus({ focusVisible: false });
}
const next = () => [1, 2, 3, 4, 5, 6].find((n) => !save.cleared.includes(n)) ?? 1;

const start = (n) => change(async () => {
  const r = await fetch(`levels/level_${n}.json`);
  if (!r.ok) throw new Error(`level ${n}: ${r.status}`);
  const L = await r.json();
  run?.dispose();
  level = n; paused = false;
  run = new Run(L, { colour: save.colour, speed: save.speed, on: happened });
  resize();
  $('title').hidden = $('paused').hidden = true;
  document.body.classList.add('playing');
  $('orbs').className = 'screen-play';
  drawOrbs();
  document.activeElement?.blur();
  sound.music(L.music);
});

const NOISE = { shot: () => sound.play('sfx_shot', 0.95 + Math.random() * 0.1), hit: () => sound.play('sfx_hit'), pop: () => sound.play('sfx_puff'),
  bump: () => sound.play('sfx_boop'), gap: () => sound.play('sfx_gap'), gate: () => sound.play('sfx_jingle'), orb: () => { sound.chime(); drawOrbs(); } };
function happened(what) {
  if (what !== 'finish') return NOISE[what]?.();
  sound.play('sfx_jingle');
  sound.wind(null);
  $('orbs').classList.add('party');
  if (!save.cleared.includes(level)) { save.cleared.push(level); store(); }
}
function drawOrbs() { // ten shapes; 80 % of the orbs fills the row
  const n = Math.round(run.collected / (run.orbTotal * 0.8) * 10);
  [...$('orbs').children].forEach((o, i) => o.classList.toggle('on', i < n));
}
$('orbs').innerHTML = '<i></i>'.repeat(10);

function drawLevels() {
  $('levels').replaceChildren(...SKIES.map((c, i) => {
    const b = document.createElement('button');
    b.className = 'round';
    b.disabled = !isOpen(i + 1);
    b.setAttribute('aria-label', `Level ${i + 1}`);
    b.style.background = `linear-gradient(${c.split(',')[0]} 55%, ${c.split(',')[1]} 56%)`;
    if (save.cleared.includes(i + 1)) b.innerHTML = '<svg viewBox="0 0 24 24" style="fill:#fff3b0;stroke:#4a3f66;stroke-width:1"><path d="m12 2 3 6.500 7 .8-5.200 4.700 1.500 7L12 17.500 5.700 21l1.500-7L2 9.300l7-.8z"/></svg>';
    b.onclick = () => start(i + 1);
    return b;
  }));
  const open = save.openAll ? 3 : 1 + [2, 4].filter((n) => save.cleared.includes(n)).length; // a new colour after levels 2 and 4
  $('colours').replaceChildren(...HULLS.map(([main, light], i) => {
    const b = document.createElement('button');
    b.className = i === save.colour ? 'round mine' : 'round';
    b.disabled = i >= open;
    b.setAttribute('aria-label', `Colour ${i + 1}`);
    b.style.background = `linear-gradient(135deg, ${main} 55%, ${light} 56%)`;
    b.onclick = () => { save.colour = i; store(); dressShips(); drawLevels(); $('colours').children[i].focus({ focusVisible: false }); sound.play('sfx_honk'); };
    return b;
  }));
}
function pause() {
  if (!run || run.finished || paused || busy || !$('parent').hidden) return;
  paused = true;
  sound.wind(null);
  $('paused').hidden = false;
  $('resume').focus({ focusVisible: false });
}
function resume() {
  paused = false;
  $('paused').hidden = true;
  document.activeElement?.blur();
}
$('go').onclick = () => start(next());
$('pause').onclick = pause;
$('resume').onclick = resume;
$('again').onclick = () => { run.toCheckpoint(); resume(); };
$('home').onclick = () => change(leave);

// ---------- grown-up menu: only behind a 3 second hold ----------
let gearDown = false, padHold = false, held = 0;
function watchHold(dt) {
  const on = gearDown || padHold || keys.has('F1');
  $('gear').classList.toggle('holding', on);
  held = on ? held + dt : 0;
  if (held >= 3 && $('parent').hidden) {
    gearDown = false; held = -1e9;
    if (run) pause();
    for (const k of ['speed', 'music', 'sfx']) $(k).value = save[k];
    for (const k of ['invert', 'openAll']) $(k).checked = save[k];
    $('say').hidden = true;
    $('parent').hidden = false;
    $('done').focus({ focusVisible: false });
  }
}
$('gear').onpointerdown = () => { gearDown = true; };
addEventListener('pointerup', () => { gearDown = false; });
addEventListener('pointercancel', () => { gearDown = false; });
$('parent').oninput = (e) => {
  save[e.target.id] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value;
  sound.setVolume(save.music, save.sfx);
  store();
};
$('parent').onsubmit = (e) => e.preventDefault();
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});
$('done').onclick = () => { lesson = null; $('parent').hidden = true; if (!run) { drawLevels(); $('go').focus({ focusVisible: false }); } else $('resume').focus({ focusVisible: false }); };
const spanish = navigator.language.startsWith('es');
if (spanish) {
  document.documentElement.lang = 'es';
  for (const e of document.querySelectorAll('[data-es]')) e.textContent = e.dataset.es;
}

// ---------- input ----------
const keys = new Set(), pad = { x: 0, y: 0, fire: false }, finger = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
const STEER = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1] };
function input() {
  let x = pad.x + finger.x, y = pad.y + finger.y;
  for (const k of keys) if (STEER[k]) { x += STEER[k][0]; y += STEER[k][1]; }
  const l = Math.max(1, Math.hypot(x, y));
  return { x: x / l, y: (save.invert ? -y : y) / l, fire: keys.has('Space') || pad.fire || finger.id !== null };
}
function honk() {
  sound.play('sfx_honk', 0.95 + Math.random() * 0.13);
  if (run && !paused) run.honk();
}
/** Arrows or stick move between the buttons of the screen on top. */
function move(dir) {
  const top = [$('parent'), $('paused'), $('title')].find((s) => !s.hidden);
  if (!top) return; // the ending has no buttons
  const list = [...top.querySelectorAll('button:not(:disabled), input')], i = list.indexOf(document.activeElement);
  list[(i + dir + list.length) % list.length]?.focus({ focusVisible: true });
}
const playing = () => run && !paused;

addEventListener('keydown', (e) => {
  sound.unlock();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'F1' || STEER[e.code] || (playing() && e.code === 'Space')) if (e.target.type !== 'range' || e.code === 'F1') e.preventDefault();
  if (e.repeat) return;
  skipEnding();
  keys.add(e.code);
  if (e.code === 'Escape') { if (!$('parent').hidden) $('done').click(); else if (paused) resume(); else pause(); return; }
  if (playing()) {
    if (e.code === 'KeyR') run.finished || run.toCheckpoint();
    else if (!STEER[e.code] && e.code !== 'Space' && e.code !== 'F1') honk();
  } else if (STEER[e.code]) { if (e.target.type !== 'range') move(STEER[e.code][0] - STEER[e.code][1] > 0 ? 1 : -1); }
  else if (!['Space', 'Enter', 'Tab', 'F1'].includes(e.code)) honk();
});
addEventListener('keyup', (e) => keys.delete(e.code));

// Touch or mouse: the ship follows how far you drag from where you pressed, and shoots meanwhile. A second finger honks.
const view = $('view');
view.onpointerdown = (e) => {
  if (!playing() || finger.id !== null) { honk(); return; }
  Object.assign(finger, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
  view.setPointerCapture(e.pointerId);
};
view.onpointermove = (e) => {
  if (e.pointerId !== finger.id) return;
  const reach = Math.min(innerWidth, innerHeight) * 0.16;
  finger.x = clamp((e.clientX - finger.x0) / reach, -1, 1);
  finger.y = clamp((finger.y0 - e.clientY) / reach, -1, 1);
};
view.onpointerup = view.onpointercancel = (e) => { if (e.pointerId === finger.id) Object.assign(finger, { id: null, x: 0, y: 0 }); };
addEventListener('pointerdown', () => { sound.unlock(); skipEnding(); });
addEventListener('pointerup', sound.unlock); // phones only accept the release as "the first press"
addEventListener('contextmenu', (e) => e.preventDefault());

let was = { other: [] }, stickWas = 0, seen = false, lesson = null;
function readPad() {
  const p = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected);
  if (!p) {
    if (seen) { Object.assign(pad, { x: 0, y: 0, fire: false }); padHold = seen = false; was = { other: [] }; pause(); }
    return;
  }
  seen = true;
  if (lesson) { teach(p); return; }
  const now = padMap.read(p, save.pad), press = (k) => now[k] && !was[k];
  Object.assign(pad, { x: now.x, y: now.y, fire: now.fire });
  padHold = now.hold;
  const fresh = now.other.filter((i) => !was.other.includes(i)), wasPlaying = playing(), wasPaused = paused;
  if (press('fire') || press('pause') || fresh.length) { sound.unlock(); skipEnding(); }
  const stick = Math.abs(now.x) > 0.5 ? Math.sign(now.x) : Math.abs(now.y) > 0.5 ? -Math.sign(now.y) : 0;
  if (!playing()) {
    if (stick && !stickWas) move(stick);
    // Start also begins the game, and on a pad nobody has set up yet any button does: its buttons can be anywhere
    const unknown = p.mapping !== 'standard' && !padMap.isTaught(save.pad);
    if (press('fire') || (unknown && fresh.length)) document.activeElement?.click?.();
    else if (press('pause') && !now.hold && !run && !ending && $('parent').hidden) $('go').click();
  }
  if (press('pause') && !(now.hold && !padMap.isTaught(save.pad))) { if (wasPlaying) pause(); else if (wasPaused && $('parent').hidden) resume(); }
  if (fresh.length && wasPlaying) honk();
  stickWas = stick; was = now;
}
const ASK = { left: ['LEFT', 'IZQUIERDA'], right: ['RIGHT', 'DERECHA'], up: ['UP', 'ARRIBA'], down: ['DOWN', 'ABAJO'], fire: ['the button to SHOOT', 'el botón de DISPARAR'], pause: ['the button to PAUSE', 'el botón de PAUSA'] };
function say(en, es) { $('say').hidden = false; $('say').textContent = spanish ? es : en; }
function teach(p) {
  const r = lesson(p);
  if (r.step) { say(`Press ${ASK[r.step][0]}`, `Presione ${ASK[r.step][1]}`); return; }
  save.pad = r.done; store();
  lesson = null;
  was = padMap.read(p, save.pad); stickWas = 1; // the last press must not also count as a press in the menu
  say('Ready. Hold the pause button 3 seconds for this menu.', 'Listo. Mantenga el botón de pausa 3 segundos para abrir este menú.');
}
$('teach').onclick = () => {
  lesson = padMap.teacher();
  say('Press any button on the controller, then let go.', 'Presione cualquier botón del control y suéltelo.');
};
$('usual').onclick = () => { lesson = null; save.pad = {}; store(); say('Using the normal layout.', 'Se usa la configuración normal.'); };
const away = () => { keys.clear(); Object.assign(finger, { id: null, x: 0, y: 0 }); pause(); };
addEventListener('blur', away);
document.addEventListener('visibilitychange', () => { if (document.hidden) away(); sound.sleep(document.hidden); });

sound.setVolume(save.music, save.sfx);
dressShips();
leave();
resize();
requestAnimationFrame(frame);
window.game = { get run() { return run; }, get ending() { return ending; }, start, pause, save, drawn: () => `${renderer.info.render.calls} draws, ${Math.round(renderer.info.render.triangles / 1000)}k triangles` }; // for test/browser.mjs
