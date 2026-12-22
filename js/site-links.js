/* ================================================================
   🧭 「関連ツール」一覧（「他のツール」引き出し）。
   一覧の元データは js/site-links-data.js（tai-hubが唯一の編集元）。以前は
   https://taipak5000.github.io/tai-item/site-links.json を起動のたびに取得していたが、
   独立サイトを閉じても動くよう同梱データに切り替えた（取得失敗で一覧が空になることが無い）。
   ※ルート名(#/<id>)はデータの id と一致させてある。ROUTESに無いidは旧サイトのURLへ
     フォールバックする。
   ================================================================ */
import { ROUTES } from './router-registry.js';
import { SITE_LINK_TOOLS } from './site-links-data.js';

// 一覧データ(site-links-data.js。独立サイトのサイドバーと共有)には載せていない、tai-hub内でだけ使うツール。
// afterId の直後に差し込む。
const HUB_ONLY_TOOLS = [
  { id: 'tai-nomacan-pro', afterId: 'tai-nomacan', icon: 'i-compass', ja: 'ノマキャン計算機プロ', en: 'Candle Calculator Pro', badgeTest: true },
  // デイリーチェックシート（2026-11-08にテスト機能として公開し、2026-11-22に正式なツールにした。楽譜づくりの位置に並ぶ）
  { id: 'daily-check', afterId: 'tai-score', icon: 'i-check', ja: 'デイリーチェックシート', en: 'Daily Checklist' },
  // 独立サイトを持たない、tai-hubで新しく作ったツール（2026-11-05）。星紡ぎカードの兄弟機能として、その下に並べる（2026-11-06〜）
  { id: 'friends', afterId: 'tai-card', icon: 'i-heart', ja: 'フレンド記念日', en: 'Friend Anniversaries', child: true },
  { id: 'recap', afterId: 'friends', icon: 'i-calendar', ja: 'ふりかえり', en: 'Recap', child: true },
  { id: 'titles', afterId: 'recap', icon: 'i-trophy', ja: '称号一覧', en: 'Titles', child: true },
  // Sky MBTI診断は公開前のため一覧に出さない。公開する時は次の1行を戻す（星紡ぎカードの兄弟機能として称号一覧の下）
  // { id: 'sky-mbti', afterId: 'titles', icon: 'i-sparkle', ja: 'Sky MBTI診断', en: 'Sky MBTI Quiz', child: true },
  // 第2弾（2026-11-06）
  // child: true＝親（afterIdのツール）の兄弟機能として、親のすぐ下に少し字下げして並べる（testの印があっても最後へ回さない）
  { id: 'coord-diary', afterId: 'item', icon: 'i-hanger', ja: 'コーデ日記', en: 'Outfit Diary', child: true },
  { id: 'wish-plan', afterId: 'coord-diary', icon: 'i-cart', ja: 'ほしいもの計画', en: 'Wishlist Plan', child: true },
  // データ引継ぎ（2026-12-22〜）: 設定・クレジットの兄弟機能として、その下に並べる（それまでは一覧の独立した1行。site-links-data.js からは外した）
  { id: 'data-transfer', afterId: 'tai-info', icon: 'i-sync', ja: 'データ引継ぎ', en: 'Data Transfer', child: true, searchJa: '引き継ぎ バックアップ 同期 ログイン' },
];

let tools = null;

/** 起動時に呼ぶ（同梱データをそのまま使う） */
export function initSiteLinks() {
  tools = SITE_LINK_TOOLS;
}

/** 以前はネットワークから最新の一覧を取得していた。今は同梱データだけなので、常に「変化なし」 */
export async function refreshSiteLinks() {
  return false;
}

/* ── ↕️ 並び替え（2026-12-11）──
   関連ツール一覧の並びは、利用者が好きな順に変えられる（js/chrome/tools-drawer.js の「並び替え」）。
   ・保存は端末ごと（sky_hub_tools_order_v1＝ツールのルート名の配列）。ピン留め・ダッシュボードの並びと同じく、
     プロフィールにもデータ引継ぎにも入れない表示の設定。
   ・並べる単位は「ツール＋その兄弟機能（child）」のまとまり。兄弟機能は親のすぐ下に付いて一緒に動く。
   ・「テスト中のツール」は一覧の最後のまとまりのままで、並び替えの対象にしない。
   ・保存した並びに無いツール（後から増えたツール）は、既定の並びで直前にあるツールのすぐ後ろに出す（消えない）。
     保存した並びにあって今は無いツールは読み飛ばす。 */
