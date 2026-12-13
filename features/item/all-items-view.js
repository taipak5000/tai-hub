/* ================================================================
   all-items-view.js — 全アイテム一覧（全カテゴリをまとめて表示・選択）

   item/index.html の「全アイテムを一覧で見る・選択」（#allItemsView /
   openAllItemsView() / renderAllItems() 系一式）を、tai-hub の SPA
   アーキテクチャに合わせて移植したもの。エモート所持率管理のように、
   全カテゴリのアイテムを画像タイルで1画面に並べ、タップするだけで所持を
   一気に選択できる。ルートは #/item/all。

   見た目は category-view.js（カテゴリ別チェックリスト）と完全に揃えるため、
   ヘッダーカード・フィルターパネル・タイル・リストの各 cv-* クラスと
   スタイルをそのまま再利用する（category-view.js が export する
   injectCategoryViewStyles() で注入）。このファイル固有のスタイルは
   .av-* に限定している（カテゴリのボタン列・グループ見出し・一括ボタン・「絞り込みへ」ボタン・
   「さらに表示」ボタンのみ）。

   データ読み込みは search-modal.js / dashboard-view.js と同じ方式
   （12種のグリッドカテゴリの data/items/<key>.js を動的importして
   1つの配列へまとめる）をこのファイル内に持つ（他のビューのキャッシュに
   依存しない）。状態の読み書きは js/state.js の getCategoryState() /
   saveCategoryState() に委譲しており、category-view.js・search-modal.js と
   完全に同じ localStorage キー（gameItems_<catKey>）・形状に書き込む
   （＝ここでの変更は各カテゴリページ・アイテム検索・ダッシュボードに
   そのまま反映される）。表示モード（グリッド/リスト）・列数も
   category-view.js と同じ設定キーを共有する。

   全アイテム数が約1,200件あるため、先頭から AV_CHUNK 件ずつ描画し、
   「さらに表示」ボタンが近づいたら（IntersectionObserver）続きを追加する。

   ── 元実装(item/index.html)からの意図的な簡略化 ──────────────────
   アイテム検索モーダル(search-modal.js)と同じく、「現在開催中のみ」や
   恒常精霊のエリア/大精霊フィルターは含めていない（検索モーダル側で提供）。
   ================================================================ */

import {
  getCategoryState, saveCategoryState, isCountableItem,
  getViewMode, setViewMode as storeSetViewMode,
  getGridCols, setGridCols as storeSetGridCols,
  isWishItem, toggleWishItem,
  recordItemAcquire, removeItemAcquireRecord,
} from '../../js/state.js';
import { CURRENT_LANG, trEvent, trCat, trItem, escapeHtml, resetFilterPanel } from '../../js/i18n.js';
import { CATEGORY_REGISTRY } from './data/categories.js';
import { isSeasonLikeEvent } from './data/season-data.js';
import { enhanceEventSelect, eventSet } from './event-multi.js';
import { costFilterOptionsHtml, matchCostFilter } from './cost-currency-filter.js';
import { parseQuery, matchQuery, keywordSummary, chipsHtml, emptyHelpHtml, injectFilterKitStyles } from './filter-kit.js';
import { checkAndUnlockTitles } from './titles-panel.js';
import { appendItemFooter } from './item-footer.js';
import { injectCategoryViewStyles, showCatViewToast, EVENT_ORDER } from './category-view.js';
import { openItemDetail } from './item-detail-sheet.js';

// 12種のウェアラブルカテゴリのみが対象（section:'special' の楽譜は別形状のデータのため対象外）
const GRID_CATEGORIES = CATEGORY_REGISTRY.filter(c => c.section === 'grid');
const AV_CHUNK = 240;
const STYLE_ID = 'all-items-view-styles';

/* ── 全カテゴリのアイテムデータ（モジュール内キャッシュ） ───────────────── */
const itemsByCat = new Map(); // catKey -> ITEMS[]（所持トグル時にsaveCategoryStateへ渡す）
let allItemsCache = null;
let allItemsPromise = null;

function loadAllItemsOnce() {
  if (allItemsCache) return Promise.resolve(allItemsCache);
  if (allItemsPromise) return allItemsPromise;
  allItemsPromise = Promise.all(GRID_CATEGORIES.map(async cat => {
    try {
      const mod = await import(`./data/items/${cat.key}.js`);
      const items = Array.isArray(mod.ITEMS) ? mod.ITEMS : [];
      itemsByCat.set(cat.key, items);
      return items.map(item => ({ ...item, catKey: cat.key }));
    } catch (e) {
      console.error(`[all items] failed to load item data: ${cat.key}`, e);
      itemsByCat.set(cat.key, []);
      return [];
    }
  })).then(lists => {
    allItemsCache = lists.flat();
    allItemsPromise = null;
    return allItemsCache;
  }).catch(e => {
    allItemsPromise = null;
    throw e;
  });
  return allItemsPromise;
}

/* ── モジュール内状態（mount毎に更新される） ────────────────────────── */
let containerEl = null;
let mountToken = 0;
let viewMode = 'grid';
let gridCols = 'auto';
let avItems = [];        // 現在の絞り込み結果（並び替え済み）
let avRendered = 0;      // avItems のうち描画済みの件数
let avLastGroup = null;  // 直前に描画したグループ（カテゴリ／季節・日々）
let avGroupKind = null;  // 'cat' | 'event' | null（見出し無し）
let states = {};         // catKey -> { owned, fav }（描画のたびに読み直す）
let moreObserver = null;
let jumpObserver = null;
let listeners = [];      // [target, type, handler]（unmountで解除）

function st(catKey) { return states[catKey] || (states[catKey] = getCategoryState(catKey)); }
function catOf(catKey) { return GRID_CATEGORIES.find(c => c.key === catKey); }
function q(sel) { return containerEl.querySelector(sel); }

function catSearchText(catKey) { const c = catOf(catKey); return c ? `${c.name} ${c.nameEn}` : ''; }
function isDayLikeEvent(e) { return !isSeasonLikeEvent(e) && (e.includes('日々') || e === 'Skyアニバーサリー'); }

/* ================================================================
   mount / unmount
   ================================================================ */
