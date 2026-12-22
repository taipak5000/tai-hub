/* ================================================================
   ☁️ ログインして端末間で同期する（Supabase。2026-12-22〜、設定するまでは動かない）

   ・設定は js/cloud-config.js。URLと公開用キーが空の間は、app.js がこのファイル自体を読み込まない。
   ・同期する範囲は自動バックアップ・データ引継ぎの「全部」と同じ（collectBackupData()＝プロフィール一覧＋
     SITE_CATALOG の全キー・全プロフィール）。写真（IndexedDB）は対象外。引継ぎコードはそのまま残す。
   ・クラウドには1人1行（表 user_data。supabase/schema.sql）。中身は引継ぎコードと同じ G1:（gzip＋Base64）の文字列を、
     利用者が決めた「同期の合言葉」から作った鍵で端末の中で暗号化した 'E1:' の文字列（js/cloud-crypto.js。2026-12-22〜）。
     合言葉と鍵は端末の外へ出さないので、運営者（Supabaseの管理画面）にも中身は読めない。鍵が無い端末では、合言葉を
     決める（クラウドにまだ暗号化した記録が無い時）か入れる（ある時）まで同期しない（status.needKey＝'create'|'enter'）。
     暗号化する前の形（G1:）の行が残っていたら、合言葉を決めた後の最初の同期で暗号化した形に置き換える（state.reencrypt）。
   ・どちらが新しいかは「最後に同期した時のクラウドの updated_at」と「最後に同期した時のこの端末の中身の指紋」で決める:
       この端末だけ変わった → 送る（updated_at が前回のままの時だけ上書き。ほかの端末が先に送っていたら衝突として扱う）
       クラウドだけ変わった → 受け取って書き戻し、読み込み直す（起動直後は自動、使っている途中は帯で確かめる）
       両方変わった・はじめての同期・記録が半分未満に減る → 帯と「データ引継ぎ」の画面で、どちらを使うか本人に選んでもらう
   ・受け取る時は、書き戻す前に自動バックアップへ 'before-cloud' を1件とる。書き戻し方は引継ぎの取り込みと同じ
     （プロフィール一覧はマージ、各キーは上書き。クラウドに無いキーは消さない）。
   ・この端末の記録が空の時はクラウドへ送らない（消えた状態でクラウドを上書きしないため）。
   ・オフライン・Supabaseが止まっている・失敗した時は黙って何もしない（端末内の保存だけで今まで通り動く）。
   ・この端末の同期の状態は localStorage `taiHubCloudSync_v1`（端末ごと。引継ぎ・自動バックアップの対象外）。
     ログインの情報は supabase-js が `sb-<プロジェクト>-auth-token` に持つ（これも対象外）。
   ================================================================ */
import { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JS_URL, CLOUD_TABLE, isCloudConfigured } from './cloud-config.js';
import { pauseStorageGuard } from './storage-guard-flag.js';
import { collectBackupData, takeSafetySnapshot } from './auto-backup.js';
import {
  SITE_CATALOG, PROFILE_REGISTRY_KEYS, PROFILES_KEY, matchKeysForSite, applyProfileMerge, parseProfileListJson,
  encodeTransferCode, decodeTransferCode,
} from '../features/data-transfer/data-transfer-state.js';
import * as C from './cloud-crypto.js';

const STATE_KEY = 'taiHubCloudSync_v1';
const RETURN_KEY = 'taiHubCloudReturn_v1'; // sessionStorage: ログインから戻った後に開くルート
const APPLIED_FLAG = 'taiHubCloudApplied_v1'; // sessionStorage: 受け取って読み込み直した直後の知らせ
const PENDING_KEY = 'taiHubCloudPendingEmail_v1'; // localStorage: コードを送った先と時刻（コードの欄を出し続けるため。1時間で無効）
const PENDING_MS = 60 * 60 * 1000;
const LOCAL_CHECK_MS = 30 * 1000; // この端末の変化を見る間隔（通信はしない）
const REMOTE_CHECK_MS = 3 * 60 * 1000; // クラウドの変化を見る間隔（表示中だけ）
const STARTUP_AUTO_APPLY_MS = 15 * 1000; // 起動してからこの時間内なら、クラウドの新しい記録を確かめずに反映する
export const MAX_PAYLOAD_CHARS = 5000000; // supabase/schema.sql の制約と同じ

