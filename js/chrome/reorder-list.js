/* ================================================================
   ↕️ 並び替えのリスト（2026-12-11）。関連ツール一覧（js/chrome/tools-drawer.js）と
   ダッシュボードの「並び替え・表示を編集」（features/shared/event-dashboard.js）で共通に使う。

   使い方: 並べる要素の直下の子に data-reorder-id を付け、その中に
     ・つまみ（data-reorder-handle）… 指やマウスで掴んで上下にドラッグする
     ・上へ／下へのボタン（data-reorder-move="up" / "down"）… 1つずつ動かす（キーボード・読み上げでも使える）
   を置いて attachReorder(listEl, { onChange }) を呼ぶ。動かし終えるたびに onChange(新しいidの並び) が呼ばれる。
   DOMは描き直さずに要素をその場で入れ替えるので、呼び出し側は保存だけすればよい。

   動き（CLAUDE.md の Fluid Interfaces の方針）:
   ・掴んだ行は指に1:1で付いてくる（setPointerCapture）。一覧の端より先はラバーバンドで抵抗をかける。
   ・ほかの行はバネ（js/motion.js）で空いた場所へよける。途中で向きを変えても今の位置からつながる（redirect）。
   ・離すと、離した時の速さを引き継いでバネで落ち着き先へ収まってから、DOMの順番を入れ替える。
   ・スクロールする入れ物の上下の端へ近づけると、ゆっくりスクロールする。
   ・視差効果を減らす設定の時はバネを使わず、すぐに位置を変える。
   ================================================================ */
import { animateSpring, rubberband, velocityFromHistory } from '../motion.js';

const REDUCE_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
const EDGE = 44; // 端からこの距離に入ると自動でスクロールする(px)

function itemsOf(listEl) {
  return [...listEl.children].filter(el => el.hasAttribute('data-reorder-id'));
}
export function orderOf(listEl) {
  return itemsOf(listEl).map(el => el.getAttribute('data-reorder-id'));
}

// 縦にスクロールする一番近い入れ物（無ければページ全体）
function scrollParent(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement || document.documentElement;
}
function visibleBounds(scroller) {
  const isPage = scroller === document.scrollingElement || scroller === document.documentElement;
  let top = 0, bottom = window.innerHeight;
  if (!isPage) { const r = scroller.getBoundingClientRect(); top = Math.max(0, r.top); bottom = Math.min(window.innerHeight, r.bottom); }
  // 画面下のメニュー（.site-dock）は手前に重なるので、その上までを見える範囲とする
  const dock = document.querySelector('.site-dock');
  if (dock && dock.offsetParent !== null) bottom = Math.min(bottom, dock.getBoundingClientRect().top);
  return { top, bottom };
}

// 上へ／下へのボタンの押せる・押せないを、今の並びに合わせる
function refreshButtons(listEl) {
  const items = itemsOf(listEl);
  items.forEach((el, i) => {
    el.querySelectorAll('[data-reorder-move]').forEach(b => {
      if (b.closest('[data-reorder-id]') !== el) return;
      b.disabled = b.dataset.reorderMove === 'up' ? i === 0 : i === items.length - 1;
    });
  });
}

/** 行1つの translateY をバネで動かす係（途中で目標が変わったら今の位置・速さからつなぐ）。
    ボタンでの入れ替えとドラッグが同じ行を同時に動かさないよう、行ごとに1つだけ作って使い回す */
const movers = new WeakMap();
function mover(el) {
  let m = movers.get(el);
  if (!m) { m = makeMover(el); movers.set(el, m); }
  return m;
}
function makeMover(el) {
  let value = 0;
  let anim = null;
  const set = v => { value = v; el.style.transform = Math.abs(v) < 0.01 ? '' : `translateY(${v}px)`; };
  return {
    get value() { return value; },
    jump(v) { if (anim) anim.stop(); anim = null; set(v); },
    to(target, opts = {}) {
      if (REDUCE_MOTION.matches) { this.jump(target); if (opts.onComplete) opts.onComplete(); return; }
      if (anim && opts.velocity === undefined && !opts.onComplete) { anim.redirect(target); return; }
      if (anim) anim.stop();
      anim = animateSpring(() => value, set, target, { response: 0.3, ...opts });
    },
    stop() { if (anim) anim.stop(); anim = null; },
  };
}

