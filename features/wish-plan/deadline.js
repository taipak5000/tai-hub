/* ================================================================
   🎯 ほしいもの計画の「期限」（2026-12-13）。期限はすべて「ゲームの日付」（太平洋時間の0:00で切り替わる1日）で数える。

   期限に選ぶのは「最後にキャンドルを稼げるゲームの日」。再訪の精霊は月曜日の更新で帰るので、月曜日の分のキャンドルは
   再訪に使えない → 期限は日曜日。イベントも同じく「終わる更新の前の日」が最後の日になる。
   season-data.js の終了日時は「最後の日の23:59:59（太平洋時間）」で書いてあるので、その瞬間のゲームの日付がそのまま期限になる
   （翌0:00ちょうどで書いてあっても同じ日になるよう、1秒前で数える）。

   日数は「今日を含めて何日稼げるか」= 期限の日 − 今日 + 1。日は Date.UTC(年,月,日)/1日 の通し番号で持つ（端末の時差に左右されない）。
   ================================================================ */
import { ptParts, ptToReal, cycleIndexAt, cycleBounds } from '../../js/pacific-time.js';
import { CURRENT_SEASON, EVENT_SCHEDULE, REVISIT_SPIRIT_SCHEDULES, isSeasonLikeEvent } from '../item/data/season-data.js';

const DAY = 86400000;
// 日々イベントは、始まる1か月前から選べるようにする（ダッシュボードの「これから」と同じ幅）
const UPCOMING_MS = 31 * DAY;

export const DEADLINE_KINDS = ['season', 'revisit', 'days', 'group', 'date'];

// 実時刻 → ゲームの日付の通し番号
export function gameDay(ms) {
  const p = ptParts(ms);
  return Date.UTC(p.year, p.month - 1, p.day) / DAY;
}
// 終わる瞬間 → 最後にキャンドルを稼げるゲームの日
export function lastDayOf(end) { return gameDay(new Date(end).getTime() - 1000); }
export function dayFromIso(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
}
export function dayToIso(n) {
  const d = new Date(n * DAY);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
// 通し番号 → { month, date, weekday }（表示用）
export function dayParts(n) {
  const d = new Date(n * DAY);
  return { month: d.getUTCMonth() + 1, date: d.getUTCDate(), weekday: d.getUTCDay() };
}
// 今日を含めて、期限の日まで何日稼げるか（期限が過ぎていれば0）
export function daysLeftTo(day, now = Date.now()) { return Math.max(0, day - gameDay(now) + 1); }
// ゲームの日付が次に切り替わる時刻（実時刻）。説明に「毎日◯:00」と出すのに使う
export function nextReset(now = Date.now()) {
  const p = ptParts(now);
  return ptToReal(p.year, p.month, p.day + 1, 0, 0, 0);
}

// 開催中か、これから来る再訪精霊のうち、いちばん早く帰るもの。精霊団（labelJa のあるもの）は来訪団として別に扱う。
// 2週間おきの再訪（intervalDays）は、今の周期が終わっていれば次の周期を見る。精霊の名前はデータに書いてある周期（k=0）の時だけ分かる。
function revisitOption(now) {
  const list = [];
  REVISIT_SPIRIT_SCHEDULES.forEach(s => {
    if (s.labelJa) return;
    if (s.intervalDays) {
      if (!s.anchorStart || !s.anchorEnd) return;
      let k = cycleIndexAt(s, now);
      let b = cycleBounds(s, k);
      if (b.end.getTime() < now) { k++; b = cycleBounds(s, k); }
      list.push({ start: b.start.getTime(), end: b.end.getTime(), spiritJa: k === 0 ? s.spiritJa || '' : '', spiritEn: k === 0 ? s.spiritEn || '' : '' });
      return;
    }
    if (!s.spiritJa || !s.start || !s.end) return;
    const end = new Date(s.end).getTime();
    if (end >= now) list.push({ start: new Date(s.start).getTime(), end, spiritJa: s.spiritJa, spiritEn: s.spiritEn || s.spiritJa });
  });
  if (!list.length) return null;
  list.sort((a, b) => a.end - b.end);
  const r = list[0];
  return { day: lastDayOf(r.end), active: r.start <= now, spiritJa: r.spiritJa, spiritEn: r.spiritEn };
}
// 開催中か、これから来る精霊団（来訪団）
function groupOption(now) {
  const list = REVISIT_SPIRIT_SCHEDULES
    .filter(s => s.labelJa && s.start && s.end && new Date(s.end).getTime() >= now)
    .sort((a, b) => new Date(a.end) - new Date(b.end));
  if (!list.length) return null;
  const s = list[0];
  return { day: lastDayOf(s.end), active: new Date(s.start).getTime() <= now, nameJa: s.labelJa, nameEn: s.labelEn || s.labelJa };
}
// 開催中か、1か月以内に始まる日々イベント（「〜の日々」「〜な日々」）。終わる順
function daysOptions(now) {
  return EVENT_SCHEDULE
    .filter(ev => ev.name.includes('日々') && !isSeasonLikeEvent(ev.name) && ev.end && new Date(ev.end).getTime() >= now
      && (!ev.start || new Date(ev.start).getTime() - now <= UPCOMING_MS))
    .sort((a, b) => new Date(a.end) - new Date(b.end))
    .map(ev => ({ name: ev.name, day: lastDayOf(ev.end), active: !ev.start || new Date(ev.start).getTime() <= now }));
}

export function deadlineOptions(now = Date.now()) {
  const season = CURRENT_SEASON && CURRENT_SEASON.endDate && new Date(CURRENT_SEASON.endDate).getTime() >= now
    ? { day: lastDayOf(CURRENT_SEASON.endDate), name: CURRENT_SEASON.name } : null;
  return { season, revisit: revisitOption(now), group: groupOption(now), days: daysOptions(now) };
}

// 設定 { deadline, event, date } → { kind, day, ... }（期限が決まらない時は null）
// 日々イベントは選んだイベントが終わったら、次の日々イベントへ移る
export function resolveDeadline(settings, now = Date.now(), opts = deadlineOptions(now)) {
  const k = settings.deadline;
  if (k === 'date') { const day = dayFromIso(settings.date); return day == null ? null : { kind: k, day }; }
  if (k === 'revisit') return opts.revisit ? { kind: k, ...opts.revisit } : null;
  if (k === 'group') return opts.group ? { kind: k, ...opts.group } : null;
  if (k === 'days') {
    const ev = opts.days.find(x => x.name === settings.event) || opts.days[0];
    return ev ? { kind: k, ...ev } : null;
  }
  return opts.season ? { kind: 'season', ...opts.season } : null;
}
