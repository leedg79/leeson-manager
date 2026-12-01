// 출력 단: 드럼(master)과 메트로놈 클릭(dry)을 따로 음량 조절
let master = null, dry = null;
const level = { drums: 0.8, click: 0.8 };
export function masterOut(ctx) {
  if (!master || master.context !== ctx) {
    master = ctx.createGain(); master.gain.value = level.drums; master.connect(ctx.destination);
    dry = ctx.createGain(); dry.gain.value = level.click; dry.connect(ctx.destination);
  }
  return master;
}
export function dryOut(ctx) { masterOut(ctx); return dry; }
export function setLevel(which, v) {
  level[which === "click" ? "click" : "drums"] = Math.max(0, v);
  const g = which === "click" ? dry : master; if (!g) return;
  g.gain.setTargetAtTime(Math.max(0, v), g.context.currentTime, 0.03);
}
