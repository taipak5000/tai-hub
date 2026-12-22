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
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

// 出すログイン方法（Supabaseの Authentication → Providers で有効にした物だけを残す）
//  ・'google' … Googleアカウントでログイン（Google Cloud側の設定が要る）
//  ・'email'  … メールに届くリンクでログイン（設定は要らないが、標準のメール送信は1時間に数通まで）
export const CLOUD_AUTH_PROVIDERS = ['google', 'email'];

// supabase-js の読み込み先（版を固定する。cdn.jsdelivr.net は service-worker.js のキャッシュ対象）
export const SUPABASE_JS_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';

// 同期に使う表の名前（supabase/schema.sql と同じにする）
export const CLOUD_TABLE = 'user_data';

export function isCloudConfigured() {
  return typeof SUPABASE_URL === 'string' && /^https:\/\/[^/]+$/.test(SUPABASE_URL.trim())
    && typeof SUPABASE_ANON_KEY === 'string' && SUPABASE_ANON_KEY.trim().length > 20;
}
