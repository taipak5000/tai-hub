/* ================================================================
   nomacan-pro-plan-view.js — 「道順の見積りと比較」カード
   計算は nomacan-pro-plan.js。ここはDOMの組み立てとイベントだけ。

   作り方は nomacan-pro-extras.js と同じ: 入力欄のある骨組みは1回だけ描き、
   結果の部分（#nmpPl*）だけを差し替える（入力中にフォーカスが外れないように）。
   ── 呼び出し側(nomacan-pro-view.js)との取り決め ──
   ctx.get() … { areas, myRoutes, carryOverPercent, carryOverGap, dailyBonusArea, dailyShard, targetCandles }
   ctx.onSelectionChanged() … エリアの選択を書き換えた後に呼ぶ（保存・エリア一覧と上段の再描画）
   ctx.showToast(msg, type, action)
   ================================================================ */
import { CURRENT_LANG } from '../../js/i18n.js';
import { nsKey } from '../../js/state.js';
import { displayAreaName as displayAreaNameRaw } from './data/area-names-en.js';
import * as S from './nomacan-pro-state.js';
import * as P from './nomacan-pro-plan.js';

const SETTINGS_KEY = () => nsKey('skyNomacanProPlan_v1');
// 時間が決まっているイベント（その時刻に行かないと取れない）。nomacan-pro-extras.js の TIMED_EVENTS と同じサブエリア名
const TIMED_SUBS = ['間欠泉（ウニ）', '先祖の食楽（パン）', 'ウミガメの軌跡（パンと上限共有）'];

let ctx = null;
let rootEl = null;
// 移動・読み込みの既定は2秒（ホームのゲートから各エリアまで、かかっても2秒・ジャンプダッシュなら1秒以内）
export const DEFAULT_MOVE_SEC = 2;
let settings = { moveSec: DEFAULT_MOVE_SEC, basis: 'measured', skipAreas: [], target: 0 };
let undoSnap = null;
let depSource = 'sel'; // 出発時刻を出す対象（'sel'＝今の選択／ルートのid）
let depTimer = null;

const en = () => CURRENT_LANG === 'en';
const L = (ja, enText) => (en() ? enText : ja);
const esc = (str) => String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const areaName = (ja) => String(ja).split('・').map((x) => displayAreaNameRaw(CURRENT_LANG, x)).join('・');

function fmtSec(sec) {
  const v = Math.max(0, Math.round(Number(sec) || 0));
  if (v >= 3600) {
    const h = Math.floor(v / 3600); const mm = Math.round((v % 3600) / 60);
    return en() ? `${h}h ${mm}m` : `${h}時間${mm}分`;
  }
  const m = Math.floor(v / 60); const r = v % 60;
  if (en()) return m ? `${m}m${r ? ` ${r}s` : ''}` : `${r}s`;
  return m ? `${m}分${r ? `${r}秒` : ''}` : `${r}秒`;
}
const fmtRate = (v) => (v > 0 ? v.toFixed(1) : '–');

// 自動選択（nomacan-pro-top.js）からも読むので、描画していなくても読めるようにしておく
export function readPlanSettings() {
  loadSettings();
  return { moveSec: settings.moveSec, skipAreas: new Set(settings.skipAreas) };
}
function loadSettings() {
  settings = { moveSec: DEFAULT_MOVE_SEC, basis: 'measured', skipAreas: [], target: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY()) || 'null');
    if (raw && typeof raw === 'object') {
      settings = {
        moveSec: raw.moveSec == null || raw.moveSec === '' ? DEFAULT_MOVE_SEC : Math.max(0, Number(raw.moveSec) || 0),
        basis: raw.basis === 'estimate' ? 'estimate' : 'measured',
        skipAreas: Array.isArray(raw.skipAreas) ? raw.skipAreas.filter((x) => typeof x === 'string') : [],
        target: Math.max(0, Math.min(20, Number(raw.target) || 0)),
      };
    }
  } catch (e) { /* 壊れていたら既定値のまま */ }
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY(), JSON.stringify(settings)); } catch (e) { /* noop */ }
}

