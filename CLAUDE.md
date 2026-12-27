# tai-hub — 開発ガイド

Sky: Children of the Light のファンツール群を1つのSPA（PWA）にまとめたリポジトリ。ビルドツールなしのネイティブES Modules。
各ツールは`features/<tool>/`にあり、`js/router-registry.js`のROUTESテーブルで`js/router.js`のハッシュルーターに登録する。

共通の決まり:
- Service Workerは stale-while-revalidate（キャッシュをすぐ返し、裏で取り直す。キャッシュの無い初回だけネットワークを待つ）。
- 開くアニメーションは`transition`ではなく`animation`で書く。
- ボトムシートは画面幅にかかわらず常にフルワイド。

## 作業の流れ

- 作業ブランチにプッシュしたら、そのまま`main`へ反映してよい（GitHub Pagesは`main`から公開される）。
- ただし次のような大きな変更は、反映の前に確認を取る: 多くのツールの画面や動きを一度に変えるもの、
  利用者の保存データを書き換える・消すもの（データ移行など）、リポジトリの削除・改名など元に戻しにくいもの。
- データファイル（`features/item/data/items/*.js`など）の行を並べ替えたり末尾に足したりした時は、
  公開前に`node --input-type=module -e "import('file://…')"`で実際に読み込めるか確かめる（末尾のカンマ抜けで丸ごと読めなくなる）。

## UIの設計方針: Apple Design (Fluid Interfaces)

