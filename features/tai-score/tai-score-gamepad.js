/* ================================================================
   楽譜づくり: コントローラー（ゲームパッド）で弾く・入力する

   ブラウザの Gamepad API でコントローラーの状態を毎フレーム読み、押された瞬間だけを
   キーボードの音のキーと同じ処理へ渡す（演奏画面＝その音を鳴らす、作曲画面＝そのマスに音を入れる／消す）。
   ボタンと15マスの対応はゲームと同じ（controller-buttons.js の並び）。標準配置（mapping: 'standard'）の番号:
     0 A ・ 1 B ・ 2 X ・ 3 Y ・ 4 LB ・ 5 RB ・ 6 LT ・ 7 RT ・ 8 ビュー（Back）・ 9 メニュー（Start）
     12 十字↑ ・ 13 十字↓ ・ 14 十字← ・ 15 十字→ ／ 軸 0 左スティック左右 ・ 2 右スティック左右
   ・音に使わないボタン: メニュー（Start）＝作曲画面で「次へ」、ビュー（Back）＝作曲画面で再生／停止。
   ・スティックは倒した時に1回だけ鳴らす（戻すまで次は鳴らさない。戻りの判定は浅めにしてぶれで連打しない）。
   ・コントローラーがつながっている間だけ requestAnimationFrame で読む（つながっていなければ何もしない）。
   ・ブラウザは、ページを開いてからコントローラーのボタンを1回押すまで、つながったことを知らせない。
   ================================================================ */

// マス番号 → 押したことにする入力（b: ボタン番号、axis: 軸番号と向き）
const NOTE_INPUTS = [
  { b: 6 }, { b: 7 }, { b: 13 }, { b: 0 }, { b: 14 },
  { b: 2 }, { b: 12 }, { b: 3 }, { b: 15 }, { b: 1 },
  { b: 4 }, { b: 5 }, { axis: 0, dir: -1 }, { axis: 2, dir: -1 }, { axis: 0, dir: 1 },
];
const BTN_BACK = 8;
const BTN_START = 9;
const PRESS_AT = 0.6;   // スティックをここまで倒したら押した
const RELEASE_AT = 0.35; // ここまで戻したら離した
const TRIGGER_AT = 0.5;  // LT・RT（アナログ）の押した判定

let handlers = null;    // { note(i), start(), back(), connected(name) }
let rafId = 0;
let prev = new Map();   // gamepad.index → 前のフレームの押下状態（入力名 → bool）
let listening = false;

function anyPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return true;
  return false;
}

function pressed(pad, input, was) {
  if (input.b !== undefined) {
    const btn = pad.buttons[input.b];
    if (!btn) return false;
    // LT・RTはアナログのことがあるので値でも見る
    return btn.pressed || btn.value >= TRIGGER_AT;
  }
  const v = (pad.axes[input.axis] || 0) * input.dir;
  return was ? v > RELEASE_AT : v > PRESS_AT;
}

function poll() {
  rafId = 0;
  if (!handlers) return;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let alive = false;
  for (const pad of pads) {
    if (!pad || !pad.connected) continue;
    alive = true;
    const last = prev.get(pad.index) || {};
    const now = {};
    NOTE_INPUTS.forEach((input, i) => {
      const key = 'n' + i;
      now[key] = pressed(pad, input, !!last[key]);
      if (now[key] && !last[key]) handlers.note(i);
    });
    now.start = !!(pad.buttons[BTN_START] && pad.buttons[BTN_START].pressed);
    now.back = !!(pad.buttons[BTN_BACK] && pad.buttons[BTN_BACK].pressed);
    if (now.start && !last.start && handlers.start) handlers.start();
    if (now.back && !last.back && handlers.back) handlers.back();
    prev.set(pad.index, now);
  }
  if (alive) rafId = requestAnimationFrame(poll);
}

function ensureLoop() { if (!rafId && handlers && anyPad()) rafId = requestAnimationFrame(poll); }

function onConnected(e) {
  if (!handlers) return;
  if (handlers.connected) handlers.connected(e.gamepad && e.gamepad.id ? e.gamepad.id : '');
  ensureLoop();
}
function onDisconnected(e) {
  if (e.gamepad) prev.delete(e.gamepad.index);
}

/** 楽譜づくりを開いた時に1回 */
export function start(h) {
  handlers = h;
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
  if (!listening) {
    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
    listening = true;
  }
  ensureLoop(); // すでにつながっている（前に開いた時にボタンを押した）場合
}

/** 楽譜づくりを離れた時 */
export function stop() {
  handlers = null;
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  prev = new Map();
  if (listening) {
    window.removeEventListener('gamepadconnected', onConnected);
    window.removeEventListener('gamepaddisconnected', onDisconnected);
    listening = false;
  }
}
