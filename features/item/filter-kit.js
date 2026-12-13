/* ================================================================
   filter-kit.js — アイテム所持管理の絞り込みで共通に使う部品（2026-12-12）

   カテゴリ一覧（category-view.js）・全アイテム（all-items-view.js）・横断検索（search-modal.js）の3か所で共通。
   他のゲームのデータベースを参考にした工夫をまとめている。
   ・検索語の「キーワード」: Hearthstone のコレクションの「missing」や Destiny Item Manager の「is:」のように、
     検索欄に「未所持」「染色」「課金」などを打つと条件として効く。前に「-」を付けると除く（例「-課金」）。
     スペースで区切った語はすべて満たすもの（AND）。キーワードでない語は名前・よみがな・季節/日々・色・タイプから探す
     （全アイテム一覧ではカテゴリ名も。2026-12-13）。
   ・使っている条件のチップ: 畳んだ欄に入っている条件を、欄を閉じたままチップで見せて×で1つずつ外せる。
   ・0件の時の提案: 条件を1つ外すと何件になるかを出し、押すとその条件だけ外す。
   保存データ・ページのアドレスには何も足していない（画面の上だけの仕組み）。
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from '../../js/i18n.js';
import { ITEM_YOMI } from './data/yomi-data.js';

const STYLE_ID = 'item-filter-kit-styles';
const t = (ja, en) => (CURRENT_LANG === 'en' ? en : ja);

/* 検索用の正規化: 小文字・ひらがな→カタカナ・全角英数→半角（今までの normalizeSearchText に全角英数を足したもの） */
export function normalizeSearchText(str) {
  return String(str == null ? '' : str)
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

/* キーワード（完全一致の語だけ。部分一致にすると「課金」が「無課金」にも当たるため）。
   test(item, ctx) の ctx は { owned, fav, wish }（画面ごとに渡す） */
const KEYWORDS = [
  { words: ['未所持', '持ってない', 'notowned', 'missing'], ja: '未所持', en: 'Not owned', test: (it, c) => !c.owned },
  { words: ['所持', '所持済み', '所持済', '持ってる', 'owned'], ja: '所持', en: 'Owned', test: (it, c) => !!c.owned },
  { words: ['お気に入り', 'おきにいり', 'fav', 'favorite', 'favourite'], ja: 'お気に入り', en: 'Favorites', test: (it, c) => !!c.fav },
  { words: ['ほしいもの', 'ほしい', 'ウィッシュ', 'wish', 'wishlist'], ja: 'ほしいもの', en: 'Wishlist', test: (it, c) => !!c.wish },
  { words: ['課金', '有料', 'paid', 'premium'], ja: '課金', en: 'Paid', test: it => it.cost === 'premium' },
  { words: ['無課金', '無料', 'free'], ja: '無課金', en: 'Free', test: it => it.cost === 'free' },
  { words: ['染色', '染色あり', '染色可', 'dye', 'dyeable'], ja: '染色あり', en: 'Dyeable', test: it => !!it.dye },
  { words: ['染色なし', '染色不可', 'nodye'], ja: '染色なし', en: 'Not dyeable', test: it => !it.dye },
  { words: ['復刻なし', 'nr', 'noreprint'], ja: '復刻なし', en: 'No re-release', test: it => !!it.noReprint },
  { words: ['復刻あり', 'reprint'], ja: '復刻あり', en: 'Re-releasable', test: it => !it.noReprint },
];
const KEYWORD_BY_WORD = new Map();
KEYWORDS.forEach(k => k.words.forEach(w => KEYWORD_BY_WORD.set(normalizeSearchText(w), k)));

/** 検索欄の文字列を語に分ける。{ terms:[{text, neg}], keywords:[{kw, neg}], empty } */
export function parseQuery(raw) {
  const tokens = String(raw || '').split(/[\s　]+/).filter(Boolean);
  const terms = [];
  const keywords = [];
  tokens.forEach(tok => {
    let neg = false;
    let body = tok;
    if (/^[-－ー−]/.test(body) && body.length > 1) { neg = true; body = body.slice(1); }
    const norm = normalizeSearchText(body);
    if (!norm) return;
    const kw = KEYWORD_BY_WORD.get(norm);
    if (kw) keywords.push({ kw, neg });
    else if (neg && tok[0] === 'ー') terms.push({ text: normalizeSearchText(tok), neg: false }); // 長音で始まる名前は除外にしない
    else terms.push({ text: norm, neg });
  });
  return { terms, keywords, empty: !terms.length && !keywords.length };
}

// アイテムごとの検索対象の文字（名前・英語名・よみがな・季節/日々・色・タイプ）。一度作ったら使い回す
const hayCache = new WeakMap();
function haystack(item, eventLabel, extra) {
  let h = hayCache.get(item);
  if (h === undefined) {
    h = normalizeSearchText([
      item.name, item.nameEn, ITEM_YOMI[item.id], item.event, eventLabel, item.color, item.type, extra,
    ].filter(Boolean).join(' '));
    hayCache.set(item, h);
  }
  return h;
}

/**
 * item が検索欄の条件に当てはまるか。
 * ctx: { owned, fav, wish, eventLabel, extra }（eventLabel は英語表示の季節名など、画面に出している季節名。
 *   extra はその画面だけで探せるようにする文字。全アイテム一覧はカテゴリ名を渡す＝「ケープ」でケープ全部が出る）
 */
export function matchQuery(parsed, item, ctx = {}) {
  if (!parsed || parsed.empty) return true;
  for (const { kw, neg } of parsed.keywords) {
    if (!!kw.test(item, ctx) === neg) return false;
  }
  if (parsed.terms.length) {
    const h = haystack(item, ctx.eventLabel, ctx.extra);
    for (const { text, neg } of parsed.terms) {
      if (h.includes(text) === neg) return false;
    }
  }
  return true;
}

/** 検索欄に入っているキーワードを、ヒント用の短い文にする（例「未所持・染色ありで絞り込み中」） */
export function keywordSummary(parsed) {
  if (!parsed || !parsed.keywords.length) return '';
  const list = parsed.keywords.map(({ kw, neg }) => (neg ? t('除く:', 'not ') : '') + t(kw.ja, kw.en));
  return t(`キーワード: ${list.join('・')}`, `Keywords: ${list.join(', ')}`);
}

/* ================================================================
   チップと0件の時の提案（HTML）
   conds: [{ key, label }]
   ================================================================ */
export function chipsHtml(conds) {
  if (!conds.length) return '';
  return conds.map(c => `<button type="button" class="ifk-chip" data-ifk-chip="${escapeHtml(c.key)}" aria-label="${escapeHtml(t(`「${c.label}」を外す`, `Remove "${c.label}"`))}"><span>${escapeHtml(c.label)}</span><svg class="inline-icon" width="12" height="12" aria-hidden="true"><use href="#i-close"/></svg></button>`).join('')
    + (conds.length > 1 ? `<button type="button" class="ifk-chip ifk-chip-clear" data-ifk-chip="__all">${t('すべて外す', 'Clear all')}</button>` : '');
}

/** 0件の時: 条件を1つ外した時の件数を並べる。suggestions: [{ key, label, count }]（count>0のものだけ、多い順に3つまで） */
export function emptyHelpHtml(baseMessage, suggestions) {
  const list = suggestions.filter(s => s.count > 0).sort((a, b) => b.count - a.count).slice(0, 3);
  if (!list.length) return `<div class="cv-empty-message">${baseMessage}</div>`;
  return `<div class="cv-empty-message ifk-empty">
    <div>${baseMessage}</div>
    <div class="ifk-empty-sub">${t('条件を1つ外すと見つかります', 'Try removing one condition')}</div>
    <div class="ifk-empty-list">${list.map(s => `<button type="button" class="ifk-relax" data-ifk-chip="${escapeHtml(s.key)}">${escapeHtml(t(`${s.label} を外す`, `Remove ${s.label}`))}<b>${t(`${s.count}件`, `${s.count}`)}</b></button>`).join('')}</div>
  </div>`;
}

export function injectFilterKitStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
.ifk-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.ifk-chips:empty, .ifk-chips[hidden] { display: none; }
.ifk-chip {
  display: inline-flex; align-items: center; gap: 4px; min-height: 30px; padding: 4px 8px 4px 12px;
  border: 0; border-radius: 999px; background: var(--blue-bg, var(--hub-accent-bg)); color: var(--blue, var(--hub-accent-ink));
  font: inherit; font-size: 12.5px; font-weight: 700; letter-spacing: 0.02em; cursor: pointer;
}
.ifk-chip .inline-icon { stroke: currentColor; color: currentColor; stroke-width: 2.4; vertical-align: 0; }
.ifk-chip:active { transform: scale(0.96); }
.ifk-chip-clear { padding: 4px 12px; background: none; color: var(--text-2, var(--hub-text-2)); font-weight: 600; }
.ifk-hint { font-size: 12px; color: var(--text-2, var(--hub-text-2)); letter-spacing: 0.02em; margin: -4px 2px 0; }
.ifk-hint:empty, .ifk-hint[hidden] { display: none; }
.ifk-count { font-weight: 600; color: var(--text-2, var(--hub-text-2)); margin-left: 6px; letter-spacing: 0.02em; }
.ifk-seg-n { margin-left: 4px; font-size: 11.5px; font-weight: 600; opacity: 0.7; font-variant-numeric: tabular-nums; }
.ifk-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.ifk-empty-sub { font-size: 12.5px; color: var(--text-2, var(--hub-text-2)); }
.ifk-empty-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.ifk-relax {
  display: inline-flex; align-items: center; gap: 8px; min-height: 34px; padding: 6px 14px;
  border: 0; border-radius: 999px; background: var(--card, var(--hub-card)); color: var(--blue, var(--hub-accent-ink));
  box-shadow: 0 1px 3px rgba(0,0,0,0.1); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer;
}
.ifk-relax b { font-weight: 600; color: var(--text-2, var(--hub-text-2)); font-variant-numeric: tabular-nums; }
.ifk-relax:active { transform: scale(0.97); }
@media (prefers-reduced-motion: reduce) { .ifk-chip:active, .ifk-relax:active { transform: none; } }
@media (prefers-contrast: more) {
  .ifk-chip { outline: 1px solid currentColor; }
  .ifk-relax { outline: 1px solid var(--text-2, var(--hub-text-2)); }
}
`;
  document.head.appendChild(st);
}
