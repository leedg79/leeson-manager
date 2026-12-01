// 드럼 비트·메트로놈 재생기: 같은 박 스케줄러 하나로 돌려 둘이 어긋나지 않음
// 드럼 패턴은 FRET LAB 백킹의 장르·리듬(buildBacking)에서 드럼 파트만 가져옴
import { getAudioContext, unlockAudio, onAudioReset, onAudioRelease } from "./context.js";
import { BeatScheduler } from "./scheduler.js";
import { drum, loadDrums } from "./drums.js";
import { buildBacking, swingBeat } from "./backing.js";
import { masterOut, dryOut, setLevel } from "./out.js";

let sched = null;
const st = { drums: false, click: false, style: "straight", bpm: 90, events: [], beats: 8, onBeat: null };

// 스타일의 드럼 이벤트(2마디: 보사노바처럼 두 마디 단위 패턴 대응)
export function drumPattern(style) {
  const song = buildBacking({ prog: { bars: ["I", "I"], style }, key: 0, style, comp: false }, () => 0.5);
  return { beats: song.beats, events: song.events.filter(e => e.part === "drums"), style: song.style };
}

function setPattern(style) {
  const p = drumPattern(style);
  st.style = p.style; st.events = p.events; st.beats = p.beats;
}

async function ensure() {
  const ctx = await unlockAudio();
  if (!ctx) throw new Error("이 브라우저는 소리 재생을 지원하지 않음");
  masterOut(ctx);
  loadDrums();
  if (sched && sched.ctx === ctx) return ctx;
  if (sched) sched.stop();
  sched = new BeatScheduler(ctx);
  sched.setBpm(st.bpm);
  sched.onBeat = (time, beatIdx) => {
    const spb = 60 / sched.bpm;
    const b = beatIdx % st.beats;
    if (st.click) drum("click", time, b % 4 === 0 ? 1 : 0.6, dryOut(ctx));
    if (st.drums) {
      for (const e of st.events) {
        if (e.beat < b || e.beat >= b + 1) continue;
        drum(e.kind, time + (swingBeat(e.beat, st.style) - b) * spb, e.vel, masterOut(ctx));
      }
    }
    if (st.onBeat) { const ms = Math.max(0, (time - ctx.currentTime) * 1000); setTimeout(() => st.onBeat && st.onBeat(b % 4), ms); }
  };
  return ctx;
}

// 드럼·메트로놈 중 하나라도 켜져 있으면 돌고, 둘 다 꺼지면 멈춤
async function sync() {
  if (st.drums || st.click) {
    await ensure();
    if (!sched.running) sched.start();
  } else if (sched) sched.stop();
}

export async function setDrums(on, style) { if (style) setPattern(style); st.drums = !!on; await sync(); }
export async function setClick(on) { st.click = !!on; await sync(); }
export function setStyle(style) { setPattern(style); }
export function setBpm(bpm) { st.bpm = Math.max(30, Math.min(300, Math.round(bpm))); if (sched) sched.setBpm(st.bpm); }
export function setVolume(which, v) { setLevel(which === "click" ? "click" : "drums", v); }
export function onBeat(fn) { st.onBeat = fn; }
export function stopAll() { st.drums = false; st.click = false; if (sched) sched.stop(); }
export const isRunning = () => !!(sched && sched.running);
export const state = () => ({ ...st, events: undefined });

onAudioReset(() => { if (sched) sched.stop(); sched = null; });
onAudioRelease(() => stopAll());
setPattern("straight");
