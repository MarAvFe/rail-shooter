// Looping music plus short effects. The browser only allows sound after the first press; unlock() is that press.
const LOOPS = { // exact lengths in seconds: mp3 adds a little silence, which would be heard at every loop
  music_crystal: 25.945941, music_dunes: 26.666667, music_ending: 29.090907, music_gate: 26.666667, music_meadow: 25.263152,
  music_mist: 28.235283, music_ridge: 24.615374, music_title: 26.666667, loop_engine: 4,
};
let ctx, musicOut, sfxOut, wanted, playing, engine, chimeN = 0, chimeAt = 0;
const files = {}, last = {}, volume = { music: 0.8, sfx: 0.9 };

const load = (name) => (files[name] ??= fetch(`audio/${name}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))
  .catch((e) => { console.warn('no sound', name, e); return null; }));

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new AudioContext();
  const limit = new DynamicsCompressorNode(ctx, { threshold: -6, ratio: 12 });
  limit.connect(ctx.destination);
  [musicOut, sfxOut] = [0, 0].map(() => { const g = ctx.createGain(); g.connect(limit); return g; });
  setVolume(volume.music, volume.sfx);
  for (const s of ['shot', 'hit', 'puff', 'boop', 'gap', 'honk', 'jingle']) load('sfx_' + s);
  if (wanted) music(wanted);
}
export function setVolume(m, s) {
  volume.music = m; volume.sfx = s;
  if (ctx) { musicOut.gain.value = m; sfxOut.gain.value = s; }
}
export const sleep = (on) => ctx?.[on ? 'suspend' : 'resume']();

async function loop(name, out) {
  const buffer = await load(name);
  if (!buffer) return null;
  const node = new AudioBufferSourceNode(ctx, { buffer, loop: true }), gain = ctx.createGain();
  node.loopStart = buffer.duration - LOOPS[name] > 0.02 ? 0.025 : 0; // some decoders keep the encoder's leading silence
  node.loopEnd = Math.min(node.loopStart + LOOPS[name], buffer.duration);
  gain.gain.value = 0;
  node.connect(gain).connect(out);
  node.start(0, node.loopStart);
  return { name, node, gain };
}
const fade = (p, to, s) => { p.gain.gain.setTargetAtTime(to, ctx.currentTime, s / 3); if (!to) p.node.stop(ctx.currentTime + s * 2); };

export async function music(name) {
  wanted = name;
  if (!ctx || playing?.name === name) return;
  const next = await loop(name, musicOut);
  if (!next) return;
  if (wanted !== name || playing?.name === name) { next.node.stop(); return; }
  if (playing) fade(playing, 0, 1.2);
  playing = next;
  fade(next, 1, 1.2);
}
/** Wind of the ship: k = speed as a share of cruising speed, null = silence. */
export async function wind(k, pitch = 1) {
  if (!ctx) return;
  if (k === null) { if (engine?.gain) fade(engine, 0, 0.4); engine = null; return; }
  if (!engine) {
    const mine = engine = {};
    const e = await loop('loop_engine', sfxOut);
    if (engine !== mine || !e) { e?.node.stop(); return; }
    engine = e;
  }
  if (!engine.gain) return;
  engine.node.playbackRate.value = pitch * (0.8 + 0.25 * k);
  engine.gain.gain.setTargetAtTime(0.2 + 0.45 * Math.min(k, 1), ctx.currentTime, 0.1);
}
export async function play(name, rate = 1) {
  if (!ctx) return;
  const now = performance.now();
  if (now - (last[name] ?? -1000) < 70) return; // the same sound never stacks on itself
  last[name] = now;
  const buffer = await load(name);
  if (!buffer) return;
  const n = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
  n.connect(sfxOut);
  n.start();
}
/** Orbs in a row climb a scale. */
export function chime() {
  const now = performance.now();
  chimeN = now - chimeAt < 2000 ? Math.min(chimeN + 1, 7) : 0;
  chimeAt = now;
  play('sfx_chime_' + chimeN);
}
