/* ================================================================
   nomacan-pro-map-view.js — 「道順マップ」カード
   ホームを真ん中に、各エリアをまわりに並べた略図（ゲートでつながる形）。
   回る順にホームからの線を濃くし、エリアに何番目に行くかを付ける。
   エリアをタップすると中のサブエリアが出て、「今の選択」ならタップで選ぶ・外すができる。
   実際の地形の位置は表していない（ソーシャルライト・ランダムの火種は場所がまちまちなので1つの丸にまとめる）。
   ── 呼び出し側(nomacan-pro-view.js)との取り決め ──
   ctx.get() … { areas, myRoutes, carryOverPercent, carryOverGap, dailyBonusArea, dailyShard }
   ctx.onSelectionChanged() … 選択を書き換えた後に呼ぶ（保存・エリア一覧と上段の再描画）
   ctx.areaVisual(area) … { icon, color }（エリア管理と同じアイコンと色）
   ================================================================ */
import { CURRENT_LANG } from '../../js/i18n.js';
import { displayAreaName as displayAreaNameRaw } from './data/area-names-en.js';
import * as S from './nomacan-pro-state.js';
import * as P from './nomacan-pro-plan.js';
import { readPlanSettings } from './nomacan-pro-plan-view.js';

let ctx = null;
let rootEl = null;
let source = 'sel'; // 'sel'＝今の選択／ルートのid
let openAreaId = null; // 中身を開いているエリア
let lastOptions = '';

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

function shellHtml() {
  return `
    <div class="nmp-pl-title nmp-pl-title-row">
      <span>${esc(L('表示する道順', 'Route to show'))}</span>
      <select id="nmpMapSrc" class="nmp-pl-basis" aria-label="${esc(L('地図に出す道順', 'Route to show on the map'))}"></select>
    </div>
    <div id="nmpMapResult"></div>
    <p class="nmp-pl-note">${esc(L('ホームのゲートから各エリアへ行く形の略図で、実際の位置関係ではありません。番号は回る順番です。⏰の場所がある時は「出発時刻」と同じ順番で並べます。', 'A schematic of the home gates, not real positions. Numbers show the visit order. With ⏰ places, the order matches "When to leave".'))}</p>`;
}

function routesWithStops() {
  return (ctx.get().myRoutes || []).filter((r) => r && Array.isArray(r.selectedSpotIds) && r.selectedSpotIds.length);
}
function renderSource() {
  const sel = rootEl.querySelector('#nmpMapSrc');
  const list = routesWithStops();
  if (source !== 'sel' && !list.some((r) => r.id === source)) source = 'sel';
  const key = list.map((r) => `${r.id}\u0001${r.name}`).join('\u0002') + '|' + source + '|' + CURRENT_LANG;
  if (key !== lastOptions) {
    lastOptions = key;
    sel.innerHTML = `<option value="sel">${esc(L('今の選択（タップで選べます）', 'Current selection (tap to pick)'))}</option>${list.map((r) => `<option value="${esc(r.id)}">${esc(r.name || L('名前なし', 'Untitled'))}</option>`).join('')}`;
  }
  sel.value = source;
  return list.find((r) => r.id === source) || null;
}

// 回る順の手順（時刻の決まった場所がある「今の選択」は、出発時刻の計算と同じ順番に並べ替える）
function orderedSteps(areas, route, moveSec) {
  if (route) return P.routeSteps(areas, route);
  const steps = P.selectionSteps(areas);
  if (steps.some((s) => s.timed)) {
    const pl = P.planOrder(steps, Date.now(), moveSec);
    if (pl && pl.order) return pl.order;
  }
  return steps;
}

function mapAreas(areas) {
  return (areas || []).filter((a) => a && !S.isTemplateRouteName(a.name));
}
// 「20本ルート」の型はサブエリアの名前がエリア名（「雨林（固定）」「草原」…）なので、そのエリアの丸に載せる
function nodeAreaOf(area, sub, nodes) {
  if (!area) return null;
  if (!S.isTemplateRouteName(area.name)) return area;
  if (!sub) return null;
  const bare = String(sub.name).replace(/（[^）]*）/g, '').trim();
  return nodes.find((a) => a.name === bare) || nodes.find((a) => bare.startsWith(a.name)) || null;
}

