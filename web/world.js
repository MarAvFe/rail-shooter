// Turns one level file into a place: the rail, the canyon round it, walls with gaps, sky and scenery.
// Cross-section coordinates everywhere: s = metres along the rail, x = right, y = up from the rail.
import * as T from './vendor/three.module.js';
import { toon, geometries, kite, SCENERY, lights } from './art.js';

const UP = new T.Vector3(0, 1, 0);
export const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
export const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
export function random(seed) { // mulberry32: same level, same trees, every time
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const wave = (s, seed) => Math.sin(s * 0.021 + seed * 1.7) + Math.sin(s * 0.047 + seed * 4.1) * 0.6 + Math.sin(s * 0.093 + seed * 2.3) * 0.35;

export class Rail { // samples every 5 m: [x, y, z, half-width, floor depth, (hover) five floor heights]
  constructor(samples) { this.a = samples; this.length = (samples.length - 1) * 5; }
  val(k, s) {
    const f = clamp(s / 5, 0, this.a.length - 1.001), i = f | 0;
    return lerp(this.a[i][k], this.a[i + 1][k], f - i);
  }
  pos(s, out = new T.Vector3()) { // straight on past both ends, so the canyon never stops in view
    const n = this.a.length - 1, f = s / 5, i = clamp(Math.floor(f), 0, n - 1), k = f - i;
    const p = this.a[i], q = this.a[i + 1];
    if (k < 0 || k > 1) return out.set(lerp(p[0], q[0], k), lerp(p[1], q[1], clamp(k, 0, 1)), lerp(p[2], q[2], k));
    const o = this.a[Math.max(i - 1, 0)], r = this.a[Math.min(i + 2, n)];
    const c = (j) => 0.5 * (2 * p[j] + (q[j] - o[j]) * k + (2 * o[j] - 5 * p[j] + 4 * q[j] - r[j]) * k * k + (3 * p[j] - o[j] - 3 * q[j] + r[j]) * k ** 3);
    return out.set(c(0), c(1), c(2));
  }
  /** Direction frame; up is always the world's up, so the horizon never rolls. */
  frame(s) {
    const t = this.pos(s + 2).sub(this.pos(s - 2)).setY(0).normalize();
    return { t, r: new T.Vector3().crossVectors(t, UP).normalize() };
  }
  world(s, x, y) { return this.pos(s).addScaledVector(this.frame(s).r, x).addScaledVector(UP, y); }
  matrix(s, x = 0, y = 0) {
    const { t, r } = this.frame(s);
    return new T.Matrix4().makeBasis(r, UP, t.negate()).setPosition(this.world(s, x, y));
  }
  floor(s, x) {
    if (this.a[0].length <= 5) return -this.val(4, s);
    const u = clamp((x / this.val(3, s) + 1) * 2, 0, 3.999), j = u | 0;
    return lerp(this.val(5 + j, s), this.val(6 + j, s), u - j);
  }
}

/** Ground, cliffs and walls share one toon material that paints grass, rock layers and patches per pixel. */
function groundMaterial(p, wall = false) {
  const m = toon.clone(), c = (h) => ({ value: new T.Color(h) });
  m.vertexColors = false;
  const [low, rock] = wall ? [p.w, p.w] : [p.m, p.r];
  const uni = { g1: c(low[2]), g2: c(low[3]), r1: c(rock[2]), r2: c(rock[3]), r3: c(rock[1]) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = 'attribute float high; varying float vHigh; varying vec3 vAt;\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vHigh = high; vAt = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = 'uniform vec3 g1, g2, r1, r2, r3; varying float vHigh; varying vec3 vAt;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `
        vec2 q = vAt.xz;
        float n = sin(q.x * .11 + sin(q.y * .07) * 1.8) + sin(q.y * .13 + sin(q.x * .05) * 2.1);
        float band = fract((vAt.y + n * 1.6) / 17.);
        vec3 rock = band < .5 ? r1 : (band < .92 ? r2 : r3);
        vec3 grass = mix(g1, g2, step(.15, n) );
        float h = vHigh + n * 1.4;
        diffuseColor.rgb = h < 5. || h > 66. ? grass : rock;`);
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

const OUT = [3, 7, 12, 17, 22, 28, 34, 41, 48, 56, 65, 75, 88, 105, 130, 165, 210];
function terrain(rail, L) {
  const seed = L.id * 3.1, hover = L.mode === 'hover';
  const cliff = (s, x) => { // height at any point, rail-relative
    const w = rail.val(3, s), side = Math.sign(x) || 1, o = Math.abs(x) - w;
    if (o <= 0) return rail.floor(s, x) + (hover ? 0 : 0.8 * wave(s + x * 2, seed) + 2 * smooth(-w * 0.35, 0, o));
    const edge = rail.floor(s, side * w) + (hover ? 0 : 0.8 * wave(s + side * w * 2, seed) + 2);
    const top = (side < 0 ? 72 : 88) + 14 * wave(s * 0.8, seed + side);
    let rise = Math.max(top, 40) * (1 - Math.exp(-o / 42)) + (3 + o * 0.05) * wave(s * 1.3 + o * 2, seed + side * 5) * smooth(0, 14, o);
    const k = rise / 17, f = Math.floor(k); // terraces: steep faces with walkable-looking ledges
    rise = lerp(rise, (f + smooth(0.25, 0.8, k - f)) * 17, 0.75);
    return edge + rise;
  };
  const S = [];
  for (let s = -20; s <= rail.length + 560; s += 5) S.push(s);
  const nC = OUT.length * 2 + 9, pos = [], high = [], idx = [];
  for (const s of S) {
    const w = rail.val(3, s), { r } = rail.frame(s), p = rail.pos(s), f = -rail.val(4, s);
    const xs = [...OUT.map((o) => -w - o).reverse(), ...[-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((k) => k * w), ...OUT.map((o) => w + o)];
    for (const x of xs) {
      const h = cliff(s, x);
      pos.push(p.x + r.x * x, p.y + h, p.z + r.z * x);
      high.push(Math.abs(x) <= w ? 0 : h - f);
    }
  }
  const position = new T.Float32BufferAttribute(pos, 3), highA = new T.Float32BufferAttribute(high, 1);
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < nC - 1; j++) {
    const a = i * nC + j, b = a + 1, c = a + nC, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const whole = new T.BufferGeometry().setAttribute('position', position).setIndex(idx);
  whole.computeVertexNormals();
  const out = [], mat = groundMaterial(L.palette), per = 60 * (nC - 1) * 6; // 300 m pieces, so what is behind isn't drawn
  for (let i = 0; i < idx.length; i += per) {
    const g = new T.BufferGeometry().setAttribute('position', position).setAttribute('normal', whole.attributes.normal).setAttribute('high', highA);
    g.setIndex(idx.slice(i, i + per));
    const row = i / 6 / (nC - 1);
    g.boundingSphere = new T.Sphere(rail.pos(S[Math.min(row + 30, S.length - 1)]), 380);
    out.push(new T.Mesh(g, mat));
  }
  return { meshes: out, cliff };
}

function wall(rail, L, w, i) {
  const g = new T.Group(), r = random(L.id * 100 + i), F = rail.val(4, w.s);
  const [cx, cy] = w.centre; // the level file's gap is where the ship fits; what you see is a little bigger
  const grown = (d) => w.gap.slice(0, -1).map(([x, y]) => { const l = Math.hypot(x - cx, y - cy); return [cx + (x - cx) * (1 + d / l), cy + (y - cy) * (1 + d / l)]; });
  const hoop = new T.CatmullRomCurve3(grown(4).map(([x, y]) => new T.Vector3(x, y, 0)), true);
  const slab = new T.Shape([[-250, -F - 20], [250, -F - 20]].map((p) => new T.Vector2(...p)));
  for (let x = 250; x >= -250; x -= 50) slab.lineTo(x, 84 + r() * 26);
  slab.holes.push(new T.Path(hoop.getPoints(48).map((p) => new T.Vector2(p.x, p.y))));
  const sg = new T.ExtrudeGeometry(slab, { depth: w.thickness, bevelEnabled: false }).translate(0, 0, -w.thickness / 2);
  sg.setAttribute('high', new T.Float32BufferAttribute(new Float32Array(sg.attributes.position.count).fill(30), 1));
  g.add(new T.Mesh(sg, groundMaterial(L.palette, true)));
  const ring = new T.TubeGeometry(hoop, 72, 2, 10, true);
  const mat = new T.MeshBasicMaterial({ color: '#8ff0e0', fog: false });
  for (const z of [w.thickness / 2, -w.thickness / 2]) { const m = new T.Mesh(ring, mat); m.position.z = z; g.add(m); }
  g.applyMatrix4(rail.matrix(w.s));
  return { node: g, base: g.position.clone(), right: rail.frame(w.s).r, glow: mat };
}

// kind: [how many clusters, how many in each, nearest, farthest from the corridor's edge, size]
const PLACES = {
  1: { tree: [24, 3, 5, 18, 1], boulder: [14, 1, 5, 14, 1], bush: [18, 3, 3, 10, 1] },
  2: { boulder: [18, 2, 5, 16, 1.1], bush: [22, 3, 3, 10, 1] },
  3: { boulder: [16, 2, 5, 16, 1.1], tree: [12, 2, 5, 14, 1] },
  4: { crystal: [30, 3, 4, 16, 1], boulder: [8, 1, 5, 12, 1] },
  5: { tree: [16, 2, 5, 16, 1], boulder: [12, 2, 5, 14, 1], island: [14, 1, 12, 50, 1.2] },
  6: { tree: [26, 3, 5, 20, 1.1], boulder: [14, 2, 5, 16, 1.1], bush: [18, 3, 3, 10, 1] },
};
const FLOAT = { island: () => 26, cloud: () => 92 }; // height above the rail instead of on the ground

function scenery(rail, L, cliff) {
  const r = random(L.id * 977), out = [], spots = {};
  for (const [kind, [n, size, near, far, scale]] of Object.entries({ ...PLACES[L.id], cloud: [22, 1, 30, 130, 1.5] })) {
    for (let c = 0; c < n; c++) {
      const s0 = 60 + r() * (rail.length + 240), side = r() < 0.5 ? -1 : 1;
      for (let k = 0; k < size; k++) {
        const s = s0 + (k - (size - 1) / 2) * 9 + r() * 5, x = side * (rail.val(3, s) + near * scale + r() * (far - near));
        if (L.walls.some((w) => Math.abs(w.s - s) < 16)) continue; // never half inside a wall
        const y = FLOAT[kind] ? FLOAT[kind]() + r() * 24 : cliff(s, x) - 0.6;
        const m = new T.Matrix4().compose(rail.world(s, x, y), new T.Quaternion().setFromAxisAngle(UP, kind === 'cloud' ? r() - 0.5 : r() * 6.28), new T.Vector3().setScalar(scale * (0.75 + r() * 0.5)));
        ((spots[kind] ??= [[], [], []])[(r() * 3) | 0]).push(m);
      }
    }
  }
  for (const [kind, variants] of Object.entries(spots)) for (const ms of variants) {
    if (!ms.length) continue;
    for (const [g, mat] of geometries(SCENERY[kind](L.palette, r), kind === 'cloud' ? 0 : 0.12)) {
      const im = new T.InstancedMesh(g, mat, ms.length);
      ms.forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere();
      out.push(im);
    }
  }
  return out;
}

export function sky(pal) {
  const c = (h) => ({ value: new T.Color(h) });
  const mat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: c(pal.sky[0]), low: c(pal.sky[1]), haze: c(pal.fog), sun: { value: new T.Vector3(0.22, 0.2, -1).normalize() } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 top, low, haze, sun; varying vec3 d;
      void main() {
        vec3 n = normalize(d);
        vec3 c = mix(haze, low, smoothstep(0., .1, n.y));
        c = mix(c, top, smoothstep(.08, .55, n.y));
        float a = dot(n, sun);
        c = mix(c, vec3(1., .96, .82), .35 * smoothstep(.965, .985, a) + .6 * smoothstep(.9900, .9908, a));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const m = new T.Mesh(new T.SphereGeometry(900, 24, 16), mat);
  m.renderOrder = -1; m.frustumCulled = false;
  return m;
}

export function buildWorld(scene, L) {
  const rail = new Rail(L.rail), pal = L.palette;
  scene.fog = new T.Fog(pal.fog, L.fog[0], L.fog[1]);
  lights(scene, pal.light);
  const dome = sky(pal), { meshes, cliff } = terrain(rail, L), walls = L.walls.map((w, i) => wall(rail, L, w, i));
  scene.add(dome, ...meshes, ...walls.map((w) => w.node), ...scenery(rail, L, cliff));
  L.rocks.forEach((k, i) => {
    const y = rail.floor(k.s, k.x), h = k.top - y, m = new T.Group();
    for (const [g, mat] of geometries(SCENERY.boulder(pal, random(i + 5)), 0.12)) m.add(new T.Mesh(g, mat));
    m.applyMatrix4(rail.matrix(k.s, k.x, y));
    m.scale.set(k.r / 5, h / 3.6, k.r / 5);
    scene.add(m);
  });
  if (L.id === 1 || L.id === 6) { // an old skimmer that came down long ago, half buried
    const s = 860, x = rail.val(3, s) + 5, m = kite(), old = toon.clone();
    old.color.set('#a9a2ad');
    m.children[0].material = old;
    m.userData.flame.visible = false;
    m.children.filter((c) => c.material?.fog === false).forEach((c) => { c.visible = false; }); // engines are out
    m.applyMatrix4(rail.matrix(s, x, cliff(s, x) + 0.5));
    m.rotateY(2.3); m.rotateX(-0.35); m.rotateZ(0.4);
    m.scale.setScalar(1.5);
    scene.add(m);
  }
  let gate = null;
  if (L.gate) {
    gate = new T.MeshToonMaterial({ color: pal.w[2], gradientMap: toon.gradientMap, emissive: '#ffcf7a', emissiveIntensity: 0 });
    const m = new T.Mesh(new T.TorusGeometry(80, 9, 14, 48, Math.PI), gate);
    m.applyMatrix4(rail.matrix(L.gate.s, 0, -rail.val(4, L.gate.s) - 6));
    scene.add(m);
  }
  return { rail, dome, walls, gate };
}