export const TOOLS_ORDER_KEY = 'sky_hub_tools_order_v1';

/** 保存した並び（ルート名の配列）。未設定・壊れている時は null */
export function getToolOrder() {
  try {
    const v = JSON.parse(localStorage.getItem(TOOLS_ORDER_KEY));
    return Array.isArray(v) ? v.filter(x => typeof x === 'string') : null;
  } catch (e) { return null; }
}
/** 並びを保存する。null で「最初の並びに戻す」 */
export function setToolOrder(ids) {
  try {
    if (ids) localStorage.setItem(TOOLS_ORDER_KEY, JSON.stringify(ids));
    else localStorage.removeItem(TOOLS_ORDER_KEY);
  } catch (e) { /* noop */ }
}

// 一覧を「ツール＋兄弟機能」のまとまりに分ける（兄弟機能は直前の親のまとまりに入る）
function toGroups(list) {
  const groups = [];
  list.forEach(t => {
    if (t.child && groups.length) groups[groups.length - 1].children.push(t);
    else groups.push({ id: t.id, tool: t, children: [] });
  });
  return groups;
}

// 既定の並びのまとまりに、保存した並びを当てはめる
function applyOrder(groups, saved) {
  if (!saved || !saved.length) return groups;
  const byId = new Map(groups.map(g => [g.id, g]));
  const out = [];
  saved.forEach(id => { const g = byId.get(id); if (g && !out.includes(g)) out.push(g); });
  // 保存した並びに無いまとまり: 既定の並びで直前にあるまとまりのすぐ後ろへ（先頭なら先頭へ）
  groups.forEach((g, i) => {
    if (out.includes(g)) return;
    const prev = i > 0 ? groups[i - 1] : null;
    const at = prev ? out.indexOf(prev) + 1 : 0;
    out.splice(at, 0, g);
  });
  return out;
}

// 既定の並び（ハブ専用ツール込み）を、ふつうのツールとテスト中のツールに分けたもの
function defaultParts() {
  const list = [];
  // afterIdで親の直後に差し込む（差し込んだツールの直後にさらに差し込めるよう、再帰的にたどる）
  const pushWithFollowers = (t) => {
    list.push(t);
    HUB_ONLY_TOOLS.filter(h => h.afterId === t.id).forEach(pushWithFollowers);
  };
  tools.forEach(pushWithFollowers);
  const isTestGroup = t => t.badgeTest && !t.child;
  return { main: list.filter(t => !isTestGroup(t)), test: list.filter(isTestGroup) };
}

/** 並び替えの画面に出すまとまり（今の並び）。未取得なら[] */
export function getReorderGroups() {
  if (!tools) return [];
  return applyOrder(toGroups(defaultParts().main), getToolOrder());
}

/** 保存した並びが既定と違うか（「最初の並びに戻す」を押せるかどうか） */
export function isToolOrderCustom() {
  if (!tools) return false;
  const now = getReorderGroups().map(g => g.id).join(',');
  return now !== toGroups(defaultParts().main).map(g => g.id).join(',');
}

/** 描画用の一覧（ハブ専用ツール込み・利用者の並び替えを反映）。未取得ならnull。
    testの印が付いたツールは、作者プロフィールより下（一覧の最後）にまとめる（元の順番は保つ）。
    ただし child（ほかのツールの兄弟機能）は、testの印があっても親のすぐ下に置く */
export function getSiteLinks() {
  if (!tools) return null;
  const { main, test } = defaultParts();
  const ordered = applyOrder(toGroups(main), getToolOrder()).flatMap(g => [g.tool, ...g.children]);
  return [...ordered, ...test];
}

/** リンク先: ハブ内ルートがあれば #/<id>、無ければ外部URL */
export function siteLinkHref(tool) {
  if (ROUTES[tool.id]) return { href: `#/${tool.id}`, hubRoute: `#/${tool.id}` };
  return { href: `https://taipak5000.github.io/${tool.path}/`, hubRoute: '' };
}

export function siteLinkName(tool, lang) {
  return tool[lang] || tool.en || tool.ja;
}