// サブエリア1つ分の火種と時間（今の選択／ルート）。on はその道順に入っているか
function subTotals(area, sub, route) {
  if (route) {
    const ids = new Set(route.selectedSpotIds);
    const st = S.getRouteStats([{ ...area, subAreas: [sub] }], route);
    const on = ids.has(sub.id) || (sub.spots || []).some((sp) => sp && ids.has(sp.id));
    return { on, light: st.light, time: st.time };
  }
  const on = S.subHasSelection(sub);
  return { on, light: on ? S.subSelectedLight(sub) : 0, time: on ? S.subSelectedTime(sub) : 0 };
}
// 丸ごとのエリア（サブエリアが無い）の分
function areaOnlyTotals(area, route) {
  if (route) { const on = route.selectedSpotIds.includes(area.id); return { on, light: on ? (area.light || 0) : 0, time: on ? (area.time || 0) : 0 }; }
  const st = S.getMainAreaStats(area);
  return { on: st.light > 0, light: st.light, time: st.time };
}

function nodeHtml(area, x, y, info, isHub) {
  const vis = ctx.areaVisual ? ctx.areaVisual(area) : { icon: 'i-pin', color: 'blue' };
  const visited = info.order.length > 0;
  const cls = ['nmp-map-node', isHub ? 'is-hub' : '', visited ? 'is-on' : '', openAreaId === area.id ? 'is-open' : ''].filter(Boolean).join(' ');
  const badge = visited ? `<span class="nmp-map-badge">${info.order.join('·')}</span>` : '';
  const timed = info.timed ? '<span class="nmp-map-timed" aria-hidden="true">⏰</span>' : '';
  const meta = info.light > 0 ? `<span class="nmp-map-meta">${esc(L(`火種${info.light}`, `${info.light} light`))}</span>` : '';
  const label = `${areaName(area.name)}${visited ? L(`、${info.order.join('・')}番目`, `, stop ${info.order.join(', ')}`) : ''}`;
  return `<button type="button" class="${cls}" style="left:${x}%;top:${y}%;" data-map-area="${esc(area.id)}" aria-pressed="${openAreaId === area.id}" aria-label="${esc(label)}">
      <span class="nmp-area-icon-badge c-${vis.color}"><svg width="14" height="14"><use href="#${vis.icon}"/></svg></span>
      <span class="nmp-map-name">${esc(areaName(area.name))}</span>${meta}${badge}${timed}
    </button>`;
}

// エリアを開いた時の中身（サブエリアのチップ）。entries … この丸に載るサブエリア（型のものも含む）
// orderOf … サブエリア（丸ごとのエリアはエリア）のid → 何番目に入るエリアか（丸の番号と同じ数え方）
function detailHtml(node, entries, route, orderOf) {
  const editable = !route;
  const chips = entries.map(({ area, sub }) => {
    if (!sub) {
      const tt = areaOnlyTotals(area, route);
      return chipHtml({ id: area.id, kind: 'area', name: area.name, on: tt.on, light: tt.on ? tt.light : (area.light || 0), time: area.time || 0, num: orderOf.get(area.id), timed: false, editable });
    }
    const tt = subTotals(area, sub, route);
    const num = orderOf.get(sub.id) || (tt.on ? orderOf.get(area.id) : undefined);
    return chipHtml({ id: sub.id, kind: 'sub', name: sub.name, on: tt.on, light: tt.on ? tt.light : S.subTotalLight(sub), time: tt.on ? tt.time : (sub.time || 0), num, timed: !!P.timedSlotOfSub(sub), editable });
  });
  const hint = editable
    ? L('タップで選ぶ・外す（スポットのあるサブエリアは、今日取れるものをまとめて選びます）', 'Tap to pick or drop (areas with spots pick everything available today)')
    : L('保存したルートは見るだけです。変えるときはマイルートから読み込んでください。', 'Saved routes are view only. Load the route from My Routes to change it.');
  return `<div class="nmp-map-detail">
      <div class="nmp-map-detail-head"><span>${esc(areaName(node.name))}</span><button type="button" class="nmp-map-close" data-map-close aria-label="${esc(L('閉じる', 'Close'))}">×</button></div>
      <div class="nmp-map-chips">${chips.join('')}</div>
      <p class="nmp-pl-note">${esc(hint)}</p>
    </div>`;
}
function chipHtml(c) {
  const cls = ['nmp-map-chip', c.on ? 'is-on' : '', c.editable ? '' : 'is-static'].filter(Boolean).join(' ');
  const num = c.on && c.num ? `<span class="nmp-map-chip-num">${c.num}</span>` : '';
  const sub = `${L(`火種${c.light}`, `${c.light} light`)}・${fmtSec(c.time)}${c.timed ? ' ⏰' : ''}`;
  const tag = c.editable ? 'button' : 'div';
  const attrs = c.editable ? ` type="button" data-map-toggle="${esc(c.id)}" data-map-kind="${c.kind}" aria-pressed="${c.on}"` : '';
  return `<${tag} class="${cls}"${attrs}>${num}<span class="nmp-map-chip-text"><span>${esc(areaName(c.name))}</span><small>${esc(sub)}</small></span></${tag}>`;
}

