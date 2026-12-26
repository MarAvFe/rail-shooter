// Every model in the game, as code. Open gallery.html to see them all while you edit this file.
// 1 unit = 1 m, up = +Y. Ships point to -Z (forward); critters look towards +Z (at the player).
import * as T from './vendor/three.module.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from './vendor/BufferGeometryUtils.js';

// ---------- materials: shading happens per pixel, so a curve stays a curve however few triangles it has ----------
const steps = new T.DataTexture(new Uint8Array([70, 120, 215, 255]), 4, 1, T.RedFormat);
steps.needsUpdate = true;
export const toon = new T.MeshToonMaterial({ vertexColors: true, gradientMap: steps });
export const glow = new T.MeshBasicMaterial({ vertexColors: true, fog: false });
const rimMat = new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide });

export function lights(scene, colour = '#ffffff') {
  const sun = new T.DirectionalLight(colour, 2.1);
  sun.position.set(-0.45, 0.8, 0.55);
  scene.add(sun, new T.HemisphereLight('#ffffff', '#a99ad0', 1.75)); // lilac from below keeps shadows soft, never black
}

// ---------- shapes ----------
const v2 = (p) => p.map(([x, y]) => new T.Vector2(x, y));
export const ball = (r = 1, detail = 4) => new T.IcosahedronGeometry(r, detail);
/** Revolve [radius, height] points round Y, as a smooth curve through the points. */
export const turn = (points, seg = 20) => new T.LatheGeometry(
  new T.SplineCurve(v2(points)).getPoints(points.length * 3).map((p) => new T.Vector2(Math.max(p.x, 0), p.y)), seg);
/** A flat outline seen from above ([x, z] points) with rounded edges. */
export function plate(points, thick, round = thick * 0.45) {
  const g = new T.ExtrudeGeometry(new T.Shape(v2(points)), { depth: thick, bevelThickness: round, bevelSize: round, bevelSegments: 3 });
  g.translate(0, 0, -thick / 2).rotateX(Math.PI / 2);
  return toCreasedNormals(g, 0.7);
}
const tube = (points, r) => new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 10, r, 6);

// ---------- parts -> model ----------
/** One coloured piece. opt: at [x,y,z], rot [deg,deg,deg], scale n | [x,y,z] (negative mirrors), glow, rim: false */
export function part(colour, geometry, opt = {}) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const { at = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = opt;
  const e = new T.Euler(...rot.map((d) => d * Math.PI / 180));
  g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...at), new T.Quaternion().setFromEuler(e),
    new T.Vector3(...(Array.isArray(scale) ? scale : [scale, scale, scale]))));
  faceOutward(g);
  paint(g, colour);
  g.userData = opt;
  return g;
}

function paint(g, colour) {
  const c = new T.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new T.BufferAttribute(a, 3));
}

/** Mirroring and some shapes turn triangles inside out; put them right by the sign of the volume. */
function faceOutward(g) {
  const p = g.attributes.position, n = g.attributes.normal;
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), m = new T.Vector3();
  g.computeBoundingBox();
  const o = g.boundingBox.getCenter(new T.Vector3());
  let vol = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i).sub(o); b.fromBufferAttribute(p, i + 1).sub(o); c.fromBufferAttribute(p, i + 2).sub(o);
    vol += a.dot(b.cross(c));
  }
  if (vol < 0) for (const at of [p, n]) for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) {
    const t = at.array[(i + 1) * 3 + k]; at.array[(i + 1) * 3 + k] = at.array[(i + 2) * 3 + k]; at.array[(i + 2) * 3 + k] = t;
  }
  let agree = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    agree += b.cross(c).dot(m.fromBufferAttribute(n, i));
  }
  if (agree < 0) for (let i = 0; i < n.array.length; i++) n.array[i] *= -1;
}

/** Outline: the same shape, slightly fatter, dark, drawn from the inside. */
function outline(g, width) {
  const w = new T.BufferGeometry();
  w.setAttribute('position', g.attributes.position.clone());
  const m = mergeVertices(w, 1e-3);
  m.computeVertexNormals();
  const p = m.attributes.position, n = m.attributes.normal;
  for (let i = 0; i < p.array.length; i++) p.array[i] += n.array[i] * width;
  const out = m.toNonIndexed(), dark = new T.Color().fromBufferAttribute(g.attributes.color, 0);
  dark.lerp(new T.Color('#2b2147'), 0.72);
  paint(out, dark);
  return out;
}

