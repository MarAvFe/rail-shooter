// Two pilots play every level through the same input a child uses. Good: aims for gaps and orbs. Bad: mashes at random.
// Usage: node web/test/bots.mjs
import { readFileSync } from 'node:fs';
import { Run } from '../game.js';
import { random } from '../world.js';

let failed = 0;
for (let n = 1; n <= 6; n++) for (const [bot, seed] of [['good', 7], ['bad', 7], ['bad', 8], ['bad', 9]]) {
  const L = JSON.parse(readFileSync(new URL(`../levels/level_${n}.json`, import.meta.url)));
  const run = new Run(L), r = random(seed), input = { x: 0, y: 0, fire: false };
  let wait = 0;
  while (!run.finished && run.t < 600) {
    if (bot === 'bad') {
      if ((wait -= 1 / 60) <= 0) {
        wait = 0.2 + r() * 1.3;
        Object.assign(input, { x: Math.round(r() * 2 - 1), y: Math.round(r() * 2 - 1), fire: r() < 0.5 });
      }
    } else {
      const g = run.gaps.find((w) => !w.passed && w.s - run.s < 160), { t, r: right } = run.rail.frame(run.s), here = run.rail.pos(run.s);
      let gx = 0, gy = 0, near = Infinity;
      if (g) [gx, gy] = [g.centre[0] + g.dx, g.centre[1]];
      else for (const o of run.orbs) {
        if (o.taken) continue;
        const v = o.p.clone().sub(here), ahead = v.dot(t);
        if (ahead > 5 && ahead < near) { near = ahead; gx = v.dot(right); gy = v.y; }
      }
      const dx = (gx - run.ship.x) / 6, dy = (gy - run.ship.y) / 6, l = Math.max(1, Math.hypot(dx, dy));
      Object.assign(input, { x: dx / l, y: dy / l, fire: !!run.target });
    }
    run.step(1 / 60, input);
    if (!Number.isFinite(run.s + run.ship.x + run.ship.y + run.camera.position.x)) throw new Error(`level ${n}: position is not a number`);
  }
  const popped = run.critters.filter((e) => e.hp <= 0).length;
  // The Godot good pilot took 77-97 % of orbs and at worst 6 bumps; the web one must play about as well.
  const ok = run.finished && (bot === 'bad' || (run.collected / run.orbTotal > 0.7 && run.bumps <= 10));
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} level ${n} ${bot.padEnd(4)} ${run.t.toFixed(0)}s bumps ${run.bumps} stalls ${run.stalls} orbs ${run.collected}/${run.orbTotal} popped ${popped}/${run.critters.length}`);
}
console.log(failed ? `BOTS FAIL (${failed})` : 'BOTS PASS');
process.exit(failed ? 1 : 0);
