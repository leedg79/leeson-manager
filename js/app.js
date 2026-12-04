// LESSON MANAGER — 레슨 과제 관리와 연습 기록
// 홈(전체 연습시간 · 날짜별 과제 폴더 · 새 과제 등록) → 곡을 누르면 바로 악보 연습 화면
import * as DB from "./db.js";
import { practiceExport, todayStr, fmtDate, fmtDur, fmtClock, kindOf, isPdf, songTotal, allTotal, songCount, addPractice, groupByDate, findSong, summary, uid } from "./core.js";
import { ScoreViewer } from "./viewer.js";
import { GENRES, genreById, styleName } from "./genres.js";
import * as Beat from "./audio/beat-player.js";
import { unlockAudio } from "./audio/context.js";

const APP_VERSION = "1.1.0";
const $app = document.getElementById("app");
const $sheet = document.getElementById("sheet");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

let settings = { genre: "pop", style: "straight", drumVol: 0.8, clickVol: 0.7, panel: true, open: {} };
async function saveSettings() { try { await DB.setKV("settings", settings); } catch (_) {} }

let toastTimer = null;
function toast(msg, ms = 2200) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// ───────── 시트(아래에서 올라오는 창) ─────────
function openSheet(title, body, { onClose } = {}) {
  $sheet.innerHTML = "";
  const box = h("div", "sheet-box");
  const head = h("div", "sheet-head", `<b>${esc(title)}</b><button class="btn ghost" data-x>닫기</button>`);
  box.append(head, body);
  $sheet.append(box);
  $sheet.hidden = false;
  const close = () => { $sheet.hidden = true; $sheet.innerHTML = ""; onClose && onClose(); };
  head.querySelector("[data-x]").onclick = close;
  $sheet.onclick = e => { if (e.target === $sheet) close(); };
  return close;
}
const closeSheet = () => { $sheet.hidden = true; $sheet.innerHTML = ""; };

// ───────── 홈 ─────────
let viewCleanup = null;
function setView(fn) { if (viewCleanup) { try { viewCleanup(); } catch (_) {} viewCleanup = null; } $app.innerHTML = ""; window.scrollTo(0, 0); return fn(); }

async function renderHome() {
  return setView(async () => {
    const songs = await DB.listSongs();
    const groups = groupByDate(songs);
    const newest = groups[0] ? groups[0].date : null;
    const root = h("div", "home");
    root.innerHTML = `
      <header class="home-head">
        <div><div class="brand">LESSON MANAGER</div><div class="sub">MY LESSON &amp; PRACTICE</div></div>
        <button class="icon-btn" data-set aria-label="설정">⚙︎</button>
      </header>
      <section class="total">
        <div class="label">TOTAL PRACTICE TIME</div>
        <div class="big">${esc(fmtDur(allTotal(songs)))}</div>
        <div class="hint">전체 과제 누적 연습시간</div>
      </section>
      <button class="btn primary wide" data-new>＋ 새 과제 등록</button>
      <h2 class="sec-title">나의 레슨 과제</h2>
      <div class="folders"></div>`;
    const wrap = root.querySelector(".folders");
    if (!groups.length) wrap.innerHTML = `<p class="empty">아직 등록한 과제가 없음<br>레슨 받은 날 악보를 올려 두면 날짜별로 정리됨</p>`;
    groups.forEach((g, gi) => {
      const open = settings.open[g.date] ?? gi < 2;
      const f = h("section", "folder" + (open ? " open" : ""));
      const total = g.songs.reduce((a, s) => a + songTotal(s), 0);
      f.innerHTML = `<button class="folder-head"><span class="caret">▸</span><span class="fdate">${esc(fmtDate(g.date))}</span>${g.date === newest ? `<span class="badge">NEW</span>` : ""}<span class="fmeta">${g.songs.length}곡 · ${esc(fmtDur(total))}</span></button><div class="folder-body"></div>`;
      const body = f.querySelector(".folder-body");
      for (const s of g.songs) {
        const row = h("button", "song-row", `<span class="stitle">${esc(s.title)}</span><span class="smeta">${esc(summary(s))}</span>`);
        row.onclick = () => go(`#/song/${s.id}`);
        body.append(row);
      }
      f.querySelector(".folder-head").onclick = () => { f.classList.toggle("open"); settings.open[g.date] = f.classList.contains("open"); saveSettings(); };
      wrap.append(f);
    });
    root.querySelector("[data-new]").onclick = () => registerSheet();
    root.querySelector("[data-set]").onclick = () => settingsSheet();
    $app.append(root);
  });
}