function baseLight() {
  return S.baseLightFor(ctx.get()).total;
}
function targetCandles() {
  if (settings.target > 0) return settings.target;
  const t = Number(ctx.get().targetCandles) || 0;
  return Math.max(1, Math.min(20, t || 15));
}
function skipSet() { return new Set(settings.skipAreas); }
function unitLabel(u) {
  let name = u.kind === 'sub' ? `${areaName(u.area.name)}・${areaName(u.ref.name)}` : areaName(u.ref.name);
  if (u.skipNames && u.skipNames.length) name += L(`（${u.skipNames.map(areaName).join('・')}は寄らない）`, ` (skip ${u.skipNames.map(areaName).join(', ')})`);
  return TIMED_SUBS.includes(u.ref.name) ? `${name} ⏰` : name;
}

/* ================================================================
   骨組み
   ================================================================ */
function shellHtml() {
  return `
    <div class="nmp-pl-block">
      <div class="nmp-pl-title">${esc(L('今の選択の見積り', 'Current selection'))}</div>
      <div id="nmpPlNow"></div>
    </div>
    <div class="nmp-pl-block">
      <div class="nmp-pl-title">${esc(L('次の1本まで', 'To the next candle'))}</div>
      <div id="nmpPlNext"></div>
    </div>
    <div class="nmp-pl-block">
      <div class="nmp-pl-title nmp-pl-title-row">
        <span>${esc(L('いちばん短い組み合わせ', 'Fastest combination'))}</span>
        <label class="nmp-pl-target">${esc(L('目標', 'Goal'))} <input type="number" id="nmpPlTarget" min="1" max="20" step="1" value="${targetCandles()}"> ${esc(L('本', 'candles'))}</label>
      </div>
      <div id="nmpPlBest"></div>
    </div>
    <div class="nmp-pl-block">
      <div class="nmp-pl-title nmp-pl-title-row">
        <span>${esc(L('出発時刻', 'When to leave'))}</span>
        <select id="nmpPlDepSrc" class="nmp-pl-basis" aria-label="${esc(L('出発時刻を出す道順', 'Route to plan'))}"></select>
      </div>
      <div id="nmpPlDep"></div>
    </div>
    <div class="nmp-pl-block">
      <div class="nmp-pl-title nmp-pl-title-row">
        <span>${esc(L('ルート比べ', 'Compare routes'))}</span>
        <select id="nmpPlBasis" class="nmp-pl-basis">
          <option value="measured"${settings.basis === 'measured' ? ' selected' : ''}>${esc(L('実測があれば実測で', 'Use my timings if any'))}</option>
          <option value="estimate"${settings.basis === 'estimate' ? ' selected' : ''}>${esc(L('目安だけで', 'Estimates only'))}</option>
        </select>
      </div>
      <div id="nmpPlCompare"></div>
    </div>
    <details class="nmp-pl-settings">
      <summary>${esc(L('見積りの設定', 'Estimate settings'))}</summary>
      <label class="nmp-pl-row">
        <span>${esc(L('エリアをまたぐ移動・読み込み（1回あたり）', 'Travel and loading between realms (each)'))}</span>
        <span><input type="number" id="nmpPlMove" min="0" max="600" step="1" value="${settings.moveSec}"> ${esc(L('秒', 's'))}</span>
      </label>
      <p class="nmp-pl-note">${esc(L('ホームのゲートから各エリアへ入る時間です（既定は2秒）。0にすると、エリアの時間だけで計算します。この設定は「高効率エリアを自動選択」にも使います。', 'Time to reach each realm from the home gates (2s by default). Set 0 to count area times only. Also used by Auto-Select.'))}</p>
      <div class="nmp-pl-subtitle">${esc(L('組み合わせに使うエリア', 'Realms to use in the fastest combination'))}</div>
      <div id="nmpPlAreas" class="nmp-pl-areas"></div>
      <p class="nmp-pl-note">${esc(L('今日は行かないエリアは外してください。「高効率エリアを自動選択」もここで選んだエリアだけを使います。', 'Untick realms you won\'t visit today. Auto-Select uses only the ticked realms too.'))}</p>
    </details>
    <p class="nmp-pl-note">${esc(L('時間は「エリア管理」の所要時間（実測で置き換えたものはその値）を足した目安です。⏰は決まった時刻にしか取れないものです。', 'Times add up the durations in Area Management (your measured times where saved). ⏰ marks things available only at set times.'))}</p>`;
}

