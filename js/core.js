// 순수 함수(화면·저장소와 무관): 날짜·시간 표시, 자료 종류, 기록 누적, 날짜별 묶기

const pad = n => String(n).padStart(2, "0");

// 기기 시각 기준 오늘 "YYYY-MM-DD"
export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
// "2026-12-01" → "2026. 12. 01."
export function fmtDate(s) {
  const [y, m, d] = String(s).split("-");
  return `${y}. ${m}. ${d}.`;
}
// 초 → "2시간 10분" / "45분" / "0분"
export function fmtDur(sec) {
  const m = Math.floor((sec || 0) / 60), h = Math.floor(m / 60), r = m % 60;
  if (h && r) return `${h}시간 ${r}분`;
  if (h) return `${h}시간`;
  return `${r}분`;
}
// 초 → "12:05" 또는 "1:02:05"(타이머)
export function fmtClock(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// 파일 → 자료 종류: score(PDF·이미지) · audio · video · null(지원 안 함)
export function kindOf(name = "", type = "") {
  const ext = String(name).toLowerCase().split(".").pop();
  if (type === "application/pdf" || ext === "pdf") return "score";
  if (type.startsWith("image/") || ["png", "jpg", "jpeg", "heic", "heif", "webp", "gif"].includes(ext)) return "score";
  if (type.startsWith("audio/") || ["mp3", "m4a", "aac", "wav", "ogg"].includes(ext)) return "audio";
  if (type.startsWith("video/") || ["mp4", "mov", "m4v", "webm"].includes(ext)) return "video";
  return null;
}
export const isPdf = f => f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");

// 곡의 누적 연습시간(초)
export const songTotal = song => (song.practice || []).reduce((a, p) => a + (p.sec || 0), 0);
// 전체 누적
export const allTotal = songs => songs.reduce((a, s) => a + songTotal(s), 0);
// 연습 횟수(종료한 횟수)
export const songCount = song => (song.practice || []).reduce((a, p) => a + (p.n || 0), 0);

// 연습 기록 추가: 같은 날은 한 줄로 합침 { day, sec, n }
// n = 연습 횟수 증가분(종료 = 1, 화면을 벗어나 중간 저장 = 0)
export function addPractice(song, day, sec, n = 1) {
  sec = Math.round(sec || 0);
  if (sec <= 0 && !n) return song;
  const practice = [...(song.practice || [])];
  const i = practice.findIndex(p => p.day === day);
  if (i >= 0) practice[i] = { ...practice[i], sec: practice[i].sec + sec, n: (practice[i].n || 0) + n };
  else practice.push({ day, sec, n });
  practice.sort((a, b) => (a.day < b.day ? -1 : 1));
  return { ...song, practice };
}

// 날짜 폴더(최근 날짜 먼저), 폴더 안은 등록 순서
export function groupByDate(songs) {
  const map = new Map();
  for (const s of songs) { if (!map.has(s.date)) map.set(s.date, []); map.get(s.date).push(s); }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, list]) => ({ date, songs: list.sort((a, b) => (a.created || 0) - (b.created || 0)) }));
}

// 같은 날짜·같은 제목(앞뒤 공백·대소문자 무시) 곡 찾기 → 있으면 거기에 자료를 더함
export const sameTitle = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
export const findSong = (songs, date, title) => songs.find(s => s.date === date && sameTitle(s.title, title)) || null;

// 홈 목록 한 줄 설명: "PDF · 이미지 2 · 음원 · 연습 45분"
export function summary(song) {
  const f = song.files || [];
  const pdf = f.filter(x => x.kind === "score" && isPdf(x)).length;
  const img = f.filter(x => x.kind === "score" && !isPdf(x)).length;
  const au = f.filter(x => x.kind === "audio").length, vi = f.filter(x => x.kind === "video").length;
  const part = (label, n) => (n ? (n > 1 ? `${label} ${n}` : label) : null);
  const bits = [part("PDF", pdf), part("이미지", img), part("음원", au), part("동영상", vi)].filter(Boolean);
  bits.push(`연습 ${fmtDur(songTotal(song))}`);
  return bits.join(" · ");
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// FRET LAB으로 보낼 연습 기록(곡별 날짜 합계만, 악보·음원 없음)
// { app: "lesson-manager-practice", v: 1, exported, songs: [{ id, title, date, practice: [{ day, sec, n }] }] }
export function practiceExport(songs, now = new Date()) {
  const list = songs
    .filter(s => (s.practice || []).some(p => (p.sec || 0) > 0))
    .map(s => ({ id: s.id, title: s.title, date: s.date, practice: (s.practice || []).filter(p => (p.sec || 0) > 0).map(p => ({ day: p.day, sec: Math.round(p.sec), n: p.n || 0 })) }));
  return { app: "lesson-manager-practice", v: 1, exported: now.toISOString(), songs: list };
}