// ───────── 과제 등록 ─────────
// 자료 고르기 버튼 묶음(등록·자료 추가 공용). picked = [{ file, kind }]
function filePickers(picked, onChange) {
  const box = h("div", "pickers");
  box.innerHTML = `
    <div class="pick-row">
      <label class="btn">악보·음원 파일<input type="file" multiple accept=".pdf,application/pdf,image/*,audio/*,.mp3,.m4a" hidden data-f></label>
      <label class="btn">사진 찍기<input type="file" accept="image/*" capture="environment" hidden data-c></label>
      <label class="btn">동영상<input type="file" accept="video/*" multiple hidden data-v></label>
    </div>
    <p class="note">악보(PDF·이미지)와 음원은 앱에 저장함 · 동영상은 이름만 기록하고 볼 때 파일 앱에서 다시 고름</p>
    <ul class="picked"></ul>`;
  const list = box.querySelector(".picked");
  const draw = () => {
    list.innerHTML = "";
    picked.forEach((p, i) => {
      const li = h("li", "", `<span class="kind k-${p.kind}">${{ score: "악보", audio: "음원", video: "동영상" }[p.kind]}</span><span class="fname">${esc(p.file.name)}</span><button class="x" aria-label="빼기">✕</button>`);
      li.querySelector(".x").onclick = () => { picked.splice(i, 1); draw(); onChange && onChange(); };
      list.append(li);
    });
  };
  const add = (files, force) => {
    let bad = 0;
    for (const file of files) {
      const kind = force || kindOf(file.name, file.type);
      if (!kind) { bad++; continue; }
      picked.push({ file, kind });
    }
    if (bad) toast(`지원하지 않는 파일 ${bad}개는 뺌`);
    draw(); onChange && onChange();
  };
  box.querySelector("[data-f]").onchange = e => { add([...e.target.files]); e.target.value = ""; };
  box.querySelector("[data-c]").onchange = e => { add([...e.target.files], "score"); e.target.value = ""; };
  box.querySelector("[data-v]").onchange = e => { add([...e.target.files], "video"); e.target.value = ""; };
  return box;
}

// 고른 자료를 곡에 붙임(악보·음원은 원본 저장, 동영상은 이름만)
async function attach(song, picked) {
  const files = [...(song.files || [])];
  for (const p of picked) {
    const id = uid();
    const name = p.file.name || (p.kind === "score" ? `사진 ${files.length + 1}.jpg` : "파일");
    if (p.kind !== "video") await DB.putFile(id, p.file);
    files.push({ id, name, type: p.file.type || "", kind: p.kind, size: p.file.size || 0, added: Date.now() });
  }
  return { ...song, files };
}

function registerSheet() {
  const picked = [];
  const body = h("div", "form");
  body.innerHTML = `
    <label class="field"><span>과제 날짜</span><input type="date" data-date value="${todayStr()}"></label>
    <label class="field"><span>곡 제목</span><input type="text" data-title placeholder="예: Another Day" autocomplete="off" list="titles"></label>
    <datalist id="titles"></datalist>
    <div data-pick></div>
    <p class="note" data-merge hidden></p>
    <button class="btn primary wide" data-save>저장</button>`;
  body.querySelector("[data-pick]").append(filePickers(picked));
  const $date = body.querySelector("[data-date]"), $title = body.querySelector("[data-title]"), $merge = body.querySelector("[data-merge]");
  let songs = [];
  DB.listSongs().then(list => {
    songs = list;
    body.querySelector("#titles").innerHTML = [...new Set(list.map(s => s.title))].map(t => `<option value="${esc(t)}">`).join("");
    check();
  });
  const check = () => {
    const ex = findSong(songs, $date.value, $title.value);
    $merge.hidden = !ex;
    if (ex) $merge.textContent = `같은 날짜에 "${ex.title}" 과제가 이미 있음 → 저장하면 그 과제에 자료를 더함`;
  };
  $date.oninput = check; $title.oninput = check;
  body.querySelector("[data-save]").onclick = async () => {
    const date = $date.value || todayStr(), title = $title.value.trim();
    if (!title) { toast("곡 제목을 입력해 주세요"); $title.focus(); return; }
    const btn = body.querySelector("[data-save]"); btn.disabled = true; btn.textContent = "저장 중…";
    try {
      const all = await DB.listSongs();
      let song = findSong(all, date, title) || { id: uid(), date, title, files: [], practice: [], created: Date.now(), bpm: 90 };
      song = await attach(song, picked);
      await DB.putSong(song);
      DB.askPersist();
      closeSheet();
      toast(picked.length ? `저장함 · 자료 ${picked.length}개` : "저장함");
      settings.open[date] = true; saveSettings();
      renderHome();
    } catch (e) {
      btn.disabled = false; btn.textContent = "저장";
      toast("저장 실패: " + (e.message || e), 4000);
    }
  };
  openSheet("새 과제 등록", body);
  setTimeout(() => $title.focus(), 250);
}

