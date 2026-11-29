/* ================================================================
   ☀️ デイリーチェックシートの画面（#/daily-check。以前の「今日やること」#/today も同じ画面）。
   チェックシートの上に、その日の要点をまとめて見せる（2026-11-06に「今日やること」をチェックシート側へまとめ、
   関連ツールの一覧からは外した。2026-11-08に #/daily-check をテスト機能として公開し、2026-11-22に正式なツールにした。#/today は古いリンク用で hidden のまま）。
   - デイリーリセット（太平洋時間0時）までの時間・大キャンドル・クエストキャンドル・闇の破片・ウニ焼きなど
     （計算は features/shared/event-dashboard.js の getTodayBrief() に任せる）
   - デイリーチェックシート（features/daily-check）をそのまま埋め込む（シートの切替・編集・着せ替え・印刷もここでできる。
     シートの下には「試作中の機能」への入口も出す＝ labLinks: true）
   - 週替わりビンゴ（features/bingo。2026-11-06にこの画面の中の折りたたみへ移した。旧 #/bingo もこの画面を開いてビンゴを広げる）
   - 今日・明日のフレンドの記念日
   - 1日1回のおみくじ（今日のラッキーエリア・エモート・色・ひとこと）と、その下の「おみくじ帳」（今までの結果を月ごとに）
   - 「1年前の今日」（コーデ日記・フォト日記のちょうど1年前の記録。features/today/today-memories.js）
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from '../../js/i18n.js';
import { getActiveProfileId } from '../../js/state.js';
import { navigate } from '../../js/router.js';
import { ptParts } from '../../js/pacific-time.js';
import { injectStylesheet } from '../bingo/bingo-view.js';
import { loadBingo, weekKeyAt, countLines, FREE, nextWeekStart } from '../bingo/bingo-state.js';
import { loadFriendsDoc, upcomingAnniversaries } from '../friends/friends-state.js';
import { omikujiBookHtml, omikujiMonthRowsHtml, oneYearAgoHtml, fillPhotos } from './today-memories.js';
import { loadOmikuji, drawOmikuji, gameDayKey, mergeTodoIntoDailyCheck, FORTUNES, LUCKY_REALMS, LUCKY_COLORS, MESSAGES } from './today-state.js';

const t = (ja, en) => (CURRENT_LANG === 'en' ? en : ja);
const L = o => (CURRENT_LANG === 'en' ? o.en : o.ja);

let containerEl = null;
let brief = null;
let emotes = null;
let dc = null; // 埋め込んだデイリーチェックシートのモジュール
let tickTimer = null;
let lastDayKey = '';
let token = 0;

let bingoMod = null;
let agoUrls = []; // 「1年前の今日」の写真のURL（描き直し・アンマウントで片付ける）
let agoToken = 0;
const BINGO_OPEN_KEY = 'sky_dc_bingo_open';
function bingoOpen() { try { return localStorage.getItem(BINGO_OPEN_KEY) === '1'; } catch (e) { return false; } }

export function mount(container, sub) {
  injectStylesheet();
  containerEl = container;
  if (sub === 'bingo') { try { localStorage.setItem(BINGO_OPEN_KEY, '1'); } catch (e) { /* noop */ } }
  lastDayKey = gameDayKey();
  mergeTodoIntoDailyCheck(CURRENT_LANG);
  // 上（要点・おみくじ）と下（ほかのツールから）だけを描き直し、間のチェックシートは一度だけ組み込む
  // （チェックシートは自分で描き直すので、ここで innerHTML ごと消すと入力中の内容が消えてしまう）
  container.innerHTML = `<div class="today-view fun-view"><div class="fun-wrap">
    <div class="td-top"><div class="rc-loading"><span class="rt-spinner"></span></div></div>
    <section class="fun-section td-sheet-sec"><h2 class="fun-h2">${t('チェックシート', 'Checklist')}</h2><div class="td-sheet"></div></section>
    <section class="fun-section td-bingo-sec">
      <button type="button" class="td-fold" data-act="bingo-toggle" aria-expanded="false">
        <svg class="inline-icon" width="17" height="17" aria-hidden="true"><use href="#i-grid"/></svg>
        <span class="td-fold-title">${t('週替わりビンゴ', 'Weekly bingo')}</span><span class="td-fold-peek"></span>
        <svg class="inline-icon td-fold-chev" width="14" height="14" aria-hidden="true"><use href="#i-chevron-down"/></svg>
      </button>
      <div class="td-bingo"></div>
    </section>
    <div class="td-after"></div>
  </div></div>`;
  const my = ++token;
  Promise.all([
    import('../shared/event-dashboard.js'),
    import('../emote/data/emotes.js').catch(() => ({ EMOTES: [] })),
    import('../daily-check/daily-check-view.js'),
  ]).then(([ed, em, dcMod]) => {
    if (my !== token || !containerEl) return;
    brief = ed.getTodayBrief;
    emotes = em.EMOTES || [];
    dc = dcMod;
    dc.mount(root().querySelector('.td-sheet'), { embedded: true, labLinks: true, onChange: updateSummary });
    render();
    root().querySelector('.td-top').addEventListener('click', onClick);
    // おみくじ帳の過去の月は、開いた時に初めて描く（toggle は伝わらないので capture で拾う）
    root().querySelector('.td-top').addEventListener('toggle', onBookToggle, true);
    root().querySelector('.td-after').addEventListener('click', onClick);
    root().querySelector('.td-bingo-sec .td-fold').addEventListener('click', toggleBingo);
    syncBingo();
    if (sub === 'bingo') root().querySelector('.td-bingo-sec')?.scrollIntoView({ block: 'start' });
    tickTimer = setInterval(onTick, 1000);
  });
}

