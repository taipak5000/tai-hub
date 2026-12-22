/* ================================================================
   「他のツール」引き出し。一覧は全サイト共通の site-links.json
   （js/site-links.js）から取得して描画する。ハブ内にあるツールは#/ハッシュ
   リンク（SPA内遷移）、無いものは外部URL。現在開いているツールの強調表示は無い。
   「並び替え」ボタンで、一覧の中が並び替えの画面に切り替わる（2026-12-11。並びは js/site-links.js が保存）。
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from '../i18n.js';
import { navigate } from '../router.js';
import { initSiteLinks, refreshSiteLinks, getSiteLinks, siteLinkHref, siteLinkName, getReorderGroups, setToolOrder, isToolOrderCustom, TOOLS_ORDER_KEY } from '../site-links.js';
import { attachReorder } from './reorder-list.js';
import { refreshToLatest } from '../refresh.js';
import { pinButtonHtml, togglePin, onPinsChanged, MAX_PINS } from './pin-bar.js';
import { APP_VERSION, pendingVersions, onUpdateChanged, updateStatus, checkForUpdate } from '../app-update.js';
import { isCloudConfigured } from '../cloud-config.js';

let siteLinksStarted = false;

function t(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }

function ensureDom() {
  if (document.getElementById('toolsDrawerPanel')) return;
  const overlay = document.createElement('div');
  overlay.className = 'pf-drawer-overlay';
  overlay.id = 'toolsDrawerOverlay';
  overlay.addEventListener('click', close);
  document.body.appendChild(overlay);

  const drawer = document.createElement('aside');
  drawer.className = 'pf-drawer';
  drawer.id = 'toolsDrawerPanel';
  drawer.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
      <div class="pf-drawer-label"><svg class="inline-icon" width="20" height="20"><use href="#i-menu"/></svg> ${t('関連ツール', 'Related Tools')}</div>
      <button type="button" class="modal-close-btn" id="toolsDrawerCloseBtn" style="position:static;"><svg class="inline-icon" width="14" height="14"><use href="#i-close"/></svg></button>
    </div>
    <div class="pf-drawer-nav js-tools-nav"></div>`;
  document.body.appendChild(drawer);
  document.getElementById('toolsDrawerCloseBtn').addEventListener('click', close);
  renderNav();
}

// 起動時に1回だけ呼ぶ（site-dock.jsのrender()から）。キャッシュ済みの一覧を読み込み、
// 裏で最新を取得して端末に保存する（引き出しを開いていれば描画し直す）。
export function init() {
  if (siteLinksStarted) return;
  siteLinksStarted = true;
  initSiteLinks();
  refreshSiteLinks().then(changed => { if (changed) renderNav(); }).catch(() => renderNav());
  onUpdateChanged(renderNav); // 新しい版が見つかったら、下の更新ボタンを目立たせる
  onPinsChanged(renderNav); // ピン留めを変えたら、一覧のピンの状態を描き直す
  // 別のタブで並びを変えた時も追従する
  window.addEventListener('storage', e => { if (e.key === TOOLS_ORDER_KEY || e.key === null) renderNav(); });
}

// 一覧の描画先は .js-tools-nav すべて（引き出し＋ワイド画面の左サイドパネル）。
// 並び替えの画面を開いている一覧は、ドラッグの途中で描き直さないよう飛ばす（完了で通常の一覧に戻る）
export function renderNav() {
  document.querySelectorAll('.js-tools-nav').forEach(nav => { if (nav.dataset.reordering !== '1') renderNavInto(nav); });
}

function linkHtml(s) {
  const { href, hubRoute } = siteLinkHref(s);
  const link = `<a class="pf-drawer-link${s.child ? ' is-child' : ''}" href="${href}" data-hub-route="${hubRoute}">
      <svg class="inline-icon" width="19" height="19"><use href="#${s.icon}"/></svg>
      ${s.badgeTest ? `<span class="pf-drawer-badge-test">${t('test', 'test')}</span>` : ''} ${escapeHtml(siteLinkName(s, CURRENT_LANG))}
    </a>`;
  // 📌 ハブの中のツールには、画面の上へ留めるピンを付ける（js/chrome/pin-bar.js）
  return hubRoute ? `<div class="pf-drawer-row${s.child ? ' is-child' : ''}">${link}${pinButtonHtml(s.id)}</div>` : link;
}

// 🧪 test印のツールは一覧の最後にまとめ、見出しを押すと折りたためる（引き出しと左パネルで共通の設定。端末ごと）
const TEST_COLLAPSED_KEY = 'sky_tools_test_collapsed';
function testCollapsed() { try { return localStorage.getItem(TEST_COLLAPSED_KEY) === '1'; } catch (e) { return false; } }
function testGroupHtml(list) {
  if (!list.length) return '';
  const collapsed = testCollapsed();
  return `<div class="pf-drawer-test${collapsed ? ' is-collapsed' : ''}">
      <button type="button" class="pf-drawer-test-toggle js-test-toggle" aria-expanded="${!collapsed}">
        <span>${t('テスト中のツール', 'Tools in testing')}</span><span class="pf-drawer-test-count">${list.length}</span>
        <svg class="inline-icon pf-drawer-test-chev" width="15" height="15" aria-hidden="true"><use href="#i-chevron-down"/></svg>
      </button>
      <div class="pf-drawer-test-list">${list.map(linkHtml).join('')}</div>
    </div>`;
}

// 一覧の下のバージョン欄（inacro-note.com のメニュー下部にならった形）:
// 「バージョン ○○」＋確かめた結果（確認中…／✅ 最新版です／⚠️ 新版あり＋今すぐ更新／確認できませんでした＋再確認）
// ＋「最新に更新」（新版ありの時は「今すぐ更新」に置き換わる）＋「更新履歴」
function refreshHtml() {
  const pending = pendingVersions();
  const st = updateStatus();
  let statusHtml = '';
  if (st === 'checking') statusHtml = `<span class="hub-ver-status">${t('確認中…', 'Checking…')}</span>`;
  else if (st === 'latest') statusHtml = `<span class="hub-ver-status is-ok"><svg class="inline-icon" width="13" height="13" aria-hidden="true"><use href="#i-check"/></svg>${t('最新版です', 'Up to date')}</span>`;
  else if (st === 'stale') statusHtml = `<span class="hub-ver-status is-warn"><svg class="inline-icon" width="13" height="13" aria-hidden="true"><use href="#i-warning"/></svg>${t(`新版あり（Ver.${escapeHtml(pending[0].version)}）`, `New: Ver.${escapeHtml(pending[0].version)}`)}</span>`;
  else if (st === 'error') statusHtml = `<span class="hub-ver-status">${t('確認できませんでした', 'Could not check')}</span><button type="button" class="hub-ver-btn js-hub-recheck">${t('再確認', 'Retry')}</button>`;
  return `<div class="hub-refresh${pending.length ? ' has-update' : ''}">
      <p class="hub-ver-line"><span>${t('バージョン', 'Version')} <b>${escapeHtml(APP_VERSION)}</b></span>${statusHtml}</p>
      <div class="hub-ver-actions">
        <button type="button" class="hub-ver-btn${pending.length ? ' is-primary' : ''} js-hub-refresh">
          <svg class="inline-icon" width="14" height="14"><use href="#i-sync"/></svg> ${pending.length ? t('今すぐ更新', 'Update now') : t('最新に更新', 'Refresh')}
        </button>
        <button type="button" class="hub-ver-btn js-hub-changelog" data-open-changelog aria-haspopup="dialog">
          <svg class="inline-icon" width="14" height="14"><use href="#i-edit"/></svg>${t('更新履歴', 'Changelog')}
        </button>
      </div>
      <p class="hub-refresh-hint">${t('画面が古いままのときは「最新に更新」を押してください。保存したデータは消えません。', 'If the page looks out of date, tap Refresh. Your saved data is kept.')}</p>
    </div>`;
}

// ☁️ 一覧の下のログインの欄（js/cloud-sync.js。使える端末でだけ出す）。ログイン中かどうかは同期の状態のキーから読む
// （ここでは supabase-js を読まない）。押すとログイン画面（#/login）へ
function loginBlockHtml() {
  if (!isCloudConfigured()) return '';
  let st = {};
  try { st = JSON.parse(localStorage.getItem('taiHubCloudSync_v1')) || {}; } catch (e) { st = {}; }
  if (st.on) {
    return `<div class="hub-login is-on">
        <a class="hub-login-status" href="#/login" data-hub-route="#/login">
          <span class="hub-login-dot" aria-hidden="true"></span>
          <span class="hub-login-text"><b>${t('ログイン中', 'Signed in')}</b>${st.email ? `<small>${escapeHtml(st.email)}</small>` : ''}</span>
          <svg class="inline-icon" width="14" height="14" aria-hidden="true"><use href="#i-chevron-right"/></svg>
        </a>
        <p class="hub-login-hint">${t('記録は、ほかの端末と自動でそろいます。', 'Records sync with your other devices automatically.')}</p>
      </div>`;
  }
  return `<div class="hub-login">
      <a class="hub-login-btn" href="#/login" data-hub-route="#/login">${t('ログイン', 'Sign in')}</a>
      <p class="hub-login-hint">${t('ログインすると、どの端末でも同じ記録を使えます（試験中）。', 'Sign in to use the same records on any device (beta).')}</p>
    </div>`;
}

function renderNavInto(nav) {
  const links = getSiteLinks();
  if (!links) {
    nav.innerHTML = `<p style="font-size:12px;color:var(--hub-text-2);padding:4px 12px;">${t('ツール一覧を読み込めませんでした', 'Could not load the tool list')}</p>`;
    return;
  }
  nav.innerHTML = `
    <div class="pf-drawer-head-row">
      <button type="button" class="hub-search-open js-hub-search">
        <svg class="inline-icon" width="17" height="17"><use href="#i-search"/></svg><span>${t('まとめてさがす', 'Search everything')}</span>
      </button>
      <button type="button" class="pf-reorder-open js-tools-reorder" title="${t('ツールの並びを変える', 'Change the order of tools')}">
        <svg class="inline-icon" width="16" height="16" aria-hidden="true"><use href="#i-arrow-up-down"/></svg><span>${t('並び替え', 'Reorder')}</span>
      </button>
    </div>` + links.filter(s => !s.badgeTest || s.child).map(linkHtml).join('') + testGroupHtml(links.filter(s => s.badgeTest && !s.child)) + `
    ${loginBlockHtml()}
    ${refreshHtml()}`;
  nav.querySelector('.js-test-toggle')?.addEventListener('click', () => {
    const next = !testCollapsed();
    try { localStorage.setItem(TEST_COLLAPSED_KEY, next ? '1' : '0'); } catch (e) { /* noop */ }
    // 引き出しと左パネルの両方へ同じ状態を反映する（描き直さずにクラスだけ切り替える）
    document.querySelectorAll('.pf-drawer-test').forEach(g => {
      g.classList.toggle('is-collapsed', next);
      g.querySelector('.js-test-toggle')?.setAttribute('aria-expanded', String(!next));
    });
  });
  nav.querySelector('.js-tools-reorder').addEventListener('click', () => {
    nav.dataset.reordering = '1';
    renderReorderInto(nav);
    nav.querySelector('.js-reorder-done')?.focus({ preventScroll: true });
  });
  nav.querySelector('.js-hub-search').addEventListener('click', () => {
    close();
    import('./search-modal.js').then(m => m.open());
  });
  nav.querySelector('.js-hub-refresh').addEventListener('click', e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.lastChild.textContent = ` ${t('更新中…', 'Updating…')}`;
    // 新しい版が見つかっていれば、その版を目指す（読み込み直してもまだ前の版なら1回だけやり直す）
    const p = pendingVersions();
    refreshToLatest(p[0] && p[0].version);
  });
  nav.querySelector('.js-hub-recheck')?.addEventListener('click', () => checkForUpdate(true));
  nav.querySelectorAll('[data-pin]').forEach(b => b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const r = togglePin(b.dataset.pin);
    if (r === null) {
      import('../../features/shared/share-image.js').then(m => m.toast(t(`ピン留めは${MAX_PINS}つまでです。どれかを外してから留めてください`, `You can pin up to ${MAX_PINS} tools. Unpin one first.`), 3200));
    }
  }));
  nav.querySelector('.js-hub-changelog')?.addEventListener('click', close); // 引き出しは閉じてからポップアップを開く（開くのは app-update.js）
  nav.querySelectorAll('a[data-hub-route]').forEach(a => {
    const route = a.dataset.hubRoute;
    if (!route) return;
    a.addEventListener('click', e => {
      e.preventDefault();
      navigate(route.replace(/^#\//, ''), '');
      close();
    });
  });
}

/* ↕️ 並び替えの画面（関連ツール一覧の中で切り替える。引き出しと左パネルのどちらでも使える）。
   並べるのは「ツール＋兄弟機能」のまとまり（js/site-links.js の getReorderGroups）。動かすたびに保存し、
   ほかに出ている一覧（引き出し・左パネル）とピン留めのバーにすぐ反映する。 */
function reorderRowHtml(g) {
  const name = siteLinkName(g.tool, CURRENT_LANG);
  const kids = g.children.map(c => siteLinkName(c, CURRENT_LANG));
  return `<li class="pf-reorder-row" data-reorder-id="${escapeHtml(g.id)}">
      <span class="pf-reorder-grip" data-reorder-handle aria-hidden="true"><svg class="inline-icon" width="18" height="18"><use href="#i-grip"/></svg></span>
      <svg class="inline-icon pf-reorder-icon" width="18" height="18" aria-hidden="true"><use href="#${escapeHtml(g.tool.icon)}"/></svg>
      <span class="pf-reorder-name">${escapeHtml(name)}${kids.length ? `<small>${escapeHtml(t(`${kids.join('・')}も一緒`, `with ${kids.join(', ')}`))}</small>` : ''}</span>
      <button type="button" class="pf-reorder-move" data-reorder-move="up" aria-label="${escapeHtml(t(`${name}を上へ`, `Move ${name} up`))}"><svg class="inline-icon" width="15" height="15" aria-hidden="true"><use href="#i-chevron-up"/></svg></button>
      <button type="button" class="pf-reorder-move" data-reorder-move="down" aria-label="${escapeHtml(t(`${name}を下へ`, `Move ${name} down`))}"><svg class="inline-icon" width="15" height="15" aria-hidden="true"><use href="#i-chevron-down"/></svg></button>
    </li>`;
}

function renderReorderInto(nav) {
  nav._reorder?.destroy();
  const groups = getReorderGroups();
  const hasTest = (getSiteLinks() || []).some(s => s.badgeTest && !s.child);
  nav.innerHTML = `
    <div class="pf-reorder">
      <div class="pf-reorder-head">
        <p class="pf-reorder-title">${t('ツールの並び替え', 'Reorder tools')}</p>
        <button type="button" class="pf-reorder-done js-reorder-done">${t('完了', 'Done')}</button>
      </div>
      <p class="pf-reorder-hint">${t('左のつまみを上下にドラッグするか、矢印で1つずつ動かします。並びはこの端末に保存されます。', 'Drag the handle on the left, or use the arrows to move one step. The order is saved on this device.')}</p>
      <ul class="pf-reorder-list" aria-label="${t('ツールの並び', 'Tool order')}">${groups.map(reorderRowHtml).join('')}</ul>
      ${hasTest ? `<p class="pf-reorder-hint">${t('テスト中のツールは、これまでどおり一覧の最後にまとめて出します。', 'Tools in testing stay grouped at the end of the list.')}</p>` : ''}
      <button type="button" class="pf-reorder-reset js-reorder-reset"${isToolOrderCustom() ? '' : ' disabled'}>${t('最初の並びに戻す', 'Reset to default')}</button>
    </div>`;
  const list = nav.querySelector('.pf-reorder-list');
  const resetBtn = nav.querySelector('.js-reorder-reset');
  nav._reorder = attachReorder(list, {
    onChange: ids => {
      setToolOrder(ids);
      resetBtn.disabled = !isToolOrderCustom();
      renderNav(); // ほかの一覧（並び替え中でないもの）
    },
  });
  nav.querySelector('.js-reorder-done').addEventListener('click', () => exitReorder(nav));
  resetBtn.addEventListener('click', () => {
    setToolOrder(null);
    renderReorderInto(nav);
    renderNav();
    nav.querySelector('.js-reorder-reset')?.focus({ preventScroll: true });
  });
}

function exitReorder(nav, focus = true) {
  if (nav.dataset.reordering !== '1') return;
  nav._reorder?.destroy();
  nav._reorder = null;
  delete nav.dataset.reordering;
  renderNavInto(nav);
  if (focus) nav.querySelector('.js-tools-reorder')?.focus({ preventScroll: true });
}

export function open() {
  ensureDom();
  checkForUpdate(); // 開いた時にバージョン欄を新しくする（30分以内に確かめていれば何もしない）
  document.getElementById('toolsDrawerOverlay').classList.add('show');
  document.getElementById('toolsDrawerPanel').classList.add('mobile-open');
}

export function close() {
  // 引き出しを閉じたら、並び替えの画面も終える（次に開いた時は通常の一覧）
  const nav = document.querySelector('#toolsDrawerPanel .js-tools-nav');
  if (nav) exitReorder(nav, false);
  document.getElementById('toolsDrawerOverlay')?.classList.remove('show');
  document.getElementById('toolsDrawerPanel')?.classList.remove('mobile-open');
}