/**
 * listEl の直下の data-reorder-id の行を、ドラッグと上へ／下へのボタンで並び替えられるようにする。
 * @param {HTMLElement} listEl
 * @param {{ onChange?: (ids: string[]) => void }} opts
 * @returns {{ destroy: () => void }}
 */
export function attachReorder(listEl, { onChange } = {}) {
  let drag = null; // ドラッグ中（と、離してから収まるまで）の状態
  refreshButtons(listEl);

  const notify = () => { refreshButtons(listEl); if (onChange) onChange(orderOf(listEl)); };

  // ── 上へ／下へのボタン: 入れ替えた2行を、元の位置からバネで新しい位置へ動かして見せる（FLIP） ──
  function onClick(e) {
    const b = e.target.closest('[data-reorder-move]');
    if (!b || !listEl.contains(b) || b.disabled || drag) return;
    const item = b.closest('[data-reorder-id]');
    if (!item || item.parentElement !== listEl) return;
    const items = itemsOf(listEl);
    const i = items.indexOf(item);
    const j = b.dataset.reorderMove === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= items.length) return;
    const other = items[j];
    const before = new Map([item, other].map(el => [el, el.getBoundingClientRect().top]));
    if (j < i) listEl.insertBefore(item, other); else listEl.insertBefore(other, item);
    [item, other].forEach(el => {
      const m = mover(el);
      // 見えている位置（動きの途中ならその位置）から、新しい場所へバネで動かす
      m.jump(before.get(el) - el.getBoundingClientRect().top + m.value);
      m.to(0);
    });
    b.focus({ preventScroll: true }); // 要素を動かすとフォーカスが外れる端末があるので付け直す
    // 押した行が画面の外へ出た時は、見える所までスクロールする
    item.scrollIntoView({ block: 'nearest', behavior: REDUCE_MOTION.matches ? 'auto' : 'smooth' });
    notify();
  }

  // ── ドラッグ ──
  function onPointerDown(e) {
    const handle = e.target.closest('[data-reorder-handle]');
    if (!handle || !listEl.contains(handle) || drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const item = handle.closest('[data-reorder-id]');
    if (!item || item.parentElement !== listEl) return;
    const items = itemsOf(listEl);
    if (items.length < 2) return;
    e.preventDefault();
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    items.forEach(el => mover(el).jump(0)); // ボタンで動かした直後の動きが残っていれば、元の位置に置いてから測る
    const rects = items.map(el => el.getBoundingClientRect());
    const from = items.indexOf(item);
    const scroller = scrollParent(listEl);
    drag = {
      pointerId: e.pointerId, handle, item, items, from, to: from,
      tops: rects.map(r => r.top), heights: rects.map(r => r.height),
      gap: Math.max(0, rects[1].top - rects[0].bottom),
      startY: e.clientY, y: e.clientY, scroller, startScroll: scroller.scrollTop,
      movers: new Map(items.map(el => [el, mover(el)])),  // 行→動かす係
      targets: new Map(), history: [], raf: 0, settling: false,
    };
    item.classList.add('is-dragging');
    listEl.classList.add('is-reordering');
    drag.raf = requestAnimationFrame(autoScroll);
  }

  // 今の指の位置から、掴んだ行の位置とほかの行のよけ方を決める
  function update() {
    const d = drag;
    if (!d || d.settling) return;
    const raw = (d.y - d.startY) + (d.scroller.scrollTop - d.startScroll);
    const last = d.items.length - 1;
    const minDy = d.tops[0] - d.tops[d.from];
    const maxDy = (d.tops[last] + d.heights[last]) - (d.tops[d.from] + d.heights[d.from]);
    const clamped = Math.min(maxDy, Math.max(minDy, raw));
    const shown = raw < minDy ? minDy + rubberband(raw - minDy, d.heights[d.from]) : raw > maxDy ? maxDy + rubberband(raw - maxDy, d.heights[d.from]) : raw;
    d.movers.get(d.item).jump(shown);
    d.history.push({ t: performance.now(), v: shown });
    if (d.history.length > 12) d.history.shift();

    // 掴んだ行の真ん中が、ほかの行の真ん中を越えたら、その行はよける
    const center = d.tops[d.from] + d.heights[d.from] / 2 + clamped;
    let to = d.from;
    for (let j = 0; j < d.from; j++) if (center <= d.tops[j] + d.heights[j] / 2) { to = j; break; }
    for (let j = last; j > d.from; j--) if (center >= d.tops[j] + d.heights[j] / 2) { to = j; break; }
    d.to = to;
    const shift = d.heights[d.from] + d.gap;
    d.items.forEach((el, j) => {
      if (el === d.item) return;
      const target = (j >= to && j < d.from) ? shift : (j > d.from && j <= to) ? -shift : 0;
      if (d.targets.get(el) === target) return;
      d.targets.set(el, target);
      d.movers.get(el).to(target);
    });
  }

  function autoScroll() {
    const d = drag;
    if (!d || d.settling) return;
    const { top, bottom } = visibleBounds(d.scroller);
    let step = 0;
    if (d.y < top + EDGE) step = -Math.ceil((top + EDGE - d.y) / 4);
    else if (d.y > bottom - EDGE) step = Math.ceil((d.y - (bottom - EDGE)) / 4);
    if (step) {
      const before = d.scroller.scrollTop;
      d.scroller.scrollTop = before + Math.max(-14, Math.min(14, step));
      if (d.scroller.scrollTop !== before) update();
    }
    d.raf = requestAnimationFrame(autoScroll);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId || drag.settling) return;
    e.preventDefault();
    drag.y = e.clientY;
    update();
  }

  function finish(e) {
    const d = drag;
    if (!d || e.pointerId !== d.pointerId || d.settling) return;
    d.settling = true;
    cancelAnimationFrame(d.raf);
    try { d.handle.releasePointerCapture(d.pointerId); } catch (err) { /* noop */ }
    const { from, to, tops, heights } = d;
    // 落ち着き先: 掴んだ行が入る場所の、元の位置からの距離（途中でスクロールしても行の元の位置ごと動くので、そのまま使える）
    const dest = to < from ? tops[to] - tops[from] : to > from ? (tops[to] + heights[to]) - (tops[from] + heights[from]) : 0;
    const velocity = velocityFromHistory(d.history);
    d.item.classList.remove('is-dragging');
    d.item.classList.add('is-settling');
    d.movers.get(d.item).to(dest, {
      damping: 0.8, velocity,
      onComplete: () => commit(d),
    });
  }

  function commit(d) {
    d.movers.forEach(m => m.jump(0));
    d.item.classList.remove('is-settling');
    listEl.classList.remove('is-reordering');
    drag = null;
    if (d.to === d.from) return;
    const ref = d.items[d.to];
    if (d.to < d.from) listEl.insertBefore(d.item, ref);
    else listEl.insertBefore(d.item, ref.nextSibling);
    notify();
  }

  // ドラッグ中に画面が切り替わる・つまみが消えた時などは、その場で元に戻す
  function cancelDrag() {
    if (!drag) return;
    const d = drag;
    cancelAnimationFrame(d.raf);
    d.movers.forEach(m => m.jump(0));
    d.items.forEach(el => el.classList.remove('is-dragging', 'is-settling'));
    listEl.classList.remove('is-reordering');
    drag = null;
  }

  listEl.addEventListener('click', onClick);
  listEl.addEventListener('pointerdown', onPointerDown);
  listEl.addEventListener('pointermove', onPointerMove);
  listEl.addEventListener('pointerup', finish);
  listEl.addEventListener('pointercancel', finish);
  // つまみの上で長押しした時に、文字選択や画像の保存メニューが出ないようにする
  const noMenu = e => { if (e.target.closest('[data-reorder-handle]')) e.preventDefault(); };
  listEl.addEventListener('contextmenu', noMenu);

  return {
    destroy() {
      cancelDrag();
      listEl.removeEventListener('click', onClick);
      listEl.removeEventListener('pointerdown', onPointerDown);
      listEl.removeEventListener('pointermove', onPointerMove);
      listEl.removeEventListener('pointerup', finish);
      listEl.removeEventListener('pointercancel', finish);
      listEl.removeEventListener('contextmenu', noMenu);
    },
  };
}
