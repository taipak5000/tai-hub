/* ================================================================
   site-footer.js — 全ツール共通のフッター

   フッターの要素は1つだけ（index.html の #site-footer）。表示する場所は、各ツールの一番外側の要素
   （#route-root の最初の子。Vue のツールはその内側の要素）の末尾に移す。ツールの背景の上に出るので、
   背景が途切れて境目ができない。文字色もツールの文字色を受け継ぐ（濃い背景のツールでも読める）。
   ツールが画面を描き直してフッターが外れたら、MutationObserver で付け直す。
   置き場所が見つからない間は #route-root の下（#app-root の中）に置く。ルートが変わるたびに router.js が
   updateSiteFooter(toolKey) を呼び、FOOTER_REFS からそのツールの参考リンク・注記を差し込む。
   アイテム所持管理のようにページごとに参考リンクが変わるツールは、表示した時に
   setSiteFooterRefs() で差し替える（features/item/item-footer.js）。

   並び（全ツール共通）:
     1. 非公式ファンサイトである旨
     2. 作成・ご意見: @Skyzztai ／ リクエストフォーム ／ マシュマロ
     3. ツール固有の注記（あれば）
     4. 参考・画像引用元（あれば）
     5. 設定・クレジット・プライバシーポリシー
   ================================================================ */
import { CURRENT_LANG, RAW_LANG, escapeHtml } from './i18n.js';

const X_URL = 'https://x.com/Skyzztai';
const REQUEST_URL = 'https://odaibako.net/u/Skyzztai';
const MARSHMALLOW_URL = 'https://marshmallow-qa.com/2prha2q9ukj9t1r?t=FNTixb&utm_medium=url_text&utm_source=promotion';
const A = 'target="_blank" rel="noopener noreferrer"';

const T = {
  disclaimer: {
    ja: 'このサイトはSky 星を紡ぐ子どもたちの非公式ファンサイトです。thatgamecompanyは一切関与していません。',
    en: 'This is an unofficial fan site for Sky: Children of the Light. thatgamecompany is not involved in any way.',
    'zh-TW': '本網站為《Sky：光・遇》的非官方粉絲網站，thatgamecompany 概不參與。',
    ko: '이 사이트는 Sky: Children of the Light의 비공식 팬 사이트입니다. thatgamecompany는 전혀 관여하지 않습니다.',
  },
  credit: { ja: '作成・ご意見:', en: 'Created by / feedback:', 'zh-TW': '製作・意見回饋:', ko: '제작・의견:' },
  request: { ja: 'リクエストフォーム', en: 'Request form', 'zh-TW': '意見表單', ko: '요청 폼' },
  marshmallow: { ja: 'マシュマロ', en: 'Marshmallow', 'zh-TW': 'Marshmallow', ko: 'Marshmallow' },
  refs: { ja: '参考・画像引用元:', en: 'References / image sources:', 'zh-TW': '參考資料・圖片引用來源:', ko: '참고 자료・이미지 출처:' },
  settings: {
    ja: '設定・クレジット・プライバシーポリシー', en: 'Settings / Credits / Privacy Policy',
    'zh-TW': '設定・製作人員・隱私權政策', ko: '설정・크레딧・개인정보 처리방침',
  },
};

// 繁中・韓は精霊同行ツールだけが対応している（ほかのツールは日本語表示）。フッターもそれに合わせる
const MULTI_LANG_TOOLS = ['companion'];
let lang = CURRENT_LANG;

/** {ja, en, 'zh-TW'?, ko?} から今の言語の文字列を選ぶ（無い言語は日本語） */
function pick(o) {
  if (!o) return '';
  if (o[lang] != null) return o[lang];
  return lang === 'en' ? (o.en ?? o.ja) : o.ja;
}

const WIKI_JA = 'https://sky-children-of-the-light.fandom.com/ja/wiki/';
const WIKI_EN = 'https://sky-children-of-the-light.fandom.com/wiki/';

/* ツールごとの参考リンク（links: { href, ja, en, ... }）と注記（notes: HTMLを含む {ja, en}）。
   label を省くと「参考・画像引用元:」。ここに無いツールは共通の行だけを出す。 */
