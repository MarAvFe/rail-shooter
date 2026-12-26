// One run through one level. No page, no sound, no clock of its own: main.js draws it, test/bots.mjs plays it.
// step(dt, input) with input = { x, y: -1..1, fire: bool }. What happens is reported through on(name, value).
import * as T from './vendor/three.module.js';
import * as art from './art.js';
import { buildWorld, clamp, lerp } from './world.js';

const FIRE_EVERY = 0.25, SHOT_SPEED = 60, AIM = 12 * Math.PI / 180, AIM_KEEP = 20 * Math.PI / 180;
const ORB_REACH = 3.8, HOVER = 3, HOP = 6, SHIP_FRONT = 3.5;
const BANK = 22 * Math.PI / 180, PITCH = 10 * Math.PI / 180;
const KINDS = { // reach = how near a shot must come; generous on purpose
  drifter: { hp: 1, reach: 3.6, make: art.drifter }, pod: { hp: 2, reach: 3.6, make: art.pod },
  buzzer: { hp: 2, reach: 3.6, make: art.buzzer }, guardian: { hp: 25, reach: 14, make: art.guardian },
};
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const toward = (a, b, d) => (Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d);

export class Run {
  constructor(L, { colour = 0, speed = 1, on = () => {} } = {}) {
    Object.assign(this, { L, on, t: 0, s: 0, assist: 0, stall: 0, stalls: 0, bumps: 0, collected: 0, checkpoint: 0, finished: false, partyT: 0 });
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(70, 16 / 9, 0.5, 1200);
    this.look = new T.Vector3();
    Object.assign(this, buildWorld(this.scene, L));
    this.length = this.rail.length;
    this.hover = L.mode === 'hover';
    this.cruise = L.speed * speed;
    this.speed = this.cruise / 2;
    this.bumpTimes = [];
    this.gaps = L.walls.map((w, i) => ({ ...w, ...this.walls[i], half: w.thickness / 2, dx: 0, ddx: 0, passed: false }));

    const model = this.hover ? art.sled(colour) : art.kite(colour);
    this.ship = { x: 0, y: this.hover ? this.rail.floor(0, 0) + HOVER : 0, vx: 0, vy: 0, ix: 0, iy: 0, max: this.hover ? 10 : 12,
      bank: 0, pitch: 0, wobble: 0, joy: 0, bumpWait: 0, model, node: new T.Group().add(model) };
    this.scene.add(this.ship.node);

    this.critters = L.enemies.map((e) => {
      const k = KINDS[e.type], node = k.make();
      node.visible = false;
      this.scene.add(node);
      return { ...e, ...k, y: e.type === 'pod' ? this.rail.floor(e.s, e.x) - 0.1 : e.y, node, state: 'wait', age: 0, hit: 0, end: 0, fireT: 1.5 + e.phase * 0.3, ox: e.x, oy: e.y };
    });
    this.guardian = this.critters.find((c) => c.type === 'guardian');
    this.orbs = [];
    this.orbModel = art.orb();
    for (const o of L.orbs) this.addOrb(this.rail.world(o.s, o.x, o.y), false);
    this.orbTotal = this.orbs.length + 2 * this.critters.length;
    this.birds = L.birds.flatMap((b) => [0, 1, 2].map((k) => {
      const node = art.bird();
      node.scale.setScalar(1.6);
      this.scene.add(node);
      return { node, c: this.rail.world(b.s, b.x, b.y + k * 2.5), r: 9 + k * 3, phase: k * 2.1 + b.s };
    }));

    const bead = (r, colour, opacity = 1) => {
      const m = new T.Mesh(new T.SphereGeometry(r, 12, 8), new T.MeshBasicMaterial({ color: colour, transparent: opacity < 1, opacity }));
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.shots = Array.from({ length: 14 }, () => ({ node: bead(0.7, '#c8fff3', 0.9), life: 0, v: new T.Vector3() }));
    this.bubbles = Array.from({ length: 6 }, () => ({ node: bead(1.6, '#e6d4ff', 0.7), live: false }));
    this.glint = bead(0.35, '#ffffff'); // hints at the fire button until it is first used
    this.ship.model.add(this.glint);
    this.glint.position.set(0, 0.4, -3.8);
    this.ring = new T.Mesh(new T.TorusGeometry(1, 0.08, 6, 32), new T.MeshBasicMaterial({ color: '#ffffff', fog: false }));
    this.scene.add(this.ring);
    this.sparks = Array.from({ length: 90 }, () => ({ life: 0, p: new T.Vector3(), v: new T.Vector3() }));
    this.sparkMesh = new T.InstancedMesh(new T.IcosahedronGeometry(0.5, 1), new T.MeshBasicMaterial({ color: '#fff8fb', fog: false }), 90);
    this.sparkMesh.frustumCulled = false;
    this.scene.add(this.sparkMesh);
    this.nextSpark = 0;
    this.fireWait = 0; this.fired = false; this.target = null; this.lockT = 0;
    this.place();
    this.follow(0, true);
    this.moveBirds();
    this.moveSparks(0);
  }

  addOrb(p, free) {
    const node = this.orbModel.clone();
    node.position.copy(p);
    this.scene.add(node);
    this.orbs.push({ node, p, free, taken: false });
  }
  burst(p, n, speed) {
    for (let i = 0; i < n; i++) {
      const k = this.sparks[this.nextSpark = (this.nextSpark + 1) % this.sparks.length];
      k.life = 0.85; k.p.copy(p);
      k.v.randomDirection().multiplyScalar(speed * (0.5 + Math.random() * 0.5));
    }
  }
  pulse(cycles = 1) { return 0.5 + 0.5 * Math.sin(Math.PI * this.t * cycles); }
  inGap(w, x, y) { // point in polygon, in the wall's own (sliding) frame
    x -= w.dx;
    let inside = false;
    for (let i = 0, j = w.gap.length - 1; i < w.gap.length; j = i++) {
      const [ax, ay] = w.gap[i], [bx, by] = w.gap[j];
      if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }

  // ---------------- one frame ----------------
  step(dt, input) {
    this.t += dt;
    this.dome.position.copy(this.camera.position);
    for (const w of this.gaps) w.glow.color.set('#8ff0e0').lerp(new T.Color('#c8fff3'), this.pulse());
    this.moveBirds();
    this.moveSparks(dt);
    if (this.finished) { this.party(dt); return; }
    const { rail, L, ship, gaps } = this, w = rail.val(3, this.s), floor = rail.floor(this.s, ship.x);
    this.updateAssist(dt);
    let cap = Infinity, inWall = false, pullX = 0, pullY = 0;
    this.slideWalls();
    if (this.guardian && ['wait', 'live'].includes(this.guardian.state)) cap = Math.sqrt(6 * Math.max(L.guardian_hold - this.s, 0));
    if (L.palette.sky_end) this.warmSky(this.gateLit ? 1 : this.s / this.length);
    const px = ship.x, py = ship.y, gap = gaps.find((g) => !g.passed);
    const d = gap ? gap.s - gap.half - SHIP_FRONT - this.s : Infinity;
    if (d <= 160) {
      const cx = gap.centre[0] + gap.dx, cy = gap.centre[1], inside = this.inGap(gap, ship.x, ship.y);
      const gx = cx - ship.x, gy = cy - ship.y, far = Math.hypot(gx, gy);
      const magnet = (L.id <= 2 ? 0.25 : 0) + this.assist * 0.4 + (this.stall > 3 ? 0.9 : 0);
      if (d < 120 && far > 0) {
        const k = Math.min(1, 1 / far) * ship.max * magnet * clamp(far / 6, 0, 1);
        pullX = gx * k; pullY = gy * k;
      }
      if (d > 0 && !inside) cap = Math.min(cap, Math.sqrt(6 * d)); // ease to a stop in front of solid wall
      if (d <= 0) {
        if (!inside && this.s < gap.s) { inWall = true; cap = 0; }
        if (this.s > gap.s + gap.half + SHIP_FRONT) {
          gap.passed = true;
          ship.joy = 1;
          this.burst(ship.node.position, 24, 9);
          this.on('gap');
        }
      }
    }
    const stalled = cap < 1;
    if (stalled && this.stall === 0) this.stalls++;
    this.stall = stalled ? this.stall + dt : 0;
    this.speed = Math.min(lerp(this.speed, this.cruise * (1 - 0.25 * this.assist), ease(1.2, dt)), cap);
    this.steer(dt, input, w, floor, pullX, pullY);
    for (const k of L.rocks) {
      const reach = k.r + 2.5, dx = ship.x - k.x, side = Math.sign(dx) || 1;
      if (Math.abs(k.s - this.s) < k.r + 3 && Math.abs(dx) < reach && ship.y < k.top + 1) {
        ship.x = lerp(ship.x, k.x + side * reach, 0.5);
        this.bump(side, 0);
      }
    }
    // Strictly inside a wall's thickness: a ship parked at its front must stay free to steer to the gap.
    if (gap && !gap.passed && this.s > gap.s - gap.half - SHIP_FRONT + 0.05 && this.s <= gap.s + gap.half + SHIP_FRONT) {
      ship.x += gap.ddx;
      if (!this.inGap(gap, ship.x, ship.y)) {
        ship.x = px; ship.y = py;
        this.bump(gap.centre[0] + gap.dx - px, gap.centre[1] - py);
      }
    }
    if (!inWall) this.s = Math.min(this.s + this.speed * dt, this.length);
    for (const c of L.checkpoints) if (this.s >= c) this.checkpoint = Math.max(this.checkpoint, c);
    this.place();
    this.follow(dt);
    this.moveCritters(dt);
    this.shoot(dt, input.fire);
    this.moveOrbs(dt);
    if (this.s >= this.length - 0.5) {
      this.finished = true;
      this.glint.visible = this.ring.visible = false;
      ship.joy = 1;
      this.on('finish');
    }
  }

  steer(dt, input, w, floor, pullX, pullY) {
    const p = this.ship, soft = 4;
    p.bumpWait -= dt;
    const ramp = (now, want) => toward(now, want, dt / (Math.abs(want) > Math.abs(now) ? 0.15 : 0.1)); // keys feel like a stick
    p.ix = ramp(p.ix, input.x); p.iy = ramp(p.iy, input.y);
    const loX = 5 - w, hiX = w - 5, hiY = this.L.ceiling;
    let loY = -this.rail.val(4, this.s) + 4;
    p.vx = lerp(p.vx, p.ix * p.max + pullX, ease(6, dt));
    p.vy = lerp(p.vy, this.hover ? 0 : p.iy * p.max + pullY, ease(6, dt));
    const push = (v, lo, hi) => (v > hi - soft ? -(v - hi + soft) : v < lo + soft ? lo + soft - v : 0) * 9 * dt; // drift home before touching
    p.vx += push(p.x, loX, hiX); p.vy += push(p.y, loY, hiY);
    if (this.hover) { // spring to riding height; steering up hops
      const k = 30, goal = floor + HOVER + Math.max(p.iy, 0) * HOP;
      p.vy += (k * (goal - p.y) - 2 * Math.sqrt(k) * p.vy) * dt;
      loY = floor + 1.2;
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.x < loX || p.x > hiX) { p.x = clamp(p.x, loX, hiX); this.bump(-Math.sign(p.vx), 0); }
    if (p.y < loY || p.y > hiY) {
      p.y = clamp(p.y, loY, hiY);
      if (this.hover) p.vy = 0; else this.bump(0, -Math.sign(p.vy));
    }
    p.bank = lerp(p.bank, -p.vx / p.max * BANK, ease(5, dt));
    p.pitch = lerp(p.pitch, p.vy / p.max * PITCH, ease(5, dt));
    this.pose(dt);
  }
  pose(dt) {
    const p = this.ship;
    p.wobble = Math.max(p.wobble - dt, 0); p.joy = Math.max(p.joy - dt, 0);
    const wob = Math.sin(p.wobble * 30) * p.wobble * 0.5, joy = Math.sin(p.joy * 12) * p.joy * 0.25;
    p.model.rotation.set(p.pitch + wob * 0.5, joy, clamp(p.bank + wob + joy, -BANK, BANK));
    p.model.position.y = Math.sin(Math.PI * this.t) * (this.hover ? 0.25 : 0.12);
    p.model.userData.flame.children.forEach((f) => f.scale.set(1, 1, 0.5 + this.speed / 20 + 0.12 * Math.sin(this.t * 9)));
  }
  /** A soft boop: never takes control away, never costs anything. */
  bump(x, y) {
    const p = this.ship, l = Math.hypot(x, y);
    [p.vx, p.vy] = l ? [x / l * 5, y / l * 5] : [0, 5];
    if (p.bumpWait > 0) return;
    p.bumpWait = 0.6; p.wobble = 0.4;
    this.bumps++;
    this.bumpTimes.push(this.t);
    this.on('bump');
  }
  honk() { if (!this.finished) this.ship.joy = 1; }

  /** Recent bumps and stalls make things easier for a while. Nothing ever makes them harder. */
  updateAssist(dt) {
    while (this.bumpTimes.length && this.t - this.bumpTimes[0] > 20) this.bumpTimes.shift();
    const want = clamp(this.bumpTimes.length / 6 + (this.stall > 2 ? 0.5 : 0), 0, 1);
    this.assist = toward(this.assist, want, (want > this.assist ? 0.5 : 0.03) * dt);
  }
  slideWalls() {
    for (const w of this.gaps) {
      const [amp, period] = w.move, dx = amp ? amp * Math.sin(2 * Math.PI * this.t / period) : 0;
      w.ddx = dx - w.dx; w.dx = dx;
      w.node.position.copy(w.base).addScaledVector(w.right, dx);
    }
  }
  place() {
    const { ship } = this;
    this.rail.matrix(this.s, ship.x, ship.y).decompose(ship.node.position, ship.node.quaternion, ship.node.scale);
  }
  follow(dt, snap) {
    const { ship, s, camera } = this;
    const want = this.rail.world(s - 12, ship.x * 0.75, ship.y * 0.75 + 4.5), look = this.rail.world(s + 25, ship.x * 0.6, ship.y * 0.6 + 1);
    camera.position.lerp(want, snap ? 1 : ease(4, dt));
    this.look.lerp(look, snap ? 1 : ease(1 / 0.35, dt));
    camera.lookAt(this.look);
  }
  /** The camera glides round to see the ship from the front. No roll, about 30 degrees a second at most. */
  party(dt) {
    this.partyT += dt;
    const { ship, camera, partyT: t } = this, k = clamp(t / 5, 0, 1);
    const a = 135 * Math.PI / 180 * k * k * (3 - 2 * k) + Math.max(t - 5, 0) * 0.087;
    const back = this.rail.frame(this.s).t.negate().multiplyScalar(12).applyAxisAngle(new T.Vector3(0, 1, 0), a);
    camera.position.lerp(back.add(ship.node.position).add(new T.Vector3(0, 4.5 - 1.5 * k, 0)), ease(12, dt));
    this.look.lerp(ship.node.position.clone().add(new T.Vector3(0, 0.6, 0)), ease(5, dt));
    camera.lookAt(this.look);
    if (Math.floor(t / 0.7) !== Math.floor((t - dt) / 0.7) && t < 6) {
      this.burst(ship.node.position.clone().add(new T.Vector3((Math.random() - 0.5) * 12, 3 + Math.random() * 5, (Math.random() - 0.5) * 12)), 14, 8);
    }
    this.pose(dt);
  }

  moveBirds() {
    for (const b of this.birds) {
      const a = this.t * 0.35 + b.phase, at = (k, y) => new T.Vector3(b.c.x + Math.cos(k) * b.r, b.c.y + y, b.c.z + Math.sin(k) * b.r);
      const y = Math.sin(a * 2) * 1.5;
      b.node.position.copy(at(a, y));
      b.node.lookAt(at(a + 0.2, y));
      flap(b.node, Math.sin(this.t * 7 + b.phase) * 0.5);
    }
  }
  moveCritters(dt) {
    const { ship, rail, s } = this;
    for (const e of this.critters) {
      if (e.state === 'wait' && s > e.s - 260) { e.state = 'live'; e.age = 0; e.node.visible = true; }
      if (e.state === 'wait' || e.state === 'gone') continue;
      const t = this.t + e.phase, big = e.type === 'guardian';
      if (big && e.state === 'live') e.s = Math.max(e.s, s + 70); // drifts ahead, waiting in front of the Gate
      e.age += dt;
      e.hit = Math.max(e.hit - dt, 0);
      let size = clamp(e.age / 1.2, 0, 1) ** 0.4 * (1 + Math.sin(e.hit * 40) * e.hit * 0.6), lift = 0;
      if (e.type === 'drifter') { e.ox = e.x + Math.sin(t * 0.35) * 7; e.oy = e.y + Math.sin(t * 0.8) * 1.2; }
      if (e.type === 'buzzer') { e.ox = e.x + Math.sin(t * 0.5) * 7; e.oy = e.y + Math.sin(t) * 3; }
      if (big) { e.ox = e.x + Math.sin(t * 0.2) * 6; e.oy = e.y + Math.sin(t * 0.33) * 3; }
      if (e.state === 'popping') {
        e.end += dt;
        size = (1 - e.end / 0.35) * (1 + Math.sin(e.end * 50) * 0.15);
        if (e.end >= 0.35) { this.popped(e); continue; }
      }
      if (e.state === 'asleep') { // shrinks into the Gate's lamp
        e.end += dt;
        const k = clamp(e.end / 2.5, 0, 1), q = k * k * (3 - 2 * k);
        e.ox = lerp(e.ox, e.x, q); e.oy = lerp(e.oy, e.y + 26, q); size = lerp(1, 0.16, q);
        lift = Math.sin(this.t * Math.PI / 2) * 0.6;
      }
      if (big && e.state === 'live' && e.age > 45) this.sleep(e); // never blocks the ending
      rail.matrix(e.s, e.ox, e.oy + lift).decompose(e.node.position, e.node.quaternion, e.node.scale);
      e.node.scale.setScalar(Math.max(size, 0.01));
      e.node.rotateY(e.state === 'asleep' ? 0 : Math.sin(t * 0.7) * 0.35);
      if (e.type === 'drifter') flap(e.node, Math.sin(t * 5) * 0.4);
      if (e.type === 'buzzer') flap(e.node, Math.sin(t * 16) * 0.35);
      if (e.type === 'pod') e.node.scale.y *= 1 + Math.sin(t * 2.4) * 0.05;
      if (e.state !== 'live') continue;
      const dx = ship.x - e.ox, dy = ship.y - e.oy;
      if (Math.abs(e.s - s) < e.reach + 3 && Math.hypot(dx, dy) < e.reach + 2) this.bump(dx, dy);
      if (e.type === 'pod' && e.s - s < 140 && e.s - s > 20 && (e.fireT -= dt) <= 0) { e.fireT = 3; this.blowBubble(e); }
      if (e.s < s - 30) { e.state = 'gone'; e.node.visible = false; } // left behind, not defeated
    }
    for (const b of this.bubbles) {
      if (!b.live) continue;
      b.s -= 10 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      b.node.position.copy(rail.world(b.s, b.x, b.y));
      const hit = Math.abs(b.s - s) < 2.5 && Math.hypot(b.x - ship.x, b.y - ship.y) < 3.2;
      if (hit) this.bump(ship.x - b.x, ship.y - b.y);
      if (hit || b.s < s - 10) b.live = b.node.visible = false;
    }
  }
  blowBubble(e) {
    const b = this.bubbles.find((k) => !k.live);
    if (!b) return;
    const k = 0.6 / Math.max((e.s - this.s) / (this.speed + 10), 1), y = e.oy + 3.5;
    Object.assign(b, { live: true, s: e.s, x: e.ox, y, vx: (this.ship.x - e.ox) * k, vy: (this.ship.y - y) * k });
    b.node.position.copy(this.rail.world(b.s, b.x, b.y));
    b.node.visible = true;
  }
  popped(e) {
    e.state = 'gone'; e.node.visible = false;
    this.burst(e.node.position, 18, 7);
    for (let i = 0; i < 1 + Math.floor(e.phase * 10) % 3; i++) this.addOrb(e.node.position.clone().add(new T.Vector3().randomDirection().multiplyScalar(2)), true);
    this.on('pop');
  }
  sleep(e) {
    e.state = 'asleep'; e.hp = 0; e.end = 0;
    this.gateLit = true;
    this.burst(e.node.position, 40, 16);
    this.on('gate');
  }
  warmSky(k) {
    const { sky, sky_end: end } = this.L.palette, u = this.dome.material.uniforms;
    this.warm = lerp(this.warm ?? 0, clamp(k, 0, 1), 0.02);
    u.top.value.set(sky[0]).lerp(new T.Color(end[0]), this.warm);
    u.low.value.set(sky[1]).lerp(new T.Color(end[1]), this.warm);
    if (this.gateLit) this.gate.emissiveIntensity = Math.min(this.gate.emissiveIntensity + 0.006, 0.75);
  }

  aim(e) {
    const f = this.rail.frame(this.s).t;
    return f.angleTo(centre(e).sub(this.ship.node.position));
  }
  shoot(dt, fire) {
    const { ship, s } = this, live = this.critters.filter((e) => e.state === 'live');
    const old = this.target;
    if (!(old?.state === 'live' && old.s > s && this.aim(old) < AIM_KEEP)) { // keep a target until it leaves the wider cone
      let best = AIM, pick = null;
      for (const e of live) if (e.s > s + 8 && e.s < s + 130) { const a = this.aim(e); if (a < best) { best = a; pick = e; } }
      if (pick !== old) { this.target = pick; this.lockT = 0; }
    }
    this.lockT += dt;
    const e = this.target;
    this.ring.visible = !!e;
    if (e) {
      this.ring.position.copy(centre(e));
      this.ring.quaternion.copy(this.camera.quaternion);
      this.ring.scale.setScalar(e.reach * (1 + 0.08 * this.pulse(2)) * clamp(this.lockT / 0.3, 0.3, 1));
    }
    this.fireWait -= dt;
    const forward = this.rail.frame(s).t;
    if (fire && this.fireWait <= 0) {
      this.fireWait = FIRE_EVERY;
      const b = this.shots.find((k) => k.life <= 0);
      if (b) {
        this.fired = true;
        b.life = 2;
        b.v.copy(forward).multiplyScalar(SHOT_SPEED + this.speed);
        b.node.position.copy(ship.node.position).addScaledVector(forward, 3.5);
        this.on('shot');
      }
    }
    this.glint.visible = !this.fired && live.length > 0;
    this.glint.scale.setScalar(0.6 + 0.8 * this.pulse(2));
    for (const b of this.shots) {
      if (b.life > 0) {
        if (e && this.lockT > 0.3) b.v.lerp(centre(e).sub(b.node.position).setLength(b.v.length()), ease(6, dt));
        b.node.position.addScaledVector(b.v, dt);
        b.life -= dt;
        const hit = live.find((k) => k.state === 'live' && centre(k).distanceTo(b.node.position) < k.reach);
        if (hit) {
          b.life = 0; hit.hit = 0.3;
          this.on('hit');
          if (--hit.hp <= 0) { if (hit === this.guardian) this.sleep(hit); else { hit.state = 'popping'; hit.end = 0; } }
        }
      }
      b.node.visible = b.life > 0;
    }
  }
  moveOrbs(dt) {
    const at = this.ship.node.position;
    for (const o of this.orbs) {
      if (o.taken) continue;
      const far = o.p.distanceTo(at);
      if (o.free && far < 30 && far > 0) o.p.lerp(at, Math.min(1, (this.speed + 14) * dt / far)); // from critters: they come to you
      o.node.position.copy(o.p);
      o.node.position.y += Math.sin(this.t * Math.PI + o.p.x) * 0.3;
      o.node.rotation.y = this.t * 1.5;
      o.node.scale.setScalar(1 + 0.12 * this.pulse());
      if (far < ORB_REACH) {
        o.taken = true; o.node.visible = false;
        this.collected++;
        this.burst(at, 8, 9);
        this.on('orb');
      }
    }
  }
  moveSparks(dt) {
    const m = new T.Matrix4();
    this.sparks.forEach((k, i) => {
      if (k.life > 0) { k.life -= dt; k.v.multiplyScalar(1 - Math.min(dt * 2, 1)); k.p.addScaledVector(k.v, dt); }
      const z = Math.max(k.life, 0) / 0.85;
      this.sparkMesh.setMatrixAt(i, m.makeScale(z, z, z).setPosition(k.p));
    });
    this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  toCheckpoint() {
    const p = this.ship;
    this.s = this.checkpoint;
    this.speed = this.cruise * 0.4;
    p.x = p.vx = p.vy = this.stall = 0;
    p.y = this.hover ? this.rail.floor(this.s, 0) + HOVER : 0;
    for (const e of this.critters) if (e.state === 'gone' && e.hp > 0 && e.s > this.s) e.state = 'wait'; // popped ones stay popped
    this.place();
    this.follow(0, true);
  }
  dispose() {
    this.scene.traverse((o) => { o.geometry?.dispose(); o.isInstancedMesh && o.dispose(); });
  }
}
const centre = (e) => { const p = e.node.position.clone(); if (e.type === 'pod') p.y += 2.6; return p; };
function flap(node, a) { node.userData.wingL.rotation.z = -a; node.userData.wingR.rotation.z = a; }
