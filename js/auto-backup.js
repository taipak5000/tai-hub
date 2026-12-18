/* ================================================================
   💾 自動バックアップ（端末の中に世代をためておく保険）
   データの保存先が localStorage 1か所だけだと、壊れたり消えたりした時に戻せない。
   起動時、前回の自動バックアップから24時間以上たっていれば、データ引継ぎ（features/data-transfer）の
   書き出しと同じ範囲（プロフィール一覧＋SITE_CATALOGに載っている全キー・全プロフィール分）を1件とり、
   新しい順に7件＋それより前は週に1件ずつ3件（約4週間ぶん）残す（2026-12-18〜。それまでは3件だけで、
   消える不具合があると3日で全部の世代が消えた後の状態になってしまった）。
   戻す時は、戻す直前の状態を1件とってから、引継ぎの取り込みと同じ書き方で書き戻す。
   自動のほかに「安全のための退避」（takeSafetySnapshot）がある: 戻す直前・取り込む直前・新しい版で最初に開いた時・
   保存が大きく減った直前（js/storage-guard.js）。種類ごとに新しい3件を残し、自動の世代とは別に数える。

   保存先は IndexedDB `tai-hub-backups` の store `snapshots`（写真用の tai-hub-photos とは別）。
   ・スナップショット: { id: 's<ミリ秒>', kind: 'auto' | 'before-restore' | 'before-import' | 'before-update' | 'before-shrink',
     at: ISO日時, profileId, keyCount, data: {キー: 値}, version?: その時の版, shrunkKeys?: [大きく減ったキー] }
   ・設定: { id: 'config', enabled: true/false }（表示設定のオン・オフ。新しい localStorage キーは作らない）
   IndexedDB が使えない環境・失敗した時は黙って何もしない（アプリの動きには影響させない）。
   ================================================================ */
import { getActiveProfileId } from './state.js';
import { pauseStorageGuard as pauseGuard } from './storage-guard-flag.js';
import {
  SITE_CATALOG, PROFILE_REGISTRY_KEYS, getAllLocalStorageKeys, matchKeysForSite, applyProfileMerge, parseProfileListJson, PROFILES_KEY,
} from '../features/data-transfer/data-transfer-state.js';

const DB_NAME = 'tai-hub-backups';
const STORE = 'snapshots';
const CONFIG_ID = 'config';
export const KEEP_COUNT = 7; // 自動の世代: 新しい順にこの数
export const KEEP_WEEKLY = 3; // それより前の自動の世代: 7日ごとに1件ずつこの数
export const KEEP_SAFETY_PER_KIND = 3; // 安全のための退避: 種類ごとにこの数
export const AUTO_INTERVAL_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function available() {
  try { return typeof indexedDB !== 'undefined' && indexedDB !== null; } catch (e) { return false; }
}

