/* ================================================================
   🔐 同期の記録の暗号化（js/cloud-sync.js から使う。2026-12-22〜）
   ・記録は、利用者が決めた「同期の合言葉」から作った鍵で、端末の中で暗号化してからクラウドへ送る。
     クラウド（Supabase）と運営者に届くのは暗号化した文字列だけで、合言葉も鍵も端末の外へ出さない。
   ・鍵: PBKDF2-SHA256（ITERATIONS 回）で合言葉＋salt から AES-GCM 256bit の鍵を作る。salt はランダムな16バイトで、
     暗号文と一緒に保存する（salt は秘密ではない。同じアカウントのほかの端末が、同じ合言葉から同じ鍵を作るために要る）。
   ・暗号文の形: 'E1:' + Base64(JSON { v:1, s: salt, i: 回数, iv, c: 暗号文 })。中身は引継ぎコードと同じ G1: の文字列。
   ・鍵は作った端末の localStorage `taiHubCloudKey_v1`（{ uid, s, i, k }。k は鍵そのもの）に覚え、次から合言葉を聞かない。
     ログアウト・クラウドの記録を消した時は消す。引継ぎ・自動バックアップの対象外。
   ================================================================ */
export const KEY_STORE = 'taiHubCloudKey_v1';
export const ITERATIONS = 600000;
export const MIN_PASSPHRASE = 8;

function b64(bytes) {
  let s = '';
  const u = new Uint8Array(bytes);
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s);
}
function unb64(str) {
  const bin = atob(str);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function subtle() {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw Object.assign(new Error('no webcrypto'), { code: 'no_crypto' });
  return c.subtle;
}

export function isEncryptedPayload(payload) {
  return typeof payload === 'string' && payload.slice(0, 3) === 'E1:';
}
/** 暗号文から salt と回数だけを読む（合言葉を入れてもらう時に使う） */
export function readHeader(payload) {
  try {
    const j = JSON.parse(atob(payload.slice(3)));
    if (j && j.v === 1 && typeof j.s === 'string' && Number.isFinite(j.i)) return { s: j.s, i: j.i };
  } catch (e) { /* noop */ }
  return null;
}
export function newSalt() {
  const u = new Uint8Array(16);
  globalThis.crypto.getRandomValues(u);
  return b64(u);
}

/** 合言葉から鍵を作る。返すのは保存用の記録 { s, i, k }（k は鍵のBase64） */
export async function deriveKeyRecord(passphrase, saltB64, iterations = ITERATIONS) {
  const enc = new TextEncoder();
  const base = await subtle().importKey('raw', enc.encode(String(passphrase).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations }, base, 256);
  return { s: saltB64, i: iterations, k: b64(bits) };
}

async function importKey(rec, usage) {
  return subtle().importKey('raw', unb64(rec.k), { name: 'AES-GCM' }, false, [usage]);
}

/** 文字列を暗号化して 'E1:' の文字列にする */
export async function encryptString(plain, rec) {
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const key = await importKey(rec, 'encrypt');
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return 'E1:' + btoa(JSON.stringify({ v: 1, s: rec.s, i: rec.i, iv: b64(iv), c: b64(ct) }));
}

/** 'E1:' の文字列を戻す。合言葉（鍵）が違う・salt が違う時は code:'bad_key' を投げる */
export async function decryptString(payload, rec) {
  let j;
  try { j = JSON.parse(atob(payload.slice(3))); } catch (e) { throw Object.assign(new Error('bad payload'), { code: 'bad_payload' }); }
  if (!rec || j.s !== rec.s || j.i !== rec.i) throw Object.assign(new Error('key mismatch'), { code: 'bad_key' });
  try {
    const key = await importKey(rec, 'decrypt');
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(j.iv) }, key, unb64(j.c));
    return new TextDecoder().decode(pt);
  } catch (e) {
    throw Object.assign(new Error('decrypt failed'), { code: 'bad_key' });
  }
}

/* ── 端末に覚えた鍵 ── */
export function loadKeyRecord(uid) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY_STORE));
    if (v && v.uid === uid && typeof v.k === 'string' && typeof v.s === 'string') return { s: v.s, i: v.i, k: v.k };
  } catch (e) { /* noop */ }
  return null;
}
export function saveKeyRecord(uid, rec) {
  try { localStorage.setItem(KEY_STORE, JSON.stringify({ uid, s: rec.s, i: rec.i, k: rec.k })); } catch (e) { /* noop */ }
}
export function clearKeyRecord() {
  try { localStorage.removeItem(KEY_STORE); } catch (e) { /* noop */ }
}
