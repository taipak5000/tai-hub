/* ================================================================
   nomacan-pro-plan.js — 道順の見積りと比較（計算だけ。DOMには触らない）

   考え方（他のゲームのツールから借りたもの）:
   - 所要時間は「エリアの時間（目安または実測）の合計 ＋ エリアをまたぐ移動・ロード × 回数」で見積る。
     （OSRSの稼ぎ表のように、時間は利用者が自分の実測で上書きできる前提の「目安」として出す）
   - 実測が何回かあれば、速い時・ふつう（中央値）・遅い時の幅で出す（LiveSplitの比較の考え方）。
   - 「目標の本数をいちばん短い時間で取る組み合わせ」は、近似の貪欲法ではなく動的計画法で厳密に解く
     （ArkPlannerが周回計画を線形計画で解くのと同じく、「必要量を満たしつつ合計コストを最小に」）。
     サブエリアの時間は中のスポットをいくつ取っても1回分なので、取る時はそのサブエリアを丸ごと取る。
     ただし寄り道の秒数（スポットの time）が入っているスポットは、取るか取らないかも選ぶ
     （同じサブエリアの取り方の中から1つ、という枠で比べる）。

   計算に入れないもの:
   - 所要時間が0のエリア（時間が分からないものとして、既存の自動選択と同じく候補から外す）
   - 「20本ルート（ソロ・試練無し）」のテンプレートのエリア（中身が通常のエリアと重なり、火種を二重に数えるため）
   ================================================================ */
import { ptParts, ptToReal } from '../../js/pacific-time.js';
import * as S from './nomacan-pro-state.js';

/* ---------- 本数 ---------- */
export function candlesOf(light) {
  const T = S.THRESHOLDS;
  let n = 0;
  while (n < T.length && light >= T[n]) n++;
  return n;
}
export function lightForCandles(n) {
  const T = S.THRESHOLDS;
  if (n <= 0) return 0;
  return T[Math.min(n, T.length) - 1];
}

/* ---------- 中央値・幅 ---------- */
export function runSpread(route) {
  const list = (route && Array.isArray(route.runHistory) ? route.runHistory : [])
    .map((h) => Number(h && h.seconds))
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  const median = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
  return { count: list.length, best: list[0], median, worst: list[list.length - 1] };
}

/* ---------- エリアをまたぐ移動の回数 ---------- */
// スポットid → メインエリアid
function buildMainIndex(areas) {
  const idx = new Map();
  (areas || []).forEach((area) => {
    if (!area) return;
    idx.set(area.id, area.id);
    (area.subAreas || []).forEach((sub) => {
      if (!sub) return;
      idx.set(sub.id, area.id);
      (sub.spots || []).forEach((sp) => { if (sp) idx.set(sp.id, area.id); });
    });
  });
  return idx;
}
// ルートの経由順で、メインエリアが変わるたびに1回（最初に入る時も1回）。行き来すると回数が増える
export function routeLegCount(areas, route) {
  const idx = buildMainIndex(areas);
  let prev = null; let n = 0;
  ((route && route.selectedSpotIds) || []).forEach((id) => {
    const m = idx.get(id);
    if (!m) return;
    if (m !== prev) { n++; prev = m; }
  });
  return n;
}
// 今の選択（順番が無い）: 選んでいるメインエリアの数
export function selectionLegCount(areas) {
  return (areas || []).filter((a) => a && S.getMainAreaStats(a).light > 0).length;
}