新しくUIを作る時・既存のUIを触る時は、
[emilkowalski/skills — apple-design](https://github.com/emilkowalski/skills/blob/main/skills/apple-design/SKILL.md)
（Appleの"Designing Fluid Interfaces"をWeb向けにまとめた設計原則集）を参照する。

要点: 動きは「今画面に出ている値」から始まり、指の速度を引き継ぎ、慣性を先まで投影し、いつでも掴んで反転できる時に
「生きている」と感じられる。固定durationの`@keyframes`/`transition`は中断できないので、タッチ可能な要素
（モーダル・ドロワー・ドラッグ操作）にはバネ物理を使う。

### 今の状態

そのまま踏襲するもの:
- `:active`による押した瞬間の`transform:scale()`のフィードバック。
- `features/tai-card/tai-card-view.js`のクロップ・時計ハンドルのドラッグ（`setPointerCapture`による1:1の直接操作）。
- `@keyframes`の中身はtransform/opacityだけにする。
- `tokens.css`の本文フォントはシステムフォント優先。`tai-nomacan`/`star-candle`/`tai-card`/`profile`は
  意図的に装飾フォントを使っているので、一律にシステムフォントへ変えない。

気付いた範囲から直していくもの:
- **開閉の非対称**: `js/chrome/*.js`のモーダル/ドロワーは開く時だけアニメーションがあり、閉じる時は即座に消える。
  閉じる処理を書く・直す時は、閉じる用の`@keyframes`を足すか、`js/motion.js`の`animateSpring`で動かしてから`display:none`にする。
- **ドラッグでの開閉**: 新しくドラッグできるシート/ドロワーを作る時は`js/motion.js`を使う。
- **半透明（マテリアル）**: 不透明な背景色に`backdrop-filter`を重ねても効かない。半透明トークン（`--hub-card-glass`）とセットで使う。
- **文字の詰め**: 大きい文字（20px以上）は`letter-spacing`を負（`-0.02em`前後）、小さいラベル（13px以下）は正（`0.02〜0.06em`前後）。
  行間は見出しほど詰め（`1〜1.15`）、本文はゆったり（`1.6〜1.9`）。
- **アクセシビリティ**: 半透明の面や凝ったアニメーションを足す時は、`prefers-reduced-motion`・`prefers-reduced-transparency`・
  `prefers-contrast`の3つを最初からセットで書く（下のテンプレート）。

### `js/motion.js` — 依存なしの最小バネユーティリティ

npmの依存を足さないため自前で持っている（`animateSpring`/`rubberband`/`project`/`velocityFromHistory`）。
ダンピング比（`damping`）とレスポンス秒数（`response`）の2つで指定する。

```js
import { animateSpring, rubberband, project, velocityFromHistory } from '../../js/motion.js';

// 既定は減衰比1.0(オーバーシュート無し)。ジェスチャーの勢いを伴わない演出はこれを使う。
animateSpring(() => currentX, v => { el.style.transform = `translateX(${v}px)`; }, targetX);

// フリック・ドラッグ解放など勢いのある操作だけ、わずかに弾む damping ~0.8 を使う。
animateSpring(() => currentY, v => { sheet.style.transform = `translateY(${v}px)`; }, target, {
  damping: 0.8, response: 0.3, velocity: releaseVelocity,
});

// ドラッグの境界はハードクランプではなく rubberband() で弾性抵抗を掛ける。
const overshoot = rawValue - bound;
const value = overshoot > 0 ? bound + rubberband(overshoot, dimension) : rawValue;

// pointerup時、pointermoveの履歴から離脱速度を求めてから着地点を予測する。
const v = velocityFromHistory(moveHistory);
const landingPoint = currentY + project(v);
```

途中でジェスチャーが再開・反転した時は、`animateSpring`が返すハンドルの`.redirect(newTarget, newVelocity)`を使う
（今の値・速度から継ぎ目なくつながる。最初からやり直さない）。

### 半透明の面のテンプレート

```css
.your-translucent-chrome {
  background: var(--hub-card-glass); /* rgba(255,255,255,0.72) / rgba(28,27,34,0.68) */
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
}
@media (prefers-reduced-transparency: reduce) {
  .your-translucent-chrome { background: var(--hub-card); backdrop-filter: none; -webkit-backdrop-filter: none; }
}
```

操作を止めて注意を求めるモーダルは、不透明なカード＋`rgba(0,0,0,0.4〜0.45)`の暗いスクリム（既存の`.modal-overlay`）。
並行して見える知らせ（トースト・ポップオーバー）は、スクリムなし＋半透明トークン（`css/share.css`の`.sv-toast`が実例）。

### アクセシビリティ3種のテンプレート

```css
@media (prefers-reduced-motion: reduce) {
  /* 全称セレクタで0.01msに潰すのではなく、対象を列挙してスライド等をクロスフェードに置き換える
     （companion.css の該当箇所が実例） */
  .your-sheet-overlay { animation: iosFade 200ms ease !important; }
  .your-sheet-card { animation: none !important; transform: none !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .your-translucent-chrome { background: var(--hub-card); backdrop-filter: none; }
}
@media (prefers-contrast: more) {
  .your-translucent-chrome { background: var(--hub-card); border: 1px solid var(--hub-text-2); backdrop-filter: none; }
}
```

## 全ツール共通のフッター（`js/site-footer.js`）

- フッターは全ツールで1つ（`index.html`の`#site-footer`）。並びは「非公式ファンサイトである旨 → 作成・ご意見（@Skyzztai ／ リクエストフォーム ／ マシュマロ）
  → ツール固有の注記 → 参考・画像引用元 → 設定・クレジット・プライバシーポリシー」。**ツールの中に自前のフッターを書かない**。
- ツールは`#app-root`の中の`#route-root`に描く（`router.js`）。`#route-root`は画面を切り替えるたびに新しい空の要素に取り替える（ツールが外枠に付けたリスナーが残って重なり、1回のタップが2回動く不具合があったため）。ツールは`#route-root`を変数に持ち続けず、`mount()`で受け取った要素を使う。フッターは各ツールの一番外側の要素（Vueのツールはその内側の要素）の末尾へ移して表示し、
  ツールが描き直して外れたら`MutationObserver`で付け直す。ツールの背景の上に出るので境目ができず、文字色はツールの文字色を受け継ぐ（`css/chrome.css`の`#site-footer`）。
- ツール固有の参考リンク・注記は`FOOTER_REFS`（ルート名がキー）に足す。ページごとに変わるもの（アイテム所持管理）は表示した時に`setSiteFooterRefs()`で差し替える
  （`features/item/item-footer.js`の`REFS`）。繁中・韓は精霊同行ツールだけ（`MULTI_LANG_TOOLS`）。
- 検索エンジン向けの紹介ページのフッターも同じ並び（`tools/build-tool-pages.py`）。

## ワイド画面のサイドパネル（関連ツール＝左端／ダッシュボード＝右端）

幅1280px以上で、「関連ツール」を左端、「今日・今週・今月」のダッシュボードを右端に常に出す（どちらも幅300px）。
表示設定の「ワイド画面のサイドパネル」で左右を別々にオフにできる（既定オン。キーは`sky_side_tools`／`sky_side_dash`。
旧`sky_hub_side_panels`が`0`なら未設定の間それを引き継ぐ）。オフにした側はドックのボタンから開く。

- 実装: `js/chrome/side-panels.js`（中身）・`css/chrome.css`（`html.side-panels-on`＋メディアクエリ）・`index.html`（`#side-left-root`/`#side-right-root`）。
  幅の境界（1280px）はCSSとside-panels.jsの2か所で一致させる。
- レイアウト用クラス（左=`side-panels-on`／右=`side-dash-on`）は`index.html`先頭のインラインスクリプトで描画前に付ける
  （起動後に付けると本文がずれて画面がガクつく）。設定の切替では`sidePanels.sync()`がクラスと中身をまとめて更新する。
  ドックのボタンは`dock-tools`／`dock-dash`クラスで、対応する側のクラスが付いている間だけ隠れる。
- ダッシュボード（`features/shared/event-dashboard.js`）は、常設用の`mount(el, { persistent: true })`／`unmountPersistent()`と、
  各ツールのモーダル用の`mount()`/`unmount()`を別々に管理している。`unmount()`は常設分に影響しない。
- ツール一覧の描画先は`.js-tools-nav`すべて（引き出し＋左パネル）。`tools-drawer.js`の`renderNav()`が全部に描く。
- モーダル/ボトムシートはパネルより手前に全幅で出す（画面幅で形を変える実装ではない）。
- 右端に固定配置するボタン（`.tr-quick-jump`・`.floating-stop-btn`など）は、`--side-right-w`ぶん内側へ寄せる。
- 画面上端の「新しいバージョン」の帯が出ている間は、パネルを帯の高さ（`--update-bar-h`）ぶん下げる。

## 着せ替え（テーマ）エンジン

画面の色・質感・背景を利用者が変えられる機能（`js/theme.js`＝配色の生成・CSS出力・保存、`js/theme-fx.js`＝背景のきらめき、
`js/chrome/theme-studio.js`＝着せ替え画面、`css/theme.css`）。表示設定シートの中の1画面として開く（`chrome/settings-modal.js`が
設定一覧と着せ替え画面を切り替える。着せ替え画面の間だけシートは背景を暗くせず、外側も操作できる＝`#settingsModalOverlay.ts-live`）。
表示設定には、ほかに「ホーム画面のアイコン」（`js/chrome/home-icon.js`）と「起動時に開く画面」（`sky_hub_start_route`）がある。

### 仕組み

- 軸は「アクセント色」と「背景の色合い」の2つ。文字・区切り線・アクセントの文字用/塗り用は、背景から計算してコントラストを保証する
  （`ensureContrast`）。色を直書きせず、この関数を通した値（`p.text`/`p.accentInk`/`p.redInk`…）を使う。
- 各ツールの色トークンは名前がばらばらなので、`theme.js`の`TOOL_MAPS`に「ツールのルート要素 → 共通の色の割り当て」を持つ。
  生成したCSSは`<style id="hub-theme-style">`に入れ、セレクタは`:root[data-hub-theme] .xxx-view`と詳細度を上げてある。`!important`は使わない。
- 「アクセントに合わせる」背景はライト/ダークの切替に追従する（`data-theme`の変化を`MutationObserver`で拾う）。「好きな色」の背景と
  「明るさ固定」のテーマは切替に関わらず固定。
- 描画前スクリプト（`index.html`）が`localStorage`のキャッシュ（`sky_hub_theme_css_v1`）を先に差し込み、起動時のちらつきを防ぐ。
  キャッシュの書き込みはスライダー操作中に毎フレーム走らないよう350msで間引く。
- 外部入力（共有コード・バックアップ）は必ず`normalizeTheme()`を通す。色は`#RRGGBB`のみ。描画前スクリプトは`url(`・`@import`を含むキャッシュを無視する。
- 壁紙はIndexedDBに保存し（共有コードには含めない）、使われなくなった壁紙は`pruneWallpapers()`で消す。
- 着せ替えが無効（標準）の時は、スタイル・属性・キャッシュを残さない。

### 新しいツールを足した時の手順

1. ツールのルート要素のクラス名（例`.xxx-view`）を`VIEW_ROOTS`に追加する（背景を透明にして、壁紙やきらめきを透かすため）。
2. ツールの色トークンを`TOOL_MAPS`に追加する。意味のある色（所持=緑・課金=橙・警告=赤など）は上書きしない。
   上書きするのは主役の色（リンク・ボタン・強調）と面の色だけ。赤を文字に使うなら`'--red': p.redInk`を足す。
3. 色を直書きしている主役の色（固定の橙のバナーなど）は、`BRAND_RULES`に個別のルールを足す。
4. 確認: 複数のテーマ（ライト系・ダーク固定・淡い黄色のアクセント・中間グレーの背景）で、文字と背景のコントラストを全ルートで機械的に走査する。

### 半透明（ガラス質感）

`theme.card==='glass'`の時だけ、ドックと主要な大きな面（`GLASS_TARGETS`）に`backdrop-filter`を掛ける。タイルや一覧の行のように
数が多い要素には掛けない（重くなる）。モーダル/引き出しは常に不透明。`prefers-reduced-transparency`/`prefers-contrast`向けの上書きは`buildCss`が出力する。

## 各機能のメモ

- **お知らせ**（ドックの「お知らせ」。`js/notices.js`が集め、`js/chrome/notice-modal.js`が表示）: 旅の精霊の来訪・季節やイベントの開始/終了・
  次回アップデート・フレンドの記念日・ビンゴの新しい週・新しい称号・ふりかえり・新しいバージョンをまとめて出す。既読はプロフィールごと（`noticesSeen_v1`）。
  **種類ごとの「表示しない」**（2026-12-27〜、今は今週のビンゴだけ）: お知らせに`hideKind`を持たせると「表示しない」ボタンが付き、押すと`noticePrefs_v1`＝`{ off:['bingo',…] }`に入って出なくなる
  （プロフィールごと・データ引継ぎの対象）。表示設定の「今週のビンゴのお知らせ」のチェックで戻す。種類を増やす時は`notice-modal.js`の`HIDE_LABELS`と表示設定の行も足す。
  **毎週水曜のウィークリー確認**（`js/weekly-check.js`、2026-12-26〜）: 週は太平洋時間の水曜0時で切り替わる（日本時間17:00、夏時間16:00）。お知らせの中の「やった」で
  その週を`done`に、「やらない」で`off`にする（`weeklyCheck_v1`＝`{ off?, done?:[水曜の日付] }`、プロフィールごと・データ引継ぎの対象）。`off`は表示設定のチェックで戻す。
  答えるまでは既読を端末に残さず（id が`weekly:`で始まるものは`notices.js`の`sessionSeen`だけ）、読み直した時と30分以上離れて戻った時にまた未読として数える。
  確認する項目（原罪の転生・染料交換所・巣づくり工房の週替わり）は、項目ごとの締め切りを出さず全部水曜にそろえる（利用者の指定）。項目を変えたら、表示設定の説明文と更新履歴の文言も合わせる。
- **季節・イベント・旅の精霊の予定**: `features/item/data/season-data.js`（`CURRENT_SEASON`・`EVENT_SCHEDULE`・`CANDLE_BONUS_SCHEDULE`・`REVISIT_SPIRIT_SCHEDULES`）。
  夏時間が終わる11月から3月までは、日本時間のリセットが17:00になる。日時は太平洋時間（`-08:00`）の`00:00:00`〜`23:59:59`で書くと迷わない。
  旅の精霊を更新する時は`spiritJa`/`spiritEn`も書き換える（「待っている」印との照合に使う）。精霊団など名前のある来訪は`labelJa`/`labelEn`。
  複数の精霊が一緒に来る時は`spiritsJa`/`spiritsEn`（配列）に並べる（お知らせ・ダッシュボードに顔ぶれを出し、`spiritsEn`で「待っている」印と照合する）。
  あわせて再訪精霊データベース（`features/tai-revisit/data/revisit-data.js`）の各精霊の`visits`末尾にも、精霊団なら`{"date","endDate","type":"SV"}`、旅の精霊なら`type:"TS"`の来訪を足す（日付は日本時間）。
  **どの精霊が来るか分かった時点で、イベントの開始前でも足す**（開始前は「進行中・次回の特別来訪」に「次回予定」として載り、始まると「進行中」に変わる）。
  公式発表の前の予想（「最有力候補」）は`visits`に入れず、`revisit-data.js`の`PREDICTED_VISITS`（`{ nameJa, date, endDate, type, confirmDate }`、日付は日本時間）に書く。
  「進行中・次回の特別来訪」と精霊のカードに点線の「最有力候補」として出し、来訪回数・最終来訪からの日数には数えない。確定したら`PREDICTED_VISITS`から消して`visits`と`season-data.js`へ移す。
- **精霊同行ツール⇔精霊ツリー管理の連動**（対応表`features/companion/data/tree-link.js`、処理は`spirit-catalog-state.js`の「精霊同行ツールとの連動」）:
  同行ツールの枠→ツリーのノードを結び、ノード経由でアイテム所持管理・エモートにも反映する。同行ツールで入手/解除→`setNodeOwnedFromCompanion()`、
  ツリーで解放/解除→`saveUnlockedMap()`から`syncCompanionFromCatalog()`が同行ツールの保存データを書き換える。両方の「入手済み」は、同行ツールを開いた時と
  季節ごとの初回（`companionTreeLink_v1`）に合流させる（消さずに足す）。**同行ツールの季節（`tree-data.js`）を差し替えたら`tree-link.js`も新しい精霊・ノードに書き換える**
  （`season`が`CURRENT_SEASON_NAME`と違う間は連動しない）。各精霊の`_em1`は最初から入手扱いなので対応に入れない。
- **Sky MBTI診断**（`#/sky-mbti`、`features/sky-mbti/`・`css/sky-mbti.css`。2026-11-26に単体ページから取り込み）: 文言は`data/mbti-data.js`に、作者の data.json と元ページの
  AXES・相性の理由から機械的に書き出したもの。**利用者が校正済みなので一字一句変えない**（「フレンド」「アウトフィット」「ノマキャン」など）。採点は同点なら軸の先の文字（E/S/T/J）。
  図鑑は`#/sky-mbti/types`、詳細は`#/sky-mbti/type-XXXX`。保存は最後の結果だけ（`skyMbtiResult_v1`＝`{ type, scores, at }`、データ引継ぎの対象）。
  **今は公開前**（ルートは`hidden: true`、関連ツール一覧・紹介ページ・更新履歴に載せない。URLを知っている人だけが開ける）。公開する時は、`router-registry.js`の`hidden`を外し、
  `site-links.js`のコメントにしてある1行を戻し、`tools/build-tool-pages.py`の`TOOLS`に足して実行し、データ引継ぎの`hidden`を外し、更新履歴に書く。
- **エモート所持率管理→精霊ツリー管理の「ツリーで見る」**: 対応表`features/emote/data/emote-spirit-map.js`は`node tools/build-emote-spirit-map.mjs`で作る（手で直さない）。
  結ぶのは「その精霊のツリーにそのエモートのノードがあり、精霊の名前も一致する」ものだけ（案内人・デフォルトは結ばない）。エモートや精霊ツリーのデータを足したら作り直す。
  表示モード（`emoteViewMode_v1`、端末ごと）は`'list'`・`'grid'`・`'area'`（エリア別）で、知らない値はリスト。積み上げ入力の設定は`emoteInputPrefs_v1`（端末ごと）。
  この3つと列数（`emoteGridCols_v1`）は端末ごとのキーだが、データ引継ぎ（`SITE_CATALOG`のemote）に入れてある。引継ぎはキー名をそのまま書き戻すので、プロフィール付きの名前にはならない。
- **まとめてさがす**（`js/chrome/search-modal.js`。関連ツール一覧の先頭・キー`/`）: データは開いた時に読み込む（精霊ツリーのデータは大きいので起動時には読まない）。
- **デイリーチェックシート**（`#/daily-check`。2026-11-22に正式なツールにした）: `features/today/today-view.js`が今日の要点・おみくじを出し、
  その下にチェックシート（`features/daily-check/`）を`mount(el, { embedded: true, labLinks: true })`で埋め込む。週替わりビンゴ（`features/bingo/`）も
  この画面の中の折りたたみ。`#/today`と`#/bingo`は古いリンク用（hidden）。おみくじの下の「おみくじ帳」と、下の「1年前の今日」（コーデ日記・フォト日記の
  ちょうど1年前の記録）は`features/today/today-memories.js`（どちらも読むだけ。日付は'YYYY-MM-DD'の年を1つ戻して単純比較）。
- **フレンド記念日／フォト日記**（`features/friends/`。写真はIndexedDB`tai-hub-photos`）・**ふりかえり**（`features/recap/`、`#/recap/month`）。
  CSSは`css/fun-tools.css`、色は`--hub-*`トークンだけを使う。新しいツールに記録を足したら、ふりかえりにも数を足せるか考える。
- **ほしいもの計画**（`features/wish-plan/`）: 欲しいもの`wish_<cat>`と所持通貨`wishOwnCurrency`は他ツールと共通。並び順・設定・グループ分けと
  「計算に入れない」印は`wishPlanOrder_v1`/`wishPlanSettings_v1`/`wishPlanGroups_v1`。グループは`items`にアイテムを持ち（チェックで選ぶ。1つのアイテムを複数のグループに入れられる）、
  「計算に入れない」印は表示（すべて・各グループ）ごとに`offBy`へ別々に持つ。
  期限（`deadline.js`）はゲームの日付（太平洋時間の0:00で切り替わる日）で数え、「最後にキャンドルを稼げる日」を期限にする（再訪なら月曜の更新で帰るので日曜）。
  季節・再訪・日々イベント・来訪団のボタンは`season-data.js`の終了日時から自動で日付を出すので、季節やイベントのデータを更新すれば追従する。日数は今日を含めて数える。
  「精霊のツリーから選ぶ」（`tree-pick.js`、`wishPlanTrees_v1`＝精霊のguid→欲しいノードのguid）は、精霊ツリー管理のツリーで欲しいノードを選び、
  通り道の未解放ノード（祝福・ハートなど）も合わせて精霊ごとに1行（key`tree:<guid>`）で数える。通り道は保存せず解放状況から毎回計算し、解放は精霊ツリー管理で行う。
  同じツリーのアイテムが欲しいものにもある時は、アイテムの行を数えない（二重に数えないため）。ツリーのデータは大きいので`loadS()`で後から読む。
  「手に入れた」ボタン（`acquireRow()`）は、キャンドル・ハートの価格ぶん`wishOwnCurrency`を減らし（0未満にはしない）、所持にして獲得ログに残す（楽譜は`music-sheet-state.js`経由）。
- **コーデ日記**（`features/coord-diary/`）: 写真はフォト日記と同じIndexedDB。着ていたアイテムはカテゴリごとに所持アイテムのアイコンから1つ選ぶ
  （`wearRowsHtml()`。選び直しは`refreshWearRows()`でその欄だけ描き直す）。シーズンアルバム（`season-album.js`）は季節（`features/shared/season-dates.js`）と
  日々（`features/shared/event-dates.js`）ごとに並べる。新しい季節・日々が始まったら、この2つのファイルの末尾に足す。撮影お題ガチャは`photo-gacha.js`。
  「ポストから取り込む」（`tweet-import.js`、2026-12-18）: 本文はXの公式oEmbed（`publish.twitter.com/oembed`。ブラウザから直接読める）、日付はポストのIDから計算。
  Xの公式の窓口では画像の場所が取れない（`cdn.syndication.twimg.com`はCORSで読めない。画像本体の`pbs.twimg.com`は読める）。
  画像の自動取り込みは第三者のFxTwitterに頼るので`USE_FXTWITTER`で切り替える（利用者の確認なしにtrueにしない。trueにしたらプライバシーポリシーの通信の欄にも書く）。
  取り込んだ記録は`tweetId`を持ち、同じポストは二重に取り込まない。入力欄を開いている間はコピーした画像の貼り付けでも写真にできる（`onPaste`）。
- **楽譜づくりの譜面ビュー**（`features/tai-score/tai-score-sheet.js`）: 曲の全マスを全画面で折り返して並べる（列は4の倍数＝`fitColumns()`）。空いている15か所の印は
  `.sheet-dots::before`の mask 1枚で描き、鳴る音だけを要素にする（数千マスでも軽く保つため）。大きさと「空のマスを詰める」は`taiScoreSheetPrefs_v1`。
  印刷・PDFは`printSheet()`が印刷用の譜面（`#sheetPrintRoot`）を`body`直下に作り、`body.sheet-printing`の間だけ`@media print`でほかを隠す（片付けは`afterprint`。iOSでは`print()`が先に戻るのでタイマーで消さない）。
  番号などのラベルは箱の外へはみ出させない（改ページでラベルだけ前のページに残る）。
- **楽譜づくりのマスの長さ**（`frameLengths`＝マス番号→拍数。`FRAME_LENGTHS`のどれかで、1拍のマスは書かない）: テンポ変化（`bpmOverrides`）と同じく
  マスの挿入・削除で番号をずらす（`shiftBpmOverridesForInsert/Delete`が両方の表をずらす）。再生の待ち時間は`frameDurationMs()`、演奏時間は`songDurationSec()`を使う。
  Sky Music Nightly形式は列ごとの「テンポの変え方」（0=1・1=½・2=¼・3=¾）に対応させ、1拍より長いマスは空の列を足して書き出す。
  読み込みは、読み込み画面のチェック（4画面で共通。`importUseLengthsEnabled()`、キーは`taiScoreMidiUseLengths_v1`）がオンなら長さで詰める（オフ＝空のマスで埋める従来の作り方）。
  MIDI（`import/midi-import.js`）は16分音符などの格子にそろえた後`compressWithLengths()`で詰める（1拍＝4分音符。そのテンポが40〜999 BPMを外れる時は詰めない）。
  音声・楽譜画像・Sky Studioは`quantizeNoteEventsToFrames(notes, bpm, { useLengths })`→`packNoteTimesWithLengths()`で、元の時刻から直接詰める
  （1拍＝音の間隔の中央値。隣の音との間隔を¼拍に丸めて足し上げる。頭からの時刻で丸めると長い曲で誤差が積み重なる）。
- **楽譜づくりのセクションの目印**（曲の任意項目`sections: [{frame, label}]`。frame昇順・50件まで・20字まで）: 読むのは`getSections()`（壊れた値を除いて並べる）。
  マスの増減の経路（`deleteFrame`・`deleteFrameRange`・`insertBlankFrameAfter`・`insertBlankFrames`・`insertClipAt`）で`shiftSectionsForInsert/Delete()`を呼ぶ
  （`shiftBpmOverridesForInsert/Delete()`には混ぜない）。マスの増減を新しく足したら、ここも呼ぶ。共有コード・書き出しには含めない（`stripPersonalPracticeData()`が消す）。
  作曲画面の演奏時間は`timingTable()`（`persistCurrentSong()`のたびに作り直す）、書き方は`formatDuration()`で譜面ビューとそろえる。
- **楽譜づくりのコントローラーのボタン表示**（`features/tai-score/controller-buttons.js`、`taiScoreButtonStyle_v1`＝`'keyboard'|'controller'`、プロフィールごと・データ引継ぎの対象）:
  15マスとボタンの対応はゲームと同じ（上段 LT・RT・十字↓・A・十字← ／ 中段 X・十字↑・Y・十字→・B ／ 下段 LB・RB・左スティック◀・右スティック◀・左スティック▶。利用者が確認済み）。
  絵は symbol `tsb-0`〜`tsb-14`（楽譜づくりの専用スプライトに入れる）を`<use>`で使い回す。ツールの`.inline-icon`はピンク固定なので、ボタンの絵は`.ts-btn-glyph`で置いた所の文字色に従わせる。
  キーの文字を出す所（作曲画面のグリッド・ピアノ・五線譜は`keyBadgeHtml()`、演奏画面は`perfHintHtml()`）と譜面ビュー・印刷（印刷は`sp-tsb-*`に複製）で切り替える。切り替えたら`refreshAllKeyHints()`と`Sheet.refreshIfOpen()`。
  実際のコントローラーでの入力は`tai-score-gamepad.js`（Gamepad API。つながっている間だけrAFで読み、押した瞬間だけ`onGamepadNote()`→演奏画面は`P.onPerfKeyPress()`、作曲画面は`E.toggleNote()`。
  モーダル・譜面ビューが開いている間は渡さない。Start＝次へ・Back＝再生/停止）。ボタン番号と15マスの対応は`NOTE_INPUTS`（標準配置）。つないだ時に表示をコントローラーへ切り替える。
- **楽譜づくりの練習・暗記支援**（指示書の Phase 1〜）: 曲の任意項目`frameMistakes`（マス番号→間違えた延べ回数。`PER_FRAME_MAPS`・`reverseFramesInSong`・取り消しの記録でマスと一緒にずらす）・
  `testHistory`（試験の結果、新しい順30件）・`practiceHintLevel`（0〜3、無ければ3）。どれも`stripPersonalPracticeData()`で共有から外し、複製では写さない。
  間違いは演奏中`RT.perfFrameMistakes`に数え、`recordPerfResult()`で1回だけ保存する。消すのは`resetFrameMistakes()`（確認あり。取り消しの記録の中の`frameMistakes`も空にする）。練習の設定の保存は`saveSongPracticeSetting()`（更新日時を変えない）。
  ヒントの光り方は`highlightPerfTargets()`（`target-weak`）、次のマスの予告はUI状態`nextPreview`（`renderNextPreview()`。段階0では出さない）。
  周回は`startPerfSession('practice', { again: true })`（演奏画面を開き直さない）。通し終えたら`onPracticeLapDone()`→ボタン（`showLapActions()`）か、UI状態`autoRepeat`なら約1秒後に次の周。
  お手本（`toggleDemo()`）は譜面ビューの再生と同じ作り（`A.playFrame`＋`frameDurationMs()`÷再生の速さ）。再生中は`RT.perfDemoPlaying`で判定しない。タイマーは`stopLapTimers()`で止める。
  試験の履歴の表示は`testHistoryOf()`（作曲画面の`renderLastResult()`に直近5件）。「復習どき」は`needsReview()`（最新のノーミス合格から7日以上・その後に練習も試験もなし。ミスの出た試験のやり直しも復習と見なす）。
  カードの「練習」（`practice-song`）は`openEditor()`→`P.openPractice()`の順（範囲は作曲画面の入力欄から読むため）。
  練習範囲の設定は`setPracticeRange()`（入力欄に入れて`onPracticeRangeChange()`で保存）。選択から＝`selectionToPracticeRange()`、セクションから＝`practiceRangeFromSection()`
  （プルダウンの値は`getSections()`の並びの番号）。演奏画面を開いている間は Screen Wake Lock を持つ（`acquireWakeLock()`／閉じたら`releaseWakeLock()`、戻った時に取り直す）。
- **楽譜づくりの「弾いて録音」**（`features/tai-score/tai-score-recorder.js`）: 作曲画面（`#recordPanel`）とフリー演奏（`#perfRecordPanel`）で共通。
  パネルが開いている間は、作曲画面の音の入力（`E.setNoteInterceptor`）とフリー演奏の音（`onPerfKeyPress`）を`R.hit()`へ回し、曲は書き換えない。
  止めた後に`quantizeNoteEventsToFrames()`で量子化し、「作る／追記する」まで保存しない（追記は`appendRecordedFrames()`、曲の速さに合わない時は`retimeForBpm()`→無理なら先頭にテンポ変化）。
  ルートの移動・曲の切り替え・作曲画面や演奏画面を閉じた時は`R.discard()`で捨てる。録音中はモーダルとショートカット（音のキー以外）を止める。
- **楽譜づくりの読み込みの「確かめてから作る」**（`tai-score-view.js`の`showImportReview()`・`createFromImportReview()`）: 音声・MIDI・楽譜画像は解析後に要約と試聴だけを出し、
  「この内容で曲を作る」で初めて`finishImport()`する。音声はデコード済みの音声を`RT.audioDecoded`に持ち、`analyzeAudioFile({ audioBuffer })`で再解析する（検出の処理は同じ）。
  MIDIの調は`suggestKeys()`（12の調で、半音を寄せずに置ける音の割合→オクターブで折り返す音の少なさ→Cに近い順）。調Pでは`midiToSkyIndex(音 − Pの半音数)`で当てはめる（Cなら従来と同じ）。
- **楽譜づくりの作曲画面の細かな選択**（`taiScoreUiState_v1`。`loadUiState()`/`saveUiState()`）: 貼り付け方・ずらし方・繰り返しの元・チェック再生の速さ（`playbackRate`）。
  曲データや既存のキーには混ぜない。再生の速さは作曲画面と譜面ビューの再生だけに効かせ、練習・試験には使わない。
- **称号一覧**（`#/titles`、`features/titles/titles-view.js`）: 全ツールの称号をここに集める。各ツールの画面には`js/titles.js`の`titlesLinkHtml(ツール)`の
  小さな案内だけを出す。獲得の判定・記録は各ツール。称号の定義は`features/tai-card/data/title-catalog.js`の`TITLE_CATALOG`（ツールに称号を足したらここにも足す）。
- **試作中の機能**（`features/lab/`）: 今は無い。作る時はルートを`lab-*`で`hidden: true`にし、入口はデイリーチェックシート単体のページの「試作中の機能」だけにする。
  `LAB_TOOLS`（`lab-common.js`）が空の間は枠ごと出さない。公開する時は`hidden`を外して`site-links.js`へ足し、`LAB_TOOLS`から外す。
- **アイテム所持管理の季節・イベントの絞り込み**: カテゴリ一覧・全アイテム・検索の3か所とも`features/item/event-multi.js`で複数選択にしている
  （元の`<select>`は隠して残し、選び直すと`change`を起こす。値は`eventSet(selectEl)`で受け取る。空＝すべて）。
- **案内人の3列のツリー**（2026-12-03〜。`spirit-tree-data.js`の Guide 27人）: 英語版 Sky Wiki の各案内人の Quest Tree（`friendship_update = 1` の表。`nodeL3`＝下から3段目の左）と
  Friendship Tree から作った。`isTiered`＋`tiersIndependent`（段は別々の木で前の段を待たない）＋`gridCols: 3`（`col` 0=左のクエスト・1=中・2=右。空いた列も空けて並べる）＋`tierLabels`。
  段は 2=クエストツリー・1=シーズンパスのツリー・0=季節の間だけの品。`row`は0が一番上。直す時は既存ノードの`guid`を変えない（解放の記録が`guid`に付いている）。
  ほしいもの計画の通り道は、同じ段のその行までのクエストだけ（`tree-pick.js`の`prereqGuids()`）。
- **精霊ツリーの楽譜ノード**: `spirit-catalog-state.js`の`linkMusicNodes()`が実行時に楽譜（`gameItems_music_sheet`）へ紐づける。
  楽譜だけ旧キー`musicSheets`にしかデータが無い場合があるので、読み書きは`readMusicOwnedRaw()`を通す。
- **創作物管理ツールの登録・編集**（`features/share/share-view.js`、2026-12-20〜）: 追加は下書き（`addDraft`、メモリ上だけ）に書き、シートの「登録する」で初めて`placedItems`へ入れる
  （以前は押した瞬間に空のカードができて手応えが無かった）。編集はカードを押すと開く同じシートで、その場で書き換えて自動保存し、閉じた時に変化があれば取り消し付きの知らせを出す。
  カードの開閉（`expandedIds`）はやめ、今日再設置・保留・編集はカードに常に出す。シートは共通の`.modal-overlay`/`.modal-card`をツールの中に置き、`.modal-card`要素は常に残す
  （`sheet-engine.js`が要素を覚えるため。中身だけ`v-if`）。保存形式は変えていない。
- **手持ちアイテムの共有リンク**（`features/item/share/closet-link.js`、`#/item/closet=<code>`）: 所持アイテムの一覧をURLの`#`以降に詰める（サーバーは使わない）。
  IDを「番号×8＋枝番」の差分にして deflate-raw で圧縮し base64url にする（全所持1,200件ほどで約250文字）。カテゴリ番号は`CAT_CODES`の位置なので**並べ替え・削除は禁止、足すのは末尾だけ**
  （作ったURLが読めなくなる）。開いた側は閲覧専用で保存データに書き込まず、選んだアイテムは既存のコーデのリンク（`shareCoordLink()`）で送り返す。
- **巣づくり工房の週替わり**（`features/item/nesting-view.js`、`#/item/nesting`）: 週替わりの表は`data/nesting-rotation.js`（出典 Sky Planner。13週で一巡し、`NESTING_ANCHOR_PT`＝第1週の始まりの太平洋時間の日付）。
  今が第何週かは`nesting-week.js`の`nestingWeekAt()`（トップとカテゴリ画面の入口も使う）。運営が順番を変えたら表を直す。どの週にも無い工房の品（`event: '巣づくり工房'`）は「今の週替わりに無い品」に出る。
  常設の石造りキューブ（太）`large_placeable_078`と12週目のキューブ`large_placeable_142`（名前に「（横長）」）は、名前・アイコンが同じでもゲーム内では別アイテム（Sky Plannerは同じguidで載せている）。まとめ直さない。
- **課金・無課金の絞り込みの内訳**（`features/item/cost-currency-filter.js`）: 検索・全アイテム・カテゴリ一覧の3か所で共通。値は`all`／`free`／`premium`／`free:<cost.type>`。
  通貨は`cost-data.js`の`cost.type`から引く（大きいので内訳を選んだ時に初めて読み、読み終えたら各画面の描き直しを1回呼ぶ）。内訳の並びは`FREE_CURRENCIES`。
- **アイテム所持管理の検索欄・絞り込みの共通部品**（`features/item/filter-kit.js`、2026-12-12〜）: カテゴリ一覧・全アイテム・横断検索の3か所で共通。
  検索欄は`parseQuery()`→`matchQuery(parsed, item, { owned, fav, wish, eventLabel })`で読む（名前・英語名・よみがな・季節/日々・色・タイプを探す。スペース区切りはAND、先頭の`-`は除外）。
  「未所持」「染色」「課金」などのキーワードは`KEYWORDS`（完全一致の語だけ。部分一致にすると「課金」が「無課金」にも当たる）。`wish`は`isWishItem`がlocalStorageを読むのでgetterで渡す。
  畳んだ欄の条件のチップは`chipsHtml()`、0件の時の提案は`emptyHelpHtml()`（各画面の`passesFilter`/`passesAv`に「この条件だけ見ない」`skip`を渡して件数を出す）。保存データには何も足していない。
- **全アイテム一覧の絞り込み**（`features/item/all-items-view.js`、`#/item/all`、2026-12-13〜）: 常に出すのは検索欄・カテゴリのボタン列（件数つき）・所持状態の切替だけで、
  ほかは「詳しい絞り込み・並び替え」に畳む（カテゴリ画面と同じ形）。カテゴリと所持状態の値は隠した`#avCat`・`#avOwned`に入れ、リセット・チップ・0件の提案と同じ経路で読む。
  検索はカテゴリ名も対象（`matchQuery`の`ctx.extra`）。下へ進むと右下に「絞り込みへ」（`#avJumpBtn`、右パネルの時は内側へ寄せる）。
- **アイテムの詳細シート**（`features/item/item-detail-sheet.js`）: カテゴリ一覧・全アイテムでアイテム名を押すと開く。ほしいもの計画への追加は既存の`wish_<cat>`に書くだけ。
- **累計消費コスト・実額**（旧アイテム別コスト。`features/item/cost-view.js`、`#/item/cost`）: サマリー（残り＝塗りの面／かかった＝淡い面）→stickyなフィルターバー→季節ごとの一覧→課金の記録→「この集計について」の順。
  一覧の行は名前と価格だけで、入手経緯の切替などは行を押すと開く詳細（開いた行だけ中身を描く。`openItems`）。集計は`computeOwnedBreakdown()`／`computeRemainBreakdown()`が
  アイテムごとの寄与を記録し、季節の小計はその和（小計の和＝サマリーのアイテム分。プレゼント履歴・キャンドル課金は小計に入らない）。意味色は`--cost-*`（着せ替え中は`TOOL_MAPS`が上書き）。
  「ギフトでもらった」アイテムのくれた人（任意）は`moneyGiftFrom_v1`（itemId→名前、セットは同じセットの全アイテムに入れる）。「相手ごとのギフト」（`renderGiftPeople()`）は
  プレゼント履歴の相手（あげた。実額に含めない記録も数える）とくれた人（もらった。セットは1回分）を、NFKC・大文字小文字・空白をそろえた名前で突き合わせる。
  この画面の中だけの集計で共有画像には入れない。利用者の希望で更新履歴には載せていない（2026-12-20）。
  フィルターバーから一覧までは`.cost-list-area`で包み、stickyなフィルターバーが一覧の終わりで外れるようにしている（下の課金の記録の見出しに重ならない）。
  「下のメニューへ移動」のボタン列が画面より上へ流れると右下に「上へ」（`#costTopBtn`、IntersectionObserver）。左下の浮かぶ「戻る」（`back-float.js`）と左右で分けている。
- **精霊ツリーの達成率の記録**（`js/spirit-history.js`、`spiritCatalogHistory_v1`）: 精霊ツリー管理の`renderStats()`（`spiritCatalogStats_v1`を保存する所）から
  `scheduleSpiritHistory()`を呼び、1.5秒まとめてその日の分を1件だけ記録する（365日まで）。星紡ぎカードの「入手グラフ」の1本（`trendGraphsDefaults()`の`spiritcatalog`）。
- **星のキャンドル計算機の複数の目標**（`features/star-candle/star-candle-goals.js`、`skyStarCandleGoals_v1`＝`{ goals:[{id,name,target,targetDate,kind?}], activeGoalId }`）: 目標ごとに持つのは目標本数と目標日だけ。
  入力欄（`#scTarget`・`#scTargetDate`）は今の目標を映し、`saveState()`が目標へ書き戻す。所持本数・羽・履歴・赤闇のチェック・称号は共通。キーが無い時だけ`skyStarCandleCalc_v1`の
  target/targetDateから1つ目を作る（Calc側のtarget/targetDateは以前の版のために残し、以後は読み書きしない）。精霊ツリー管理からの受け渡しは`kind:'spirit-tree'`の目標に入れる。
- **ノマキャン計算機の集めペース**は0.5本刻み（2026-11-29〜）。ペースは必ず`nomacan-state.js`の`parseRate()`で読む（`parseInt`で読むとその画面だけ切り捨てられて食い違う）。
- **ノマキャン計算機プロの「道順の見積りと比較」**（`nomacan-pro-plan.js`＝計算だけ、`nomacan-pro-plan-view.js`＝カード）: 時間＝選んだサブエリアの時間＋エリアをまたぐ移動（1回あたりの秒×回数。既定2秒＝利用者の実感「かかっても2秒」）。
  「いちばん短い組み合わせ」と「高効率エリアを自動選択」（`optimizeSelection()`、2026-12-13〜。届かない時だけ旧`S.optimize`の貪欲法）は動的計画法（メインエリアごとにパレート点を出してから全体で組む）。テンプレートのエリアと所要時間0の場所は使わない。
  パンとウミガメは上限を分け合うので片方だけ（`SHARED_CAP_SETS`）。設定は`skyNomacanProPlan_v1`（プロフィールごと）。
  2026-12-13〜: スポットの`time`は「寄り道の秒数」（サブエリアの時間に足す。0なら従来どおり）。最短の組み合わせでは寄り道のあるスポットを外した形も候補にする（`subVariants()`）。
  出発時刻（`planOrder()`ほか）はウニ:05・パン:35・ウミガメ:50（太平洋時間の偶数時、窓10分）を始まる時刻ちょうどに着く前提で並べ、表示は日本時間。
  マイルートの区間ベスト・自己ベストは各ルートの`bestSegments`（`{spotId:{prev,sec}}`）と`pb`に持つ（`S.updateRouteBests()`、タイマー停止時に更新）。
  「道順マップ」（`nomacan-pro-map-view.js`）はホームを真ん中にした略図で、実際の位置ではない。20本ルートの型のサブエリアは名前の先頭のエリアの丸に載せる。
- **ほしいもの計画→ノマキャン計算機プロ**（`features/shared/wish-handoff.js`、`taiHubWishHandoff_v1`）: 先頭の「キャンドルが足りない」行のボタンで
  `{ kind:'wish-goal', targetTotal, needCandle, itemName, at }`を書いて移る。Proはマウント時に読んで消し、キャンドル管理の先頭に到達予定日を出す（表示だけ・10分で無効）。
  `taiHubCalcHandoff_v1`（calc-handoff.js）とは混ぜない（あちらの受け手は知らない kind を消す）。
- **コーデ日記の写真→星紡ぎカード**: 写真はコピーせず、`taiCardState_v1`の`customNote.image`に`{ photoRef }`だけを持つ（`setCustomNotePhotoRef()`）。
  表示時に`getPhoto`で読む（`resolveNotePhoto()`）。写真が消されていればカードには出さない。
- **達成率の記録**（`js/collection-history.js`）: `saveCategoryState()`が送る`hub-collection-changed`で、その日の分を1件だけ記録（`collectionHistory_v1`、365日まで）。
  グラフは`features/item/history-chart.js`（自前のSVG）、ふりかえりにも伸びを出す。
- **画像カード**（`js/share-card.js`）: 達成率・コーデをCanvasで描く（1200×630／1080×1080、色は`--hub-*`から）。外部の画像は`crossOrigin`で読めた物だけ描く。
- **カレンダー書き出し**（`js/ics.js`）: ダッシュボードの各予定は日本時間の日付で終日の予定にする。記念日は端末の日付のまま。
- **ダッシュボードの並び**（`sky_hub_dash_layout_v1`、端末ごと）: 欄を足す時は`event-dashboard.js`の`SECTION_DEFS`と`parts`の両方に足す。
  デイリーの欄の中身は1つずつ隠せる（同じキーの`dailyHidden`）。項目を足す時は`DAILY_DEFS`と`buildHtml()`の`dailyRows.push('<id>', …)`の両方に足す。
- **自動バックアップ**（`js/auto-backup.js`）: 起動の4秒後、前回から24時間以上たっていれば、引継ぎの書き出しと同じ範囲（プロフィール一覧＋`SITE_CATALOG`の全キー・全プロフィール）を
  IndexedDB`tai-hub-backups`（store`snapshots`）に1件とる。残すのは自動の世代が新しい順に7件＋それより前は7日ごとに1件ずつ3件、
  安全のための退避（`before-restore`/`before-import`/`before-update`/`before-shrink`）が種類ごとに3件（`selectSnapshotsToKeep()`）。
  24時間の判定は自動の世代だけで見る。オン・オフも同じストアの`config`レコード（localStorageには持たない）。オフなら退避もしない。
  戻すのは「データ引継ぎ」の「自動バックアップ」から: 直前の状態を`before-restore`として1件とり、引継ぎの取り込みと同じ書き方（プロフィール一覧はマージ・各キーは上書き）で書き戻して再読み込みする。
  `SITE_CATALOG`にキーを足せば、自動バックアップにも入る（日ごとの達成率 `collectionHistory_v1`・`spiritCatalogHistory_v1` も2026-11-22から対象）。「全データを削除」はこのDBも消す。
  「全データを削除」は確認のあと「削除」（英語は DELETE）と入力した時だけ実行する。
- **データが消えないための見張り**（`js/storage-guard.js`、2026-12-18〜。`js/app.js`の一番最初に読み込む）:
  ①新しい版（changelog の先頭の version）で最初に開いた時、ツールが動く前の状態を`before-update`として退避（最後の版を`sky_hub_guard_version`に覚える）。
  ②`SITE_CATALOG`の対象キーが1回の`setItem`/`removeItem`で空・半分未満（200文字以上減る）・削除になった時、減る前の値を`before-shrink`として退避（同じキーは10分に1回、1.5秒まとめる）。
  ③`navigator.storage.persist()`を頼む（Firefox は確認が出るので頼まない）。書き込み自体は必ずそのまま通す。
  まとめて書き換える処理（自動バックアップから戻す・引継ぎや書き出しファイルの取り込み）は、先に退避してから`pauseStorageGuard()`（`js/storage-guard-flag.js`）で見張りを止める。
  **読み込みに失敗した時に空で上書き保存しない**のが前提で、見張りは最後の保険。新しいツールでも、読み込めない保存は空として扱わず触らないこと。
- **データ引継ぎは設定・クレジットの兄弟機能**（2026-12-22〜）: 関連ツール一覧で設定・クレジットのすぐ下に並ぶ（`site-links.js`の`HUB_ONLY_TOOLS`、`child: true`。`site-links-data.js`からは外した）。
  ルートは今まで通り`#/data-transfer`。同じ日に1時間ほど設定・クレジットのタブ（`#/tai-info/transfer[:コード]`）にしていたので、そのリンクは`tai-info-view.js`がデータ引継ぎへ移す。
- **ログインして同期**（`js/cloud-sync.js`、Supabase、2026-12-22〜。設定は`js/cloud-config.js`、表とRLSは`supabase/schema.sql`、準備の手順は`docs/supabase-setup.md`）:
  URLと公開用キーが空の間は`app.js`が`cloud-sync.js`を読まず、データ引継ぎの画面にも欄を出さない（今の動きと完全に同じ）。設定済みでも、ログインしたことのない端末ではsupabase-jsを読まない（`taiHubCloudSync_v1`の`on`）。
  同期の範囲は自動バックアップと同じ`collectBackupData()`。クラウドは1人1行（`user_data.payload`＝引継ぎコードと同じG1:の文字列、`updated_at`はサーバーの時刻）。
  **記録は端末で暗号化してから送る**（2026-12-22〜、`js/cloud-crypto.js`）: 本人が決める「同期の合言葉」（8文字以上）から PBKDF2-SHA256（60万回）で鍵を作り、G1:の文字列を AES-GCM で包んで`E1:`＋Base64（`{v,s,i,iv,c}`、塩と回数はpayloadの頭に入る）にする。
  合言葉は保存せず、作った鍵だけを端末の`taiHubCloudKey_v1`（`{uid,s,i,k}`、ログアウトで消す）に置く。合言葉と鍵は端末の外へ出さない＝運営者（Supabaseの管理画面）にも中身は読めない。説明の文言（設定・クレジット／プライバシーポリシー）はこの前提で書いてあるので、**平文で送る経路を足さない**。
  鍵が無い端末は`syncNow()`が`needKey`（`'create'`＝クラウドに暗号化した行が無い／`'enter'`＝ある）を立てて止まり、ログイン画面で合言葉を決める・入れる（`setPassphrase()`）。鍵が合わない時は`bad_key`で鍵を消して入れ直し（`keyError:'changed'`）。
  合言葉を忘れたら`resetWithNewPassphrase()`（クラウドの行を消して作り直す）。暗号化前のG1:の行は、合言葉を決めた時に暗号化し直す（状態の`reencrypt`）。
  どちらが新しいかは「前回同期した時のクラウドの`updated_at`」と「前回同期した時のこの端末の中身の指紋」で決め、送る時は`updated_at`が前回のままの時だけ上書きする。
  両方変わった・はじめての同期・記録が半分未満に減る時は、帯（`js/cloud-sync-banner.js`）とデータ引継ぎの画面の欄で本人が選ぶ。
  使える端末では、設定・クレジットの「設定について」と「プライバシーポリシー」に説明のカードが出る（`cloudSettingsCardHtml()`・`cloudPrivacyCardHtml()`。実装を変えたら文言も合わせる）。ログインしたことのない端末では、ボタンを押すまでsupabase-jsを読まない（プライバシーポリシーの文言の前提）。受け取る時は先に自動バックアップへ`before-cloud`を1件とり、引継ぎの取り込みと同じ書き方で書き戻して再読み込みする（クラウドに無いキーは消さない）。
  この端末の記録が空の時は送らない。ログインのリダイレクトは`?code=`（PKCE）。ハッシュはルーターが使うので戻り先は`sessionStorage`に覚える。
  ログインはGoogleが主（利用者の選択、2026-12-22）。Supabase側で無効の間は、押した時に`providerEnabled()`（`/auth/v1/settings`）で調べて「準備中」と出す。
  公開時はGoogleだけ（`CLOUD_AUTH_PROVIDERS = ['google']`、利用者の選択）。`'email'`を足すとメールのリンクが予備として出る（「メールでログインする」を開いた時だけ）。リンクは送った端末の同じブラウザでしか使えない（PKCE）。Supabase標準のメールは本文を変えられず数字が載らないので、
  数字を入れる方式（`verifyEmailCode()`）は独自のメール送信（SMTP）を設定するまで使わない。
  画面はログイン画面（`#/login`、`features/login/login-view.js`）と、データ引継ぎの欄で共通の`mountCloudPanel()`（`features/data-transfer/cloud-sync-section.js`）。
  入口は関連ツール一覧（引き出し・左パネル）の下の「ログイン」（`tools-drawer.js`の`loginBlockHtml()`。ログイン中は状態のキーの`email`を出す。ここではsupabase-jsを読まない）。
  2026-12-22に全員へ公開（`CLOUD_PREVIEW_ONLY = false`）。`true`に戻すと、`?cloudpreview=1`付きで一度開いた端末（`taiHubCloudPreview_v1`）にだけ欄を出す試験中の形になる。
  `app.js`は、ログインしたことのない端末（`taiHubCloudSync_v1`の`on`が無く、URLに`?code=`も無い）では`cloud-sync.js`自体を読まない。`SITE_CATALOG`にキーを足せば同期にも入る。
- **精霊同行ツール→精霊ツリー管理の連動**: 1つずつ手で付け外ししたチェックは連動する。リセット・全4体リセット・魔法スルーのようにまとめて外したチェックは
  連動先へ「未所持」を送らない（`keepOtherToolsOwned()`。2026-11-24〜12-18は送っていて、リセットでアイテム所持管理などの所持まで外れていた）。
- **バックアップのリマインド**（`js/backup-reminder.js`）・**はじめての案内**（`js/onboarding.js`）: どちらもダッシュボードの先頭に出す。案内は記録が何も無いプロフィールにだけ。
- **ピン留め**（`js/chrome/pin-bar.js`、`sky_hub_pinned_tools`、最大4つ）: 「他のツール」の一覧のピンで留め、`#app-root`の上に並べる。
- **関連ツール一覧の並び替え**（`js/site-links.js`の`getReorderGroups()`/`setToolOrder()`、`sky_hub_tools_order_v1`＝ルート名の配列、端末ごと・データ引継ぎの対象外）:
  一覧の上の「並び替え」で、`tools-drawer.js`の`renderReorderInto()`がその一覧の中を並び替えの画面に切り替える。並べる単位は「ツール＋兄弟機能（child）」のまとまりで、
  「テスト中のツール」は対象外（一覧の最後のまま）。保存した並びに無いツール（新しく足したツール）は、既定の並び（`site-links-data.js`）で直前にあるツールのすぐ後ろに出る。
  ドラッグ・矢印の動きは`js/chrome/reorder-list.js`の`attachReorder()`（ダッシュボードの「並び替え・表示を編集」と共通）。行に`data-reorder-id`、つまみに`data-reorder-handle`、
  矢印に`data-reorder-move="up|down"`を付けて呼ぶ。つまみは`touch-action: none`にする（無いとスマホでドラッグがスクロールに取られる）。
- アクセント色を**文字**に使う時は`--hub-accent`ではなく`--hub-accent-ink`を使う（着せ替え中は背景に対して4.5:1を保証した色が入る）。

## 更新履歴と「新しいバージョンがあります」

- 利用者に届く変更を公開したら`js/changelog-data.js`に記録する。**1日1件にまとめる**: その日の版がもうあれば新しい版を足さず、その版の`items`に書き足して
  `version`の末尾の番号だけ上げる（`2026.11.10`→`2026.11.10.2`。上げないと新しい版のお知らせが出ない）。`title`もその日の内容に合わせて直す。
- 並び順・誤字・データの小さな直しは単独の行にせず、関連する行に一言足すか、載せない。非公開の機能（試作中の機能）のことは書かない。
- `version`は`年.月.日`のゼロ埋め。新旧は`js/app-update.js`の`compareVersion()`で数字として比べる。`type`は`new`/`improve`/`fix`/`remove`、`route`を書くと「開く」ボタンが付く。
- 更新履歴はポップアップ（`features/changelog/changelog-view.js`の`open()`）。`data-open-changelog`の付いたボタンで開く（`app-update.js`が拾う）。
  入口は関連ツール一覧の下の「更新履歴」・上端の帯・更新直後のトースト・お知らせ。古いリンク`#/changelog`は起動時のツールへ移ってから開く。
- 判定は`js/app-update.js`: 同じファイルを`?fresh=…`付きで読み直し、先頭の版が新しければ画面の上端に帯（新しいバージョンがあります。［最新に更新］✕）を出す
  （`body`の先頭に差し込み`position:sticky`）。お知らせと、関連ツール一覧の下のバージョン欄にも出る。`service-worker.js`は`?fresh`付きの要求を素通しにする。
  新しい版で開いた最初の1回は「Ver.… に更新しました」のトーストを出す（`sky_hub_seen_version`）。
- 「最新に更新」は`js/refresh.js`の`refreshToLatest(目指す版)`。呼ぶ時は**必ず目指す版を渡す**（`pendingVersions()[0].version`）。渡さないと、更新できなかった時の自動のやり直しと案内が働かない。
  Service Workerが付いていない開き方（ホーム画面から開き直した直後・アプリ内ブラウザ・強制再読み込み）でも新しい版が読めるよう、
  ブラウザのキャッシュも`cache:'reload'`で取り直し、`?_r=…`付きのURLへ移ってから読み直す（`_r`は起動時に`cleanReloadParam()`が消す）。準備は合わせて20秒まで。
  やり直してもまだ古い時は「更新できませんでした」の案内（`.hub-updated-toast.is-warn`）を出す。`service-worker.js`は stale-while-revalidate のまま（キャッシュ優先にしない）。
- 更新の仕組み（`refresh.js`・`app-update.js`・`service-worker.js`・更新履歴の先頭）を触ったら、公開前に`node tools/check-update.mjs`を通す。

## 累計消費コスト・実額の価格データ（`features/item/data/cost-data.js`）

- `cost.type`は`candle`／`heart`／`starCandle`（星のキャンドル）／`money`（円）／`ticket`／`seasonCandle`（季節キャンドル）／`seasonHeart`（シーズンハート＝究極の贈り物）／`reward`（季節パスの報酬＝「報酬」）／
  `free`（精霊ツリーで無料・初期装備・無償配布＝「無料」）／`point`（ロイヤリティクラブ＝ウェブショップのポイント）／`na`／`unknown`。`seasonCandle`・`seasonHeart`・`reward`・`free`はキャンドルの合計に入れない（表示とフィルターだけ）。
  `point`は4通貨とは別に合計し、サマリーの下の1行（`setPointRow()`。0の時は隠す）と季節ごとの小計に出す。
- 「不明」を埋める時は SkyGame-Data（npm `skygame-data`）の`nodes`（精霊ツリー）・`itemLists`（ショップ）・`iaps`（課金パック）と英語名で突き合わせる。
  対応: `c`→candle、`h`→heart、`ac`→starCandle、`ec`→ticket、`sc`→seasonCandle、`sh`→seasonHeart。価格の無いノードは、アイテムの`group`が`SeasonPass`なら`reward`、それ以外は`free`。
  課金パックのドル→円: 1.99→260・2.99→400・3.99→530・4.99→650・6.99→900・9.99→1300・11.99→1550・14.99→1950・17.99→2380・19.99→2600・24.99→3300・29.99→3900。
- 精霊ツリー管理のツリーは、ツリーのデータに価格が無いノードだけ、このデータの`reward`／`free`／`money`を印として出す（`spirit-catalog-state.js`の`itemCostChip()`）。
  ツリーを開いた時の「100%まで」の欄は`spiritRemainingSummary()`。
- アイテムの画像を外部から持ってくる時は、小さくして`images/<カテゴリ>/<id>.png`に置く（ほかのサイトの画像を直接読み込まない。Wikiの画像は従来どおりURLで参照してよい）。

## 検索エンジン向けの紹介ページ

- ツールは`#/item`のような`#`以降で切り替えるため、検索エンジンには別々のページとして載らない。ツールごとの静的な紹介ページ（`item/index.html`など）と
  `sitemap.xml`を`tools/build-tool-pages.py`で作っている。紹介ページは直接書き換えず、スクリプトの`TOOLS`を直して`python3 tools/build-tool-pages.py`を実行する。
  公開ツールを足した時もここに足す。
- 紹介ページはアプリへ自動で移動させない（移動させると紹介ページが検索に載らない）。「ツールを開く」ボタンで`../#/<ルート>`を開く。
- `service-worker.js`は、アプリ本体（`./`と`./index.html`）以外のページを開く操作を素通しにする。
- ルート直下に、ツールのルート名と同じ名前のフォルダ（`item/`・`share/`…）がある。アプリから`item/…`のような相対パスでファイルを読まないこと。
- `index.html`の`google-site-verification`（Search Consoleの所有権確認）は消さない。

## 旧サイト

- 以前の独立サイトは終了済み。残っている旧サイトは、共通の終了画面（`legacy/hub-move-notice.js`。旧サイトの`index.html`が`/tai-hub/legacy/hub-move-notice.js`を読み込む）を出し、
  `index.html`には対応する紹介ページへの`<link rel="canonical">`を入れてある。
- 共有文のURLは`js/site-config.js`で tai-hub のURLにしてある（`USE_HUB_SHARE_URLS = true`）。

## 気を付けること（実際に起きた不具合のパターン）

### コメント内でクラス名を`/`区切りで並べると、コメントが途中で終わる

CSS/JSの`/* ... */`は最初の`*/`で閉じる。`.foo-*/.bar-*`のように「`-*`」の直後に`/`を置くと、そこでコメントが閉じ、残りがCSSとして解釈されて
直後のルール（ルート要素のトークン定義など）が丸ごと消える。エラーは出ず、「背景が透ける」「文字色がおかしい」といった形で現れる。

**対処**: クラス名を並べる時は`・`（中黒）・読点・カンマ＋スペースを使う（`.pf-modal-*・.sidebar*`）。コメントを書き足した後は次で走査する
（コメントの終わりの直前が英数字/ハイフンなら、途中で閉じている疑いが強い）:

```python
import re, glob
for f in glob.glob('**/*.js', recursive=True) + glob.glob('**/*.css', recursive=True):
    text = open(f, encoding='utf-8').read()
    i, in_comment, start = 0, False, None
    while i < len(text) - 1:
        if not in_comment and text[i:i+2] == '/*':
            in_comment, start = True, i; i += 2; continue
        if in_comment and text[i:i+2] == '*/':
            content = text[start+2:i]
            if content and re.match(r'[A-Za-z0-9_-]', content[-1]):
                print(f, start, repr(content[-50:]))
            in_comment = False; i += 2; continue
        i += 1
```

直した後は、ルート要素（`.<tool>-view`）のカスタムプロパティが`getComputedStyle(el).getPropertyValue('--xxx')`で実際に解決するかまで確かめる。

### アイコンは`class="inline-icon"`を付けないと黒く塗りつぶされる

`<svg><use href="#i-xxx"/></svg>`で書くアイコンは、`.inline-icon`経由で`fill:none; stroke:currentColor;`が効く設計。付け忘れると既定の
`fill:black`で黒い塊になる（エラーは出ない）。次で走査する:

```python
import re, glob
pattern = re.compile(r'<svg([^>]*)>((?:(?!</svg>).)*?<use href="#i-[^"]+"[^>]*/?>(?:(?!</svg>).)*?)</svg>', re.DOTALL)
for f in glob.glob('**/*.js', recursive=True):
    content = open(f, encoding='utf-8').read()
    broken = [m for m in pattern.findall(content) if 'inline-icon' not in m[0]]
    if broken: print(f, len(broken))
```

一括で直す時は、同じ正規表現で`<svg`の直後に`class="inline-icon"`を入れればよい。参照先のシンボルID（`js/icon-sprite.js`やツールのスプライト）が
実在するかもあわせて確かめる（無いと何も表示されない）。

### `<button>`は`border`/`background`をそのクラス自身で明示する

複数ツールが1ページに同居するため、ページ全体の`button { border:none; background:none; }`のようなリセットは置いていない。ボタンのクラスごとに
`border: 0;`（と必要なら`background`）を書く。書き忘れるとブラウザ既定の枠線が残り、丸いボタンに黒っぽいリングが出る。確認:

```js
const el = document.querySelector('.your-new-btn');
getComputedStyle(el).border     // "0px none ..." になっているか
getComputedStyle(el).background // 意図した色 or "none" になっているか
```

### ツールのページ全体に効く「全称リセット」と「.inline-icon の基本色」

- 余白: 元が`*, *::before, *::after { margin:0; padding:0; }`を前提にしているツールは、そのツールのCSSに
  `:where(.xxx-view *, .xxx-view *::before, .xxx-view *::after) { margin:0; padding:0; box-sizing:border-box; }`を置く（`:where()`で詳細度0にする）。
- アイコン: ツール固有のアイコンの色・太さは`:where(.xxx-view) .inline-icon {...}`で指定する。ハブ共通の既定は`currentColor`・太さ1.8。
- 確認は数値で: 画面内の`svg.inline-icon`の`stroke`/`stroke-width`の分布やページの高さを比べる。

### 「動いて見える」で終わらせず、操作して確かめる

- 画面にあるボタン・チェック・入力を一つずつ実際に操作し、結果の数値を確かめる（ハンドラの無いボタン、合計に入らない値などは見た目では分からない）。
- 数値の入力欄は、実際に複数桁を打ってフォーカスが外れないことを確かめる（入力欄は描き直さず、表示だけ差し替える。
  `features/tai-nomacan-pro/nomacan-pro-top.js`・`features/coord-diary/coord-diary-view.js`の`refreshWearRows()`が実例）。
- 上の2つ（アイコンのクラス・ボタンの枠線）は、変更のたびに機械的に走査する。