const startedAt = Date.now();
let clientPromise = null;
let session = null;
let busy = false;
let started = false;
let status = { phase: 'idle', choice: null, remoteNewer: null, error: null, lastSyncAt: null };
const listeners = new Set();

/* ── 端末ごとの同期の状態 ── */
function loadState() {
  try {
    const v = JSON.parse(localStorage.getItem(STATE_KEY));
    return (v && typeof v === 'object') ? v : {};
  } catch (e) { return {}; }
}
function saveState(patch) {
  const next = { ...loadState(), ...patch };
  try { localStorage.setItem(STATE_KEY, JSON.stringify(next)); } catch (e) { /* 容量上限などは無視 */ }
  return next;
}
function deviceId() {
  const st = loadState();
  if (st.deviceId) return st.deviceId;
  const id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  saveState({ deviceId: id });
  return id;
}

/* ── 中身の指紋（キー順をそろえてから） ── */
export function dataSignature(data) {
  const keys = Object.keys(data).sort();
  let h1 = 0x811c9dc5, h2 = 5381, len = 0;
  for (const k of keys) {
    const s = k + '\u0000' + data[k] + '\u0001';
    len += s.length;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619);
      h2 = ((h2 << 5) + h2 + c) | 0;
    }
  }
  return (h1 >>> 0).toString(36) + '.' + (h2 >>> 0).toString(36) + '.' + len.toString(36);
}
function recordCount(data) {
  return Object.keys(data).filter(k => !PROFILE_REGISTRY_KEYS.includes(k)).length;
}

/* ── 状態の通知 ── */
// 関連ツール一覧（引き出し・左パネル）の下のログインの欄を描き直す（js/chrome/tools-drawer.js）
function refreshNav() {
  import('./chrome/tools-drawer.js').then(m => m.renderNav && m.renderNav()).catch(() => {});
}
function setStatus(patch) {
  status = { ...status, ...patch };
  listeners.forEach((fn) => { try { fn(getStatus()); } catch (e) { /* noop */ } });
  if (status.choice || status.remoteNewer || status.needKey) {
    import('./cloud-sync-banner.js').then(m => m.showBanner(getStatus())).catch(() => {});
  } else {
    import('./cloud-sync-banner.js').then(m => m.hideBanner()).catch(() => {});
  }
}
export function getStatus() {
  const st = loadState();
  return {
    ...status,
    configured: isCloudConfigured(),
    signedIn: !!session,
    email: session && session.user ? (session.user.email || '') : '',
    lastSyncAt: status.lastSyncAt || st.lastSyncAt || null,
  };
}
/** この端末でログインしたことがある（ログアウトしていない） */
export function wasSignedIn() { return !!loadState().on; }
export function onStatusChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/* ── supabase-js（使う時に初めて読む） ── */
export function getClient() {
  if (!isCloudConfigured()) return Promise.reject(new Error('not configured'));
  if (clientPromise) return clientPromise;
  clientPromise = import(SUPABASE_JS_URL).then((mod) => {
    const client = mod.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim(), {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    client.auth.onAuthStateChange((_ev, s) => {
      const prevUser = session && session.user ? session.user.id : null;
      session = s || null;
      setStatus({});
      if (session && session.user && session.user.id !== prevUser) {
        saveState({ on: true, email: session.user.email || '' });
        setTimeout(() => syncNow('signin'), 0);
      }
      if ((session && session.user ? session.user.id : null) !== prevUser) refreshNav();
    });
    return client;
  }).catch((e) => { clientPromise = null; throw e; });
  return clientPromise;
}

function redirectUrl() {
  // ハッシュ（#/…）はルーターが使うので付けない。戻った後に開く画面は sessionStorage に覚えておく
  return location.origin + location.pathname;
}
function rememberReturn() {
  try { sessionStorage.setItem(RETURN_KEY, location.hash || '#/login'); } catch (e) { /* noop */ }
}
function cleanAuthParams() {
  try {
    const url = new URL(location.href);
    let changed = false;
    ['code', 'error', 'error_code', 'error_description', 'sb'].forEach((p) => {
      if (url.searchParams.has(p)) { url.searchParams.delete(p); changed = true; }
    });
    if (changed) history.replaceState(history.state, '', url.toString());
  } catch (e) { /* noop */ }
}
function hasAuthParams() {
  try {
    const q = new URLSearchParams(location.search);
    return q.has('code') || q.has('error_description');
  } catch (e) { return false; }
}

/* ── ログイン・ログアウト ── */
/** Supabase 側でその方法のログインが有効になっているか（Authentication → Sign In / Providers）。分からない時は true */
async function providerEnabled(provider) {
  try {
    const res = await fetch(SUPABASE_URL.trim() + '/auth/v1/settings', { headers: { apikey: SUPABASE_ANON_KEY.trim() } });
    if (!res.ok) return true;
    const j = await res.json();
    return !(j && j.external && j.external[provider] === false);
  } catch (e) { return true; }
}
/** Googleでログイン（Googleの画面へ移り、終わるとこのサイトに戻る。戻った後は initCloudSync が受け取る） */
export async function signInWithGoogle() {
  const client = await getClient();
  if (!(await providerEnabled('google'))) { const e = new Error('provider disabled'); e.code = 'provider_disabled'; throw e; }
  rememberReturn();
  const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectUrl() } });
  if (error) throw error;
}
/**
 * メールにログイン用のリンクを送る（Googleログインの予備）。
 * リンクは送った端末の同じブラウザでしか使えない（PKCE）。Supabase標準のメールにはリンクしか載らないため。
 * 独自のメール送信（SMTP）を設定してメールの本文に {{ .Token }} を入れれば、verifyEmailCode() で数字でもログインできる。
 */
