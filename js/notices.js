/* ================================================================
   🔔 お知らせ（ドックの「お知らせ」ボタン・js/chrome/notice-modal.js）の中身を集める。
   各ツールがばらばらに持っている「期限」や「来訪」を、ひとつの一覧にまとめる。

   集めるもの（どれも端末のデータと同梱の予定データから計算し、通信はしない）:
     - 旅の精霊の来訪（来訪中／発表済み）。再訪精霊データベースで「待っている」にした精霊なら強調し、
       アイテム所持管理の「欲しいもの」に入れたアイテムが来訪で手に入るなら名前を挙げる
     - 季節の終了・開始が近い（7日以内）／イベントの終了・開始が近い（3日以内）／次回アップデート（7日以内）
     - フレンドの記念日（7日以内。features/friends）
     - 創作物管理ツールで期限が近い創作物（残り3日以内。features/share/share-deadlines.js）
     - 週替わりビンゴの新しい週（ビンゴを使ったことがある人だけ）
     - 新しく獲得した称号（前に称号一覧を開いた時より増えていたら。js/titles.js）
     - 年末年始の「一年のふりかえり」
     - 新しいバージョンの公開（js/app-update.js が確かめた時だけ。これだけは通信の結果を使う）
     - 毎週水曜のウィークリー確認（js/weekly-check.js。「やった」「やらない」の答えをお知らせの中で選ぶ）
   種類ごとに出さないようにできるもの（今は週替わりビンゴだけ）は、お知らせに hideKind を持たせる。
   お知らせの中の「表示しない」で nsKey('noticePrefs_v1') = { off: ['bingo', …] } に入り、表示設定のチェックで戻す
   （プロフィールごと。データ引継ぎ・同期の対象＝SITE_CATALOG の notices）。
   既読はプロフィールごと（nsKey('noticesSeen_v1')＝お知らせのidの配列）。お知らせのidは
   「何の・いつの回か」まで含むので、次の来訪・翌年の記念日はまた未読として出る。
   ウィークリー確認（id が weekly: で始まる）だけは既読を端末に残さない。答えるまでは、ハブを開くたび
   （読み直した時と、30分以上ほかのアプリにいて戻った時）にまた未読として数える。
   ================================================================ */
import { CURRENT_LANG } from './i18n.js';
import { nsKey, getWishIds, isItemOwned } from './state.js';
import { cycleIndexAt, cycleBounds } from './pacific-time.js';
import { CURRENT_SEASON, EVENT_SCHEDULE, NEXT_UPDATE, REVISIT_SPIRIT_SCHEDULES } from '../features/item/data/season-data.js';
import { loadFriendsDoc, upcomingAnniversaries, anniversaryTitle } from '../features/friends/friends-state.js';
import { hasBingoData, loadBingo, weekKeyAt } from '../features/bingo/bingo-state.js';
import { titleTotals, titlesSeenCount } from './titles.js';
import { pendingVersions } from './app-update.js';
import { expiringSoonCreations } from '../features/share/share-deadlines.js';
import { weeklyCheckPending, nextPtWeekday } from './weekly-check.js';

const t = (ja, en) => (CURRENT_LANG === 'en' ? en : ja);
const DAY = 86400000;
const SEEN_KEY = 'noticesSeen_v1';
export const NOTICE_PREFS_KEY = 'noticePrefs_v1'; // { off?: ['bingo', …] } 「表示しない」を選んだお知らせの種類
export const WAITLIST_KEY = 'revisitWaitlist_v1'; // 再訪精霊データベースの「待っている」精霊（英語名の配列）

/* ── 再訪の「待っている」精霊 ── */
export function getWaitlist() {
  try { const v = JSON.parse(localStorage.getItem(nsKey(WAITLIST_KEY))); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; }
  catch (e) { return []; }
}
export function isWaiting(nameEn) { return getWaitlist().includes(nameEn); }
export function toggleWaiting(nameEn) {
  const list = getWaitlist();
  const i = list.indexOf(nameEn);
  if (i === -1) list.push(nameEn); else list.splice(i, 1);
  try { localStorage.setItem(nsKey(WAITLIST_KEY), JSON.stringify(list)); } catch (e) { /* noop */ }
  notifyChanged();
  return i === -1;
}