/* ================================================================
   結果の描画
   ================================================================ */
export function renderPlan() {
  if (!rootEl || !ctx) return;
  const v = ctx.get();
  const areas = v.areas || [];
  const base = baseLight();
  renderAreaChecks(areas);
  renderNow(areas, base);
  renderNext(areas, base);
  renderBest(areas, base);
  renderDeparture(areas, v.myRoutes || []);
  renderCompare(areas, v.myRoutes || [], base);
}

function statsHtml(est) {
  return `<div class="nmp-ef-stats">
    <div><b>${est.candles}</b><span>${esc(L('本', 'candles'))}</span></div>
    <div><b>${esc(fmtSec(est.time))}</b><span>${esc(L('目安の時間', 'Est. time'))}</span></div>
    <div><b>${fmtRate(est.perHour)}</b><span>${esc(L('本/時', 'per hour'))}</span></div>
    <div><b>${est.perCandle > 0 ? esc(fmtSec(est.perCandle)) : '–'}</b><span>${esc(L('1本あたり', 'per candle'))}</span></div>
  </div>`;
}

function renderNow(areas, base) {
  const el = rootEl.querySelector('#nmpPlNow');
  const est = P.estimateSelection(areas, base, settings.moveSec);
  if (est.light <= 0) {
    el.innerHTML = `<p class="nmp-pl-empty">${esc(L('エリア管理で回る場所を選ぶと、かかる時間と効率がここに出ます。', 'Pick places in Area Management to see the time and efficiency here.'))}</p>`;
    return;
  }
  const parts = [];
  if (est.move > 0) parts.push(L(`エリアの時間${fmtSec(est.areaTime)}＋移動${est.legs}回で${fmtSec(est.move)}`, `${fmtSec(est.areaTime)} in areas + ${est.legs} trips (${fmtSec(est.move)})`));
  if (base > 0) parts.push(L(`エリア以外の火種${base}を含む`, `includes ${base} light from outside areas`));
  el.innerHTML = `${statsHtml(est)}${parts.length ? `<p class="nmp-pl-note">${esc(parts.join(L('。', '. ')))}${L('。', '.')}</p>` : ''}`;
}

function renderNext(areas, base) {
  const el = rootEl.querySelector('#nmpPlNext');
  const r = P.nextCandlePlan(areas, base, settings.moveSec, skipSet());
  const lines = [];
  if (r.capped) {
    lines.push(L('20本に届いています。', 'You\'ve reached 20 candles.'));
  } else if (r.est.light <= 0 && base <= 0) {
    lines.push(L('まだ何も選んでいません。', 'Nothing is selected yet.'));
  } else {
    const k = r.est.candles + 1;
    if (!r.extra) {
      lines.push(L(`あと${r.need}火種。選んでいるサブエリアの取り残し（${r.freeNames.map(areaName).join('、')}）を拾えば、時間を足さずに${k}本目に届きます。`,
        `${r.need} more light. Picking up what's left in places you already visit (${r.freeNames.map(areaName).join(', ')}) reaches candle ${k} at no extra time.`));
    } else if (!r.extra.ok) {
      lines.push(L(`あと${r.need}火種ですが、使うエリアの中では届きません。`, `${r.need} more light, but the selected realms can't reach it.`));
    } else {
      const names = r.extra.units.map(unitLabel).join(L('、', ', '));
      const free = r.freeLight > 0 ? L(`取り残しの${r.freeLight}火種に加えて、`, `Besides ${r.freeLight} light left in places you visit, `) : '';
      lines.push(L(`あと${r.need}火種。${free}「${names}」を足すのがいちばん短く、+${fmtSec(r.extra.time)}で${k}本目です。`,
        `${r.need} more light. ${free}adding "${names}" is fastest: +${fmtSec(r.extra.time)} for candle ${k}.`));
    }
  }
  const rem = P.removableUnits(areas, base).slice(0, 3);
  if (rem.length) {
    const list = rem.map((x) => `${areaName(x.name)}（−${fmtSec(x.time)}）`).join(L('、', ', '));
    lines.push(L(`外しても本数が変わらない場所: ${list}`, `Places you can drop without losing a candle: ${list}`));
  }
  el.innerHTML = lines.map((s) => `<p class="nmp-pl-line">${esc(s)}</p>`).join('');
}