export async function signInWithEmail(email) {
  const client = await getClient();
  rememberReturn();
  const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectUrl(), shouldCreateUser: true } });
  if (error) throw error;
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ email, at: Date.now() })); } catch (e) { /* noop */ }
}
/** メールに書かれたコードでログインする */
export async function verifyEmailCode(email, code) {
  const client = await getClient();
  const token = String(code || '').replace(/\D/g, '');
  const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
  clearPendingEmail();
  saveState({ on: true, email });
  if (data && data.session) session = data.session;
  refreshNav();
  startWatchers();
  setStatus({ justSignedIn: true, error: null, phase: 'idle' });
  return true;
}
/** コードを送った先（1時間以内なら） */
export function getPendingEmail() {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING_KEY));
    if (v && typeof v.email === 'string' && Date.now() - v.at < PENDING_MS) return v;
  } catch (e) { /* noop */ }
  return null;
}
export function clearPendingEmail() {
  try { localStorage.removeItem(PENDING_KEY); } catch (e) { /* noop */ }
}
/** Supabase の返したエラーを、画面に出す種類に分ける */
export function authErrorKind(e) {
  const msg = String((e && (e.message || e.error_description)) || e || '').toLowerCase();
  const status = e && e.status;
  const code = String((e && e.code) || '').toLowerCase();
  if (status === 429 || /rate limit|security purposes|too many|over_email_send_rate_limit/.test(msg + ' ' + code)) return 'rate';
  if (/provider_disabled|provider is not enabled|unsupported provider/.test(msg + ' ' + code)) return 'provider';
  if (/expired|invalid|otp|token/.test(msg + ' ' + code)) return 'code';
  if (/code verifier|pkce|both auth code and code verifier/.test(msg)) return 'browser';
  if (/redirect/.test(msg)) return 'redirect';
  if (/fetch|network|failed to fetch/.test(msg)) return 'network';
  return 'other';
}
/** ログアウト。この端末の記録はそのまま残す */
export async function signOut() {
  const client = await getClient();
  try { await client.auth.signOut({ scope: 'local' }); } catch (e) { /* noop */ }
  session = null;
  C.clearKeyRecord();
  saveState({ on: false, userId: null, lastRemoteAt: null, lastSig: null, email: '', reencrypt: false });
  refreshNav();
  setStatus({ phase: 'idle', choice: null, remoteNewer: null, error: null, justSignedIn: false, authError: null, needKey: null, keyError: null });
}