/* ---------- 見積り ---------- */
// base … エリア以外から入る火種（繰越・大キャンドル・黒シャード）
export function estimateSelection(areas, base, moveSec) {
  let light = 0; let time = 0;
  (areas || []).forEach((a) => { if (!a) return; const st = S.getMainAreaStats(a); light += st.light; time += st.time; });
  const legs = selectionLegCount(areas);
  return finish(light, time, legs, base, moveSec);
}
export function estimateRoute(areas, route, base, moveSec) {
  const st = S.getRouteStats(areas, route);
  const legs = routeLegCount(areas, route);
  const est = finish(st.light, st.time, legs, base, moveSec);
  est.spread = runSpread(route);
  return est;
}
function finish(light, areaTime, legs, base, moveSec) {
  const move = Math.max(0, Number(moveSec) || 0) * legs;
  const time = areaTime + move;
  const startCandles = candlesOf(base);
  const candles = candlesOf(base + light);
  const gained = candles - startCandles;
  return {
    light, areaTime, legs, move, time, candles, startCandles, gained,
    perHour: time > 0 ? gained / time * 3600 : 0,
    perCandle: gained > 0 ? time / gained : 0,
    lightPerMin: time > 0 ? light / time * 60 : 0,
  };
}
// 実測があればその中央値で、無ければ目安で「本/時」を出す
export function effectiveTime(est) {
  return est.spread ? est.spread.median : est.time;
}

/* ---------- 候補（取る時は丸ごと取る単位）---------- */
// サブエリアを丸ごと取った時の火種。最低値/最高値は確実に取れる最低値、曜日の組は今日の配置で数える
// （S.selectSubAll と同じ選び方）
export function wholeSubLight(sub) {
  if (!sub) return 0;
  if (S.getSubMode(sub) === 'sub') return sub.light || 0;
  let light = 0;
  const groups = new Map();
  (sub.spots || []).forEach((sp) => {
    if (!sp) return;
    const g = S.spotGroupKey(sp);
    if (!g) { light += sp.light || 0; return; }
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(sp);
  });
  groups.forEach((list, g) => {
    if (g === '曜日') { const today = list.find(S.isSpotActiveToday); light += today ? (today.light || 0) : 0; return; }
    if (g === '範囲') { const low = list.find((sp) => sp.group.trim() === '最低'); light += low ? (low.light || 0) : Math.min(...list.map((sp) => sp.light || 0)); return; }
    light += Math.max(...list.map((sp) => sp.light || 0));
  });
  return light;
}

// サブエリアの取り方。寄り道の無いスポットは入れば必ず取る。組の無い寄り道スポットは取る・取らないを選べる
// （組の中の寄り道は、組で選ばれたものの秒数をそのまま足す）。火種が多いほど時間も長い取り方だけを返す
const MAX_DETOUR_SPOTS = 10;
export function subVariants(sub) {
  const whole = wholeSubLight(sub);
  if (S.getSubMode(sub) === 'sub') return [{ light: whole, detour: 0, skip: [], skipNames: [] }];
  const picked = new Set();
  const probe = { ...sub, spots: (sub.spots || []).map((sp) => (sp ? { ...sp } : sp)) };
  S.selectSubAll(probe);
  probe.spots.forEach((sp, i) => { if (sp && sp.isSelected) picked.add(i); });
  const optional = [];
  let fixedDetour = 0;
  (sub.spots || []).forEach((sp, i) => {
    if (!sp || !picked.has(i)) return;
    const d = S.spotDetour(sp);
    if (d > 0 && !S.spotGroupKey(sp)) optional.push(sp);
    else fixedDetour += d;
  });
  const optLight = optional.reduce((a, sp) => a + (sp.light || 0), 0);
  const baseLight = whole - optLight;
  if (!optional.length) return [{ light: whole, detour: fixedDetour, skip: [], skipNames: [] }];
  const list = optional.slice(0, MAX_DETOUR_SPOTS);
  const always = optional.slice(MAX_DETOUR_SPOTS); // 多すぎる分は取るものとして扱う
  const alwaysLight = always.reduce((a, sp) => a + (sp.light || 0), 0);
  const alwaysDetour = always.reduce((a, sp) => a + S.spotDetour(sp), 0);
  const all = [];
  for (let mask = 0; mask < (1 << list.length); mask++) {
    let light = baseLight + alwaysLight; let detour = fixedDetour + alwaysDetour;
    const skip = []; const skipNames = [];
    list.forEach((sp, i) => {
      if (mask & (1 << i)) { light += sp.light || 0; detour += S.spotDetour(sp); } else { skip.push(sp.id); skipNames.push(sp.name); }
    });
    if (light > 0) all.push({ light, detour, skip, skipNames });
  }
  // 同じ火種なら短い方、火種が多いのに時間が短くも同じでもない取り方だけ残す
  all.sort((a, b) => b.light - a.light || a.detour - b.detour);
  const out = [];
  let best = Number.POSITIVE_INFINITY;
  all.forEach((v) => { if (v.detour < best) { best = v.detour; out.push(v); } });
  return out;
}