export function renderMap() {
  if (!rootEl || !ctx) return;
  const v = ctx.get();
  const areas = mapAreas(v.areas || []);
  const route = renderSource();
  const out = rootEl.querySelector('#nmpMapResult');
  const { moveSec } = readPlanSettings();
  const steps = orderedSteps(v.areas || [], route, moveSec);

  // 真ん中はホーム。無ければ真ん中は「スタート」の印だけ
  const hub = areas.find((a) => a.name === 'ホーム') || null;
  const ring = areas.filter((a) => a !== hub);
  const info = new Map();
  const entries = new Map(); // 丸のid → その丸に載る { area, sub }
  areas.forEach((a) => { info.set(a.id, { order: [], timed: false, light: 0 }); entries.set(a.id, []); });
  (v.areas || []).forEach((a) => {
    if (!a) return;
    const subs = (a.subAreas || []).filter(Boolean);
    if (!subs.length) {
      const node = nodeAreaOf(a, null, areas);
      if (!node) return;
      entries.get(node.id).push({ area: a, sub: null });
      info.get(node.id).light += areaOnlyTotals(a, route).light;
      return;
    }
    subs.forEach((sub) => {
      const node = nodeAreaOf(a, sub, areas);
      if (!node) return;
      const tt = subTotals(a, sub, route);
      // 型のサブエリアは、その道順に入っている時だけ載せる（いつもは型を使っていないので）
      if (a !== node && !tt.on) return;
      entries.get(node.id).push({ area: a, sub });
      info.get(node.id).light += tt.light;
    });
  });
  // 番号は「エリアに入る回」で付ける（同じエリアが続く間は1回）
  const legs = [];
  const orderOf = new Map();
  let prev = null;
  steps.forEach((st) => {
    const node = nodeAreaOf(st.area, st.sub, areas);
    const i = node && info.get(node.id);
    if (!i) return;
    if (st.timed) i.timed = true;
    if (node !== prev) {
      prev = node;
      legs.push(node);
      i.order.push(legs.length);
    }
    const key = st.sub ? st.sub.id : st.area.id;
    if (!orderOf.has(key)) orderOf.set(key, legs.length);
  });
  if (openAreaId && !areas.some((a) => a.id === openAreaId)) openAreaId = null;

  const R = ring.length > 10 ? 40 : 37;
  const pos = new Map();
  ring.forEach((a, k) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * k) / Math.max(1, ring.length);
    pos.set(a.id, { x: 50 + R * Math.cos(ang), y: 50 + R * Math.sin(ang) });
  });
  const visitedSet = new Set(legs.map((a) => a.id));
  const lines = ring.map((a) => {
    const p = pos.get(a.id);
    return `<line x1="50" y1="50" x2="${p.x.toFixed(2)}" y2="${p.y.toFixed(2)}" class="${visitedSet.has(a.id) ? 'is-on' : ''}"/>`;
  }).join('');

  const nodes = ring.map((a) => { const p = pos.get(a.id); return nodeHtml(a, p.x, p.y, info.get(a.id), false); });
  const hubNode = hub
    ? nodeHtml(hub, 50, 50, info.get(hub.id), true)
    : `<div class="nmp-map-node is-hub is-start" style="left:50%;top:50%;"><span class="nmp-map-name">${esc(L('スタート', 'Start'))}</span></div>`;

  const parts = [];
  if (!steps.length) {
    parts.push(`<p class="nmp-pl-empty">${esc(route ? L('このルートには回る場所がありません。', 'This route has no places.') : L('まだ何も選んでいません。エリアをタップして選べます。', 'Nothing picked yet. Tap a realm to pick places.'))}</p>`);
  } else {
    const base = S.baseLightFor(v).total;
    const est = route ? P.estimateRoute(v.areas || [], route, base, moveSec) : P.estimateSelection(v.areas || [], base, moveSec);
    const realms = new Set(legs).size;
    const gained = est.gained > 0 ? L(`、キャンドル${est.gained}本`, `, ${est.gained} candle${est.gained === 1 ? '' : 's'}`) : '';
    parts.push(`<p class="nmp-map-sum">${esc(L(`${realms}エリア・火種${est.light}・約${fmtSec(est.time)}${gained}`, `${realms} realm${realms === 1 ? '' : 's'}, ${est.light} light, about ${fmtSec(est.time)}${gained}`))}</p>`);
    parts.push(`<p class="nmp-map-path">${legs.map((a, k) => `<span>${k + 1}. ${esc(areaName(a.name))}</span>`).join('<span class="nmp-map-arrow" aria-hidden="true">→</span>')}</p>`);
  }
  parts.push(`<div class="nmp-map-board${ring.length > 10 ? ' is-dense' : ''}">
      <svg class="nmp-map-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      ${hubNode}${nodes.join('')}
    </div>`);
  const openArea = openAreaId ? areas.find((a) => a.id === openAreaId) : null;
  if (openArea) parts.push(detailHtml(openArea, entries.get(openArea.id), route, orderOf));
  out.innerHTML = parts.join('');
}