/* ── クラウドの行 ── */
async function fetchMeta(client, uid) {
  const { data, error } = await client.from(CLOUD_TABLE).select('updated_at, key_count, device_id').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  return data || null;
}
async function fetchRow(client, uid) {
  const { data, error } = await client.from(CLOUD_TABLE).select('payload, updated_at, key_count').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  return data || null;
}
/** クラウドの記録を読んで戻す（暗号化してあれば端末の鍵で戻す。鍵が違えば code:'bad_key'） */
async function fetchFull(client, uid) {
  const data = await fetchRow(client, uid);
  if (!data) return null;
  let packed = data.payload;
  if (C.isEncryptedPayload(packed)) packed = await C.decryptString(packed, C.loadKeyRecord(uid));
  else saveState({ reencrypt: true }); // 暗号化する前の形。次に送る時に暗号化した形へ置き換える
  const json = JSON.parse(await decodeTransferCode(packed));
  const remote = json && typeof json === 'object' && json.data && typeof json.data === 'object' ? json.data : null;
  if (!remote) throw new Error('bad payload');
  // 文字列の値だけ使う（localStorage に書けない物は捨てる）
  const clean = {};
  Object.keys(remote).forEach((k) => { if (typeof remote[k] === 'string') clean[k] = remote[k]; });
  return { data: clean, updatedAt: data.updated_at };
}
/** 送る。expectedAt が null なら新しく作り、そうでなければ updated_at が expectedAt のままの時だけ上書き。衝突なら null */
async function pushData(client, uid, data, expectedAt) {
  const rec = C.loadKeyRecord(uid);
  if (!rec) throw Object.assign(new Error('no key'), { code: 'no_key' }); // 鍵が無い時は、暗号化しないまま送ることはしない
  const payload = await C.encryptString(await encodeTransferCode(JSON.stringify({ v: 1, data })), rec);
  if (payload.length > MAX_PAYLOAD_CHARS) throw new Error('too large');
  const row = { payload, key_count: recordCount(data), device_id: deviceId() };
  if (!expectedAt) {
    const { data: rows, error } = await client.from(CLOUD_TABLE).insert({ user_id: uid, ...row }).select('updated_at');
    if (error) { if (error.code === '23505') return null; throw error; }
    if (rows && rows[0]) saveState({ reencrypt: false });
    return rows && rows[0] ? rows[0].updated_at : null;
  }
  const { data: rows, error } = await client.from(CLOUD_TABLE).update(row).eq('user_id', uid).eq('updated_at', expectedAt).select('updated_at');
  if (error) throw error;
  if (rows && rows[0]) saveState({ reencrypt: false });
  return rows && rows[0] ? rows[0].updated_at : null;
}

/* ── 同期の合言葉 ── */
/** 鍵が無い時、合言葉を「決める」か「入れる」かを決める（クラウドに暗号化した記録があれば入れる） */
async function keyMode(client, uid) {
  const row = await fetchRow(client, uid);
  return row && C.isEncryptedPayload(row.payload) ? 'enter' : 'create';
}
/**
 * 合言葉を決める（mode 'create'）／入れる（mode 'enter'）。鍵を作ってこの端末に覚え、同期を続ける。
 * 'enter' でクラウドの記録を戻せなければ code:'bad_key' を投げる（合言葉が違う）。
 */
export async function setPassphrase(passphrase, mode) {
  if (!session || !session.user) throw new Error('not signed in');
  const pass = String(passphrase || '');
  if (pass.length < C.MIN_PASSPHRASE) throw Object.assign(new Error('short'), { code: 'short' });
  const uid = session.user.id;
  const client = await getClient();
  const row = await fetchRow(client, uid);
  let rec;
  if (row && C.isEncryptedPayload(row.payload)) {
    const head = C.readHeader(row.payload);
    if (!head) throw Object.assign(new Error('bad payload'), { code: 'bad_payload' });
    rec = await C.deriveKeyRecord(pass, head.s, head.i);
    await C.decryptString(row.payload, rec); // 戻せなければ bad_key
  } else {
    if (mode === 'enter') throw Object.assign(new Error('nothing to enter'), { code: 'no_remote' });
    rec = await C.deriveKeyRecord(pass, C.newSalt());
    if (row) saveState({ reencrypt: true });
  }
  C.saveKeyRecord(uid, rec);
  setStatus({ needKey: null, keyError: null });
  for (let i = 0; i < 100 && busy; i++) await new Promise(r => setTimeout(r, 100)); // 動いている同期が終わるのを待つ
  await syncNow('signin');
  return true;
}
/** 合言葉を忘れた時: クラウドの記録を消し、新しい合言葉でこの端末の記録から始め直す（ほかの端末の記録はその端末に残る） */
export async function resetWithNewPassphrase(passphrase) {
  if (!session || !session.user) throw new Error('not signed in');
  if (String(passphrase || '').length < C.MIN_PASSPHRASE) throw Object.assign(new Error('short'), { code: 'short' });
  const uid = session.user.id;
  const client = await getClient();
  const { error } = await client.from(CLOUD_TABLE).delete().eq('user_id', uid);
  if (error) throw error;
  C.clearKeyRecord();
  saveState({ lastRemoteAt: null, lastSig: null, reencrypt: false });
  return setPassphrase(passphrase, 'create');
}
export const MIN_PASSPHRASE = C.MIN_PASSPHRASE;

