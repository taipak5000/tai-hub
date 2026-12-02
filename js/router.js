/* ================================================================
   ハッシュベースのルーター。tai-info/index.html の showTab()/
   applyHashRoute()/hashchange パターン（<section>の表示切替）を、
   モジュール単位のマウント/アンマウントへ一般化したもの。

   GitHub Pages静的ホスティングにはサーバー側ルーティングが無いため
   pushStateではなくハッシュ方式を採用：どんなURLでも必ずindex.htmlに
   解決し、そこからJSがハッシュを見て正しいビューを組み立てる。
   ================================================================ */

import { ROUTES, DEFAULT_ROUTE } from './router-registry.js';
import { getStartRoute } from './state.js';
import { updateSiteFooter } from './site-footer.js';

let appRoot = null;
let currentRoute = null; // { toolKey, sub }
let currentEntry = null; // ROUTES[toolKey]

export function initRouter(rootEl) {
  appRoot = rootEl;
  window.addEventListener('hashchange', applyRoute);
}

export function startRouter() {
  applyRoute();
}

export function navigate(toolKey, sub) {
  const hash = '#/' + toolKey + (sub ? '/' + sub : '');
  if (location.hash === hash) { applyRoute(); return; }
  location.hash = hash;
}

function parseHashRoute() {
  // 旧サイトのコーデ共有リンク（item/#coord=<code>）は、ハブでは #/item/coord=<code> に読み替える
  if (/^#coord=/.test(location.hash)) history.replaceState(null, '', '#/item/' + location.hash.slice(1));
  const raw = location.hash.replace(/^#\/?/, '');
  const [toolKey, sub] = raw.split('/');
  return { toolKey: toolKey || '', sub: sub || '' };
}

function applyRoute() {
  let { toolKey, sub } = parseHashRoute();
  // 🏠 ハッシュ無しで開いた時だけ、設定した「起動時に開くツール」を使う（以後のURLにも反映する。
  // replaceStateはhashchangeを起こさないので二重マウントにならない）
  if (!toolKey) {
    const start = getStartRoute();
    if (start && ROUTES[start]) {
      toolKey = start; sub = '';
      history.replaceState(null, '', '#/' + start);
    }
  }
  if (!ROUTES[toolKey]) { toolKey = DEFAULT_ROUTE; sub = ''; }
  const entry = ROUTES[toolKey];

  if (currentEntry && currentEntry !== entry && typeof currentEntry.unmount === 'function') {
    currentEntry.unmount();
  }
  // ツールを描く外枠（#route-root）は、画面を切り替えるたびに新しい空の要素に取り替える。
  // ツールが外枠そのものに付けた処理（addEventListener）は innerHTML='' では消えず、開き直すたびに重なって
  // 1回のタップで2回動く不具合になっていた（再訪精霊データベースの「待っている」など。2026-12-02）
  const fresh = appRoot.cloneNode(false); // 子要素も処理も写さない（id・classだけ）
  appRoot.replaceWith(fresh);
  appRoot = fresh;
  updateSiteFooter(toolKey); // 共通フッターの参考リンクをこのツールのものにする（ページごとに変わるツールはmount後に差し替える）
  entry.mount(appRoot, sub);
  currentEntry = entry;
  currentRoute = { toolKey, sub };

  document.title = entry.title ? entry.title(sub) : 'tai-hub';
}

export function getCurrentRoute() {
  return currentRoute;
}
