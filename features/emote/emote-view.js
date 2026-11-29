/* ================================================================
   emote-view.js — エモート所持率管理（メイン画面）

   移植元: C:\Users\user\Downloads\skyツール\emote\index.html
   （ヘッダー達成率カード／案内人エモート達成率パネル／称号パネル／
   「1年前の今日」バナー／検索・絞り込みパネル／エモート一覧
   グリッド・リスト／入手履歴モーダル、旧実装の <body> 内マークアップと
   renderList()・getFilteredEmotes()・renderTitles() 等のJS一式）。

   状態の読み書きは js/state.js の nsKey() を経由する emote-state.js に
   委譲している（localStorageのキー名・データ形状は元実装と完全に同一。
   詳細は emote-state.js 冒頭のコメントを参照）。

   ── このtai-hub移植で意図的に省略した機能（元実装にはあったもの） ──
   1. 「Xで画像を共有」「カスタマイズして共有」は features/emote/emote-share.js
      に移植済み（html2canvasでDOM→画像化する、item/wingsの同種機能と
      同じ方式。詳細はemote-share.js冒頭コメント参照）。
   2. ホーム画面アイコンのカスタマイズ機能（iconCustomModal）。これは
      「エモート管理を単独PWAとして追加した場合の、そのアプリ自身の
      アイコン」を変える機能で、tai-hubでは複数ツールが1つのハブに
      同居しホーム画面アイコンもハブ単位になるため、そもそも概念が
      成立しない（chrome側の対象にもなり得ない）。
   3. モーダルのフォーカストラップ（trapPush/trapPop）。tai-hub の既存
      chrome モーダル（js/chrome/dash-modal.js・settings-modal.js）も
      同様に持っていない簡易実装のため、それに合わせて統一した
      （オーバーレイクリックでの閉じるのみ対応）。

   称号（TITLES）・入手履歴（acquireLog）・コンプリート率推移スナップショット
   （completionHistory_v1）・「1年前の今日」バナー・案内人エモート達成率パネル・
   絞り込み結果の一括所持・レベル単位の所持トグルは、いずれも元実装と同じ
   ロジック・同じ見た目のまま移植している。
   ================================================================ */

import { titlesSlotHtml, refreshTitleLinks } from '../../js/titles.js';
import { CURRENT_LANG, escapeHtml } from '../../js/i18n.js';
import { EMOTES } from './data/emotes.js';
import { TITLES } from './data/titles.js';
import {
  loadOwned, saveOwned, toggleLevel, toggleAllLevels, bulkOwnFiltered,
  loadAcquireLog, saveAcquireLog, loadTitles, removeEmoteAcquireRecord, buildLatestAcquireMap, isRecentlyAcquired,
  getStats, formatPctHtml, checkTitles,
  recordCompletionSnapshotIfNeeded, loadCompletionHistory,
  isOneYearAgoBannerDismissedToday, findOneYearAgoAcquisition, dismissOneYearAgoBanner,
  getViewMode, setViewMode, getGridCols, setGridCols,
} from './emote-state.js';
import * as Share from './emote-share.js';
import { EMOTE_SPIRIT_GUID } from './data/emote-spirit-map.js';

function t(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }
function tpl(str, vars) { return str.replace(/\{(\w+)\}/g, (_, k) => (vars && k in vars) ? vars[k] : ''); }
// TITLES要素（{name,nameEn}）から現在言語の表示名を返す（元実装のL({ja,en})相当）
function L(obj) { return CURRENT_LANG === 'en' ? (obj.nameEn || obj.name) : obj.name; }

const STYLE_ID = 'emote-view-styles';
let containerEl = null;

/* ================================================================
   共有スプライト（js/icon-sprite.js）に無いアイコンのインライン定義。
   他機能も並行編集中のため共有スプライト自体は変更せず、
   features/item/cost-view.js と同じ方針でページ内だけで完結させる
   （i-compass/i-map/i-lockは元サイトの同じsymbol定義のpath形状を
   そのままインライン化したもの＝見た目は完全に同一）。
   ================================================================ */
function compassIcon(size) {
  return `<svg class="inline-icon" width="${size}" height="${size}" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.094) translate(-12 -12)"><path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"/><path d="M14.5 9.5l-1.8 4.2-4.2 1.8 1.8-4.2Z"/></g></svg>`;
}
const ICON_LOCK = '<svg class="inline-icon" width="13" height="13" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.094) translate(-12 -12)"><path d="M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z"/><path d="M8 11V8a4 4 0 1 1 8 0v3"/></g></svg>';
const ICON_CHECK_OK = '<svg class="inline-icon ok" width="13" height="13"><use href="#i-check"/></svg>';
const ICON_SYNC = '<svg class="inline-icon" width="13" height="13"><use href="#i-sync"/></svg>';
// 「最近入手」バッジのアイコン（元実装も共有スプライトを使わない単体svgだったためそのまま）
const RECENT_ICON_LIST = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.5 6L20 12l-6.5 1.5L12 21l-1.5-6L4 12l6.5-1.5Z"/></svg>';
const RECENT_ICON_TILE = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.5 6L20 12l-6.5 1.5L12 21l-1.5-6L4 12l6.5-1.5Z"/></svg>';
const TILE_CHECK_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5L20 6.5"/></svg>';

/* ================================================================
   表示アクセサ（LANGに応じてどちらの表記を主表示にするか切り替える）
   ================================================================ */
function emoteName(e) { return CURRENT_LANG === 'en' ? e.nameEn : e.name; }
function emoteNameSecondary(e) { return CURRENT_LANG === 'en' ? e.name : e.nameEn; }
function locationDisplay(e) { return CURRENT_LANG === 'en' ? (e.locationEn || e.location) : e.location; }
function spiritDisplay(e) { return CURRENT_LANG === 'en' ? (e.spiritEn || e.spirit) : e.spirit; }