// メインエリアごとの候補一覧 [{ area, units:[{ ref, light, time, kind }] , skipped:[名前] }]
// kind: 'main'（サブの無いエリア）/'whole'（サブの時間が全部0でエリアの時間で丸ごと）/'sub'
// skipAreas … 使わないメインエリアの名前（Set）
export function buildCandidates(areas, skipAreas) {
  const out = [];
  const skipped = [];
  (areas || []).forEach((area) => {
    if (!area || S.isTemplateRouteName(area.name)) return;
    if (skipAreas && skipAreas.has(area.name)) return;
    const units = [];
    if (S.getAreaMode(area) === 'main') {
      if ((area.light || 0) > 0) {
        if ((area.time || 0) > 0) units.push({ ref: area, light: area.light, time: area.time, kind: 'main' });
        else skipped.push(area.name);
      }
    } else {
      const subs = (area.subAreas || []).filter(Boolean);
      const allZero = subs.every((s) => !(s.time > 0));
      if (allZero) {
        const light = subs.reduce((acc, s) => acc + wholeSubLight(s), 0);
        if (light > 0) {
          if ((area.time || 0) > 0) units.push({ ref: area, light, time: area.time, kind: 'whole' });
          else skipped.push(area.name);
        }
      } else {
        subs.forEach((sub) => {
          const light = wholeSubLight(sub);
          if (light <= 0) return;
          if (!((sub.time || 0) > 0)) { skipped.push(`${area.name}・${sub.name}`); return; }
          subVariants(sub).forEach((v) => units.push({ ref: sub, area, light: v.light, time: sub.time + v.detour, kind: 'sub', skipSpots: v.skip, skipNames: v.skipNames }));
        });
      }
    }
    if (units.length) out.push({ area, units });
  });
  return { groups: out, skipped };
}

/* ---------- 厳密な最短の組み合わせ ---------- */
// 上限を分け合うサブエリア（どちらか一方しか数えない）。名前は既定データのサブエリア名
export const SHARED_CAP_SETS = [
  ['先祖の食楽（パン）', 'ウミガメの軌跡（パンと上限共有）'],
];
function altKey(u) {
  if (u.kind !== 'sub') return '';
  const i = SHARED_CAP_SETS.findIndex((set) => set.includes(u.ref.name));
  if (i >= 0) return `cap${i}`;
  return `sub:${u.ref.id}`; // 同じサブエリアの取り方は、どれか1つ
}
// メインエリアの中で「火種ちょうどL → 最短時間」をDPで出し、パレート点（火種を増やすと時間も増える点）だけ残す。
// 上限を分け合うサブエリアは「どれか1つ」の枠にまとめる
function areaParetoOptions(group, moveSec, freeUnits) {
  const units = group.units.filter((u) => !freeUnits || !freeUnits.has(u.ref.id));
  const slots = [];
  const byKey = new Map();
  units.forEach((u) => {
    const k = altKey(u);
    if (!k) { slots.push([u]); return; }
    if (!byKey.has(k)) { const sl = []; byKey.set(k, sl); slots.push(sl); }
    byKey.get(k).push(u);
  });
  const sum = slots.reduce((a, sl) => a + Math.max(...sl.map((u) => u.light)), 0);
  const INF = Number.POSITIVE_INFINITY;
  let dp = new Float64Array(sum + 1).fill(INF);
  dp[0] = 0;
  const pick = []; // pick[i][L] = i番目の枠で選んだ候補の番号（-1＝取らない）
  slots.forEach((sl) => {
    const nd = dp.slice();
    const pk = new Int8Array(sum + 1).fill(-1);
    for (let L = sum; L >= 0; L--) {
      if (dp[L] === INF) continue;
      sl.forEach((u, k) => {
        const nl = L + u.light;
        if (nl > sum) return;
        const t = dp[L] + u.time;
        if (t < nd[nl]) { nd[nl] = t; pk[nl] = k; }
      });
    }
    pick.push(pk);
    dp = nd;
  });
  const opts = [];
  let bestTimeAbove = INF;
  for (let L = sum; L >= 1; L--) {
    if (dp[L] === INF) continue;
    if (dp[L] < bestTimeAbove) {
      bestTimeAbove = dp[L];
      const picked = [];
      let cur = L;
      for (let i = slots.length - 1; i >= 0; i--) {
        const k = pick[i][cur];
        if (k >= 0) { picked.push(slots[i][k]); cur -= slots[i][k].light; }
      }
      opts.push({ light: L, time: dp[L] + (Number(moveSec) || 0), units: picked.reverse() });
    }
  }
  return opts;
}

