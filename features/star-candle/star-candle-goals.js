/* ================================================================
   star-candle-goals.js — 星のキャンドル計算機の「複数の目標」（2026-11-29）
   保存は skyStarCandleGoals_v1 = { goals: [{ id, name, target, targetDate, kind? }], activeGoalId }。
   目標ごとに持つのは目標本数と目標日だけ。所持本数・羽・リサイズドリンク・獲得履歴・
   赤闇のチェック・称号はすべての目標で共通（skyStarCandleCalc_v1 などの既存のキー）。

   移行: このキーが無い時だけ、skyStarCandleCalc_v1 の target/targetDate から目標を1つ作る。
   skyStarCandleCalc_v1 の target/targetDate は消さずにそのまま残す（以前の版に戻っても目標が残る）。
   以後この2つは読み書きしない。
   kind:'spirit-tree' は精霊ツリー管理から受け取った「精霊ツリーの残り」の専用の目標。
   ================================================================ */
import { nsKey } from '../../js/state.js';
import { CURRENT_LANG } from '../../js/i18n.js';

function tt(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtN = (n) => (Math.round(n * 100) / 100).toLocaleString('ja-JP', { maximumFractionDigits: 2 });

const GOALS_KEY = () => nsKey('skyStarCandleGoals_v1');
const CALC_KEY = () => nsKey('skyStarCandleCalc_v1');
const NAME_MAX = 20;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function genGoalId() { return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
export function goalDisplayName(g) {
  if (g && g.name) return g.name;
  if (g && g.kind === 'spirit-tree') return tt('精霊ツリーの残り', 'Spirit trees left');
  return tt('目標', 'Goal');
}

function sanitizeGoal(g) {
  if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id) return null;
  const out = {
    id: g.id.slice(0, 40),
    name: typeof g.name === 'string' ? g.name.slice(0, NAME_MAX) : '',
    target: g.target === undefined || g.target === null ? '' : String(g.target).slice(0, 12),
    targetDate: typeof g.targetDate === 'string' && DATE_RE.test(g.targetDate) ? g.targetDate : '',
  };
  if (g.kind === 'spirit-tree') out.kind = 'spirit-tree';
  return out;
}

export function saveGoals(data) {
  try { localStorage.setItem(GOALS_KEY(), JSON.stringify(data)); } catch (e) { /* no-op */ }
}

// 読む（無ければ移行して作る）。壊れた値は直して返すが、直しただけでは保存しない
export function loadGoals() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(GOALS_KEY())); } catch (e) { raw = null; }
  if (raw && Array.isArray(raw.goals)) {
    const seen = new Set();
    const goals = raw.goals.map(sanitizeGoal).filter((g) => g && !seen.has(g.id) && seen.add(g.id));
    if (goals.length) {
      const activeGoalId = goals.some((g) => g.id === raw.activeGoalId) ? raw.activeGoalId : goals[0].id;
      return { goals, activeGoalId };
    }
  }
  let calc = null;
  try { calc = JSON.parse(localStorage.getItem(CALC_KEY())); } catch (e) { calc = null; }
  const first = sanitizeGoal({
    id: genGoalId(), name: '',
    target: calc && calc.target !== undefined ? calc.target : '',
    targetDate: calc && calc.targetDate ? calc.targetDate : '',
  });
  const data = { goals: [first], activeGoalId: first.id };
  saveGoals(data);
  return data;
}
export function activeGoal(data) { return data.goals.find((g) => g.id === data.activeGoalId) || data.goals[0]; }

// 目標ごとの要約（残り◯本・◯%・今の週ペースであと約◯週）。週ペースは羽−リサイズドリンクだけ（赤闇は含めない）
export function goalSummaryText(g, current, weekly) {
  const target = Math.max(0, parseFloat(g.target) || 0);
  if (!(target > 0)) return { text: tt('目標本数が未入力', 'No target yet'), achieved: false };
  const remaining = target - current;
  if (remaining <= 0) return { text: tt('達成済み', 'Reached'), achieved: true };
  const pct = Math.min(100, Math.round((current / target) * 100));
  let text = tt(`残り${fmtN(remaining)}本・${pct}%`, `${fmtN(remaining)} left · ${pct}%`);
  if (weekly > 0) {
    const weeks = Math.ceil(remaining / weekly);
    text += tt(`・今の週ペースであと約${weeks}週`, ` · about ${weeks} week${weeks === 1 ? '' : 's'} at this pace`);
  }
  if (g.targetDate) {
    const p = g.targetDate.split('-');
    text += tt(`（目標日 ${+p[1]}/${+p[2]}）`, ` (by ${+p[1]}/${+p[2]})`);
  }
  return { text, achieved: false };
}

/* ── 切替バー ── */
export function goalBarHtml(data) {
  const g = activeGoal(data);
  return '<span class="sc-goal-bar-text" tabindex="0" role="button" data-goal-open>' +
      tt('目標: ', 'Goal: ') + '<b>' + esc(goalDisplayName(g)) + '</b>' +
      (data.goals.length > 1 ? '<span class="sc-goal-bar-count">' + tt(`（${data.goals.length}件）`, ` (${data.goals.length})`) + '</span>' : '') +
    '</span>' +
    '<button type="button" class="sc-goal-bar-btn" data-goal-open title="' + esc(tt('目標の切り替え・追加', 'Switch or add goals')) + '">' +
      '<svg class="inline-icon" width="15" height="15"><use href="#i-folder"/></svg></button>';
}

