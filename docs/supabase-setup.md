# ログインして同期（Supabase）の準備

tai-hub の「データ引継ぎ」画面にある「ログインして同期」を動かすための、Supabase 側の作業です。所要時間はメールだけなら15分ほど、Googleログインも使うなら30分ほどです。

終わったら、**Project URL** と **公開用キー（anon / publishable key）** の2つを `js/cloud-config.js` に入れます（または開発担当に渡します）。それまではサイトの動きは今と変わりません。

## 1. プロジェクトを作る

1. https://supabase.com で「Start your project」を押し、アカウントを作る（GitHub アカウントでも登録できます）。
2. 「New project」で次のように入れて作成する。
   - Name: `tai-hub`（自由）
   - Database Password: 自動生成でよい（控えておく。サイトには使いません）
   - Region: Northeast Asia (Tokyo)
   - Plan: Free

無料プランは、1週間まったくアクセスが無いとプロジェクトが一時停止します。止まっている間も、サイトは端末内の保存だけで今まで通り動き、同期だけが止まります（ダッシュボードから再開できます）。

## 2. 表と権限を作る

1. 左のメニューの「SQL Editor」→「New query」を開く。
2. リポジトリの `supabase/schema.sql` の中身を全部貼り付けて「Run」を押す。
3. 「Success. No rows returned」と出れば完了です。何度実行しても壊れません。

この SQL は、1人1行の表 `user_data` を作り、ログインした本人の行だけを読み書きできるようにします（RLS）。公開用キーはサイトに載るので、この権限設定は外さないでください。

## 3. 戻り先のURLを登録する

「Authentication」→「URL Configuration」で次の2か所に `https://taipak5000.github.io/tai-hub/` を入れて保存します。

- Site URL
- Redirect URLs（「Add URL」で追加）

## 4. ログイン方法を決める

### メール（数字を入れる方式）

サイトでは、メールに書かれた数字（コード）を画面に入れてログインします。リンクを押す方式は、送った端末の同じブラウザでしか使えないため使いません。Supabase 標準のメールには数字が載っていないので、本文を書き換えます。

1. 「Authentication」→「Emails」（または「Email Templates」）を開く。
2. 「Magic Link」と「Confirm signup」の2つを、それぞれ次のように書き換えて保存する（初めての人には Confirm signup、2回目からは Magic Link が届きます）。
   - Subject（件名）: `tai-hub のログインコード`
   - Body（本文）:

```html
<h2>tai-hub のログインコード</h2>
<p>tai-hub のログイン画面に、次の数字を入れてください。</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px;">{{ .Token }}</p>
<p>この数字は、しばらくすると使えなくなります。心当たりがない時は、このメールを無視してください。</p>
```

Supabase 標準のメール送信は1時間に数通までです。利用者が多いので、正式に公開する前に「Authentication」→「Emails」→「SMTP Settings」で自分のメール送信サービス（Resend など）をつなぐ必要があります。最初は Google ログインを主にするのもおすすめです。

### Google

1. https://console.cloud.google.com でプロジェクトを作る。
2. 「APIとサービス」→「OAuth 同意画面」で、ユーザーの種類「外部」、アプリ名（例: tai-hub）、サポート用メールを入れて作成する。
3. 「認証情報」→「認証情報を作成」→「OAuth クライアント ID」→ 種類「ウェブ アプリケーション」。
   - 承認済みの JavaScript 生成元: `https://taipak5000.github.io`
   - 承認済みのリダイレクト URI: Supabase の「Authentication」→「Sign In / Providers」→「Google」を開くと出る **Callback URL**（`https://〇〇〇.supabase.co/auth/v1/callback`）
4. 出てきた **クライアント ID** と **クライアント シークレット** を、Supabase の Google の画面に貼って有効にし、保存する。
5. OAuth 同意画面を「本番環境に公開」にする。テスト中のままだと、テストユーザーに登録した人しかログインできません。

使わないログイン方法は、`js/cloud-config.js` の `CLOUD_AUTH_PROVIDERS` から消すとボタンが出なくなります。

## 5. 2つの値を取り出す

「Project Settings」→「API Keys」（または「Data API」）にある次の2つを控えます。

- **Project URL**（`https://〇〇〇.supabase.co`）
- **公開用キー**（`anon` `public` と書かれたキー、または `sb_publishable_` で始まるキー）

`service_role` や `secret` と書かれたキーは、だれでも全員のデータを読み書きできてしまうので、サイトにもチャットにも出さないでください。

## 公開する前に

- 試しに2台（スマホとパソコンなど）で同じアカウントにログインし、片方でチェックを付けて、もう片方で反映されるか確かめる。
- ログインすると、メールアドレスと全部のツールの記録が Supabase に保存されます。サイトのどこかに一言書いておくと利用者が安心できます。
- 利用者から「アカウントを消してほしい」と頼まれたら、Supabase の「Authentication」→「Users」でその人を削除します（記録の行も一緒に消えます）。記録だけなら、本人が画面の「クラウドの記録を消す」で消せます。
