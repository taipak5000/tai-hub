/* ================================================================
   楽譜づくり: コントローラーで演奏する人向けの「ボタンの表示」

   ゲームの楽器をコントローラー（Xbox配置）で弾く時の割り当て（15マス。左上から右へ・上から下へ）:
     上段  LT ・ RT ・ 十字キー↓ ・ A ・ 十字キー←
     中段  X  ・ 十字キー↑ ・ Y ・ 十字キー→ ・ B
     下段  LB ・ RB ・ 左スティック◀ ・ 右スティック◀ ・ 左スティック▶
   （利用者がゲーム画面で確かめた並び。2026-11-29）

   ・設定は「キーボード」と「コントローラー」の2つ（taiScoreButtonStyle_v1、プロフィールごと）。
     キーボードの時はこれまでどおりキーの文字（Y・U・I…）、コントローラーの時はボタンの絵を出す。
   ・ボタンの絵は SVG の symbol（tsb-0〜tsb-14）を1回だけ文書に置き、<use> で使い回す
     （譜面ビューで数千の音を描いても要素が増えすぎないように）。線は currentColor。
   ================================================================ */
import { nsKey } from '../../js/state.js';
import { CURRENT_LANG } from '../../js/i18n.js';

export const BUTTON_STYLE_KEY = () => nsKey('taiScoreButtonStyle_v1');

export function getButtonStyle() {
  try { return localStorage.getItem(BUTTON_STYLE_KEY()) === 'controller' ? 'controller' : 'keyboard'; } catch (e) { return 'keyboard'; }
}
export function setButtonStyle(style) {
  try { localStorage.setItem(BUTTON_STYLE_KEY(), style === 'controller' ? 'controller' : 'keyboard'); } catch (e) { /* 保存できなくても表示は切り替える */ }
}
export function isControllerStyle() { return getButtonStyle() === 'controller'; }

// 読み上げ・ツールチップ用のボタン名（マスの番号順）
const NAMES = [
  ['LT', 'LT'], ['RT', 'RT'], ['十字キー↓', 'D-pad ↓'], ['A', 'A'], ['十字キー←', 'D-pad ←'],
  ['X', 'X'], ['十字キー↑', 'D-pad ↑'], ['Y', 'Y'], ['十字キー→', 'D-pad →'], ['B', 'B'],
  ['LB', 'LB'], ['RB', 'RB'], ['左スティック◀', 'Left stick ◀'], ['右スティック◀', 'Right stick ◀'], ['左スティック▶', 'Left stick ▶'],
];
export function buttonName(i) { const n = NAMES[i]; return n ? (CURRENT_LANG === 'en' ? n[1] : n[0]) : ''; }

/* ── ボタンの絵（viewBox 0 0 24 24。外側の svg に class="inline-icon" を付けて線を currentColor で描く） ── */
const TXT = 'text-anchor="middle" fill="currentColor" stroke="none" font-weight="800" font-style="normal" font-family="-apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, sans-serif"';
const label = (s, size, y) => `<text x="12" y="${y}" font-size="${size}" ${TXT}>${s}</text>`;
const trigger = s => `<path d="M4 21V10.5C4 6.2 7.6 3.5 12 3.5s8 2.7 8 7V21Z"/>${label(s, 8.2, 16.8)}`;
const bumper = s => `<rect x="1.8" y="6.5" width="20.4" height="11" rx="5.5"/>${label(s, 8.2, 15.1)}`;
const face = s => `<circle cx="12" cy="12" r="9.6"/>${label(s, 12, 16.3)}`;
const DPAD_ARMS = { up: 'M9 2.5h6v6.5H9Z', down: 'M9 15h6v6.5H9Z', left: 'M2.5 9H9v6H2.5Z', right: 'M15 9h6.5v6H15Z' };
const dpad = dir => `<path d="M9 2.5h6V9h6.5v6H15v6.5H9V15H2.5V9H9Z"/><path fill="currentColor" stroke="none" d="${DPAD_ARMS[dir]}"/>`;
const ARROW_L = '<path fill="currentColor" stroke="none" d="M4.3 8.6 0.6 12l3.7 3.4Z"/>';
const ARROW_R = '<path fill="currentColor" stroke="none" d="M19.7 8.6 23.4 12l-3.7 3.4Z"/>';
// スティックは倒す向きの矢印を1つだけ付ける（dir: 'left' | 'right'）
const stick = (s, dir) => `<circle cx="12" cy="12" r="7"/>${label(s, 9, 15.3)}${dir === 'right' ? ARROW_R : ARROW_L}`;

const GLYPHS = [
  trigger('LT'), trigger('RT'), dpad('down'), face('A'), dpad('left'),
  face('X'), dpad('up'), face('Y'), dpad('right'), face('B'),
  bumper('LB'), bumper('RB'), stick('L', 'left'), stick('R', 'left'), stick('L', 'right'),
];

/** 文書に置く symbol 群（楽譜づくりの専用スプライトに入れる） */
export const BUTTON_SYMBOLS_HTML = GLYPHS.map((g, i) => `<symbol id="tsb-${i}" viewBox="0 0 24 24">${g}</symbol>`).join('\n');

/** ボタンの絵（size: px。class を足したい時は cls） */
export function buttonGlyph(i, size = 16, cls = '') {
  return `<svg class="inline-icon ts-btn-glyph${cls ? ' ' + cls : ''}" width="${size}" height="${size}" aria-hidden="true"><use href="#tsb-${i}"/></svg>`;
}