function toggle(id, kind) {
  const areas = ctx.get().areas || [];
  for (const area of areas) {
    if (!area) continue;
    if (kind === 'area' && area.id === id) { area.isSelected = !area.isSelected; return true; }
    const sub = (area.subAreas || []).find((s) => s && s.id === id);
    if (!sub) continue;
    if (S.getSubMode(sub) === 'sub') sub.isSelected = !sub.isSelected;
    else if (S.subHasSelection(sub)) S.clearSub(sub);
    else S.selectSubAll(sub);
    return true;
  }
  return false;
}

function onClick(e) {
  const tg = e.target.closest('[data-map-toggle]');
  if (tg && source === 'sel') {
    if (toggle(tg.dataset.mapToggle, tg.dataset.mapKind)) ctx.onSelectionChanged(); // 呼び出し側の再描画でこのカードも描き直す
    return;
  }
  if (e.target.closest('[data-map-close]')) { openAreaId = null; renderMap(); return; }
  const node = e.target.closest('[data-map-area]');
  if (node) {
    openAreaId = openAreaId === node.dataset.mapArea ? null : node.dataset.mapArea;
    renderMap();
    const d = rootEl.querySelector('.nmp-map-detail');
    if (d && d.scrollIntoView) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
function onChange(e) {
  if (e.target.id === 'nmpMapSrc') { source = e.target.value; renderMap(); }
}

export function mountMap(el, context) {
  if (!el) return;
  ctx = context;
  rootEl = el;
  lastOptions = '';
  el.innerHTML = shellHtml();
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  renderMap();
}
export function unmountMap() {
  if (rootEl) {
    rootEl.removeEventListener('click', onClick);
    rootEl.removeEventListener('change', onChange);
  }
  ctx = null; rootEl = null; openAreaId = null; lastOptions = '';
}
