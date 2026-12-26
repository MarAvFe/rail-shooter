// After the last level: both ships glide on while the sun comes up and orbs float into the sky.
import * as T from './vendor/three.module.js';
import { kite, sled, orb, lights, model, SCENERY } from './art.js';
import { sky, random, clamp, lerp } from './world.js';

export class Ending {
  constructor(colour) {
    this.t = 0;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(55, 16 / 9, 0.5, 1200);
    this.camera.position.set(0, 4, 20);
    this.camera.lookAt(0, 4.5, -20);
    this.dome = sky({ sky: ['#4b4a7a', '#f6a98f'], fog: '#d9a3b6' });
    this.ships = [kite(colour), sled(colour)];
    const r = random(6), gem = orb();
    this.orbs = Array.from({ length: 30 }, () => { const o = gem.clone(); o.position.set(r() * 36 - 18, -16 + r() * 12, r() * -26); return o; });
    this.clouds = Array.from({ length: 14 }, (_, i) => { const c = model(SCENERY.cloud({}, r), 0); c.position.set((i % 2 ? 1 : -1) * (14 + r() * 60), -12 - r() * 10, -20 - i * 16); return c; });
    this.scene.add(this.dome, ...this.ships, ...this.orbs, ...this.clouds);
    lights(this.scene, '#fff0d8');
    this.step(0);
  }
  step(dt) {
    this.t += dt;
    const k = clamp(this.t / 11, 0, 1), up = k * k * (3 - 2 * k), u = this.dome.material.uniforms;
    u.top.value.set('#4b4a7a').lerp(new T.Color('#8ec9f0'), up);
    u.low.value.set('#f6a98f').lerp(new T.Color('#fff1d6'), up);
    u.haze.value.set('#d9a3b6').lerp(new T.Color('#fbdcc8'), up);
    u.sun.value.set(0, lerp(-0.2, 0.26, up), -1).normalize();
    this.ships.forEach((s, i) => {
      s.position.set((i ? 1 : -1) * 5, Math.sin(this.t * 2 + i) * 0.4 + this.t * 0.12, -this.t * 1.1);
      s.rotation.z = Math.sin(this.t * 1.2 + i) * 0.08;
    });
    for (const o of this.orbs) { o.position.y += dt * 1.5; o.rotation.y += dt; }
    for (const c of this.clouds) c.position.z += dt * 3;
  }
  dispose() { this.scene.traverse((o) => o.geometry?.dispose()); }
}