/* ── 種類ごとの「表示しない」 ── */
function loadPrefs() {
  try {
    const v = JSON.parse(localStorage.getItem(nsKey(NOTICE_PREFS_KEY)));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}
const offList = o => (Array.isArray(o.off) ? o.off.filter(x => typeof x === 'string') : []);
export function isNoticeKindOn(kind) { return !offList(loadPrefs()).includes(kind); }
export function setNoticeKindOn(kind, on) {
  const o = loadPrefs();
  const list = offList(o).filter(k => k !== kind);
  if (!on) list.push(kind);
  if (list.length) o.off = list; else delete o.off;
  try {
    if (Object.keys(o).length) localStorage.setItem(nsKey(NOTICE_PREFS_KEY), JSON.stringify(o));
    else localStorage.removeItem(nsKey(NOTICE_PREFS_KEY));
  } catch (e) { /* noop */ }
  notifyChanged();
}

/* ── 既読 ── */
// 答えるまで毎回知らせるお知らせ（ウィークリー確認）。既読はこの画面を開いている間だけ覚える
const isSticky = id => typeof id === 'string' && id.startsWith('weekly:');
const sessionSeen = new Set();
let hiddenAt = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt >= 30 * 60 * 1000 && sessionSeen.size) { sessionSeen.clear(); notifyChanged(); }
    hiddenAt = 0;
  });
}
// 表示設定でウィークリー確認を入れ直した時は、すぐ印が付くようにこの画面での既読も忘れる
export function forgetStickySeen() { sessionSeen.clear(); notifyChanged(); }
function seenSet() {
  try { const v = JSON.parse(localStorage.getItem(nsKey(SEEN_KEY))); return new Set(Array.isArray(v) ? v : []); }
  catch (e) { return new Set(); }
}
export function markSeen(ids) {
  const set = seenSet();
  ids.forEach(id => { if (isSticky(id)) sessionSeen.add(id); else set.add(id); });
  try { localStorage.setItem(nsKey(SEEN_KEY), JSON.stringify([...set].slice(-300))); } catch (e) { /* noop */ }
  notifyChanged();
}

