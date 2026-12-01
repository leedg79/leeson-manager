// 저장소(IndexedDB): songs = 곡 세션(날짜·제목·자료 목록·연습 기록), files = 악보·음원 원본(Blob)
// 동영상은 원본을 저장하지 않고 파일 이름만 곡 세션에 기록함(볼 때 파일 앱에서 고름)
const DB = "lesson-manager", VER = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("songs")) db.createObjectStore("songs", { keyPath: "id" });
      if (!db.objectStoreNames.contains("files")) db.createObjectStore("files", { keyPath: "id" });
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    let out;
    Promise.resolve(fn(t.objectStore(store))).then(v => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error("저장 실패(저장 공간 부족일 수 있음)"));
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const listSongs = () => tx("songs", "readonly", s => req(s.getAll()));
export const getSong = id => tx("songs", "readonly", s => req(s.get(id)));
export const putSong = song => tx("songs", "readwrite", s => { s.put(song); return song; });
export const putFile = (id, blob) => tx("files", "readwrite", s => { s.put({ id, blob }); });
export const getFile = id => tx("files", "readonly", s => req(s.get(id))).then(r => (r ? r.blob : null));
export const deleteFile = id => tx("files", "readwrite", s => { s.delete(id); });
export async function deleteSong(song) {
  for (const f of song.files || []) if (f.kind !== "video") await deleteFile(f.id);
  await tx("songs", "readwrite", s => { s.delete(song.id); });
}
export const getKV = k => tx("kv", "readonly", s => req(s.get(k)));
export const setKV = (k, v) => tx("kv", "readwrite", s => { s.put(v, k); });

// 저장 공간을 브라우저가 임의로 지우지 않도록 요청(지원 시)
export async function askPersist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (_) {}
  return false;
}
export async function usage() {
  try { if (navigator.storage && navigator.storage.estimate) return await navigator.storage.estimate(); } catch (_) {}
  return null;
}

// 백업: 곡 세션 + 악보·음원 원본(base64)을 JSON 하나로. 동영상은 이름만 들어감
const toB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
function fromB64(b64, type) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}
export async function exportBackup(appVersion) {
  const songs = await listSongs();
  const files = [];
  for (const s of songs) for (const f of s.files || []) {
    if (f.kind === "video") continue;
    const blob = await getFile(f.id);
    if (blob) files.push({ id: f.id, type: blob.type || f.type || "", data: await toB64(blob) });
  }
  const settings = await getKV("settings");
  return new Blob([JSON.stringify({ app: "lesson-manager", version: appVersion, saved: new Date().toISOString(), songs, files, settings })], { type: "application/json" });
}
// 복원: 같은 아이디는 덮어씀(지금 기기에만 있는 곡은 그대로 둠). 돌려줌: 곡 수
export async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== "lesson-manager" || !Array.isArray(data.songs)) throw new Error("lesson manager 백업 파일이 아님");
  for (const f of data.files || []) await putFile(f.id, fromB64(f.data, f.type));
  for (const s of data.songs) await putSong(s);
  if (data.settings) await setKV("settings", data.settings);
  return data.songs.length;
}