let lastBest = null;
function renderBest(areas, base) {
  const el = rootEl.querySelector('#nmpPlBest');
  const goal = targetCandles();
  const need = P.lightForCandles(goal) - base;
  if (need <= 0) {
    lastBest = null;
    el.innerHTML = `<p class="nmp-pl-line">${esc(L(`エリア以外の火種だけで${goal}本に届いています。`, `Light from outside areas already reaches ${goal} candles.`))}</p>`;
    return;
  }
  const cands = P.buildCandidates(areas, skipSet());
  const plan = P.minTimePlan(cands, need, settings.moveSec);
  lastBest = plan.ok ? plan : null;
  if (!plan.ok) {
    el.innerHTML = `<p class="nmp-pl-line">${esc(L(`使うエリアの中では${goal}本に届きません。設定で使うエリアを増やすか、目標を下げてください。`, `The selected realms can't reach ${goal} candles. Add realms in settings or lower the goal.`))}</p>`;
    return;
  }
  const cur = P.estimateSelection(areas, base, settings.moveSec);
  const listHtml = plan.units.map((u) => `<li><span>${esc(unitLabel(u))}</span><span class="num">${esc(fmtSec(u.time))}</span></li>`).join('');
  const moveNote = settings.moveSec > 0 ? L(`（移動${plan.areas.length}回を含む）`, ` (incl. ${plan.areas.length} trips)`) : '';
  const cmp = [];
  if (cur.light > 0 && cur.candles >= goal && cur.time > plan.time + 0.5) {
    cmp.push(L(`今の選択より${fmtSec(cur.time - plan.time)}短くなります。`, `${fmtSec(cur.time - plan.time)} shorter than your current selection.`));
  }
  if (cands.skipped.length) {
    cmp.push(L(`所要時間が0のため使っていない場所: ${cands.skipped.map(areaName).join('、')}`, `Not used because their time is 0: ${cands.skipped.map(areaName).join(', ')}`));
  }
  el.innerHTML = `
    <p class="nmp-pl-line"><b>${esc(L(`${goal}本をいちばん短くて${fmtSec(plan.time)}`, `${goal} candles in ${fmtSec(plan.time)} at best`))}</b>${esc(moveNote)}</p>
    <ul class="nmp-pl-list">${listHtml}</ul>
    ${cmp.map((s) => `<p class="nmp-pl-note">${esc(s)}</p>`).join('')}
    <button type="button" class="nmp-btn nmp-btn-orange nmp-btn-block" data-pl="apply">${esc(L('この組み合わせを選ぶ', 'Select this combination'))}</button>`;
}