// ───────── 설정·백업 ─────────
async function settingsSheet() {
  const body = h("div", "form");
  const est = await DB.usage();
  const mb = n => (n / 1048576).toFixed(1) + "MB";
  body.innerHTML = `
    <button class="btn wide" data-exp>백업 파일 만들기</button>
    <label class="btn wide">백업에서 복원<input type="file" accept=".json,application/json" hidden data-imp></label>
    <p class="note">백업에는 과제·연습 기록·악보·음원이 들어감(동영상은 이름만). iPhone은 오래 쓰지 않은 웹 데이터를 지울 수 있어 가끔 백업해 두길 권함</p>
    <h3 class="sub-title">FRET LAB으로 연습 기록 보내기</h3>
    <div class="row wrap"><button class="btn" data-lcopy>기록 복사</button><button class="btn" data-lfile>기록 파일 저장</button></div>
    <p class="note">곡별 날짜·연습시간·횟수만 보냄(악보·음원 없음). FRET LAB 데이터 관리 → 레슨 기록 가져오기에 붙여 넣거나 파일을 고르면 Free practice로 기록됨. 여러 번 가져와도 같은 곡·같은 날은 덮어써서 시간이 두 번 더해지지 않음</p>
    <dl class="info"><dt>사용 중인 저장 공간</dt><dd>${est ? `${mb(est.usage || 0)}` : "확인 안 됨"}</dd><dt>앱 버전</dt><dd>${APP_VERSION}</dd></dl>
    <p class="note">드럼 녹음: Pearl Master Studio Pack 1 by enoe (CC BY 3.0) · PDF 표시: pdf.js (Apache-2.0)</p>`;
  body.querySelector("[data-exp]").onclick = async e => {
    const b = e.target; b.disabled = true; b.textContent = "만드는 중…";
    try {
      const blob = await DB.exportBackup(APP_VERSION);
      const name = `lesson-manager-backup-${todayStr()}.json`;
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); } catch (_) {}
      } else {
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (err) { toast("백업 실패: " + (err.message || err), 4000); }
    b.disabled = false; b.textContent = "백업 파일 만들기";
  };
  const lessonJson = async () => {
    const data = practiceExport(await DB.listSongs());
    if (!data.songs.length) { toast("보낼 연습 기록이 없음"); return null; }
    return { text: JSON.stringify(data), n: data.songs.reduce((a, s) => a + s.practice.length, 0) };
  };
  body.querySelector("[data-lcopy]").onclick = async () => {
    const d = await lessonJson(); if (!d) return;
    try { await navigator.clipboard.writeText(d.text); toast(`복사함 · 기록 ${d.n}건 · FRET LAB에 붙여 넣으면 됨`, 3500); }
    catch (_) { toast("복사가 막힘 · 기록 파일 저장을 쓰면 됨", 3500); }
  };
  body.querySelector("[data-lfile]").onclick = async () => {
    const d = await lessonJson(); if (!d) return;
    const name = `lesson-practice-${todayStr()}.json`;
    const file = new File([d.text], name, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); } catch (_) {}
    } else {
      const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  };
  body.querySelector("[data-imp]").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = await DB.importBackup(f); closeSheet(); toast(`복원함 · 과제 ${n}개`); await loadSettings(); renderHome(); }
    catch (err) { toast("복원 실패: " + (err.message || err), 4000); }
  };
  openSheet("설정", body);
}

