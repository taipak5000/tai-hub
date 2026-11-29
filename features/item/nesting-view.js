/* ================================================================
   nesting-view.js — 巣づくり工房の週替わり（#/item/nesting）

   巣づくり工房の品（大きい設置アイテム・小さい設置アイテムの「巣づくり工房」）を、
   常設・週ごと（13週で一巡）に分けて並べ、今が第何週か・次の入れ替わりまでを出す。
   週替わりの表は data/nesting-rotation.js（出典: Sky Planner）。
   所持の切り替えはカテゴリ画面と同じ getCategoryState()/saveCategoryState() に書く。
   ================================================================ */

import {
  getCategoryState, saveCategoryState, recordItemAcquire, removeItemAcquireRecord,
} from '../../js/state.js';
import { CURRENT_LANG, trItem, escapeHtml } from '../../js/i18n.js';
import { NESTING_PERMANENT, NESTING_ROTATIONS } from './data/nesting-rotation.js';
import { nestingWeekAt, nestingWeekStart as weekStartReal } from './nesting-week.js';
import { injectCategoryViewStyles } from './category-view.js';
import { checkAndUnlockTitles } from './titles-panel.js';
import { appendItemFooter } from './item-footer.js';

const CATS = ['large_placeable', 'small_placeable'];
const WORKSHOP_EVENT = '巣づくり工房';
const STYLE_ID = 'nesting-view-styles';

let containerEl = null;
let mountToken = 0;
let itemsByCat = new Map();   // catKey -> ITEMS[]
let itemById = new Map();     // `${cat}:${id}` -> item
let states = {};
let tickTimer = null;
let clickHandler = null;
let keyHandler = null;