/* ── 管理モーダル ──
   ctx: { getCurrent(), getWeekly(), onSwitch(id), onChanged() }
   onSwitch は今の入力を目標に書き込んでから切り替える呼び出し側の処理、onChanged はバーの描き直し */
let overlayEl = null;
let editingId = null;
let deletingId = null;
let modalCtx = null;

export function openGoalModal(ctx) {
  modalCtx = ctx;
  editingId = null; deletingId = null;
  document.getElementById('scGoalModalOverlay')?.remove();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'scGoalModalOverlay';
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeGoalModal(); });
  overlay.innerHTML = `
    <div class="modal-card sc-shard-cal-card sc-goal-card">
      <button type="button" class="modal-close-btn" data-act="close"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></button>
      <div class="modal-title">${esc(tt('目標の切り替え', 'Goals'))}</div>
      <div id="scGoalModalBody"></div>
      <div class="pf-add-row">
        <input type="text" id="scGoalNewInput" maxlength="${NAME_MAX}" placeholder="${esc(tt('新しい目標の名前', 'New goal name'))}">
        <button type="button" class="pf-icon-btn pf-row-btn-ok" data-act="add">${esc(tt('追加', 'Add'))}</button>
      </div>
      <p class="sc-goal-hint">${esc(tt('目標ごとに持つのは目標本数と目標日だけです。所持本数・羽・獲得履歴・赤闇のチェック・称号はすべての目標で共通です。名前を押すと切り替わります。',
        'Each goal keeps only its target and date. Your candles, feathers, history, shard checks and titles are shared. Tap a name to switch.'))}</p>
    </div>`;
  document.body.appendChild(overlay);
  overlayEl = overlay;
  overlay.addEventListener('click', onModalClick);
  overlay.addEventListener('keydown', onModalKeydown);
  renderModalBody();
  requestAnimationFrame(() => overlay.classList.add('open'));
}
export function closeGoalModal() {
  editingId = null; deletingId = null;
  overlayEl?.classList.remove('open');
}
export function destroyGoalModal() {
  overlayEl?.remove();
  overlayEl = null; modalCtx = null;
}

export function renderModalBody() {
  const body = overlayEl?.querySelector('#scGoalModalBody');
  if (!body || !modalCtx) return;
  const data = loadGoals();
  const current = modalCtx.getCurrent();
  const weekly = modalCtx.getWeekly();
  body.innerHTML = data.goals.map((g, idx) => {
    const name = esc(goalDisplayName(g));
    if (editingId === g.id) {
      return '<div class="pf-row">' +
        '<input type="text" class="pf-row-input" id="scGoalEditInput" value="' + esc(g.name || goalDisplayName(g)) + '" maxlength="' + NAME_MAX + '">' +
        '<button type="button" class="pf-icon-btn pf-row-btn-ok" data-act="save-rename" data-id="' + g.id + '">' + esc(tt('保存', 'Save')) + '</button>' +
        '<button type="button" class="pf-icon-btn" data-act="cancel">' + esc(tt('取消', 'Cancel')) + '</button></div>';
    }
    if (deletingId === g.id) {
      return '<div class="pf-row">' +
        '<span class="sc-goal-confirm">' + tt(`「${name}」を削除しますか？`, `Delete “${name}”?`) + '</span>' +
        '<button type="button" class="pf-icon-btn pf-row-btn-danger" data-act="confirm-delete" data-id="' + g.id + '">' + esc(tt('削除', 'Delete')) + '</button>' +
        '<button type="button" class="pf-icon-btn" data-act="cancel">' + esc(tt('取消', 'Cancel')) + '</button></div>';
    }
    const isActive = g.id === data.activeGoalId;
    const sum = goalSummaryText(g, current, weekly);
    return '<div class="pf-row' + (isActive ? ' active' : '') + '">' +
      '<span class="sc-goal-row-main">' +
        '<span class="pf-row-name' + (isActive ? ' is-active' : '') + '" tabindex="0" role="button" data-act="switch" data-id="' + g.id + '">' +
          (isActive ? '<svg class="inline-icon" width="13" height="13"><use href="#i-check"/></svg> ' : '') + name + '</span>' +
        '<span class="sc-goal-row-summary' + (sum.achieved ? ' is-achieved' : '') + '">' + esc(sum.text) + '</span>' +
      '</span>' +
      '<button type="button" class="pf-icon-btn sc-goal-mini-btn" data-act="up" data-id="' + g.id + '" title="' + esc(tt('上へ', 'Move up')) + '"' + (idx === 0 ? ' disabled' : '') + '><svg class="inline-icon" width="13" height="13" style="transform:rotate(180deg);"><use href="#i-chevron-down"/></svg></button>' +
      '<button type="button" class="pf-icon-btn sc-goal-mini-btn" data-act="down" data-id="' + g.id + '" title="' + esc(tt('下へ', 'Move down')) + '"' + (idx === data.goals.length - 1 ? ' disabled' : '') + '><svg class="inline-icon" width="13" height="13"><use href="#i-chevron-down"/></svg></button>' +
      '<button type="button" class="pf-icon-btn sc-goal-mini-btn" data-act="duplicate" data-id="' + g.id + '" title="' + esc(tt('複製', 'Duplicate')) + '"><svg class="inline-icon" width="14" height="14"><use href="#i-copy"/></svg></button>' +
      '<button type="button" class="pf-icon-btn sc-goal-mini-btn" data-act="rename" data-id="' + g.id + '" title="' + esc(tt('名前を変える', 'Rename')) + '"><svg class="inline-icon" width="14" height="14"><use href="#i-edit"/></svg></button>' +
      (data.goals.length > 1 ? '<button type="button" class="pf-icon-btn sc-goal-mini-btn" data-act="delete" data-id="' + g.id + '" title="' + esc(tt('削除', 'Delete')) + '"><svg class="inline-icon" width="14" height="14"><use href="#i-trash"/></svg></button>' : '') +
      '</div>';
  }).join('');
  if (editingId) {
    const input = body.querySelector('#scGoalEditInput');
    if (input) { input.focus(); input.select(); }
  }
}