export function unmount() {
  token++;
  agoToken++;
  releaseAgo();
  clearInterval(tickTimer); tickTimer = null;
  if (bingoMod) { bingoMod.unmount(); }
  if (dc) { dc.unmount(); dc = null; }
  containerEl = null;
}

function root() { return containerEl && containerEl.querySelector('.today-view'); }

function cd(target) {
  const ms = Math.max(0, target - Date.now());
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const hms = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return d > 0 ? t(`${d}日 ${hms}`, `${d}d ${hms}`) : hms;
}
function hm(d) { return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }

function onTick() {
  if (!containerEl) return;
  if (gameDayKey() !== lastDayKey) { lastDayKey = gameDayKey(); render(); return; }
  // 数字だけ差し替える（入力中の欄を描き直さない）
  const b = brief();
  root().querySelectorAll('[data-cd]').forEach(el => {
    const key = el.dataset.cd;
    const target = key === 'reset' ? b.nextReset : key === 'eden' ? b.nextEden : key === 'geyser' ? b.nextGeyser : key === 'grandma' ? b.nextGrandma : key === 'turtle' ? b.nextTurtle : null;
    if (target) el.textContent = cd(target);
  });
  const shardEl = root().querySelector('[data-shard]');
  if (shardEl && Date.now() % 30000 < 1000) shardEl.innerHTML = shardHtml(b.shard);
}

function render() {
  const r = root();
  if (!r) return;
  const b = brief();
  const p = ptParts(Date.now());
  r.querySelector('.td-top').innerHTML = `
    <header class="fun-head">
      <h1 class="fun-h1"><svg class="inline-icon" width="22" height="22" aria-hidden="true"><use href="#i-sparkle"/></svg>${t('デイリーチェックシート', 'Daily Checklist')}</h1>
      <p class="fun-lead">${t(`ゲームの日付で${p.month}月${p.day}日。デイリーリセットまで`, `Game day ${p.month}/${p.day}. Daily reset in`)} <b class="td-reset" data-cd="reset">${cd(b.nextReset)}</b></p>
    </header>
    <button type="button" class="td-summary" data-act="to-sheet" aria-label="${t('チェックシートへ移動', 'Go to the checklist')}"></button>

    <section class="td-grid">
      <div class="td-tile"><span class="td-tile-label">${t('大キャンドル', 'Big candle')}</span><span class="td-tile-value">${escapeHtml(L(b.grand))}</span></div>
      <div class="td-tile"><span class="td-tile-label">${t('クエスト・シーズンキャンドル', 'Quest & season candles')}</span><span class="td-tile-value">${escapeHtml(L(b.quest))}</span></div>
      <div class="td-tile td-wide" data-shard>${shardHtml(b.shard)}</div>
      <div class="td-tile td-wide td-events">
        <span><small>${t('ウニ焼き', 'Geyser')}</small><b data-cd="geyser">${cd(b.nextGeyser)}</b></span>
        <span><small>${t('パン焼き', 'Grandma')}</small><b data-cd="grandma">${cd(b.nextGrandma)}</b></span>
        <span><small>${t('亀闇', 'Turtle')}</small><b data-cd="turtle">${cd(b.nextTurtle)}</b></span>
        <span><small>${t('暴風域リセット', 'Eden reset')}</small><b data-cd="eden">${cd(b.nextEden)}</b></span>
      </div>
    </section>

    ${omikujiHtml()}
    ${omikujiBookHtml(gameDayKey())}`;
  r.querySelector('.td-after').innerHTML = extrasHtml() + '<div class="td-ago-host"></div>';
  if (dc && dc.getSummary) updateSummary(dc.getSummary());
  renderOneYearAgo();
}

/* 見出しの下の要約（今のシートの今日の進み具合と連続記録）。チェックシート側が変わるたびに呼ばれる。
   ここは要約だけ。詳しい進み具合のバーと連続記録・記録カレンダーはシートのツールバーの中にある */