/** 受け取った記録をこの端末に書き戻す（引継ぎの取り込みと同じ書き方） */
async function applyRemote(remote) {
  await takeSafetySnapshot('before-cloud', collectBackupData());
  pauseStorageGuard();
  const data = remote.data;
  const keys = Object.keys(data);
  const profileIds = new Set(parseProfileListJson(data[PROFILES_KEY] || '[]').map(p => p.id));
  const { failedKeys } = applyProfileMerge(data, profileIds);
  SITE_CATALOG.forEach((site) => {
    matchKeysForSite(site, keys).forEach((k) => {
      try { localStorage.setItem(k, data[k]); } catch (e) { failedKeys.push(k); }
    });
  });
  return failedKeys;
}
function reloadAfterApply() {
  try { sessionStorage.setItem(APPLIED_FLAG, '1'); } catch (e) { /* noop */ }
  setTimeout(() => location.reload(), 300);
}
function markSynced(uid, remoteAt, sig) {
  const now = new Date().toISOString();
  const st = saveState({ userId: uid, lastRemoteAt: remoteAt, lastSig: sig, lastSyncAt: now });
  setStatus({ phase: 'ok', error: null, lastSyncAt: now });
  // 暗号化する前の形の行が残っている: この端末とクラウドがそろった今、この端末の記録を暗号化して送り直す
  if (st.reencrypt) setTimeout(() => reencryptNow(uid), 0);
}
async function reencryptNow(uid) {
  if (busy || !session || !session.user || session.user.id !== uid) return;
  const st = loadState();
  if (!st.reencrypt || st.userId !== uid || !st.lastRemoteAt) return;
  busy = true;
  try {
    const client = await getClient();
    const local = collectBackupData();
    if (recordCount(local) === 0) return;
    const at = await pushData(client, uid, local, st.lastRemoteAt);
    if (at) saveState({ lastRemoteAt: at, lastSig: dataSignature(local) });
  } catch (e) { /* 次の同期でまた試す */ } finally { busy = false; }
}

/**
 * 同期する。reason: 'startup' | 'signin' | 'visible' | 'hidden' | 'interval' | 'local' | 'manual'
 * 本人の選択が要る時は status.choice を立てて止まる（resolveChoice で続ける）。
 */
