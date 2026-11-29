/* ================================================================
   nesting-week.js — 巣づくり工房の「今は第何週か」の計算
   （nesting-view.js と、アイテム所持管理のトップ・カテゴリ画面の入口が使う。
   画面本体を読み込まずに週だけ数えられるよう、別のファイルにしている）。
   週は太平洋時間の日付で数える（金曜0時PTに入れ替わる。夏時間の切替をまたいでもずれない）。
   ================================================================ */
import { ptParts, ptToReal } from '../../js/pacific-time.js';
import { NESTING_ANCHOR_PT, NESTING_ROTATIONS } from './data/nesting-rotation.js';

/** 第1週の始まりから数えてk週目の始まり（実時刻） */
export function nestingWeekStart(k) {
  const a = NESTING_ANCHOR_PT;
  return ptToReal(a.year, a.month, a.day + k * 7, 0, 0, 0);
}

/** 時刻msの時点の { k: 通し番号, index: 0〜12（0＝第1週）, start, end } */
export function nestingWeekAt(ms = Date.now()) {
  const p = ptParts(ms);
  const a = NESTING_ANCHOR_PT;
  const days = Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000);
  const k = Math.floor(days / 7);
  const n = NESTING_ROTATIONS.length;
  return { k, index: ((k % n) + n) % n, start: nestingWeekStart(k), end: new Date(nestingWeekStart(k + 1).getTime() - 1000) };
}
