// FRET LAB v2.16.0 audio/drums.js에서 가져옴(출력만 out.js로 바꿈)
// 드럼: 킥·스네어·하이햇·라이드·크래시는 실제 녹음(Pearl Master Studio Pack 1 by enoe, CC BY 3.0, oramics/sampled) — v2.15.0
// 녹음을 아직 못 받았거나 실패하면 합성음. 클릭·칙·퍼커시브 소리는 합성음(클릭은 잔향 없이)
import { getAudioContext } from "./context.js";
import { masterOut, dryOut } from "./out.js";

const SAMPLE = { kick: "kick-01", snare: ["snare-01", "snare-02"], hat: "hihat-closed", ohat: "hihat-open", ride: "ride-01", crash: "crash-01" };
const LEVEL = { kick: 1.05, snare: 0.75, hat: 0.42, ohat: 0.5, ride: 0.45, crash: 0.6 };
let kit = null, kitLoading = null, rr = 0;
export function loadDrums() {
  if (kit) return Promise.resolve(kit);
  if (kitLoading) return kitLoading;
  const ctx = getAudioContext(); if (!ctx) return Promise.resolve(null);
  const names = [...new Set(Object.values(SAMPLE).flat())];
  kitLoading = Promise.all(names.map(async n => {
    const ab = await (await fetch(`./sounds/drums/${n}.mp3`)).arrayBuffer();
    return [n, await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej))];
  })).then(list => { kit = Object.fromEntries(list); return kit; }).catch(() => { kitLoading = null; return null; });
  return kitLoading;
}
function sampleHit(ctx, kind, when, v, out) {
  let name = SAMPLE[kind];
  if (Array.isArray(name)) name = name[rr++ % name.length];   // 스네어는 두 녹음을 번갈아
  const buf = kit && kit[name]; if (!buf) return false;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = LEVEL[kind] * v;
  src.connect(g); g.connect(out); src.start(when);
  return true;
}

let noise = null;
function noiseBuf(ctx) {
  if (noise) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}
function env(ctx, out, when, vol, decay) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, when);
  g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  g.connect(out);
  return g;
}
function noiseHit(ctx, out, when, vol, decay, type, freq, q = 1) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  src.connect(f); f.connect(env(ctx, out, when, vol, decay));
  src.start(when, Math.random() * 0.5); src.stop(when + decay + 0.02);
}

export function drum(kind, when, vel, out) {
  const ctx = getAudioContext(); if (!ctx) return;
  const v = vel ?? 1;
  if (kind === "click" && (!out || out === masterOut(ctx))) out = dryOut(ctx);
  if (SAMPLE[kind] && kit && sampleHit(ctx, kind, when, v, out || masterOut(ctx))) return;
  if (kind === "kick") {
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(130, when); o.frequency.exponentialRampToValueAtTime(42, when + 0.16);
    o.connect(env(ctx, out, when, 0.95 * v, 0.32)); o.start(when); o.stop(when + 0.34);
  } else if (kind === "snare") {
    noiseHit(ctx, out, when, 0.5 * v, 0.17, "bandpass", 1900, 0.7);
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(190, when);
    o.connect(env(ctx, out, when, 0.35 * v, 0.09)); o.start(when); o.stop(when + 0.1);
  } else if (kind === "hat") noiseHit(ctx, out, when, 0.22 * v, 0.045, "highpass", 7500);
  else if (kind === "ohat") noiseHit(ctx, out, when, 0.2 * v, 0.22, "highpass", 6500);
  else if (kind === "ride") { noiseHit(ctx, out, when, 0.16 * v, 0.35, "bandpass", 5200, 0.9); noiseHit(ctx, out, when, 0.08 * v, 0.06, "highpass", 9000); }
  else if (kind === "click") noiseHit(ctx, out, when, 0.35 * v, 0.03, "highpass", 4000);
  // 기타 퍼커시브·뮤트 커팅용
  else if (kind === "chick") noiseHit(ctx, out, when, 0.32 * v, 0.05, "bandpass", 2600, 1.2);
  else if (kind === "thump") {
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(115, when); o.frequency.exponentialRampToValueAtTime(55, when + 0.12);
    o.connect(env(ctx, out, when, 0.9 * v, 0.2)); o.start(when); o.stop(when + 0.22);
    noiseHit(ctx, out, when, 0.12 * v, 0.03, "lowpass", 900);
  } else if (kind === "slap") {
    noiseHit(ctx, out, when, 0.55 * v, 0.12, "bandpass", 1500, 0.8);
    noiseHit(ctx, out, when, 0.18 * v, 0.04, "highpass", 5000);
  } else if (kind === "tap") {
    const o = ctx.createOscillator(); o.type = "triangle";
    o.frequency.setValueAtTime(420, when); o.frequency.exponentialRampToValueAtTime(260, when + 0.05);
    o.connect(env(ctx, out, when, 0.45 * v, 0.07)); o.start(when); o.stop(when + 0.08);
    noiseHit(ctx, out, when, 0.15 * v, 0.025, "bandpass", 3000, 1);
  }
}