// ───────── 연습 화면 ─────────
async function renderSong(id) {
  let song = await DB.getSong(id);
  if (!song) { toast("과제를 찾을 수 없음"); return go("#/"); }
  return setView(() => {
    const scores = () => song.files.filter(f => f.kind === "score");
    const audios = () => song.files.filter(f => f.kind === "audio");
    const videos = () => song.files.filter(f => f.kind === "video");
    let curScore = scores()[0] ? scores()[0].id : null;
    let bpm = song.bpm || 90;
    let genre = song.genre || settings.genre, style = song.style || settings.style;
    if (!genreById(genre).styles.includes(style)) style = genreById(genre).styles[0];
    let drumsOn = false, clickOn = false;

    const root = h("div", "practice" + (settings.panel ? "" : " panel-closed"));
    root.innerHTML = `
      <header class="p-head">
        <button class="icon-btn" data-back aria-label="뒤로">‹</button>
        <div class="p-title"><b data-ttl>${esc(song.title)}</b><small>${esc(fmtDate(song.date))} · 누적 <span data-tot>${esc(fmtDur(songTotal(song)))}</span></small></div>
        <button class="icon-btn" data-menu aria-label="과제 관리">⋯</button>
      </header>
      <div class="p-tools">
        <div class="chips" data-chips></div>
        <div class="zoom"><span data-pg></span><button class="tbtn" data-pp aria-label="이전 페이지">▲</button><button class="tbtn" data-pn aria-label="다음 페이지">▼</button><button class="tbtn" data-zo aria-label="축소">−</button><button class="tbtn" data-zf>맞춤</button><button class="tbtn" data-zi aria-label="확대">＋</button></div>
      </div>
      <div class="p-body">
        <div class="score" data-score></div>
        <aside class="panel">
          <button class="panel-toggle" data-pt><span>템포 · 반주</span><span data-pts></span></button>
          <div class="panel-body">
            <div class="tempo">
              <button class="tbtn big" data-b="-10">−10</button><button class="tbtn big" data-b="-1">−1</button>
              <div class="bpm"><b data-bpm>${bpm}</b><small>BPM</small><div class="dots" data-dots><i></i><i></i><i></i><i></i></div></div>
              <button class="tbtn big" data-b="1">+1</button><button class="tbtn big" data-b="10">+10</button>
            </div>
            <div class="row">
              <button class="toggle" data-drum>드럼</button>
              <select data-genre aria-label="장르">${GENRES.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select>
              <select data-style aria-label="리듬"></select>
            </div>
            <div class="row wrap">
              <button class="toggle" data-click>메트로놈</button>
              <label class="vol">드럼<input type="range" min="0" max="1" step="0.05" data-dv></label>
              <label class="vol">클릭<input type="range" min="0" max="1" step="0.05" data-cv></label>
            </div>
            <div class="media" data-media></div>
          </div>
        </aside>
      </div>
      <footer class="p-foot">
        <div class="timer"><b data-clock>00:00</b><small data-tstate>연습 전</small></div>
        <button class="btn primary" data-go>연습 시작</button>
        <button class="btn" data-end disabled>종료</button>
      </footer>`;
    $app.append(root);
    const q = s => root.querySelector(s);

    // 악보
    const viewer = new ScoreViewer(q("[data-score]"), { onPage: (p, n) => { q("[data-pg]").textContent = n > 1 ? `${p}/${n}` : ""; } });
    const drawChips = () => {
      const list = scores(), c = q("[data-chips]");
      c.innerHTML = "";
      if (list.length > 1) list.forEach((f, i) => {
        const b = h("button", "chip" + (f.id === curScore ? " on" : ""), esc(f.name.replace(/\.[^.]+$/, "") || `악보 ${i + 1}`));
        b.onclick = () => { curScore = f.id; drawChips(); showScore(); };
        c.append(b);
      });
    };
    const showScore = async () => {
      const f = scores().find(x => x.id === curScore) || scores()[0];
      if (!f) { viewer.clear(); q("[data-score]").firstElementChild.innerHTML = `<p class="v-msg">악보가 없음<br>⋯ 메뉴의 "자료 추가"로 올릴 수 있음</p>`; q("[data-pg]").textContent = ""; return; }
      curScore = f.id;
      viewer.show(f, await DB.getFile(f.id));
    };
    q("[data-zi]").onclick = () => viewer.zoomIn();
    q("[data-zo]").onclick = () => viewer.zoomOut();
    q("[data-zf]").onclick = () => viewer.fit();
    q("[data-pp]").onclick = () => viewer.goPage(-1);
    q("[data-pn]").onclick = () => viewer.goPage(1);

    // 템포·반주
    const saveSong = async patch => { song = { ...song, ...patch }; try { await DB.putSong(song); } catch (_) {} };
    let bpmSaveT = null;
    const setBpm = v => {
      bpm = Math.max(30, Math.min(300, v));
      q("[data-bpm]").textContent = bpm;
      Beat.setBpm(bpm);
      clearTimeout(bpmSaveT); bpmSaveT = setTimeout(() => saveSong({ bpm }), 600);
      drawPanelSummary();
    };
    root.querySelectorAll("[data-b]").forEach(b => { b.onclick = () => setBpm(bpm + Number(b.dataset.b)); });
    Beat.setBpm(bpm);
    const $genre = q("[data-genre]"), $style = q("[data-style]");
    const drawStyles = () => { $style.innerHTML = genreById(genre).styles.map(s => `<option value="${s}">${esc(styleName(s))}</option>`).join(""); $style.value = style; };
    $genre.value = genre; drawStyles();
    $genre.onchange = () => { genre = $genre.value; style = genreById(genre).styles[0]; drawStyles(); applyStyle(); };
    $style.onchange = () => { style = $style.value; applyStyle(); };
    const applyStyle = () => {
      Beat.setStyle(style);
      settings.genre = genre; settings.style = style; saveSettings();
      saveSong({ genre, style });
      drawPanelSummary();
    };
    Beat.setStyle(style);
    const drawToggles = () => { q("[data-drum]").classList.toggle("on", drumsOn); q("[data-click]").classList.toggle("on", clickOn); drawPanelSummary(); };
    q("[data-drum]").onclick = async () => { drumsOn = !drumsOn; drawToggles(); try { await Beat.setDrums(drumsOn, style); } catch (e) { toast(e.message); } };
    q("[data-click]").onclick = async () => { clickOn = !clickOn; drawToggles(); try { await Beat.setClick(clickOn); } catch (e) { toast(e.message); } };
    const $dv = q("[data-dv]"), $cv = q("[data-cv]");
    $dv.value = settings.drumVol; $cv.value = settings.clickVol;
    Beat.setVolume("drums", settings.drumVol); Beat.setVolume("click", settings.clickVol);
    $dv.oninput = () => { settings.drumVol = +$dv.value; Beat.setVolume("drums", settings.drumVol); saveSettings(); };
    $cv.oninput = () => { settings.clickVol = +$cv.value; Beat.setVolume("click", settings.clickVol); saveSettings(); };
    const dots = [...root.querySelectorAll("[data-dots] i")];
    Beat.onBeat(b => dots.forEach((d, i) => d.classList.toggle("on", i === b)));
    function drawPanelSummary() {
      const bits = [`${bpm} BPM`];
      if (drumsOn) bits.push(`${genreById(genre).name} ${styleName(style)}`);
      if (clickOn) bits.push("메트로놈");
      q("[data-pts]").textContent = bits.join(" · ");
    }
    q("[data-pt]").onclick = () => { settings.panel = !settings.panel; root.classList.toggle("panel-closed", !settings.panel); saveSettings(); };
    drawToggles();

    // 음원·동영상
    const audioEl = new Audio(); audioEl.preload = "auto";
    audioEl.preservesPitch = true; audioEl.webkitPreservesPitch = true;
    let audioUrl = null, curAudio = null;
    const drawMedia = () => {
      const m = q("[data-media]"); m.innerHTML = "";
      const au = audios(), vi = videos();
      if (au.length) {
        const box = h("div", "player");
        box.innerHTML = `
          <div class="row">
            <button class="toggle" data-ap>▶ 음원</button>
            ${au.length > 1 ? `<select data-as aria-label="음원 고르기">${au.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select>` : `<span class="aname">${esc(au[0].name)}</span>`}
            <select data-rate aria-label="재생 속도">${[0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1].map(r => `<option value="${r}"${r === (song.rate || 1) ? " selected" : ""}>${Math.round(r * 100)}%</option>`).join("")}</select>
          </div>
          <div class="row seek"><span data-at>0:00</span><input type="range" min="0" max="1000" value="0" data-seek aria-label="재생 위치"><span data-ad>0:00</span><button class="toggle sm" data-loop>반복</button></div>`;
        m.append(box);
        const $ap = box.querySelector("[data-ap]"), $seek = box.querySelector("[data-seek]");
        const mmss = s => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
        const load = async idv => {
          const f = au.find(a => a.id === idv) || au[0];
          if (curAudio === f.id) return;
          audioEl.pause();
          if (audioUrl) URL.revokeObjectURL(audioUrl);
          const blob = await DB.getFile(f.id);
          if (!blob) { toast("음원을 찾을 수 없음"); return; }
          audioUrl = URL.createObjectURL(blob); audioEl.src = audioUrl; curAudio = f.id;
          audioEl.playbackRate = song.rate || 1;
        };
        $ap.onclick = async () => {
          await load(box.querySelector("[data-as]") ? box.querySelector("[data-as]").value : au[0].id);
          if (audioEl.paused) { try { await audioEl.play(); } catch (e) { toast("재생 실패: " + e.message); } } else audioEl.pause();
        };
        const sel = box.querySelector("[data-as]"); if (sel) sel.onchange = () => { curAudio = null; load(sel.value); };
        box.querySelector("[data-rate]").onchange = e => { const r = +e.target.value; audioEl.playbackRate = r; saveSong({ rate: r }); };
        box.querySelector("[data-loop]").onclick = e => { audioEl.loop = !audioEl.loop; e.target.classList.toggle("on", audioEl.loop); };
        let seeking = false;
        $seek.oninput = () => { seeking = true; if (isFinite(audioEl.duration)) box.querySelector("[data-at]").textContent = mmss(audioEl.duration * $seek.value / 1000); };
        $seek.onchange = () => { if (isFinite(audioEl.duration)) audioEl.currentTime = audioEl.duration * $seek.value / 1000; seeking = false; };
        audioEl.ontimeupdate = () => { if (!seeking && isFinite(audioEl.duration)) { $seek.value = Math.round(1000 * audioEl.currentTime / audioEl.duration); box.querySelector("[data-at]").textContent = mmss(audioEl.currentTime); } };
        audioEl.onloadedmetadata = () => { box.querySelector("[data-ad]").textContent = mmss(audioEl.duration); audioEl.playbackRate = song.rate || 1; };
        audioEl.onplay = () => { $ap.textContent = "❚❚ 음원"; $ap.classList.add("on"); };
        audioEl.onpause = () => { $ap.textContent = "▶ 음원"; $ap.classList.remove("on"); };
      }
      if (vi.length) {
        const box = h("div", "row videos");
        box.innerHTML = vi.map(v => `<label class="btn sm">🎬 ${esc(v.name)}<input type="file" accept="video/*" hidden data-vid="${v.id}"></label>`).join("");
        box.querySelectorAll("[data-vid]").forEach(inp => { inp.onchange = () => { const f = inp.files[0]; inp.value = ""; if (f) playVideo(f); }; });
        m.append(box);
        m.append(h("p", "note", "동영상을 누르면 파일 앱이 열림 → 해당 영상을 골라 재생"));
      }
    };
    const playVideo = file => {
      const url = URL.createObjectURL(file);
      const body = h("div", "vid");
      body.innerHTML = `<video controls playsinline src="${url}"></video><div class="row"><span>속도</span><select data-vr>${[0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1].map(r => `<option value="${r}"${r === 1 ? " selected" : ""}>${Math.round(r * 100)}%</option>`).join("")}</select></div>`;
      const v = body.querySelector("video"); v.preservesPitch = true;
      body.querySelector("[data-vr]").onchange = e => { v.playbackRate = +e.target.value; };
      openSheet(file.name, body, { onClose: () => { v.pause(); URL.revokeObjectURL(url); } });
    };

    // 연습 타이머: 시작 → 일시정지 → 종료하면 곡 기록에 누적
    // 화면을 벗어나면(다른 앱·화면 끔) 자동 일시정지하고 그때까지 시간을 저장해 둠(횟수는 종료할 때 1회)
    let running = false, t0 = 0, acc = 0, saved = 0, started = false, wake = null, tick = null, deleted = false;
    const now = () => performance.now() / 1000;
    const elapsed = () => acc + (running ? now() - t0 : 0);
    const drawTimer = () => {
      q("[data-clock]").textContent = fmtClock(saved + elapsed());
      q("[data-tstate]").textContent = running ? "연습 중" : started ? "일시정지" : "연습 전";
      q("[data-go]").textContent = running ? "일시정지" : started ? "계속" : "연습 시작";
      q("[data-go]").classList.toggle("primary", !running);
      q("[data-end]").disabled = !started;
      root.classList.toggle("is-running", running);
    };
    const lock = async on => {
      try {
        if (on && "wakeLock" in navigator && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); }
        if (!on && wake) { await wake.release(); wake = null; }
      } catch (_) {}
    };
    const start = () => { running = true; started = true; t0 = now(); lock(true); clearInterval(tick); tick = setInterval(drawTimer, 500); drawTimer(); unlockAudio(); };
    const pause = () => { if (running) { acc += now() - t0; running = false; } lock(false); clearInterval(tick); drawTimer(); };
    const flush = async n => {
      const sec = Math.round(elapsed());
      if (deleted || (sec <= 0 && !n)) return 0;
      acc = 0; if (running) t0 = now();
      saved += sec;
      const fresh = (await DB.getSong(song.id)) || song;
      song = addPractice({ ...fresh, ...{ bpm, genre, style, rate: song.rate } }, todayStr(), sec, n);
      await DB.putSong(song);
      q("[data-tot]").textContent = fmtDur(songTotal(song));
      return sec;
    };
    q("[data-go]").onclick = () => (running ? pause() : start());
    q("[data-end]").onclick = async () => {
      pause();
      const total = saved + Math.round(elapsed());
      if (total > 0) await flush(1); else acc = 0;
      started = false; saved = 0; acc = 0;
      drawTimer();
      toast(total > 0 ? `이번 연습 ${fmtClock(total)} 기록함 · 누적 ${fmtDur(songTotal(song))}` : "기록할 연습 시간이 없음");
    };
    const onHide = () => { if (document.visibilityState === "hidden") { const was = running; pause(); if (was || acc > 0) flush(0); audioEl.pause(); } else if (running) lock(true); };
    document.addEventListener("visibilitychange", onHide);
    const onPageHide = () => { pause(); if (acc > 0) flush(0); };
    window.addEventListener("pagehide", onPageHide);

    // 나가기: 진행 중인 연습은 종료로 기록
    const leave = async () => {
      pause();
      const total = saved + Math.round(elapsed());
      if (started && total > 0) { await flush(1); toast(`연습 ${fmtClock(total)} 기록함`); }
      started = false; saved = 0; acc = 0;
      go("#/");
    };
    q("[data-back]").onclick = leave;
    q("[data-menu]").onclick = () => songMenu(song, async updated => {
      if (updated === null) { deleted = true; pause(); started = false; saved = 0; acc = 0; return go("#/"); }
      song = updated;
      q("[data-ttl]").textContent = song.title;
      root.querySelector(".p-title small").innerHTML = `${esc(fmtDate(song.date))} · 누적 <span data-tot>${esc(fmtDur(songTotal(song)))}</span>`;
      if (!scores().find(f => f.id === curScore)) curScore = scores()[0] ? scores()[0].id : null;
      curAudio = null; drawChips(); drawMedia(); showScore();
    }, { pauseTimer: pause });

    drawChips(); drawMedia(); showScore(); drawTimer();

    viewCleanup = () => {
      pause(); clearInterval(tick);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      Beat.stopAll(); Beat.onBeat(null);
      audioEl.pause(); if (audioUrl) URL.revokeObjectURL(audioUrl);
      viewer.destroy();
      if (acc > 0) flush(started ? 1 : 0);
    };
  });
}