export const FOOTER_REFS = {
  emote: {
    links: [
      { href: `${WIKI_JA}%E6%84%9F%E6%83%85%E8%A1%A8%E7%8F%BE`, ja: '感情表現 (Sky Wiki 日本語)', en: 'Expressions (Sky Wiki Japanese)' },
      { href: `${WIKI_EN}Expressions`, ja: 'Expressions (Sky Wiki 英語)', en: 'Expressions (Sky Wiki English)' },
    ],
  },
  'star-candle': {
    label: { ja: '参考データ:', en: 'Reference data:' },
    links: [
      { href: `${WIKI_JA}%E7%A0%B4%E7%89%87%E3%81%AE%E5%99%B4%E5%87%BA`, ja: '破片の噴出 (Sky Wiki 日本語)', en: 'Shard Eruptions (Sky Wiki, Japanese)' },
    ],
  },
  wings: {
    label: { ja: '参考:', en: 'References:' },
    links: [
      { href: `${WIKI_JA}%E6%97%85%E3%81%99%E3%82%8B%E7%B2%BE%E9%9C%8A`, ja: '旅する精霊 (Sky Wiki 日本語)', en: 'Traveling Spirits (Sky Wiki Japanese)' },
      { href: `${WIKI_EN}Traveling_Spirit`, ja: 'Traveling Spirits (Sky Wiki 英語)', en: 'Traveling Spirits (Sky Wiki English)' },
      { href: `${WIKI_JA}%E9%80%9A%E5%B8%B8%E7%B2%BE%E9%9C%8A`, ja: '通常精霊 (Sky Wiki 日本語)', en: 'Regular Spirits (Sky Wiki Japanese)' },
      { href: `${WIKI_EN}Regular_Spirit`, ja: 'Regular Spirits (Sky Wiki 英語)', en: 'Regular Spirits (Sky Wiki English)' },
      { href: `${WIKI_JA}%E5%85%89%E3%81%AE%E5%AD%90`, ja: '光の子 (Sky Wiki 日本語)', en: 'Children of Light (Sky Wiki Japanese)' },
      { href: `${WIKI_EN}Children_of_Light`, ja: 'Children of Light (Sky Wiki 英語)', en: 'Children of Light (Sky Wiki English)' },
    ],
  },
  companion: {
    label: { ja: '参考データ・画像引用元:', en: 'Reference data & image sources:', 'zh-TW': '參考資料・圖片引用來源:', ko: '참고 데이터・이미지 출처:' },
    links: [
      { href: `${WIKI_JA}%E5%AD%A3%E7%AF%80%E7%B2%BE%E9%9C%8A#%E7%B2%BE%E9%9C%8A%E5%8F%8B%E6%83%85%E3%82%B7%E3%82%B9%E3%83%86%E3%83%A0`,
        ja: '季節精霊 (Sky Wiki 日本語)', en: 'Season Spirits (Sky Wiki Japanese)', 'zh-TW': '季節精靈 (Sky Wiki 日文版)', ko: '시즌 정령 (Sky Wiki 일본어판)' },
      { href: `${WIKI_JA}Dear_Van_Gogh_%E8%A6%AA%E6%84%9B%E3%81%AA%E3%82%8B%E3%83%95%E3%82%A1%E3%83%B3%E3%83%BB%E3%82%B4%E3%83%83%E3%83%9B%E3%81%B8`,
        ja: '親愛なるファン・ゴッホへ (Sky Wiki 日本語)', en: 'Dear Van Gogh (Sky Wiki Japanese)', 'zh-TW': '親愛的梵谷 (Sky Wiki 日文版)', ko: '친애하는 반 고흐에게 (Sky Wiki 일본어판)' },
      { href: `${WIKI_EN}Dear_Van_Gogh`, ja: 'Dear Van Gogh (Sky Wiki 英語)', en: 'Dear Van Gogh (Sky Wiki English)', 'zh-TW': 'Dear Van Gogh (Sky Wiki 英文版)', ko: 'Dear Van Gogh (Sky Wiki 영어판)' },
    ],
  },
  'tai-nomacan-pro': {
    label: { ja: '参考文献:', en: 'References:' },
    links: [
      { href: `${WIKI_EN}Pieces_of_Light`, ja: 'Pieces of Light (Sky Wiki)', en: 'Pieces of Light (Sky Wiki)' },
      { href: `${WIKI_EN}Additional_Light_Sources`, ja: 'Additional Light Sources (Sky Wiki)', en: 'Additional Light Sources (Sky Wiki)' },
    ],
  },
  'spirit-catalog': {
    label: { ja: '参考・データ/画像引用元:', en: 'References / data & image sources:' },
    links: [
      { href: 'https://github.com/Silverfeelin/SkyGame-Data', ja: '精霊ツリーデータ (SkyGame-Data)', en: 'Spirit Tree Data (SkyGame-Data)' },
      { href: `${WIKI_JA}%E7%B2%BE%E9%9C%8A%E3%81%9F%E3%81%A1`, ja: '精霊たち (Sky Wiki 日本語)', en: 'Spirits (Sky Wiki Japanese)' },
      { href: `${WIKI_EN}Spirits`, ja: 'Spirits (Sky Wiki 英語)', en: 'Spirits (Sky Wiki English)' },
    ],
  },
  'tai-revisit': {
    notes: [
      { ja: `再訪履歴データ: <a href="https://github.com/Silverfeelin/SkyGame-Data" ${A}>SkyGame-Data</a>（Silverfeelin氏、MIT License）`,
        en: `Revisit history data: <a href="https://github.com/Silverfeelin/SkyGame-Data" ${A}>SkyGame-Data</a> (by Silverfeelin, MIT License)` },
      { ja: '精霊アイコン: © Sky: Children of the Light Icons by contributors of the Sky: Children of the Light wiki',
        en: 'Spirit icons: © Sky: Children of the Light Icons by contributors of the Sky: Children of the Light wiki' },
    ],
  },
  'tai-score': {
    notes: [
      { ja: '演奏音はすべてブラウザ内で合成しており、ゲームから抽出した音源は使用していません。',
        en: 'All playback sounds are synthesized entirely in the browser — no audio extracted from the game is used.' },
      { ja: `楽譜ファイルの形式は<a href="https://sky-music.specy.app/" ${A}>Sky Music Nightly</a>（Specy氏）を参考にしています。`,
        en: `The sheet music file format is based on <a href="https://sky-music.specy.app/" ${A}>Sky Music Nightly</a> (by Specy).` },
    ],
  },
};