/** Merge parts into at most three meshes: shaded, glowing, outline. */
export function geometries(parts, rim = 0.07) {
  const solid = parts.filter((p) => !p.userData.glow), lit = parts.filter((p) => p.userData.glow);
  const rims = rim ? solid.filter((p) => p.userData.rim !== false).map((p) => outline(p, rim)) : [];
  return [[solid, toon], [lit, glow], [rims, rimMat]].filter(([l]) => l.length).map(([l, mat]) => [mergeGeometries(l), mat]);
}
export function model(parts, rim) {
  const o = new T.Group();
  for (const [g, m] of geometries(parts, rim)) o.add(new T.Mesh(g, m));
  return o;
}
/** Hang a moving piece on a model, e.g. a wing: base.userData.wingL.rotation.z = ... */
function joint(base, name, at, parts, rim) {
  const j = model(parts, rim);
  j.position.set(...at);
  base.add(j);
  base.userData[name] = j;
}
const both = (f) => [-1, 1].map(f).flat();

// ---------- colours ----------
const INK = '#3b3350', WHITE = '#ffffff', TEAL = '#8ff0e0', SAND = '#dcbf92', GLASS = '#bdeef5';
export const HULLS = [['#6fbdec', '#c9ecff'], ['#7ed08a', '#d9f6cf'], ['#dc92de', '#fbdcf7']]; // main, light
const SLEDS = [['#f08a70', '#ffd6bd'], ['#f0c75e', '#fff0bd'], ['#66cdbf', '#d2f7ee']];

// ---------- ships ----------
export function kite(way = 0) {
  const [main, light] = HULLS[way];
  const wing = plate([[0.3, -1.3], [2.0, -0.3], [4.5, 1.7], [4.6, 2.5], [3.4, 2.3], [0.3, 2.2]], 0.2);
  const m = model([
    part(main, turn([[0, -3.1], [0.6, -3], [0.95, -1.6], [1.0, 0], [0.78, 1.7], [0.36, 3.1], [0, 3.6]]), { rot: [-90, 0, 0], scale: [1, 0.95, 0.78] }),
    part(light, turn([[0, 1.95], [0.7, 1.95], [0.4, 3.05], [0, 3.72]]), { rot: [-90, 0, 0], scale: [1.04, 1, 0.82] }),
    part(GLASS, ball(), { at: [0, 0.62, -0.75], scale: [0.55, 0.5, 1.15] }),
    part(WHITE, ball(1, 2), { at: [-0.2, 0.98, -0.95], scale: [0.1, 0.07, 0.3], rim: false }),
    ...both((x) => [
      part(main, wing, { scale: [x, 1, 1] }),
      part(light, plate([[2.9, 0.75], [3.6, 1.3], [3.4, 2.05], [2.75, 2.0]], 0.24), { scale: [x, 1, 1], at: [0, 0.03, 0], rim: false }),
      part(SAND, ball(), { at: [x * 4.55, 0.1, 2.1], scale: [0.26, 0.32, 0.85] }),
      part(SAND, turn([[0, -1.1], [0.46, -1.1], [0.52, 0], [0.36, 1], [0, 1.2]]), { rot: [-90, 0, 0], at: [x * 1.35, 0.12, 1.75] }),
      part(TEAL, ball(), { at: [x * 1.35, 0.12, 2.9], scale: [0.36, 0.36, 0.14], glow: true }),
      part(light, plate([[0, 0], [0.9, 0.55], [1.25, 1.35], [0, 1.1]], 0.12), { rot: [0, 0, x * 62], scale: [x, 1, 1], at: [x * 0.55, 0.5, 1.5] }),
    ]),
  ]);
  flames(m, [[-1.35, 0.12, 2.95], [1.35, 0.12, 2.95]], 0.3);
  return m;
}