// ───────── 과제 관리(⋯ 메뉴) ─────────
function songMenu(song, done) {
  const body = h("div", "form");
  const kindName = { score: "악보", audio: "음원", video: "동영상" };
  const practice = [...(song.practice || [])].reverse();
  body.innerHTML = `
    <label class="field"><span>곡 제목</span><input type="text" data-t value="${esc(song.title)}"></label>
    <label class="field"><span>과제 날짜</span><input type="date" data-d value="${esc(song.date)}"></label>
    <button class="btn wide" data-save>제목·날짜 저장</button>
    <h3>자료 추가</h3><div data-pick></div><button class="btn primary wide" data-add disabled>고른 자료 추가</button>
    <h3>자료 목록</h3>
    <ul class="files">${(song.files || []).map(f => `<li><span class="kind k-${f.kind}">${kindName[f.kind]}</span><span class="fname">${esc(f.name)}</span>${f.kind !== "video" ? `<label class="btn sm">교체<input type="file" hidden data-rep="${f.id}" accept="${f.kind === "audio" ? "audio/*,.mp3,.m4a" : ".pdf,application/pdf,image/*"}"></label>` : ""}<button class="btn sm danger" data-del="${f.id}">삭제</button></li>`).join("") || `<li class="empty">자료 없음</li>`}</ul>
    <h3>연습 기록</h3>
    <ul class="log">${practice.map(p => `<li><span>${esc(fmtDate(p.day))}</span><span>${esc(fmtDur(p.sec))}${p.n ? ` · ${p.n}회` : ""}</span></li>`).join("") || `<li class="empty">아직 기록 없음</li>`}</ul>
    <p class="note">누적 ${esc(fmtDur(songTotal(song)))} · 연습 ${songCount(song)}회</p>
    <button class="btn danger wide" data-rm>이 과제 삭제</button>`;
  const picked = [];
  const $add = body.querySelector("[data-add]");
  body.querySelector("[data-pick]").append(filePickers(picked, () => { $add.disabled = !picked.length; }));
  let close;
  const reopen = s => { close(); done(s); songMenu(s, done); };
  body.querySelector("[data-save]").onclick = async () => {
    const title = body.querySelector("[data-t]").value.trim(); const date = body.querySelector("[data-d]").value || song.date;
    if (!title) { toast("곡 제목을 입력해 주세요"); return; }
    const s = { ...song, title, date }; await DB.putSong(s); close(); done(s); toast("저장함");
  };
  $add.onclick = async () => {
    $add.disabled = true; $add.textContent = "추가 중…";
    try { const s = await attach(song, picked); await DB.putSong(s); toast(`자료 ${picked.length}개 추가함`); reopen(s); }
    catch (e) { toast("추가 실패: " + (e.message || e), 4000); $add.disabled = false; $add.textContent = "고른 자료 추가"; }
  };
  body.querySelectorAll("[data-rep]").forEach(inp => inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    const id = inp.dataset.rep;
    await DB.putFile(id, file);
    const s = { ...song, files: song.files.map(f => (f.id === id ? { ...f, name: file.name || f.name, type: file.type || f.type, size: file.size } : f)) };
    await DB.putSong(s); toast("교체함"); reopen(s);
  });
  body.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
    const f = song.files.find(x => x.id === b.dataset.del);
    if (!confirm(`"${f.name}" 자료를 삭제할까요? 되돌릴 수 없음`)) return;
    if (f.kind !== "video") await DB.deleteFile(f.id);
    const s = { ...song, files: song.files.filter(x => x.id !== f.id) };
    await DB.putSong(s); toast("삭제함"); reopen(s);
  });
  body.querySelector("[data-rm]").onclick = async () => {
    if (!confirm(`"${song.title}" 과제와 자료·연습 기록을 모두 삭제할까요? 되돌릴 수 없음`)) return;
    await DB.deleteSong(song); close(); toast("과제를 삭제함"); done(null);
  };
  close = openSheet("과제 관리", body);
}

// ───────── 화면 이동 ─────────
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function route() {
  closeSheet();
  const m = /^#\/song\/(.+)$/.exec(location.hash);
  if (m) renderSong(decodeURIComponent(m[1])); else renderHome();
}
async function loadSettings() { try { const s = await DB.getKV("settings"); if (s) settings = { ...settings, ...s, open: s.open || {} }; } catch (_) {} }

window.addEventListener("hashchange", route);
// 버튼을 빠르게 두 번 눌러도 화면이 확대되지 않게: 버튼에서 나온 dblclick만 막음(CSS touch-action과 함께)
document.addEventListener("dblclick", e => { if (e.target.closest("button, .btn, .tbtn, select")) e.preventDefault(); }, { passive: false });

(async () => {
  await loadSettings();
  route();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
})();
window.__lm = { DB, Beat, version: APP_VERSION };