function updateSummary(sum) {
  const el = root() && root().querySelector('.td-summary');
  if (!el || !sum) return;
  const fire = '<svg class="inline-icon" width="14" height="14" aria-hidden="true"><use href="#i-flame"/></svg>';
  const main = sum.complete
    ? `<span class="td-sum-main is-done">✓ ${t('今日は完了', 'Done for today')}</span>`
    : sum.goals.total
      ? `<span class="td-sum-main">${t('今日の目標', "Today's goals")} <b>${sum.goals.done}</b>/${sum.goals.total}</span>`
      : `<span class="td-sum-main">${t('チェックした行', 'Rows checked')} <b>${sum.rows.done}</b>/${sum.rows.total}</span>`;
  const streak = sum.streak > 0
    ? `<span class="td-sum-streak${sum.recordedToday ? '' : ' is-pending'}">${fire}${t(`${sum.streak}日連続`, `${sum.streak}-day streak`)}</span>` : '';
  el.innerHTML = `<span class="td-sum-title">${escapeHtml(sum.title)}</span>${main}${streak}<span class="td-sum-go">${t('シートへ', 'Open')}<svg class="inline-icon" width="13" height="13" aria-hidden="true"><use href="#i-chevron-right"/></svg></span>`;
}
function scrollToSheet() {
  const sec = root() && root().querySelector('.td-sheet-sec');
  if (!sec) return;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  sec.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

// 「1年前の今日」（features/today/today-memories.js）。記録が無い日は何も出さない
function releaseAgo() { agoUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* noop */ } }); agoUrls = []; }
async function renderOneYearAgo() {
  const my = ++agoToken;
  releaseAgo();
  let html = '';
  try { html = await oneYearAgoHtml(); } catch (e) { html = ''; }
  const host = root() && root().querySelector('.td-ago-host');
  if (my !== agoToken || !host) return;
  host.innerHTML = html;
  if (!html) return;
  const urls = await fillPhotos(host);
  if (my !== agoToken || !containerEl) { urls.forEach(u => URL.revokeObjectURL(u)); return; }
  agoUrls = urls;
}

function shardHtml(s) {
  const now = Date.now();
  if (!s.has) return `<span class="td-tile-label">${t('闇の破片', 'Shard eruption')}</span><span class="td-tile-value td-muted">${t('今日はありません', 'None today')}</span>`;
  const times = s.occurrences.map(o => {
    const cls = o.end <= now ? 'past' : (o.start <= now ? 'active' : '');
    return `<span class="td-shard-time ${cls}">${hm(o.start)}〜${hm(o.end)}${cls === 'active' ? `<em>${t('出現中', 'Now')}</em>` : ''}</span>`;
  }).join('');
  return `<span class="td-tile-label">${t('闇の破片', 'Shard eruption')}<span class="td-shard-dot${s.isRed ? ' red' : ''}"></span>${s.isRed ? t('赤闇', 'Red') : t('黒闇', 'Black')}</span>
    <span class="td-tile-value">${escapeHtml(L(s.realm))}・${escapeHtml(L(s.location))}</span><span class="td-shard-times">${times}</span>`;
}

function omikujiHtml() {
  const r = loadOmikuji().days[gameDayKey()];
  if (!r) {
    return `<section class="td-omikuji is-closed">
      <div class="td-omi-box" aria-hidden="true">${t('みくじ', 'Fortune')}</div>
      <div><div class="td-omi-title">${t('今日のおみくじ', 'Today’s fortune')}</div><p class="fun-hint">${t('1日1回引けます。今日のラッキーエリアやエモートが出ます。', 'Draw once a day for your lucky area and emote.')}</p></div>
      <button type="button" class="fun-btn primary" data-act="draw">${t('引く', 'Draw')}</button>
    </section>`;
  }
  const emote = (emotes || []).find(e => e.id === r.emoteId);
  const color = LUCKY_COLORS[r.color];
  return `<section class="td-omikuji f${r.f}">
    <div class="td-omi-paper">
      <div class="td-omi-fortune">${escapeHtml(L(FORTUNES[r.f]))}</div>
      <p class="td-omi-msg">${escapeHtml(L(MESSAGES[r.msg]))}</p>
      <dl class="td-omi-list">
        <div><dt>${t('ラッキーエリア', 'Lucky area')}</dt><dd>${escapeHtml(L(LUCKY_REALMS[r.realm]))}</dd></div>
        ${emote ? `<div><dt>${t('ラッキーエモート', 'Lucky emote')}</dt><dd class="td-omi-emote">${emote.img ? `<span class="td-omi-emote-ic"><img src="${escapeHtml(emote.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></span>` : ''}<a class="td-omi-emote-link" href="#/emote" title="${t('エモート所持率管理を開く', 'Open the Emote tracker')}">${escapeHtml(CURRENT_LANG === 'en' ? emote.nameEn : emote.name)}</a></dd></div>` : ''}
        <div><dt>${t('ラッキーカラー', 'Lucky color')}</dt><dd><span class="td-omi-swatch" style="background:${color.hex}"></span>${escapeHtml(L(color))}</dd></div>
      </dl>
    </div>
  </section>`;
}

