#!/usr/bin/env node
/* ================================================================
   「新しいバージョンがあります」と「最新に更新」の確かめ（公開前に実行する）。
     node tools/check-update.mjs
   2026-12-18 に「最新に更新を押しても前の版のまま、お知らせが出続ける」が再発したため、
   壊れると再発する所をまとめて確かめる。1つでも外れたら終了コード1で止まる。
   1. 更新履歴（js/changelog-data.js）: 版番号の形、新しい順、先頭がいちばん新しい
      （先頭より新しい版が下にあると、どの端末でもお知らせが消えなくなる）
   2. service-worker.js が stale-while-revalidate のまま（cache-first にしていない）で、?fresh 付きの要求を素通しにしている
   3. js/refresh.js の CACHE_NAME が service-worker.js の保存先の名前と同じ
   4. 画面の「最新に更新」ボタンが、目指す版を refreshToLatest() に渡している（渡さないと前の版のままでもやり直さない）
   5. retryRefreshIfBehind(): 前の版なら1回だけやり直し、2回目は 'failed'、目指した版なら何もしない
   ================================================================ */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK ' : 'NG '} ${msg}`); if (!cond) failed++; };

// ---- 1. 更新履歴 ----
const { CHANGELOG } = await import(pathToFileURL(join(root, 'js/changelog-data.js')).href);
const { compareVersion } = await importAppUpdateCompare();
ok(Array.isArray(CHANGELOG) && CHANGELOG.length > 0, '更新履歴が読める');
const bad = CHANGELOG.filter(v => !/^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/.test(v.version));
ok(!bad.length, `版番号の形が「年.月.日(.番号)」（外れ: ${bad.map(v => v.version).join(', ') || 'なし'}）`);
const order = [];
CHANGELOG.forEach((v, i) => { if (i && compareVersion(v.version, CHANGELOG[i - 1].version) >= 0) order.push(`${CHANGELOG[i - 1].version} の下に ${v.version}`); });
ok(!order.length, `新しい順に並んでいる（外れ: ${order.join(' / ') || 'なし'}）`);
const top = CHANGELOG[0].version;
ok(CHANGELOG.every(v => compareVersion(v.version, top) <= 0), `先頭（${top}）がいちばん新しい`);
ok(CHANGELOG.every(v => v.date && top.startsWith(String(CHANGELOG[0].date).replace(/-/g, '.'))), `先頭の version と date の日付がそろっている（${top} / ${CHANGELOG[0].date}）`);

// ---- 2. Service Worker ----
const sw = read('service-worker.js');
ok(/if \(cached\) \{\s*event\.waitUntil\(revalidate\);[^}]*return cached;/.test(sw), 'service-worker.js: キャッシュがあれば即返し、裏で取り直す（stale-while-revalidate）');
ok(/return revalidate;/.test(sw), 'service-worker.js: キャッシュが無い時だけネットワークを待つ');
ok(/searchParams\.has\('fresh'\)\) return;/.test(sw), 'service-worker.js: ?fresh 付きの要求は素通し（版の確認・取り直しが保存分を見ない）');
ok(/cache: 'no-store'/.test(sw) && /bustUrl\(/.test(sw), 'service-worker.js: 取り直しはブラウザのキャッシュと配信網を通らない');

// ---- 3. 保存先の名前 ----
const swVersion = (sw.match(/const CACHE_VERSION = '([^']+)'/) || [])[1];
const swName = (sw.match(/const CACHE_NAME = '([^']+)' \+ CACHE_VERSION/) || [])[1];
const refreshSrc = read('js/refresh.js');
const refreshName = (refreshSrc.match(/const CACHE_NAME = '([^']+)'/) || [])[1];
ok(swName && swVersion && refreshName === swName + swVersion, `js/refresh.js の CACHE_NAME（${refreshName}）が service-worker.js（${swName}${swVersion}）と同じ`);

// ---- 4. ボタンが目指す版を渡しているか ----
const calls = [];
(function walk(dir) {
  for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) { if (!/^(legacy|node_modules|images)$/.test(f)) walk(p); continue; }
    if (!p.endsWith('.js') || p === join('js', 'refresh.js')) continue;
    const src = stripComments(read(p));
    for (const m of src.matchAll(/refreshToLatest\(([^)]*)\)/g)) calls.push({ p, arg: m[1].trim() });
  }
})('js');
(function walk(dir) {
  for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) { walk(p); continue; }
    if (!p.endsWith('.js')) continue;
    for (const m of stripComments(read(p)).matchAll(/refreshToLatest\(([^)]*)\)/g)) calls.push({ p, arg: m[1].trim() });
  }
})('features');
const noArg = calls.filter(c => !c.arg);
ok(calls.length > 0 && !noArg.length, `refreshToLatest() の呼び出し${calls.length}か所が目指す版を渡している（渡していない: ${noArg.map(c => c.p).join(', ') || 'なし'}）`);

// ---- 5. やり直しの動き ----
await checkRetry();

console.log(failed ? `\n${failed}件の確認が外れました` : '\nすべて確認できました');
process.exit(failed ? 1 : 0);

/** コメントの中の refreshToLatest() は数えない */
function stripComments(src) { return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1'); }

/** js/app-update.js は画面の部品を読み込むので、compareVersion() だけを取り出して使う */
async function importAppUpdateCompare() {
  const src = read('js/app-update.js');
  const body = src.slice(src.indexOf('export function compareVersion'), src.indexOf('export const APP_VERSION'));
  const url = 'data:text/javascript,' + encodeURIComponent(body);
  return import(url);
}

async function checkRetry() {
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
  let navigations = 0;
  const g = globalThis;
  g.sessionStorage = store();
  g.localStorage = store();
  g.window = g;
  g.history = { state: null, replaceState() {} };
  g.performance = { getEntriesByType: () => [] };
  g.location = { href: 'https://example.test/tai-hub/#/item', protocol: 'https:', hostname: 'example.test', search: '', reload() { navigations++; }, replace() { navigations++; } };
  Object.defineProperty(g, 'navigator', { value: { onLine: true }, configurable: true }); // Service Workerの無いブラウザとして動かす
  g.fetch = async () => { throw new Error('offline'); };
  const { retryRefreshIfBehind } = await import(pathToFileURL(join(root, 'js/refresh.js')).href);
  const cmp = compareVersion;

  ok(retryRefreshIfBehind('2026.12.18', cmp) === false, 'やり直し: 目指す版が無ければ何もしない');

  sessionStorage.setItem('sky_hub_update_target', '2026.12.18.2');
  const r1 = retryRefreshIfBehind('2026.12.18', cmp);
  await new Promise(r => setTimeout(r, 50));
  ok(r1 === 'retrying' && navigations === 1, 'やり直し: 前の版なら1回だけ取り直して開き直す');
  const r2 = retryRefreshIfBehind('2026.12.18', cmp);
  ok(r2 === 'failed' && !sessionStorage.getItem('sky_hub_update_target'), 'やり直し: 2回目も前の版なら failed（案内を出し、帯の繰り返しはしない）');

  sessionStorage.setItem('sky_hub_update_target', '2026.12.18.10');
  ok(retryRefreshIfBehind('2026.12.18.10', cmp) === false && !sessionStorage.getItem('sky_hub_update_target'), 'やり直し: 目指した版になっていれば何もしない（.10 と .9 を数字で比べる）');
}