// ドックのバッジなど、件数を表示している所へ「変わったかも」を知らせる
const listeners = new Set();
export function onNoticesChanged(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function notifyChanged() { listeners.forEach(fn => { try { fn(); } catch (e) { /* noop */ } }); }

/* ── 期間の計算 ── */
function scheduleWindow(s, now) {
  if (s.intervalDays) {
    if (!s.anchorStart || !s.anchorEnd) return null;
    // 精霊の名前とアイテムが分かっているのは、データにある直近の来訪（k=0）だけ。それより後の来訪は
    // データを更新するまで誰が来るか分からないので、名前もアイテムも出さない
    const k = cycleIndexAt(s, now);
    const cur = cycleBounds(s, k);
    if (cur.start <= now && now <= cur.end) return { active: true, start: cur.start, end: cur.end, unknownSpirit: k !== 0 };
    const next = cycleBounds(s, k + 1);
    return { active: false, start: next.start, end: next.end, unknownSpirit: k + 1 !== 0 };
  }
  if (!s.start || !s.end) return null;
  const start = new Date(s.start), end = new Date(s.end);
  if (start <= now && now <= end) return { active: true, start, end };
  if (now < start) return { active: false, start, end };
  return null;
}
function daysLeftText(ms) {
  const d = Math.ceil(ms / DAY);
  if (ms < DAY) {
    const h = Math.max(1, Math.ceil(ms / 3600000));
    return t(`あと${h}時間`, `${h}h left`);
  }
  return t(`あと${d}日`, `${d} days left`);
}
function fmtDate(d) {
  const wd = t('日,月,火,水,木,金,土', 'Sun,Mon,Tue,Wed,Thu,Fri,Sat').split(',')[d.getDay()];
  return `${d.getMonth() + 1}/${d.getDate()}(${wd}) ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function dateKey(d) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }

/**
 * お知らせの一覧（重要なもの→近いものの順）。
 * 各要素: { id, icon, tone: 'accent'|'warm'|'pink'|'plain', title, body, route?, routeLabel?, wishItems?: [{catKey,id}], hideKind?: 'bingo' }
 */
export function collectNotices(nowDate = new Date()) {
  const now = nowDate;
  const out = [];
  const waitlist = new Set(getWaitlist());

  // 新しいバージョン（画面の下のお知らせを「あとで」で閉じても、ここには残る）
  const pending = pendingVersions();
  if (pending.length) {
    const firstNew = pending.flatMap(v => v.items || [])[0];
    out.push({ id: `appupdate:${pending[0].version}`, icon: 'i-sparkle', tone: 'accent', priority: 0, sortAt: now, title: t(`新しいバージョン（Ver.${pending[0].version}）があります`, `Ver.${pending[0].version} is available`), body: firstNew ? t(firstNew.ja, firstNew.en || firstNew.ja) : '', route: 'changelog', routeLabel: t('更新内容と更新', 'What’s new') });
  }

  // 毎週水曜のウィークリー確認（「やらない」を選んだ人には出さない。「やった」を選んだ週は出さない）
  try {
    const w = weeklyCheckPending(now.getTime());
    if (w) {
      const nextWed = nextPtWeekday(3, now.getTime());
      const body = [
        t('今週のウィークリーを済ませたか確認しましょう。', 'Check that you’ve done this week’s weeklies.'),
        t('・原罪の転生（星のキャンドル）', '• Eye of Eden rebirth (ascended candles)'),
        t('・染料交換所の黒・白の染料', '• Black & white dyes at the Dye Exchange'),
        t('・巣づくり工房の週替わり', '• Nesting Workshop weekly rotation'),
        t(`次の確認は${fmtDate(nextWed)}からです。`, `Next check: from ${fmtDate(nextWed)}.`),
      ].join('\n');
      out.push({
        id: `weekly:${w.key}`, icon: 'i-check', tone: 'accent', priority: 1, sortAt: w.end,
        title: t('今週のウィークリーは済みましたか？', 'Done your weeklies this week?'),
        body, weekly: w.key,
        route: 'item', sub: 'nesting', routeLabel: t('巣づくり工房の週替わり', 'Nesting Workshop rotation'),
      });
    }
  } catch (e) { /* 読めなくてもほかのお知らせは出す */ }

  // 旅の精霊・再訪
  REVISIT_SPIRIT_SCHEDULES.forEach((s, si) => {
    const w = scheduleWindow(s, now);
    if (!w) return;
    if (!w.active && w.start - now > 7 * DAY) return;
    const knownSpirit = !w.unknownSpirit;
    // 精霊団のように複数の精霊が一緒に来る時は spiritsJa/spiritsEn。待っている精霊が混じっていれば、その精霊の名前で知らせる
    const groupJa = Array.isArray(s.spiritsJa) ? s.spiritsJa : [];
    const groupEn = Array.isArray(s.spiritsEn) ? s.spiritsEn : [];
    const waitIdx = knownSpirit ? groupEn.findIndex(en => waitlist.has(en)) : -1;
    const name = !knownSpirit ? null
      : waitIdx >= 0 ? (CURRENT_LANG === 'en' ? groupEn[waitIdx] : (groupJa[waitIdx] || groupEn[waitIdx]))
      : (CURRENT_LANG === 'en' ? s.spiritEn : s.spiritJa);
    const waiting = knownSpirit && (waitIdx >= 0 || (s.spiritEn && waitlist.has(s.spiritEn)));
    const wishItems = knownSpirit ? (s.items || []).filter(it => getWishIds(it.catKey).includes(String(it.id)) && !isItemOwned(it.catKey, it.id)) : [];
    const when = w.active ? t(`終了まで${daysLeftText(w.end - now)}（${fmtDate(w.end)}まで）`, `Ends in ${daysLeftText(w.end - now)} (until ${fmtDate(w.end)})`)
      : t(`${fmtDate(w.start)}から`, `From ${fmtDate(w.start)}`);
    let title;
    if (waiting) title = w.active ? t(`待っていた「${name}」が来ています`, `${name}, whom you were waiting for, is here`) : t(`待っていた「${name}」がもうすぐ来ます`, `${name}, whom you were waiting for, arrives soon`);
    else if (name) title = w.active ? t(`旅の精霊「${name}」が来ています`, `Traveling spirit: ${name}`) : t(`旅の精霊「${name}」がもうすぐ来ます`, `${name} arrives soon`);
    else if (s.labelJa) title = w.active ? t(`「${s.labelJa}」が来ています`, `${s.labelEn || s.labelJa} is here`) : t(`「${s.labelJa}」がもうすぐ来ます`, `${s.labelEn || s.labelJa} arrives soon`);
    else title = t('次の旅の精霊がもうすぐ来ます', 'The next traveling spirit arrives soon');
    let body = when;
    if (knownSpirit && groupJa.length) body += '\n' + (CURRENT_LANG === 'en' ? (groupEn.length ? groupEn : groupJa) : groupJa).join(t('・', ', '));
    if (wishItems.length) body += t(`\n欲しいものリストのアイテムが${wishItems.length}つ手に入ります`, `\n${wishItems.length} item(s) on your wishlist are available`);
    out.push({
      id: `revisit:${si}:${dateKey(w.start)}${waiting ? ':w' : ''}${wishItems.length ? ':i' : ''}`,
      icon: 'i-wing', tone: waiting || wishItems.length ? 'accent' : 'plain', priority: waiting || wishItems.length ? 0 : 2,
      sortAt: w.active ? w.end : w.start,
      title, body, wishItems,
      route: wishItems.length ? 'item' : 'tai-revisit', routeLabel: wishItems.length ? t('アイテム所持管理', 'Item tracker') : t('再訪精霊データベース', 'Revisit database'),
    });
  });

  // 季節
  if (CURRENT_SEASON && CURRENT_SEASON.endDate) {
    const start = CURRENT_SEASON.startDate ? new Date(CURRENT_SEASON.startDate) : null;
    const end = new Date(CURRENT_SEASON.endDate);
    if (start && now < start && start - now <= 7 * DAY) {
      out.push({ id: `season-start:${CURRENT_SEASON.name}`, icon: 'i-sparkle', tone: 'warm', priority: 1, sortAt: start, title: t(`「${CURRENT_SEASON.name}」がもうすぐ始まります`, `${CURRENT_SEASON.name} starts soon`), body: t(`${fmtDate(start)}から`, `From ${fmtDate(start)}`), route: 'spirit-catalog', routeLabel: t('精霊ツリー管理', 'Spirit trees') });
    } else if ((!start || now >= start) && now < end && end - now <= 7 * DAY) {
      out.push({ id: `season-end:${CURRENT_SEASON.name}`, icon: 'i-warning', tone: 'warm', priority: 1, sortAt: end, title: t(`「${CURRENT_SEASON.name}」がまもなく終わります`, `${CURRENT_SEASON.name} ends soon`), body: t(`終了まで${daysLeftText(end - now)}（${fmtDate(end)}まで）。季節のキャンドルや残りのアイテムを確かめておきましょう`, `Ends in ${daysLeftText(end - now)}. Check your season candles and remaining items.`), route: 'star-candle', routeLabel: t('星のキャンドル計算機', 'Star candle calculator') });
    }
  }

  // イベント
  (EVENT_SCHEDULE || []).forEach(ev => {
    const start = ev.start ? new Date(ev.start) : null;
    const end = new Date(ev.end);
    if (start && now < start && start - now <= 3 * DAY) {
      out.push({ id: `event-start:${ev.name}:${dateKey(start)}`, icon: 'i-calendar', tone: 'plain', priority: 2, sortAt: start, title: t(`「${ev.name}」がもうすぐ始まります`, `${ev.name} starts soon`), body: t(`${fmtDate(start)}から`, `From ${fmtDate(start)}`), route: 'item', routeLabel: t('アイテム所持管理', 'Item tracker') });
    } else if ((!start || now >= start) && now < end && end - now <= 3 * DAY) {
      out.push({ id: `event-end:${ev.name}:${dateKey(end)}`, icon: 'i-calendar', tone: 'warm', priority: 1, sortAt: end, title: t(`「${ev.name}」がまもなく終わります`, `${ev.name} ends soon`), body: t(`終了まで${daysLeftText(end - now)}（${fmtDate(end)}まで）`, `Ends in ${daysLeftText(end - now)} (until ${fmtDate(end)})`), route: 'item', routeLabel: t('アイテム所持管理', 'Item tracker') });
    }
  });

  // 次回アップデート
  if (NEXT_UPDATE && NEXT_UPDATE.date) {
    const d = new Date(NEXT_UPDATE.date);
    if (now < d && d - now <= 7 * DAY) out.push({ id: `update:${dateKey(d)}`, icon: 'i-sync', tone: 'plain', priority: 2, sortAt: d, title: t('次回アップデートが近づいています', 'The next update is coming'), body: t(`${fmtDate(d)}ごろ`, `Around ${fmtDate(d)}`) });
  }

  // フレンドの記念日
  const fdoc = loadFriendsDoc();
  upcomingAnniversaries(fdoc, 7, now).forEach(a => {
    const whenTxt = a.inDays === 0 ? t('今日', 'Today') : a.inDays === 1 ? t('明日', 'Tomorrow') : t(`${a.inDays}日後（${a.date.getMonth() + 1}/${a.date.getDate()}）`, `In ${a.inDays} days (${a.date.getMonth() + 1}/${a.date.getDate()})`);
    const title = anniversaryTitle(a, t);
    out.push({ id: `anniv:${a.key}`, icon: 'i-heart', tone: 'pink', priority: a.inDays === 0 ? 0 : 1, sortAt: a.date, title, body: whenTxt, route: 'friends', routeLabel: t('フレンド記念日', 'Friend anniversaries') });
  });

  // 創作物の期限（残り3日以内）。idに「いちばん早い期限の日・件数・段階」を入れ、
  // 置き直して顔ぶれが変わった時や、最終日（今日消える）になった時にもう一度未読として出す
  try {
    const soon = expiringSoonCreations(now);
    if (soon.length) {
      const first = soon[0];
      const stage = first.days === 0 ? 'today' : first.days === 1 ? 'tomorrow' : 'soon';
      const dayTxt = d => d === 0 ? t('今日', 'today') : d === 1 ? t('明日', 'tomorrow') : t(`${d}日後`, `in ${d} days`);
      const label = first.memo ? t(`「${first.memo.length > 24 ? first.memo.slice(0, 24) + '…' : first.memo}」`, `"${first.memo.length > 24 ? first.memo.slice(0, 24) + '…' : first.memo}"`) : '';
      const title = soon.length === 1
        ? (label ? t(`創作物${label}が${dayTxt(first.days)}消えます`, `Your creation ${label} disappears ${dayTxt(first.days)}`) : t(`創作物が${dayTxt(first.days)}消えます`, `A creation disappears ${dayTxt(first.days)}`))
        : t(`期限が近い創作物が${soon.length}件あります`, `${soon.length} creations are expiring soon`);
      const more = soon.length > 1 ? (label ? t(`いちばん早いのは${label}で、${dayTxt(first.days)}消えます。`, `The first, ${label}, disappears ${dayTxt(first.days)}. `) : t(`いちばん早いものは${dayTxt(first.days)}消えます。`, `The first disappears ${dayTxt(first.days)}. `)) : '';
      out.push({
        id: `share-soon:${dateKey(first.expiry)}:${soon.length}:${stage}`,
        icon: 'i-pin', tone: 'warm', priority: first.days === 0 ? 0 : 1, sortAt: first.expiry,
        title, body: more + t('残したいものは置き直しておきましょう', 'Re-place the ones you want to keep.'),
        route: 'share', sub: 'soon', routeLabel: t('創作物管理ツール', 'Creation Manager'),
      });
    }
  } catch (e) { /* 読めなくてもほかのお知らせは出す */ }

  // 週替わりビンゴ（お知らせの「表示しない」で出さなくできる）
  if (hasBingoData() && isNoticeKindOn('bingo')) {
    const key = weekKeyAt(now.getTime());
    const b = loadBingo();
    if (!b.week || b.week.key !== key) {
      out.push({ id: `bingo:${key}`, icon: 'i-grid', tone: 'plain', priority: 3, sortAt: now, title: t('今週のビンゴが始まりました', 'A new weekly bingo has started'), body: t('新しいお題がそろっています', 'New prompts are ready'), route: 'daily-check', sub: 'bingo', routeLabel: t('週替わりビンゴ', 'Weekly bingo'), hideKind: 'bingo' });
    }
  }

  // 称号: 前に称号一覧を開いた時より獲得数が増えていたら（各ツールが獲得した称号をまとめて知らせる）
  try {
    const { earned } = titleTotals();
    const diff = earned - titlesSeenCount();
    if (diff > 0) out.push({ id: `titles:${earned}`, icon: 'i-trophy', tone: 'pink', priority: 2, sortAt: now, title: t(`新しい称号を${diff}つ獲得しました`, `${diff} new title(s) earned!`), body: t(`称号一覧で確かめてみましょう（全部で${earned}個）`, `See them in Titles (${earned} total)`), route: 'titles', routeLabel: t('称号一覧', 'Titles') });
  } catch (e) { /* 読めなくてもほかのお知らせは出す */ }

  // 先月のふりかえり（毎月1日〜7日。1月は一年のふりかえりと並べて出す）
  {
    const dd = now.getDate();
    if (dd <= 7) {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      out.push({ id: `recap-month:${prev.getFullYear()}-${prev.getMonth() + 1}`, icon: 'i-trophy', tone: 'plain', priority: 3, sortAt: now, title: t(`${prev.getMonth() + 1}月のふりかえりができました`, `Your ${prev.toLocaleString('en', { month: 'long' })} recap is ready`), body: t('先月に集めたものと続けたことをまとめました', 'What you collected and kept up last month'), route: 'recap', sub: 'month', routeLabel: t('ふりかえり', 'Recap') });
    }
  }

  // 一年のふりかえり（12/1〜1/7）
  const m = now.getMonth() + 1, d = now.getDate();
  if (m === 12 || (m === 1 && d <= 7)) {
    const year = m === 12 ? now.getFullYear() : now.getFullYear() - 1;
    out.push({ id: `recap:${year}`, icon: 'i-trophy', tone: 'accent', priority: 3, sortAt: now, title: t(`${year}年のふりかえりができました`, `Your ${year} in review is ready`), body: t('集めたアイテムや続けた記録を1枚のカードにまとめました', 'Your collection and streaks on one card'), route: 'recap', routeLabel: t('ふりかえり', 'Recap') });
  }

  return out.sort((a, b) => (a.priority - b.priority) || (a.sortAt - b.sortAt));
}

export function unseenCount(now = new Date()) {
  const seen = seenSet();
  return collectNotices(now).filter(n => (isSticky(n.id) ? !sessionSeen.has(n.id) : !seen.has(n.id))).length;
}
export function isSeen(id) { return isSticky(id) ? sessionSeen.has(id) : seenSet().has(id); }
