// Gamepads. Standard ones just work; odd ones (PS2 to USB adapters) are taught in the grown-up menu.
// A taught input is { b: button } or { a: axis, rest, to }: where the axis sits idle and where it goes when pushed.
import { clamp } from './world.js';

export const STEPS = ['left', 'right', 'up', 'down', 'fire', 'pause'];
const USUAL = { left: [{ b: 14 }, { a: 0, rest: 0, to: -1 }], right: [{ b: 15 }, { a: 0, rest: 0, to: 1 }],
  up: [{ b: 12 }, { a: 1, rest: 0, to: -1 }], down: [{ b: 13 }, { a: 1, rest: 0, to: 1 }], fire: [{ b: 0 }], pause: [{ b: 9 }] };

export const isTaught = (m) => STEPS.every((k) => m?.[k] && (Number.isInteger(m[k].b) || (Number.isInteger(m[k].a) && Number.isFinite(m[k].rest) && Number.isFinite(m[k].to))));

function amount(e, p) {
  if (e.b !== undefined) return p.buttons[e.b]?.pressed ? 1 : 0;
  const v = p.axes[e.a] ?? e.rest;
  if (Math.abs(e.rest) > 1.05) return Math.abs(v - e.to) < 0.3 ? 1 : 0; // a d-pad sent as one axis: each direction is its own number
  const k = clamp((v - e.rest) / (e.to - e.rest), 0, 1);
  return k < 0.2 ? 0 : k;
}
export function read(p, taught) {
  const own = isTaught(taught), out = {}, known = new Set(own ? [] : [8]);
  for (const k of STEPS) {
    const list = own ? [taught[k]] : USUAL[k];
    out[k] = Math.max(...list.map((e) => amount(e, p)));
    for (const e of list) if (e.b !== undefined) known.add(e.b);
  }
  return { x: out.right - out.left, y: out.up - out.down, fire: out.fire > 0.5, pause: out.pause > 0.5,
    hold: out.pause > 0.5 && (own || !!p.buttons[8]?.pressed), // grown-up menu: Start + Select, or the taught pause button alone
    other: p.buttons.flatMap((b, i) => (b.pressed && !known.has(i) ? [i] : [])) };
}

/** Teach one input after another: feed it the pad every frame; it answers with the step it waits for, or the finished map. */
export function teacher() {
  const map = {};
  let i = 0, rest = null;
  return (p) => {
    const down = p.buttons.findIndex((b) => b.pressed);
    if (!rest) { // everything let go: remember where the axes sit
      if (down < 0) rest = [...p.axes];
      return { step: STEPS[i] };
    }
    const moved = p.axes.findIndex((v, k) => Math.abs(v - rest[k]) > 0.4); // a one-axis d-pad moves as little as 0.57
    if (rest.busy) { if (down < 0 && moved < 0) rest.busy = false; return { step: STEPS[i] }; }
    if (down < 0 && moved < 0) return { step: STEPS[i] };
    const got = down >= 0 ? { b: down } : { a: moved, rest: rest[moved], to: Math.abs(rest[moved]) > 1.05 ? p.axes[moved] : rest[moved] + Math.sign(p.axes[moved] - rest[moved]) };
    rest.busy = true;
    if (Object.values(map).some((e) => (e.b !== undefined ? e.b === got.b : e.a === got.a && Math.abs(e.to - got.to) < 0.2))) return { step: STEPS[i] }; // already used
    map[STEPS[i++]] = got;
    return i === STEPS.length ? { done: map } : { step: STEPS[i] };
  };
}