export async function syncNow(reason = 'manual') {
  if (busy || !session || !session.user) return getStatus();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return getStatus();
  busy = true;
  const uid = session.user.id;
  try {
    const client = await getClient();
    // 鍵が無い端末は、合言葉を決める・入れるまで同期しない（暗号化しないまま送らない）
    if (!C.loadKeyRecord(uid)) {
      setStatus({ phase: 'idle', needKey: await keyMode(client, uid) });
      return getStatus();
    }
    const st = loadState();
    const sameUser = st.userId === uid;
    const local = collectBackupData();
    const localSig = dataSignature(local);
    const localHas = recordCount(local) > 0;
    const localChanged = !sameUser || localSig !== st.lastSig;

    // この端末だけ変わった見込みの時は、まず前回の updated_at のまま送ってみる（クラウドを読まずに済む）
    if (sameUser && st.lastRemoteAt && localChanged && localHas && (reason === 'local' || reason === 'hidden' || reason === 'interval')) {
      setStatus({ phase: 'syncing' });
      const at = await pushData(client, uid, local, st.lastRemoteAt);
      if (at) { markSynced(uid, at, localSig); return getStatus(); }
      // 送れなかった＝ほかの端末が先に送っていた。下でクラウドを見て決め直す
    }

    setStatus({ phase: 'syncing' });
    const meta = await fetchMeta(client, uid);
    if (!meta) {
      if (localHas) {
        const at = await pushData(client, uid, local, null);
        if (at) markSynced(uid, at, localSig);
        else setStatus({ phase: 'idle' });
      } else {
        setStatus({ phase: 'ok' });
      }
      return getStatus();
    }
    const remoteChanged = !sameUser || meta.updated_at !== st.lastRemoteAt;
    const remoteInfo = { updatedAt: meta.updated_at, keyCount: meta.key_count || 0, deviceId: meta.device_id || '' };
    const localInfo = { keyCount: recordCount(local) };

    // はじめてこの端末で同期する
    if (!sameUser || !st.lastRemoteAt) {
      if (!localHas) {
        const remote = await fetchFull(client, uid);
        if (!remote) { setStatus({ phase: 'ok' }); return getStatus(); }
        await applyRemote(remote);
        markSynced(uid, remote.updatedAt, dataSignature(collectBackupData()));
        reloadAfterApply();
        return getStatus();
      }
      setStatus({ phase: 'choice', choice: { type: 'first', remote: remoteInfo, local: localInfo } });
      return getStatus();
    }

    if (!remoteChanged && !localChanged) { markSynced(uid, meta.updated_at, localSig); return getStatus(); }

    if (!remoteChanged && localChanged) {
      if (!localHas) { setStatus({ phase: 'ok' }); return getStatus(); }
      if (remoteInfo.keyCount >= 10 && localInfo.keyCount < remoteInfo.keyCount / 2) {
        setStatus({ phase: 'choice', choice: { type: 'shrink', remote: remoteInfo, local: localInfo } });
        return getStatus();
      }
      const at = await pushData(client, uid, local, meta.updated_at);
      if (at) markSynced(uid, at, localSig);
      else setStatus({ phase: 'idle' });
      return getStatus();
    }

    if (remoteChanged && !localChanged) {
      const autoApply = reason === 'startup' || reason === 'signin' || (Date.now() - startedAt < STARTUP_AUTO_APPLY_MS);
      if (autoApply) {
        const remote = await fetchFull(client, uid);
        if (!remote) { setStatus({ phase: 'ok' }); return getStatus(); }
        await applyRemote(remote);
        markSynced(uid, remote.updatedAt, dataSignature(collectBackupData()));
        reloadAfterApply();
        return getStatus();
      }
      setStatus({ phase: 'ok', remoteNewer: remoteInfo });
      return getStatus();
    }

    // 両方変わった
    setStatus({ phase: 'choice', choice: { type: 'conflict', remote: remoteInfo, local: localInfo } });
    return getStatus();
  } catch (e) {
    if (e && e.code === 'bad_key') {
      // ほかの端末で合言葉を決め直した・鍵が合わない。覚えていた鍵を捨てて、合言葉を入れてもらう
      C.clearKeyRecord();
      setStatus({ phase: 'idle', needKey: 'enter', keyError: 'changed' });
      return getStatus();
    }
    setStatus({ phase: 'error', error: (e && e.message) || String(e) });
    return getStatus();
  } finally {
    busy = false;
  }
}

/** 本人の選択で続ける。which: 'cloud'（クラウドの記録を使う）| 'device'（この端末の記録でクラウドを上書き）| 'later' */
export async function resolveChoice(which) {
  if (which === 'later') { setStatus({ choice: null, remoteNewer: null, phase: 'idle' }); return getStatus(); }
  if (busy || !session || !session.user) return getStatus();
  busy = true;
  const uid = session.user.id;
  try {
    const client = await getClient();
    setStatus({ phase: 'syncing' });
    if (which === 'cloud') {
      const remote = await fetchFull(client, uid);
      if (!remote) { setStatus({ phase: 'ok', choice: null, remoteNewer: null }); return getStatus(); }
      await applyRemote(remote);
      setStatus({ choice: null, remoteNewer: null });
      markSynced(uid, remote.updatedAt, dataSignature(collectBackupData()));
      reloadAfterApply();
      return getStatus();
    }
    if (which === 'device') {
      const local = collectBackupData();
      if (recordCount(local) === 0) { setStatus({ phase: 'ok', choice: null }); return getStatus(); }
      const meta = await fetchMeta(client, uid);
      const at = await pushData(client, uid, local, meta ? meta.updated_at : null);
      if (!at) { setStatus({ phase: 'idle', choice: null }); busy = false; return syncNow('manual'); }
      setStatus({ choice: null, remoteNewer: null });
      markSynced(uid, at, dataSignature(local));
      return getStatus();
    }
    return getStatus();
  } catch (e) {
    if (e && e.code === 'bad_key') {
      C.clearKeyRecord();
      setStatus({ phase: 'idle', choice: null, remoteNewer: null, needKey: 'enter', keyError: 'changed' });
      return getStatus();
    }
    setStatus({ phase: 'error', error: (e && e.message) || String(e) });
    return getStatus();
  } finally {
    busy = false;
  }
}