/* ── 表示用の書式 ── */
function fmtDate(d, withTime = true) {
  const en = CURRENT_LANG === 'en';
  const wd = (en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['日', '月', '火', '水', '木', '金', '土'])[d.getDay()];
  const time = withTime ? ` ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
  return `${d.getMonth() + 1}/${d.getDate()}(${wd})${time}`;
}
function fmtLeft(ms) {
  const en = CURRENT_LANG === 'en';
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
  if (en) return d > 0 ? `${d}d ${h}h` : `${h}h ${mi}m`;
  return d > 0 ? `${d}日 ${h}時間` : `${h}時間 ${mi}分`;
}
function weekLabel(i) { return CURRENT_LANG === 'en' ? `Week ${i + 1}` : `第${i + 1}週`; }

const CUR = {
  c: { ja: 'キャンドル', en: 'Candles', icon: 'i-candle' },
  h: { ja: 'ハート', en: 'Hearts', icon: 'i-heart' },
  ac: { ja: '星のキャンドル', en: 'Ascended Candles', icon: 'i-star-candle' },
};
function priceOf(e) { const k = ['c', 'h', 'ac'].find(x => e[x] != null); return k ? { k, v: e[k] } : null; }
function priceHtml(e) {
  const p = priceOf(e);
  if (!p) return '';
  const c = CUR[p.k];
  return `<span class="nw-price nw-price-${p.k}" title="${escapeHtml(CURRENT_LANG === 'en' ? c.en : c.ja)}"><svg class="inline-icon" width="11" height="11" aria-hidden="true"><use href="#${c.icon}"/></svg>${p.v}</span>`;
}
/** 未所持の品の価格を通貨ごとに足す */
function remainHtml(list) {
  const en = CURRENT_LANG === 'en';
  const sum = { c: 0, h: 0, ac: 0 };
  list.forEach(e => { if (isOwned(e)) return; const p = priceOf(e); if (p) sum[p.k] += p.v; });
  const parts = ['c', 'ac', 'h'].filter(k => sum[k] > 0).map(k => `${en ? CUR[k].en : CUR[k].ja} ${sum[k]}`);
  if (parts.length) return `${en ? 'Left: ' : '残り '}${parts.join(' ・ ')}`;
  return list.length && list.every(isOwned) ? (en ? 'All owned' : 'すべて所持') : '';
}

/* ── 所持状態 ── */
function st(cat) { return states[cat] || (states[cat] = getCategoryState(cat)); }
function isOwned(e) { return !!st(e.cat).owned[e.id]; }
function itemOf(e) { return itemById.get(`${e.cat}:${e.id}`); }

async function loadItems() {
  if (itemsByCat.size) return;
  const lists = await Promise.all(CATS.map(c => import(`./data/items/${c}.js`).then(m => m.ITEMS || [])));
  CATS.forEach((c, i) => {
    itemsByCat.set(c, lists[i]);
    lists[i].forEach(it => itemById.set(`${c}:${it.id}`, it));
  });
}

/* ================================================================
   mount / unmount
   ================================================================ */
export async function mount(container) {
  const myToken = ++mountToken;
  injectCategoryViewStyles();
  injectStyles();
  container.innerHTML = '<div class="rt-loading"><div class="rt-spinner"></div></div>';
  try { await loadItems(); } catch (e) { console.error('[nesting] failed to load items', e); }
  if (myToken !== mountToken) return;

  containerEl = container;
  states = {};
  render();
  appendItemFooter(container, 'nesting');

  clickHandler = e => {
    const el = e.target.closest('[data-act="toggle-owned"]');
    if (!el || !containerEl || !containerEl.contains(el)) return;
    if (e.target.closest('a')) return;
    toggleOwned(el.dataset.cat, el.dataset.id);
  };
  keyHandler = e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest?.('[data-act="toggle-owned"]');
    if (el && el === e.target) { e.preventDefault(); toggleOwned(el.dataset.cat, el.dataset.id); }
  };
  container.addEventListener('click', clickHandler);
  container.addEventListener('keydown', keyHandler);

  // 残り時間は1分ごとに書き換え、週が変わったら全体を描き直す
  let lastK = nestingWeekAt().k;
  tickTimer = setInterval(() => {
    if (!containerEl) return;
    const w = nestingWeekAt();
    if (w.k !== lastK) { lastK = w.k; render(); appendItemFooter(containerEl, 'nesting'); return; }
    const left = containerEl.querySelector('#nwLeft');
    if (left) left.textContent = fmtLeft(w.end.getTime() + 1000 - Date.now());
  }, 60000);
}

export function unmount() {
  mountToken++;
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  if (containerEl) {
    if (clickHandler) containerEl.removeEventListener('click', clickHandler);
    if (keyHandler) containerEl.removeEventListener('keydown', keyHandler);
  }
  clickHandler = keyHandler = null;
  containerEl = null;
}

/* ================================================================
   描画
   ================================================================ */
function tileHtml(e) {
  const en = CURRENT_LANG === 'en';
  const item = itemOf(e);
  if (!item) return '';
  const owned = isOwned(e);
  const name = trItem(item);
  const wikiUrl = `https://www.google.com/search?q=${encodeURIComponent(name + '　Sky')}`;
  return `
    <div class="cv-item-tile nw-entry">
      <div class="cv-item-tile-frame ${owned ? 'is-owned' : ''}" data-act="toggle-owned" data-cat="${e.cat}" data-id="${e.id}" title="${escapeHtml(name)}" tabindex="0" role="button" aria-pressed="${owned}" aria-label="${escapeHtml(name)}${en ? ' (tap to toggle owned)' : '（押すと所持を切り替え）'}">
        <div class="cv-item-tile-img-wrap">
          <img src="${item.img || `images/${e.cat}/${e.id}.png`}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('cv-img-fallback')">
          <span class="cv-item-tile-fallback"><svg class="inline-icon" width="22" height="22"><use href="#i-building"/></svg></span>
        </div>
        <span class="cv-tile-owned-check"><svg class="inline-icon" width="11" height="11" style="stroke:currentColor;fill:none;stroke-width:2.2"><use href="#i-check"/></svg></span>
      </div>
      <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" class="cv-item-tile-name">${escapeHtml(name)}</a>
      ${priceHtml(e)}
    </div>`;
}

function groupHtml({ title, sub, list, isNow = false, id = '' }) {
  const owned = list.filter(isOwned).length;
  return `
    <section class="nw-group${isNow ? ' is-now' : ''}"${id ? ` id="${id}"` : ''}>
      <div class="nw-group-head">
        <div class="nw-group-title">${title}${isNow ? `<span class="nw-now-pill">${CURRENT_LANG === 'en' ? 'This week' : '今週'}</span>` : ''}</div>
        ${sub ? `<div class="nw-group-sub">${sub}</div>` : ''}
        <div class="nw-group-meta"><span class="nw-group-count">${owned}/${list.length}</span><span class="nw-group-remain">${remainHtml(list)}</span></div>
      </div>
      <div class="cv-item-grid nw-grid">${list.map(tileHtml).join('')}</div>
    </section>`;
}