export function sled(way = 0) {
  const [main, light] = SLEDS[way];
  const m = model([
    part(SAND, new T.TorusGeometry(2.0, 0.55, 12, 28), { rot: [90, 0, 0], scale: [1, 1.3, 0.85], at: [0, -0.35, 0] }), // air cushion
    part(main, turn([[0, -0.4], [1.9, -0.4], [2.15, 0.15], [1.75, 0.8], [0.9, 1.05], [0, 1.1]], 28), { scale: [1, 1, 1.35] }),
    part(light, turn([[2.12, 0.02], [2.22, 0.14], [2.12, 0.28]], 28), { scale: [1, 1, 1.35], rim: false }),
    part(GLASS, ball(), { at: [0, 0.95, -0.7], scale: [1.0, 0.75, 1.25] }),
    part(WHITE, ball(1, 2), { at: [-0.42, 1.5, -1.0], scale: [0.14, 0.08, 0.35], rim: false }),
    part(SAND, turn([[0, -0.8], [0.7, -0.8], [0.8, 0], [0.55, 0.8], [0, 0.9]]), { rot: [-90, 0, 0], at: [0, 0.75, 2.3] }),
    part(TEAL, ball(), { at: [0, 0.75, 3.12], scale: [0.55, 0.55, 0.16], glow: true }),
    ...both((x) => [
      part(light, plate([[0, 0], [1.0, 0.5], [1.4, 1.4], [0, 1.2]], 0.16), { rot: [0, 0, x * 72], scale: [x, 1, 1], at: [x * 1.1, 0.75, 1.4] }),
      part('#fff4c2', ball(1, 2), { at: [x * 1.05, 0.25, -2.45], scale: [0.3, 0.24, 0.16], glow: true }),
    ]),
  ]);
  flames(m, [[0, 0.75, 3.15]], 0.45);
  return m;
}
function flames(m, spots, r) {
  joint(m, 'flame', [0, 0, 0], [], 0);
  for (const at of spots) {
    const f = model([part('#d8fff8', turn([[0, 0], [r, 0.1], [r * 0.6, 0.8], [0, 1.6]], 10), { rot: [90, 0, 0], glow: true })]);
    f.position.set(...at);
    m.userData.flame.add(f);
  }
}

// ---------- critters: friendly-grumpy, big eyes ----------
function face(y, z, s, { brow = 1, lid = null, apart = 0.42 } = {}) {
  return [...both((x) => [
    part(WHITE, ball(), { at: [x * apart * s, y, z], scale: [0.33 * s, 0.38 * s, 0.16 * s], rim: false }),
    part(INK, ball(1, 2), { at: [x * (apart - 0.06) * s, y - 0.03 * s, z + 0.12 * s], scale: [0.17 * s, 0.21 * s, 0.07 * s], rim: false }),
    part(WHITE, ball(1, 2), { at: [x * (apart - 0.06) * s - 0.06 * s, y + 0.07 * s, z + 0.18 * s], scale: 0.055 * s, glow: true }),
    ...(lid ? [part(lid, ball(), { at: [x * apart * s, y + 0.2 * s, z + 0.03 * s], scale: [0.37 * s, 0.26 * s, 0.2 * s], rim: false })] : []),
    ...(brow ? [part(INK, tube([[-0.22, 0.03, 0], [0, 0.04, 0.03], [0.22, -0.05, 0]], 0.055),
      { at: [x * apart * s, y + 0.46 * s, z + 0.08 * s], scale: [-x * s, s, s], rim: false })] : []),
  ]), part(INK, tube([[-0.17, -0.06, -0.02], [0, 0.03, 0], [0.17, -0.06, -0.02]], 0.04), { at: [0, y - 0.52 * s, z + 0.08 * s], scale: s, rim: false })];
}

export function drifter() { // pink puff with little wing-arms
  const c = '#ee7fae', light = '#ffc4d8';
  const m = model([
    part(c, ball(2, 6), { scale: [1.06, 0.95, 1] }),
    part(light, ball(1, 5), { at: [0, -0.6, 0.72], scale: [1.35, 1.1, 1.2], rim: false }),
    part(c, turn([[0, 0], [0.42, 0.2], [0.3, 0.8], [0, 1.35]], 10), { at: [0, 1.65, 0], rot: [0, 0, -14] }),
    part(c, turn([[0, 0], [0.3, 0.15], [0.2, 0.6], [0, 0.95]], 10), { at: [0.35, 1.65, 0], rot: [0, 0, -48] }),
    ...both((x) => [part('#ff9fb8', ball(1, 2), { at: [x * 1.42, -0.12, 1.32], scale: [0.3, 0.2, 0.12], rot: [0, x * 45, 0], rim: false })]),
    ...face(0.35, 1.78, 1.5),
  ]);
  for (const x of [-1, 1]) joint(m, x < 0 ? 'wingL' : 'wingR', [x * 1.85, 0.1, 0],
    [part(light, plate([[0, -0.4], [1.0, -0.75], [1.55, -0.3], [1.1, 0.35], [0, 0.4]], 0.22), { rot: [90, 0, 0], scale: [x, 1, 1] })]);
  return m;
}

