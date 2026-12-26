/* ================================================================
   🗓 毎週水曜のウィークリー確認（お知らせ＝js/notices.js に1件出す。表示設定でオン・オフ）。

   週はゲームの日付で数え、水曜0時（太平洋時間）に切り替わる＝日本時間の水曜17:00（夏時間は16:00）。
   水曜にしているのは、金曜の巣づくり工房の入れ替わり・日曜のウィークリーリセット（原罪の転生・染料交換所）の前に
   確かめられるようにするため。

   保存（プロフィールごと。データ引継ぎ・同期の対象＝SITE_CATALOG の notices）:
     nsKey('weeklyCheck_v1') = { off?: true, done?: ['YYYY-MM-DD', …] }
       off  … 「やらない」を選んだ（以後お知らせに出さない。表示設定のチェックで戻せる）
       done … 「やった」を選んだ週（週の始まりの水曜の日付＝太平洋時間。新しい12週ぶんだけ残す）
   どちらも選ばれていない間は、ハブを開くたびにドックのお知らせに印を付ける（既読を端末に残さない。notices.js）。
   ================================================================ */
import { nsKey } from './state.js';
import { ptParts, ptToReal } from './pacific-time.js';

export const WEEKLY_CHECK_KEY = 'weeklyCheck_v1';
const WED = 3;

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(nsKey(WEEKLY_CHECK_KEY)));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}
function save(o) {
  try { localStorage.setItem(nsKey(WEEKLY_CHECK_KEY), JSON.stringify(o)); } catch (e) { /* noop */ }
}
const doneList = o => (Array.isArray(o.done) ? o.done.filter(x => typeof x === 'string') : []);

/** 時刻msの時点の確認の週 { key:'YYYY-MM-DD'（太平洋時間の水曜）, start, end }（実時刻のDate） */
export function weeklyCheckWeekAt(ms = Date.now()) {
  const p = ptParts(ms);
  const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  const back = (dow - WED + 7) % 7;
  const wed = new Date(Date.UTC(p.year, p.month - 1, p.day - back));
  const key = wed.toISOString().slice(0, 10);
  const y = wed.getUTCFullYear(), m = wed.getUTCMonth() + 1, d = wed.getUTCDate();
  return { key, start: ptToReal(y, m, d, 0, 0, 0), end: new Date(ptToReal(y, m, d + 7, 0, 0, 0).getTime() - 1000) };
}

/** 時刻msより後で最初に来る、太平洋時間の曜日dow（0=日）の0時（実時刻） */
export function nextPtWeekday(dow, ms = Date.now()) {
  const p = ptParts(ms);
  const today = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  let add = (dow - today + 7) % 7;
  if (add === 0) add = 7; // 今日がその曜日なら、0時はもう過ぎているので次の週
  return ptToReal(p.year, p.month, p.day + add, 0, 0, 0);
}

export function weeklyCheckEnabled() { return !load().off; }
export function setWeeklyCheckEnabled(on) {
  const o = load();
  if (on) delete o.off; else o.off = true;
  save(o);
}
export function isWeekDone(key) { return doneList(load()).includes(key); }

/** お知らせの「やった」「やらない」。choice: 'done' | 'skip' */
export function answerWeeklyCheck(choice, key) {
  const o = load();
  if (choice === 'skip') o.off = true;
  else if (choice === 'done') {
    const list = doneList(o).filter(k => k !== key);
    list.push(key);
    o.done = list.sort().slice(-12);
  }
  save(o);
}

/** 今の週に出すべきか（オフでなく、まだ「やった」を選んでいない） */
export function weeklyCheckPending(ms = Date.now()) {
  const o = load();
  if (o.off) return null;
  const w = weeklyCheckWeekAt(ms);
  return doneList(o).includes(w.key) ? null : w;
}