function render() {
  if (!containerEl) return;
  const en = CURRENT_LANG === 'en';
  const now = nestingWeekAt();
  const n = NESTING_ROTATIONS.length;
  const thisWeek = NESTING_ROTATIONS[now.index];
  const nextIndex = (now.index + 1) % n;

  // 巣づくり工房の品のうち、どの週にも常設にも無いもの
  const listed = new Set([...NESTING_PERMANENT, ...NESTING_ROTATIONS.flat()].map(e => `${e.cat}:${e.id}`));
  const others = [];
  CATS.forEach(c => (itemsByCat.get(c) || []).forEach(it => {
    if (it.event === WORKSHOP_EVENT && !listed.has(`${c}:${it.id}`)) others.push({ cat: c, id: it.id });
  }));

  // 全体の所持数（同じ品が常設と週の両方に出る場合は1つと数える）
  const all = new Map();
  [...NESTING_PERMANENT, ...NESTING_ROTATIONS.flat(), ...others].forEach(e => all.set(`${e.cat}:${e.id}`, e));
  const allList = [...all.values()];
  const ownedAll = allList.filter(isOwned).length;
  const pct = allList.length ? Math.floor(ownedAll / allList.length * 100) : 0;

  // 週の一覧は今週から順に（来週・再来週…）
  const weeks = [];
  for (let off = 0; off < n; off++) {
    const i = (now.index + off) % n;
    const start = weekStartReal(now.k + off);
    const end = new Date(weekStartReal(now.k + off + 1).getTime() - 1000);
    weeks.push({ i, off, start, end });
  }
  const weekSub = w => (w.off === 0
    ? `${fmtDate(w.start)} 〜 ${fmtDate(w.end)}`
    : `${en ? 'Next: ' : '次は '}${fmtDate(w.start)} 〜 ${fmtDate(w.end)}${w.off === 1 ? (en ? ' (next week)' : '（来週）') : ''}`);

  containerEl.innerHTML = `
    <div class="item-view nesting-view">
      <div class="cv-wrap">
        <a href="#/item" class="back-link">${en ? '&larr; Back to Main Menu' : '&larr; 総合メニューへ戻る'}</a>
        <h1 class="item-large-title">${en ? 'Nesting Workshop Rotation' : '巣づくり工房の週替わり'}</h1>

        <div class="cv-header-card">
          <div class="cv-header-info">
            <div class="cv-header-icon"><svg class="inline-icon" width="24" height="24"><use href="#i-building"/></svg></div>
            <div>
              <div class="cv-header-name">${en ? 'Nesting Workshop' : '巣づくり工房'}</div>
              <div class="cv-header-count">${ownedAll} / ${allList.length} ${en ? 'owned' : '所持'}</div>
            </div>
          </div>
          <div class="cv-header-pct">${pct}%</div>
        </div>

        <div class="nw-now-card">
          <div class="nw-now-label">${en ? 'Now on sale' : 'いま並んでいるのは'}</div>
          <div class="nw-now-week">${weekLabel(now.index)}<span class="nw-now-of">${en ? ` of ${n}` : `（全${n}週）`}</span></div>
          <div class="nw-now-range">${fmtDate(now.start)} 〜 ${fmtDate(now.end)}</div>
          <div class="nw-now-left">${en ? 'Changes in ' : '入れ替わりまで あと'}<b id="nwLeft">${fmtLeft(now.end.getTime() + 1000 - Date.now())}</b>${en ? `, then ${weekLabel(nextIndex)}` : `（次は${weekLabel(nextIndex)}）`}</div>
          <a class="nw-now-jump" href="#nwThisWeek">${en ? `${thisWeek.length} items this week` : `今週の品 ${thisWeek.length}つを見る`}</a>
        </div>

        ${groupHtml({ title: weekLabel(now.index), sub: weekSub(weeks[0]), list: thisWeek, isNow: true, id: 'nwThisWeek' })}
        ${groupHtml({ title: en ? 'Always available' : '常設（いつでも買える）', list: NESTING_PERMANENT })}

        <p class="cv-sec-label nw-sec">${en ? 'Upcoming weeks' : 'これからの週'}</p>
        ${weeks.slice(1).map(w => groupHtml({ title: weekLabel(w.i), sub: weekSub(w), list: NESTING_ROTATIONS[w.i] })).join('')}

        ${others.length ? groupHtml({
          title: en ? 'Not in the current rotation' : '今の週替わりに無い品',
          sub: en ? 'Sold before the 2024 shop change, or given for free.' : '以前の工房（2024年の変更前）で売っていた品や、無料でもらえた品です。',
          list: others,
        }) : ''}

        <p class="nw-note">${en
          ? 'The workshop changes its props every Friday (Pacific time). The rotation follows <a href="https://sky-planner.com/shop/nesting" target="_blank" rel="noopener noreferrer">Sky Planner</a>; TGC sometimes changes the order, and props from more than one week may be on sale at once. Tap an item to mark it as owned.'
          : '工房の品は毎週金曜（太平洋時間の0時。日本時間では夏時間中16:00、それ以外は17:00）に入れ替わります。週の順は <a href="https://sky-planner.com/shop/nesting" target="_blank" rel="noopener noreferrer">Sky Planner</a> の表に合わせています。運営が順番を変えることや、2週分の品が同時に並ぶことがあります。品を押すと所持を切り替えられます。'}</p>
      </div>
    </div>`;

  const jump = containerEl.querySelector('.nw-now-jump');
  if (jump) jump.addEventListener('click', ev => {
    ev.preventDefault(); // ハッシュルーターなので #nwThisWeek には移動させず、スクロールだけする
    containerEl.querySelector('#nwThisWeek')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function toggleOwned(cat, id) {
  if (!containerEl) return;
  const s = st(cat);
  s.owned[id] = !s.owned[id];
  saveCategoryState(cat, s.owned, s.fav, itemsByCat.get(cat) || []);
  if (s.owned[id]) recordItemAcquire(cat, id); else removeItemAcquireRecord(id);
  try { checkAndUnlockTitles(); } catch (e) { /* 称号の判定に失敗しても所持の切り替えは続ける */ }
  // 同じ品が常設と週の両方に出ることがあるので、全部まとめて描き直す（スクロール位置は保つ）
  const y = window.scrollY;
  render();
  appendItemFooter(containerEl, 'nesting');
  window.scrollTo(0, y);
  const again = containerEl.querySelector(`[data-act="toggle-owned"][data-cat="${cat}"][data-id="${id}"]`);
  if (again && document.activeElement === document.body) again.focus({ preventScroll: true });
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = `
.nesting-view .nw-now-card {
  background: var(--card); border-radius: var(--r); padding: 18px 20px; margin-top: 12px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.07); display: flex; flex-direction: column; gap: 4px;
  border-left: 4px solid var(--orange);
}
.nesting-view .nw-now-label { font-size: 12px; font-weight: 600; letter-spacing: 0.04em; color: var(--text-2); }
.nesting-view .nw-now-week { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; color: var(--text); }
.nesting-view .nw-now-of { font-size: 13px; font-weight: 600; letter-spacing: 0.02em; color: var(--text-2); margin-left: 6px; }
.nesting-view .nw-now-range { font-size: 14px; color: var(--text); font-variant-numeric: tabular-nums; }
.nesting-view .nw-now-left { font-size: 13px; color: var(--text-2); }
.nesting-view .nw-now-left b { color: var(--text); font-variant-numeric: tabular-nums; }
.nesting-view .nw-now-jump { align-self: flex-start; margin-top: 6px; font-size: 13px; font-weight: 600; color: var(--blue); text-decoration: none; }

.nesting-view .nw-group {
  background: var(--card); border-radius: var(--r); padding: 14px 14px 16px; margin-top: 12px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.07); scroll-margin-top: 72px;
}
.nesting-view .nw-group.is-now { box-shadow: 0 0 0 2px var(--orange), 0 1px 4px rgba(0,0,0,0.07); }
.nesting-view .nw-group-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-bottom: 12px; }
.nesting-view .nw-group-title { font-size: 16px; font-weight: 700; color: var(--text); display: inline-flex; align-items: center; gap: 8px; }
.nesting-view .nw-now-pill {
  font-size: 11px; font-weight: 700; letter-spacing: 0.04em; color: #fff; background: var(--orange);
  padding: 2px 8px; border-radius: 999px;
}
.nesting-view .nw-group-sub { font-size: 12px; color: var(--text-2); font-variant-numeric: tabular-nums; flex-basis: 100%; }
.nesting-view .nw-group-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; color: var(--text-2); flex-basis: 100%; }
.nesting-view .nw-group-count { font-weight: 700; color: var(--text); font-variant-numeric: tabular-nums; }
.nesting-view .nw-sec { padding: 22px 4px 0; }

.nesting-view .nw-price {
  display: inline-flex; align-items: center; justify-content: center; gap: 3px;
  font-size: 12px; font-weight: 700; color: var(--text-2); font-variant-numeric: tabular-nums;
}
.nesting-view .nw-price .inline-icon { stroke: currentColor; }
.nesting-view .nw-note { font-size: 12px; line-height: 1.7; color: var(--text-2); margin: 18px 4px 8px; }
.nesting-view .nw-note a { color: var(--blue); }

@media (prefers-contrast: more) {
  .nesting-view .nw-now-card, .nesting-view .nw-group { border: 1px solid var(--text-2); }
}
`;
  document.head.appendChild(el);
}