export function buzzer() { // butter-coloured bumble with stripes
  const c = '#f7cf55', dark = '#a8743c';
  const m = model([
    part(c, ball(1.9, 6), { scale: [1, 0.95, 1.15] }),
    ...[-0.55, -1.35].map((z) => part(dark, new T.TorusGeometry(1.9 * Math.sqrt(1 - (z / 2.19) ** 2), 0.17, 8, 28), { at: [0, 0, z], scale: [1, 0.95, 1.5], rim: false })),
    part(dark, turn([[0, 0], [0.3, 0.05], [0, 0.8]], 8), { at: [0, 0, -2.1], rot: [-90, 0, 0] }),
    ...both((x) => [
      part(dark, tube([[0, 0, 0], [0.2, 0.7, 0.1], [0.65, 1.1, 0.35]], 0.08), { at: [x * 0.5, 1.55, 0.7], scale: [x, 1, 1] }),
      part('#ffe9a0', ball(1, 2), { at: [x * 1.15, 2.65, 1.05], scale: 0.24 }),
    ]),
    ...face(0.25, 1.95, 1.4),
  ]);
  for (const x of [-1, 1]) joint(m, x < 0 ? 'wingL' : 'wingR', [x * 0.8, 1.45, -0.4],
    [part('#dff6fb', ball(1, 4), { at: [x * 1.45, 0.25, -0.1], scale: [1.5, 0.12, 0.85], rot: [0, x * 14, x * 14] })]);
  return m;
}

export function pod() { // mushroom; stands on the ground, 0 = floor
  const cap = '#a77bd8', stalk = '#ecdcf6';
  return model([
    part(stalk, turn([[0, 0], [1.15, 0.05], [0.95, 1.2], [0.85, 2.5], [0, 3]], 18)),
    part(cap, turn([[0, 2.5], [1.6, 2.35], [2.55, 2.55], [2.35, 3.5], [1.4, 4.4], [0, 4.75]], 24)),
    ...[[0.4, 3.75, 1.55, 0.42], [-1.35, 3.5, 1.35, 0.32], [1.7, 3.35, 0.9, 0.36], [-0.5, 4.5, 0.4, 0.38], [0.9, 4.2, -1, 0.4], [-1.6, 3.8, -0.6, 0.4]]
      .map(([x, y, z, r]) => part(TEAL, ball(r, 2), { at: [x, y, z], scale: 1, glow: true })),
    ...both((x) => [part('#c9a6e8', ball(1, 3), { at: [x * 0.62, 0.12, 0.6], scale: [0.5, 0.3, 0.65] })]),
    ...face(1.65, 0.86, 1.05),
  ]);
}

export function guardian() { // huge and sleepy
  const c = '#7f86cc', light = '#c3c8f2';
  const m = model([
    part(c, turn([[0, -9], [7, -8.6], [11.4, -4], [10.6, 3], [6.5, 8], [0, 9.6]], 36), { scale: [1.05, 1, 0.92] }),
    part(light, ball(1, 6), { at: [0, -3.6, 3.4], scale: [7.6, 5.6, 7.4], rim: false }),
    ...both((x) => [
      part(c, ball(1, 4), { at: [x * 6.4, 8.2, 0], scale: [2.7, 2.7, 1.5] }),
      part('#f0b7cf', ball(1, 3), { at: [x * 6.4, 8.2, 1.0], scale: [1.6, 1.6, 0.8], rim: false }),
      part(c, ball(1, 4), { at: [x * 10.6, -2.8, 3], scale: [2.3, 3.6, 2.4], rot: [0, 0, x * 24] }),
      part('#f0a9c4', ball(1, 3), { at: [x * 6.9, -0.3, 7.2], scale: [1.4, 0.9, 0.5], rot: [0, x * 42, 0], rim: false }),
    ]),
    part('#f0b7cf', ball(1, 3), { at: [0, 0.4, 9.9], scale: [0.9, 0.6, 0.5] }),
    ...face(2.6, 8.7, 6, { brow: 0, lid: c, apart: 0.5 }),
  ], 0.22);
  return m;
}