// need … エリアから集める火種。freeUnits … 既に時間を払っているサブエリア等のid（候補から外す）
// excludeAreas … 既に入っているメインエリアのid（移動時間を足さない）
// 戻り値: { ok, light, time, units:[...], areas:[メインエリア] }
export function minTimePlan(candidates, need, moveSec, opts) {
  const o = opts || {};
  const T = Math.max(0, Math.ceil(need));
  if (T === 0) return { ok: true, light: 0, time: 0, units: [] };
  const INF = Number.POSITIVE_INFINITY;
  let dp = new Float64Array(T + 1).fill(INF);
  dp[0] = 0;
  const layers = [];
  candidates.groups.forEach((g) => {
    const mv = o.excludeAreas && o.excludeAreas.has(g.area.id) ? 0 : moveSec;
    const options = areaParetoOptions(g, mv, o.freeUnits);
    if (!options.length) return;
    const nd = dp.slice();
    const prevL = new Int32Array(T + 1).fill(-1);
    const choice = new Int16Array(T + 1).fill(-1);
    for (let L = 0; L <= T; L++) {
      if (dp[L] === INF) continue;
      options.forEach((op, k) => {
        const nl = Math.min(T, L + op.light);
        const t = dp[L] + op.time;
        if (t < nd[nl] - 1e-9) { nd[nl] = t; prevL[nl] = L; choice[nl] = k; }
      });
    }
    layers.push({ g, options, prevL, choice });
    dp = nd;
  });
  if (dp[T] === INF) return { ok: false };
  const units = [];
  const usedAreas = [];
  let cur = T;
  let light = 0;
  for (let i = layers.length - 1; i >= 0; i--) {
    const ly = layers[i];
    if (ly.choice[cur] >= 0) {
      const op = ly.options[ly.choice[cur]];
      units.push(...op.units);
      light += op.light;
      usedAreas.push(ly.g.area);
      cur = ly.prevL[cur];
    }
  }
  return { ok: true, light, time: dp[T], units: units.reverse(), areas: usedAreas.reverse() };
}

// 選んでいるスポットはそのまま、寄り道の無いスポットだけを足した時の火種
function freeFillLight(sub) {
  if (S.getSubMode(sub) === 'sub') return S.subSelectedLight(sub);
  const probe = { ...sub, spots: (sub.spots || []).map((sp) => (sp ? { ...sp } : sp)) };
  S.selectSubAll(probe);
  // 組の中ですでに選んでいるものがあれば、その組は元の選択のまま
  const chosenGroups = new Set((sub.spots || []).filter((sp) => sp && sp.isSelected && S.spotGroupKey(sp)).map(S.spotGroupKey));
  probe.spots.forEach((sp, i) => {
    const orig = sub.spots[i];
    if (!sp || !orig) return;
    const g = S.spotGroupKey(orig);
    if (orig.isSelected) sp.isSelected = true;
    else if (g && chosenGroups.has(g)) sp.isSelected = false;
    else if (S.spotDetour(orig) > 0) sp.isSelected = false;
  });
  return Math.max(S.subSelectedLight(sub), S.subSelectedLight(probe));
}

