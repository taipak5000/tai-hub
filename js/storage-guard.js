/* ================================================================
   🛡 データが意図せず消えないための見張り（2026-12-18〜）
   js/app.js の一番最初に読み込む。3つのことをする。

   1. 新しい版で最初に開いた時、ツールが動き出す前の状態を自動バックアップに「更新の直前」として1件退避する。
      版の更新で入れた移し替え（マイグレーション）や読み込みの不具合で記録が欠けても、その版の前の状態へ戻せるように。
      版は changelog-data.js の先頭の version。最後に退避した版を sky_hub_guard_version に覚える。
   2. 引継ぎの対象になっている保存（SITE_CATALOG の全キー・全プロフィール分＋プロフィール一覧）が、
      1回の書き込みで大きく減った・空になった・消された時、減る前の値を自動バックアップに「大きく減る直前」として退避する。
      読み込みに失敗して空のまま上書き保存する、といった不具合が起きても、その直前へ戻せるように。
      ・判定: 前の値が MIN_OLD 文字以上で、新しい値が 空/[]/{}/null/削除、または 半分未満かつ MIN_DIFF 文字以上減った。
      ・同じキーは COOLDOWN の間は1回だけ。少し待ってまとめて1件にする（同時に何個も減った時も1件）。
      ・ふつうに項目を消した時も退避されることがあるが、端末の中に世代が増えるだけで、表示や保存は何も変えない。
   3. 端末がデータを勝手に消さないよう、ブラウザに保存の永続化（navigator.storage.persist）を頼む。
      Firefox は確認のポップアップが出るので頼まない。

   見張りは localStorage.setItem / removeItem を包むだけで、書き込みそのものは必ずそのまま行う（失敗させない・遅らせない）。
   ここで何か失敗しても黙って何もしない。退避先・残す数は js/auto-backup.js。
   ================================================================ */
import { SITE_CATALOG, PROFILE_REGISTRY_KEYS } from '../features/data-transfer/data-transfer-state.js';
import { collectBackupData, takeSafetySnapshot } from './auto-backup.js';
import { isStorageGuardPaused } from './storage-guard-flag.js';
import { CHANGELOG } from './changelog-data.js';

export const GUARD_VERSION_KEY = 'sky_hub_guard_version';
const MIN_OLD = 200;
const MIN_DIFF = 200;
const COOLDOWN_MS = 10 * 60 * 1000;
const FLUSH_DELAY_MS = 1500;
const APP_VERSION = (CHANGELOG[0] && CHANGELOG[0].version) || '';

const EXACT_KEYS = new Set(PROFILE_REGISTRY_KEYS);
const NS_PREFIXES = [];
SITE_CATALOG.forEach((site) => {
  site.keys.forEach((k) => {
    EXACT_KEYS.add(k);
    if (site.namespaced) NS_PREFIXES.push(k + '__p');
  });
});

/** 引継ぎ・自動バックアップの対象になる保存か（matchKeysForSite と同じ判定） */
export function isUserDataKey(key) {
  if (typeof key !== 'string') return false;
  if (EXACT_KEYS.has(key)) return true;
  return NS_PREFIXES.some(p => key.startsWith(p));
}

/** 1回の書き込みで大きく減ったか（newValue が null は削除） */
export function isBigShrink(oldValue, newValue) {
  if (typeof oldValue !== 'string' || oldValue.length < MIN_OLD) return false;
  if (newValue === null || newValue === undefined) return true;
  const n = String(newValue);
  const t = n.trim();
  if (t === '' || t === '[]' || t === '{}' || t === 'null' || t === '""') return true;
  return n.length < oldValue.length * 0.5 && oldValue.length - n.length >= MIN_DIFF;
}

let ls = null;
try { ls = window.localStorage; } catch (e) { ls = null; }

const pending = new Map(); // キー → 減る前の値（まとめて退避するまで）
const lastNoted = new Map(); // キー → 最後に退避を予約した時刻
let flushTimer = null;

function flush() {
  flushTimer = null;
  if (!pending.size) return;
  const overrides = Object.fromEntries(pending);
  pending.clear();
  try {
    const data = collectBackupData();
    Object.keys(overrides).forEach((k) => { data[k] = overrides[k]; });
    takeSafetySnapshot('before-shrink', data, { shrunkKeys: Object.keys(overrides), version: APP_VERSION }).catch(() => {});
  } catch (e) { /* noop */ }
}

function note(getItem, key, newValue) {
  if (isStorageGuardPaused() || !isUserDataKey(key)) return;
  const now = Date.now();
  if (pending.has(key)) return;
  const last = lastNoted.get(key);
  if (last && now - last < COOLDOWN_MS) return;
  const oldValue = getItem.call(ls, key);
  if (!isBigShrink(oldValue, newValue)) return;
  pending.set(key, oldValue);
  lastNoted.set(key, now);
  if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_DELAY_MS);
}

function install() {
  if (!ls || typeof Storage === 'undefined' || Storage.prototype.__skyGuarded) return;
  const proto = Storage.prototype;
  const origGet = proto.getItem;
  const origSet = proto.setItem;
  const origRemove = proto.removeItem;
  proto.setItem = function setItem(key, value) {
    if (this === ls) { try { note(origGet, String(key), String(value)); } catch (e) { /* noop */ } }
    return origSet.call(this, key, value);
  };
  proto.removeItem = function removeItem(key) {
    if (this === ls) { try { note(origGet, String(key), null); } catch (e) { /* noop */ } }
    return origRemove.call(this, key);
  };
  Object.defineProperty(proto, '__skyGuarded', { value: true });
}

// 1. 新しい版で最初に開いた時の退避。ツールが保存を書き換える前に、ここで同期的に集めておく
function snapshotBeforeUpdate() {
  if (!ls || !APP_VERSION) return;
  let prev = null;
  try { prev = ls.getItem(GUARD_VERSION_KEY); } catch (e) { return; }
  if (prev === APP_VERSION) return;
  let data;
  try { data = collectBackupData(); } catch (e) { return; }
  takeSafetySnapshot('before-update', data, { version: prev || '' })
    .catch(() => null)
    .then(() => { try { ls.setItem(GUARD_VERSION_KEY, APP_VERSION); } catch (e) { /* noop */ } });
}

// 3. 保存の永続化を頼む（すでに永続なら何もしない）。起動を邪魔しないよう少し後で
function requestPersistLater() {
  setTimeout(() => {
    try {
      const s = typeof navigator !== 'undefined' && navigator.storage;
      if (!s || typeof s.persist !== 'function' || typeof s.persisted !== 'function') return;
      if (/Firefox\//.test(navigator.userAgent || '')) return;
      s.persisted().then(p => (p ? null : s.persist())).catch(() => {});
    } catch (e) { /* noop */ }
  }, 8000);
}

snapshotBeforeUpdate();
install();
requestPersistLater();