export async function mount(container) {
  const myToken = ++mountToken;
  injectCategoryViewStyles();
  injectStyles();
  injectFilterKitStyles();
  container.innerHTML = '<div class="rt-loading"><div class="rt-spinner"></div></div>';

  try {
    await loadAllItemsOnce();
  } catch (e) {
    console.error('[all items] failed to load item data', e);
    if (myToken !== mountToken) return;
    container.innerHTML = `<div class="item-view"><div class="cv-wrap"><a href="#/item" class="back-link">${CURRENT_LANG === 'en' ? '&larr; Back to Main Menu' : '&larr; 総合メニューへ戻る'}</a><div class="cv-empty-message">${CURRENT_LANG === 'en' ? 'Failed to load item data. Please try again.' : 'アイテムデータの読み込みに失敗しました。もう一度お試しください。'}</div></div></div>`;
    return;
  }
  // 動的importの完了待ち中に別ルートへ遷移/unmountされていたら描画しない
  if (myToken !== mountToken) return;

  containerEl = container;
  viewMode = getViewMode() === 'list' ? 'list' : 'grid';
  gridCols = getGridCols();
  container.innerHTML = renderShell();
  appendItemFooter(container, 'all');
  buildEventOptions();
  wireControls();
  renderAll();
}

export function unmount() {
  mountToken++; // 進行中のmount()を無効化
  listeners.forEach(([target, type, handler]) => target.removeEventListener(type, handler));
  listeners = [];
  if (moreObserver) { moreObserver.disconnect(); moreObserver = null; }
  if (jumpObserver) { jumpObserver.disconnect(); jumpObserver = null; }
  containerEl = null;
  avItems = [];
  states = {};
}

function listen(target, type, handler) {
  target.addEventListener(type, handler);
  listeners.push([target, type, handler]);
}

/* ================================================================
   描画：外枠
   ================================================================ */
function renderShell() {
  const en = CURRENT_LANG === 'en';
  return `
    <div class="item-view">
      <div class="cv-wrap">
        <a href="#/item" class="back-link">${en ? '&larr; Back to Main Menu' : '&larr; 総合メニューへ戻る'}</a>

        <div class="cv-header-card">
          <div class="cv-header-info">
            <div class="cv-header-icon"><svg class="inline-icon" width="26" height="26"><use href="#i-grid"/></svg></div>
            <div>
              <div class="cv-header-name">${en ? 'All Items' : '全アイテム'}</div>
              <div class="cv-header-count" id="avHdrCount">-- / -- ${en ? 'owned' : '所持'}</div>
            </div>
          </div>
          <div class="cv-header-pct" id="avHdrPct">--%</div>
        </div>

        <!-- 🔎 2026-12-13: カテゴリ画面（category-view.js）と同じ形にそろえた。常に出すのは検索欄・カテゴリのボタン列・所持状態の切替だけで、
             季節・お気に入り・属性・並び替えは「詳しい絞り込み・並び替え」に畳む（閉じている間は効いている条件をチップで見せる）。
             カテゴリ・所持状態の値は隠した<select>（#avCat・#avOwned）に入れ、リセット・チップ・0件の時の提案と同じ経路で読む。 -->
        <div class="cv-control-panel" id="avControlPanel">
          <div class="cv-control-row cv-search-row">
            <svg class="inline-icon cv-search-icon" width="16" height="16" aria-hidden="true"><use href="#i-search"/></svg>
            <input type="search" class="cv-select-box cv-search-input" id="avName" autocomplete="off" enterkeyhint="search" aria-label="${en ? 'Search by name, reading, season, or category' : 'アイテム名・よみがな・季節・カテゴリで絞り込み'}" placeholder="${en ? 'Name, season, category, or keyword' : '名前・よみ・季節・カテゴリ（例: ケープ 未所持）'}">
          </div>
          <p class="ifk-hint" id="avKwHint" hidden></p>
          <div class="av-cat-chips" id="avCatChips" role="group" aria-label="${en ? 'Category' : 'カテゴリ'}">
            ${[{ key: 'all', name: 'すべて', nameEn: 'All' }, ...GRID_CATEGORIES].map(c => `<button type="button" class="av-cat-chip" data-act="set-cat" data-v="${c.key}" aria-pressed="${c.key === 'all'}"><span>${escapeHtml(en ? c.nameEn : c.name)}</span><span class="ifk-seg-n" data-cat-n="${c.key}"></span></button>`).join('')}
          </div>
          <div class="cv-status-seg" role="group" aria-label="${en ? 'Ownership' : '所持状態'}">
            <button type="button" class="cv-status-seg-btn" data-act="set-owned" data-v="all" aria-pressed="true"><span>${en ? 'All' : 'すべて'}</span><span class="ifk-seg-n" data-seg-n="all"></span></button>
            <button type="button" class="cv-status-seg-btn" data-act="set-owned" data-v="notOwned" aria-pressed="false"><span>${en ? 'Not owned' : '未所持'}</span><span class="ifk-seg-n" data-seg-n="notOwned"></span></button>
            <button type="button" class="cv-status-seg-btn" data-act="set-owned" data-v="owned" aria-pressed="false"><span>${en ? 'Owned' : '所持'}</span><span class="ifk-seg-n" data-seg-n="owned"></span></button>
          </div>
          <select class="cv-select-box" id="avCat" hidden aria-hidden="true" tabindex="-1">
            <option value="all">${en ? 'All Categories' : 'すべてのカテゴリ'}</option>
            ${GRID_CATEGORIES.map(c => `<option value="${c.key}">${escapeHtml(en ? c.nameEn : c.name)}</option>`).join('')}
          </select>
          <select class="cv-select-box" id="avOwned" hidden aria-hidden="true" tabindex="-1">
            <option value="all">${en ? 'All ownership states' : 'すべての所持状態'}</option>
            <option value="owned">${en ? 'Owned' : '所持'}</option>
            <option value="notOwned">${en ? 'Not owned' : '未所持'}</option>
          </select>
          <button type="button" class="cv-more-btn" id="avAdvToggle" data-act="toggle-advanced" aria-expanded="false" aria-controls="avAdvRow">
            <svg class="inline-icon" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
            <span>${en ? 'More filters &amp; sort' : '詳しい絞り込み・並び替え'}</span>
            <span class="cv-more-badge" id="avAdvBadge" hidden></span>
            <svg class="inline-icon cv-more-chev" width="12" height="12" aria-hidden="true"><use href="#i-chevron-right"/></svg>
          </button>
          <div class="ifk-chips" id="avChips" aria-label="${en ? 'Active filters' : '使っている条件'}" hidden></div>
          <div class="cv-more-body" id="avAdvRow" hidden>
            <div class="cv-control-row">
              <span class="cv-control-label">${en ? 'Season' : '季節・イベント'}</span>
              <select class="cv-select-box" id="avEvent">
                <option value="all">${en ? 'All Seasons/Events' : 'すべての季節・イベント'}</option>
              </select>
            </div>
            <div class="cv-control-row">
              <span class="cv-control-label">${en ? 'Favorites' : 'お気に入り'}</span>
              <select class="cv-select-box" id="avFav">
                <option value="all">${en ? 'All favorites' : 'すべてのお気に入り'}</option>
                <option value="fav">${en ? 'Favorites only' : 'お気に入り指定のみ'}</option>
              </select>
            </div>
            <div class="cv-control-row">
              <span class="cv-control-label">${en ? 'Attributes' : '属性・条件'}</span>
              <select class="cv-select-box" id="avCostType">
                ${costFilterOptionsHtml({ allLabel: en ? 'All (Free/Paid)' : 'すべて（無課金・課金）', freeLabel: en ? 'Free Only' : '無課金のみ', premiumLabel: en ? 'Paid Only' : '課金のみ' })}
              </select>
              <select class="cv-select-box" id="avReprint">
                <option value="all">${en ? 'All (Reprint)' : 'すべて（復刻）'}</option>
                <option value="reprint">${en ? 'Reprintable Only' : '復刻ありのみ'}</option>
                <option value="noReprint">${en ? 'No-Reprint Only' : '復刻なしのみ'}</option>
              </select>
              <select class="cv-select-box" id="avDye">
                <option value="all">${en ? 'All (Dye)' : 'すべて（染色）'}</option>
                <option value="dye">${en ? 'Dyeable Only' : '染色可のみ'}</option>
                <option value="noDye">${en ? 'Not Dyeable Only' : '染色不可のみ'}</option>
              </select>
            </div>
            <div class="cv-control-row">
              <span class="cv-control-label">${en ? 'Sort' : '並び替え'}</span>
              <select class="cv-select-box" id="avSort">
                <option value="default">${en ? 'Sort: Default (by Category)' : '並び替え：標準（カテゴリ別）'}</option>
                <option value="name">${en ? 'Sort: Name (A-Z)' : '並び替え：名前順'}</option>
                <option value="eventOrder">${en ? 'Sort: Season/Day Order' : '並び替え：季節・日々順'}</option>
                <option value="notOwnedFirst">${en ? 'Sort: Not Owned First' : '並び替え：未所持を先に'}</option>
                <option value="ownedFirst">${en ? 'Sort: Owned First' : '並び替え：所持済みを先に'}</option>
              </select>
            </div>
          </div>
          <div class="cv-control-row cv-control-reset-row" id="avResetRow" hidden>
            <button type="button" class="cv-control-reset-btn" data-act="reset">
              <svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg> <span>${en ? 'Clear All Filters' : 'フィルターを全てクリア'}</span>
            </button>
          </div>
        </div>

        <button type="button" class="feature-btn av-bulk-btn" id="avBulkBtn" data-act="bulk" style="display:none;">
          <span class="feature-icon icon-chip" style="width:32px; height:32px;"><svg class="inline-icon" width="25" height="25"><use href="#i-check"/></svg></span>
          <span><span class="feature-label" id="avBulkLabel"></span></span>
        </button>

        <div class="cv-list-header-row">
          <p class="cv-sec-label" id="avCountLabel"></p>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <select class="cv-grid-cols-select" id="avColsSelect" title="${en ? 'Grid columns' : 'グリッドの列数'}" aria-label="${en ? 'Grid columns' : 'グリッドの列数'}">
              <option value="auto">${en ? 'Columns: Auto' : '列数: 自動'}</option>
              <option value="2">${en ? '2 columns' : '2列'}</option>
              <option value="3">${en ? '3 columns' : '3列'}</option>
              <option value="4">${en ? '4 columns' : '4列'}</option>
              <option value="5">${en ? '5 columns' : '5列'}</option>
              <option value="6">${en ? '6 columns' : '6列'}</option>
            </select>
            <div class="cv-view-toggle" role="group" aria-label="${en ? 'View mode' : '表示切替'}">
              <button type="button" class="cv-view-toggle-btn" id="avViewGrid" data-act="view-grid" aria-pressed="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
                <span>${en ? 'Grid' : 'グリッド'}</span>
              </button>
              <button type="button" class="cv-view-toggle-btn" id="avViewList" data-act="view-list" aria-pressed="false">
                <svg class="inline-icon" width="14" height="14"><use href="#i-menu"/></svg>
                <span>${en ? 'List' : 'リスト'}</span>
              </button>
            </div>
          </div>
        </div>
        <div class="cv-item-grid" id="avList"></div>
        <button type="button" class="av-more-btn" id="avMoreBtn" data-act="more" style="display:none;"></button>
        <!-- 下へ進んで絞り込み欄が見えなくなったら出す。押すと絞り込み欄へ戻って検索欄にカーソルを置く -->
        <button type="button" class="av-jump-btn" id="avJumpBtn" data-act="jump-search" hidden aria-label="${en ? 'Back to search and filters' : '検索・絞り込みへ戻る'}">
          <svg class="inline-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg><span>${en ? 'Filters' : '絞り込みへ'}</span>
        </button>
      </div>
    </div>`;
}