// 週替わりビンゴの折りたたみ。開いている時だけビンゴを組み込む（閉じている間は1行の進み具合だけ）
// 次のお題の入れ替わり（太平洋時間の日曜0時）まで。1日未満は時間で
function bingoLeft() {
  const ms = Math.max(0, nextWeekStart() - Date.now());
  const d = Math.floor(ms / 86400000);
  if (d >= 1) return t(`入れ替わりまで あと${d}日`, `New card in ${d}d`);
  return t(`入れ替わりまで あと${Math.max(1, Math.ceil(ms / 3600000))}時間`, `New card in ${Math.max(1, Math.ceil(ms / 3600000))}h`);
}
function bingoPeek() {
  const bg = loadBingo();
  if (!bg.week || bg.week.key !== weekKeyAt()) return t('今週のお題が待っています', 'This week’s card is ready');
  const filled = bg.week.marks.filter((m, i) => m && bg.week.cells[i] !== FREE).length;
  const total = bg.week.cells.filter(c => c !== FREE).length;
  return t(`${countLines(bg.week.size, bg.week.marks)}ビンゴ・${filled}/${total}マス・${bingoLeft()}`, `${countLines(bg.week.size, bg.week.marks)} lines · ${filled}/${total} · ${bingoLeft()}`);
}
async function syncBingo() {
  const sec = root() && root().querySelector('.td-bingo-sec');
  if (!sec) return;
  const open = bingoOpen();
  sec.classList.toggle('is-open', open);
  sec.querySelector('.td-fold').setAttribute('aria-expanded', String(open));
  sec.querySelector('.td-fold-peek').textContent = open ? '' : bingoPeek();
  const host = sec.querySelector('.td-bingo');
  if (open) {
    if (!bingoMod) bingoMod = await import('../bingo/bingo-view.js');
    if (!containerEl) return;
    bingoMod.mount(host, { embedded: true });
  } else if (bingoMod) {
    bingoMod.unmount();
    host.innerHTML = '';
  }
}
function toggleBingo() {
  try { localStorage.setItem(BINGO_OPEN_KEY, bingoOpen() ? '0' : '1'); } catch (e) { /* noop */ }
  syncBingo();
}

function extrasHtml() {
  const parts = [];
  const soon = upcomingAnniversaries(loadFriendsDoc(), 1);
  if (soon.length) {
    parts.push(`<button type="button" class="td-link" data-go="friends"><svg class="inline-icon" width="18" height="18"><use href="#i-heart"/></svg><span>${soon.map(a => escapeHtml(annivTitle(a)) + (a.inDays === 0 ? t('（今日）', ' (today)') : t('（明日）', ' (tomorrow)'))).join('<br>')}</span><svg class="inline-icon td-link-chev" width="14" height="14"><use href="#i-chevron-right"/></svg></button>`);
  }
  if (!parts.length) return '';
  return `<section class="fun-section"><h2 class="fun-h2">${t('ほかのツールから', 'From other tools')}</h2><div class="td-links">${parts.join('')}</div></section>`;
}
function annivTitle(a) {
  const who = a.friend ? a.friend.name : '';
  if (a.kind === 'friend') return t(`${who}さんとフレンドになって${a.years}周年`, `${a.years} year(s) with ${who}`);
  if (a.kind === 'milestone') return t(`${who}さんとフレンドになって${a.count}日`, `${a.count} days with ${who}`);
  if (a.kind === 'birthday') return a.years ? t(`${who}さんの${a.years}歳の誕生日`, `${who}'s ${a.years}th birthday`) : t(`${who}さんの誕生日`, `${who}'s birthday`);
  return a.title;
}

function onBookToggle(e) {
  const d = e.target;
  if (!d || !d.matches || !d.matches('.td-ob-month-fold') || !d.open || d.dataset.filled) return;
  const [y, m] = String(d.dataset.ym).split('-').map(Number);
  const host = d.querySelector('.td-ob-month-rows');
  if (host) host.innerHTML = omikujiMonthRowsHtml(y, m, gameDayKey());
  d.dataset.filled = '1';
}

function onClick(e) {
  const go = e.target.closest('[data-go]');
  if (go) { navigate(go.dataset.go, ''); return; }
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'to-sheet') { scrollToSheet(); return; }
  if (act === 'draw') {
    drawOmikuji(emotes, getActiveProfileId());
    render();
    root().querySelector('.td-omikuji')?.classList.add('just-drawn');
    return;
  }
}
