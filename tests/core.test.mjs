import test from "node:test";
import assert from "node:assert/strict";
import { fmtDur, fmtClock, fmtDate, kindOf, addPractice, songTotal, allTotal, groupByDate, findSong, summary, songCount, practiceExport } from "../js/core.js";
import { drumPattern } from "../js/audio/beat-player.js";
import { GENRES } from "../js/genres.js";
import { STYLES } from "../js/audio/backing.js";

test("시간 표시", () => {
  assert.equal(fmtDur(0), "0분"); assert.equal(fmtDur(45 * 60), "45분");
  assert.equal(fmtDur(130 * 60), "2시간 10분"); assert.equal(fmtDur(7200), "2시간");
  assert.equal(fmtClock(65), "01:05"); assert.equal(fmtClock(3725), "1:02:05");
  assert.equal(fmtDate("2026-12-01"), "2026. 12. 01.");
});
test("자료 종류", () => {
  assert.equal(kindOf("a.pdf", ""), "score"); assert.equal(kindOf("IMG_1.HEIC", ""), "score");
  assert.equal(kindOf("x", "image/jpeg"), "score"); assert.equal(kindOf("s.mp3", ""), "audio");
  assert.equal(kindOf("v.MOV", ""), "video"); assert.equal(kindOf("a.docx", ""), null);
});
test("여러 날 누적: 월 20 · 화 35 · 수 15 = 70분", () => {
  let s = { practice: [] };
  s = addPractice(s, "2026-12-07", 1200); s = addPractice(s, "2026-12-08", 2100); s = addPractice(s, "2026-12-09", 900);
  assert.equal(songTotal(s), 4200); assert.equal(fmtDur(songTotal(s)), "1시간 10분"); assert.equal(songCount(s), 3);
  s = addPractice(s, "2026-12-09", 60, 0);   // 화면 이탈 중간 저장: 시간만 더함
  assert.equal(s.practice.length, 3); assert.equal(s.practice[2].sec, 960); assert.equal(s.practice[2].n, 1);
  assert.equal(addPractice(s, "2026-12-09", 0, 0), s);
});
test("날짜 폴더·같은 곡 찾기·요약", () => {
  const songs = [
    { id: 1, date: "2026-11-24", title: "Stand By Me", created: 1, files: [], practice: [{ sec: 7800 }] },
    { id: 2, date: "2026-12-01", title: "Another Day", created: 3, files: [{ kind: "score", name: "tab.pdf", type: "application/pdf" }, { kind: "score", name: "c.jpg" }, { kind: "audio", name: "a.mp3" }], practice: [{ sec: 2700 }] },
    { id: 3, date: "2026-12-01", title: "Come Together", created: 2, files: [] }
  ];
  const g = groupByDate(songs);
  assert.deepEqual(g.map(x => x.date), ["2026-12-01", "2026-11-24"]);
  assert.deepEqual(g[0].songs.map(s => s.id), [3, 2]);
  assert.equal(findSong(songs, "2026-12-01", " another day ").id, 2);
  assert.equal(findSong(songs, "2026-11-24", "Another Day"), null);
  assert.equal(summary(songs[1]), "PDF · 이미지 · 음원 · 연습 45분");
  assert.equal(allTotal(songs), 10500);
});
test("드럼: 8개 장르의 모든 리듬이 소리를 냄", () => {
  assert.equal(GENRES.length, 8);
  for (const g of GENRES) for (const st of g.styles) {
    assert.ok(STYLES[st], st);
    const p = drumPattern(st);
    assert.equal(p.beats, 8);
    assert.ok(p.events.length >= 8, st);
    assert.ok(p.events.every(e => e.part === "drums" && e.beat >= 0 && e.beat < 8), st);
  }
});

test("FRET LAB 내보내기: 연습한 곡만, 날짜별 합계", () => {
  const songs = [
    { id: "a", title: "Blues", date: "2026-12-01", files: [{ id: "f" }], practice: [{ day: "2026-12-01", sec: 600.4, n: 2 }, { day: "2026-12-02", sec: 0, n: 0 }] },
    { id: "b", title: "새 곡", date: "2026-12-03", files: [], practice: [] },
  ];
  const out = practiceExport(songs, new Date("2026-12-04T00:00:00Z"));
  assert.equal(out.app, "lesson-manager-practice");
  assert.equal(out.songs.length, 1);
  assert.deepEqual(out.songs[0], { id: "a", title: "Blues", date: "2026-12-01", practice: [{ day: "2026-12-01", sec: 600, n: 2 }] });
  assert.equal(JSON.stringify(out).includes("files"), false);
});