// Sky Wiki検索リンク：精霊が判明していればその居場所を、案内人（AURORA等）が
// 付与するものは案内人名を、不明ならエモート名自体で検索する
function emoteSearchUrl(e) {
  let q;
  if (CURRENT_LANG === 'en') {
    if (e.spirit && e.isGuide) q = `${spiritDisplay(e)} sky`;
    else if (e.spirit) q = `${spiritDisplay(e)} location sky`;
    else q = `${e.nameEn} sky`;
  } else {
    if (e.spirit && e.isGuide) q = `${e.spirit} sky`;
    else if (e.spirit) q = `${e.spirit} 居場所 sky`;
    else q = `${e.name} sky`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

function fmtAcquireLogDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return CURRENT_LANG === 'en'
    ? d.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ── 文言ヘルパー（1回しか使わないものはテンプレート内に直書き） ── */
function levelCountTemplate() {
  return t('<b class="em-stat-num">{owned}</b> / <b class="em-stat-num">{total}</b> レベル所持', '<b class="em-stat-num">{owned}</b> / <b class="em-stat-num">{total}</b> levels owned');
}
function ownAllBtnLabel() { return `${ICON_CHECK_OK} ${t('全部所持', 'Own All')}`; }
function ownAllUndoBtnLabel() { return `${ICON_SYNC} ${t('所持解除', 'Clear')}`; }
function ownAllBtnTitleText() { return t('このエモートの全レベルを所持済みにする', 'Mark all levels of this emote as owned'); }
function ownAllUndoBtnTitleText() { return t('このエモートの所持レベルをすべて解除する', 'Clear all owned levels for this emote'); }
function emoteCompleteLabelHtml() { return `${ICON_CHECK_OK} ${t('コンプリート', 'Complete')}`; }
function guideBadgeTitleText() { return t('精霊ではなく案内人（AURORAなど）から入手するエモートです', 'Granted by a Guide character (e.g. AURORA), not a regular spirit'); }
function guideBadgeLabelHtml(size) { return `${compassIcon(size)} ${t('案内人', 'Guide')}`; }
function bulkOwnBtnHtml(n) { return `${ICON_CHECK_OK} ${tpl(t('絞り込み結果（{n}件）を全部所持にする', 'Mark all {n} filtered emotes as owned'), { n })}`; }
function bulkOwnBtnTitleText() { return t('検索・絞り込みで表示されているエモートを、すべて全レベル所持済みにします', 'Marks every level of every emote currently shown by the search/filter as owned.'); }

/* ================================================================
   mount / unmount
   ================================================================ */
export function mount(container) {
  containerEl = container;
  injectStyles();
  container.innerHTML = buildShell();

  window.__emoteToggleLevel = handleToggleLevel;
  window.__emoteToggleAllLevels = handleToggleAllLevels;
  window.__emoteFilterAndRender = handleFilterChange;
  window.__emoteToggleFilters = handleToggleFilters;
  window.__emoteSetFillMode = handleSetFillMode;
  window.__emoteBulkConfirm = handleBulkConfirm;
  window.__emoteBulkCancel = handleBulkCancel;
  window.__emoteUndo = handleUndo;
  window.__emoteClearFilters = handleClearFilters;
  window.__emoteSetViewMode = handleSetViewMode;
  window.__emoteSetGridCols = handleSetGridCols;
  window.__emoteBulkOwnFiltered = handleBulkOwnFiltered;
  window.__emoteOpenAcquireLog = openAcquireLog;
  window.__emoteRemoveAcquireLogEntry = handleRemoveAcquireLogEntry;
  window.__emoteDismissOneYearAgoBanner = handleDismissOneYearAgoBanner;
  window.__emoteShareOnX = Share.shareOnX;
  window.__emoteOpenShareCustomize = Share.openCustomize;

  populateLocationFilter();
  applyGridColsToDom();
  containerEl.querySelector('#emFillMode').checked = getFillMode();
  buildAcquireLogModal();
  recordCompletionSnapshotIfNeeded();
  renderHistoryChart();
  renderList();
  initOneYearAgoBanner();
}

export function unmount() {
  removeAcquireLogModal();
  Share.closeCustomize();
  document.getElementById('emoteShareCustomizeOverlay')?.remove();
  document.getElementById('emoteSharePreviewOverlay')?.remove();
  delete window.__emoteToggleLevel;
  delete window.__emoteToggleAllLevels;
  delete window.__emoteFilterAndRender;
  delete window.__emoteToggleFilters;
  delete window.__emoteSetFillMode;
  delete window.__emoteBulkConfirm;
  delete window.__emoteBulkCancel;
  delete window.__emoteUndo;
  clearTimeout(undoTimer); undoSnapshot = null; bulkConfirming = false; filtersOpen = false;
  delete window.__emoteClearFilters;
  delete window.__emoteSetViewMode;
  delete window.__emoteSetGridCols;
  delete window.__emoteBulkOwnFiltered;
  delete window.__emoteOpenAcquireLog;
  delete window.__emoteRemoveAcquireLogEntry;
  delete window.__emoteDismissOneYearAgoBanner;
  delete window.__emoteShareOnX;
  delete window.__emoteOpenShareCustomize;
  containerEl = null;
}

/* ================================================================
   外枠の描画
   ================================================================ */
function buildShell() {
  return `
    <div class="emote-view">
      <div class="em-wrap">
        <header class="tool-nav-head"><h1><svg class="inline-icon" width="19" height="19"><use href="#i-masks"/></svg> ${CURRENT_LANG === 'en' ? 'Emote Collection Tracker' : 'エモート所持率管理'}</h1></header>
        <div id="emOneYearAgoBannerSlot"></div>

        <div class="em-header-card em-header-card-main">
          <div class="em-header-top">
            <div class="em-header-info">
              <div class="em-header-icon"><svg class="inline-icon" width="24" height="24"><use href="#i-masks"/></svg></div>
              <div>
                <div class="em-header-name">${t('エモート全体', 'All Emotes')}</div>
                <div class="em-header-count" id="emHdrCount">-- / --</div>
              </div>
            </div>
            <div class="em-header-pct" id="emHdrPct">--%</div>
          </div>
          <div class="em-progress" aria-hidden="true"><i id="emHdrBar"></i></div>
          <p class="em-next" id="emHdrNext"></p>
          <p class="em-next em-next-title" id="emHdrNextTitle" hidden></p>
          <div class="em-guide-row" id="emGuideHeaderCard">
            <span class="em-guide-row-label">${compassIcon(14)}${t('案内人', 'Guide')}</span>
            <span class="em-guide-row-count" id="emGuideHdrCount">-- / --</span>
            <span class="em-guide-row-bar" aria-hidden="true"><i id="emGuideHdrBar"></i></span>
            <span class="em-guide-row-pct" id="emGuideHdrPct">--%</span>
          </div>
        </div>

        <p class="em-empty-guide" id="emEmptyGuide" hidden>${t('持っているエモートのレベルをチェックすると、所持率がここに表示されます。下の一覧の数字（1〜4）を押してください。', 'Check the emote levels you own and your completion rate shows up here. Tap the level numbers in the list below.')}</p>

        <div id="emHistorySlot"></div>
        ${titlesSlotHtml('emote', 'in-emote')}

        <div class="em-control-panel">
          <div class="em-control-row em-search-row">
            <input type="text" class="em-select-box em-search-input" id="emSearchName" placeholder="${escapeHtml(t('名前・精霊・エリアで検索...', 'Search name, spirit, or area...'))}" aria-label="${escapeHtml(t('検索', 'Search'))}" oninput="window.__emoteFilterAndRender()">
            <button type="button" class="em-filter-toggle" id="emFilterToggle" aria-expanded="false" aria-controls="emFilterBody" onclick="window.__emoteToggleFilters()">
              <svg class="inline-icon" width="15" height="15" viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>${t('絞り込み', 'Filters')}<span class="em-filter-badge" id="emFilterBadge" hidden></span>
            </button>
          </div>
          <div class="em-filter-active-row" id="emFilterActiveRow" hidden>
            <span id="emFilterActiveText"></span>
            <button type="button" class="em-clear-filters-btn" onclick="window.__emoteClearFilters()">${t('クリア', 'Clear')}</button>
          </div>
          <div class="em-filter-body" id="emFilterBody" hidden>
            <div class="em-control-row">
              <span class="em-control-label">${t('所持状態', 'Status')}</span>
              <select class="em-select-box" id="emFilterStatus" onchange="window.__emoteFilterAndRender()">
                <option value="all">${t('すべての所持状態', 'All ownership status')}</option>
                <option value="complete">${t('コンプリート済みのみ', 'Complete only')}</option>
                <option value="partial">${t('一部所持のみ', 'Partially owned only')}</option>
                <option value="none">${t('未所持のみ', 'Unowned only')}</option>
                <option value="recent">${t('最近入手（3日以内）', 'Recently acquired (3 days)')}</option>
              </select>
            </div>
            <div class="em-control-row">
              <span class="em-control-label">${t('エリア', 'Area')}</span>
              <select class="em-select-box" id="emFilterLocation" onchange="window.__emoteFilterAndRender()">
                <option value="all">${t('すべてのエリア', 'All areas')}</option>
              </select>
            </div>
            <div class="em-control-row">
              <span class="em-control-label">${t('入手方法', 'Source')}</span>
              <select class="em-select-box" id="emFilterSource" onchange="window.__emoteFilterAndRender()">
                <option value="all">${t('すべての入手方法', 'All acquisition methods')}</option>
                <option value="spirit">${t('精霊から入手', 'From a Spirit')}</option>
                <option value="guide">${t('案内人から入手', 'From a Season Guide')}</option>
                <option value="default">${t('デフォルト所持', 'Default (no spirit)')}</option>
              </select>
            </div>
            <div class="em-control-row">
              <span class="em-control-label">${t('並び替え', 'Sort')}</span>
              <select class="em-select-box" id="emSortOrder" onchange="window.__emoteFilterAndRender()">
                <option value="default">${t('既定の順番', 'Default order')}</option>
                <option value="pctDesc">${t('所持率が高い順', 'Highest completion first')}</option>
                <option value="pctAsc">${t('所持率が低い順', 'Lowest completion first')}</option>
                <option value="recentDesc">${t('最近入手した順', 'Most recently acquired')}</option>
              </select>
            </div>
            <div class="em-control-row em-control-reset-row">
              <button type="button" class="em-clear-filters-btn" id="emClearFiltersBtn" onclick="window.__emoteClearFilters()" title="${escapeHtml(t('名前検索・絞り込み・並び替えをすべて既定の状態に戻します', 'Resets the name search, filters, and sort order back to their defaults'))}">${t('フィルターを全てクリア', 'Clear all filters')}</button>
            </div>
          </div>
          <div class="em-control-row em-bulk-row" id="emBulkOwnRow" style="display:none;"></div>
        </div>

        <div class="em-list-header-row">
          <span class="em-sec-label">${t('エモート一覧', 'Emote List')}</span>
          <span class="em-sec-label" id="emListCountLabel"></span>
        </div>
        <div class="em-list-header-row em-list-header-row-controls">
          <label class="em-fill-switch" title="${escapeHtml(t('オンにすると、未所持のLvを押した時にLv1からそのLvまでをまとめて所持にします。所持済みのLvを押した時は、そのLvだけを外します（通常と同じ）。', 'When on, tapping an unowned level marks Lv1 up to that level as owned. Tapping an owned level clears just that level, as usual.'))}">
            <input type="checkbox" id="emFillMode" onchange="window.__emoteSetFillMode(this.checked)">
            <span class="em-fill-track" aria-hidden="true"></span>
            <span class="em-fill-text">${t('積み上げ入力', 'Fill up')}</span>
          </label>
          <select class="em-grid-cols-select" id="emGridColsSelect" onchange="window.__emoteSetGridCols(this.value)" aria-label="${escapeHtml(t('グリッドの列数', 'Grid columns'))}" title="${escapeHtml(t('グリッドの列数', 'Grid columns'))}">
            <option value="auto">${t('列数: 自動', 'Columns: Auto')}</option>
            <option value="2">${t('2列', '2 columns')}</option>
            <option value="3">${t('3列', '3 columns')}</option>
            <option value="4">${t('4列', '4 columns')}</option>
            <option value="5">${t('5列', '5 columns')}</option>
            <option value="6">${t('6列', '6 columns')}</option>
          </select>
          <div class="em-view-toggle">
            <button type="button" class="em-view-toggle-btn" id="emViewGridBtn" onclick="window.__emoteSetViewMode('grid')">${t('グリッド', 'Grid')}</button>
            <button type="button" class="em-view-toggle-btn" id="emViewListBtn" onclick="window.__emoteSetViewMode('list')">${t('リスト', 'List')}</button>
            <button type="button" class="em-view-toggle-btn" id="emViewAreaBtn" onclick="window.__emoteSetViewMode('area')">${t('エリア別', 'By area')}</button>
          </div>
        </div>

        <div class="em-snack-slot" id="emSnackSlot" aria-live="polite"></div>
        <div class="em-grid" id="emGrid"></div>
        <div class="em-list" id="emList"></div>

        <p class="em-sec-label" style="padding:28px 4px 8px; margin:0;">${t('達成率をシェア', 'Share your completion rate')}</p>
        <button type="button" class="em-feature-btn em-feature-btn-twitter" onclick="window.__emoteShareOnX()">
          <span class="em-feature-icon"><svg class="inline-icon" width="22" height="22"><use href="#i-upload"/></svg></span>
          <span class="em-feature-label">${t('Xで画像を共有', 'Share image on X')}</span>
        </button>
        <button type="button" class="em-feature-btn" onclick="window.__emoteOpenShareCustomize()">
          <span class="em-feature-icon"><svg class="inline-icon" width="22" height="22"><use href="#i-palette"/></svg></span>
          <span class="em-feature-label">${t('カスタマイズして共有', 'Customize & share')}</span>
        </button>
        <button type="button" class="em-feature-btn" onclick="window.__emoteOpenAcquireLog()">
          <span class="em-feature-icon"><svg class="inline-icon" width="22" height="22"><use href="#i-calendar"/></svg></span>
          <span class="em-feature-label">${t('入手履歴', 'Acquisition Log')}</span>
        </button>


        <footer style="text-align:center; padding:24px 16px; color:var(--text-2); font-size:13px; border-top:1px solid var(--sep); margin-top:40px; line-height:1.6;">
          ${t('このサイトはSky 星を紡ぐ子どもたちの非公式ファンサイトです。thatgamecompanyは一切関与していません。', 'This site is an unofficial fan site for Sky: Children of the Light. thatgamecompany is not involved in any way.')}<br>
          ${t('作成・ご意見:', 'Made by / feedback:')} <a href="https://x.com/Skyzztai" target="_blank" rel="noopener noreferrer" style="color:var(--blue); text-decoration:underline; font-weight:bold;">@Skyzztai</a>　／　<a href="https://odaibako.net/u/Skyzztai" target="_blank" rel="noopener noreferrer" style="color:var(--blue); text-decoration:underline; font-weight:bold;">${t('リクエストフォーム', 'Request Form')}</a>　／　<a href="https://marshmallow-qa.com/2prha2q9ukj9t1r?t=FNTixb&amp;utm_medium=url_text&amp;utm_source=promotion" target="_blank" rel="noopener noreferrer" style="color:var(--blue); text-decoration:underline; font-weight:bold;">${CURRENT_LANG === 'en' ? 'Marshmallow' : 'マシュマロ'}</a><br>
          <span style="color:var(--text-2); font-size:12px; margin-top:4px; display:inline-block;">
            ${t('参考・画像引用元:', 'References & image sources:')}
            <a href="https://sky-children-of-the-light.fandom.com/ja/wiki/%E6%84%9F%E6%83%85%E8%A1%A8%E7%8F%BE" target="_blank" rel="noopener noreferrer" style="color:var(--blue); text-decoration:underline;">${t('感情表現 (Sky Wiki 日本語)', 'Expressions (Sky Wiki Japanese)')}</a>
            ／
            <a href="https://sky-children-of-the-light.fandom.com/wiki/Expressions" target="_blank" rel="noopener noreferrer" style="color:var(--blue); text-decoration:underline;">${t('Expressions (Sky Wiki 英語)', 'Expressions (Sky Wiki English)')}</a>
          </span><br>
          <span style="color:var(--text-2); font-size:12px; margin-top:4px; display:inline-block;">
            <a href="#/tai-info" style="color:var(--blue); text-decoration:underline;">${t('設定・クレジット・プライバシーポリシー', 'Settings, Credits & Privacy Policy')}</a>
          </span>
        </footer>
      </div>
    </div>`;
}

/* ================================================================
   エリア絞り込みの構築（データに登場する順のまま重複なし）
   ================================================================ */
function populateLocationFilter() {
  const select = containerEl.querySelector('#emFilterLocation');
  const seen = new Set();
  EMOTES.forEach(e => {
    if (seen.has(e.location)) return;
    seen.add(e.location);
    const opt = document.createElement('option');
    opt.value = e.location;
    opt.textContent = locationDisplay(e);
    select.appendChild(opt);
  });
}

/* ================================================================
   絞り込み
   ================================================================ */
function getFilteredEmotesFromDom(data) {
  data = data || loadOwned();
  const search = containerEl.querySelector('#emSearchName').value.trim().toLowerCase();
  const filter = containerEl.querySelector('#emFilterStatus').value;
  const location = containerEl.querySelector('#emFilterLocation').value;
  const source = containerEl.querySelector('#emFilterSource').value;
  const recentMap = filter === 'recent' ? buildLatestAcquireMap() : null;
  return EMOTES.filter(e => {
    if (search) {
      const haystack = [e.name, e.nameEn, e.spirit, e.spiritEn, e.location, e.locationEn].filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    if (location !== 'all' && e.location !== location) return false;
    if (source === 'spirit' && (!e.spirit || e.isGuide)) return false;
    if (source === 'guide' && !e.isGuide) return false;
    if (source === 'default' && e.spirit) return false;
    const ownedCount = (data[e.id] || []).length;
    if (filter === 'complete' && ownedCount !== e.maxLevel) return false;
    if (filter === 'partial' && (ownedCount === 0 || ownedCount === e.maxLevel)) return false;
    if (filter === 'none' && ownedCount !== 0) return false;
    if (filter === 'recent' && !isRecentlyAcquired(recentMap, e.id)) return false;
    return true;
  });
}

function isFilterActive() {
  const search = containerEl.querySelector('#emSearchName').value.trim();
  return !!search || activeSelectFilterCount() > 0;
}
// 折りたたみの中の絞り込み（所持状態・エリア・入手方法）のうち有効なものの数（検索・並び替えは数えない）
function activeSelectFilterCount() {
  return ['#emFilterStatus', '#emFilterLocation', '#emFilterSource'].filter(sel => containerEl.querySelector(sel).value !== 'all').length;
}

/* ── 絞り込みの開閉（メモリ上だけ。保存しない） ── */
let filtersOpen = false;
function handleToggleFilters() {
  filtersOpen = !filtersOpen;
  const body = containerEl.querySelector('#emFilterBody');
  body.hidden = !filtersOpen;
  containerEl.querySelector('#emFilterToggle').setAttribute('aria-expanded', String(filtersOpen));
}
function handleFilterChange() {
  bulkConfirming = false; // 対象が変わるので、一括所持の確認は取り消す
  renderList();
}

function handleClearFilters() {
  containerEl.querySelector('#emSearchName').value = '';
  containerEl.querySelector('#emFilterStatus').value = 'all';
  containerEl.querySelector('#emFilterLocation').value = 'all';
  containerEl.querySelector('#emFilterSource').value = 'all';
  containerEl.querySelector('#emSortOrder').value = 'default';
  bulkConfirming = false;
  renderList();
}

/* ================================================================
   表示モード（グリッド／リスト）・グリッド列数
   ================================================================ */
// 表示モード: 'list'・'grid'・'area'（エリア別。2026-11-29に追加）。知らない値は'list'として扱う
const VIEW_MODES = ['list', 'grid', 'area'];
function currentViewMode() { const m = getViewMode(); return VIEW_MODES.includes(m) ? m : 'list'; }
function handleSetViewMode(mode) {
  if (!VIEW_MODES.includes(mode)) return;
  setViewMode(mode);
  renderList();
}
function handleSetGridCols(val) {
  setGridCols(val);
  applyGridColsToDom();
}
function applyGridColsToDom() {
  const cols = getGridCols();
  const grid = containerEl.querySelector('#emGrid');
  if (grid) grid.style.gridTemplateColumns = cols === 'auto' ? '' : `repeat(${cols}, 1fr)`;
  const sel = containerEl.querySelector('#emGridColsSelect');
  if (sel) sel.value = cols;
}

/* ================================================================
   所持トグル
   ================================================================ */
// ⬆️ 積み上げ入力（端末ごとの操作の設定 emoteInputPrefs_v1。既定オフ）。
// オンの時、未所持のLvNを押すとLv1〜Nのうち持っていないものをまとめて所持にする（既存の toggleLevel を1つずつ通す＝入手履歴も残る）。
// 所持済みのLvを押した時は通常と同じくそのLvだけを外す。押したエモートのLv1〜N以外は触らない（疎な所持はそのまま）
const INPUT_PREFS_KEY = 'emoteInputPrefs_v1';
function getFillMode() {
  try { const v = JSON.parse(localStorage.getItem(INPUT_PREFS_KEY)); return !!(v && v.fillMode); } catch (_) { return false; }
}
function handleSetFillMode(on) {
  try { localStorage.setItem(INPUT_PREFS_KEY, JSON.stringify({ fillMode: !!on })); } catch (_) { /* 操作の設定なので保存できなくても続ける */ }
}
function handleToggleLevel(emoteId, level) {
  const owned = new Set(loadOwned()[emoteId] || []);
  if (!getFillMode() || owned.has(level)) {
    toggleLevel(emoteId, level);
    renderList();
    return;
  }
  const snap = takeSnapshot();
  const added = [];
  for (let lv = 1; lv <= level; lv++) {
    if (!owned.has(lv)) { toggleLevel(emoteId, lv); added.push(lv); }
  }
  renderList();
  if (added.length > 1) {
    const e = EMOTES.find(x => x.id === emoteId);
    showUndoSnack(tpl(t('「{name}」をLv{n}まで所持にしました', 'Marked “{name}” up to Lv{n}'), { name: e ? emoteName(e) : emoteId, n: level }), snap);
  }
}
// ↩️ 取り消し: 実行の直前に所持（emoteOwned_v1）と入手履歴（emoteAcquireLog_v1）を両方控え、戻す時は両方を一緒に戻す
// （片方だけ戻って食い違うことがないように）。控えはメモリ上だけ
let undoSnapshot = null;
let undoTimer = null;
function takeSnapshot() {
  return { owned: JSON.parse(JSON.stringify(loadOwned())), log: JSON.parse(JSON.stringify(loadAcquireLog())) };
}
function showUndoSnack(msg, snap) {
  undoSnapshot = snap;
  const slot = containerEl && containerEl.querySelector('#emSnackSlot');
  if (!slot) return;
  slot.innerHTML = `<div class="em-snack" role="status"><span class="em-snack-text">${escapeHtml(msg)}</span>${snap ? `<button type="button" class="em-snack-btn" onclick="window.__emoteUndo()">${t('元に戻す', 'Undo')}</button>` : ''}</div>`;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undoSnapshot = null; if (containerEl) { const s2 = containerEl.querySelector('#emSnackSlot'); if (s2) s2.innerHTML = ''; } }, snap ? 8000 : 2600);
}
function handleUndo() {
  const snap = undoSnapshot;
  if (!snap) return;
  undoSnapshot = null;
  saveOwned(snap.owned);
  saveAcquireLog(snap.log);
  renderList();
  showUndoSnack(t('元に戻しました', 'Undone'), null);
}

function handleToggleAllLevels(emoteId) {
  const e = EMOTES.find(x => x.id === emoteId);
  const snap = takeSnapshot();
  const wasComplete = e && (snap.owned[emoteId] || []).length >= e.maxLevel;
  toggleAllLevels(emoteId);
  renderList();
  if (e) showUndoSnack(tpl(wasComplete ? t('「{name}」の所持を解除しました', 'Cleared “{name}”') : t('「{name}」を全部所持にしました', 'Marked all of “{name}” as owned'), { name: emoteName(e) }), snap);
}
// 一括所持は2段階: 1回目で確認の表示に変え、［実行］で初めて書き込む
let bulkConfirming = false;
function handleBulkOwnFiltered() {
  bulkConfirming = true;
  renderList();
}
function handleBulkCancel() {
  bulkConfirming = false;
  renderList();
}
function handleBulkConfirm() {
  const filtered = getFilteredEmotesFromDom(loadOwned());
  bulkConfirming = false;
  if (!filtered.length) { renderList(); return; }
  const snap = takeSnapshot();
  bulkOwnFiltered(filtered);
  renderList();
  showUndoSnack(tpl(t('{n}件を全部所持にしました', 'Marked {n} emotes as owned'), { n: filtered.length }), snap);
}

/* ================================================================
   フォーカス位置の保持：renderList()は一覧全体をinnerHTMLで作り直すため、
   操作していたボタンがDOMごと差し替わりフォーカスが失われる。再描画の
   直前にフォーカス中の要素を識別しておき、再描画後に同じ要素へ戻す。
   ================================================================ */
function captureFocusedControl() {
  const active = document.activeElement;
  if (!active || !active.classList) return null;
  const types = ['em-lv-btn', 'em-tile-lv-dot', 'em-own-all-btn', 'em-tile-own-all-btn'];
  const type = types.find(cls => active.classList.contains(cls));
  if (!type || !active.dataset.emoteId) return null;
  return { type, emoteId: active.dataset.emoteId, level: active.dataset.level };
}
function restoreFocusedControl(focusInfo) {
  if (!focusInfo) return;
  const hasLevel = focusInfo.type === 'em-lv-btn' || focusInfo.type === 'em-tile-lv-dot';
  const selector = hasLevel
    ? `.${focusInfo.type}[data-emote-id="${focusInfo.emoteId}"][data-level="${focusInfo.level}"]`
    : `.${focusInfo.type}[data-emote-id="${focusInfo.emoteId}"]`;
  const el = containerEl.querySelector(selector);
  if (el) { el.focus(); return; }
  const isGrid = focusInfo.type === 'em-tile-lv-dot' || focusInfo.type === 'em-tile-own-all-btn';
  const list = containerEl.querySelector(isGrid ? '#emGrid' : '#emList');
  if (list) {
    if (!list.hasAttribute('tabindex')) list.setAttribute('tabindex', '-1');
    list.focus();
  }
}

/* ================================================================
   一覧描画（グリッド／リスト共通）
   ================================================================ */
function renderEmoteCardHtml(e, data, recentAcquireMap) {
  const ownedLevels = new Set(data[e.id] || []);
  const ownedCount = ownedLevels.size;
  const isComplete = ownedCount === e.maxLevel;
  const levelBtns = [];
  for (let lv = 1; lv <= e.maxLevel; lv++) {
    levelBtns.push(`<button type="button" class="em-lv-btn ${ownedLevels.has(lv) ? 'is-owned' : ''}" data-emote-id="${e.id}" data-level="${lv}" onclick="window.__emoteToggleLevel('${e.id}', ${lv})">${lv}</button>`);
  }
  const ownAllBtn = e.maxLevel > 1
    ? `<button type="button" class="em-own-all-btn ${isComplete ? 'is-complete' : ''}" data-emote-id="${e.id}" onclick="event.stopPropagation(); window.__emoteToggleAllLevels('${e.id}')" title="${escapeHtml(isComplete ? ownAllUndoBtnTitleText() : ownAllBtnTitleText())}">${isComplete ? ownAllUndoBtnLabel() : ownAllBtnLabel()}</button>`
    : '';
  const guideBadge = e.isGuide ? `<span class="em-guide-badge" title="${escapeHtml(guideBadgeTitleText())}">${guideBadgeLabelHtml(13)}</span>` : '';
  const recentBadge = isRecentlyAcquired(recentAcquireMap, e.id)
    ? `<span class="em-recent-badge" title="${escapeHtml(tpl(t('{date} に入手', 'Acquired {date}'), { date: fmtAcquireLogDate(recentAcquireMap[e.id]) }))}">${RECENT_ICON_LIST} ${t('最近入手', 'New')}</span>`
    : '';
  return `
    <div class="em-card ${isComplete ? 'is-complete' : ''} ${ownedCount === 0 ? 'is-none' : ''}">
      <div class="em-card-icon">
        <img src="${e.img}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('em-img-fallback')">
        <span class="em-card-icon-fallback"><svg class="inline-icon" width="20" height="20"><use href="#i-masks"/></svg></span>
      </div>
      <div class="em-info">
        <a href="${emoteSearchUrl(e)}" target="_blank" rel="noopener noreferrer" class="em-name" onclick="event.stopPropagation()">${escapeHtml(emoteName(e))}</a>
        <div class="em-name-en">${escapeHtml(emoteNameSecondary(e))} ／ ${escapeHtml(locationDisplay(e))}</div>
        <div class="em-sub">${isComplete ? emoteCompleteLabelHtml() : tpl(levelCountTemplate(), { owned: ownedCount, total: e.maxLevel })}</div>
        ${guideBadge}${recentBadge}${treeLinkHtml(e)}
      </div>
      ${ownAllBtn}
      <div class="em-lv-row">${levelBtns.join('')}</div>
    </div>`;
}

// 精霊ツリー管理のその精霊を開く（対応表 data/emote-spirit-map.js にあるものだけ。案内人・デフォルトなどには出さない）
function treeLinkHtml(e) {
  const guid = EMOTE_SPIRIT_GUID[e.id];
  if (!guid) return '';
  return `<a class="em-tree-link" href="#/spirit-catalog/${encodeURIComponent(guid)}" title="${escapeHtml(t('精霊ツリー管理でこの精霊のツリーを開きます（所持は自動で連動しています）', 'Open this spirit in the Spirit Tree Catalog (ownership stays in sync)'))}"><svg class="inline-icon" width="12" height="12"><use href="#i-tree"/></svg>${t('ツリーで見る', 'View tree')}</a>`;
}

function renderEmoteTileHtml(e, data, recentAcquireMap) {
  const ownedLevels = new Set(data[e.id] || []);
  const ownedCount = ownedLevels.size;
  const isComplete = ownedCount === e.maxLevel;
  const dots = [];
  for (let lv = 1; lv <= e.maxLevel; lv++) {
    dots.push(`<button type="button" class="em-tile-lv-dot ${ownedLevels.has(lv) ? 'is-owned' : ''}" data-emote-id="${e.id}" data-level="${lv}" title="Lv${lv}" aria-label="Lv${lv}" onclick="event.stopPropagation(); window.__emoteToggleLevel('${e.id}', ${lv})"></button>`);
  }
  const tileOwnAllBtn = e.maxLevel > 1
    ? `<button type="button" class="em-tile-own-all-btn ${isComplete ? 'is-complete' : ''}" data-emote-id="${e.id}" onclick="event.stopPropagation(); window.__emoteToggleAllLevels('${e.id}')" title="${escapeHtml(isComplete ? ownAllUndoBtnTitleText() : ownAllBtnTitleText())}">${TILE_CHECK_ICON}</button>`
    : '';
  const tileGuideBadge = e.isGuide ? `<span class="em-tile-guide-badge" title="${escapeHtml(guideBadgeTitleText())}">${compassIcon(12)}</span>` : '';
  const tileRecentBadge = isRecentlyAcquired(recentAcquireMap, e.id)
    ? `<span class="em-tile-recent-badge" title="${escapeHtml(tpl(t('{date} に入手', 'Acquired {date}'), { date: fmtAcquireLogDate(recentAcquireMap[e.id]) }))}">${RECENT_ICON_TILE}</span>`
    : '';
  const tileCount = (!isComplete && ownedCount > 0)
    ? `<span class="em-tile-count" aria-label="${escapeHtml(tpl(t('{owned}/{total}レベル所持', '{owned}/{total} levels owned'), { owned: ownedCount, total: e.maxLevel }))}">${ownedCount}/${e.maxLevel}</span>`
    : '';
  return `
    <div class="em-tile" title="${escapeHtml(locationDisplay(e))}">
      <div class="em-tile-frame ${isComplete ? 'is-complete' : ''} ${ownedCount === 0 ? 'is-none' : ''}">
        ${tileCount}
        <div class="em-tile-img-wrap">
          <img src="${e.img}" alt="${escapeHtml(emoteName(e))}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('em-img-fallback')">
          <span class="em-tile-fallback"><svg class="inline-icon" width="26" height="26"><use href="#i-masks"/></svg></span>
        </div>
        <div class="em-tile-levels">${dots.join('')}</div>
        ${tileOwnAllBtn}
        ${tileGuideBadge}
        ${tileRecentBadge}
      </div>
      <a href="${emoteSearchUrl(e)}" target="_blank" rel="noopener noreferrer" class="em-tile-name" onclick="event.stopPropagation()">${escapeHtml(emoteName(e))}</a>
    </div>`;
}

// エリア別: エリアの並びはデータに出てくる順、エリアの中は今の並び（既定の順番なら既定の順）。
// 見出しの達成率は、絞り込みに関係なくそのエリアの全エモートで数える（絞り込むと0%に見えてしまうため）
function renderAreaGroupsHtml(filtered, data, recentAcquireMap) {
  const groups = new Map();
  filtered.forEach(e => { if (!groups.has(e.location)) groups.set(e.location, []); groups.get(e.location).push(e); });
  const order = [];
  EMOTES.forEach(e => { if (groups.has(e.location) && !order.includes(e.location)) order.push(e.location); });
  return order.map(loc => {
    const items = groups.get(loc);
    const all = EMOTES.filter(e => e.location === loc);
    const total = all.reduce((a, e) => a + e.maxLevel, 0);
    const owned = all.reduce((a, e) => a + (data[e.id] || []).length, 0);
    const pct = total ? (owned / total) * 100 : 0;
    return `<section class="em-area-group">
      <div class="em-area-head">
        <span class="em-area-name">${escapeHtml(locationDisplay(items[0]))}</span>
        <span class="em-area-count">${tpl(t('{n}件', '{n}'), { n: items.length })}</span>
        <span class="em-area-stat">${tpl(t('{owned}/{total}レベル', '{owned}/{total} levels'), { owned, total })} <b>${formatPctHtml(pct)}</b></span>
      </div>
      <div class="em-area-bar" aria-hidden="true"><i style="width:${Math.min(100, pct)}%"></i></div>
      <div class="em-area-items">${items.map(e => renderEmoteCardHtml(e, data, recentAcquireMap)).join('')}</div>
    </section>`;
  }).join('');
}

function renderList() {
  const focusInfo = captureFocusedControl();
  const data = loadOwned();
  const sortOrder = containerEl.querySelector('#emSortOrder').value;
  const viewMode = currentViewMode();
  const filtered = getFilteredEmotesFromDom(data);
  const recentAcquireMap = buildLatestAcquireMap();

  if (sortOrder === 'recentDesc') {
    const order = new Map(EMOTES.map((e, i) => [e.id, i]));
    const at = id => (recentAcquireMap[id] ? new Date(recentAcquireMap[id]).getTime() : NaN);
    filtered.sort((a, b) => {
      const ta = at(a.id), tb = at(b.id);
      const ha = !isNaN(ta), hb = !isNaN(tb);
      if (ha && hb && ta !== tb) return tb - ta;
      if (ha !== hb) return ha ? -1 : 1;
      return order.get(a.id) - order.get(b.id);
    });
  } else if (sortOrder === 'pctDesc' || sortOrder === 'pctAsc') {
    const pctOf = e => e.maxLevel > 0 ? (data[e.id] || []).length / e.maxLevel : 0;
    filtered.sort((a, b) => {
      const diff = pctOf(a) - pctOf(b);
      return sortOrder === 'pctAsc' ? diff : -diff;
    });
  }

  // 表示している方（リスト／グリッド）だけを描く（見えていない方は空にしておく）
  const emptyHtml = `<div class="em-empty-message">${t('条件に一致するエモートがありません。', 'No emotes match the current filter.')}</div>`;
  const listEl = containerEl.querySelector('#emList');
  const gridEl = containerEl.querySelector('#emGrid');
  if (viewMode === 'list') {
    listEl.innerHTML = filtered.map(e => renderEmoteCardHtml(e, data, recentAcquireMap)).join('') || emptyHtml;
    gridEl.innerHTML = '';
  } else if (viewMode === 'area') {
    listEl.innerHTML = renderAreaGroupsHtml(filtered, data, recentAcquireMap) || emptyHtml;
    gridEl.innerHTML = '';
  } else {
    gridEl.innerHTML = filtered.map(e => renderEmoteTileHtml(e, data, recentAcquireMap)).join('') || emptyHtml;
    listEl.innerHTML = '';
  }
  listEl.style.display = viewMode !== 'grid' ? 'flex' : 'none';
  gridEl.style.display = viewMode === 'grid' ? 'grid' : 'none';
  containerEl.querySelector('#emViewListBtn').classList.toggle('active', viewMode === 'list');
  containerEl.querySelector('#emViewGridBtn').classList.toggle('active', viewMode === 'grid');
  containerEl.querySelector('#emViewAreaBtn').classList.toggle('active', viewMode === 'area');
  const colsSel = containerEl.querySelector('#emGridColsSelect');
  if (colsSel) colsSel.hidden = viewMode !== 'grid'; // 列数はグリッドの時だけ

  containerEl.querySelector('#emListCountLabel').innerHTML = tpl(
    t('<b class="em-stat-num">{n}</b> / <b class="em-stat-num">{total}</b>件', '<b class="em-stat-num">{n}</b> / <b class="em-stat-num">{total}</b>'),
    { n: filtered.length, total: EMOTES.length }
  );

  const bulkRow = containerEl.querySelector('#emBulkOwnRow');
  const showBulk = isFilterActive() && filtered.length > 0;
  if (!showBulk) bulkConfirming = false;
  bulkRow.style.display = showBulk ? 'flex' : 'none';
  if (showBulk) {
    bulkRow.innerHTML = bulkConfirming
      ? `<div class="em-bulk-confirm" role="group">
          <span>${tpl(t('{n}件を全部所持にしますか？', 'Mark all {n} emotes as owned?'), { n: filtered.length })}</span>
          <button type="button" class="em-bulk-confirm-btn" onclick="window.__emoteBulkConfirm()">${t('実行', 'Do it')}</button>
          <button type="button" class="em-bulk-cancel-btn" onclick="window.__emoteBulkCancel()">${t('取消', 'Cancel')}</button>
        </div>`
      : `<button type="button" class="em-bulk-own-btn" id="emBulkOwnFilteredBtn" onclick="window.__emoteBulkOwnFiltered()" title="${escapeHtml(bulkOwnBtnTitleText())}">${bulkOwnBtnHtml(filtered.length)}</button>`;
  }
  renderFilterSummary(filtered.length);

  const stats = getStats();
  containerEl.querySelector('#emHdrCount').innerHTML = tpl(levelCountTemplate(), { owned: stats.owned, total: stats.total });
  containerEl.querySelector('#emHdrPct').innerHTML = formatPctHtml(stats.pct);
  renderHeaderProgress(stats);
  // 👋 まだ何もチェックしていない時は、何をすればよいかを一言だけ出す（js/onboarding.js と同じ考え方。データは入れない）
  const guide = containerEl.querySelector('#emEmptyGuide');
  if (guide) guide.hidden = stats.owned > 0;
  renderTitlesPanel(stats);
  renderGuideStats(stats);

  restoreFocusedControl(focusInfo);
}

/* ================================================================
   🧭 案内人エモートの達成率パネル
   ================================================================ */
function renderGuideStats(stats) {
  const card = containerEl.querySelector('#emGuideHeaderCard');
  if (!card) return;
  if (stats.guideTotalLv === 0) { card.style.display = 'none'; return; }
  card.style.display = 'flex';
  containerEl.querySelector('#emGuideHdrCount').innerHTML = tpl(levelCountTemplate(), { owned: stats.guideOwnedLv, total: stats.guideTotalLv });
  containerEl.querySelector('#emGuideHdrPct').innerHTML = formatPctHtml(stats.guidePct);
  const bar = containerEl.querySelector('#emGuideHdrBar');
  if (bar) bar.style.width = Math.min(100, stats.guidePct) + '%';
}

/* ================================================================
   📊 全体の進捗バーと「次の一歩」（数値は getStats() の値から計算する。新しい集計は作らない）
   ================================================================ */
// 称号ごとの「あと何」の出し方（称号の定義 data/titles.js の check と同じ条件。定義そのものは変えない）
function titleGap(id, s) {
  const lvFor = (pct) => Math.max(0, Math.ceil(s.total * pct / 100) - s.owned);
  switch (id) {
    case 'apprentice': return { left: lvFor(10), of: Math.ceil(s.total * 0.1), text: n => tpl(t('あと{n}レベル', '{n} more levels'), { n }) };
    case 'performer': return { left: lvFor(50), of: Math.ceil(s.total * 0.5), text: n => tpl(t('あと{n}レベル', '{n} more levels'), { n }) };
    case 'grandmaster': return { left: Math.max(0, s.total - s.owned), of: s.total, text: n => tpl(t('あと{n}レベル', '{n} more levels'), { n }) };
    case 'completionist': return { left: Math.max(0, s.emoteCount - s.ownedEmoteCount), of: s.emoteCount, text: n => tpl(t('未所持のエモートをあと{n}種', '{n} more unowned emotes'), { n }) };
    case 'guideFan': return { left: Math.max(0, s.guideCount - s.ownedGuideCount), of: s.guideCount, text: n => tpl(t('案内人エモートをあと{n}種', '{n} more guide emotes'), { n }) };
    default: return null;
  }
}
function renderHeaderProgress(stats) {
  const bar = containerEl.querySelector('#emHdrBar');
  if (bar) bar.style.width = Math.min(100, stats.pct) + '%';
  const next = containerEl.querySelector('#emHdrNext');
  const leftLv = stats.total - stats.owned;
  const leftKinds = stats.emoteCount - stats.ownedEmoteCount;
  if (next) {
    next.innerHTML = leftLv <= 0
      ? `${ICON_CHECK_OK} ${t('すべてのエモートをコンプリートしました', 'Every emote is complete')}`
      : tpl(t('コンプリートまで あと<b class="em-stat-num">{lv}</b>レベル（未所持<b class="em-stat-num">{kinds}</b>種）', '<b class="em-stat-num">{lv}</b> levels to go (<b class="em-stat-num">{kinds}</b> emotes unowned)'), { lv: leftLv, kinds: leftKinds });
  }
  // 次の称号: まだ獲得していない称号のうち、残りの割合が一番小さいもの
  const titleEl = containerEl.querySelector('#emHdrNextTitle');
  if (!titleEl) return;
  const earned = loadTitles();
  let best = null;
  TITLES.forEach(title => {
    if (earned[title.id]) return;
    const g = titleGap(title.id, stats);
    if (!g || g.left <= 0 || !g.of) return;
    const ratio = g.left / g.of;
    if (!best || ratio < best.ratio) best = { title, g, ratio };
  });
  titleEl.hidden = !best;
  if (best) titleEl.innerHTML = `${best.title.icon} ${tpl(t('次の称号「{name}」まで {gap}', 'Next title “{name}”: {gap}'), { name: escapeHtml(L(best.title)), gap: best.g.text(best.g.left) })}`;
}

/* ================================================================
   📈 達成率の推移（emoteCompletionHistory_v1。記録は mount 時に1日1件のまま、ここでは読むだけ）
   features/item/history-chart.js と同じく自前のSVGで描く。記録が2件未満の時は枠ごと出さない。
   ================================================================ */
function historyChartSvg(points) {
  const W = 320, H = 120, L = 34, R = 8, T = 8, B = 20;
  const t0 = Date.parse(points[0].date), t1 = Date.parse(points[points.length - 1].date);
  const span = Math.max(1, t1 - t0);
  const vals = points.map(p => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max(1, (hi - lo) * 0.2);
  lo = Math.max(0, Math.floor(lo - pad)); hi = Math.min(100, Math.ceil(hi + pad));
  if (hi - lo < 2) { hi = Math.min(100, lo + 2); lo = Math.max(0, hi - 2); }
  const x = d => L + ((Date.parse(d) - t0) / span) * (W - L - R);
  const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const pts = points.map(p => [x(p.date), y(p.v)]);
  const line = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join('');
  const area = `${line}L${pts[pts.length - 1][0].toFixed(1)},${H - B}L${pts[0][0].toFixed(1)},${H - B}Z`;
  const ticks = [lo, (lo + hi) / 2, hi];
  const dots = points.length <= 40 ? pts.map(([a, b]) => `<circle class="em-hc-dot" cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="2.6"/>`).join('') : '';
  return `<svg class="em-hc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">
    ${ticks.map(v => `<line class="em-hc-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="em-hc-axis" x="${L - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${Math.round(v)}%</text>`).join('')}
    <path class="em-hc-area" d="${area}"/>
    <path class="em-hc-line" d="${line}"/>
    ${dots}
    <text class="em-hc-axis" x="${L}" y="${H - 5}">${histMd(points[0].date)}</text>
    <text class="em-hc-axis" x="${W - R}" y="${H - 5}" text-anchor="end">${histMd(points[points.length - 1].date)}</text>
  </svg>`;
}
function histMd(date) { const [, m, d] = String(date).split('-').map(Number); return `${m}/${d}`; }
function renderHistoryChart() {
  const slot = containerEl && containerEl.querySelector('#emHistorySlot');
  if (!slot) return;
  const points = loadCompletionHistory()
    .filter(r => r && typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && typeof r.pct === 'number')
    .map(r => ({ date: r.date, v: r.pct }));
  if (points.length < 2) { slot.innerHTML = ''; return; }
  const first = points[0], last = points[points.length - 1];
  const diff = Math.round((last.v - first.v) * 10) / 10;
  const f1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const summary = tpl(t('{d1} {v1}% → {d2} {v2}%（{sign}{diff}ポイント）', '{d1} {v1}% → {d2} {v2}% ({sign}{diff} pts)'), { d1: histMd(first.date), v1: f1(first.v), d2: histMd(last.date), v2: f1(last.v), sign: diff >= 0 ? '+' : '', diff: f1(diff) });
  slot.innerHTML = `
    <details class="em-history">
      <summary><svg class="inline-icon" width="15" height="15"><use href="#i-calendar"/></svg><span class="em-history-title">${t('達成率の推移', 'Completion trend')}</span><span class="em-history-sum">${escapeHtml(summary)}</span></summary>
      ${historyChartSvg(points)}
      <p class="em-history-note">${tpl(t('開いた日ごとに1件記録しています（{n}日分）', 'Recorded once per day you open this page ({n} days)'), { n: points.length })}</p>
    </details>`;
}

/* 折りたたんでいても、有効な絞り込みの件数と［クリア］を見せる */
function renderFilterSummary(shown) {
  const n = activeSelectFilterCount();
  const badge = containerEl.querySelector('#emFilterBadge');
  if (badge) { badge.hidden = n === 0; badge.textContent = String(n); }
  const row = containerEl.querySelector('#emFilterActiveRow');
  if (!row) return;
  const active = isFilterActive();
  row.hidden = !active;
  if (active) {
    containerEl.querySelector('#emFilterActiveText').innerHTML = tpl(t('絞り込み中：<b class="em-stat-num">{shown}</b> / {total}件', 'Filtered: <b class="em-stat-num">{shown}</b> / {total}'), { shown, total: EMOTES.length });
  }
}

/* ================================================================
   🏆 称号（実績）パネル
   ================================================================ */
function renderTitlesPanel(stats) {
  const { earned, newly } = checkTitles(stats);
  if (newly.length === 1) {
    showEmToast(tpl(t('称号「{name}」を獲得！', 'Title unlocked: {name}!'), { name: L(newly[0]) }));
  } else if (newly.length > 1) {
    const names = newly.map(L).join(CURRENT_LANG === 'en' ? ', ' : '、');
    showEmToast(tpl(t('称号を{n}個獲得！ {names}', '{n} titles unlocked! {names}'), { n: newly.length, names }));
  }
  // 称号の一覧は称号一覧（#/titles）へ移した。ここでは獲得数の案内だけを最新にする
  refreshTitleLinks(containerEl);
}

/* ================================================================
   簡易トースト通知（称号解除時のみ使用）
   ================================================================ */
function showEmToast(msg) {
  const el = document.createElement('div');
  el.className = 'em-toast';
  el.textContent = msg.replace(/<[^>]*>/g, ''); // タグを含まないプレーンテキストのみ表示
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 2600);
}

/* ================================================================
   🎉 「1年前の今日」バナー
   ================================================================ */
function initOneYearAgoBanner() {
  const slot = containerEl.querySelector('#emOneYearAgoBannerSlot');
  if (!slot) return;
  if (isOneYearAgoBannerDismissedToday()) return;
  const found = findOneYearAgoAcquisition();
  if (!found) return;
  const name = escapeHtml(emoteName(found.emote));
  const icon = '<svg class="inline-icon" width="14" height="14"><use href="#i-sparkle"/></svg>';
  const ja = `${icon} ${found.yearsAgo}年前の今日、『{name}』を記録しました`;
  const en = found.yearsAgo === 1
    ? `${icon} You logged “{name}” exactly {years} year ago today`
    : `${icon} You logged “{name}” exactly {years} years ago today`;
  const msg = tpl(t(ja, en), { years: found.yearsAgo, name });
  slot.innerHTML = `
    <div class="em-oya-banner" id="emOneYearAgoBanner" role="status">
      <span class="em-oya-text">${msg}</span>
      <button class="em-oya-close" type="button" onclick="window.__emoteDismissOneYearAgoBanner()" aria-label="${escapeHtml(t('閉じる', 'Dismiss'))}"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></button>
    </div>`;
}
function handleDismissOneYearAgoBanner() {
  dismissOneYearAgoBanner();
  const el = containerEl.querySelector('#emOneYearAgoBannerSlot');
  if (el) el.innerHTML = '';
}

/* ================================================================
   📅 入手履歴モーダル
   js/chrome/dash-modal.js と同じ方針：document.body直下にオーバーレイを
   1つだけ生成し、classList('open')の付け外しだけで開閉する（フォーカス
   トラップなし＝既存chromeモーダルと同水準の簡易実装。詳細はファイル冒頭コメント）。
   ================================================================ */
function buildAcquireLogModal() {
  removeAcquireLogModal();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'emAcquireLogModalOverlay';
  overlay.addEventListener('click', e => { if (e.target === overlay) closeAcquireLog(); });
  overlay.innerHTML = `
    <div class="modal-card em-acquire-log-card">
      <button type="button" class="modal-close-btn" id="emAcquireLogCloseBtn"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></button>
      <div class="modal-title">${t('入手履歴', 'Acquisition History')}</div>
      <div class="em-log-hint">${t('所持レベルにチェックを入れた日時を自動で記録します。チェックを外すと記録も消えます。', 'Records the date and time you checked off each level as owned. Unchecking a level removes its record.')}</div>
      <div id="emAcquireLogBody"></div>
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById('emAcquireLogCloseBtn').addEventListener('click', closeAcquireLog);
}
function removeAcquireLogModal() {
  const el = document.getElementById('emAcquireLogModalOverlay');
  if (el) el.remove();
}
function openAcquireLog() {
  renderAcquireLogBody();
  document.getElementById('emAcquireLogModalOverlay')?.classList.add('open');
}
function closeAcquireLog() {
  document.getElementById('emAcquireLogModalOverlay')?.classList.remove('open');
}
// ログ1件の削除。所持データ（OWNED_KEY）は変更しない＝所持状態はそのまま残る
// （元実装と同じく、ここではrenderList()を呼ばずログ表示だけを更新する）
function handleRemoveAcquireLogEntry(key) {
  const log = loadAcquireLog();
  const rec = log[key];
  if (rec) removeEmoteAcquireRecord(rec.emoteId, rec.level);
  renderAcquireLogBody();
}
function renderAcquireLogBody() {
  const body = document.getElementById('emAcquireLogBody');
  if (!body) return;
  const log = loadAcquireLog();
  const entries = Object.keys(log).map(key => {
    const rec = log[key];
    const e = EMOTES.find(x => x.id === rec.emoteId);
    return e ? { key, emote: e, level: rec.level, at: rec.at } : null;
  }).filter(Boolean);

  if (entries.length === 0) {
    body.innerHTML = `<div class="em-log-empty">${t('まだ記録がありません。<br>エモートのレベルに所持チェックを入れると、ここに記録されます。', 'No records yet.<br>Checking off an emote level as owned will add it here.')}</div>`;
    return;
  }
  entries.sort((a, b) => new Date(b.at) - new Date(a.at));
  const rowsHtml = entries.map(entry => `
    <div class="em-log-row">
      <div class="em-log-row-icon">
        <img src="${entry.emote.img}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('em-img-fallback')">
        <span class="em-log-row-icon-fallback"><svg class="inline-icon" width="16" height="16"><use href="#i-masks"/></svg></span>
      </div>
      <div class="em-log-row-info">
        <div class="em-log-row-name">${escapeHtml(emoteName(entry.emote))} <span class="em-log-row-level">Lv${entry.level}</span></div>
        <div class="em-log-row-meta">${fmtAcquireLogDate(entry.at)}</div>
      </div>
      <button type="button" class="pf-icon-btn pf-row-btn-danger" onclick="window.__emoteRemoveAcquireLogEntry('${entry.key}')" title="${escapeHtml(t('記録を削除', 'Delete record'))}" aria-label="${escapeHtml(t('記録を削除', 'Delete record'))}"><svg class="inline-icon" width="14" height="14"><use href="#i-close"/></svg></button>
    </div>`).join('');
  body.innerHTML = `
    <div class="em-log-row-list">${rowsHtml}</div>
    <div class="em-log-count">${tpl(t('記録件数：<b class="em-stat-num">{n}</b>件', '<b class="em-stat-num">{n}</b> record(s)'), { n: entries.length })}</div>`;
}

/* ================================================================
   スコープ付きスタイル注入（features/item/category-view.js と同じ方針：
   mount毎の再注入を防ぐSTYLE_IDガード付き。tokens/chromeは触らず、この
   機能専用のトークン・見た目はすべて .emote-view 配下に閉じる）
   ================================================================ */
function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
:where(.emote-view *, .emote-view *::before, .emote-view *::after) { margin: 0; padding: 0; box-sizing: border-box; }
.emote-view {
  --bg: #F2F2F7; --card: #FFFFFF; --sep: rgba(60,60,67,0.12);
  --orange: #FF9500; --orange-d: #FF6200; --orange-bg: rgba(255,149,0,0.10);
  --blue: #007AFF; --blue-bg: rgba(0,122,255,0.08);
  --own-all-blue: #0062CC; --blue-solid: #0062CC; --focus-ring: #CC4B00;
  --green: #34C759; --green-bg: rgba(52,199,89,0.10); --red: #FF3B30;
  --text: #1C1C1E; --text-2: #8E8E93; --text-3: #C7C7CC;
  --r: 16px; --r-sm: 10px;
  /* 🩹 このルート要素自身に必ずbackgroundを持たせる。#app-root/bodyは
     ハブ共通の--hub-bgトークンなので、ここで明示しないとカード間の
     余白・ページ上下の隙間からハブのダーク配色（濃紺寄り）が透けて見え、
     元実装の純黒(#000)と食い違う。 */
  background: var(--bg);
  min-height: 100vh;
}
[data-theme="dark"] .emote-view {
  --bg: #000000; --card: #1C1C1E; --sep: rgba(255,255,255,0.14);
  --orange: #FF9F0A; --orange-bg: rgba(255,159,10,0.18);
  --blue: #0A84FF; --blue-bg: rgba(10,132,255,0.16);
  --own-all-blue: #4DA3FF; --focus-ring: var(--orange);
  --green: #30D158; --green-bg: rgba(48,209,88,0.16); --red: #FF453A;
  --text: #F2F2F7; --text-2: #98989D; --text-3: #636366;
}
/* 🩹 入手履歴モーダルはjs/chrome/dash-modal.jsと同じ方針でdocument.body直下へ
   直接appendされ、.emote-viewの子孫にならない（コンテナがmount/unmountで
   入れ替わってもモーダルの開閉状態を保てるようにするための設計）。この
   結果、カスタムプロパティ(--orange/--orange-bg)は.emote-view配下にしか
   継承されず、モーダル側では未定義のまま(var()が解決できずスタイル無視)
   になる。star-candle.cssの.sc-shard-cal-cardと同じ対処として、モーダル
   カード自身(.em-acquire-log-card)にも同じトークンを再定義し、閉じる
   ボタンを元実装のicon-chip配色(オレンジ)に合わせる
   （共有chrome.cssの.modal-close-btn自体は他ツールと共通のため変更しない）。 */
.em-acquire-log-card { --orange: #FF9500; --orange-bg: rgba(255,149,0,0.10); }
[data-theme="dark"] .em-acquire-log-card { --orange: #FF9F0A; --orange-bg: rgba(255,159,10,0.18); }
.em-acquire-log-card .modal-close-btn { background: var(--orange-bg); color: var(--orange); }
.emote-view * { box-sizing: border-box; }
.emote-view .em-wrap { max-width: 720px; margin: 0 auto; padding: 0 16px; }
@media (min-width: 850px) { .emote-view .em-wrap { max-width: 960px; } }

/* このビュー内での.inline-icon既定色（共有chrome.cssのcurrentColor継承ではなく、
   元実装通り既定オレンジ＋.ok・.warn修飾を使う。詳細度で共有ルールに勝つ） */
.emote-view .inline-icon { stroke: var(--orange); fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; vertical-align: -3px; color: var(--orange); }
.emote-view .inline-icon.ok { stroke: var(--green); color: var(--green); }
.emote-view .em-stat-num { color: var(--text); font-weight: 700; }
.emote-view .em-pct-unit { font-size: 0.55em; font-weight: 600; opacity: 0.72; margin-left: 1px; }

/* ── ヘッダーカード（全体達成率／案内人エモート達成率） ── */
.emote-view .em-header-card {
  background: var(--card); border-radius: var(--r); padding: 20px; margin-top: 4px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.07), 0 0.5px 1px rgba(0,0,0,0.04);
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
}
/* 全体カード: 上段（数字）＋進捗バー＋次の一歩＋案内人の細い1行 */
.emote-view .em-header-card-main { flex-direction: column; align-items: stretch; gap: 0; }
.emote-view .em-header-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.emote-view .em-progress { height: 8px; margin-top: 14px; border-radius: 4px; background: var(--bg); overflow: hidden; }
.emote-view .em-progress i { display: block; height: 100%; width: 0; border-radius: 4px; background: var(--orange); transition: width 0.35s cubic-bezier(0.25, 1, 0.5, 1); }
.emote-view .em-next { margin-top: 10px; font-size: 13px; line-height: 1.6; color: var(--text-2); letter-spacing: 0.02em; }
.emote-view .em-next-title { margin-top: 2px; }
.emote-view .em-next[hidden] { display: none; }
.emote-view .em-next .inline-icon { vertical-align: -3px; }
.emote-view .em-guide-row {
  display: flex; align-items: center; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 0.5px solid var(--sep);
  font-size: 12.5px; color: var(--text-2); letter-spacing: 0.02em;
}
.emote-view .em-guide-row-label { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: var(--text); flex-shrink: 0; }
.emote-view .em-guide-row-count { flex-shrink: 0; }
.emote-view .em-guide-row-bar { flex: 1; min-width: 40px; height: 5px; border-radius: 3px; background: var(--bg); overflow: hidden; }
.emote-view .em-guide-row-bar i { display: block; height: 100%; width: 0; background: var(--blue); border-radius: 3px; }
.emote-view .em-guide-row-pct { font-weight: 800; color: var(--blue); font-variant-numeric: tabular-nums; flex-shrink: 0; }
@media (max-width: 380px) { .emote-view .em-guide-row-count { display: none; } }
.emote-view .em-header-info { display: flex; align-items: center; gap: 12px; }
.emote-view .em-header-icon { width: 44px; height: 44px; background: var(--bg); border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.emote-view .em-header-name { font-size: 18px; font-weight: 700; }
.emote-view .em-header-count { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.emote-view .em-header-pct { font-size: 24px; font-weight: 800; color: var(--orange); }

/* ── 称号パネル ── */
.emote-view .em-titles-panel { background: var(--card); border-radius: var(--r); padding: 14px 16px; margin-top: 12px; box-shadow: 0 1px 4px rgba(0,0,0,0.07), 0 0.5px 1px rgba(0,0,0,0.04); }
.emote-view .em-titles-panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.emote-view .em-titles-count { font-size: 12px; font-weight: 700; color: var(--text-2); }
.emote-view .em-titles-chip-row { display: flex; flex-wrap: wrap; gap: 8px; }
.emote-view .em-title-chip { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 7px 12px; font-size: 12.5px; font-weight: 700; background: var(--green-bg); color: var(--green); }
.emote-view .em-title-chip-icon { font-size: 14px; line-height: 1; display: inline-flex; }
.emote-view .em-title-chip.locked { background: var(--bg); color: var(--text-3); font-weight: 600; }

/* ── 「1年前の今日」バナー ── */
.emote-view .em-oya-banner { background: var(--orange-bg); color: var(--orange-d); border-radius: var(--r); padding: 12px 14px; margin-top: 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 600; line-height: 1.5; }
.emote-view .em-oya-text { flex: 1; }
.emote-view .em-oya-close { background: none; border: none; color: inherit; font-size: 15px; font-weight: 700; cursor: pointer; padding: 2px 6px; line-height: 1; opacity: 0.7; flex-shrink: 0; }
.emote-view .em-oya-close:hover { opacity: 1; }
.emote-view .em-oya-close:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; }

/* ── 検索・絞り込みパネル ── */
.emote-view .em-control-panel { background: var(--card); border-radius: var(--r); padding: 16px; margin-top: 12px; box-shadow: 0 1px 4px rgba(0,0,0,0.07), 0 0.5px 1px rgba(0,0,0,0.04); display: flex; flex-direction: column; gap: 12px; }
.emote-view .em-control-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.emote-view .em-control-label { font-size: 12px; font-weight: 600; color: var(--text-2); min-width: 60px; }
.emote-view .em-select-box { background: var(--bg); border: none; padding: 8px 12px; border-radius: var(--r-sm); font-size: 13px; color: var(--text); font-weight: 500; outline: none; flex: 1; min-width: 120px; font-family: inherit; }
.emote-view .em-select-box:focus { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
.emote-view .em-search-input { font-size: 16px; }
.emote-view .em-search-input::placeholder { color: var(--text-3); }
.emote-view .em-control-reset-row { justify-content: flex-end; }
.emote-view .em-search-row { flex-wrap: nowrap; }
.emote-view .em-search-row .em-search-input { min-width: 0; }
.emote-view .em-filter-toggle {
  display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; min-height: 40px; padding: 8px 12px;
  border: 0; border-radius: var(--r-sm); background: var(--bg); color: var(--text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer;
}
.emote-view .em-filter-toggle[aria-expanded="true"] { background: var(--orange-bg); color: var(--orange-d); }
.emote-view .em-filter-toggle:active { transform: scale(0.96); }
.emote-view .em-filter-toggle:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.emote-view .em-filter-badge { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--orange); color: #fff; font-size: 11px; font-weight: 800; line-height: 18px; text-align: center; }
.emote-view .em-filter-badge[hidden] { display: none; }
.emote-view .em-filter-active-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--text-2); }
.emote-view .em-filter-active-row[hidden], .emote-view .em-filter-body[hidden] { display: none; }
.emote-view .em-filter-body { display: flex; flex-direction: column; gap: 12px; padding-top: 4px; border-top: 0.5px solid var(--sep); padding-top: 12px; animation: emOpen 0.22s cubic-bezier(0.25, 1, 0.5, 1); }
@keyframes emOpen { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.emote-view .em-bulk-confirm { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; width: 100%; padding: 10px 12px; border-radius: var(--r-sm); background: var(--blue-bg); font-size: 13px; font-weight: 700; color: var(--text); }
.emote-view .em-bulk-confirm span { flex: 1; min-width: 160px; }
.emote-view .em-bulk-confirm-btn, .emote-view .em-bulk-cancel-btn { min-height: 36px; padding: 7px 14px; border: 0; border-radius: var(--r-sm); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.emote-view .em-bulk-confirm-btn { background: var(--blue-solid); color: #fff; }
.emote-view .em-bulk-cancel-btn { background: var(--card); color: var(--text); }
.emote-view .em-bulk-confirm-btn:active, .emote-view .em-bulk-cancel-btn:active { transform: scale(0.96); }
.emote-view .em-clear-filters-btn { background: var(--bg); border: none; color: var(--blue); border-radius: var(--r-sm); padding: 8px 14px; font-size: 13px; font-weight: 600; cursor: pointer; font-family: inherit; transition: background 0.15s; }
.emote-view .em-clear-filters-btn:active { background: var(--sep); }
.emote-view .em-clear-filters-btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.emote-view .em-bulk-own-btn { width: 100%; background: var(--blue-solid); color: #fff; border: none; border-radius: var(--r-sm); padding: 10px 14px; font-size: 13px; font-weight: 700; text-align: center; cursor: pointer; font-family: inherit; }
.emote-view .em-bulk-own-btn:active { transform: scale(0.98); }
.emote-view .em-bulk-own-btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

/* ── 達成率シェア・入手履歴を開くボタン（feature-btn） ── */
.emote-view .em-empty-guide { margin: 8px 0 0; padding: 11px 14px; border-radius: var(--r); background: var(--card); font-size: 13px; line-height: 1.6; color: var(--text); }
.emote-view .em-empty-guide[hidden] { display: none; }
.emote-view .em-feature-btn { width: 100%; box-sizing: border-box; background: var(--card); border: none; border-radius: var(--r); padding: 12px 14px; margin-top: 6px; text-align: left; display: flex; flex-direction: row; align-items: center; gap: 10px; cursor: pointer; font-family: inherit; color: var(--text); }
.emote-view .em-feature-btn::after { content: '›'; margin-left: auto; font-size: 18px; line-height: 1; color: var(--text-2); }
.emote-view .em-feature-btn:active { transform: scale(0.985); }
.emote-view .em-feature-icon { display: inline-flex; color: var(--text-2); }
.emote-view .em-feature-icon .inline-icon { width: 18px; height: 18px; stroke: currentColor; }
.emote-view .em-feature-label { font-size: 14px; font-weight: 600; color: var(--text); }

/* ── 一覧見出し・表示切替 ── */
.emote-view .em-list-header-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 22px 4px 8px; }
.emote-view .em-list-header-row-controls { padding-top: 0; justify-content: flex-end; }
.emote-view .em-sec-label { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.6px; color: var(--text-2); }
.emote-view .em-view-toggle { display: flex; background: var(--bg); border-radius: 999px; padding: 3px; gap: 2px; flex-shrink: 0; }
.emote-view .em-view-toggle-btn { font-size: 12px; font-weight: 600; color: var(--text-2); padding: 7px 12px; border-radius: 999px; transition: background 0.15s, color 0.15s; border: none; background: none; cursor: pointer; font-family: inherit; }
.emote-view .em-view-toggle-btn.active { background: var(--card); color: var(--text); font-weight: 700; box-shadow: 0 1px 3px rgba(0,0,0,0.12); }
.emote-view .em-grid-cols-select { background: var(--bg); border: none; padding: 6px 10px; border-radius: 999px; font-size: 12px; color: var(--text-2); font-weight: 600; outline: none; flex-shrink: 0; font-family: inherit; }

/* ── グリッド表示 ── */
.emote-view .em-grid { display: none; grid-template-columns: repeat(auto-fill, minmax(82px, 1fr)); gap: 10px; align-items: start; }
.emote-view .em-tile { display: flex; flex-direction: column; gap: 5px; }
.emote-view .em-tile-frame { position: relative; aspect-ratio: 1 / 1; overflow: hidden; background: var(--card); border-radius: var(--r-sm); border: 2px solid transparent; box-shadow: 0 1px 4px rgba(0,0,0,0.07), 0 0.5px 1px rgba(0,0,0,0.04); }
.emote-view .em-tile-frame.is-complete { border-color: var(--green); }
.emote-view .em-tile-img-wrap { position: absolute; inset: 0; z-index: 1; display: flex; align-items: center; justify-content: center; background: var(--bg); transition: filter 0.15s; }
/* 1レベルでも持っていればカラー。グレーは未所持（0レベル）の時だけ */
.emote-view .em-tile-frame.is-none .em-tile-img-wrap { filter: grayscale(1) opacity(0.4); }
.emote-view .em-tile-img-wrap img { width: 100%; height: 100%; object-fit: contain; padding: 14%; display: block; }
.emote-view .em-tile-img-wrap.em-img-fallback img { display: none; }
.emote-view .em-tile-fallback { display: none; }
.emote-view .em-tile-img-wrap.em-img-fallback .em-tile-fallback { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; }
.emote-view .em-tile-levels { position: absolute; bottom: 5px; left: 0; right: 0; z-index: 2; display: flex; justify-content: center; flex-wrap: wrap; gap: 4px; padding: 0 4px; }
.emote-view .em-tile-lv-dot { width: 11px; height: 11px; border-radius: 50%; flex-shrink: 0; background: rgba(255,255,255,0.9); border: 1px solid var(--text-3); cursor: pointer; position: relative; padding: 0; }
.emote-view .em-tile-lv-dot::before { content: ''; position: absolute; inset: -7px; }
/* 一部所持のタイルの所持数（例: 3/4）。コンプリートは緑の枠で示すので出さない */
.emote-view .em-tile-count {
  position: absolute; right: 4px; bottom: 21px; z-index: 2; padding: 1px 5px; border-radius: 6px;
  background: rgba(28,28,30,0.72); color: #fff; font-size: 10.5px; font-weight: 700; line-height: 1.4; font-variant-numeric: tabular-nums; letter-spacing: 0.02em;
}
.emote-view .em-tile-lv-dot.is-owned { background: var(--green); border-color: var(--green); }
.emote-view .em-tile-lv-dot:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.emote-view .em-tile-own-all-btn { position: absolute; top: 3px; right: 3px; z-index: 3; width: 18px; height: 18px; border-radius: 50%; background: var(--blue-solid); border: none; color: #fff; font-size: 10px; font-weight: 700; line-height: 1; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(0,0,0,0.35); cursor: pointer; padding: 0; }
.emote-view .em-tile-own-all-btn::before { content: ''; position: absolute; inset: -6px; }
.emote-view .em-tile-own-all-btn:active { transform: scale(0.9); }
.emote-view .em-tile-own-all-btn.is-complete { background: var(--text-3); }
.emote-view .em-tile-own-all-btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.emote-view .em-tile-guide-badge { position: absolute; top: 3px; left: 3px; z-index: 3; width: 18px; height: 18px; border-radius: 50%; background: rgba(28,28,30,0.82); color: #fff; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(0,0,0,0.35); }
.emote-view .em-tile-guide-badge .inline-icon { stroke: #fff; color: #fff; }
.emote-view .em-tile-recent-badge { position: absolute; top: 3px; left: 50%; transform: translateX(-50%); z-index: 3; width: 18px; height: 18px; border-radius: 50%; background: var(--orange); color: #fff; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(0,0,0,0.35); }
.emote-view .em-tile-name { font-size: 10.5px; line-height: 1.3; text-align: center; color: var(--text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; padding: 0 1px; text-decoration: none; }
.emote-view .em-tile-name:hover { text-decoration: underline; }

/* ── リスト表示 ── */
.emote-view .em-list { display: flex; flex-direction: column; gap: 8px; }
.emote-view .em-card { background: var(--card); border-radius: var(--r); padding: 14px 16px; box-shadow: 0 1px 4px rgba(0,0,0,0.07), 0 0.5px 1px rgba(0,0,0,0.04); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; transition: background 0.2s; }
.emote-view .em-card.is-complete { background: rgba(52,199,89,0.05); }
.emote-view .em-card-icon { width: 44px; height: 44px; border-radius: var(--r-sm); flex-shrink: 0; background: var(--bg); display: flex; align-items: center; justify-content: center; overflow: hidden; position: relative; transition: filter 0.15s; }
.emote-view .em-card.is-none .em-card-icon { filter: grayscale(1) opacity(0.5); }
.emote-view .em-card-icon img { width: 100%; height: 100%; object-fit: contain; padding: 12%; display: block; }
.emote-view .em-card-icon.em-img-fallback img { display: none; }
.emote-view .em-card-icon-fallback { display: none; }
.emote-view .em-card-icon.em-img-fallback .em-card-icon-fallback { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; }
.emote-view .em-info { min-width: 140px; flex: 1; }
.emote-view .em-name { display: block; font-size: 15px; font-weight: 600; color: var(--text); text-decoration: none; }
.emote-view .em-name:hover { text-decoration: underline; }
.emote-view .em-name-en { font-size: 11px; color: var(--text-2); margin-top: 2px; }
.emote-view .em-sub { font-size: 12px; color: var(--text-2); margin-top: 3px; }
.emote-view .em-card.is-complete .em-sub { color: var(--green); font-weight: 600; }
.emote-view .em-guide-badge { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 700; color: #fff; background: rgba(28,28,30,0.82); border-radius: 999px; padding: 2px 8px; margin-top: 4px; white-space: nowrap; }
.emote-view .em-guide-badge .inline-icon { stroke: #fff; color: #fff; }
.emote-view .em-recent-badge { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 700; color: var(--orange-d); background: var(--orange-bg); border-radius: 999px; padding: 2px 8px; margin-top: 4px; white-space: nowrap; }
.emote-view .em-guide-badge + .em-recent-badge { margin-left: 6px; }
.emote-view .em-lv-row { display: flex; gap: 6px; flex-shrink: 0; flex-wrap: wrap; }
.emote-view .em-lv-btn { width: 34px; height: 34px; border-radius: 50%; background: var(--bg); color: var(--text-2); font-size: 13px; font-weight: 700; display: flex; align-items: center; justify-content: center; border: 2px solid transparent; transition: all 0.12s; cursor: pointer; font-family: inherit; padding: 0; }
.emote-view .em-lv-btn:active { transform: scale(0.9); }
.emote-view .em-lv-btn.is-owned { background: var(--green-bg); color: var(--green); border-color: var(--green); }
.emote-view .em-lv-btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.emote-view .em-own-all-btn { display: flex; align-items: center; gap: 4px; flex-shrink: 0; background: var(--blue-bg); color: var(--own-all-blue); border: none; border-radius: 999px; padding: 7px 12px; font-size: 12px; font-weight: 700; white-space: nowrap; cursor: pointer; font-family: inherit; }
.emote-view .em-own-all-btn:active { transform: scale(0.95); }
.emote-view .em-own-all-btn.is-complete { background: var(--bg); color: var(--text-2); }
.emote-view .em-own-all-btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

.emote-view .em-empty-message { grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--text-2); font-size: 14px; background: var(--card); border-radius: var(--r); }

/* ── 入手履歴モーダルの内容（オーバーレイ自体は共有chrome.cssの.modal-overlay・.modal-card） ── */
.em-log-hint { font-size: 12.5px; color: var(--hub-text-2); line-height: 1.5; margin-top: -4px; }
.em-log-row-list { display: flex; flex-direction: column; margin-top: 10px; }
.em-log-row { display: flex; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 0.5px solid var(--hub-sep); }
.em-log-row:last-child { border-bottom: none; }
.em-log-row-icon { width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0; background: var(--hub-bg); display: flex; align-items: center; justify-content: center; overflow: hidden; position: relative; }
.em-log-row-icon img { width: 100%; height: 100%; object-fit: contain; padding: 12%; display: block; }
.em-log-row-icon.em-img-fallback img { display: none; }
.em-log-row-icon-fallback { display: none; }
.em-log-row-icon.em-img-fallback .em-log-row-icon-fallback { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; }
.em-log-row-info { flex: 1; min-width: 0; }
.em-log-row-name { font-size: 14px; font-weight: 600; color: var(--hub-text); }
.em-log-row-level { font-size: 11.5px; font-weight: 700; color: #FF9500; margin-left: 2px; }
.em-log-row-meta { font-size: 11.5px; color: var(--hub-text-2); margin-top: 2px; }
.em-log-empty { font-size: 12.5px; color: var(--hub-text-2); padding: 10px 2px; line-height: 1.6; }
.em-log-count { text-align: right; font-size: 11.5px; color: var(--hub-text-2); margin-top: 10px; }
.em-log-count .em-stat-num { color: var(--hub-text); font-weight: 700; }

/* 精霊ツリー管理へのリンク */
.emote-view .em-tree-link { display: inline-flex; align-items: center; gap: 3px; margin-top: 4px; padding: 2px 0; font-size: 12px; font-weight: 600; color: var(--blue); text-decoration: none; letter-spacing: 0.02em; }
.emote-view .em-guide-badge + .em-tree-link, .emote-view .em-recent-badge + .em-tree-link { margin-left: 8px; }
.emote-view .em-tree-link .inline-icon { stroke: var(--blue); color: var(--blue); vertical-align: 0; }
.emote-view .em-tree-link:hover { text-decoration: underline; }
.emote-view .em-tree-link:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; border-radius: 4px; }
/* エリア別 */
.emote-view .em-area-group { display: flex; flex-direction: column; gap: 8px; }
.emote-view .em-area-group + .em-area-group { margin-top: 14px; }
.emote-view .em-area-head { display: flex; align-items: baseline; gap: 8px; padding: 0 4px; }
.emote-view .em-area-name { font-size: 15px; font-weight: 800; color: var(--text); }
.emote-view .em-area-count { font-size: 12px; color: var(--text-2); }
.emote-view .em-area-stat { margin-left: auto; font-size: 12px; color: var(--text-2); font-variant-numeric: tabular-nums; letter-spacing: 0.02em; }
.emote-view .em-area-stat b { color: var(--orange); font-weight: 800; }
.emote-view .em-area-bar { height: 4px; margin: 0 4px 2px; border-radius: 2px; background: var(--sep); overflow: hidden; }
.emote-view .em-area-bar i { display: block; height: 100%; background: var(--orange); border-radius: 2px; }
.emote-view .em-area-items { display: flex; flex-direction: column; gap: 8px; }
.emote-view .em-grid-cols-select[hidden] { display: none; }

/* 積み上げ入力のスイッチ */
.emote-view .em-list-header-row-controls { flex-wrap: wrap; }
.emote-view .em-fill-switch { display: inline-flex; align-items: center; gap: 7px; margin-right: auto; min-height: 36px; cursor: pointer; font-size: 12.5px; font-weight: 700; color: var(--text); letter-spacing: 0.02em; }
.emote-view .em-fill-switch input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.emote-view .em-fill-track { position: relative; width: 38px; height: 22px; border-radius: 11px; background: var(--text-3); flex-shrink: 0; transition: background 0.15s; }
.emote-view .em-fill-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.25); transition: transform 0.2s cubic-bezier(0.25, 1, 0.5, 1); }
.emote-view .em-fill-switch input:checked + .em-fill-track { background: var(--green); }
.emote-view .em-fill-switch input:checked + .em-fill-track::after { transform: translateX(16px); }
.emote-view .em-fill-switch input:focus-visible + .em-fill-track { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

/* 達成率の推移（折りたたみ） */
.emote-view .em-history { margin-top: 12px; background: var(--card); border-radius: var(--r); padding: 12px 16px; box-shadow: 0 1px 4px rgba(0,0,0,0.07), 0 0.5px 1px rgba(0,0,0,0.04); }
.emote-view .em-history summary { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-height: 28px; cursor: pointer; list-style: none; }
.emote-view .em-history summary::-webkit-details-marker { display: none; }
.emote-view .em-history-title { font-size: 14px; font-weight: 700; color: var(--text); }
.emote-view .em-history-sum { margin-left: auto; font-size: 12px; color: var(--text-2); font-variant-numeric: tabular-nums; letter-spacing: 0.02em; }
.emote-view .em-history[open] .em-hc-svg { animation: emOpen 0.22s cubic-bezier(0.25, 1, 0.5, 1); }
.emote-view .em-hc-svg { display: block; width: 100%; height: auto; margin-top: 10px; overflow: visible; }
.emote-view .em-hc-grid { stroke: var(--sep); stroke-width: 1; }
.emote-view .em-hc-axis { fill: var(--text-2); font-size: 10px; font-variant-numeric: tabular-nums; }
.emote-view .em-hc-area { fill: var(--orange); opacity: 0.12; }
.emote-view .em-hc-line { fill: none; stroke: var(--orange); stroke-width: 2.2; stroke-linejoin: round; stroke-linecap: round; }
.emote-view .em-hc-dot { fill: var(--card); stroke: var(--orange); stroke-width: 2; }
.emote-view .em-history-note { margin-top: 6px; font-size: 12px; color: var(--text-2); letter-spacing: 0.02em; }

.emote-view .em-snack-slot { position: fixed; left: 0; right: 0; bottom: calc(84px + env(safe-area-inset-bottom)); z-index: 2000; display: flex; justify-content: center; padding: 0 16px; pointer-events: none; }
.emote-view .em-snack {
  pointer-events: auto; display: flex; align-items: center; gap: 12px; max-width: 440px; padding: 10px 10px 10px 16px; border-radius: 14px;
  background: rgba(28,28,30,0.92); color: #fff; font-size: 14px; font-weight: 600; box-shadow: 0 8px 30px rgba(0,0,0,0.2);
  animation: emSnackIn 0.26s cubic-bezier(0.25, 1, 0.5, 1);
}
.emote-view .em-snack-text { line-height: 1.5; }
.emote-view .em-snack-btn { flex-shrink: 0; min-height: 36px; padding: 6px 12px; border: 0; border-radius: 10px; background: var(--orange); color: #fff; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.emote-view .em-snack-btn:active { transform: scale(0.96); }
@keyframes emSnackIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .emote-view .em-snack, .emote-view .em-filter-body { animation: iosFade 200ms ease; }
  .emote-view .em-progress i { transition: none; }
}
@media (prefers-contrast: more) {
  .emote-view .em-next, .emote-view .em-guide-row, .emote-view .em-filter-active-row { color: var(--text); }
  .emote-view .em-progress, .emote-view .em-guide-row-bar { border: 1px solid var(--text-2); }
}
.em-toast {
  position: fixed; left: 50%; bottom: calc(84px + env(safe-area-inset-bottom)); transform: translateX(-50%) translateY(10px);
  background: rgba(28,28,30,0.92); color: #fff; padding: 12px 20px; border-radius: 999px;
  font-size: 13.5px; font-weight: 600; z-index: 2000; opacity: 0; transition: opacity 0.25s, transform 0.25s;
  pointer-events: none; white-space: nowrap; max-width: 90vw; text-overflow: ellipsis; overflow: hidden;
}
.em-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
`;
  document.head.appendChild(style);
}