function renderCompare(areas, routes, base) {
  const el = rootEl.querySelector('#nmpPlCompare');
  const rows = [];
  const now = P.estimateSelection(areas, base, settings.moveSec);
  if (now.light > 0) rows.push({ name: L('今の選択', 'Current selection'), est: now, measured: null });
  routes.forEach((r) => {
    if (!r || !Array.isArray(r.selectedSpotIds) || !r.selectedSpotIds.length) return;
    const est = P.estimateRoute(areas, r, base, settings.moveSec);
    rows.push({ name: r.name || L('名前なし', 'Untitled'), est, measured: settings.basis === 'measured' ? est.spread : null });
  });
  if (!rows.length) {
    el.innerHTML = `<p class="nmp-pl-empty">${esc(L('マイルートを保存すると、ここで並べて比べられます。', 'Save routes in My Routes to compare them here.'))}</p>`;
    return;
  }
  rows.forEach((row) => {
    row.time = row.measured ? row.measured.median : row.est.time;
    row.perHour = row.time > 0 ? row.est.gained / row.time * 3600 : 0;
  });
  rows.sort((a, b) => b.perHour - a.perHour);
  const top = rows[0].perHour;
  const body = rows.map((row) => {
    const m = row.measured;
    const timeCell = m
      ? `${esc(fmtSec(m.median))}<br><small>${esc(L(`実測${m.count}回 ${fmtSec(m.best)}〜${fmtSec(m.worst)}`, `${m.count} runs ${fmtSec(m.best)}–${fmtSec(m.worst)}`))}</small>`
      : `${esc(fmtSec(row.est.time))}<br><small>${esc(L('目安', 'estimate'))}</small>`;
    const best = top > 0 && row.perHour === top;
    return `<tr class="${best ? 'is-best' : ''}">
      <td class="nmp-ef-name">${best ? '★ ' : ''}${esc(row.name)}</td>
      <td class="num">${row.est.candles}<br><small>${esc(L(`火種${row.est.light}`, `${row.est.light} light`))}</small></td>
      <td class="num">${timeCell}</td>
      <td class="num nmp-ef-ph">${fmtRate(row.perHour)}</td>
    </tr>`;
  }).join('');
  el.innerHTML = `<div class="nmp-ef-tablewrap"><table class="nmp-ef-table nmp-pl-table">
    <thead><tr><th>${esc(L('ルート', 'Route'))}</th><th class="num">${esc(L('本数', 'Candles'))}</th><th class="num">${esc(L('時間', 'Time'))}</th><th class="num">${esc(L('本/時', 'Per hour'))}</th></tr></thead>
    <tbody>${body}</tbody></table></div>
    <p class="nmp-pl-note">${esc(L('実測は、マイルートのタイマーで止めた時の記録（直近20回）の中央値です。本数は今日の繰越・ボーナスを含みます。', 'Timings use the median of your route timer runs (last 20). Candle counts include today\'s carry-over and bonuses.'))}</p>`;
}

