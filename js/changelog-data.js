/* ================================================================
   📝 更新履歴のデータ（#/changelog が表示する。js/app-update.js が「新しいバージョンがあるか」の判定にも使う）。
   ・新しい順に並べる。先頭の version が「今のバージョン」になる。
   ・利用者に届く変更を公開したら記録する。**1日1件にまとめる**: その日の版がすでにあれば、新しい版を足さずにその版の items へ書き足し、
     version の末尾の番号だけ上げる（'2026.11.10' → '2026.11.10.2'。番号を上げないと新しい版のお知らせが出ない）。title もその日の内容に合わせて直す。
   ・並び順・誤字・データの小さな直しは、単独の行にしない。同じ日の関連する行に一言足すか、気付かれにくいものは載せない。
     version は「年.月.日」をゼロ埋めで書く。新旧は js/app-update.js の compareVersion() で数字として比べる（.10 以降も正しく新しいと判定される）。
   ・title は版の見出し（何が変わったかを一言で）。
   ・type: 'new'＝新機能、'improve'＝改善、'fix'＝修正、'remove'＝削除・終了。
     route を書くと「開く」ボタンが付く（ハブ内のルート名。sub はその下の画面）。
   ・非公開のツール（試作中の機能など）のことは書かない。
   ================================================================ */