function onModalClick(ev) {
  const el = ev.target.closest ? ev.target.closest('[data-act]') : null;
  if (!el || !modalCtx) return;
  const act = el.dataset.act;
  const id = el.dataset.id;
  if (act === 'close') { closeGoalModal(); return; }
  if (act === 'add') { addGoal(); return; }
  if (act === 'switch') { switchTo(id); return; }
  if (act === 'rename') { deletingId = null; editingId = id; renderModalBody(); return; }
  if (act === 'delete') { editingId = null; deletingId = id; renderModalBody(); return; }
  if (act === 'cancel') { editingId = null; deletingId = null; renderModalBody(); return; }
  if (act === 'save-rename') { saveRename(id); return; }
  if (act === 'confirm-delete') { deletingId = null; deleteGoal(id); return; }
  if (act === 'up' || act === 'down') { moveGoal(id, act === 'up' ? -1 : 1); return; }
  if (act === 'duplicate') duplicateGoal(id);
}
function onModalKeydown(ev) {
  if (ev.target && ev.target.id === 'scGoalEditInput') {
    if (ev.key === 'Enter') { ev.preventDefault(); saveRename(editingId); }
    else if (ev.key === 'Escape') { ev.stopPropagation(); editingId = null; renderModalBody(); }
    return;
  }
  if (ev.target && ev.target.id === 'scGoalNewInput' && ev.key === 'Enter') { ev.preventDefault(); addGoal(); return; }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.dataset && ev.target.dataset.act === 'switch') {
    ev.preventDefault(); switchTo(ev.target.dataset.id);
  }
}

function switchTo(id) {
  modalCtx.onSwitch(id);
  renderModalBody();
}
function addGoal() {
  const input = overlayEl?.querySelector('#scGoalNewInput');
  const name = (input?.value || '').trim().slice(0, NAME_MAX);
  modalCtx.onSwitch(null, { id: genGoalId(), name: name || tt('新しい目標', 'New goal'), target: '', targetDate: '' });
  if (input) input.value = '';
  renderModalBody();
}
function saveRename(id) {
  const input = overlayEl?.querySelector('#scGoalEditInput');
  const next = (input?.value || '').trim().slice(0, NAME_MAX);
  editingId = null;
  if (next) {
    const data = loadGoals();
    const g = data.goals.find((x) => x.id === id);
    if (g) { g.name = next; saveGoals(data); modalCtx.onChanged(); }
  }
  renderModalBody();
}
function deleteGoal(id) {
  const data = loadGoals();
  if (data.goals.length <= 1) return;
  const rest = data.goals.filter((g) => g.id !== id);
  if (data.activeGoalId === id) {
    saveGoals({ goals: rest, activeGoalId: rest[0].id });
    modalCtx.onSwitch(rest[0].id, null, { skipSaveFields: true });
  } else {
    saveGoals({ goals: rest, activeGoalId: data.activeGoalId });
    modalCtx.onChanged();
  }
  renderModalBody();
}
function moveGoal(id, dir) {
  const data = loadGoals();
  const i = data.goals.findIndex((g) => g.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= data.goals.length) return;
  [data.goals[i], data.goals[j]] = [data.goals[j], data.goals[i]];
  saveGoals(data);
  modalCtx.onChanged();
  renderModalBody();
}
function duplicateGoal(id) {
  const data = loadGoals();
  const i = data.goals.findIndex((g) => g.id === id);
  if (i < 0) return;
  const src = data.goals[i];
  const copy = { id: genGoalId(), name: tt(`${goalDisplayName(src)}のコピー`, `${goalDisplayName(src)} copy`).slice(0, NAME_MAX), target: src.target, targetDate: src.targetDate };
  data.goals.splice(i + 1, 0, copy);
  saveGoals(data);
  modalCtx.onChanged();
  renderModalBody();
}