/* ---------- 今の選択から「次の1本」まで ---------- */
// 1. 選んでいるサブエリアの取り残し（時間はもう払っているので0秒で増える）
// 2. それでも足りなければ、まだ入っていないサブエリアから最短の組み合わせ
export function nextCandlePlan(areas, base, moveSec, skipAreas) {
  const est = estimateSelection(areas, base, moveSec);
  const T = S.THRESHOLDS;
  const have = base + est.light;
  if (est.candles >= T.length) return { capped: true, est };
  const need = T[est.candles] - have;

  const cands = buildCandidates(areas, skipAreas);
  const paid = new Set();
  const visited = new Set();
  let freeLight = 0;
  const freeNames = [];
  cands.groups.forEach((g) => {
    g.units.forEach((u) => {
      if (paid.has(u.ref.id)) return;
      let selLight = 0;
      if (u.kind === 'sub') selLight = S.subSelectedLight(u.ref);
      else selLight = S.getMainAreaStats(u.ref).light;
      const has = u.kind === 'sub' ? S.subHasSelection(u.ref) : selLight > 0;
      if (!has) return;
      paid.add(u.ref.id);
      visited.add(g.area.id);
      // 寄り道の無い取り残しだけを「0秒で増える」に数える
      const full = u.kind === 'sub' ? freeFillLight(u.ref) : u.light;
      const left = full - selLight;
      if (left > 0) { freeLight += left; freeNames.push(u.kind === 'sub' ? `${g.area.name}・${u.ref.name}` : g.area.name); }
    });
  });
  // 上限を分け合う相手を既に取っていれば、もう一方は候補にしない
  cands.groups.forEach((g) => g.units.forEach((u) => {
    const k = altKey(u);
    if (!k || paid.has(u.ref.id)) return;
    if (g.units.some((o) => o !== u && altKey(o) === k && paid.has(o.ref.id))) paid.add(u.ref.id);
  }));
  if (freeLight >= need) return { need, freeLight, freeNames, extra: null, est };
  const plan = minTimePlan(cands, need - freeLight, moveSec, { freeUnits: paid, excludeAreas: visited });
  return { need, freeLight, freeNames, extra: plan, est };
}

/* ---------- 外しても本数が変わらないサブエリア ---------- */
export function removableUnits(areas, base) {
  const est = estimateSelection(areas, base, 0);
  const have = base + est.light;
  const cands = buildCandidates(areas);
  const out = [];
  const seen = new Set();
  cands.groups.forEach((g) => {
    g.units.forEach((u) => {
      if (seen.has(u.ref.id)) return;
      seen.add(u.ref.id);
      const sel = u.kind === 'sub' ? S.subSelectedLight(u.ref) : S.getMainAreaStats(u.ref).light;
      if (sel <= 0) return;
      const time = u.kind === 'sub' ? S.subSelectedTime(u.ref) : u.time;
      if (candlesOf(have - sel) === est.candles) out.push({ name: u.kind === 'sub' ? `${g.area.name}・${u.ref.name}` : g.area.name, light: sel, time });
    });
  });
  return out.sort((a, b) => b.time - a.time);
}

/* ---------- 目標本数の最短プランを選択に反映 ---------- */
export function applyPlanUnits(areas, units) {
  S.clearAllSelections(areas);
  units.forEach((u) => {
    if (u.kind === 'main') { u.ref.isSelected = true; return; }
    if (u.kind === 'whole') { (u.ref.subAreas || []).forEach((s) => S.selectSubAll(s)); return; }
    S.selectSubAll(u.ref);
    if (u.skipSpots && u.skipSpots.length) (u.ref.spots || []).forEach((sp) => { if (sp && u.skipSpots.includes(sp.id)) sp.isSelected = false; });
  });
}