export const CHANGELOG = [
  {
    version: '2026.12.11.3',
    title: { ja: 'アイテム所持管理の操作を少ない手数に・精霊ツリー管理を正式公開・光の翼管理に改名', en: 'Fewer taps in the Item Collection Tracker, Spirit Tree Catalog out of testing, new Japanese name for the Wing Tracker' },
    date: '2026-12-11',
    items: [
      { type: 'improve', ja: '光の翼を記録するツールの名前を「光の翼管理」に変えました。ゲーム内の呼び方に合わせ、ほかのツールの名前とも揃えています。開くアドレスと記録はそのままです。', en: 'The Japanese name of the Wing Tracker is now 「光の翼管理」, matching the in-game term and the other tool names. Its address and your records are unchanged.', route: 'wings' },
      { type: 'improve', ja: 'アイテム所持管理のカテゴリ画面で、絞り込み欄を小さくしました。名前検索と「すべて・未所持・所持」の切り替えだけを常に出し、ほかの条件と並び替えは「詳しい絞り込み・並び替え」に畳んでいます。開いたままにしておくこともでき、畳んでいても使っている条件の数が出ます。スマホでも開いてすぐアイテムが見えます。', en: 'Category pages in the Item Collection Tracker now have a compact filter area: name search and an All / Not owned / Owned switch stay visible, and the other filters and sorting fold into "More filters & sort", which shows how many are in use. Items now show on the first screen on phones.', route: 'item' },
      { type: 'improve', ja: 'アイテムの名前を押して開く詳細で、所持にする・外すを切り替えられるようにしました。全アイテム一覧の「詳細な絞り込み・並び替え」にも、使っている条件の数を出します。', en: 'You can now mark an item as owned, or undo it, from the item detail sheet. The "More Filters & Sort" button in All Items also shows how many of its filters are in use.', route: 'item' },
      { type: 'improve', ja: 'アイテム所持管理のトップの「条件別の達成率」を、最初は閉じた状態にしました。カテゴリ一覧までのスクロールが短くなります（開くと次からも開いたままです）。', en: 'The "Completion Rate by Condition" section on the Item Collection top page now starts folded, so the category list is closer to the top. Once you open it, it stays open.', route: 'item' },
      { type: 'improve', ja: '精霊ツリー管理の「コスト表示」を、最初からオンにしました。ツリーの各ノードの価格と残りのコストがすぐ見えます（オフにした方はオフのままです）。', en: 'The Spirit Tree Catalog\'s cost display is now on by default, so node prices and remaining costs show right away. If you turned it off, it stays off.', route: 'spirit-catalog' },
      { type: 'improve', ja: '精霊ツリー管理の「テスト中」の印を外し、正式なツールにしました。関連ツール一覧では「テスト中のツール」から通常の並びに移っています。', en: 'The Spirit Tree Catalog is no longer marked as in testing. It now appears with the regular tools in the tool list.', route: 'spirit-catalog' },
    ],
  },
  {
    version: '2026.12.10.4',
    title: { ja: '無課金アイテムを通貨で絞り込み・楽譜づくりの修正', en: 'Filter free items by currency, Sheet Music Maker fix' },
    date: '2026-12-10',
    items: [
      { type: 'improve', ja: 'アイテム所持管理の検索・全アイテム・カテゴリ一覧の「課金・無課金」の絞り込みで、無課金の中をさらに通貨で選べるようにしました（キャンドル・ハート・星のキャンドル・チケット・季節キャンドル・シーズンパスの報酬・無料〈精霊ツリーの無料の品・初期装備・配布品〉）。通貨は「累計消費コスト・実額」と同じ価格データから見ています。', en: 'The Free/Paid filter in the Item Collection search, All Items and category lists can now narrow free items by currency: candles, hearts, ascended candles, event tickets, season candles, Season Pass rewards or free. Currencies come from the same price data as the cost summary.', route: 'item' },
      { type: 'improve', ja: '価格が「不明」「なし」になっていた48件を埋めました（巣づくり工房のアルルの家具8点のキャンドル価格、凱旋の大競技会のスケートヘア＝チケット12枚、過去の季節の小物など）。初期装備と記念の配布品は「無料」、アドベンチャーパスの品は「報酬」として絞り込めます。', en: 'Filled in prices for 48 items that were unknown or unset, including candle prices for the eight Arles furniture pieces in the Nesting Workshop, 12 tickets for the Tournament Sleek Skating Hair, and props from past seasons. Starter and anniversary gift items now count as free, and Adventure Pass items as rewards.', route: 'item', sub: 'cost' },
      { type: 'improve', ja: '価格が「なし」だった季節の案内人の「究極の贈り物」71件に、交換に要るシーズンハートの数を入れました（例: 楽園の究極ケープ＝3個、想いを編む季節の焚き火＝6個）。累計消費コスト・実額の通貨の絞り込みに「シーズンハート」を足しています。季節パスで集める通貨なので、キャンドルの合計には入りません。シーズンハートが要らなかった感謝・光の探求者の季節の品は「報酬」、ベータケープは「無料」にしました。', en: 'Added the Season Heart cost to 71 Ultimate Gifts from season guides that had no price (e.g. 3 for the Sanctuary Ultimate Cape, 6 for the Belonging bonfire). The cost summary\'s currency filter now has Season Hearts. They are earned through the Season Pass, so they are not added to the candle totals. Gratitude and Lightseekers items that needed no Season Hearts are now rewards, and the Beta Cape is free.', route: 'item', sub: 'cost' },
      { type: 'fix', ja: '楽譜づくりの練習で、押せた音の緑がマスを進んでも消えずに残り、どんどん増えていくのを直しました。緑は今のマスで押せた音だけに付きます。試験で間違えてマスをやり直す時も、そのマスの緑を消すようにしました。', en: 'Fixed the Sheet Music Maker practice screen, where the green marks for notes you hit stayed on as you moved to the next tile and kept piling up. Only notes hit on the current tile are green now, and a wrong note in a test clears the tile\'s green marks when it restarts.', route: 'tai-score' },
    ],
  },
  {
    version: '2026.12.05',
    title: { ja: '分かち合いの日々・光に染まるイベントの予定', en: 'Days of Giving and Event of Radiant Light' },
    date: '2026-12-05',
    items: [
      { type: 'improve', ja: '「分かち合いの日々」と「光に染まるイベント」（どちらも日本時間 12/4 17:00〜12/18 16:59）をダッシュボードとお知らせに載せました。コーデ日記のシーズンアルバムにも分かち合いの日々を足しています。', en: 'Added Days of Giving and the Event of Radiant Light (both Dec 4, 17:00 to Dec 18, 16:59 JST) to the dashboard and notices. Days of Giving is also in the season album of the Outfit Diary.' },
    ],
  },
  {
    version: '2026.12.03.3',
    title: { ja: '案内人のツリーを3列の新しい形に', en: 'Guide trees in the new three-column layout' },
    date: '2026-12-03',
    items: [
      { type: 'improve', ja: '精霊ツリー管理の案内人（27人）のツリーを、アップデートで変わった3列のクエストツリーに差し替えました。左の列がクエストで、下から上へ番号が上がります。シーズンパスの品は「シーズンパスのツリー」に、今のツリーに無い季節限定の品は「季節の間だけの品」に分けて残しています。これまでに付けた解放の印はそのまま引き継ぎます。終わった季節のクエストツリーのハートは、ゲームと同じく1つ3キャンドルで数えます。', en: 'Guide trees (27 guides) in the Spirit Tree Catalog now use the new three-column Quest Tree from the update: quests run up the left column from the bottom. Season Pass items are kept in a separate "Season Pass tree", and season-only items that are no longer in the tree are listed under "Season-only items". Your unlocked marks carry over. Quest Tree hearts from past seasons now cost 3 candles each, as in the game.', route: 'spirit-catalog' },
      { type: 'improve', ja: 'ダッシュボードの「翌日」の闇の破片を「リセット後」にしました。日付ではなく、デイリーが切り替わった後の闇の破片です。', en: 'The dashboard\'s "Next day" shard is now labeled "After reset", since it shows the shard after the daily reset rather than the next calendar day.' },
    ],
  },
  {
    version: '2026.12.02.3',
    title: { ja: '次の旅の精霊はダブルタッチの光採取者', en: 'Next Traveling Spirit: Doublefive Light Catcher' },
    date: '2026-12-02',
    items: [
      { type: 'improve', ja: '次の旅の精霊（日本時間 12/3 17:00〜12/7 16:59）が「ダブルタッチの光採取者」に確定したので、「最有力候補」から確定の予定に変えました。再訪精霊データベースの「進行中・次回の特別来訪」に出し、お知らせ・ダッシュボード・「待っている」の知らせも、この精霊とアイテム（マスク・ヘアスタイル・フルート）に合わせています。ふつうの旅の精霊の期間は、特別来訪（緑）と区別して灰色で出します。', en: 'The next Traveling Spirit (Dec 3–7, JST) is confirmed as the Doublefive Light Catcher, so it is no longer marked as a prediction. It appears under "Ongoing & upcoming special visits" in the Returning Spirits Database, and notices, the dashboard and "Waiting" alerts now use this spirit and its items (mask, hair and flute). Regular Traveling Spirit dates are shown in gray, apart from special visits (green).', route: 'tai-revisit' },
      { type: 'fix', ja: '再訪精霊データベースを開き直した後、「待っている」を押すと印は付くのに保存されず、もう一度押さないと決まらないことがあったのを直しました。ほかのツールでも、開き直した後に1回のタップが2回分に数えられることがあったのをあわせて直しています。', en: 'Fixed an issue where, after reopening the Returning Spirits Database, tapping "Waiting" showed the mark but did not save it until you tapped again. Other tools that could count one tap twice after being reopened are fixed too.', route: 'tai-revisit' },
    ],
  },
  {
    version: '2026.12.01',
    title: { ja: '精霊同行ツールをすっきり', en: 'A tidier Spirit Companion Tool' },
    date: '2026-12-01',
    items: [
      { type: 'remove', ja: '精霊同行ツールの上にあった「今日・今週・今月ダッシュボード」のボタンをなくしました。今日・今週・今月の予定は、下のドック（ワイド画面では右端のパネル）のダッシュボードで見られます。連れ歩きの記録は、これまでどおりメイン画面の「連れ歩きの記録」カードでつけられます。', en: 'Removed the "Today / This Week / This Month Dashboard" button from the Spirit Companion Tool. The schedule is still available from the dashboard in the dock (or the right-side panel on wide screens), and walks are still logged on the "Walk log" card on the main screen.', route: 'companion' },
    ],
  },
  {
    version: '2026.11.30.9',
    title: { ja: '楽譜づくりをコントローラーで演奏・入力、苦手なマスの練習', en: 'Controller play and weak-spot practice in the Sheet Music Maker' },
    date: '2026-11-30',
    items: [
      { type: 'improve', ja: '楽譜づくりの練習の範囲を決めやすくしました。ツールの「範囲を変える」に「選択中を練習範囲にする」を足し、譜面でなぞって選んだ範囲をボタン1つで練習の範囲にできます。曲にセクションの目印がある時は、練習の範囲の下の「セクションから選ぶ」で、そのセクションの始まりから次のセクションの手前までを範囲にできます。演奏画面（練習・試験・フリー演奏）を開いている間は、対応している端末で画面が自動で暗くならないようにしました。', en: 'Setting the practice range in the Sheet Music Maker is easier: "Use selection as practice range" under range tools turns the tiles you dragged over into the range in one tap, and songs with section markers have "Pick a section" under the range to cover a section up to the next one. On supported devices the screen stays on while the play screen (practice, test, free play) is open.', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりで、作曲画面の前回の結果の下に試験の履歴（直近5回の日付・ミスの回数・範囲。ノーミスは緑）を出すようにしました。ライブラリでは、試験にノーミスで合格してから1週間以上たち、その後まだ練習も試験もしていない曲に「復習どき」の印を付けます（練習するか、試験をやり直すと消えます）。曲のカードに「練習」ボタンを足し、その曲の保存済みの範囲・ヒントで、すぐ練習を始められるようにしました。', en: 'The Sheet Music Maker now shows your last five test results (date, mistakes and range; no-mistake runs in green) under the last results on the compose screen. In the library, songs you passed with no mistakes a week or more ago and have not practiced or taken a test since get a "Time to review" badge (practicing or retaking the test clears it). Song cards also have a "Practice" button that starts practice right away with the song\'s saved range and hints.', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりの練習モードで、通し終えた後に「もう一周」「ヒントを下げてもう一周」「広げてもう一周」（練習の範囲の終わりを2マス広げる。曲の終わりまで）を選べるようにしました。「自動でもう一周」をオンにすると、通し終えるたびに少し待って次の周を始めます。弾き始める前と周回の合間には「お手本を聞く」で、練習の範囲をテンポの変化・マスの長さ・チェック再生の速さのとおりに1回聞けます（聞いている間は押しても判定しません）。', en: 'Practice mode in the Sheet Music Maker now offers "Again", "Fewer hints, again" and "Extend and again" (adds two tiles to the end of the range, up to the end of the song) when you finish. "Repeat automatically" starts the next round after a short pause. Before you start and between rounds, "Hear the example" plays the range once with its tempo changes, tile lengths and your playback speed (key presses are not judged while it plays).', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりの練習モードに「ヒント」を足しました。ふつう（お手本が全部光る）・うすい（薄く光る）・最初だけ（そのマスの最初の1音だけ薄く光る）・なし（光らない）の4段階で、押すとその場で光り方が変わります。段階は曲ごとに覚えます。「なし」でも練習モードのままなので、間違えてもやり直しにはなりません。「次のマスを予告」をオンにすると、次に弾くマスの音名を下に小さく出します（ヒント「なし」の時は出しません）。', en: 'Practice mode in the Sheet Music Maker now has hint levels: Full (all notes light up), Faint, First note (only the first note of each tile, faintly) and None. Changes apply instantly and are remembered per song; None is still practice mode, so mistakes do not restart the tile. Turn on "Preview next tile" to show the notes of the next tile below (hidden when hints are None).', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりの練習・試験で、間違えた音を押したマスを曲ごとに覚えるようにしました。作曲画面の前回の結果の下に「よく間違えるマス」を回数の多い順に5つまで出し、押すとそのマスへ移ります。「苦手なマスを練習」を押すと、間違えたマスの1つ前から最後のマスの1つ後までを練習の範囲にして、そのまま練習を始めます。練習モードの動き（間違えても進める）は今までと同じで、記録は裏で数えるだけです。克服したら「記録をリセット」で消せます。試験の結果も1回ずつ履歴に残すようにしました（30回まで）。', en: 'Practice and test in the Sheet Music Maker now remember which tiles you missed. Under your last results on the compose screen, "Often missed" lists up to five tiles (tap to jump there), and "Practice weak spots" sets the practice range from just before the first missed tile to just after the last and starts practice. Practice mode itself works as before; misses are only counted in the background. Use "Reset record" once you have mastered them. Each test result is now kept in a history (up to 30).', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりで、コントローラーをつないで弾けるようにしました。ゲームと同じボタン（LT・RT・A・B・X・Y・LB・RB・十字キー・スティック）で、演奏画面（フリー演奏・練習・試験・弾いて録音）では音が鳴り、作曲画面ではそのマスに音を入れたり消したりできます。作曲画面では、メニューボタンで次のマスへ、ビューボタンで再生／停止します。つないだ後、ボタンを1回押すと使えるようになり、マスの表示も自動でコントローラーのボタンに切り替わります。', en: 'You can now connect a controller to the Sheet Music Maker. With the same buttons as in the game (LT, RT, A, B, X, Y, LB, RB, D-pad and sticks), it plays notes on the play screen (free play, practice, test and record) and toggles notes on the compose screen, where Menu moves to the next tile and View plays or stops. Press any button once after connecting; the tiles switch to controller buttons automatically.', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりで、マスにコントローラーのボタンを出せるようにしました。「キー・ボタン設定」の「マスに出すボタン」で「コントローラー」を選ぶと、作曲画面（グリッド・ピアノ・五線譜）・演奏画面・譜面ビューに、ゲームでコントローラー（Xboxの配置）を使った時のボタン（LT・RT・A・B・X・Y・LB・RB・十字キー・スティック）が出ます。譜面ビューでは「コントローラーのボタン」のチェックでも切り替えられ、絵が読めるようマスを一回り大きくします（スマホで「大」を選ぶと1行2マス）。印刷・PDFにもボタンの絵が出ます。', en: 'The Sheet Music Maker can now show controller buttons on the tiles. Under "Keys & Buttons", choose "Controller" for "Buttons shown on tiles" to see the in-game controller buttons (Xbox layout: LT, RT, A, B, X, Y, LB, RB, D-pad and sticks) on the compose screen (grid, piano, staff), the play screen and the sheet view. The sheet view also has a "Controller buttons" checkbox and draws larger tiles so the buttons stay readable (two per row on phones at Large). Printing and PDF show the buttons too.', route: 'tai-score' },
    ],
  },
  {
    version: '2026.11.29.22',
    title: { ja: '創作物管理ツール・エモート所持率管理・デイリーチェックシートを見やすく、星のキャンドル計算機に複数の目標', en: 'Clearer Creation Manager, Emote tracker and Daily Checklist; multiple Star Candle goals' },
    date: '2026-11-29',
    items: [
      { type: 'fix', ja: '幅の狭いスマホ（320px前後）で、精霊同行ツールの上の「所持」の欄、再訪精霊データベースの「ツリーを管理」の行、累計消費コストの季節ごとの小計が画面の横にはみ出していたのを直しました（入りきらない時は次の行へ回します）。', en: 'On narrow phones (about 320px wide), the Owned bar in the Spirit Companion Tool, the “Manage tree” row in the Revisit Spirit Database and the season subtotals in Total Spent no longer run off the side of the screen; they wrap to the next line instead.' },
      { type: 'improve', ja: '各ツールの下のフッターを全ツールで同じ形にそろえました。非公式ファンサイトである旨、作成・ご意見（@Skyzztai・リクエストフォーム・マシュマロ）、参考にしたページ、設定・クレジットへのリンクを同じ順で出します。これまでフッターが無かったフレンド記念日・ふりかえり・ほしいもの計画・コーデ日記・称号一覧・デイリーチェックシートにも付けました。', en: 'Every tool now has the same footer: the unofficial-fan-site note, Created by / feedback (@Skyzztai, Request form, Marshmallow), the reference pages, and a link to Settings & Credits, in the same order. Tools that had no footer (Friend Anniversaries, Recap, Wishlist Plan, Outfit Diary, Titles, Daily Checklist) now have one too.' },
      { type: 'improve', ja: '各ツールの下の「作成・ご意見」と、設定・クレジットの制作欄、プロフィールのリンク一覧に「マシュマロ」（匿名で感想や要望を送れるサービス）へのリンクを足しました。', en: 'Added a link to Marshmallow (an anonymous message box) next to the feedback links at the bottom of each tool, in Credits and in the Profile links.' },
      { type: 'new', ja: 'アイテム所持管理に「巣づくり工房の週替わり」を足しました。工房の品を、常設と週ごと（13週で一巡）に分けて並べ、今が第何週か・次の入れ替わりまでの残り時間を出します。週ごとに所持数と、まだ持っていない品の合計（キャンドル・星のキャンドル・ハート）も出し、品を押すと所持を切り替えられます。第6週の「アルルのオイルランプ」を小さい設置アイテムに足しました。総合メニューと、大きい設置アイテム・小さい設置アイテムのページから開けます。', en: 'Item Tracker: new "Nesting Workshop Rotation" page. It lists workshop props as always-available and by week (13-week cycle), shows which week is on sale now and when it changes, and gives owned counts and the remaining cost per week. Tap a prop to mark it owned. The Arles Oil Lamp (week 6) is now in Small Placeables. Open it from the main menu or the Large/Small Placeable pages.', route: 'item', sub: 'nesting' },
      { type: 'new', ja: 'アイテム所持管理に、お洒落な日々2026の新アイテム4つ（お洒落カーテンヘア・お洒落バタフライクリップ・お洒落ハートのフェイスペイントアクセサリー・お洒落ファーコート）を足しました。「現在開催中のみ」の絞り込みにも出ます。月灯りバニーシューズ（初登場時の名前はお洒落バニーシューズ）も、入手できるお洒落な日々のアイテムに直しました。累計消費コスト・実額には、今年の交換・販売の価格と、お洒落キラメキドレス（74本）・お洒落ダークファシネーターハット（47本）の復刻の価格を入れました。', en: 'Item Tracker: added the four new Days of Style 2026 items (Style Curtained Hair, Style Butterfly Clips, Style Blush Accessory, Style Fluffy Coat). They also appear under "Available now". The Bunny Slippers are now listed under Days of Style, where they are sold. Total Spent now has this year’s prices and the re-release prices of the Style Dazzling Dress (74 candles) and Style Darkness Fascinator (47 candles).', route: 'item' },
      { type: 'improve', ja: '創作物管理ツールの一覧を、メモ・残り日数・消滅日・ジャンル・エリアだけの1行の表示にしました。行を押すと、これまでどおりの編集欄が開きます。一覧は「期限切れ」「あと3日以内」「掲示中」「保留中」に分けて件数を出し、残り日数を大きく、期限切れと期限間近の行には左端に色の帯を付けました。現在の状態には全件数を出し、4つの箱のどれを押してもその状態だけを一覧に表示します。消滅カレンダーは一覧の下へ移しました。補助の文字を少し濃くして読みやすくしています。保存しているデータはそのままです。', en: 'The Creation Manager list now shows one compact row per creation (memo, days left, expiry date, genre, area); tap a row to open the usual editor. Rows are grouped into Expired, Within 3 days, Active and Suspended with counts, days left are larger, and expired or expiring rows have a colored edge. The status card shows the total, and any of its four boxes filters the list to that status. The expiry calendar moved below the list, and secondary text is darker. Your saved data is unchanged.', route: 'share' },
      { type: 'improve', ja: '創作物管理ツールの使い勝手を見直しました。検索・エリア・ジャンルの絞り込みと並び順（期限が近い順・設置日が新しい順・エリア順・メモ順）を一覧の先頭の1か所にまとめ、「◯件表示／全◯件」を出します。消滅カレンダーも一覧のエリアの絞り込みに合わせて表示します。「新しい設置物を追加」は一覧の下に常に出し、押すと追加したカードへ移ってメモ欄が開きます。保留中のものには「保留を解除」（設置日はそのまま）を付けました。今日再設置・保留・保留を解除・削除と一括操作の後には、8秒間「元に戻す」が出ます。編集は自動で保存され、「保存しました」と出ます。保存できなかった時はお知らせします。写真は押すと大きく表示します。', en: 'Creation Manager is easier to use: search, area, genre and sort (soonest expiry, newest, area, memo) are in one place at the top of the list with a "shown / total" count, and the expiry calendar follows the list’s area filter. "Add New Placement" stays at the bottom of the list and jumps to the new card with its memo field open. Suspended items have "Unsuspend" (keeps the placed date). Re-place, suspend, unsuspend, delete and bulk actions show "Undo" for 8 seconds. Edits save automatically with a "Saved" note, and you are told if saving fails. Tap a photo to view it larger.', route: 'share' },
      { type: 'new', ja: '創作物管理ツールに便利な機能を足しました。カードの「複製」で、メモ・ジャンル・エリア・写真を引き継いで今日の設置日で追加できます。直前に直したエリア・ジャンルのまま追加する「前回と同じ（草原・メモリー）で追加」も出ます。現在の状態には「次の消滅: 12/1（火）・あと2日・1件」を出し、押すとその場所へ移ります。消滅カレンダーは、同じ日に2件以上消える日に件数を出します。', en: 'New in Creation Manager: "Duplicate" adds a copy (memo, genre, area, photo) placed today, and "Add with the same …" reuses the area and genre you just edited. The status card shows the next expiry date and count (tap to jump there), and the calendar shows a count on days when two or more expire.', route: 'share' },
      { type: 'improve', ja: 'エモート所持率管理を見やすくしました。全体の達成率に進捗バーと「コンプリートまで あと◯レベル（未所持◯種）」「次の称号まで」を出し、案内人エモートは同じカードの細い1行にしました。絞り込みは「絞り込み」ボタンで開く形にして一覧を上へ寄せ、同じ意味だった「種別」は「入手方法」にまとめました（Xで共有・入手履歴などのボタンは一覧の下へ移しました）。1レベルでも持っているエモートはアイコンをカラーで出し、グリッドには「3/4」のように所持数を出します。「絞り込み結果を全部所持にする」は確認してから実行し、個別の「全部所持」「所持解除」とあわせて8秒間「元に戻す」が出ます。保存しているデータはそのままです。', en: 'The Emote tracker is clearer: a progress bar with "levels to go" and the next title, a slim Guide row, filters folded behind a "Filters" button (Type merged into Source; share and log buttons moved below the list), color icons once you own any level, a "3/4" count on grid tiles, and a confirmation plus 8-second Undo for "mark filtered as owned" and per-emote "Own all"/"Clear". Your saved data is unchanged.', route: 'emote' },
      { type: 'new', ja: 'エモート所持率管理に「積み上げ入力」を足しました（一覧の上のスイッチ。既定はオフ）。オンにすると、まだ持っていないLvを押した時にLv1からそのLvまでをまとめて所持にします（持っているLvを押した時は、これまでどおりそのLvだけを外します）。並び替えに「最近入手した順」、所持状態の絞り込みに「最近入手（3日以内）」を足しました。全体の達成率の下には「達成率の推移」を出し、開くとグラフで見られます（記録が2日分たまると出ます）。グリッドの列数と積み上げ入力の設定は、データ引継ぎでほかの端末にも移るようにしました。', en: 'Emote tracker: a "Fill up" switch above the list (off by default) marks Lv1 up to the level you tap as owned; tapping an owned level still clears just that level. New "Most recently acquired" sort and "Recently acquired (3 days)" filter, and a "Completion trend" graph under your overall rate once there are two days of records. Grid columns and the Fill up setting now move with Data Transfer.', route: 'emote' },
      { type: 'new', ja: 'エモート所持率管理のリスト表示に「ツリーで見る」を付けました。押すと精霊ツリー管理でそのエモートの精霊のツリーが開きます（案内人とデフォルトのエモートには付きません）。表示の切り替えに「エリア別」を足し、エリアごとに件数と、そのエリアのレベルの所持数・達成率を出します。', en: 'Emote tracker: list cards now have "View tree", which opens that spirit in the Spirit Tree Catalog (not shown for Guide or default emotes). A new "By area" view groups emotes by area with each area’s count, owned levels and completion rate.', route: 'emote' },
      { type: 'improve', ja: 'デイリーチェックシートの見出しの下に、今のシートの今日の進み具合（目標を決めていれば「今日の目標 2/3」、無ければ「チェックした行 3/15」）と連続記録を出し、押すとシートへ移るようにしました。シートのタブにも、今日済んだら✓、途中なら「2/3」のように出します。大キャンドルなどの要点のタイルは縦を詰め、ウニ焼きなどの4つのカウントダウンは1段に並べました。リセットまでの残り時間は見出しの1か所だけにし、シートのツールバーには次のリセットの日時を出します。印刷・PDF・画像は「書き出す」にまとめて一段小さくしました。保存しているデータはそのままです。', en: 'Daily Checklist: under the title you now see today’s progress for the current sheet ("Today’s goals 2/3", or "Rows checked 3/15" without goals) and your streak; tap it to jump to the sheet. Sheet tabs show ✓ when done today or "2/3" in between. The info tiles are more compact, the four countdowns sit on one line, the time left to reset appears only under the title (the toolbar shows the reset date), and Print / PDF / Image are grouped under a smaller "Export". Your saved data is unchanged.', route: 'daily-check' },
      { type: 'new', ja: 'デイリーチェックシートのタブの下に「済んだ行を隠す」を足しました。オンにすると全部チェックした行（見出しごと済んだ時は見出しも）を隠して、「2行 済み（表示中 13行）」と［全部出す］を出します。チェックしてから少しおいて隠れるので、押し間違えても戻せます（数の入力中は隠れません）。目標をまだ決めていない時は、ツールバーに「目標を決めると、ここに進み具合が出ます［目標を決める］」を出します。「書き出す」には「今日の記録を画像に」を足し、今日チェックした状態のシートを画像で保存・共有できるようにしました（これまでの空欄のシートの画像は「空欄のシートを画像に」）。', en: 'Daily Checklist: "Hide finished rows" under the tabs hides fully checked rows (and finished headings) and shows "2 done (13 shown)" with Show all; rows hide a moment after you check them, and never while you type a count. Sheets without goals show a one-line prompt to set them. "Export" now has "Today’s log as image" for the checked sheet, alongside "Blank sheet as image".', route: 'daily-check' },
      { type: 'fix', ja: 'デイリーチェックシートの「画像で保存・共有」と「PDFで保存」が、新しいブラウザでは「作れませんでした」になって失敗していたのを直しました（紙面の色の書き方を、画像にする部品が読める形にしました。見た目は変わりません）。', en: 'Daily Checklist: fixed "Save as image" and "Save as PDF" failing in newer browsers (a color format the image tool could not read; the look is unchanged).', route: 'daily-check' },
      { type: 'improve', ja: 'デイリーチェックシートのおみくじ帳の見出しに「通算61日・大吉15回（25%）・今月28日」のような集計を出し、開くと先頭に今日の運勢が出るようにしました。過去の月は、開いた時に初めて読み込むので軽くなりました。今日のおみくじのラッキーエモートを押すとエモート所持率管理が開きます。週替わりビンゴの見出しには「入れ替わりまで あと◯日」も出します。', en: 'Daily Checklist: the fortune log header now shows totals (days, great blessings and their share, days this month) and today’s fortune at the top; past months load only when opened. Tap the lucky emote to open the Emote tracker, and the weekly bingo header shows the time until the next card.', route: 'daily-check' },
      { type: 'improve', ja: 'ノマキャン計算機の「一日のペースから反映」と「今日の分を集め終わった」を押した時に、「所持通貨 130本 ＋ 今日のペース 15本 ＝ 145本にしました」のような内訳を出すようにし、2つの使い分けの説明を1行足しました。獲得履歴とクエスト記録の注記に、新しい順に50件（50日分）まで残ることを書きました。', en: 'Candle Calculator: "Fill from Daily Pace" and "Finished today’s collection" now show a breakdown when pressed, with a one-line note on when to use each. The history and quest log notes say that the newest 50 entries are kept.', route: 'tai-nomacan' },
      { type: 'improve', ja: '星のキャンドル計算機の赤闇の予測で、実際に獲得した本数（0.5本刻み・最高報酬まで）を選んでから「獲得済み」を付けられるようにしました。外す時と履歴の「取り消す」は、記録した本数で戻します。目標日の候補に「再訪精霊の来訪終了日」を足し、羽の「＋◯本を加算」を押した時は「羽40枚分 ＋10本 → 今 50本」のように内訳を出します。', en: 'Star Candle Calculator: pick the amount you actually got (0.5 steps up to the maximum) before checking a Red Shard as collected; unchecking and Undo use the recorded amount. Target date shortcuts now include the traveling spirit’s departure, and adding feathers shows a breakdown.', route: 'star-candle' },
      { type: 'improve', ja: 'ノマキャン計算機の1日の集めペースを0.5本刻みにしました（スライダー・目標ごとのペース・「実際のペースを当てはめる」）。目標日に必要なペースを反映するボタンは、0.5本刻みで切り上げ、「今のペースだと達成は◯日頃」でも目標日に間に合う値にします。これまでの整数のペースはそのまま使えます。', en: 'The Nomacan Calculator daily pace now moves in 0.5 steps (slider, per-goal pace and “use my actual pace”). The “apply required pace” button rounds up to the next 0.5 so the estimate also lands on time. Existing whole-number paces carry over as they are.', route: 'tai-nomacan' },
      { type: 'new', ja: '星のキャンドル計算機で目標を複数持てるようにしました。目標カードの先頭の「目標:」のバーから、切り替え・追加・名前の変更・複製・並べ替え・削除ができ、目標ごとに「残り◯本・◯%・今の週ペースであと約◯週」が出ます。目標ごとに持つのは目標本数と目標日だけで、所持本数・羽・獲得履歴・赤闇のチェック・称号は共通です。今の目標はそのまま1つ目の目標になります。精霊ツリー管理から残りの本数を受け取った時は、今の目標を書き換えずに「精霊ツリーの残り」という目標に入れます。', en: 'The Star Candle Calculator can now keep several goals. Use the “Goal:” bar at the top of the goal card to switch, add, rename, duplicate, reorder or delete them; each shows what is left, the percentage and about how many weeks at your weekly pace. Each goal keeps only its target and date — your candles, feathers, history, shard checks and titles are shared. Your current goal becomes the first one. Amounts sent from the Spirit Tree tracker now go into a separate “Spirit trees left” goal instead of replacing your goal.', route: 'star-candle' },
      { type: 'improve', ja: 'ノマキャン計算機と星のキャンドル計算機のページの先頭に、「目標まで あと180本・今のペースで約24日（12月23日ごろ）」のような1行の要約を出しました。星のキャンドル計算機では「赤闇を全部取ると◯月◯日ごろ」も並べます。押すと結果のカードへ移ります。', en: 'The Nomacan and Star Candle calculators now show a one-line summary at the top, such as “180 to go · about 24 days at this pace (around Dec 23)”; the Star Candle one adds the date if you collect every shard. Tap it to jump to the result card.', route: 'tai-nomacan' },
    ],
  },
  {
    version: '2026.11.25',
    title: { ja: '聖なる星の日々の開催期間を追加', en: 'Added Days of Feast dates' },
    date: '2026-11-25',
    items: [
      { type: 'improve', ja: 'ダッシュボードとお知らせに、聖なる星の日々（12/18 17:00〜2027/1/8 16:59）を追加しました。期間中はアイテム検索の「現在開催中」にも入ります。', en: 'Added Days of Feast (Dec 18 – Jan 8, JST) to the dashboard and notices. During the event it is also included in "Currently running" in item search.' },
    ],
  },
  {
    version: '2026.11.24.2',
    title: { ja: '精霊同行ツールの入手をアイテム所持管理・精霊ツリー管理と連動、アイテム所持管理で下からでも一覧へ戻れるように', en: 'Spirit Companion syncs with Item Tracker and Spirit Tree Catalog; go back to the list without scrolling up' },
    date: '2026-11-24',
    items: [
      { type: 'new', ja: '精霊同行ツールで「入手」にしたアイテムが、アイテム所持管理（楽譜を含む）・エモート所持率管理・精霊ツリー管理のツリーにも反映されるようにしました。逆に、精霊ツリー管理で解放・解除したノードや、アイテム所持管理で所持にした遥かなる真珠の季節のアイテムも、精霊同行ツールの「入手」に反映されます。これまでに付けていた入手の印は、どちらか一方にしか無いものも消さずに両方へそろえます。', en: 'Items you mark as obtained in the Spirit Companion Tool now also count in the Item Tracker (including music sheets), Emote tracker and Spirit Tree Catalog. Nodes unlocked or locked in the Spirit Tree Catalog, and Season of Pearl items owned in the Item Tracker, show up in the Companion Tool too. Marks you already had on only one side are kept and copied to the other.', route: 'companion' },
      { type: 'improve', ja: 'アイテム所持管理のカテゴリ・楽譜・全アイテム・累計消費コストの画面で、上端の「← カテゴリ一覧へ戻る」がスクロールで見えなくなると、画面の左下（メニューの上）に同じボタンが浮かんで出るようにしました。上まで戻さずに一覧へ戻れます。', en: 'Item Tracker: once the "← Back to Category List" link at the top scrolls out of view (categories, music sheets, all items, cost), the same button floats at the bottom left above the menu, so you can go back without scrolling up.', route: 'item' },
    ],
  },
  {
    version: '2026.11.22.8',
    title: { ja: 'デイリーチェックシートを正式公開・毎日の自動バックアップ、ノマキャン計算機プロを見直し（デイリーリセットを安全に・自動最適化を元に戻せる・所要時間の倍率・通常版の目標・ルートの実測をエリアへ）', en: 'Daily Checklist is official, daily automatic backups; Candle Calculator Pro refresh (safer daily reset, undo for auto-optimize, time multiplier, Candle Calculator goal, split times to areas)' },
    date: '2026-11-22',
    items: [
      { type: 'new', ja: 'デイリーチェックシートの今日のおみくじの下に「おみくじ帳」を足しました。今まで引いたおみくじを月ごとに、日付・運勢・ラッキーエリア・色で並べ、日付を押すとその日のひとことが読めます。画面の下には「1年前の今日」として、ちょうど1年前の同じ日のコーデ日記（写真と着ていたアイテム）とフォト日記（写真・ひとこと・一緒にいたフレンド）を出します（記録がある日だけ）。', en: 'Daily Checklist: a "Fortune log" under today\'s fortune lists past fortunes by month (date, fortune, lucky area and color; tap a day for its message). "One year ago today" shows your Outfit Diary (photo and items) and Photo diary (photo, note and friends) from the same date last year, when there are any.', route: 'daily-check' },
      { type: 'new', ja: 'ほしいもの計画で、キャンドルが足りない一番上のアイテムに「ノマキャン計算機プロで到達日を見る」を付けました。押すとノマキャン計算機プロが開き、キャンドル管理の先頭に「『◯◯』まであと28本（合計68本）」と、今の選択で毎日集めた時の到達予定日が出ます（60日以内に届かない時はそう出ます）。', en: 'Wishlist Plan: the first item you still need candles for has "See the date in Candle Calculator Pro". It opens the Pro calculator with how many more candles you need and the expected date if you refine your current selection every day.', route: 'wish-plan' },
      { type: 'new', ja: 'コーデ日記の写真を、星紡ぎカードのカスタム欄の画像に使えるようにしました（日記の「星紡ぎカードで使う」）。写真はコピーせずに日記の写真を読むので、カードの保存容量を使いません。日記で写真を消すと、カードからも画像が外れます。', en: 'Outfit Diary photos can now be used as the custom section image on your Star Card ("Use on Star Card"). The photo is read from the diary rather than copied, so it takes no space in the card; deleting it in the diary removes it from the card.', route: 'coord-diary' },
      { type: 'new', ja: '精霊ツリー管理の達成率を日ごとに記録し、星紡ぎカードの「入手グラフ」に「精霊ツリーの達成率の推移」を足しました（編集画面でオンにすると出ます）。記録は、精霊ツリー管理を開いたり解放を変えたりした日の分からたまります。', en: 'Spirit Tree Catalog completion is now recorded per day, and the Star Card graphs have a new "Spirit Tree Completion Trend" (turn it on in the editor). Records start from the days you open or update the catalog.', route: 'tai-card' },
      { type: 'new', ja: '1日1回、アプリを開いた時に、全部のツールの記録をこの端末の中へ自動で保存するようにしました（新しい順に3件まで）。あわせて、アイテムと精霊ツリーの日ごとの達成率の記録も「データ引継ぎ」で移るようにしました（機種変更でもグラフが途切れません）。記録がおかしくなった時は、「データ引継ぎ」の「自動バックアップ」から、その時点に戻せます。戻す直前の状態も1件残るので、戻したことを取り消せます。表示設定の「毎日の自動バックアップ」でオフにできます。写真と、ほかの端末への引継ぎは対象外です（これまでどおり「データ引継ぎ」で書き出してください）。', en: 'Once a day when you open the app, all tool records are now saved inside this device (the latest 3). If something goes wrong, restore an earlier state from "Automatic backups" in Data Transfer; the state just before restoring is kept too, so you can undo it. Daily completion records for items and spirit trees now move with Data Transfer too, so your graphs continue on a new device. Turn it off with "Daily automatic backup" in Display Settings. Photos are not included, and moving to another device still uses Data Transfer.', route: 'data-transfer' },
      { type: 'improve', ja: 'デイリーチェックシートのテストを終え、正式なツールにしました。関連ツールの一覧では「テスト中のツール」から外れ、ほかのツールと並びます。ホーム画面に追加したアプリのアイコンを長押しすると、「デイリーチェックシート」「ノマキャン計算機プロ」「精霊ツリー管理」をすぐ開けます（対応している端末のみ）。', en: 'The Daily Checklist is now a regular tool and is listed with the others instead of under "Tools in testing". Long-press the installed app icon to jump straight to the Daily Checklist, Candle Calculator Pro or Spirit Tree Catalog (on supported devices).', route: 'daily-check' },
      { type: 'fix', ja: 'ノマキャン計算機プロの「デイリーリセット」を同じ日に2回押すと、2回目が火種0として計算され、繰越が0%に戻ってしまう問題を直しました。押した日を記録し、その日のうちはボタンが「本日分は精算済みです」になって押せなくなります。前回のリセットのあとに選んだ分が残ったまま日付が変わっていると、「今日の精錬状況」の先頭に「前回の精算（11月20日）のあとに選んだ分が、まだ精算されていません」と出し、そこから精算できます。何日空いていても精算するのは1日分です。', en: 'Candle Calculator Pro: pressing Daily Reset twice on the same day counted the second press as 0 light and reset your carry-over to 0%. The reset day is now recorded and the button reads "Today\'s reset is done" until the next Sky day. If spots picked after your last reset are still there on a later day, a notice at the top of "Today\'s Refining Status" lets you settle them (one day only, however many days have passed).', route: 'tai-nomacan-pro' },
      { type: 'improve', ja: 'ノマキャン計算機プロの「高効率エリアを自動選択」は今の選択を全部外して選び直すため、実行後のお知らせに「元に戻す」を付けました。押すと、自分で選んでいたエリア・スポットの選択が実行前に戻ります（所要時間などの編集はそのままです）。', en: 'Candle Calculator Pro: auto-select clears your current picks before choosing again, so its message now has an Undo button that brings back your previous selection (edited times stay as they are).', route: 'tai-nomacan-pro' },
      { type: 'improve', ja: 'ノマキャン計算機プロの「各窓の表示・非表示設定」で、所要時間の倍率（慣れ具合）を×0.8〜×2.0から選べるようにしました（既定は×1.7）。変えると、一度も直していないエリアの時間だけが掛け直されます。手で直した時間や、ストップウォッチ・ルートで測った時間はそのままです。', en: 'Candle Calculator Pro: choose a time multiplier (×0.8–×2.0, default ×1.7) under "Show/Hide Each Panel". Only times you have never changed are recalculated; edited and measured times stay as they are.', route: 'tai-nomacan-pro' },
      { type: 'new', ja: 'ノマキャン計算機プロのキャンドル管理に、ノマキャン計算機で選んでいる目標を「目標（あと400本・12月31日まで）」のように出し、押すとノマキャン計算機を開くようにしました。目標の作成・変更はノマキャン計算機で行います（プロからは変更しません）。', en: 'Candle Calculator Pro: Candle Management now shows your active Candle Calculator goal (e.g. "Goal (400 left · by 12/31)"); tap it to open the Candle Calculator, where goals are created and edited.', route: 'tai-nomacan-pro' },
      { type: 'new', ja: 'ノマキャン計算機プロのマイルートで、各スポットの「記録」から求めた区間タイムを、サブエリアの所要時間に反映できるようにしました（ルートを開いて「実測をエリアの所要時間に反映」）。反映の前に、置き換えるサブエリアと「1分42秒 → 1分35秒」のような新旧の時間を一覧で確かめられます。戻す時は実測ストップウォッチの「目安の時間に戻す」か、エリアの編集から直せます。', en: 'Candle Calculator Pro: in My Routes, "Use split times as area times" turns your splits into sub-area times, after showing each sub-area with its old and new time. Undo with "Restore the preset time" in the stopwatch or by editing the area.', route: 'tai-nomacan-pro' },
    ],
  },
  {
    version: '2026.11.21.3',
    title: { ja: '精霊ツリー管理を見直し（集計を1枚に・残りを計算機の目標に・開催中の再訪へすぐ移動・一括操作を元に戻せるように）', en: 'Spirit Tree Tracker refresh (one summary card, send what is left to the calculators, jump to visiting spirits, undo for tree actions)' },
    date: '2026-11-21',
    items: [
      { type: 'new', ja: '精霊ツリー管理の達成率・解放済みノード・コンプリート済みの精霊・全ツリーを100%にするまでの残り（キャンドル・ハート・星のキャンドル・季節キャンドル・季節ハート・課金額）を、絞り込みの下の1枚にまとめました。残りの下のボタンから、キャンドルの本数をノマキャン計算機へ、星のキャンドルの本数を星キャン計算機へ渡せます。計算機では「目標にしますか？」と聞かれ、「目標にする」を押した時だけ入ります（ノマキャン計算機は目標「精霊ツリーの残り」を作るので、今の目標はそのまま残ります）。', en: 'Spirit Tree Tracker: completion, unlocked nodes, completed spirits and everything left to finish all trees (candles, hearts, ascended candles, season candles and hearts, paid) are now in one card under the filters. Buttons below send the candles left to the Candle Calculator and the ascended candles left to the Star Candle Calculator, which ask before setting it as a goal (the Candle Calculator adds a separate goal "Spirit trees left", so your current goal stays).', route: 'spirit-catalog' },
      { type: 'new', ja: '精霊ツリー管理の上に、今来ている旅の精霊・精霊団のうちツリーが残っている精霊を「残り11ノード / あとキャンドル195本」のように並べ、押すとその精霊のツリーを開くようにしました。', en: 'Spirit Tree Tracker: spirits visiting now whose trees are not finished are listed at the top (e.g. "11 nodes / 195 candles left"); tap one to open its tree.', route: 'spirit-catalog' },
      { type: 'improve', ja: '精霊ツリー管理の並び替えに「残りノードが少ない順」（コンプリート済みは最後）と「残りキャンドルが多い順」を足しました。エリア別・シーズン別の見出しには「0 / 61 ノード解放済み ・ 残りキャンドル659本」のように、そのまとまりの進み具合を出します。コスト表示の「テスト機能」の印は外しました。', en: 'Spirit Tree Tracker: new sorts "Fewest nodes left" (completed trees last) and "Most candles left". Area and season headings now show progress such as "0 / 61 nodes unlocked · 659 candles left". The "Experimental" tag on Cost Display was removed.', route: 'spirit-catalog' },
      { type: 'improve', ja: '精霊ツリー管理の一覧から、絞り込んだ精霊やエリア・シーズンごとにまとめて解放済みにする「追いつき」のボタンを外しました。押し間違えると何十体分のツリーと所持キャンドルがまとめて変わってしまうためです。精霊の詳細の「このツリーを全部解放」「クエストを一括完了」「ハートを一括獲得」「ツリーをリセット」は残し、実行後に出る「元に戻す」を押すと、ツリーの解放状況・所持キャンドルとハート・アイテムやエモートの所持が操作の前に戻るようにしました（詳細を閉じるか、ほかのノードを押すまで有効です）。', en: 'Spirit Tree Tracker: removed the "catch up" buttons that marked every filtered spirit, area or season as complete at once, since a mis-tap could change dozens of trees and your candles together. The per-spirit actions (unlock the whole tree, complete quests, obtain hearts, reset the tree) remain, and now show an Undo button that restores the tree, your candles and hearts, and linked item and emote ownership (available until you close the spirit or tap another node).', route: 'spirit-catalog' },
    ],
  },
  {
    version: '2026.11.20.8',
    title: { ja: '楽譜づくりの作曲機能を見直し（範囲を変える・セクション・弾いて録音・読み込みの確認・和音など）', en: 'Sheet Music Maker composing overhaul (transform ranges, sections, record by playing, import review, chords and more)' },
    date: '2026-11-20',
    items: [
      { type: 'improve', ja: '楽譜づくりの作曲画面に「和音」の欄を足しました。ドからシまでの7つから一番下の音を選ぶと、1つ飛ばしに3つ重ねた和音（ド→ドミソ）を今のマスに入れます（もう一度押すと外れます）。作曲ツールの「範囲を変える」で、範囲のマスの長さをまとめて2倍・半分にできます（¼〜4拍に収まらない時は変えません）。BPMの横の「再生の速さ」（×0.5〜×1.5）で、曲のBPMを変えずに確かめる再生だけを遅く・速くできます（練習・試験には効きません）。マスの番号で移動する欄は、タイル・縦列の切り替えと同じ行に移しました。', en: 'Sheet Music Maker: a new Chord row adds a triad on the chosen lowest note (Do → Do-Mi-Sol) to the current tile, tapping again removes it. "Transform range" can double or halve tile lengths (only when every tile stays within ¼–4 beats). "Playback speed" next to BPM (×0.5–×1.5) changes check playback only, without changing the song BPM (not used in practice or tests). The tile-number jump box moved next to the Tile/Column switch.', route: 'tai-score' },
      { type: 'improve', ja: '楽譜づくりの「音声・動画から作る」「MIDIから作る」「楽譜画像から作る」で、解析が終わってもすぐには曲を作らず、音の数・マス数・BPM・長さと「試しに再生」を出すようにしました。「この内容で曲を作る」を押した時だけ曲になります。音声・動画はファイルを選び直さずに、調や感度を変えてもう一度解析できます。MIDIは12の調を比べて、半音を寄せずに置ける音がいちばん多い調をおすすめとして選びます（例:「おすすめの調: D（そのまま置ける音 100%）」）。調は選び直せて、これまでどおりCにもできます。', en: 'Sheet Music Maker: audio/video, MIDI and sheet-image imports now show the notes, tiles, BPM and length with a Preview before creating anything; only "Create this song" makes the song. Audio can be analyzed again with a different key or sensitivity without choosing the file again. MIDI compares all 12 keys and recommends the one where the most notes fit without semitone snapping (e.g. "Recommended key: D (100%)"); you can still pick any key, including C.', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりで、弾いたフレーズをそのまま楽譜にできるようにしました。作曲画面の上の赤い丸のボタンで「弾いて録音」を開き、新しい曲として作るか、今の曲の末尾に追記するかを選んで録音します。メトロノームがオンなら4拍のカウントインのあと拍を鳴らし続けます。止めると音の数・マス数・BPM・長さが出て、「試しに再生」で確かめてから「作る」を押した時だけ保存されます（録り直し・破棄では何も変わりません。追記は「元に戻す」1回で取り消せます）。フリー演奏の「録音して曲にする」からも新しい曲を作れます。', en: 'Sheet Music Maker: turn what you play into sheet music. Open "Record by playing" with the red dot at the top of the editor, choose a new song or adding to the end of this one, and play. With the metronome on, a 4-beat count-in plays and the beat keeps going. After stopping you see the notes, tiles, BPM and length, can preview, and only "Create" saves (Retry and Discard change nothing; adding to a song undoes in one step). You can also record a new song from Free Play.', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりで、長い曲の中の場所に「Aメロ」「サビ」のような目印を付けられるようにしました（作曲ツールの「セクション」。1曲に50個まで）。目印は譜面の上にチップで並び、押すとそこへ移動します。マスを足したり消したりしても目印は一緒に動き、譜面ビューにも名前が出ます。譜面の上の欄にマスの番号を入れて移動することもできます。作曲画面に「今の位置 / 曲全体」の演奏時間を出し、作曲ツールから空のマスを1〜100個まとめて足せるようにしました。目印は自分の作業用なので、共有コードや書き出したファイルには入りません。', en: 'Sheet Music Maker: mark places in long songs like "Verse" or "Chorus" (Sections in the compose tools, up to 50 per song). Markers appear as chips above the sheet that jump to them, move with the tiles when you add or delete tiles, and show in the sheet view. You can also type a tile number to jump to it. The editor now shows the time at the current tile and the total, and you can add 1–100 empty tiles at once. Markers are for your own work and are not included in share codes or exported files.', route: 'tai-score' },
      { type: 'new', ja: '楽譜づくりの作曲ツール（金づちのボタン）に「範囲を変える」を足しました。選んだ範囲の音の位置を±1・±7（1オクターブ）ずらす、並びを逆にする、上下を反転する、2〜16回繰り返して貼る、ができます。15音の外に出る音は「折り返す・消す・ずらさない」から選べます。貼り付けは「挿入」と「上書き」を切り替えられます。どの操作も「元に戻す」1回で戻ります。あわせて、曲全体のBPM・調・楽器の変更も「元に戻す」で戻せるようにし、範囲を選んでいる時のテンポ変化は範囲の先頭のマスに付くと表示するようにしました。', en: 'Sheet Music Maker: new "Transform range" in the compose tools (hammer button). Shift the notes in a range by ±1 or ±7 (an octave), reverse the order, flip upside down, or repeat-paste 2–16 times. Choose whether out-of-range notes wrap, are removed, or block the shift. Paste can now insert or overwrite. Every operation undoes in one step. Changes to the song\'s BPM, key and instrument can now be undone too, and a tempo change with a range selected is shown to apply from the first tile of the range.', route: 'tai-score' },
      { type: 'improve', ja: '楽譜づくりで楽譜を読み込む時、音と音の間隔をマスの長さで表すようにしました（MIDI・音声や動画・楽譜画像・Sky Studioのファイル）。これまでは音の間を空のマスで埋めていたため、4分音符が続く曲でも1拍に何マスも使っていました。MIDIは4分音符を1拍にして元のテンポのまま読み込みます（例: 60マス→12マス）。音声・楽譜画像・Sky Studioのファイルは、いちばんよく出る音の間隔を1拍にして、各音を¼拍の位置にそろえます（200音の演奏で2,001マス→200マス）。音声から作る時、元の曲より遅く再生されることがあった問題もこれで直りました。前の作り方にしたい時は、読み込みの画面のチェックを外してください。', en: 'Sheet Music Maker: imports (MIDI, audio/video, sheet images, Sky Studio files) now use tile lengths for the gaps between notes instead of filling them with empty tiles. MIDI keeps its tempo with a quarter note as one beat (e.g. 60 tiles → 12); audio, images and Sky Studio files use the most common gap as one beat and align notes to quarter beats (a 200-note performance: 2,001 tiles → 200). This also fixes audio imports sometimes playing slower than the original. Uncheck the option in the import screen to use the old layout.', route: 'tai-score' },
      { type: 'improve', ja: '楽譜づくりの作曲画面で、譜面のマスをなぞって範囲を選べるようにしました。スマホではマスを少し長押ししてから指を動かします（そのまま動かすと今までどおりスクロールします）。パソコンではマウスを押したまま別のマスへ動かします。譜面の端までなぞると、その先へ自動でスクロールします。選んだ範囲は、そのままコピー・音を消す・削除・長さの変更に使えます。', en: 'Sheet Music Maker: drag across tiles to select a range. On phones, press and hold a tile briefly, then drag (a plain swipe still scrolls). With a mouse, press and drag to another tile. The sheet scrolls automatically when you reach its edge. Use the selection to copy, clear, delete or change the length.', route: 'tai-score' },
    ],
  },
  {
    version: '2026.11.18.3',
    title: { ja: '楽譜づくりでマスごとの長さを決められるように、作曲を書きやすく、創作物の期限のお知らせ', en: 'Per-tile length and easier composing in Sheet Music Maker, notices for expiring creations' },
    date: '2026-11-18',
    items: [
      { type: 'new', ja: '楽譜づくりで、マスごとの長さを決められるようにしました。音のボタンの上の「長さ」で ¼・½・¾・1・1½・2・3・4拍から選びます（1が今までどおりの長さ）。範囲を選んでいれば、その全部のマスにまとめて付けられます（パソコンでは [ と ] でも変えられます）。最後のマスで「次へ」を押して足したマスは、前のマスの長さを引き継ぎます。再生・譜面ビュー・演奏時間の計算・共有コードに反映され、Sky Music Nightly形式の書き出し・読み込みでも長さが残ります。', en: 'Sheet Music Maker: set each tile\'s length (¼, ½, ¾, 1, 1½, 2, 3 or 4 beats; 1 is the usual length) from "Length" above the note buttons. Applies to a whole selected range at once (keyboard: [ and ]). New tiles added with "Next" keep the previous tile\'s length. Playback, the sheet view, the play time, share codes and Sky Music Nightly export/import all respect it.', route: 'tai-score' },
      { type: 'improve', ja: '楽譜づくりの作曲画面を書きやすくしました。音のボタンの下に操作バーを置き、スマホでも前後のマスへの移動・元に戻す・やり直す・コピー・貼り付け・マスの挿入・音を消す・削除ができます。「入れたら次へ」をオンにすると、音を入れるたびに次のマスへ進みます（同時に押した音は同じマスの和音になります）。最後のマスで「次へ」を押すと新しいマスが足されます。「範囲」を押してから譜面のマスを押すと、そこまでをまとめて選べます（パソコンではShift＋クリックかShift＋←→）。パソコンでは、スペースで再生・停止、Enterで次へ、Ctrl+Z・Ctrl+Yで元に戻す・やり直す、Ctrl+C・Ctrl+Vでコピー・貼り付け、Backspaceで音を消す、Shift+Deleteでマスを削除できます。長い曲でも音を押した時に引っかからないようにし、譜面のマスの大きさがそろわない問題も直しました。', en: 'Sheet Music Maker: easier composing. A toolbar under the note buttons now works on phones too (previous/next, undo/redo, copy/paste, insert, clear, delete). Turn on "Auto-advance" to move to the next tile after each note (notes pressed together form a chord), and "Next" on the last tile adds a new one. Use "Range" (or Shift+click / Shift+←→) to select several tiles. Keyboard: Space play/stop, Enter next, Ctrl+Z/Y undo/redo, Ctrl+C/V copy/paste, Backspace clear, Shift+Delete delete. Entering notes is now smooth in long songs, and tile sizes in the sheet are consistent.', route: 'tai-score' },
      { type: 'improve', ja: '創作物管理ツールで消えるまで3日以内になった創作物を、画面下の「お知らせ」で知らせるようにしました（一時停止中のものは除きます）。いちばん早く消える創作物の名前と日にちが出て、「創作物管理ツール」を押すと期限間近の創作物だけを選んだ状態で開くので、そのまま一括で置き直せます。最終日にはもう一度お知らせします。', en: 'Creation Manager: creations within 3 days of disappearing now show up in Notices (paused ones excluded). Opening it from the notice selects just the expiring creations so you can re-place them in one go. You get another reminder on the last day.', route: 'share' },
    ],
  },
  {
    version: '2026.11.17.4',
    title: { ja: '楽譜づくりに譜面ビュー（印刷・PDF保存つき）、複数の楽器のMIDIの読み込み、ロイヤリティクラブのポイントの合計', en: 'Sheet view and multi-instrument MIDI in Sheet Music Maker, Loyalty Club points totalled' },
    date: '2026-11-17',
    items: [
      { type: 'new', ja: '楽譜づくりに「譜面を見る」を足しました。曲の全部のマスを、編集の道具なしで画面いっぱいに並べて見られます（4マスごとに番号）。マスの大きさは小・中・大、空のマスを「休み×3」のように詰めることもできます。選んだマスから再生でき、「このマスを編集」でそのマスの編集へ移れます。「印刷・PDF」で白地の譜面を印刷でき、印刷の画面で「PDFに保存」を選べばPDFにもなります（1行のマス数は大きさの設定で16・12・8マス）。ライブラリの曲と、作成画面の上のボタンから開きます。', en: 'Sheet Music Maker: new "View sheet" shows every frame of a song across the whole screen without the editing tools (numbered every 4 frames). Choose S/M/L frame size, collapse empty frames into "Rest ×3", play from the selected frame, jump to "Edit this frame", and print it or save it as a PDF ("Print / PDF"; 16, 12 or 8 frames per row by size). Open it from a song in the library or the button at the top of the editor.', route: 'tai-score' },
      { type: 'improve', ja: '累計消費コスト・実額で、ロイヤリティクラブ（ウェブショップ）のアイテムに使ったポイントと、残りを集めるのに要るポイントを合計するようにしました（4アイテムで計230ポイント）。これまでは「対象外」として数えていませんでした。通貨の絞り込みにも「ロイヤリティクラブのポイント」を足しています。', en: 'Total Spent & Real Money now totals the Loyalty Club (web shop) points you have used and the points still needed (230 points across four items). They were previously shown as N/A. A "Loyalty Club points" currency filter was added too.', route: 'item', sub: 'cost' },
      { type: 'improve', ja: '楽譜づくりの「MIDIから作る」で、ピアノ・ギター・ストリングス・ベースのように複数の楽器が入ったMIDIは、使うパートを選べるようにしました（ベースなどの低音は最初は外れています）。最初の音の前の無音を詰め、曲名には楽器名ではなくファイル名を使います。端末によって.midファイルが選べなかった問題も直しました。', en: 'Sheet Music Maker: when a MIDI file contains several instruments (piano, guitar, strings, bass…), you can now choose which parts to use (low parts like bass start unchecked). Leading silence is trimmed, the song is named after the file instead of an instrument, and .mid files that some devices would not let you pick can now be selected.', route: 'tai-score' },
    ],
  },
  {
    version: '2026.11.16',
    title: { ja: 'ほしいもの計画で、精霊のツリーから選べるように', en: 'Wishlist Plan: pick from a spirit tree' },
    date: '2026-11-16',
    items: [
      { type: 'new', ja: 'ほしいもの計画に「精霊のツリーから選ぶ」を足しました。再訪・精霊団の精霊のツリーで欲しいアイテムを押すと、そこまでの通り道にある祝福（魔法）やハートなども合わせて、あと何本・いつ頃かを計算します。欲しいものに入れてあるアイテムの行にも「通り道も計算する」ボタンが出ます。解放は今までどおり精霊ツリー管理で行い、解放した分は計画から自動で外れます。', en: 'Wishlist Plan: “Pick from a spirit tree” lets you tap the items you want on a returning spirit’s tree and counts the blessings and hearts on the way there, too.', route: 'wish-plan' },
    ],
  },
  {
    version: '2026.11.15.3',
    title: { ja: '楽譜づくりのライブラリを見やすく、舞い踊る表現者の再訪、デイリーの項目を選べるように', en: 'Sheet Music Maker library, Dancing Performer visit, pick your Daily items' },
    date: '2026-11-15',
    items: [
      { type: 'improve', ja: 'ダッシュボードの「デイリー」に出す項目を選べるようにしました。「表示を編集」のデイリーの下で、闇の破片（今日・翌日）・大キャンドル・クエスト・シーズンキャンドル・ウニ焼き・パン焼き・亀闇を1つずつ出す・隠すにできます。', en: 'Dashboard: choose which items appear under Daily (shards, Grand Candle, Quest & Season Candle, Geyser, Bread Baking, Turtle Darkness) from “Customize”.' },
      { type: 'improve', ja: '11/26 17:00〜12/3 16:59 に特別に再訪する「舞い踊る表現者」を、再訪精霊データベースとお知らせに載せました。来訪中は、アイテム所持管理の「現在開催中」の絞り込みにヘアスタイル・マスク・ケープが入ります。', en: 'Dancing Performer returns for a special visit from Nov 26 to Dec 3 (JST). It’s now in the Returning Spirits database and Notices, and its hair, mask and cape appear under “Happening now” in the Item Tracker during the visit.', route: 'tai-revisit' },
      { type: 'improve', ja: '楽譜づくりの最初の画面を整理しました。上の案内を低くして曲の一覧がすぐ見えるようにし、「音声・動画から作る」「楽譜画像から作る」「MIDIから作る」を折りたたみの外へ出しました。曲のカードには調・楽器と前回の練習・試験の結果が出て、カードのどこを押しても開けます。削除は右上の小さなボタンに移しました（保存済みの曲はそのままです）。', en: 'Sheet Music Maker: a tidier library screen. Songs appear sooner, the audio/video, sheet image and MIDI importers are always visible, and song cards show key, instrument and your last practice/test results. Tap anywhere on a card to open it.', route: 'tai-score' },
    ],
  },
  {
    version: '2026.11.14.2',
    title: { ja: '手持ちアイテムをURLで共有、思慮深き座長の再訪予想', en: 'Share your closet as a link, Thoughtful Director visit' },
    date: '2026-11-14',
    items: [
      { type: 'improve', ja: '11/19 17:00〜11/23 16:59 に再訪すると予想されている「思慮深き座長」を、再訪精霊データベースとお知らせに載せました。来訪中は、アイテム所持管理の「現在開催中」の絞り込みにマスク・石琴・ケープが入ります（11/18(水)に確定予定です）。', en: 'Thoughtful Director is expected to visit 11/19–11/23 (to be confirmed 11/18); its mask, Xylophone and cape appear in the “available now” filter while it is here.', route: 'tai-revisit' },
      { type: 'new', ja: 'アイテム所持管理で、持っているアイテムの一覧をURLで共有できるようにしました（「コーデ機能」の「手持ちアイテムをURLで共有」から）。開いた人はあなたの手持ちをカテゴリごとに見られて、その中からアイテムを選んでコーデを組み、リンクで送り返せます。送り返されたコーデは、持っているアイテムに✓が付いて表示されます。', en: 'Item Tracker: share the items you own as a link. Friends can browse your closet, put a coord together from it, and send it back as a link.', route: 'item' },
    ],
  },
  {
    version: '2026.11.13.7',
    title: { ja: 'キャンドル計算機に節目の目安、光の翼管理を見やすく', en: 'Candle calculator milestones, easier-to-read Wing Tracker' },
    date: '2026-11-13',
    items: [
      { type: 'fix', ja: 'ノマキャン計算機の目標日の判定が、ハートを送る分を差し引かずに「間に合う」と出ていたのを直しました。「今のペースだと何日頃に届くか」も出るようになり、「ペースを設定に反映」ボタンもハートの分を上乗せした本数を入れます。', en: 'Candle Calculator: the target-date check now accounts for hearts you send, shows when you would reach the goal at your current pace, and the “apply pace” button includes the heart cost.', route: 'tai-nomacan' },
      { type: 'new', ja: 'ノマキャン計算機と星のキャンドル計算機に、25%・50%・75%・達成の節目まで「あと何本・いつ頃か」の目安を出すようにしました（星のキャンドルは羽のペースだけで計算します）。', en: 'Candle Calculator and Ascended Candle Calculator now show when you’ll reach 25%, 50%, 75% and your goal.', route: 'tai-nomacan' },
      { type: 'new', ja: '星のキャンドル計算機の目標日に、シーズン終了日・イベント終了日・1週間後などをワンタップで入れるボタンを付けました。', en: 'Ascended Candle Calculator: quick buttons for the target date (season end, event end, in 1 week, etc.).', route: 'star-candle' },
      { type: 'improve', ja: '光の翼管理を見やすくしました。取得済みの精霊は行の色と✓で分かるようにし、季節・地方ごとと全体に進捗バーを付けました。恒常精霊と光の子も地方ごとに折りたためるようになり、開閉は次に開いた時も残ります（コンプリート済みの所は最初から畳んでおきます）。上の説明と共有ボタンもコンパクトにしました。', en: 'Wing Tracker is easier to scan: owned spirits are marked, progress bars per season/realm and overall, collapsible Regular Spirit and Children of Light sections that remember their state, and a more compact top.', route: 'wings' },
      { type: 'improve', ja: 'コーデ日記で着ていたアイテムを選ぶ時、アイテム所持管理でお気に入り（☆）にしたアイテムを各カテゴリの先頭に並べ、星の印を付けました。', en: 'Outfit Diary: your favorite (☆) items from the Item Tracker now come first when picking what you wore.', route: 'coord-diary' },
      { type: 'improve', ja: 'アイテム所持管理の「達成率の推移」のグラフを、見出しを押して開け閉めできるようにしました。最初は閉じていて、開いておくと次に来た時も開いたままになります。', en: 'Item Tracker: the Completion Over Time graph now starts collapsed; tap the heading to open it (your choice is remembered).', route: 'item' },
      { type: 'fix', ja: '累計消費コスト・実額の共有ボタンを押してから画像ができるまで、十数秒かかって止まったように見えていたのを直しました（1秒かからなくなりました）。アイテム所持管理のほかの共有も速くなっています。画像を作っている間は「画像を作っています…」と表示します。', en: 'Sharing from Total Spent & Real Money no longer takes 10+ seconds; other Item Tracker shares are faster too, and a “Creating image…” indicator shows while it works.', route: 'item', sub: 'cost' },
      { type: 'improve', ja: '画面下のメニュー（プロフィール・ダッシュボード・お知らせ・他のツール・表示設定）は、開いている時にもう一度押すと閉じるようにしました。別のボタンを押すと、開いている画面を閉じてから切り替わります。', en: 'Bottom menu buttons now close their panel when tapped again, and switching buttons closes the open panel first.' },
      { type: 'improve', ja: 'アイテム所持管理の「アイテム別コスト」を「累計消費コスト・実額」に名前を変えました。「アルティメットギフト」の表記も「究極の贈り物」にそろえています。', en: 'Item Tracker: “Item Costs” is now called “Total Spent & Real Money”.', route: 'item', sub: 'cost' },
    ],
  },
  {
    version: '2026.11.12.6',
    title: { ja: '達成率の推移・画像カード・ピン留めなどを追加、アイテム別コストを見やすく', en: 'Completion graph, image cards, pinned tools, clearer Item Costs' },
    date: '2026-11-12',
    items: [
      { type: 'improve', ja: '11/13から来る「来訪する精霊団」の顔ぶれ（そっと覗く郵便屋・ハグ好きの隠者・のんびり屋の音楽家・一生懸命な舞台美術家）を、お知らせとダッシュボードに出すようにしました。「待っている」精霊が混じっていればお知らせで教えます。アイテムの「今手に入る」絞り込みにも、4人のアイテムが入ります。再訪精霊データベースの来訪の記録にも足しました。', en: 'The Traveling Spirit Group arriving 11/13 (Peeking Postman, Bearhug Hermit, Mellow Musician, Frantic Stagehand) now appears in Notices and the dashboard, including your waitlist, “available now” filters and the Revisit database.', route: 'tai-revisit' },
      { type: 'improve', ja: 'アイテム別コストを見やすくしました。残りコストと、かかったコストを最初から並べて表示し、一覧は1行ずつのコンパクトな形にしました（行を押すと入手経緯の切り替えなどが開きます）。アイテム名での検索、季節ごとの小計と折りたたみも追加しています。上のボタンから、プレゼント履歴・キャンドル課金へすぐ移動できます。', en: 'Item Costs is easier to read: remaining and spent totals side by side, compact rows (tap for details), name search, per-season subtotals you can collapse, and shortcuts to Gift and Candle purchase records.', route: 'item', sub: 'cost' },
      { type: 'new', ja: 'アイテム所持管理で、アイテムの名前を押すと詳細が開くようにしました。価格の確認、ほしいもの計画への追加、名前での検索ができます。', en: 'Item Tracker: tap an item name to see its price, add it to your Wishlist Plan, or search for it.', route: 'item' },
      { type: 'new', ja: 'アイテム所持管理に「達成率の推移」を追加しました。チェックを変えた日ごとに達成率を記録して、グラフで見られます。ふりかえりにも、その期間の伸びが出ます。', en: 'Item Tracker: a graph of your completion rate over time, also summarized in Recap.', route: 'item' },
      { type: 'new', ja: '達成率とコーデ日記を、そのまま投稿できる画像カード（横長・正方形）にできるようにしました。色は今の着せ替えに合わせます。', en: 'Save your completion rate or an outfit as an image card (wide or square) in your theme colors.' },
      { type: 'new', ja: 'ダッシュボードの季節・イベント・旅の精霊・フレンドの記念日を、カレンダーアプリに追加できるようにしました。まとめて書き出すこともできます。', en: 'Add dashboard events, spirits and friend anniversaries to your calendar app, one by one or all at once.' },
      { type: 'improve', ja: 'ダッシュボードの欄を並び替えたり、隠したりできるようにしました。「お知らせ」と「今月のふりかえり」の欄も選べます。', en: 'Rearrange or hide dashboard sections, and add Notices or This Month sections.' },
      { type: 'new', ja: 'よく使うツールを4つまでピン留めして、画面の上からすぐ開けるようにしました（「他のツール」の一覧のピンから）。', en: 'Pin up to four tools to the top of the screen from the Other Tools list.' },
      { type: 'new', ja: '着せ替えに、草原・雨林・峡谷・捨てられた地・書庫・天界をイメージした見本を追加しました。', en: 'New realm-inspired themes: Prairie, Forest, Valley, Wasteland, Vault and Heaven.' },
      { type: 'improve', ja: 'しばらくバックアップしていない時に、ダッシュボードでお知らせするようにしました。', en: 'The dashboard now reminds you when you haven’t backed up for a while.' },
      { type: 'fix', ja: '着せ替えの色によって読みにくかったボタンや文字（星紡ぎカードの投稿ボタン・ノマキャン計算機プロのボタン・光の翼管理のボタン・デイリーチェックシートの日付など）を、読める濃さにしました。', en: 'Buttons and labels that were hard to read with some themes (Star-Spun Card, Candle Calculator Pro, Wing Tracker, Daily Checklist) are now readable.' },
    ],
  },
  {
    version: '2026.11.11',
    title: { ja: 'いたずらな日々の終了日時を修正', en: 'Days of Mischief end time fixed' },
    date: '2026-11-11',
    items: [
      { type: 'fix', ja: 'いたずらな日々の終了を、日本時間 11/13（金）16:59 に直しました（1日早く表示されていました）。', en: 'Days of Mischief now ends 11/13 16:59 JST (it was shown a day early).' },
    ],
  },
  {
    version: '2026.11.10.16',
    title: { ja: '巣づくり工房の新しい家具を追加、アイテム別コストの不明な価格を補完', en: 'New Nesting Workshop furniture, more item costs' },
    date: '2026-11-10',
    items: [
      { type: 'improve', ja: '各ツールの説明文を短くし、アイテム所持管理・エモート所持率管理の機能の入口を、アイコンと名前だけの1行にしました。', en: 'Shorter descriptions across the tools, and simpler one-line entries for features in the Item and Emote trackers.' },
      { type: 'improve', ja: 'ダッシュボード（今日・今週・今月）を見やすくしました。予定は名前と残り時間だけの小さなカードにまとめ、重なっていた説明を減らし、カレンダーの帯を控えめな色にしました。闇の破片の時刻は1回ずつ改行して出します。', en: 'Cleaner dashboard: compact rows with name and time left, fewer repeated notes, subtler calendar bars, and shard times on separate lines.' },
      { type: 'fix', ja: '「新しいバージョンがあります」が何度も出る不具合を直しました。「最新に更新」は1回押せば新しい版になります。起動した直後に新しい版が見つかった時は、お知らせを出さずにそのまま新しい版に切り替えます。', en: 'Fixed the update notice appearing repeatedly. "Update" now works in one tap, and a new version found right at launch is applied automatically.' },
      { type: 'improve', ja: 'ほしいもの計画で、計算に入れるアイテムをチェックで選べるようにしました。名前付きのグループを作って、グループごとに計算することもできます（グループに入れるアイテムはチェックで選び、1つのアイテムを複数のグループに入れられます）。各アイテムの「手に入れた」を押すと、価格ぶんキャンドル（またはハート）を減らして、アイテム所持管理で所持にします。', en: 'Wishlist Plan: choose which items to include, and sort your wishlist into named groups to plan each group separately.', route: 'wish-plan' },
      { type: 'improve', ja: 'アイテム所持管理の絞り込みで、季節・イベントを複数まとめて選べるようにしました（カテゴリの一覧・全アイテムの一覧・季節・イベントの検索）。「季節をまとめて」「日々をまとめて」で一度に選ぶこともできます。', en: 'Item tracker filters now let you pick several seasons/events at once, with one-tap “all seasons/all days”.', route: 'item' },
      { type: 'improve', ja: 'ダッシュボードのイベントに、開始日時だけでなく終了日時も小さく載せるようにしました（開催中のものは「○/○ ○:○まで」）。', en: 'The dashboard now shows end times for events, not just start times.' },
      { type: 'new', ja: 'アイテム所持管理の大きい設置アイテムに、巣づくり工房の新しい家具8つ（木製の寝室チェア・木製の寝室テーブル・木箱・木製の寝室ベッド・木製のコンソールテーブル・木製の絵の具箱・木製のロッキングチェア・木製のデスク）を追加しました。日本語名は仮のものです。', en: 'Added eight new Nesting Workshop furniture items (Arles set and Crate) to large placeables.', route: 'item', sub: 'large_placeable' },
      { type: 'improve', ja: 'アイテム別コストで「不明」だったアイテムのほとんどに価格を入れました（季節キャンドル・チケット・キャンドル・実額）。季節パスの報酬は「報酬」、精霊ツリーで無料のものは「無料」と表示します。季節キャンドルの価格は季節の開催中のもので、キャンドルの合計には含めません。精霊ツリー管理のツリーでも、価格の無いノードに「報酬」「無料」や課金額を出すようにしました（コスト表示をオンにした時）。あわせて、精霊のツリーを開いた時に「100%まで あと○個」と、必要なキャンドル・ハートなどをまとめて出すようにしました。', en: 'Filled in prices for 84 items that were “Unknown” in the cost list (season candles, tickets, candles and real money). Season candle prices are not added to candle totals.', route: 'item', sub: 'cost' },
      { type: 'improve', ja: 'コーデ日記の「着ていたアイテム」を、マイコーデと同じくカテゴリごとに所持アイテムのアイコンから1つずつ選ぶ形にしました。名前での絞り込みもできます（持ち運べる・小さい設置・大きい設置はどれか1つ）。', en: 'Outfit Diary now lets you pick one owned item per category from icons, like My Coord, with a name filter.', route: 'coord-diary' },
      { type: 'improve', ja: 'ロイヤリティクラブの4アイテムに画像と英語名を入れ、引き換えに必要なポイント（10・20・50・150）を載せました。', en: 'Added images, English names and point costs (10/20/50/150) to the Loyalty Club items.', route: 'item' },
    ],
  },
  {
    version: '2026.11.09.4',
    title: { ja: 'ロイヤリティクラブのアイテムと11月後半の予定を追加', en: 'Loyalty Club items and late November schedule' },
    date: '2026-11-09',
    items: [
      { type: 'new', ja: 'アイテム所持管理に、ロイヤリティクラブのアイテム（ひまわりカチューシャ・春めくクローバー飾り・ひまわりクロスタイ・ひまわりドレス）を追加しました。', en: 'Added four Loyalty Club items to the item tracker.', route: 'item' },
      { type: 'improve', ja: 'ダッシュボードとお知らせに、来訪する精霊団（11/13 17:00〜11/27 16:59）・ハート2倍キャンペーン（同じ期間）・お洒落な日々（11/27 17:00〜12/11 16:59）を追加しました。お洒落な日々は、期間中はアイテム検索の「現在開催中」にも入ります。', en: 'Added the traveling spirit group and double hearts event (Nov 13–27) and Days of Style (Nov 27–Dec 11, JST) to the dashboard and notices.' },
      { type: 'fix', ja: 'ヘアアクセサリーの一部（常夏ハットから音楽ヘアピンまでの間）の並び順を直しました。', en: 'Fixed the order of several hair accessories.', route: 'item', sub: 'hair_accessory' },
    ],
  },
  {
    version: '2026.11.08.4',
    title: { ja: 'デイリーチェックシートをテスト公開、アイテム所持管理を使いやすく', en: 'Daily Checklist (beta) and item tracker updates' },
    date: '2026-11-08',
    items: [
      { type: 'new', ja: 'デイリーチェックシートをテスト機能として公開しました。関連ツールの一覧の「テスト中のツール」から開けます。毎日やることのチェック、今日の要点とおみくじ、週替わりビンゴ、印刷・PDF・画像での保存ができます。', en: 'Released the Daily Checklist as a beta: daily tasks, today’s highlights and fortune, weekly bingo, and print/PDF/image export. Find it under “Tools in testing”.', route: 'daily-check' },
      { type: 'new', ja: 'アイテム所持管理に「今手に入る未所持アイテム」ボタンを追加しました。押すと「現在開催中の季節・イベントのみ」「未所持のみ」を選んだ状態で検索が開きます。あわせて、季節・イベントの検索を「全アイテム」の下に、楽譜をカテゴリ一覧の下に移しました。', en: 'Added “Unowned items available now” to the item tracker, and moved search and Music Sheets closer to the item lists.', route: 'item' },
      { type: 'improve', ja: '横長の画面で左右に出る「関連ツール」と「ダッシュボード」の幅をそろえ、本文が画面の中央に来るようにしました。', en: 'On wide screens, the side panels now have the same width so the page is centered.' },
    ],
  },
  {
    version: '2026.11.07',
    title: { ja: 'Googleなどの検索から各ツールを見つけやすく', en: 'Easier to find in search engines' },
    date: '2026-11-07',
    items: [
      { type: 'improve', ja: 'ツールごとの紹介ページを作り、「Sky アイテム管理」「Sky 連れ歩き」などで検索した時に見つかりやすくしました（検索結果に出るまでには時間がかかります）。', en: 'Added an intro page for each tool so they are easier to find in search engines (it takes time to show up).' },
    ],
  },
  {
    version: '2026.11.06',
    title: { ja: '更新履歴と新しいバージョンのお知らせを追加', en: 'Changelog and update notices' },
    date: '2026-11-06',
    items: [
      { type: 'new', ja: '表示設定に「ホーム画面のアイコン」を追加しました。「ホーム画面に追加」した時のアイコンを、絵文字＋背景色や好きな画像にできます（追加する前に設定してください）。', en: 'Added “Home screen icon” to Display Settings: use an emoji on a color or your own image for the home screen icon (set it before adding).' },
      { type: 'improve', ja: '各ツールの共有文（Xへのポストなど）に入るURLを、終了した旧サイトではなく今のサイトのURLにしました。', en: 'Share texts now link to this site instead of the retired old sites.' },
      { type: 'new', ja: '更新履歴を追加しました。関連ツールの一覧のいちばん下の「更新履歴」から、これまでの変更をバージョンごとに見られます。', en: 'Added this changelog. Open it from “Changelog” at the bottom of the tool list.' },
      { type: 'new', ja: '新しいバージョンが公開されると、画面の上端にお知らせの帯が出るようになりました。「最新に更新」を押すとその場で新しい版に切り替わります（保存したデータは消えません）。関連ツールの一覧のいちばん下でも、今のバージョンと最新かどうかを確かめられます。', en: 'When a new version is published, a bar now appears at the top of the screen. Tap “Update” to switch right away (your saved data is kept).' },
    ],
  },
  {
    version: '2026.11.05',
    title: { ja: 'お知らせ・まとめてさがす・新しいツール5つを追加', en: 'Notices, search and five new tools' },
    date: '2026-11-05',
    items: [
      { type: 'new', ja: 'ドックに「お知らせ」を追加。旅の精霊の来訪、季節やイベントの終わり、次回アップデート、フレンドの記念日をまとめて知らせます。', en: 'Added Notices to the dock: travelling spirits, season and event endings, the next game update and friend anniversaries in one place.' },
      { type: 'new', ja: '「まとめてさがす」を追加。アイテム・楽譜・エモート・精霊・ツール名をひとつの欄から探せます（キーボードの / でも開きます）。', en: 'Added Search everything: items, music sheets, emotes, spirits and tools from one box (press / to open).' },
      { type: 'new', ja: 'フレンド記念日を追加。フレンドと出会った日や誕生日を記録でき、フォト日記に写真を残せます。', en: 'Added Friend Anniversaries, with birthdays and a photo diary.', route: 'friends' },
      { type: 'new', ja: 'ふりかえりを追加。1年分と1か月分の記録を1枚のカードにまとめます。', en: 'Added Recap for your year and your month on one card.', route: 'recap' },
      { type: 'new', ja: '称号一覧を追加。各ツールで手に入れた称号を1か所で見られます（各ツールの画面からは小さな案内だけになりました）。', en: 'Added Titles, which gathers the titles from every tool in one place.', route: 'titles' },
      { type: 'new', ja: 'コーデ日記を追加。その日のコーデを写真と着ているアイテムで記録できます。シーズンアルバム、撮影ポーズに困った時のくじ、Xへのポスト（アイテムのアイコンをまとめた画像付き）もここにあります。', en: 'Added Outfit Diary: log outfits with a photo and the items you wear, plus a season album, a photo-prompt draw and posting to X with an item icon image.', route: 'coord-diary' },
      { type: 'new', ja: 'ほしいもの計画を追加。欲しいアイテムに必要なキャンドルとハートを、今の所持数と比べて計算します。', en: 'Added Wishlist Plan, which totals the candles and hearts your wishlist needs.', route: 'wish-plan' },
      { type: 'improve', ja: '精霊ツリーの楽譜のマスが、アイテム所持管理の楽譜の所持とつながりました（どちらで付けても両方に反映されます）。', en: 'Music sheet nodes in spirit trees now sync with owned music sheets in the item tracker.', route: 'spirit-catalog' },
      { type: 'improve', ja: 'ランダムコーデ・マイコーデ・コラージュを、アイテム所持管理からコーデ日記の中へ移しました。', en: 'Random outfit, My outfits and Collage moved from the item tracker into Outfit Diary.', route: 'coord-diary' },
      { type: 'improve', ja: '関連ツールの一覧で「テスト中のツール」を折りたためるようにしました。', en: 'The “Tools in testing” group in the tool list can now be collapsed.' },
      { type: 'remove', ja: '精霊同行ツールの所持本数の下にあった「1日の獲得キャンドル」の欄を外しました（効率の計算の欄からは今まで通り変えられます）。', en: 'Removed the “Candles per day” field under owned candles in the companion tool (still editable in the optimizer).', route: 'companion' },
      { type: 'fix', ja: '夏時間の終了に合わせて、旅の精霊（ぽんぽんする若者）の来訪を日本時間 11/5 17:00〜11/9 16:59 に、いたずらな日々の終了を 11/12 16:59 に直しました。', en: 'Adjusted the travelling spirit (11/5 17:00–11/9 16:59 JST) and the end of Days of Mischief (11/12 16:59 JST) for the end of daylight saving time.' },
      { type: 'fix', ja: 'ツール間の同期・バックアップ・表示で見つかった不具合をまとめて直しました。', en: 'Fixed several issues with syncing between tools, backups and display.' },
    ],
  },
  {
    version: '2026.11.04',
    title: { ja: '遥かなる真珠の季節に対応、ノマキャン計算機プロを強化', en: 'New season support and Calculator Pro upgrades' },
    date: '2026-11-04',
    items: [
      { type: 'new', ja: '精霊ツリー管理に「遥かなる真珠の季節」（案内人と4体）のツリーを追加しました。', en: 'Added the trees of the new season (guide and four spirits) to Spirit Trees.', route: 'spirit-catalog' },
      { type: 'new', ja: 'エモート所持率管理に、遥かなる真珠の季節の4つのエモート（腕相撲・見せびらかす・ためらう・転げまわる）を追加しました。', en: 'Added the four new season emotes to the emote tracker.', route: 'emote' },
      { type: 'new', ja: 'ノマキャン計算機プロに「効率の内訳」「時間が決まっているイベント」「実測ストップウォッチ」を追加しました。', en: 'Candle Calculator Pro: added an efficiency breakdown, timed events and a stopwatch.', route: 'tai-nomacan-pro' },
      { type: 'improve', ja: 'ノマキャン計算機プロの精錬コストを最新の値に直し、エリアの管理を「回る場所を選ぶ」形に作り直しました。', en: 'Candle Calculator Pro: updated refining costs and rebuilt area settings as a route picker.', route: 'tai-nomacan-pro' },
      { type: 'new', ja: '旅の精霊「ぽんぽんする若者」の再訪を反映しました。', en: 'Added the Hairtousle Teen revisit.', route: 'tai-revisit' },
      { type: 'improve', ja: '精霊ツリー管理のツリーから同期の印（🔄）を消し、すっきりさせました。', en: 'Removed the sync markers (🔄) from spirit trees.', route: 'spirit-catalog' },
      { type: 'fix', ja: 'カーニバルの季節と遥かなる真珠の季節のツリーで、段の中の並びを下から上の順に直しました。', en: 'Fixed the order inside tiers of two season trees.' },
      { type: 'fix', ja: 'ダッシュボードの日替わり大キャンドルの地域が1日ずれていたのを直しました。', en: 'Fixed the daily big candle realm on the dashboard being one day off.' },
    ],
  },
  {
    version: '2026.11.01',
    title: { ja: 'いたずらな日々（2026）のアイテムを追加', en: 'Days of Mischief 2026 items' },
    date: '2026-11-01',
    items: [
      { type: 'new', ja: 'アイテム所持管理に、いたずらな日々（2026）の新しいアイテムを追加しました。', en: 'Added the Days of Mischief 2026 items to the item tracker.', route: 'item' },
      { type: 'new', ja: '精霊同行ツールに、全精霊で共通のメモ欄を追加しました。', en: 'Added a shared memo to the companion tool.', route: 'companion' },
      { type: 'fix', ja: '思い出のボボキャンドルを無償配布のアイテム（価格なし）に、いたずら小悪魔の羽の色を黒に直しました。', en: 'Fixed the price and color of two event items.' },
    ],
  },
  {
    version: '2026.10.31',
    title: { ja: '「最新の状態に更新」ボタン、ノマキャン計算機プロの20本ルート', en: 'Update button and 20-candle route' },
    date: '2026-10-31',
    items: [
      { type: 'new', ja: '関連ツールの一覧のいちばん下に「最新の状態に更新」ボタンを追加しました。画面が古いままの時に押すと、新しい版を取り直します。', en: 'Added “Update to the latest version” at the bottom of the tool list.' },
      { type: 'improve', ja: 'ノマキャン計算機プロに「20本ルート（ソロ・試練無し）」を最初から入れ、参考元へのリンクを載せました。', en: 'Candle Calculator Pro now includes a 20-candle solo route preset with a source link.', route: 'tai-nomacan-pro' },
      { type: 'fix', ja: '引き継いだデータの一部が表示されない不具合を直しました。', en: 'Fixed some transferred data not being shown.' },
    ],
  },
  {
    version: '2026.10.28',
    title: { ja: '再訪精霊データベースからツリーを管理できるように', en: 'Tree progress from the revisit database' },
    date: '2026-10-28',
    items: [
      { type: 'new', ja: '再訪精霊データベースから、その精霊のツリーの進み具合を確かめて付けられるようにしました。', en: 'You can now check and edit a spirit’s tree progress from the revisit database.', route: 'tai-revisit' },
      { type: 'new', ja: 'ダッシュボードに、デイリーの切り替え後の闇の破片を出すようにしました。', en: 'The dashboard now shows the shard eruption after the daily reset.' },
      { type: 'fix', ja: '九色の鹿の4体（薬草採集人・狩人・国王・王女）の再訪ツリーを実際の形に直しました。', en: 'Fixed the revisit trees of four spirits to match the game.' },
      { type: 'fix', ja: '精霊同行ツールで、旧サイトのサブ保存枠のデータが表示されない不具合を直しました。', en: 'Fixed sub-slot data from the old companion site not showing.', route: 'companion' },
    ],
  },
];
