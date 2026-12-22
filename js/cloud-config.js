/* ================================================================
   ☁️ ログインして端末間で同期する機能（js/cloud-sync.js）の設定。

   Supabase（https://supabase.com）のプロジェクトを作ったら、
   「Project Settings → API」にある2つの値をここに入れる:
     ・SUPABASE_URL      … Project URL（https://xxxx.supabase.co）
     ・SUPABASE_ANON_KEY … 公開用キー（anon / publishable key。サイトに載せてよいキー）
   ⚠️ service_role / secret キーは絶対に入れない（だれでも全員のデータを読み書きできてしまう）。

   どちらかが空の間は、ログインのボタンも出さず、Supabaseの読み込みも一切しない
   （サイトの動きは同期機能を入れる前と完全に同じ）。
   表の作り方・権限（RLS）は supabase/schema.sql、手順は docs/supabase-setup.md。
   ================================================================ */
export const SUPABASE_URL = 'https://zcudxcjeuxysewtzhzeq.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_MlXt4UoLiyjxbXGOUWCA5g_jsOXjCmo';

// 出すログイン方法（Supabaseの Authentication → Providers で有効にした物だけを残す）
//  ・'google' … Googleアカウントでログイン（Google Cloud側の設定が要る）
//  ・'email'  … メールに届くリンクでログイン（設定は要らないが、標準のメール送信は1時間に数通まで）
// Googleだけ（利用者の選択、2026-12-22）。'email' を足すと、ログイン画面に「メールでログインする」（リンク方式の予備）が出る。
// Supabase側で無効にした方法は、ボタンを押した時に「準備中」と出す（js/cloud-sync.js の providerEnabled）
export const CLOUD_AUTH_PROVIDERS = ['google'];

// supabase-js の読み込み先（版を固定する。cdn.jsdelivr.net は service-worker.js のキャッシュ対象）
export const SUPABASE_JS_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';

// 同期に使う表の名前（supabase/schema.sql と同じにする）
export const CLOUD_TABLE = 'user_data';

// true にすると試験中の形: 「?cloudpreview=1」付きで一度開いた端末にだけ、ログインの欄を出して同期を動かす（「?cloudpreview=0」で元に戻る）。
// 2026-12-22に全員へ公開したので false（全員の関連ツール一覧の下に「ログイン」が出る）
export const CLOUD_PREVIEW_ONLY = false;
const PREVIEW_KEY = 'taiHubCloudPreview_v1';

// このファイルを最初に読んだ時に、URLの ?cloudpreview= を端末に覚えてURLから消す
(function applyPreviewParam() {
  try {
    const url = new URL(location.href);
    // ログインのメールのリンクから来た時（別のブラウザで開いた時も）は、理由を画面に出せるよう試験中の欄を出す
    if (CLOUD_PREVIEW_ONLY && (url.searchParams.has('code') || url.searchParams.has('error_description'))) localStorage.setItem(PREVIEW_KEY, '1');
    const v = url.searchParams.get('cloudpreview');
    if (v === null) return;
    if (v === '0') localStorage.removeItem(PREVIEW_KEY);
    else localStorage.setItem(PREVIEW_KEY, '1');
    url.searchParams.delete('cloudpreview');
    history.replaceState(history.state, '', url.toString());
  } catch (e) { /* noop */ }
})();

export function isCloudPreviewOn() {
  try { return localStorage.getItem(PREVIEW_KEY) === '1'; } catch (e) { return false; }
}

export function isCloudConfigured() {
  if (CLOUD_PREVIEW_ONLY && !isCloudPreviewOn()) return false;
  return typeof SUPABASE_URL === 'string' && /^https:\/\/[^/]+$/.test(SUPABASE_URL.trim())
    && typeof SUPABASE_ANON_KEY === 'string' && SUPABASE_ANON_KEY.trim().length > 20;
}