/* ---------- 出発時刻 ---------- */
const clockFmt = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = (ms) => clockFmt.format(new Date(ms));
const stepName = (st) => (st.sub ? `${areaName(st.area.name)}・${areaName(st.sub.name)}` : areaName(st.area.name));
const minsText = (ms) => fmtSec(Math.round(ms / 60000) * 60);
let lastDepOptions = '';
function renderDepSource(routes) {
  const sel = rootEl.querySelector('#nmpPlDepSrc');
  const list = routes.filter((r) => r && Array.isArray(r.selectedSpotIds) && r.selectedSpotIds.length);
  if (depSource !== 'sel' && !list.some((r) => r.id === depSource)) depSource = 'sel';
  const key = list.map((r) => `${r.id}\u0001${r.name}`).join('\u0002') + '|' + depSource;
  if (key === lastDepOptions) return list;
  lastDepOptions = key;
  sel.innerHTML = `<option value="sel">${esc(L('今の選択', 'Current selection'))}</option>${list.map((r) => `<option value="${esc(r.id)}"${r.id === depSource ? ' selected' : ''}>${esc(r.name || L('名前なし', 'Untitled'))}</option>`).join('')}`;
  sel.value = depSource;
  return list;
}
function orderListHtml(sim) {
  const stopBy = new Map(sim.stops.map((x) => [x.step, x]));
  let t = sim.dep;
  let prevArea = null;
  const mv = Math.max(0, Number(settings.moveSec) || 0) * 1000;
  const items = [];
  sim.order.forEach((st) => {
    if (st.area !== prevArea) t += mv;
    prevArea = st.area;
    const stop = stopBy.get(st);
    let note = '';
    if (stop) {
      t = stop.start;
      note = stop.wait >= 30000
        ? L(`${clock(stop.start)}開始・待ち${minsText(stop.wait)}`, `starts ${clock(stop.start)}, wait ${minsText(stop.wait)}`)
        : L(`${clock(stop.start)}開始`, `starts ${clock(stop.start)}`);
    }
    items.push(`<li${stop ? ' class="is-timed"' : ''}><span>${esc(clock(t))}</span><span>${esc(stepName(st))}${stop ? ' ⏰' : ''}${note ? `<small>${esc(note)}</small>` : ''}</span></li>`);
    t += (Number(st.time) || 0) * 1000;
  });
  return `<ol class="nmp-pl-order">${items.join('')}</ol>`;
}
function leaveLine(dep, end, wait, nowMs) {
  const until = dep - nowMs;
  const head = until >= 60000
    ? L(`${clock(dep)}に出発（あと${minsText(until)}）`, `Leave at ${clock(dep)} (in ${minsText(until)})`)
    : L('今すぐ出発', 'Leave now');
  const tail = L(`すると、${clock(end)}ごろに終わります。出てから終わるまで${minsText(end - dep)}、そのうち待ちは${minsText(wait)}です。`,
    `, finish around ${clock(end)}: ${minsText(end - dep)} in all, ${minsText(wait)} of it waiting.`);
  return `<p class="nmp-pl-line"><b>${esc(head)}</b>${esc(tail)}</p>`;
}
function renderDeparture(areas, routes) {
  const el = rootEl.querySelector('#nmpPlDep');
  const list = renderDepSource(routes);
  const nowMs = Date.now();
  const mv = settings.moveSec;
  const route = depSource === 'sel' ? null : list.find((r) => r.id === depSource);
  const steps = route ? P.routeSteps(areas, route) : P.selectionSteps(areas);
  if (!steps.length) {
    el.innerHTML = `<p class="nmp-pl-empty">${esc(route ? L('このルートには回る場所がありません。', 'This route has no places.') : L('エリア管理で回る場所を選ぶと、出る時刻をここで出します。', 'Pick places in Area Management to plan when to leave.'))}</p>`;
    return;
  }
  if (!steps.some((s) => s.timed)) {
    el.innerHTML = `<p class="nmp-pl-empty">${esc(L('時刻の決まった場所（ウニ・パン・ウミガメ）が入っていないので、いつ出ても同じです。', 'No timed places (geyser, bread, turtle), so any time works.'))}</p>`;
    return;
  }
  const out = [];
  let span;
  if (route) {
    const fx = P.bestDeparture(steps, nowMs, mv);
    const b = fx.best;
    span = b.end - b.dep;
    out.push(leaveLine(b.dep, b.end, b.wait, nowMs));
    out.push(orderListHtml({ ...b, order: steps }));
    const re = P.planOrder(steps, nowMs, mv);
    if (re && re.span < span - 60000) {
      out.push(`<p class="nmp-pl-note">${esc(L(`順番を入れ替えると、出てから終わるまでが${minsText(span - re.span)}短くなります（${clock(re.dep)}に出て${re.order.map(stepName).join(' → ')}）。`,
        `Reordering saves ${minsText(span - re.span)} (leave ${clock(re.dep)}: ${re.order.map(stepName).join(' → ')}).`))}</p>`);
    }
  } else {
    const pl = P.planOrder(steps, nowMs, mv);
    span = pl.span;
    out.push(leaveLine(pl.dep, pl.sim.end, pl.wait, nowMs));
    out.push(orderListHtml({ ...pl.sim, order: pl.order }));
    if (pl.dep - nowMs >= 5 * 60000 && pl.now) {
      out.push(`<p class="nmp-pl-note">${esc(L(`今すぐ出ると${clock(pl.now.sim.end)}ごろに終わり、待ちは${minsText(pl.now.wait)}です。`, `Leaving now, you finish around ${clock(pl.now.sim.end)} with ${minsText(pl.now.wait)} of waiting.`))}</p>`);
    }
  }
  // パンとウミガメはどちらか一方しか数えないので、時刻の合う方を勧める
  P.capSwapOptions(areas, steps).forEach((sw) => {
    const alt = P.planOrder(sw.steps, nowMs, mv);
    if (alt && alt.span < span - 60000) {
      out.push(`<p class="nmp-pl-note">${esc(L(`「${areaName(sw.from.name)}」の代わりに「${areaName(sw.to.name)}」にすると、出てから終わるまでが${minsText(span - alt.span)}短くなります（${clock(alt.dep)}に出発）。`,
        `Doing "${areaName(sw.to.name)}" instead of "${areaName(sw.from.name)}" saves ${minsText(span - alt.span)} (leave ${clock(alt.dep)}).`))}</p>`);
    }
  });
  out.push(`<p class="nmp-pl-note">${esc(L('ウニ・パン・ウミガメは、始まる時刻ちょうどに着く前提です。時刻は日本時間です。', 'Assumes you arrive right when the geyser, bread or turtle starts. Times are Japan time.'))}</p>`);
  el.innerHTML = out.join('');
}