/** クラウドに置いた記録を消す（この端末の記録とログインはそのまま） */
export async function deleteCloudData() {
  if (!session || !session.user) return false;
  const client = await getClient();
  const { error } = await client.from(CLOUD_TABLE).delete().eq('user_id', session.user.id);
  if (error) throw error;
  saveState({ lastRemoteAt: null, lastSig: null, on: false, reencrypt: false });
  C.clearKeyRecord();
  setStatus({ phase: 'idle', choice: null, remoteNewer: null, needKey: null });
  await signOut();
  return true;
}

export function consumeAppliedFlag() {
  try {
    if (sessionStorage.getItem(APPLIED_FLAG) !== '1') return false;
    sessionStorage.removeItem(APPLIED_FLAG);
    return true;
  } catch (e) { return false; }
}

/* ── 起動 ── */
function startWatchers() {
  if (started) return;
  started = true;
  document.addEventListener('visibilitychange', () => {
    if (!session) return;
    syncNow(document.visibilityState === 'hidden' ? 'hidden' : 'visible');
  });
  let lastRemoteCheck = Date.now();
  setInterval(() => {
    if (!session || document.visibilityState !== 'visible') return;
    if (Date.now() - lastRemoteCheck >= REMOTE_CHECK_MS) { lastRemoteCheck = Date.now(); syncNow('visible'); return; }
    const st = loadState();
    if (st.userId !== session.user.id || !st.lastRemoteAt) return;
    if (dataSignature(collectBackupData()) !== st.lastSig) syncNow('local');
  }, LOCAL_CHECK_MS);
  window.addEventListener('online', () => { if (session) syncNow('visible'); });
  // 帯はデータ引継ぎの画面では出さない（同じ選択が画面の中にある）。画面を移ったら出し直す
  window.addEventListener('hashchange', () => { if (status.choice || status.remoteNewer || status.needKey) setStatus({}); });
}

/**
 * app.js から起動時に呼ぶ（設定済みの時だけ）。ログインしたことのない端末では supabase-js を読まない。
 */
export async function initCloudSync() {
  if (!isCloudConfigured()) return;
  const st = loadState();
  const returning = hasAuthParams();
  if (!st.on && !returning) return;
  try {
    const client = await getClient();
    const urlErr = (() => { try { return new URLSearchParams(location.search).get('error_description'); } catch (e) { return null; } })();
    const { data, error } = await client.auth.getSession(); // URLの ?code= の受け取りもここで終わる
    cleanAuthParams();
    session = data && data.session ? data.session : null;
    if (returning && !session) {
      // リンクを別のブラウザで開いた・期限切れなど。データ引継ぎの欄で理由を出す
      setStatus({ authError: authErrorKind(error || urlErr || 'browser') === 'code' ? 'code' : 'browser' });
    } else if (returning && session) {
      clearPendingEmail();
      setStatus({ justSignedIn: true });
    }
    if (returning) {
      try {
        // 戻る画面が分からない時（メールのリンクを別のタブ・ブラウザで開いた時）は、結果が見えるようログイン画面へ
        const back = sessionStorage.getItem(RETURN_KEY) || '#/login';
        sessionStorage.removeItem(RETURN_KEY);
        if (back.charAt(0) === '#' && location.hash !== back) location.hash = back;
      } catch (e) { /* noop */ }
    }
    setStatus({});
    startWatchers();
    if (session) await syncNow(returning ? 'signin' : 'startup');
  } catch (e) {
    cleanAuthParams();
    setStatus(returning ? { authError: authErrorKind(e) === 'code' ? 'code' : 'browser' } : { phase: 'error', error: (e && e.message) || String(e) });
  }
}