// 「高効率エリアを自動選択」ボタン: 目標の火種にいちばん短い時間で届く組み合わせを選ぶ。
// 使うエリアの中では届かない時だけ、以前の貪欲法（取れるだけ効率の良い順に選ぶ）にする
export function optimizeSelection(areas, need, moveSec, skipAreas) {
  const plan = minTimePlan(buildCandidates(areas, skipAreas), need, moveSec);
  if (plan.ok) { applyPlanUnits(areas, plan.units); return true; }
  S.optimize(areas, need);
  return false;
}

/* ---------- 出発時刻の逆算（時刻の決まった場所に、始まる時刻ちょうどに着くように） ---------- */
// 太平洋時間の偶数時ちょうどから数えた分（nomacan-pro-extras.js の TIMED_EVENTS と同じ時刻・同じサブエリア名）
export const TIMED_SLOTS = [
  { sub: '間欠泉（ウニ）', minute: 5 },
  { sub: '先祖の食楽（パン）', minute: 35 },
  { sub: 'ウミガメの軌跡（パンと上限共有）', minute: 50 },
];
const timedSlotOf = (sub) => TIMED_SLOTS.find((x) => sub && x.sub === sub.name) || null;
export const timedSlotOfSub = timedSlotOf;
// ms 以降で最初に始まる回の開始時刻（ms）
export function nextTimedStart(minute, ms) {
  const p = ptParts(ms);
  const baseHour = p.hour - (p.hour % 2);
  for (let k = 0; k <= 3; k++) {
    const st = ptToReal(p.year, p.month, p.day, baseHour + k * 2, minute, 0).getTime();
    if (st >= ms) return st;
  }
  return ptToReal(p.year, p.month, p.day, baseHour + 8, minute, 0).getTime();
}

// 回る順の手順 [{ area, sub, time, timed }]（sub が null ならエリアを丸ごと）
function locateId(areas, id) {
  for (const area of areas || []) {
    if (!area) continue;
    if (area.id === id) return { area, sub: null };
    for (const sub of area.subAreas || []) {
      if (!sub) continue;
      if (sub.id === id || (sub.spots || []).some((sp) => sp && sp.id === id)) return { area, sub };
    }
  }
  return null;
}
export function routeSteps(areas, route) {
  const ids = (route && route.selectedSpotIds) || [];
  const idSet = new Set(ids);
  const steps = [];
  const seen = new Set();
  ids.forEach((id) => {
    const loc = locateId(areas, id);
    if (!loc) return;
    const key = loc.sub ? loc.sub.id : loc.area.id;
    if (seen.has(key)) return; // サブエリアの時間は1回分（S.getRouteStats と同じ数え方）
    seen.add(key);
    let time;
    if (!loc.sub) time = Number(loc.area.time) || 0;
    else if (Array.isArray(loc.sub.spots) && loc.sub.spots.length && !idSet.has(loc.sub.id)) {
      time = (Number(loc.sub.time) || 0) + loc.sub.spots.reduce((a, sp) => a + (sp && idSet.has(sp.id) ? S.spotDetour(sp) : 0), 0);
    } else time = Number(loc.sub.time) || 0;
    steps.push({ area: loc.area, sub: loc.sub, time, timed: timedSlotOf(loc.sub) });
  });
  return steps;
}
// 今の選択（順番はエリア管理の並び順）
export function selectionSteps(areas) {
  const steps = [];
  (areas || []).forEach((area) => {
    if (!area) return;
    const st = S.getMainAreaStats(area);
    if (st.light <= 0) return;
    const subs = (area.subAreas || []).filter(Boolean);
    const whole = S.getAreaMode(area) === 'main' || subs.every((s) => !(s.time > 0));
    if (whole) { steps.push({ area, sub: null, time: st.time, timed: null }); return; }
    subs.forEach((sub) => {
      if (!S.subHasSelection(sub)) return;
      steps.push({ area, sub, time: S.subSelectedTime(sub), timed: timedSlotOf(sub) });
    });
  });
  return steps;
}
// depMs に出た時の流れ。エリアが変わるたびに移動を1回足す。時刻の決まった場所は、着いた後に最初に始まる回まで待つ
// startOf(minute, ms) … ms 以降で最初に始まる回（省略時は nextTimedStart）
export function simulateDeparture(steps, depMs, moveSec, startOf) {
  const next = startOf || nextTimedStart;
  let t = depMs;
  let wait = 0;
  let prevArea = null;
  const stops = [];
  const mv = Math.max(0, Number(moveSec) || 0) * 1000;
  steps.forEach((st) => {
    if (st.area !== prevArea) t += mv;
    prevArea = st.area;
    if (st.timed) {
      const start = next(st.timed.minute, t);
      stops.push({ step: st, arrive: t, start, wait: start - t });
      wait += start - t;
      t = start;
    }
    t += (Number(st.time) || 0) * 1000;
  });
  return { dep: depMs, end: t, wait, stops };
}
// 回の開始時刻を先にまとめて出しておき、二分探索で引く（同じ計算を何百回もするため）
function cachedStarts(fromMs, toMs) {
  const lists = new Map();
  TIMED_SLOTS.forEach((slot) => {
    const arr = [];
    let t = nextTimedStart(slot.minute, fromMs);
    while (t <= toMs && arr.length < 200) { arr.push(t); t = nextTimedStart(slot.minute, t + 60000); }
    lists.set(slot.minute, arr);
  });
  return (minute, ms) => {
    const arr = lists.get(minute);
    if (!arr || !arr.length || ms > arr[arr.length - 1]) return nextTimedStart(minute, ms);
    let lo = 0; let hi = arr.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] >= ms) hi = mid; else lo = mid + 1; }
    return arr[lo] >= ms ? arr[lo] : nextTimedStart(minute, ms);
  };
}
const totalMs = (steps, moveSec) => steps.reduce((a, s) => a + (Number(s.time) || 0) + Math.max(0, Number(moveSec) || 0), 0) * 1000;