let lastAreaNames = '';
function renderAreaChecks(areas) {
  const box = rootEl.querySelector('#nmpPlAreas');
  const names = areas.filter((a) => a && !S.isTemplateRouteName(a.name)).map((a) => a.name);
  const key = names.join('\u0001') + '\u0002' + settings.skipAreas.join('\u0001');
  if (key === lastAreaNames) return;
  lastAreaNames = key;
  const skip = skipSet();
  box.innerHTML = names.map((n) => `<label class="nmp-pl-area"><input type="checkbox" data-pl-area="${esc(n)}"${skip.has(n) ? '' : ' checked'}> ${esc(areaName(n))}</label>`).join('');
}

/* ================================================================
   イベント
   ================================================================ */
function onClick(e) {
  const btn = e.target.closest('[data-pl]');
  if (!btn) return;
  if (btn.dataset.pl === 'apply' && lastBest) {
    const areas = ctx.get().areas || [];
    undoSnap = S.captureSelections(areas);
    P.applyPlanUnits(areas, lastBest.units);
    ctx.onSelectionChanged();
    ctx.showToast(L('いちばん短い組み合わせを選びました', 'Selected the fastest combination'), 'success', {
      label: L('元に戻す', 'Undo'),
      onClick: () => {
        if (!undoSnap) return;
        S.restoreSelections(ctx.get().areas || [], undoSnap);
        undoSnap = null;
        ctx.onSelectionChanged();
      },
      onExpire: () => { undoSnap = null; },
    });
  }
}
function onInput(e) {
  const id = e.target.id;
  if (id === 'nmpPlMove') {
    settings.moveSec = Math.max(0, Math.min(600, Number(e.target.value) || 0));
  } else if (id === 'nmpPlTarget') {
    const n = Math.round(Number(e.target.value) || 0);
    if (n < 1 || n > 20) return;
    settings.target = n;
  } else {
    return;
  }
  saveSettings();
  renderPlan();
}
function onChange(e) {
  if (e.target.id === 'nmpPlDepSrc') {
    depSource = e.target.value || 'sel';
    lastDepOptions = '';
    renderPlan();
    return;
  }
  if (e.target.id === 'nmpPlBasis') {
    settings.basis = e.target.value === 'estimate' ? 'estimate' : 'measured';
  } else if (e.target.dataset && e.target.dataset.plArea) {
    const n = e.target.dataset.plArea;
    const s = skipSet();
    if (e.target.checked) s.delete(n); else s.add(n);
    settings.skipAreas = [...s];
  } else {
    return;
  }
  saveSettings();
  renderPlan();
}

export function mountPlan(el, context) {
  if (!el) return;
  ctx = context;
  rootEl = el;
  lastAreaNames = '';
  lastDepOptions = '';
  loadSettings();
  el.innerHTML = shellHtml();
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  el.addEventListener('change', onChange);
  renderPlan();
  // 出発までの残り時間が古くならないよう、1分ごとに出発時刻だけ描き直す
  if (depTimer) clearInterval(depTimer);
  depTimer = setInterval(() => { if (rootEl && ctx) { const v = ctx.get(); renderDeparture(v.areas || [], v.myRoutes || []); } }, 60000);
}
export function unmountPlan() {
  if (rootEl) {
    rootEl.removeEventListener('click', onClick);
    rootEl.removeEventListener('input', onInput);
    rootEl.removeEventListener('change', onChange);
  }
  if (depTimer) { clearInterval(depTimer); depTimer = null; }
  ctx = null; rootEl = null; lastBest = null; undoSnap = null; lastDepOptions = '';
}