let dbPromise = null;
function openDb() {
  if (!available()) return Promise.reject(new Error('indexedDB unavailable'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; }; // 「全データを削除」でDBを消す時に止まらないように
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => { dbPromise = null; reject(new Error('blocked')); };
  });
  return dbPromise;
}
function run(mode, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    const req = fn(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

/* ── 設定（既定はオン） ── */
export async function isAutoBackupEnabled() {
  try {
    const cfg = await run('readonly', s => s.get(CONFIG_ID));
    return !(cfg && cfg.enabled === false);
  } catch (e) { return false; }
}
export async function setAutoBackupEnabled(on) {
  try { await run('readwrite', s => s.put({ id: CONFIG_ID, enabled: !!on })); return true; } catch (e) { return false; }
}

/* ── 一覧（新しい順。dataは含めたまま返す） ── */
export async function listSnapshots() {
  try {
    const all = await run('readonly', s => s.getAll());
    return (all || []).filter(r => r && r.id !== CONFIG_ID && r.data && typeof r.at === 'string')
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  } catch (e) { return []; }
}

/* ── 収集: 引継ぎの書き出しで「全部のツール・全プロフィール」を選んだ時と同じ範囲 ── */
export function collectBackupData() {
  const allKeys = getAllLocalStorageKeys();
  const data = {};
  PROFILE_REGISTRY_KEYS.forEach(k => { const v = localStorage.getItem(k); if (v !== null) data[k] = v; });
  SITE_CATALOG.forEach(site => {
    matchKeysForSite(site, allKeys).forEach(k => { const v = localStorage.getItem(k); if (v !== null) data[k] = v; });
  });
  return data;
}
// プロフィール一覧以外に記録が1つも無ければ「空」
function hasRecords(data) {
  return Object.keys(data).some(k => !PROFILE_REGISTRY_KEYS.includes(k));
}

async function putSnapshot(kind, data, extra) {
  const now = Date.now();
  const snap = {
    id: 's' + now + Math.random().toString(36).slice(2, 6),
    kind,
    at: new Date(now).toISOString(),
    profileId: getActiveProfileId(),
    keyCount: Object.keys(data).length,
    data,
    ...(extra || {}),
  };
  await run('readwrite', s => s.put(snap));
  return snap;
}

/**
 * 残す世代を決める（純粋関数。list は新しい順）。
 * ・自動: 新しい順に keepAuto 件。それより前は、最後に残した物から7日以上前の物を1件ずつ、keepWeekly 件まで。
 * ・それ以外（安全のための退避）: 種類ごとに新しい順に keepSafety 件。
 */
export function selectSnapshotsToKeep(list, { keepAuto = KEEP_COUNT, keepWeekly = KEEP_WEEKLY, keepSafety = KEEP_SAFETY_PER_KIND } = {}) {
  const keep = new Set();
  const autos = list.filter(r => r.kind === 'auto' || !r.kind);
  autos.slice(0, keepAuto).forEach(r => keep.add(r.id));
  let lastKeptAt = autos.length > keepAuto ? Date.parse(autos[keepAuto - 1].at) : null;
  let weekly = 0;
  autos.slice(keepAuto).forEach((r) => {
    if (weekly >= keepWeekly || lastKeptAt === null) return;
    const at = Date.parse(r.at);
    if (lastKeptAt - at >= WEEK_MS) { keep.add(r.id); lastKeptAt = at; weekly += 1; }
  });
  const perKind = {};
  list.forEach((r) => {
    if (r.kind === 'auto' || !r.kind) return;
    perKind[r.kind] = (perKind[r.kind] || 0) + 1;
    if (perKind[r.kind] <= keepSafety) keep.add(r.id);
  });
  return keep;
}
async function prune() {
  const list = await listSnapshots();
  const keep = selectSnapshotsToKeep(list);
  const old = list.filter(r => !keep.has(r.id));
  if (!old.length) return 0;
  await run('readwrite', (s) => { old.forEach(r => s.delete(r.id)); return null; });
  return old.length;
}
// 中身がまったく同じ世代がすでに一番新しいなら、退避を重ねない（容量を食わないように）
function sameData(a, b) {
  if (!a || !b) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every(k => b[k] === a[k]);
}

/**
 * 安全のための退避を1件とる（戻す直前・取り込む直前・新しい版で最初に開いた時・保存が大きく減った直前）。
 * data は呼ぶ側がその瞬間に collectBackupData() で集めた物（書き込みの前に同期で集めておくこと）。
 * 自動バックアップをオフにしている・記録が無い・一番新しい世代と同じ中身なら、とらない。失敗しても投げない。
 */
export async function takeSafetySnapshot(kind, data, extra) {
  if (!available() || !data || !hasRecords(data)) return null;
  try {
    if (!(await isAutoBackupEnabled())) return null; // 表示設定で自動バックアップをオフにしていれば、退避もしない
    const list = await listSnapshots();
    if (list[0] && sameData(list[0].data, data)) return null;
    const snap = await putSnapshot(kind, data, extra);
    await prune();
    return snap;
  } catch (e) { return null; }
}

/** 起動時に呼ぶ。オン・24時間以上空いている・記録がある、の時だけ1件とって世代を整える */
export async function maybeAutoBackup(nowMs) {
  if (!available()) return { taken: false, reason: 'unavailable' };
  try {
    if (!(await isAutoBackupEnabled())) return { taken: false, reason: 'off' };
    const list = await listSnapshots();
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    // 24時間の判定は自動の世代だけで見る（安全のための退避が毎日あっても、自動の世代は止めない）
    const latest = list.find(r => r.kind === 'auto' || !r.kind);
    if (latest && now - Date.parse(latest.at) < AUTO_INTERVAL_MS) return { taken: false, reason: 'recent' };
    const data = collectBackupData();
    if (!hasRecords(data)) return { taken: false, reason: 'empty' };
    await putSnapshot('auto', data);
    await prune();
    return { taken: true };
  } catch (e) { return { taken: false, reason: 'error' }; }
}

/**
 * スナップショットの時点に戻す。戻す直前の状態を 'before-restore' として1件とってから、
 * 引継ぎの取り込みと同じ書き方（プロフィール一覧はマージ、各ツールのキーは上書き）で書き戻す。
 * 直前の分は、戻した先の世代を消さないよう、ここでは整理しない（次に世代を整える時に、種類ごとの数に整える）。
 * 書き戻しの間は js/storage-guard.js の見張りを止める（直前の状態はここで1件とってあるため）。
 * 呼び出し側で再読み込みする。
 */
export async function restoreSnapshot(id) {
  const list = await listSnapshots();
  const snap = list.find(r => r.id === id);
  if (!snap) throw new Error('not found');
  await putSnapshot('before-restore', collectBackupData());
  pauseGuard();
  const data = snap.data;
  const keys = Object.keys(data);
  const profileIds = new Set(parseProfileListJson(data[PROFILES_KEY] || '[]').map(p => p.id));
  const { count: registryCount, failedKeys } = applyProfileMerge(data, profileIds);
  let count = registryCount;
  SITE_CATALOG.forEach(site => {
    matchKeysForSite(site, keys).forEach(k => {
      try { localStorage.setItem(k, data[k]); count += 1; } catch (e) { failedKeys.push(k); }
    });
  });
  return { count, failedKeys };
}

/** 「全データを削除」用 */
export function deleteBackupDatabase() {
  if (!available()) return;
  try { indexedDB.deleteDatabase(DB_NAME); } catch (e) { /* noop */ }
}
