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

### Google（主なログイン方法）

Google Cloud 側（https://console.cloud.google.com）:

1. 画面上のプロジェクト名のところ →「新しいプロジェクト」→ 名前を `tai-hub` にして「作成」。作ったプロジェクトを選んでおく。
2. 左のメニュー「APIとサービス」→「OAuth 同意画面」（「Google Auth Platform」と出たら「開始」）。
   アプリ名 `tai-hub`、ユーザー サポートメール（自分のアドレス）、対象「外部」、連絡先メールを入れて作成する。
3. 「対象」（Audience）で、公開ステータスの「アプリを公開」を押して「本番環境」にする。テストのままだと、テストユーザーに登録した人しかログインできない。
4. 「クライアント」→「クライアントを作成」→ アプリケーションの種類「ウェブ アプリケーション」、名前 `tai-hub`。
   - 承認済みの JavaScript 生成元: `https://taipak5000.github.io`
   - 承認済みのリダイレクト URI: `https://zcudxcjeuxysewtzhzeq.supabase.co/auth/v1/callback`
   「作成」を押すと、クライアント ID とクライアント シークレットが出る。

Supabase 側:

5. 「Authentication」→「Sign In / Providers」→「Google」を開き、「Enable Sign in with Google」をオンにする。
6. 「Client IDs」にクライアント ID、「Client Secret (for OAuth)」にクライアント シークレットを貼って「Save」。
   同じ画面の「Callback URL (for OAuth)」が、4のリダイレクト URI と同じか確かめる。
7. 「Authentication」→「URL Configuration」の Site URL と Redirect URLs に `https://taipak5000.github.io/tai-hub/` が入っているか確かめる。

クライアント ID とシークレットは Supabase に貼るだけで、サイトのファイルに入れる必要はありません。シークレットはだれにも送らないでください。

Supabase 側でまだ Google を有効にしていない間は、サイトの「Googleでログイン」を押すと「まだ準備中」と出ます。

### メール（予備）

「Authentication」→「Sign In / Providers」の Email は最初からオンです。サイトでは「メールでログインする」を開くと使えます。届いたメールのリンクを、ログインを始めたのと同じブラウザで開くとログインできます（ホーム画面のアプリ・別の端末で開くと失敗します）。

Supabase 標準のメール送信は1時間に数通までで、メールの本文も変えられません。本文を変えたり上限を増やしたりするには、「Authentication」→「Emails」→「SMTP Settings」で自分のメール送信サービスをつなぎます。つないだら、Magic link or OTP と Confirm sign up の本文に `{{ .Token }}`（数字）を入れれば、サイト側で数字を入れる方式（`verifyEmailCode()`）にも切り替えられます。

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