// 順番が決まっている時: 今から2時間（どの回も2時間ごと）の間で、待ち時間の合計がいちばん少ない出発時刻（同じなら早い方）。
// 着くのが早すぎるほど待ちが増えるので、出発を遅らせて待ちが減る限り遅らせた時刻が選ばれる。15秒刻みで調べる
export function bestDeparture(steps, nowMs, moveSec) {
  if (!steps.some((s) => s.timed)) return null;
  const startOf = cachedStarts(nowMs, nowMs + 5 * 3600000 + totalMs(steps, moveSec));
  const now = simulateDeparture(steps, nowMs, moveSec, startOf);
  let best = now;
  const STEP = 15000;
  for (let d = nowMs + STEP; d <= nowMs + 2 * 3600000; d += STEP) {
    const r = simulateDeparture(steps, d, moveSec, startOf);
    if (r.wait < best.wait - 500) best = r;
  }
  return { now, best };
}

// 順番を入れ替えてよい時: 今すぐ出て、いちばん早く終わる順番。
// 時刻の決まった場所の順番は全部試し、始まるまでの待ちの間に、ほかの場所をできるだけ入れる（入りきるものの中で合計がいちばん長い組）。
// 残った場所は最後に回す。待ちが最初の場所の前だけなら、その分遅く出ても終わりは同じ（latestDep）
function permutations(list) {
  if (list.length <= 1) return [list.slice()];
  const out = [];
  list.forEach((x, i) => permutations(list.slice(0, i).concat(list.slice(i + 1))).forEach((p) => out.push([x, ...p])));
  return out;
}
function bestFill(items, gapMs, mvMs) {
  const cost = (it) => (Number(it.time) || 0) * 1000 + mvMs;
  if (items.length <= 14) {
    let bestMask = 0; let bestSum = 0;
    for (let m = 1; m < (1 << items.length); m++) {
      let sum = 0;
      for (let i = 0; i < items.length; i++) if (m & (1 << i)) sum += cost(items[i]);
      if (sum <= gapMs && sum > bestSum) { bestSum = sum; bestMask = m; }
    }
    return items.filter((_, i) => bestMask & (1 << i));
  }
  const picked = [];
  let left = gapMs;
  items.slice().sort((a, b) => cost(b) - cost(a)).forEach((it) => { if (cost(it) <= left) { picked.push(it); left -= cost(it); } });
  return picked;
}
function planOrderAt(timed, free, depMs, moveSec, startOf) {
  const mvMs = Math.max(0, Number(moveSec) || 0) * 1000;
  let best = null;
  permutations(timed).forEach((perm) => {
    let rest = free.slice();
    const order = [];
    let t = depMs;
    perm.forEach((ts) => {
      const start = startOf(ts.timed.minute, t + mvMs);
      const fill = bestFill(rest, start - (t + mvMs), mvMs);
      fill.forEach((f) => { order.push(f); t += (Number(f.time) || 0) * 1000 + mvMs; });
      rest = rest.filter((r) => !fill.includes(r));
      order.push(ts);
      t = Math.max(t + mvMs, startOf(ts.timed.minute, t + mvMs)) + (Number(ts.time) || 0) * 1000;
    });
    order.push(...rest);
    const sim = simulateDeparture(order, depMs, moveSec, startOf);
    // 最初の時刻の場所より前に何も入っていない時だけ、その待ちの分だけ遅く出ても終わりは同じ
    const slack = order[0] === sim.stops[0].step ? sim.stops[0].wait : 0;
    const dep = depMs + slack;
    const span = sim.end - dep;
    if (!best || span < best.span - 500 || (Math.abs(span - best.span) <= 500 && sim.end < best.sim.end)) best = { order, sim, dep, span, wait: sim.wait - slack };
  });
  return best;
}
// 順番を入れ替えてよい時: 今から2時間のうちに出るとして、出てから終わるまでがいちばん短い順番と出発時刻
// （同じなら早く終わる方）。時刻の決まった場所の順番は全部試し、始まるまでの待ちの間にほかの場所をできるだけ入れる。
// 出発は5分刻みで調べ、最初の時刻の場所の前の待ちの分だけ遅らせる
export function planOrder(steps, nowMs, moveSec) {
  const timed = steps.filter((s) => s.timed);
  if (!timed.length) return null;
  const free = steps.filter((s) => !s.timed);
  const startOf = cachedStarts(nowMs, nowMs + 8 * 3600000 + totalMs(steps, moveSec));
  let best = null;
  for (let d = nowMs; d <= nowMs + 2 * 3600000; d += 5 * 60000) {
    const r = planOrderAt(timed, free, d, moveSec, startOf);
    if (!best || r.span < best.span - 500 || (Math.abs(r.span - best.span) <= 500 && r.sim.end < best.sim.end)) best = r;
  }
  const now = planOrderAt(timed, free, nowMs, moveSec, startOf);
  return { ...best, now };
}

// 上限を分け合う場所（パンとウミガメ）を、もう一方に替えた手順。替えた先で取れる火種が今より少なくなる時は出さない
export function capSwapOptions(areas, steps) {
  const out = [];
  steps.forEach((st, i) => {
    if (!st.sub) return;
    const set = SHARED_CAP_SETS.find((x) => x.includes(st.sub.name));
    if (!set) return;
    set.forEach((name) => {
      if (name === st.sub.name) return;
      for (const area of areas || []) {
        const alt = (area && area.subAreas || []).find((s) => s && s.name === name);
        if (!alt || !(alt.time > 0)) continue;
        const have = S.subHasSelection(st.sub) ? S.subSelectedLight(st.sub) : wholeSubLight(st.sub);
        if (wholeSubLight(alt) < have) continue;
        const swapped = steps.slice();
        swapped[i] = { area, sub: alt, time: Number(alt.time) || 0, timed: timedSlotOf(alt) };
        out.push({ from: st.sub, to: alt, toArea: area, steps: swapped });
        break;
      }
    });
  });
  return out;
}