let footerEl = null;
let homeEl = null;      // 置き場所が無い時に戻す親（#app-root）
let routeRootEl = null; // ツールを描く #route-root
let currentRefs = null;
let rootObserver = null;
let hostObserver = null;
let hostEl = null;

/** 起動時に1回（js/app.js）。el = #site-footer、routeRoot = #route-root */
export function initSiteFooter(el, routeRoot) {
  footerEl = el;
  homeEl = el && el.parentElement;
  routeRootEl = routeRoot || null;
  render();
  if (routeRootEl && typeof MutationObserver !== 'undefined') {
    rootObserver = new MutationObserver(placeFooter);
    rootObserver.observe(routeRootEl, { childList: true });
    hostObserver = new MutationObserver(placeFooter);
    placeFooter();
  }
}
// ルーターは画面を切り替えるたびに #route-root を新しい要素に取り替える（router.js）。見張る相手も取り替える
function followRouteRoot() {
  const el = document.getElementById('route-root');
  if (!el || el === routeRootEl || !rootObserver) return;
  routeRootEl = el;
  rootObserver.disconnect();
  rootObserver.observe(routeRootEl, { childList: true });
  placeFooter();
}

/* 今のツールの一番外側の要素（Vue のツールは Vue が描く要素） */
function findHost() {
  if (!routeRootEl) return null;
  let el = routeRootEl.firstElementChild;
  if (!el || el.classList.contains('rt-loading')) return null;
  if (el.__vue_app__ && el.firstElementChild) el = el.firstElementChild;
  return el;
}

/* フッターを置き場所の末尾へ（もう末尾にあれば何もしない） */
function placeFooter() {
  if (!footerEl) return;
  const host = findHost();
  if (host !== hostEl) {
    hostObserver.disconnect();
    hostEl = host;
    if (hostEl) hostObserver.observe(hostEl, { childList: true });
  }
  if (hostEl) {
    if (footerEl.parentElement !== hostEl || hostEl.lastElementChild !== footerEl) hostEl.appendChild(footerEl);
  } else if (homeEl && footerEl.parentElement !== homeEl) {
    homeEl.appendChild(footerEl);
  }
}

/** ルートが変わった時（js/router.js）。そのツールの参考リンクに差し替える */
export function updateSiteFooter(toolKey) {
  followRouteRoot();
  lang = MULTI_LANG_TOOLS.includes(toolKey) ? RAW_LANG : CURRENT_LANG;
  currentRefs = FOOTER_REFS[toolKey] || null;
  render();
}

/** 同じツールの中でページごとに参考リンクが変わる時（アイテム所持管理など） */
export function setSiteFooterRefs(refs) {
  currentRefs = refs || null;
  render();
}

function linkHtml(l) {
  const href = lang === 'en' && l.enHref ? l.enHref : l.href;
  return `<a href="${escapeHtml(href)}" ${A}>${escapeHtml(pick(l))}</a>`;
}

export function siteFooterInnerHtml(refs = currentRefs) {
  const notes = (refs && refs.notes) || [];
  const links = (refs && refs.links) || [];
  return `
    <p>${escapeHtml(pick(T.disclaimer))}</p>
    <p>${escapeHtml(pick(T.credit))} <a class="sf-strong" href="${X_URL}" ${A}>@Skyzztai</a> <span class="sf-nw">／ <a class="sf-strong" href="${REQUEST_URL}" ${A}>${escapeHtml(pick(T.request))}</a></span> <span class="sf-nw">／ <a class="sf-strong" href="${escapeHtml(MARSHMALLOW_URL)}" ${A}>${escapeHtml(pick(T.marshmallow))}</a></span></p>
    ${notes.map(n => `<p class="sf-sub">${pick(n)}</p>`).join('')}
    ${links.length ? `<p class="sf-sub">${escapeHtml(pick(refs.label || T.refs))} ${links.map((l, i) => (i ? ` ／&nbsp;${linkHtml(l)}` : linkHtml(l))).join('')}</p>` : ''}
    <p class="sf-sub"><a href="#/tai-info">${escapeHtml(pick(T.settings))}</a></p>`;
}

function render() {
  if (!footerEl) return;
  footerEl.innerHTML = siteFooterInnerHtml();
}