// ---------- small things ----------
export const orb = () => model([ // a two-tone gem: pale crown, deeper point
  part('#d2fff6', new T.CylinderGeometry(0.42, 0.95, 0.5, 8).translate(0, 0.45, 0), { glow: true }),
  part('#8ff0e0', new T.CylinderGeometry(0.95, 0.95, 0.4, 8), { glow: true }),
  part('#4fc9bb', new T.CylinderGeometry(0.95, 0, 1.25, 8).translate(0, -0.82, 0), { glow: true }),
], 0);

export function bird() {
  const m = model([part('#5d5679', ball(1, 2), { scale: [0.35, 0.32, 0.95] })], 0);
  for (const x of [-1, 1]) joint(m, x < 0 ? 'wingL' : 'wingR', [x * 0.2, 0, 0],
    [part('#5d5679', plate([[0, -0.4], [1.3, -0.15], [2.4, 0.5], [1.2, 0.45], [0, 0.4]], 0.06), { scale: [x, 1, 1] })], 0);
  return m;
}

// ---------- scenery. p = level palette, r = random 0..1; returns parts so the world can stamp many copies ----------
const lumpy = (r, detail, amount) => {
  const g = mergeVertices((() => { const b = ball(1, detail); b.deleteAttribute('normal'); b.deleteAttribute('uv'); return b; })());
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 - amount * r(); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  g.computeVertexNormals();
  return g;
};
export const SCENERY = {
  tree(p, r) {
    const h = 7 + r() * 4, out = [part('#a47a5e', turn([[0, -1], [1.0, -1], [0.65, h * 0.5], [0.5, h], [0, h]], 9))];
    const n = 2 + (r() * 2 | 0);
    for (let k = 0; k < n; k++) {
      const s = 4.6 - k * 1.05;
      out.push(part(p.m[2 + (k & 1)], ball(1, 3), { at: [(r() - 0.5) * 2, h + k * 3.3, (r() - 0.5) * 2], scale: [s, s * 0.8, s] }));
    }
    return out;
  },
  boulder: (p, r) => [part(p.r[2], lumpy(r, 2, 0.24), { scale: [5, 3.8, 4.6] }), part(p.m[2], ball(1, 3), { at: [0.3, 2.5, 0], scale: [2.9, 0.9, 2.6] })],
  bush: (p, r) => [0, 1, 2].map((k) => part(p.m[2 + (k & 1)], ball(1, 2), { at: [k * 1.7 - 1.7, 0.6 + (k & 1) * 0.7, r()], scale: [1.7, 1.5 + r() * 0.4, 1.5] })),
  crystal: (p, r) => [0, 1, 2].map((k) => {
    const h = 8 + r() * 6 - k * 2, g = mergeGeometries([
      new T.CylinderGeometry(1.25, 1.6, h, 6).translate(0, h / 2, 0), new T.ConeGeometry(1.25, 2.4, 6).translate(0, h + 1.2, 0)]).toNonIndexed();
    g.computeVertexNormals(); // flat faces: this one should look cut
    return part((p.c ?? p.r)[2 + k % 3], g, { at: [(k - 1) * 2, -1, r() * 2], rot: [r() * 16, 0, (1 - k) * 20] });
  }),
  cloud: (p, r) => [0, 1, 2, 3].map((k) => part('#ffffff', ball(1, 3), { at: [k * 6 - 9, (k % 3 ? 2 : 0), r() * 4], scale: [6, 3.2 + (k % 3 ? 1.6 : 0), 4.5] })),
  island: (p, r) => [part(p.r[2], turn([[0, -14], [2.5, -10], [6, -4], [9, 0], [0, 0.4]], 11)), part(p.m[2], turn([[0, -0.6], [9.3, -0.6], [9.2, 0.9], [5, 1.8], [0, 2]], 20))]
    .concat(SCENERY.tree(p, r).map((g) => { const q = g.clone().scale(0.6, 0.6, 0.6).translate(2, 2, 0); q.userData = g.userData; return q; })),
};
