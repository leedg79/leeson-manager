// 오프라인 지원: 앱 파일을 미리 저장해 두고, 버전이 바뀌면 새로 받음
const CACHE = "lesson-manager-1.0.0";
const FILES = [
  "./", "./index.html", "./manifest.webmanifest", "./css/app.css",
  "./js/app.js", "./js/core.js", "./js/db.js", "./js/viewer.js", "./js/genres.js",
  "./js/audio/context.js", "./js/audio/scheduler.js", "./js/audio/drums.js", "./js/audio/backing.js", "./js/audio/out.js", "./js/audio/beat-player.js",
  "./vendor/pdfjs/pdf.min.mjs", "./vendor/pdfjs/pdf.worker.min.mjs",
  "./sounds/drums/kick-01.mp3", "./sounds/drums/snare-01.mp3", "./sounds/drums/snare-02.mp3", "./sounds/drums/hihat-closed.mp3",
  "./sounds/drums/hihat-open.mp3", "./sounds/drums/ride-01.mp3", "./sounds/drums/crash-01.mp3",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "./icons/favicon.png"
];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
