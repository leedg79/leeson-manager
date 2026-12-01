// 악보 뷰어: PDF(원본 그대로 pdf.js로 그림)·이미지. 여러 페이지는 세로로 이어 보기
// 확대·축소: 버튼, 또는 악보 위 두 손가락 벌리기(악보 영역 안에서만 처리, 앱 전체 확대는 막지 않음)
import { isPdf } from "./core.js";

let pdfjs = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import("../vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  return pdfjs;
}

export class ScoreViewer {
  constructor(el, { onPage } = {}) {
    this.el = el;
    this.onPage = onPage;
    this.zoom = 1;
    this.pages = [];        // [{ el, w, h, render(width) }]
    this.token = 0;
    this.doc = null;
    this.urls = [];
    el.classList.add("viewer");
    el.innerHTML = `<div class="v-inner"></div>`;
    this.inner = el.firstElementChild;
    el.addEventListener("scroll", () => this._reportPage(), { passive: true });
    this._pinch();
    this._ro = new ResizeObserver(() => { if (this.pages.length) this._layout(true); });
    this._ro.observe(el);
  }

  clear() {
    this.token++;
    if (this.doc) { try { this.doc.destroy(); } catch (_) {} this.doc = null; }
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
    this.pages = [];
    this.inner.innerHTML = "";
    this.inner.style.width = "";
  }

  destroy() { this.clear(); this._ro.disconnect(); }

  async show(meta, blob) {
    this.clear();
    const tok = this.token;
    this.zoom = 1;
    if (!blob) { this.inner.innerHTML = `<p class="v-msg">자료를 찾을 수 없음</p>`; return; }
    if (isPdf(meta)) {
      this.inner.innerHTML = `<p class="v-msg">악보 여는 중…</p>`;
      try {
        const lib = await loadPdfjs();
        const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
        if (tok !== this.token) { doc.destroy(); return; }
        this.doc = doc;
        this.inner.innerHTML = "";
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          if (tok !== this.token) return;
          const vp = page.getViewport({ scale: 1 });
          const box = document.createElement("div"); box.className = "v-page";
          const cv = document.createElement("canvas"); box.appendChild(cv);
          this.inner.appendChild(box);
          let task = null, drawnW = 0;
          this.pages.push({
            el: box, w: vp.width, h: vp.height,
            render: async (cssW) => {
              const dpr = Math.min(2, window.devicePixelRatio || 1);
              const want = Math.round(cssW * dpr);
              if (Math.abs(want - drawnW) < 4) return;
              if (task) { try { task.cancel(); } catch (_) {} }
              const v = page.getViewport({ scale: want / vp.width });
              cv.width = Math.floor(v.width); cv.height = Math.floor(v.height);
              task = page.render({ canvasContext: cv.getContext("2d"), viewport: v });
              try { await task.promise; drawnW = want; } catch (_) {}
            }
          });
        }
      } catch (e) {
        if (tok === this.token) this.inner.innerHTML = `<p class="v-msg">PDF를 열 수 없음(${e.message || e})</p>`;
        return;
      }
    } else {
      const url = URL.createObjectURL(blob); this.urls.push(url);
      const img = new Image(); img.src = url; img.alt = meta.name; img.decoding = "async";
      try { await img.decode(); } catch (_) {
        if (tok === this.token) this.inner.innerHTML = `<p class="v-msg">이미지를 열 수 없음(이 기기에서 지원하지 않는 형식일 수 있음)</p>`;
        return;
      }
      if (tok !== this.token) return;
      const box = document.createElement("div"); box.className = "v-page"; box.appendChild(img);
      this.inner.appendChild(box);
      this.pages.push({ el: box, w: img.naturalWidth, h: img.naturalHeight, render: () => {} });
    }
    this._layout(true);
    this.el.scrollTo(0, 0);
    this._reportPage();
  }

  // 화면 너비에 맞춘 너비 × 확대 배율
  _layout(render) {
    const base = this.el.clientWidth - 16;
    const w = Math.max(120, base * this.zoom);
    this.inner.style.width = w + "px";
    for (const p of this.pages) {
      p.el.style.width = w + "px";
      p.el.style.height = (w * p.h / p.w) + "px";
      if (render) p.render(w);
    }
  }

  setZoom(z, anchor) {
    const old = this.zoom;
    z = Math.max(1, Math.min(4, z));
    if (Math.abs(z - old) < 0.001) return;
    const el = this.el;
    const ax = anchor ? anchor.x : el.clientWidth / 2, ay = anchor ? anchor.y : el.clientHeight / 2;
    const cx = (el.scrollLeft + ax) / old, cy = (el.scrollTop + ay) / old;
    this.zoom = z;
    this._layout(true);
    el.scrollLeft = cx * z - ax;
    el.scrollTop = cy * z - ay;
  }
  zoomIn() { this.setZoom(this.zoom * 1.25); }
  zoomOut() { this.setZoom(this.zoom / 1.25); }
  fit() { this.setZoom(1); }

  pageCount() { return this.pages.length; }
  currentPage() {
    const top = this.el.scrollTop + this.el.clientHeight * 0.35;
    let idx = 0;
    this.pages.forEach((p, i) => { if (p.el.offsetTop <= top) idx = i; });
    return idx;
  }
  goPage(d) {
    const i = Math.max(0, Math.min(this.pages.length - 1, this.currentPage() + d));
    const p = this.pages[i]; if (p) this.el.scrollTo({ top: p.el.offsetTop - 8, behavior: "smooth" });
  }
  _reportPage() { if (this.onPage) this.onPage(this.currentPage() + 1, this.pages.length); }

  // 두 손가락 확대: 움직이는 동안은 CSS로만 키우고, 손을 떼면 다시 그림
  _pinch() {
    const el = this.el;
    let d0 = 0, z0 = 1, mid = null;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    el.addEventListener("touchstart", e => {
      if (e.touches.length === 2) {
        d0 = dist(e.touches); z0 = this.zoom;
        const r = el.getBoundingClientRect();
        mid = { x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top };
      }
    }, { passive: true });
    el.addEventListener("touchmove", e => {
      if (e.touches.length !== 2 || !d0) return;
      e.preventDefault();
      const z = Math.max(1, Math.min(4, z0 * dist(e.touches) / d0));
      const old = this.zoom;
      const cx = (el.scrollLeft + mid.x) / old, cy = (el.scrollTop + mid.y) / old;
      this.zoom = z;
      this._layout(false);
      el.scrollLeft = cx * z - mid.x; el.scrollTop = cy * z - mid.y;
    }, { passive: false });
    const end = e => { if (d0 && e.touches.length < 2) { d0 = 0; this._layout(true); } };
    el.addEventListener("touchend", end, { passive: true });
    el.addEventListener("touchcancel", end, { passive: true });
    // iOS Safari 제스처 이벤트(앱 전체 확대로 번지지 않게 악보 영역에서만 막음)
    el.addEventListener("gesturestart", e => e.preventDefault());
  }
}