/* 季節・イベント絞り込みセレクトを構築（「○○の季節」「○○の日々」という命名規則で
   optgroup 分け。search-modal.js の buildEventOptions と同一ロジック） */
function buildEventOptions() {
  const select = q('#avEvent');
  if (!select || !allItemsCache) return;
  const en = CURRENT_LANG === 'en';
  const events = [...new Set(allItemsCache.map(it => it.event))].sort((a, b) => {
    const ia = EVENT_ORDER.indexOf(a), ib = EVENT_ORDER.indexOf(b);
    if (ia === -1 && ib === -1) return 0;
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
  const seasonEvents = events.filter(isSeasonLikeEvent);
  const dayEvents = events.filter(isDayLikeEvent);
  const otherEvents = events.filter(e => !isSeasonLikeEvent(e) && !isDayLikeEvent(e));
  const opts = list => list.map(ev => `<option value="${escapeHtml(ev)}">${escapeHtml(trEvent(ev))}</option>`).join('');
  select.innerHTML = `<option value="all">${en ? 'All Seasons/Events' : 'すべての季節・イベント'}</option>`
    + (seasonEvents.length ? `<optgroup label="${en ? 'Seasons' : '季節'}">${opts(seasonEvents)}</optgroup>` : '')
    + (dayEvents.length ? `<optgroup label="${en ? 'Days' : '日々'}">${opts(dayEvents)}</optgroup>` : '')
    + (otherEvents.length ? `<optgroup label="${en ? 'Other' : 'その他'}">${opts(otherEvents)}</optgroup>` : '');
  enhanceEventSelect(select); // 🗂️ 複数選べる欄に差し替える（features/item/event-multi.js）
}

/* ================================================================
   イベント配線（コンテナへの委譲。画面遷移で DOM ごと破棄されるため
   window.* への公開は不要）
   ================================================================ */
function wireControls() {
  listen(containerEl, 'input', e => { if (e.target.id === 'avName') renderAll(); });
  listen(containerEl, 'change', e => {
    const id = e.target.id;
    if (id === 'avColsSelect') {
      gridCols = e.target.value;
      storeSetGridCols(gridCols);
      applyViewUi();
    } else if (['avEvent', 'avCat', 'avOwned', 'avFav', 'avCostType', 'avReprint', 'avDye', 'avSort'].includes(id)) {
      renderAll();
    }
  });
  listen(containerEl, 'click', onClick);
  listen(containerEl, 'click', e => {
    const btn = e.target.closest('[data-ifk-chip]');
    if (btn && containerEl.contains(btn)) removeAvCond(btn.dataset.ifkChip);
  });
  listen(containerEl, 'keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const actEl = e.target.closest?.('[data-act="toggle-owned"]');
    if (actEl && actEl === e.target) { e.preventDefault(); onClick(e); }
  });

  // 下へスクロールして「さらに表示」ボタンが近づいたら、続きを自動で描画する
  const moreBtn = q('#avMoreBtn');
  if (moreBtn && typeof IntersectionObserver !== 'undefined') {
    moreObserver = new IntersectionObserver(entries => {
      if (entries.some(en => en.isIntersecting) && avRendered < avItems.length) renderChunk();
    }, { rootMargin: '600px 0px' });
    moreObserver.observe(moreBtn);
  }

  // 絞り込み欄より下へ進んだら「絞り込みへ」ボタンを出す（1,200件を見ていく途中で条件を変えたい時に、先頭まで戻らなくていいように）
  const panel = q('#avControlPanel');
  const jumpBtn = q('#avJumpBtn');
  if (panel && jumpBtn && typeof IntersectionObserver !== 'undefined') {
    jumpObserver = new IntersectionObserver(entries => {
      const en = entries[entries.length - 1];
      jumpBtn.hidden = en.isIntersecting || en.boundingClientRect.top > 0;
    });
    jumpObserver.observe(panel);
  }
}

function jumpToFilters() {
  const panel = q('#avControlPanel');
  if (!panel) return;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const top = panel.getBoundingClientRect().top + window.scrollY - 12;
  window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
}

function onClick(e) {
  const actEl = e.target.closest('[data-act]');
  if (!actEl || !containerEl.contains(actEl)) return;
  const act = actEl.dataset.act;
  const entry = actEl.closest('.av-entry');

  if (act === 'toggle-owned') {
    if (e.target.closest('a')) return; // 名前リンク（検索）は通常どおり遷移させる
    if (entry) toggleOwned(entry.dataset.cat, entry.dataset.id, entry);
  } else if (act === 'toggle-fav') {
    if (entry) toggleFav(entry.dataset.cat, entry.dataset.id, actEl);
  } else if (act === 'toggle-wish') {
    if (entry) toggleWish(entry.dataset.cat, entry.dataset.id, actEl);
  } else if (act === 'detail') {
    // 名前を押すと詳細シート（検索はシートの中から）
    e.preventDefault();
    if (entry) openDetail(entry);
  } else if (act === 'view-grid') setView('grid');
  else if (act === 'view-list') setView('list');
  else if (act === 'more') renderChunk();
  else if (act === 'bulk') bulkOwnFiltered();
  else if (act === 'reset') resetFilterPanel('#avControlPanel', renderAll);
  else if (act === 'toggle-advanced') toggleAdvanced();
  else if (act === 'set-cat' || act === 'set-owned') {
    const sel = q(act === 'set-cat' ? '#avCat' : '#avOwned');
    if (sel && sel.value !== actEl.dataset.v) { sel.value = actEl.dataset.v; renderAll(); }
  } else if (act === 'jump-search') jumpToFilters();
}

// チップ（使っている条件）・0件の時の提案の「外す」ボタン
const AV_DEFAULTS = { avName: '', avCat: 'all', avOwned: 'all', avFav: 'all', avCostType: 'all', avReprint: 'all', avDye: 'all', avSort: 'default' };
function removeAvCond(key) {
  if (key === '__all') { resetFilterPanel('#avControlPanel', renderAll); return; }
  if (key === 'avEvent') {
    const sel = q('#avEvent');
    sel?._evm?.box.querySelectorAll('.evm-item input:checked').forEach(i => { i.checked = false; });
    if (sel) sel.value = 'all';
  } else if (key in AV_DEFAULTS && q('#' + key)) {
    q('#' + key).value = AV_DEFAULTS[key];
  }
  renderAll();
}

// 選んでいる<option>の文字（チップの文言）
function optText(id) {
  const el = q('#' + id);
  return el && el.selectedOptions[0] ? el.selectedOptions[0].textContent.replace(/（\d+）$|\s\(\d+\)$/, '').trim() : '';
}

// 使っている条件 [{ key, label }]。advOnly=true なら畳んだ「詳しい絞り込み・並び替え」の中のものだけ（チップ用）
function activeAvConds(f, advOnly) {
  const en = CURRENT_LANG === 'en';
  const out = [];
  if (!advOnly) {
    if (f.raw) out.push({ key: 'avName', label: en ? `Search "${f.raw}"` : `検索「${f.raw}」` });
    if (f.fCat !== 'all') out.push({ key: 'avCat', label: optText('avCat') });
    if (f.fOwned !== 'all') out.push({ key: 'avOwned', label: optText('avOwned') });
  }
  if (f.fEvents.size) {
    const span = q('#avEvent')?._evm?.box.querySelector('.evm-btn span');
    out.push({ key: 'avEvent', label: span ? span.textContent : (en ? 'Seasons' : '季節・イベント') });
  }
  if (f.fFav !== 'all') out.push({ key: 'avFav', label: en ? 'Favorites' : 'お気に入り' });
  if (f.fCost !== 'all') out.push({ key: 'avCostType', label: optText('avCostType') });
  if (f.fReprint !== 'all') out.push({ key: 'avReprint', label: optText('avReprint') });
  if (f.fDye !== 'all') out.push({ key: 'avDye', label: optText('avDye') });
  if (advOnly && f.fSort !== 'default') out.push({ key: 'avSort', label: optText('avSort') });
  return out;
}

// 絞り込みの見た目を今の値に合わせる: カテゴリのボタン列と所持状態の切替（どちらも押す前に件数が分かるように、
// ほかの条件はそのままで数える）、畳んだ欄に効いている条件の数とチップ、キーワードのヒント、クリアボタン
function syncAdvBadge(f = readAvState()) {
  const adv = activeAvConds(f, true);
  const badge = q('#avAdvBadge');
  if (badge) { badge.hidden = adv.length === 0; badge.textContent = String(adv.length); }
  const chips = q('#avChips');
  if (chips) {
    const show = adv.length > 0 && q('#avAdvRow').hidden;
    chips.hidden = !show;
    chips.innerHTML = show ? chipsHtml(adv) : '';
  }
  const hint = q('#avKwHint');
  if (hint) { const txt = keywordSummary(f.query); hint.hidden = !txt; hint.textContent = txt; }

  // 所持状態ごとの件数
  const base = allItemsCache.filter(item => passesAv(item, f, 'avOwned'));
  const ownedN = base.filter(item => st(item.catKey).owned[item.id]).length;
  const n = { all: base.length, owned: ownedN, notOwned: base.length - ownedN };
  containerEl.querySelectorAll('[data-act="set-owned"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === f.fOwned)));
  containerEl.querySelectorAll('[data-seg-n]').forEach(el => { el.textContent = String(n[el.dataset.segN] ?? ''); });

  // カテゴリごとの件数（0件のカテゴリは薄く）
  const byCat = { all: 0 };
  allItemsCache.forEach(item => {
    if (!passesAv(item, f, 'avCat')) return;
    byCat.all++;
    byCat[item.catKey] = (byCat[item.catKey] || 0) + 1;
  });
  containerEl.querySelectorAll('[data-act="set-cat"]').forEach(b => {
    const on = b.dataset.v === f.fCat;
    b.setAttribute('aria-pressed', String(on));
    const c = byCat[b.dataset.v] || 0;
    b.classList.toggle('is-zero', c === 0 && !on);
    const nEl = b.querySelector('[data-cat-n]');
    if (nEl) nEl.textContent = String(c);
  });

  const resetRow = q('#avResetRow');
  if (resetRow) resetRow.hidden = !(f.raw || f.fCat !== 'all' || f.fOwned !== 'all' || adv.length > 0);
}

function toggleAdvanced() {
  const row = q('#avAdvRow');
  const open = row.hidden;
  row.hidden = !open;
  q('#avAdvToggle').setAttribute('aria-expanded', String(open));
  syncAdvBadge(); // 閉じたらチップを出し、開いたら隠す
}

/* ================================================================
   絞り込み・並び替え
   ================================================================ */
// 並び替えに応じて見出し(グループ)を付ける。標準=カテゴリ別、季節・日々順=季節/日々別。それ以外は見出し無し
function groupKindNow() {
  const sort = q('#avSort').value;
  if (sort === 'default' && q('#avCat').value === 'all') return 'cat';
  if (sort === 'eventOrder') return 'event';
  return null;
}
function groupKey(item) { return avGroupKind === 'cat' ? item.catKey : item.event; }
function groupLabel(item) {
  if (avGroupKind === 'cat') {
    const c = catOf(item.catKey);
    return c ? escapeHtml(CURRENT_LANG === 'en' ? c.nameEn : c.name) : escapeHtml(item.catKey);
  }
  return escapeHtml(trEvent(item.event));
}

function readAvState() {
  const v = id => q('#' + id).value;
  const raw = v('avName').trim();
  return {
    raw, query: parseQuery(raw),
    fEvents: eventSet(q('#avEvent')), // 空＝すべて（複数選択）
    fCat: v('avCat'), fOwned: v('avOwned'), fFav: v('avFav'),
    fCost: v('avCostType'), fReprint: v('avReprint'), fDye: v('avDye'), fSort: v('avSort'),
  };
}

// item が条件に当てはまるか。skip に欄のidを渡すと、その条件だけ見ない（件数・0件の時の提案用）
function passesAv(item, f, skip = '') {
  const s = st(item.catKey);
  const isOwned = !!s.owned[item.id];
  if (skip !== 'avName' && !f.query.empty && !matchQuery(f.query, item, {
    owned: isOwned, fav: !!s.fav[item.id], get wish() { return isWishItem(item.catKey, item.id); }, eventLabel: trEvent(item.event),
    extra: catSearchText(item.catKey), // カテゴリ名でも探せるように（「ケープ」「Cape」）
  })) return false;
  if (skip !== 'avEvent' && f.fEvents.size && !f.fEvents.has(item.event)) return false;
  if (skip !== 'avCat' && f.fCat !== 'all' && item.catKey !== f.fCat) return false;
  if (skip !== 'avOwned') {
    if (f.fOwned === 'owned' && !isOwned) return false;
    if (f.fOwned === 'notOwned' && isOwned) return false;
  }
  if (skip !== 'avFav' && f.fFav === 'fav' && !s.fav[item.id]) return false;
  if (skip !== 'avCostType' && !matchCostFilter(item, f.fCost, renderAll)) return false;
  if (skip !== 'avReprint') {
    if (f.fReprint === 'reprint' && item.noReprint) return false;
    if (f.fReprint === 'noReprint' && !item.noReprint) return false;
  }
  if (skip !== 'avDye') {
    if (f.fDye === 'dye' && !item.dye) return false;
    if (f.fDye === 'noDye' && item.dye) return false;
  }
  return true;
}

function getFiltered(f = readAvState()) {
  return sortItems(allItemsCache.filter(item => passesAv(item, f)), f.fSort);
}

function sortItems(items, mode) {
  const en = CURRENT_LANG === 'en';
  if (mode === 'name') {
    return [...items].sort((a, b) => trItem(a).localeCompare(trItem(b), en ? 'en' : 'ja'));
  }
  if (mode === 'eventOrder') {
    const sorted = [...items].sort((a, b) => {
      const ia = EVENT_ORDER.indexOf(a.event), ib = EVENT_ORDER.indexOf(b.event);
      return (ia === -1 ? EVENT_ORDER.length : ia) - (ib === -1 ? EVENT_ORDER.length : ib);
    });
    // EVENT_ORDER に載っていない季節・日々は並び順が同値になり散らばるため、同じ名前を1か所に寄せて見出しの重複を防ぐ
    const byEvent = new Map();
    sorted.forEach(it => { if (!byEvent.has(it.event)) byEvent.set(it.event, []); byEvent.get(it.event).push(it); });
    return [...byEvent.values()].flat();
  }
  if (mode === 'notOwnedFirst' || mode === 'ownedFirst') {
    const sign = mode === 'notOwnedFirst' ? 1 : -1;
    return [...items].sort((a, b) => {
      const oa = st(a.catKey).owned[a.id] ? 1 : 0;
      const ob = st(b.catKey).owned[b.id] ? 1 : 0;
      return (oa - ob) * sign;
    });
  }
  return items; // 'default'（カタログ順＝カテゴリ順のまま）
}

/* ================================================================
   描画：タイル／リスト行／見出し
   ================================================================ */
const ICON_STAR = filled => `<svg class="inline-icon" width="14" height="14" style="stroke:currentColor;fill:${filled ? 'currentColor' : 'none'};stroke-width:1.6"><use href="#i-star"/></svg>`;

function tileHtml(item) {
  const en = CURRENT_LANG === 'en';
  const s = st(item.catKey);
  const isOwned = !!s.owned[item.id], isFav = !!s.fav[item.id], isWish = isWishItem(item.catKey, item.id);
  const name = trItem(item);
  const wikiUrl = `https://www.google.com/search?q=${encodeURIComponent(name + '　Sky')}`;
  const tip = [
    name, trEvent(item.event),
    item.cost === 'premium' ? (en ? 'Paid' : '課金') : (en ? 'Free' : '無課金'),
    en ? `Dye ${item.dye ? 'Yes' : 'No'}` : `染色${item.dye ? 'あり' : 'なし'}`,
    item.noReprint ? (en ? 'No Re-release' : '復刻なし') : '',
  ].filter(Boolean).join(' ／ ');
  return `
    <div class="cv-item-tile av-entry" data-cat="${item.catKey}" data-id="${item.id}">
      <div class="cv-item-tile-frame ${isOwned ? 'is-owned' : ''}" data-act="toggle-owned" title="${escapeHtml(tip)}" tabindex="0" role="button" aria-pressed="${isOwned}">
        ${item.cost === 'premium' ? '<span class="cv-tile-cost-dot" aria-hidden="true"></span>' : ''}
        ${item.noReprint ? '<span class="cv-tile-nr-badge">NR</span>' : ''}
        <button type="button" class="cv-tile-fav-btn ${isFav ? 'is-fav' : ''}" data-act="toggle-fav" aria-label="${en ? 'Favorite' : 'お気に入り'}">${ICON_STAR(isFav)}</button>
        <button type="button" class="cv-tile-wish-btn ${isWish ? 'is-wish' : ''}" data-act="toggle-wish" aria-label="${en ? 'Wishlist' : 'ウィッシュリスト'}" title="${en ? 'Add to wishlist' : 'ウィッシュリストに追加'}"><svg class="inline-icon" width="13" height="13" style="stroke:currentColor;fill:none;stroke-width:1.8"><use href="#i-cart"/></svg></button>
        <div class="cv-item-tile-img-wrap">
          <img src="${item.img || ''}" alt="${escapeHtml(name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('cv-img-fallback')">
          <span class="cv-item-tile-fallback"><svg class="inline-icon" width="22" height="22"><use href="#i-wing"/></svg></span>
        </div>
        <span class="cv-tile-owned-check"><svg class="inline-icon" width="11" height="11" style="stroke:currentColor;fill:none;stroke-width:2.2"><use href="#i-check"/></svg></span>
      </div>
      <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" class="cv-item-tile-name" data-act="detail">${escapeHtml(name)}</a>
    </div>`;
}

function rowHtml(item) {
  const en = CURRENT_LANG === 'en';
  const cat = catOf(item.catKey);
  if (!cat) return '';
  const s = st(item.catKey);
  const isOwned = !!s.owned[item.id], isFav = !!s.fav[item.id], isWish = isWishItem(item.catKey, item.id);
  const name = trItem(item);
  const wikiUrl = `https://www.google.com/search?q=${encodeURIComponent(name + '　Sky')}`;
  return `
    <div class="cv-item-card av-entry ${isOwned ? 'is-owned' : ''}" data-cat="${item.catKey}" data-id="${item.id}">
      <div class="cv-item-left" data-act="toggle-owned" tabindex="0" role="button" aria-pressed="${isOwned}">
        <div class="cv-item-thumb">
          <img src="${item.img || ''}" alt="${escapeHtml(name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('cv-img-fallback')">
          <span class="cv-item-thumb-fallback"><svg class="inline-icon" width="18" height="18"><use href="#i-wing"/></svg></span>
          <span class="cv-item-thumb-check"><svg class="inline-icon" width="10" height="10" style="stroke:currentColor;fill:none;stroke-width:2.2"><use href="#i-check"/></svg></span>
        </div>
        <div class="cv-item-details">
          <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" class="cv-item-name-link" data-act="detail">${escapeHtml(name)}</a>
          <div class="cv-item-meta-row">
            <span class="cv-badge">${escapeHtml(en ? cat.nameEn : cat.name)}</span>
            <span class="cv-badge">${escapeHtml(trEvent(item.event))}</span>
            <span class="cv-badge ${item.cost === 'premium' ? 'cv-badge-premium' : 'cv-badge-free'}">${item.cost === 'premium' ? (en ? 'Paid' : '課金') : (en ? 'Free' : '無課金')}</span>
            ${item.noReprint ? `<span class="cv-badge cv-badge-no-reprint">${en ? 'No Re-release' : '復刻なし'}</span>` : ''}
          </div>
        </div>
      </div>
      <button type="button" class="cv-fav-btn ${isFav ? 'is-fav' : ''}" data-act="toggle-fav" aria-label="${en ? 'Favorite' : 'お気に入り'}">${ICON_STAR(isFav).replace('width="14" height="14"', 'width="18" height="18"')}</button>
      <button type="button" class="cv-wish-btn ${isWish ? 'is-wish' : ''}" data-act="toggle-wish" aria-label="${en ? 'Wishlist' : 'ウィッシュリスト'}" title="${en ? 'Add to wishlist' : 'ウィッシュリストに追加'}">
        <svg class="inline-icon" width="16" height="16" style="stroke:currentColor;fill:none;stroke-width:1.8"><use href="#i-cart"/></svg>
      </button>
    </div>`;
}

function groupHeadHtml(item) {
  return `<div class="av-group-head" data-g="${escapeHtml(groupKey(item))}"><span class="av-group-name">${groupLabel(item)}</span><span class="av-group-count"></span></div>`;
}

/* 見出し・件数・全体の達成率を最新の所持状態に合わせて更新する（絞り込み結果全体を数え直す） */
function refreshCounts() {
  const en = CURRENT_LANG === 'en';
  const groups = {};
  let filteredOwned = 0;
  avItems.forEach(it => {
    const owned = !!st(it.catKey).owned[it.id];
    if (owned) filteredOwned++;
    if (avGroupKind) {
      const g = groupKey(it);
      const s = groups[g] || (groups[g] = { total: 0, owned: 0 });
      s.total++;
      if (owned) s.owned++;
    }
  });
  containerEl.querySelectorAll('#avList .av-group-head').forEach(h => {
    const s = groups[h.dataset.g];
    const el = h.querySelector('.av-group-count');
    if (s && el) el.textContent = `${s.owned} / ${s.total}`;
  });
  q('#avCountLabel').textContent = avItems.length > 0
    ? (en ? `${avItems.length} items (${filteredOwned} owned)` : `${avItems.length}件（所持 ${filteredOwned}件）`) : '';

  // 全体の達成率（ダッシュボードと同じく、全カテゴリが分母。That Sky Shop は集計から除く）
  const countable = allItemsCache.filter(isCountableItem);
  const total = countable.length;
  const ownedAll = countable.filter(it => !!st(it.catKey).owned[it.id]).length;
  q('#avHdrCount').textContent = en ? `${ownedAll} / ${total} owned` : `${ownedAll} / ${total} 所持`;
  q('#avHdrPct').textContent = total > 0 ? `${Math.round(ownedAll / total * 100)}%` : '--%';

  // 一括ボタンは「何かで絞り込んでいる時だけ」出す（絞り込み無しで全件を誤って所持済みにしないため）
  const notOwned = avItems.length - filteredOwned;
  const narrowed = avItems.length < allItemsCache.length;
  const bulkBtn = q('#avBulkBtn');
  if (narrowed && notOwned > 0) {
    bulkBtn.style.display = '';
    q('#avBulkLabel').textContent = en
      ? `Mark ${notOwned} filtered item(s) as owned` : `絞り込み結果の未所持${notOwned}件を所持済みにする`;
  } else {
    bulkBtn.style.display = 'none';
  }
}

function renderChunk() {
  if (!containerEl) return;
  const list = q('#avList');
  const end = Math.min(avItems.length, avRendered + AV_CHUNK);
  let html = '';
  for (let i = avRendered; i < end; i++) {
    const item = avItems[i];
    if (avGroupKind) {
      const g = groupKey(item);
      if (g !== avLastGroup) { avLastGroup = g; html += groupHeadHtml(item); }
    }
    html += viewMode === 'list' ? rowHtml(item) : tileHtml(item);
  }
  list.insertAdjacentHTML('beforeend', html);
  avRendered = end;
  refreshCounts();
  const more = q('#avMoreBtn');
  const remaining = avItems.length - avRendered;
  if (remaining > 0) {
    more.style.display = '';
    more.textContent = CURRENT_LANG === 'en' ? `Show more (${remaining} remaining)` : `さらに表示（残り${remaining}件）`;
  } else {
    more.style.display = 'none';
  }
}

/* 絞り込み・並び替え・表示切替のたびに、一覧を先頭から描き直す */
function renderAll() {
  if (!containerEl || !allItemsCache) return;
  states = {};
  const f = readAvState();
  syncAdvBadge(f);
  avGroupKind = groupKindNow();
  avItems = getFiltered(f);
  avRendered = 0;
  avLastGroup = null;
  applyViewUi();
  const list = q('#avList');
  if (avItems.length === 0) {
    // 0件: 条件を1つ外すと何件になるかを出す（押すとその条件だけ外す）
    const suggestions = activeAvConds(f, false)
      .map(c => ({ ...c, count: allItemsCache.filter(item => passesAv(item, f, c.key)).length }));
    list.innerHTML = emptyHelpHtml(CURRENT_LANG === 'en' ? 'No matching items found.' : '該当するアイテムが見つかりません。', suggestions);
    q('#avMoreBtn').style.display = 'none';
    refreshCounts();
    return;
  }
  list.innerHTML = '';
  renderChunk();
}

// スクロール位置と描画済みの範囲を保ったまま描き直す（所持・お気に入りで絞り込み中に項目が外れる場合）
function rerenderKeepingPosition() {
  const y = window.scrollY;
  const renderedCount = avRendered;
  renderAll();
  while (avRendered < renderedCount && avRendered < avItems.length) renderChunk();
  window.scrollTo(0, y);
}

/* ================================================================
   表示モード（グリッド／リスト）・グリッド列数
   ================================================================ */
function setView(mode) {
  if (mode !== 'grid' && mode !== 'list') return;
  viewMode = mode;
  storeSetViewMode(mode);
  renderAll();
}

function applyViewUi() {
  const list = q('#avList');
  list.classList.toggle('cv-item-grid', viewMode === 'grid');
  list.classList.toggle('cv-item-list', viewMode === 'list');
  list.style.gridTemplateColumns = (viewMode === 'grid' && gridCols !== 'auto') ? `repeat(${gridCols}, 1fr)` : '';
  const gridBtn = q('#avViewGrid'), listBtn = q('#avViewList');
  gridBtn.classList.toggle('active', viewMode === 'grid');
  gridBtn.setAttribute('aria-pressed', String(viewMode === 'grid'));
  listBtn.classList.toggle('active', viewMode === 'list');
  listBtn.setAttribute('aria-pressed', String(viewMode === 'list'));
  const sel = q('#avColsSelect');
  sel.style.display = viewMode === 'grid' ? '' : 'none';
  sel.value = gridCols;
}

/* ================================================================
   所持／お気に入り／ウィッシュリストのトグル
   ================================================================ */
function toggleOwned(catKey, id, entry) {
  const s = st(catKey);
  s.owned[id] = !s.owned[id];
  saveCategoryState(catKey, s.owned, s.fav, itemsByCat.get(catKey) || []);
  if (s.owned[id]) recordItemAcquire(catKey, id); else removeItemAcquireRecord(id);
  notifyTitlesCheck();

  // 「所持中のみ／未所持のみ」で絞り込み中は対象から外れるため描き直し、それ以外はその1件だけ更新する
  if (q('#avOwned').value !== 'all') { rerenderKeepingPosition(); return; }
  const owned = s.owned[id];
  const frame = entry.classList.contains('cv-item-card') ? entry : entry.querySelector('.cv-item-tile-frame');
  frame.classList.toggle('is-owned', owned);
  const toggleEl = entry.querySelector('[data-act="toggle-owned"]');
  if (toggleEl) toggleEl.setAttribute('aria-pressed', String(owned));
  // 所持済みになると自動でウィッシュリストから外れるため、ボタンの見た目も合わせる
  if (owned) entry.querySelectorAll('.cv-tile-wish-btn, .cv-wish-btn').forEach(b => b.classList.remove('is-wish'));
  refreshCounts();
}

function toggleFav(catKey, id, btn) {
  const s = st(catKey);
  s.fav[id] = !s.fav[id];
  saveCategoryState(catKey, s.owned, s.fav, itemsByCat.get(catKey) || []);
  if (q('#avFav').value !== 'all') { rerenderKeepingPosition(); return; }
  btn.classList.toggle('is-fav', s.fav[id]);
  const svg = btn.querySelector('svg');
  if (svg) svg.style.fill = s.fav[id] ? 'currentColor' : 'none';
}

function openDetail(entry) {
  const item = avItems.find(x => x.catKey === entry.dataset.cat && String(x.id) === entry.dataset.id);
  if (!item) return;
  openItemDetail({
    catKey: item.catKey, item, label: trItem(item), eventLabel: trEvent(item.event), imgSrc: item.img || '',
    onToggleOwned: () => toggleOwned(item.catKey, entry.dataset.id, entry),
    onChange: () => entry.querySelectorAll('.cv-tile-wish-btn, .cv-wish-btn').forEach(b => b.classList.toggle('is-wish', isWishItem(item.catKey, item.id))),
  });
}

function toggleWish(catKey, id, btn) {
  const en = CURRENT_LANG === 'en';
  const added = toggleWishItem(catKey, id);
  if (added === null) {
    showCatViewToast(en ? 'Owned items cannot be added to the wishlist' : '所持済みのアイテムはウィッシュリストに追加できません');
    return;
  }
  btn.classList.toggle('is-wish', added);
  showCatViewToast(added
    ? (en ? 'Added to your Wishlist Plan' : 'ほしいもの計画に追加しました')
    : (en ? 'Removed from your Wishlist Plan' : 'ほしいもの計画から外しました'));
}

/* 現在の絞り込み結果のうち未所持のものをまとめて所持済みにする（確認ダイアログあり） */
function bulkOwnFiltered() {
  const en = CURRENT_LANG === 'en';
  const targets = avItems.filter(item => !st(item.catKey).owned[item.id]);
  if (targets.length === 0) return;
  const msg = en ? `Mark ${targets.length} item(s) as owned?` : `${targets.length}件のアイテムを所持済みにします。よろしいですか？`;
  if (!window.confirm(msg)) return;

  const touched = new Set();
  targets.forEach(item => {
    st(item.catKey).owned[item.id] = true;
    recordItemAcquire(item.catKey, item.id);
    touched.add(item.catKey);
  });
  touched.forEach(catKey => {
    const s = st(catKey);
    saveCategoryState(catKey, s.owned, s.fav, itemsByCat.get(catKey) || []);
  });
  notifyTitlesCheck();
  renderAll();
  showCatViewToast(en ? `${targets.length} item(s) marked as owned` : `${targets.length}件を所持済みにしました`);
}

/* 所持状態の変更のたびに称号の新規解禁が無いか確認し、あればトースト通知する
   （category-view.js の notifyTitlesCheck() と同じ役割） */
function notifyTitlesCheck() {
  checkAndUnlockTitles().then(newlyEarned => {
    if (!newlyEarned || !newlyEarned.length) return;
    const msg = newlyEarned.length === 1
      ? (CURRENT_LANG === 'en' ? `Title unlocked: ${newlyEarned[0].nameEn}` : `称号解禁「${newlyEarned[0].name}」`)
      : (CURRENT_LANG === 'en' ? `${newlyEarned.length} titles unlocked!` : `称号を${newlyEarned.length}個解禁！`);
    showCatViewToast(msg);
  }).catch(e => console.error('[all items] title check failed', e));
}

/* ================================================================
   スコープ付きスタイル注入（初回mount時のみ。cv-* は category-view.js 側）
   ================================================================ */
function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
/* カテゴリのボタン列（スマホは横にすべらせる。幅に余裕があれば折り返す） */
.item-view .av-cat-chips {
  display: flex; gap: 6px; overflow-x: auto; margin: 0 -16px; padding: 2px 16px;
  scrollbar-width: none; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain;
}
.item-view .av-cat-chips::-webkit-scrollbar { display: none; }
@media (min-width: 720px) { .item-view .av-cat-chips { flex-wrap: wrap; overflow-x: visible; margin: 0; padding: 0; } }
.item-view .av-cat-chip {
  flex-shrink: 0; display: inline-flex; align-items: center; min-height: 32px; padding: 4px 12px;
  border: 0; border-radius: 999px; background: var(--bg); color: var(--text-2); cursor: pointer; font-family: inherit;
  font-size: 13px; font-weight: 600; letter-spacing: 0.02em; white-space: nowrap; transition: background 0.15s, color 0.15s;
}
.item-view .av-cat-chip[aria-pressed="true"] { background: var(--blue); color: #fff; }
.item-view .av-cat-chip.is-zero { opacity: 0.45; }
.item-view .av-cat-chip:active { transform: scale(0.96); }

/* 下へ進んだ時の「絞り込みへ」ボタン（ドックの上・右下） */
.item-view .av-jump-btn {
  position: fixed; right: 14px; bottom: calc(84px + env(safe-area-inset-bottom)); z-index: 900;
  display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px;
  border: 1px solid var(--sep); border-radius: 999px; background: var(--card); color: var(--blue);
  box-shadow: 0 2px 10px rgba(0,0,0,0.18); font-family: inherit; font-size: 13.5px; font-weight: 700; letter-spacing: 0.02em; cursor: pointer;
  animation: avJumpIn 0.2s ease;
}
.item-view .av-jump-btn[hidden] { display: none; }
.item-view .av-jump-btn .inline-icon { stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; }
.item-view .av-jump-btn:active { transform: scale(0.95); }
@keyframes avJumpIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (min-width: 1280px) { html.side-dash-on .item-view .av-jump-btn { right: calc(var(--side-right-w) + 14px); } }
@media (prefers-reduced-motion: reduce) {
  .item-view .av-cat-chip:active, .item-view .av-jump-btn:active { transform: none; }
  .item-view .av-jump-btn { animation: none; }
}
@media (prefers-contrast: more) {
  .item-view .av-cat-chip { outline: 1px solid var(--text-2); }
  .item-view .av-cat-chip.is-zero { opacity: 0.7; }
}

.item-view .av-bulk-btn { margin-top: 12px; margin-bottom: 0; }

.item-view .av-group-head {
  grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 14px 4px 2px; font-size: 13px; font-weight: 700; color: var(--text);
}
.item-view .cv-item-list > .av-group-head { padding: 14px 4px 2px; }
.item-view .av-group-name { min-width: 0; }
.item-view .av-group-count { font-size: 12px; font-weight: 600; color: var(--text-2); font-variant-numeric: tabular-nums; flex-shrink: 0; }

.item-view .av-more-btn {
  display: block; width: 100%; margin: 16px 0 4px; padding: 12px; border: 0; border-radius: var(--r);
  background: var(--card); box-shadow: 0 1px 3px rgba(0,0,0,0.08); font-size: 13px; font-weight: 700;
  color: var(--blue); cursor: pointer; font-family: inherit;
}
`;
  document.head.appendChild(style);
}
