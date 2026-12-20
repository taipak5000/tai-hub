/* ================================================================
   share（創作物管理ツール／Creation Manager）の tai-hub 移植版。
   公開面は mount(container)/unmount() の2関数のみ（js/router.js から
   マウントされる）。

   移植元: share/index.html（~5443行のスタンドアロンページ）。このツールは
   他の姉妹ツールと異なりバニラJSではなく Vue 3（CDN読み込み・ビルド
   レス・Composition API）で書かれており、ユーザーの明示的な指示により
   このツールに限り Vue のまま移植する（tai-hub の他ツールはバニラJS）。
   元の #app に mount していた単一の createApp({ setup(){...} }) のうち、
   setup() 本体（元ファイル4366-5430行）と、そのテンプレート（同
   1231-1756行の <div class="container" id="app" v-cloak"> 内）を、
   共有chrome（ヘッダー/ナビバー・サイドバー・プロフィールバー・
   ダッシュボード/バックアップ/アイコンカスタマイズ/表示設定の各モーダル・
   サイトドック）を除いた「このツール自身」の部分だけに絞って移植した。

   【共有chromeとのブリッジ関数（window.*）の扱い】
   元のsetup()は、同ファイル内の別IIFE（プレーンJS、プロフィールバー・
   各種モーダル・サイドバーのフォーカストラップ・テーマ/言語のIIFE側
   フックを持つ）と window.* 経由で相互に橋渡ししていた。tai-hubでは
   これらの chrome はすべて js/chrome/*.js が肩代わりし、かつ router
   経由でどのツールがマウントされていても常時アクティブなため、以下の
   ように整理した（"remove" = 呼び出し自体を削除、"local" = tai-hub側の
   等価な処理をこのファイル内で直接使う形に置き換え）:
     - window.pfSidebarIsOpen / pfSidebarClose / trapPush / trapPop /
       pfCloseOtherTopLevelOverlays （サイドバー開閉の排他制御・フォーカス
       トラップ） → remove。「他のツール」ドロワーは js/chrome/tools-drawer.js
       が全ルート共通で提供済みで、このツール自身はサイドバーを持たない。
     - window.toggleTheme / pfSyncThemeMode、themeMode/isDarkMode の ref・
       systemThemeQueryのmatchMedia監視 → remove。テーマ切替は
       js/chrome/settings-modal.js（state.jsのtoggleTheme/getSkyThemeMode）
       が全ルート共通で提供済みで、このツールのテンプレート自体はテーマ
       切替ボタンを持たない（元のヘッダー内ボタンのみが chrome 側）。
     - window.setLang / pfApplyLang、lang ref・toggleLang → remove。
       言語切替は表示設定モーダル（設定変更後 location.reload()）に
       既にあり、このファイルは js/i18n.js の CURRENT_LANG（定数）を
       直接読む非リアクティブな t()/optLabel() に置き換えた
       （他の移植済みツールと同じ方針。切替はリロードを伴うため
       リアクティブである必要がない）。
     - window.pfSyncDockProfile / pfGetActiveProfile / pfDisplayName、
       activeProfileName ref → remove。サイトドックのプロフィール表示は
       js/chrome/site-dock.js が独自に持っている。
     - window.pfIconUpdatePreview（onMounted内） → remove。ホーム画面
       アイコンカスタマイズ機能自体を tai-hub はまだ持たない（他の
       移植済みツールにも存在しない、chrome側スコープ外の機能）。
   上記はすべて「chromeが既に肩代わりしている／このツール固有ではない」
   ため、tai-hub 側の等価関数を呼ぶのではなく削除している。反対に、
   データ層のブリッジ（nsKey）は js/state.js の共有実装をそのまま使う
   （後述）。

   【状態・ストレージ】localStorage キー名・JSON形状は元実装と完全一致
   （nsKey()でプロフィール名前空間化）:
     - sky_tracker_storage: { placedItems: [{ id, memo, placedDate(ISO),
       isSuspended, genres:[], area, thumbnail }] }（旧: 単一genre文字列→
       genres配列へ、area/thumbnail欠損→空値へ、の移行ロジックも移植済み）
     - shareTitles_v1: { lifetimeCreated, earned: [{ id, earnedAt }] }
     - sky_share_calendar_collapsed: '1'/'0' の生文字列（JSONではない）

   【意図的な簡略化】
   - TRANSLATIONS辞書は元のsetup()内のもの（217行）から、共有chrome側と
     重複する項目（theme.系、sidebar.系、dock.系）を除いた「このツール
     固有」の項目だけを残している。文言・キー名は元のまま。ただし
     header.title（ページ見出し）とfooter.*（フッターの免責文・クレジット・
     リンク）は、他の姉妹ツール（companion等）と同様にこのツール自身の
     テンプレートが直接描画する必要があるため残してある（chromeが提供する
     のはナビバー/サイドバー/プロフィールバー等の「枠」だけで、ページ内の
     見出しテキストやフッターまでは肩代わりしない）。
   - カレンダー日別詳細の色ドットは元テンプレートでは
     :style="{ background: 'var(--accent-blue-solid)' }" という定数
     バインディングだったため、CSS側の固定値に置き換えた（挙動・見た目は
     同一、単なるVueバインディングの削減）。
   - アイコンは共有スプライト（js/icon-sprite.js）に無い分だけ、
     tai-nomacan/star-candle と同じ方式でこのファイル専用の小さな
     ローカルスプライト（sv-i-* プレフィックス）を追加注入している
     （共有icon-sprite.jsは他エージェントが並行して触っているため、
     衝突を避けて編集しない）。
   ================================================================ */
import { titlesLinkHtml } from '../../js/titles.js';
import { CURRENT_LANG } from '../../js/i18n.js';
import { nsKey } from '../../js/state.js';
import { notifyChanged } from '../../js/notices.js';

const STYLE_LINK_ID = 'share-view-styles';
const ICON_SPRITE_ID = 'share-icon-sprite';
const VUE_CDN_URL = 'https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.prod.js';

/* ================================================================
   翻訳辞書（このツール固有の文言のみ。共有chrome側の文言は含めない）
   ================================================================ */
const TRANSLATIONS = {
  ja: {
    'header.title': '創作物期限管理 (14日間)',
    'footer.disclaimer': 'このサイトはSky 星を紡ぐ子どもたちの非公式ファンサイトです。thatgamecompanyは一切関与していません。',
    'footer.createdBy': '作成・ご意見:',
    'footer.marshmallow': 'マシュマロ',
    'footer.settingsLink': '設定・クレジット・プライバシーポリシー',
    'stats.header': '現在の状態',
    'stats.headerTotal': '現在の状態（全{n}件）',
    'stats.active': '掲示中（余裕あり）',
    'stats.breakdown': '余裕あり＝あと4日以上・期限間近＝あと3日以内。4つの合計が全件数です。',
    'stats.filterHint': 'タップでこの状態だけを一覧に表示',
    'stats.filtering': '「{label}」だけを表示中',
    'stats.clearFilter': '解除',
    'stats.warning': '期限間近',
    'stats.pending': '保留中',
    'stats.expired': '期限切れ',
    'stats.warningHint': 'クリックして期限間近の項目を一括再設置',
    'list.header': '設置した創作物一覧',
    'list.emptyAll': '現在管理している創作物は記憶されていません。<br>下のボタンから追加してください！',
    'list.emptyFiltered': '選択したジャンル・エリア・検索条件に該当する設置物はありません。',
    'list.searchPlaceholder': 'メモを検索',
    'list.clearFilters': 'フィルターを全てクリア',
    'list.areaFilterAll': 'すべて',
    'item.memoPlaceholder': '設置場所や内容 (例: 花鳥郷 魔法のお店前)',
    'item.placedDate': '設置日',
    'item.expiryDate': '自動消滅日',
    'item.area': 'エリア',
    'item.thumbnailAlt': '設置物の写真',
    'badge.suspended': '保留中',
    'badge.expired': '消滅',
    'badge.dueToday': '今日まで',
    'badge.daysLeft': 'あと {n}日',
    'actions.replace': '今日再設置',
    'actions.suspend': '保留',
    'actions.delete': '削除',
    'actions.cancel': '取消',
    'actions.deleteConfirm': '削除しますか？メモ・ジャンル・日付もすべて削除されます。',
    'actions.exportIcs': 'カレンダー登録',
    'actions.addNew': '新しい設置物を追加',
    'actions.exportAllIcs': '全期限をまとめてカレンダー登録',
    'actions.addPhoto': '写真を追加',
    'actions.changePhoto': '写真を変更',
    'actions.removePhoto': '写真を削除',
    'export.btn': 'テキスト書き出し',
    'export.header': '=== 創作物 設置リスト（このツールのみ） ===',
    'export.exportedAt': '書き出し日時',
    'export.noMemo': '(メモなし)',
    'export.genreLabel': 'ジャンル',
    'export.statusLabel': '状態',
    'export.areaLabel': 'エリア',
    'bulk.enter': '選択して一括操作',
    'bulk.exit': '選択解除',
    'bulk.selectedCount': '{n}件選択中',
    'bulk.rePlaceSelected': '選択項目を今日再設置',
    'bulk.suspendSelected': '選択項目を保留',
    'bulk.deleteSelected': '選択項目を削除',
    'bulk.deleteConfirm': '選択した{n}件を削除しますか？メモ・ジャンル・日付もすべて削除されます。',
    'bulk.selectAll': 'すべて選択',
    'bulk.deselectAll': '選択を解除',
    'bulk.selectItem': 'この項目を選択',
    'ics.summary': '{memo} の自動消滅',
    'ics.summaryFallback': '創作物',
    'ics.description': 'Sky 星を紡ぐ子どもたちの創作物（掲示期限14日間）の自動消滅日のリマインダーです。',
    'titles.header': '称号',
    'titles.countTemplate': '{earned} / {total} 個解除',
    'titles.lockedName': '？？？',
    'titles.lockedHint': '称号は条件を満たすと明らかになります',
    'titles.unlocked': '称号を獲得しました！',
    'titles.first.name': 'はじめての一歩',
    'titles.first.desc': '創作物をはじめて追加した',
    'titles.apprentice.name': '見習い設置職人',
    'titles.apprentice.desc': '累計5個の創作物を追加した',
    'titles.skilled.name': '熟練の設置職人',
    'titles.skilled.desc': '累計15個の創作物を追加した',
    'titles.master.name': '創作の匠',
    'titles.master.desc': '累計30個の創作物を追加した',
    'titles.legend.name': '伝説の創作者',
    'titles.legend.desc': '累計50個の創作物を追加した',
    'quickFilter.expiringSoonNotice': '期限間近の項目だけを表示しています',
    'group.expired': '期限切れ',
    'group.warning': 'あと3日以内',
    'group.active': '掲示中',
    'group.pending': '保留中',
    'group.count': '{n}件',
    'item.noMemo': '（メモなし）',
    'item.edit': '編集',
    'item.closeEdit': '編集を閉じる',
    'item.until': '{date}まで',
    'filter.summary': '{shown}件表示／全{total}件',
    'filter.activeCount': '絞り込み{n}件',
    'filter.sortLabel': '並び順',
    'sort.daysLeft': '期限が近い順',
    'sort.newest': '設置日が新しい順',
    'sort.area': 'エリア順',
    'sort.memo': 'メモ順',
    'calendar.filterNote': '一覧のエリアの絞り込み（{area}）がカレンダーにも効いています',
    'actions.unsuspend': '保留を解除',
    'actions.unsuspendTitle': '設置日はそのままで、掲示中に戻します',
    'actions.replaceTitle': '設置日を今日にして、期限を14日後まで延ばします（保留も外れます）',
    'bulk.unsuspendSelected': '選択項目の保留を解除',
    'toast.added': '追加しました',
    'toast.replaced': '今日再設置しました',
    'toast.suspended': '保留にしました',
    'toast.unsuspended': '保留を解除しました',
    'toast.deleted': '削除しました',
    'toast.bulkReplaced': '{n}件を今日再設置しました',
    'toast.bulkSuspended': '{n}件を保留にしました',
    'toast.bulkUnsuspended': '{n}件の保留を解除しました',
    'toast.bulkDeleted': '{n}件を削除しました',
    'toast.undo': '元に戻す',
    'toast.undone': '元に戻しました',
    'toast.saveFailed': '保存できませんでした。端末の保存容量が足りない可能性があります',
    'saved': '保存しました',
    'photo.close': '閉じる',
    'photo.open': '写真を大きく見る',
    'actions.duplicate': '複製',
    'actions.duplicateTitle': 'メモ・ジャンル・エリア・写真を引き継いで、今日の設置日で追加します',
    'actions.addSame': '前回と同じ（{label}）で追加',
    'toast.duplicated': '複製しました',
    'stats.nextExpiry': '次の消滅: {date}・{days}・{n}件',
    'stats.nextToday': '今日',
    'stats.nextDays': 'あと{n}日',
    'calendar.countTitle': 'この日に{n}件消えます',
    'calendar.header': '消滅カレンダー',
    'calendar.collapse': 'カレンダーを折りたたむ',
    'calendar.expand': 'カレンダーを開く',
    'calendar.prevMonth': '前の月',
    'calendar.nextMonth': '次の月',
    'calendar.today': '今月',
    'calendar.emptyAll': '掲示中の創作物がありません。',
    'calendar.legendPast': '消滅済み',
    'calendar.legendSoon': '期限間近(3日以内)',
    'calendar.legendLater': '掲示中',
    'calendar.noSelection': '日付をタップすると内訳が見られます',
    'calendar.areaFilterAll': 'すべて',
    'calendar.jumpToList': '一覧で見る',
    'item.newBadge': '登録したて',
    'item.editLabel': '「{memo}」を編集',
    'sheet.addTitle': '新しい創作物を登録',
    'sheet.editTitle': '創作物を編集',
    'sheet.memoLabel': 'メモ（設置場所や内容）',
    'sheet.photoLabel': '写真',
    'sheet.genreLabel': 'ジャンル',
    'sheet.preview': '登録すると{date}まで掲示されます（あと{n}日）',
    'sheet.previewExpired': 'この設置日だと{date}にもう消えています',
    'sheet.submit': '登録する',
    'sheet.done': '完了',
    'sheet.autosave': '変更はその場で保存されます',
    'sheet.restored': '前に書きかけた内容を残しています',
    'sheet.clearDraft': '消して新しく書く',
    'toast.registered': '「{memo}」を登録しました・{date}まで',
    'toast.edited': '「{memo}」の変更を保存しました',
  },
  en: {
    'header.title': 'Creation Expiry Manager (14-Day)',
    'footer.disclaimer': 'This is an unofficial fan site for Sky: Children of the Light. thatgamecompany is not involved in any way.',
    'footer.createdBy': 'Created by / feedback:',
    'footer.marshmallow': 'Marshmallow',
    'footer.settingsLink': "Settings / Credits / Privacy Policy",
    'stats.header': 'Current Status',
    'stats.headerTotal': 'Current Status ({n} total)',
    'stats.active': 'Active (4+ days)',
    'stats.breakdown': 'Active = 4+ days left, Expiring soon = 3 days or less. The four add up to the total.',
    'stats.filterHint': 'Tap to show only this status in the list',
    'stats.filtering': 'Showing only “{label}”',
    'stats.clearFilter': 'Clear',
    'stats.warning': 'Expiring Soon',
    'stats.pending': 'Suspended',
    'stats.expired': 'Expired',
    'stats.warningHint': 'Click to bulk re-place items expiring soon',
    'list.header': 'Placed Creations',
    'list.emptyAll': 'No creations are being tracked yet.<br>Add one with the button below!',
    'list.emptyFiltered': 'No placed items match the selected genre, area, or search.',
    'list.searchPlaceholder': 'Search memo',
    'list.clearFilters': 'Clear all filters',
    'list.areaFilterAll': 'All',
    'item.memoPlaceholder': 'Where you placed it (e.g. Hidden Forest, in front of the magic shop)',
    'item.placedDate': 'Placed on',
    'item.expiryDate': 'Auto-expires',
    'item.area': 'Area',
    'item.thumbnailAlt': 'Creation photo',
    'badge.suspended': 'Suspended',
    'badge.expired': 'Expired',
    'badge.dueToday': 'Due today',
    'badge.daysLeft': '{n} day(s) left',
    'actions.replace': 'Re-place today',
    'actions.suspend': 'Suspend',
    'actions.delete': 'Delete',
    'actions.cancel': 'Cancel',
    'actions.deleteConfirm': 'Delete this? The memo, genre, and dates will all be removed too.',
    'actions.exportIcs': 'Add to Calendar',
    'actions.addNew': 'Add New Placement',
    'actions.exportAllIcs': 'Export all expiries to calendar',
    'actions.addPhoto': 'Add Photo',
    'actions.changePhoto': 'Change Photo',
    'actions.removePhoto': 'Remove photo',
    'export.btn': 'Export as text',
    'export.header': '=== Placed Creations List (this tool only) ===',
    'export.exportedAt': 'Exported at',
    'export.noMemo': '(No memo)',
    'export.genreLabel': 'Genre',
    'export.statusLabel': 'Status',
    'export.areaLabel': 'Area',
    'bulk.enter': 'Select for Bulk Actions',
    'bulk.exit': 'Cancel selection',
    'bulk.selectedCount': '{n} selected',
    'bulk.rePlaceSelected': 'Re-place selected today',
    'bulk.suspendSelected': 'Suspend selected',
    'bulk.deleteSelected': 'Delete selected',
    'bulk.deleteConfirm': 'Delete the {n} selected item(s)? Their memo, genre, and dates will all be removed too.',
    'bulk.selectAll': 'Select all',
    'bulk.deselectAll': 'Deselect all',
    'bulk.selectItem': 'Select this item',
    'ics.summary': '{memo} auto-expires',
    'ics.summaryFallback': 'Placed creation',
    'ics.description': 'Reminder for the 14-day auto-expiry of a placed creation in Sky: Children of the Light.',
    'titles.header': 'Titles',
    'titles.countTemplate': '{earned} / {total} unlocked',
    'titles.lockedName': '？？？',
    'titles.lockedHint': 'Unlocks when you meet its condition',
    'titles.unlocked': 'Title unlocked!',
    'titles.first.name': 'First Steps',
    'titles.first.desc': 'Added your first creation',
    'titles.apprentice.name': 'Apprentice Placer',
    'titles.apprentice.desc': '5 creations added (lifetime)',
    'titles.skilled.name': 'Skilled Placer',
    'titles.skilled.desc': '15 creations added (lifetime)',
    'titles.master.name': 'Master Craftsperson',
    'titles.master.desc': '30 creations added (lifetime)',
    'titles.legend.name': 'Legendary Creator',
    'titles.legend.desc': '50 creations added (lifetime)',
    'quickFilter.expiringSoonNotice': 'Showing only items expiring soon',
    'group.expired': 'Expired',
    'group.warning': 'Within 3 days',
    'group.active': 'Active',
    'group.pending': 'Suspended',
    'group.count': '{n}',
    'item.noMemo': '(No memo)',
    'item.edit': 'Edit',
    'item.closeEdit': 'Close editor',
    'item.until': 'until {date}',
    'filter.summary': '{shown} shown / {total} total',
    'filter.activeCount': '{n} filter(s) on',
    'filter.sortLabel': 'Sort',
    'sort.daysLeft': 'Expiring soonest',
    'sort.newest': 'Newest placed',
    'sort.area': 'By area',
    'sort.memo': 'By memo',
    'calendar.filterNote': 'The list’s area filter ({area}) also applies here',
    'actions.unsuspend': 'Unsuspend',
    'actions.unsuspendTitle': 'Back to active, keeping the placed date',
    'actions.replaceTitle': 'Set the placed date to today and extend the expiry by 14 days (also unsuspends)',
    'bulk.unsuspendSelected': 'Unsuspend selected',
    'toast.added': 'Added',
    'toast.replaced': 'Re-placed today',
    'toast.suspended': 'Suspended',
    'toast.unsuspended': 'Unsuspended',
    'toast.deleted': 'Deleted',
    'toast.bulkReplaced': 'Re-placed {n} today',
    'toast.bulkSuspended': 'Suspended {n}',
    'toast.bulkUnsuspended': 'Unsuspended {n}',
    'toast.bulkDeleted': 'Deleted {n}',
    'toast.undo': 'Undo',
    'toast.undone': 'Undone',
    'toast.saveFailed': 'Could not save. Your device storage may be full',
    'saved': 'Saved',
    'photo.close': 'Close',
    'photo.open': 'View photo larger',
    'actions.duplicate': 'Duplicate',
    'actions.duplicateTitle': 'Add a copy with the same memo, genre, area and photo, placed today',
    'actions.addSame': 'Add with the same {label}',
    'toast.duplicated': 'Duplicated',
    'stats.nextExpiry': 'Next expiry: {date} · {days} · {n}',
    'stats.nextToday': 'today',
    'stats.nextDays': '{n} days left',
    'calendar.countTitle': '{n} expire on this day',
    'calendar.header': 'Expiry Calendar',
    'calendar.collapse': 'Collapse calendar',
    'calendar.expand': 'Expand calendar',
    'calendar.prevMonth': 'Previous month',
    'calendar.nextMonth': 'Next month',
    'calendar.today': 'This month',
    'calendar.emptyAll': 'No active creations to show.',
    'calendar.legendPast': 'Expired',
    'calendar.legendSoon': 'Expiring soon (within 3 days)',
    'calendar.legendLater': 'Active',
    'calendar.noSelection': 'Tap a date to see details',
    'calendar.areaFilterAll': 'All',
    'calendar.jumpToList': 'View in list',
    'item.newBadge': 'Just added',
    'item.editLabel': 'Edit “{memo}”',
    'sheet.addTitle': 'Register a new creation',
    'sheet.editTitle': 'Edit creation',
    'sheet.memoLabel': 'Memo (where / what)',
    'sheet.photoLabel': 'Photo',
    'sheet.genreLabel': 'Genre',
    'sheet.preview': 'Once registered, it stays up until {date} ({n} days left)',
    'sheet.previewExpired': 'With this placed date it already expired on {date}',
    'sheet.submit': 'Register',
    'sheet.done': 'Done',
    'sheet.autosave': 'Changes are saved as you go',
    'sheet.restored': 'Your unfinished entry is kept',
    'sheet.clearDraft': 'Clear and start over',
    'toast.registered': 'Registered “{memo}” · until {date}',
    'toast.edited': 'Saved changes to “{memo}”',
  },
};

function t(key, params) {
  const dict = TRANSLATIONS[CURRENT_LANG] || TRANSLATIONS.ja;
  let str = dict[key] !== undefined ? dict[key] : (TRANSLATIONS.ja[key] !== undefined ? TRANSLATIONS.ja[key] : key);
  if (params) {
    Object.keys(params).forEach((k) => { str = str.split('{' + k + '}').join(params[k]); });
  }
  return str;
}

function optLabel(o) { return CURRENT_LANG === 'en' ? o.labelEn : o.label; }

/* 🏷️ ジャンル選択(複数選択可)・絞り込み */
const GENRE_OPTIONS = [
  { value: '', label: '未選択', labelEn: 'None', color: '#757579' },
  { value: 'ボート', label: 'ボート', labelEn: 'Boat', color: 'var(--blue-solid)' },
  { value: 'メモリー', label: 'メモリー', labelEn: 'Memory', color: '#a44dd0' },
  { value: 'スペース', label: 'スペース', labelEn: 'Space', color: '#5e5ce6' },
];
const FILTER_OPTIONS = [{ value: 'all', label: 'すべて', labelEn: 'All', color: '#757579' }, ...GENRE_OPTIONS];

/* 🗺️ エリア(マップ)タグ。wings等の他ツールと呼称・絵文字をそろえてある */
const AREA_OPTIONS = [
  { value: '', label: '未設定', labelEn: 'Not set' },
  { value: 'isleOfDawn', label: '孤島', labelEn: 'Isle of Dawn' },
  { value: 'prairie', label: '草原', labelEn: 'Prairie' },
  { value: 'forest', label: '雨林', labelEn: 'Forest' },
  { value: 'valley', label: '峡谷', labelEn: 'Valley' },
  { value: 'wasteland', label: '捨てられた地', labelEn: 'Wasteland' },
  { value: 'vault', label: '書庫', labelEn: 'Vault' },
  { value: 'eden', label: '暴風域', labelEn: 'Eye of Eden' },
];
function areaLabel(value) {
  const opt = AREA_OPTIONS.find((o) => o.value === value);
  return opt ? optLabel(opt) : '';
}

/* 🏆 称号(実績)。しきい値は累計追加数(lifetimeCreated)に対するもの */
const TITLES_KEY = 'shareTitles_v1';
const TITLES = [
  { id: 'first', icon: '<svg class="inline-icon" width="15" height="15"><use href="#sv-i-leaf"/></svg>', threshold: 1 },
  { id: 'apprentice', icon: '<svg class="inline-icon" width="15" height="15"><use href="#sv-i-hammer"/></svg>', threshold: 5 },
  { id: 'skilled', icon: '<svg class="inline-icon" width="15" height="15"><use href="#sv-i-hammer"/></svg>', threshold: 15 },
  { id: 'master', icon: '<svg class="inline-icon" width="15" height="15"><use href="#i-building"/></svg>', threshold: 30 },
  { id: 'legend', icon: '<svg class="inline-icon" width="15" height="15"><use href="#i-crown"/></svg>', threshold: 50 },
];

const MAX_THUMB_DIM = 200;

/* ================================================================
   スタイルシート・ローカルアイコンスプライトの注入（初回のみ）
   ================================================================ */
function injectStylesheet() {
  if (document.getElementById(STYLE_LINK_ID)) return;
  const link = document.createElement('link');
  link.id = STYLE_LINK_ID;
  link.rel = 'stylesheet';
  link.href = new URL('../../css/share.css', import.meta.url).href;
  document.head.appendChild(link);
}

// 共有スプライト(js/icon-sprite.js)には無いアイコンだけを、衝突しない
// 専用プレフィックス(sv-i-*)でこのツール専用に追加する（他エージェントが
// 並行して触っている共有icon-sprite.jsは編集しない。tai-nomacan/
// star-candleの各ビューと同じ方式）。
const SV_SPRITE_HTML = `
<svg id="${ICON_SPRITE_ID}" style="position:absolute;width:0;height:0;overflow:hidden;" aria-hidden="true"><defs>
<symbol id="sv-i-map" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.074) translate(-12 -12.15)"><path d="M4 6l6-2 4 2 6-2v14l-6 2-4-2-6 2Z"/><path d="M10 4.3v14M14 6.3v14"/></g></symbol>
<symbol id="sv-i-plus" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.25) translate(-12 -12)"><path d="M12 5v14M5 12h14"/></g></symbol>
<symbol id="sv-i-image" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.167) translate(-12 -12)"><path d="M4.5 4.5h15v15h-15Z"/><path d="M4.5 15.5l4.2-4.5a1 1 0 0 1 1.5 0l2.3 2.5 2.5-3a1 1 0 0 1 1.5 0l3 4.5"/><path d="M9 9.5a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z"/></g></symbol>
<symbol id="sv-i-box" viewBox="0 0 24 24"><path d="M4 8.5L12 4l8 4.5v8L12 21l-8-4.5Z"/><path d="M4 8.5L12 12.5l8-4"/><path d="M12 12.5V21"/></symbol>
<symbol id="sv-i-leaf" viewBox="0 0 24 24"><path d="M12 3c-5 2-8 6-8 11a8 8 0 0 0 8 7c5-2 8-6 8-11a8 8 0 0 0-8-7Z"/><path d="M12 21V9"/></symbol>
<symbol id="sv-i-hammer" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.389) translate(-11.5 -12.1)"><path d="M14.8 6.2l3 3-2.1 2.1-3-3Z"/><path d="M12.7 8.3l-7.5 7.5v2.2h2.2l7.5-7.5Z"/></g></symbol>
<symbol id="sv-i-sort" viewBox="0 0 24 24"><path d="M8 5v14M4.5 15.5 8 19l3.5-3.5"/><path d="M16 19V5M12.5 8.5 16 5l3.5 3.5"/></symbol>
<symbol id="sv-i-play" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5Z"/></symbol>
<symbol id="sv-i-lock" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.094) translate(-12 -12)"><path d="M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z"/><path d="M8 11V8a4 4 0 1 1 8 0v3"/></g></symbol>
</defs></svg>`;
function injectLocalIconSprite() {
  if (document.getElementById(ICON_SPRITE_ID)) return;
  document.body.insertAdjacentHTML('afterbegin', SV_SPRITE_HTML);
}

/* ================================================================
   Vue 3 (CDN) の遅延読み込み。既にwindow.Vueがあれば即解決、無ければ
   <script>タグを1回だけ作ってonloadを待つ（複数回mount()されても
   再フェッチしない）。
   ================================================================ */
let vueLoadPromise = null;
function ensureVue() {
  if (window.Vue) return Promise.resolve();
  if (!vueLoadPromise) {
    vueLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = VUE_CDN_URL;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('[share] Vueの読み込みに失敗しました'));
      document.head.appendChild(script);
      // 通信が止まったままだとonerrorも来ないので、20秒で諦めて案内を出す（2026-12-12）
      setTimeout(() => reject(new Error('[share] Vueの読み込みが時間切れになりました')), 20000);
    }).catch(e => { vueLoadPromise = null; throw e; }); // 次に開いたときにもう一度読み込めるように
  }
  return vueLoadPromise;
}

/* ================================================================
   テンプレート（元index.htmlの#app内、共有chrome部分を除いた本体のみ）
   ================================================================ */
const TEMPLATE = `
<div class="share-view">
  <div class="sv-toast-wrap" aria-live="polite">
    <div v-for="tt in titleToasts" :key="tt.seq" class="sv-toast">
      <span class="sv-toast-icon" v-html="tt.icon"></span>
      <div>
        <div class="sv-toast-label">{{ t('titles.unlocked') }}</div>
        <div class="sv-toast-name">{{ tt.name }}</div>
      </div>
    </div>
  </div>

  <h1 class="sv-page-title">{{ t('header.title') }}</h1>

  <div class="sv-card">
    <div class="sv-card-header">{{ t('stats.headerTotal', { n: placedItems.length }) }}</div>
    <div class="sv-stats-grid">
      <button v-for="sb in statBoxes" :key="sb.key" type="button" class="sv-stat-box sv-stat-box-clickable"
              :class="{ 'is-active': statusFilter === sb.key }"
              :disabled="stats[sb.key] === 0 && statusFilter !== sb.key"
              :aria-pressed="statusFilter === sb.key" :title="t('stats.filterHint')"
              @click="toggleStatusFilter(sb.key)">
        <div class="sv-stat-box-label">{{ t(sb.label) }}</div>
        <div class="sv-stat-val" :class="{ 'is-bump': statBump.key === sb.key }" :key="sb.key + '-' + (statBump.key === sb.key ? statBump.seq : 0)" :style="{ color: sb.color }">{{ stats[sb.key] }}</div>
      </button>
    </div>
    <div v-if="statusFilter" class="sv-stat-filtering">
      <span>{{ t('stats.filtering', { label: t(statLabelOf(statusFilter)) }) }}</span>
      <button type="button" class="sv-btn sv-btn-fill" @click="statusFilter = null">{{ t('stats.clearFilter') }}</button>
    </div>
    <p v-else class="sv-stats-note">{{ t('stats.breakdown') }}</p>
    <button v-if="nextExpiry" type="button" class="sv-next-expiry" :class="'is-' + nextExpiry.group" @click="jumpToGroup(nextExpiry.group)">
      <svg class="inline-icon" width="15" height="15"><use href="#i-calendar"/></svg>
      <span>{{ t('stats.nextExpiry', { date: nextExpiry.date, days: nextExpiry.days === 0 ? t('stats.nextToday') : t('stats.nextDays', { n: nextExpiry.days }), n: nextExpiry.count }) }}</span>
      <svg class="inline-icon" width="13" height="13"><use href="#i-chevron-right"/></svg>
    </button>
  </div>

  <div class="sv-card" ref="listSectionRef">
    <div class="sv-card-header sv-card-header-row">
      <span>{{ t('list.header') }}</span>
      <span v-if="savedFlash" :key="savedFlash" class="sv-saved" role="status"><svg class="inline-icon ok" width="13" height="13"><use href="#i-check"/></svg>{{ t('saved') }}</span>
    </div>

    <div class="sv-list-toolbar">
      <button type="button" class="sv-btn sv-btn-outline" @click="exportListText">{{ t('export.btn') }}</button>
      <button type="button" class="sv-btn sv-btn-outline" :disabled="activeItemsForIcs.length === 0" @click="exportAllIcs">{{ t('actions.exportAllIcs') }}</button>
      <button type="button" class="sv-btn sv-btn-outline" :class="{ active: bulkMode }" :aria-pressed="bulkMode" @click="toggleBulkMode">{{ bulkMode ? t('bulk.exit') : t('bulk.enter') }}</button>
    </div>

    <div class="sv-filter-block">
      <input type="text" v-model="searchQuery" class="sv-search-input" :placeholder="t('list.searchPlaceholder')" :aria-label="t('list.searchPlaceholder')">
      <div class="sv-area-row">
        <span class="sv-area-row-label"><svg class="inline-icon" width="16" height="16"><use href="#sv-i-map"/></svg> {{ t('item.area') }}</span>
        <select class="sv-area-select" v-model="listAreaFilter">
          <option value="all">{{ t('list.areaFilterAll') }}</option>
          <option v-for="a in areaOptions" :key="a.value" :value="a.value">{{ optLabel(a) }}</option>
        </select>
      </div>
      <div class="sv-filter-row">
        <button v-for="f in filterOptions" :key="f.value" type="button" class="sv-pill sv-filter-pill"
                :class="{ active: isGenreFilterActive(f.value) }"
                :style="isGenreFilterActive(f.value) ? { background: f.color } : {}"
                :aria-pressed="isGenreFilterActive(f.value)"
                @click="toggleGenreFilter(f.value)">
          {{ optLabel(f) }}
        </button>
      </div>
      <div class="sv-area-row">
        <span class="sv-area-row-label"><svg class="inline-icon" width="16" height="16"><use href="#sv-i-sort"/></svg> {{ t('filter.sortLabel') }}</span>
        <select class="sv-area-select" v-model="sortMode">
          <option v-for="o in sortOptions" :key="o" :value="o">{{ t('sort.' + o) }}</option>
        </select>
      </div>
      <div class="sv-filter-summary">
        <span>{{ t('filter.summary', { shown: sortedPlacedItems.length, total: placedItems.length }) }}<template v-if="activeFilterCount">・{{ t('filter.activeCount', { n: activeFilterCount }) }}</template></span>
        <button type="button" class="sv-btn sv-btn-outline" :disabled="!hasActiveFilters" @click="clearAllFilters">{{ t('list.clearFilters') }}</button>
      </div>
    </div>

    <div v-if="statusFilter" class="sv-bulk-bar sv-quick-filter" :class="'is-' + statusFilter">
      <span>{{ statusFilter === 'warning' ? t('quickFilter.expiringSoonNotice') : t('stats.filtering', { label: t(statLabelOf(statusFilter)) }) }}</span>
      <button type="button" class="sv-btn sv-btn-fill" @click="statusFilter = null">{{ t('stats.clearFilter') }}</button>
    </div>

    <div v-if="bulkMode" class="sv-bulk-bar">
      <span>{{ t('bulk.selectedCount', { n: selectedIds.length }) }}</span>
      <template v-if="confirmBulkDelete">
        <span class="sv-confirm-text">{{ t('bulk.deleteConfirm', { n: selectedIds.length }) }}</span>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="sv-action-btn sv-action-del" @click="bulkDelete">{{ t('actions.delete') }}</button>
          <button type="button" class="sv-action-btn sv-action-susp" @click="confirmBulkDelete = false">{{ t('actions.cancel') }}</button>
        </div>
      </template>
      <div v-else style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="sv-btn sv-btn-fill" @click="selectAllVisible">{{ allVisibleSelected ? t('bulk.deselectAll') : t('bulk.selectAll') }}</button>
        <button type="button" class="sv-btn sv-btn-primary" :disabled="selectedIds.length === 0" @click="bulkRePlace"><svg class="inline-icon" width="15" height="15"><use href="#i-sync"/></svg> {{ t('bulk.rePlaceSelected') }}</button>
        <button type="button" class="sv-btn sv-btn-fill" :disabled="selectedIds.length === 0" @click="bulkSuspend"><svg class="inline-icon" width="15" height="15"><use href="#sv-i-box"/></svg> {{ t('bulk.suspendSelected') }}</button>
        <button type="button" class="sv-btn sv-btn-fill" :disabled="!selectedIds.some(isSuspendedId)" @click="bulkUnsuspend"><svg class="inline-icon" width="15" height="15"><use href="#sv-i-play"/></svg> {{ t('bulk.unsuspendSelected') }}</button>
        <button type="button" class="sv-btn sv-btn-danger" :disabled="selectedIds.length === 0" @click="confirmBulkDelete = true"><svg class="inline-icon" width="15" height="15"><use href="#i-trash"/></svg> {{ t('bulk.deleteSelected') }}</button>
      </div>
    </div>

    <div v-if="placedItems.length === 0" class="sv-empty" v-html="t('list.emptyAll')"></div>
    <div v-else-if="sortedPlacedItems.length === 0" class="sv-empty">{{ t('list.emptyFiltered') }}</div>

    <template v-for="grp in groupedItems" :key="grp.key">
      <div class="sv-group-head" :class="'is-' + grp.key" :id="'sv-group-' + grp.key">
        <span class="sv-group-dot"></span>{{ t('group.' + grp.key) }}<span class="sv-group-count">{{ t('group.count', { n: grp.items.length }) }}</span>
      </div>
      <div v-for="item in grp.items" :key="item.id" :id="'share-item-card-' + item.id"
           class="sv-item-card" :class="['is-' + statusOf(item), { 'is-highlighted': highlightedItemId === item.id, 'is-new': isNew(item.id), 'is-selected': bulkMode && isSelected(item.id) }]">
        <div class="sv-sum" @click="onSummaryClick(item.id)">
          <input v-if="bulkMode" type="checkbox" class="sv-bulk-checkbox" :checked="isSelected(item.id)" :aria-label="t('bulk.selectItem')" @click.stop @change="toggleSelected(item.id)">
          <button v-if="item.thumbnail" type="button" class="sv-sum-thumb-btn" :aria-label="t('photo.open')" @click.stop="openPhoto(item)"><img :src="item.thumbnail" class="sv-sum-thumb" :alt="t('item.thumbnailAlt')"></button>
          <div class="sv-sum-body">
            <div class="sv-sum-memo" :class="{ 'is-empty': !(item.memo && item.memo.trim()) }"><span v-if="isNew(item.id)" class="sv-new-badge">{{ t('item.newBadge') }}</span>{{ item.memo && item.memo.trim() ? item.memo.trim() : t('item.noMemo') }}</div>
            <div v-if="(item.genres && item.genres.length) || item.area" class="sv-sum-meta">
              <span v-for="g in item.genres" :key="g" class="sv-sum-genre"><i :style="{ background: genreColor(g) }"></i>{{ genreLabel(g) }}</span>
              <span v-if="item.area" class="sv-sum-area"><svg class="inline-icon" width="12" height="12"><use href="#sv-i-map"/></svg>{{ areaLabel(item.area) }}</span>
            </div>
          </div>
          <div class="sv-sum-side">
            <span v-if="item.isSuspended" class="sv-badge sv-badge-lg sv-badge-gray">{{ t('badge.suspended') }}</span>
            <span v-else :class="['sv-badge', 'sv-badge-lg', badgeClass(item)]">{{ badgeText(item) }}</span>
            <span v-if="!item.isSuspended" class="sv-sum-expiry">{{ t('item.until', { date: shortExpiry(item.placedDate) }) }}</span>
          </div>
        </div>
        <div v-if="!bulkMode" class="sv-quick">
          <button v-if="item.isSuspended" type="button" class="sv-quick-btn is-unsusp" :title="t('actions.unsuspendTitle')" @click="unsuspendItem(item.id)"><svg class="inline-icon" width="14" height="14"><use href="#sv-i-play"/></svg>{{ t('actions.unsuspend') }}</button>
          <button type="button" class="sv-quick-btn is-renew" :title="t('actions.replaceTitle')" @click="rePlaceItem(item.id)"><svg class="inline-icon" width="14" height="14"><use href="#i-sync"/></svg>{{ t('actions.replace') }}</button>
          <button v-if="!item.isSuspended" type="button" class="sv-quick-btn" @click="suspendItem(item.id)"><svg class="inline-icon" width="14" height="14"><use href="#sv-i-box"/></svg>{{ t('actions.suspend') }}</button>
          <button type="button" class="sv-quick-btn is-edit" :aria-label="t('item.editLabel', { memo: item.memo && item.memo.trim() ? item.memo.trim() : t('item.noMemo') })" @click="openEdit(item.id)"><svg class="inline-icon" width="14" height="14"><use href="#i-edit"/></svg>{{ t('item.edit') }}</button>
        </div>
      </div>
    </template>

    <div class="sv-add-sticky">
      <button v-if="lastCondLabel" type="button" class="sv-add-same" @click="openAdd({ same: true })"><svg class="inline-icon" width="14" height="14"><use href="#sv-i-plus"/></svg>{{ t('actions.addSame', { label: lastCondLabel }) }}</button>
      <button type="button" class="sv-btn-cta" @click="openAdd()"><svg class="inline-icon" width="15" height="15"><use href="#sv-i-plus"/></svg> {{ t('actions.addNew') }}</button>
    </div>
  </div>

  <div class="sv-card">
    <div class="sv-card-header sv-cal-header-row" role="button" tabindex="0"
         :aria-expanded="!calendarCollapsed" :aria-label="calendarCollapsed ? t('calendar.expand') : t('calendar.collapse')"
         @click="toggleCalendarCollapsed" @keydown.enter="toggleCalendarCollapsed" @keydown.space.prevent="toggleCalendarCollapsed">
      <span>{{ t('calendar.header') }}</span>
      <span class="sv-cal-caret" :class="{ 'is-expanded': !calendarCollapsed }"><svg class="inline-icon" width="13" height="13"><use href="#i-chevron-right"/></svg></span>
    </div>
    <template v-if="!calendarCollapsed">
      <div v-if="!hasAnyCalendarEvents" class="sv-cal-empty">{{ t('calendar.emptyAll') }}</div>
      <template v-else>
        <div class="sv-cal-nav">
          <button type="button" class="sv-cal-nav-btn" :aria-label="t('calendar.prevMonth')" @click="goToPrevMonth">‹</button>
          <div class="sv-cal-month-label">{{ calendarMonthLabel }}</div>
          <button type="button" class="sv-cal-nav-btn" :aria-label="t('calendar.nextMonth')" @click="goToNextMonth">›</button>
        </div>
        <div class="sv-cal-today-row">
          <button type="button" class="sv-btn sv-btn-outline" :disabled="isCurrentMonthShown" @click="goToCurrentMonth">{{ t('calendar.today') }}</button>
        </div>
        <p v-if="listAreaFilter !== 'all'" class="sv-cal-filter-note"><svg class="inline-icon" width="13" height="13"><use href="#sv-i-map"/></svg>{{ t('calendar.filterNote', { area: areaLabel(listAreaFilter) }) }}</p>
        <div class="sv-cal-grid">
          <div v-for="wd in calendarWeekdayLabels" :key="wd" class="sv-cal-weekday">{{ wd }}</div>
          <template v-for="(cell, idx) in calendarCells" :key="idx">
            <div v-if="!cell" class="sv-cal-day sv-cal-day-empty"></div>
            <button v-else type="button" class="sv-cal-day"
                    :class="{ 'is-today': cell.isToday, 'has-events': cell.items.length > 0, 'is-selected': selectedCalendarDate === cell.key }"
                    :disabled="cell.items.length === 0"
                    @click="selectCalendarDay(cell)">
              <span class="sv-cal-day-num">{{ cell.day }}</span>
              <span v-if="cell.items.length >= 2" class="sv-cal-day-count" :style="{ background: calendarSeverityColor(cell.severity) }" :title="t('calendar.countTitle', { n: cell.items.length })">{{ cell.items.length }}</span>
              <span v-else-if="cell.items.length" class="sv-cal-day-dot" :style="{ background: calendarSeverityColor(cell.severity) }"></span>
            </button>
          </template>
        </div>
        <div class="sv-cal-legend">
          <span><span class="sv-cal-legend-dot" style="background: var(--red);"></span>{{ t('calendar.legendPast') }}</span>
          <span><span class="sv-cal-legend-dot" style="background: var(--orange);"></span>{{ t('calendar.legendSoon') }}</span>
          <span><span class="sv-cal-legend-dot" style="background: var(--green);"></span>{{ t('calendar.legendLater') }}</span>
        </div>
        <div v-if="selectedCalendarDate && selectedDayItems.length" class="sv-cal-detail">
          <div class="sv-cal-detail-header">{{ selectedCalendarDateLabel }}</div>
          <div v-for="di in selectedDayItems" :key="di.id" class="sv-cal-detail-item">
            <span class="sv-cal-detail-dot"></span>
            <span class="sv-cal-detail-memo">{{ di.memo && di.memo.trim() ? di.memo.trim() : t('export.noMemo') }}</span>
            <span v-if="di.area" class="sv-badge sv-badge-gray">{{ areaLabel(di.area) }}</span>
            <button type="button" class="sv-action-btn sv-action-jump" @click="jumpToListItem(di.id)">{{ t('calendar.jumpToList') }}</button>
          </div>
        </div>
        <div v-else class="sv-cal-hint">{{ t('calendar.noSelection') }}</div>
      </template>
    </template>
  </div>

  <!-- 称号の一覧は称号一覧（#/titles）へ移した（2026-11-06）。ここには獲得数の案内だけを出す -->
  <div class="sv-titles-link" v-html="titlesLinkMarkup"></div>


  <!-- 登録・編集のシート（2026-12-20〜。カードの中で開閉する編集をやめ、ここに集めた）。
       .modal-overlay/.modal-card は js/sheet-engine.js が下へ引いて閉じる動きを付ける。カード要素は常に置いたままにする（エンジンが要素を覚えるため） -->
  <div id="svSheetOverlay" class="modal-overlay sv-sheet-overlay" :class="{ open: sheetOpen }" @click.self="closeSheet()">
    <div class="modal-card sv-sheet" role="dialog" aria-modal="true" aria-labelledby="svSheetTitle">
      <template v-if="sheet && sf">
        <div class="sv-sheet-head">
          <h2 id="svSheetTitle" class="sv-sheet-title">{{ sheet.mode === 'add' ? t('sheet.addTitle') : t('sheet.editTitle') }}</h2>
          <button type="button" class="sv-sheet-x" :aria-label="t('photo.close')" @click="closeSheet()"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></button>
        </div>
        <p v-if="sheet.mode === 'add' && sheet.restored" class="sv-sheet-restored">
          <span>{{ t('sheet.restored') }}</span>
          <button type="button" class="sv-sheet-link" @click="clearDraft">{{ t('sheet.clearDraft') }}</button>
        </p>

        <label class="sv-field-label" for="svSheetMemo">{{ t('sheet.memoLabel') }}</label>
        <input id="svSheetMemo" ref="sheetMemoRef" type="text" v-model="sf.memo" :placeholder="t('item.memoPlaceholder')" class="sv-sheet-memo" enterkeyhint="done" @keydown.enter.prevent="onSheetEnter">

        <div class="sv-field-label">{{ t('sheet.photoLabel') }}</div>
        <div class="sv-sheet-photo">
          <template v-if="sf.thumbnail">
            <button type="button" class="sv-sum-thumb-btn" :aria-label="t('photo.open')" @click="openPhoto(sf)"><img :src="sf.thumbnail" class="sv-thumb" :alt="t('item.thumbnailAlt')"></button>
            <label class="sv-chip-btn"><svg class="inline-icon" width="14" height="14"><use href="#sv-i-image"/></svg>{{ t('actions.changePhoto') }}<input type="file" accept="image/*" hidden @change="onSheetPhoto"></label>
            <button type="button" class="sv-chip-btn is-quiet" @click="sf.thumbnail = null">{{ t('actions.removePhoto') }}</button>
          </template>
          <label v-else class="sv-chip-btn"><svg class="inline-icon" width="14" height="14"><use href="#sv-i-image"/></svg>{{ t('actions.addPhoto') }}<input type="file" accept="image/*" hidden @change="onSheetPhoto"></label>
        </div>

        <div class="sv-field-label">{{ t('sheet.genreLabel') }}</div>
        <div class="sv-genre-selector">
          <button v-for="g in genreOptions" :key="g.value" type="button" class="sv-pill sv-genre-pill"
                  :class="{ active: isGenreActive(sf, g.value) }"
                  :style="isGenreActive(sf, g.value) ? { background: g.color } : {}"
                  :aria-pressed="isGenreActive(sf, g.value)"
                  @click="toggleSheetGenre(g.value)">{{ optLabel(g) }}</button>
        </div>

        <div class="sv-area-row">
          <span class="sv-area-row-label"><svg class="inline-icon" width="16" height="16"><use href="#sv-i-map"/></svg> {{ t('item.area') }}</span>
          <select class="sv-area-select" v-model="sf.area">
            <option v-for="a in areaOptions" :key="a.value" :value="a.value">{{ optLabel(a) }}</option>
          </select>
        </div>

        <div class="sv-date-inputs">
          <div class="sv-date-box">
            <span class="sv-date-label">{{ t('item.placedDate') }}</span>
            <input type="date" :value="formatDateForInput(sf.placedDate)" @input="setSheetDate($event.target.value)">
          </div>
          <div class="sv-date-box sv-date-box-end">
            <span class="sv-date-label">{{ t('item.expiryDate') }}</span>
            <div class="sv-date-val">{{ getExpiryDateString(sf.placedDate) }}</div>
          </div>
        </div>

        <template v-if="sheet.mode === 'add'">
          <p class="sv-sheet-preview" :class="'is-' + sheetPreview.tone">{{ sheetPreview.text }}</p>
          <button type="button" class="sv-btn-cta sv-sheet-submit" @click="submitAdd"><svg class="inline-icon" width="16" height="16"><use href="#i-check"/></svg> {{ t('sheet.submit') }}</button>
          <button type="button" class="sv-sheet-cancel" @click="cancelAdd">{{ t('actions.cancel') }}</button>
        </template>
        <template v-else>
          <div class="sv-sheet-actions">
            <template v-if="confirmDeleteId === sf.id">
              <span class="sv-confirm-text">{{ t('actions.deleteConfirm') }}</span>
              <button type="button" class="sv-action-btn sv-action-del" @click="sheetDelete">{{ t('actions.delete') }}</button>
              <button type="button" class="sv-action-btn sv-action-susp" @click="confirmDeleteId = null">{{ t('actions.cancel') }}</button>
            </template>
            <template v-else>
              <button type="button" class="sv-action-btn sv-action-renew" :title="t('actions.replaceTitle')" @click="sheetAct('replace')"><svg class="inline-icon" width="15" height="15"><use href="#i-sync"/></svg> {{ t('actions.replace') }}</button>
              <button v-if="!sf.isSuspended" type="button" class="sv-action-btn sv-action-susp" @click="sheetAct('suspend')"><svg class="inline-icon" width="15" height="15"><use href="#sv-i-box"/></svg> {{ t('actions.suspend') }}</button>
              <button v-else type="button" class="sv-action-btn sv-action-unsusp" :title="t('actions.unsuspendTitle')" @click="sheetAct('unsuspend')"><svg class="inline-icon" width="15" height="15"><use href="#sv-i-play"/></svg> {{ t('actions.unsuspend') }}</button>
              <button type="button" class="sv-action-btn sv-action-dup" :title="t('actions.duplicateTitle')" @click="openDuplicate"><svg class="inline-icon" width="15" height="15"><use href="#i-copy"/></svg> {{ t('actions.duplicate') }}</button>
              <button type="button" class="sv-action-btn sv-action-ics" @click="exportItemIcs(sf)"><svg class="inline-icon" width="15" height="15"><use href="#i-calendar"/></svg> {{ t('actions.exportIcs') }}</button>
              <button type="button" class="sv-action-btn sv-action-del" @click="confirmDeleteId = sf.id"><svg class="inline-icon" width="15" height="15"><use href="#i-trash"/></svg> {{ t('actions.delete') }}</button>
            </template>
          </div>
          <p class="sv-sheet-autosave">{{ t('sheet.autosave') }}</p>
          <button type="button" class="sv-btn-cta sv-sheet-submit" @click="closeSheet()">{{ t('sheet.done') }}</button>
        </template>
      </template>
    </div>
  </div>

  <div class="sv-snack-wrap" aria-live="polite">
    <div v-if="snack" :key="snack.seq" class="sv-snack" :class="{ 'is-error': snack.error }">
      <span class="sv-snack-text">{{ snack.text }}</span>
      <button v-if="snack.undo" type="button" class="sv-snack-btn" @click="runUndo">{{ t('toast.undo') }}</button>
    </div>
  </div>

  <div v-if="photoView" class="sv-photo-overlay" :class="{ 'is-closing': photoClosing }" @click.self="closePhoto" @animationend="onPhotoAnimEnd">
    <div class="sv-photo-frame" role="dialog" aria-modal="true" :aria-label="photoView.alt">
      <img :src="photoView.src" :alt="photoView.alt">
      <button type="button" class="sv-photo-close" :aria-label="t('photo.close')" @click="closePhoto"><svg class="inline-icon" width="18" height="18"><use href="#i-close"/></svg></button>
    </div>
  </div>
</div>
`;

/* ================================================================
   setup()：元ファイル4732-5408行相当（データ層・カレンダー・称号・
   一括操作・.ics書き出し等）。テーマ/言語/サイドバー/プロフィール表示は
   前述の理由によりここでは扱わない。
   ================================================================ */
function buildSetup(Vue, opts = {}) {
  const { ref, computed, onMounted, onUnmounted, watch, nextTick } = Vue;

  return function setup() {
    const placedItems = ref([]);
    const uuid = () => crypto.randomUUID();

    // 🔒 データの読み込み（旧形式からの移行ロジックを含む）
    const load = () => {
      const saved = localStorage.getItem(nsKey('sky_tracker_storage'));
      if (saved) {
        try {
          const decoded = JSON.parse(saved);
          if (Array.isArray(decoded.placedItems)) {
            placedItems.value = decoded.placedItems.reduce((acc, item) => {
              if (!item || typeof item !== 'object') return acc;
              try {
                const { genre, genres, ...rest } = item;
                acc.push({
                  ...rest,
                  placedDate: new Date(item.placedDate),
                  isSuspended: item.isSuspended || false,
                  // 旧データ(単一ジャンル)は配列に変換して引き継ぐ
                  genres: genres || (genre ? [genre] : []),
                  // エリアタグ・サムネイルは後から追加した任意項目のため、
                  // これらを持たない旧データでは明示的に空値を補う
                  area: rest.area || '',
                  thumbnail: rest.thumbnail || null,
                });
              } catch (e) { /* このエントリのみ読み飛ばす */ }
              return acc;
            }, []);
          }
        } catch (e) {
          placedItems.value = [];
        }
      }
    };

    // 💾 データの保存
    const save = () => {
      const saved = localStorage.getItem(nsKey('sky_tracker_storage'));
      let currentData = {};
      if (saved) {
        try { currentData = JSON.parse(saved); } catch (e) { currentData = {}; }
      }
      currentData.placedItems = placedItems.value;
      try {
        localStorage.setItem(nsKey('sky_tracker_storage'), JSON.stringify(currentData));
      } catch (e) {
        showSnack(t('toast.saveFailed'), { error: true, ms: 6000 });
        return false;
      }
      notifyChanged(); // お知らせの「期限が近い創作物」とドックの件数を数え直す
      return true;
    };

    // 🔔 画面の下に出す知らせ（「元に戻す」付きにもできる）。称号の獲得トーストとは別
    const snack = ref(null);
    let snackSeq = 0;
    let snackTimer = null;
    let undoSnapshot = null; // 取り消し用（メモリ上だけ）
    const showSnack = (text, { undo = null, error = false, ms = 2600 } = {}) => {
      undoSnapshot = undo;
      snack.value = { seq: ++snackSeq, text, undo: !!undo, error };
      clearTimeout(snackTimer);
      snackTimer = setTimeout(() => { snack.value = null; undoSnapshot = null; }, ms);
    };

    // 💾 保存表示（自動保存の後、入力が落ち着いてから控えめに出す。開いた直後の読み込みでは出さない）
    const savedFlash = ref(0);
    let saveReady = false;
    let savedTimer = null;
    let savedHideTimer = null;
    const flashSaved = () => {
      clearTimeout(savedTimer);
      savedTimer = setTimeout(() => {
        savedFlash.value += 1;
        clearTimeout(savedHideTimer);
        savedHideTimer = setTimeout(() => { savedFlash.value = 0; }, 2200);
      }, 800);
    };

    const getDaysLeft = (placedDate) => {
      const today = new Date();
      const expiry = new Date(placedDate); expiry.setDate(expiry.getDate() + 14);
      const todayUTC = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
      const expiryUTC = Date.UTC(expiry.getFullYear(), expiry.getMonth(), expiry.getDate());
      return Math.ceil((expiryUTC - todayUTC) / (1000 * 60 * 60 * 24));
    };

    const getExpiryDateString = (placedDate) => {
      const expiry = new Date(placedDate); expiry.setDate(expiry.getDate() + 14);
      return expiry.toLocaleDateString(CURRENT_LANG === 'en' ? 'en-US' : 'ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' });
    };

    const activeGenres = ref(new Set());
    const isGenreFilterActive = (value) => (value === 'all' ? activeGenres.value.size === 0 : activeGenres.value.has(value));
    const toggleGenreFilter = (value) => {
      if (value === 'all') { activeGenres.value.clear(); return; }
      if (activeGenres.value.has(value)) activeGenres.value.delete(value);
      else activeGenres.value.add(value);
    };

    const listAreaFilter = ref('all');

    // 並び順（表示だけの設定。shareViewPrefs_v1。保存データの並びは変えない）
    const SORT_OPTIONS = ['daysLeft', 'newest', 'area', 'memo'];
    const PREFS_KEY = 'shareViewPrefs_v1';
    const loadPrefs = () => { try { const v = JSON.parse(localStorage.getItem(nsKey(PREFS_KEY))); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
    const sortMode = ref(SORT_OPTIONS.includes(loadPrefs().sort) ? loadPrefs().sort : 'daysLeft');
    watch(sortMode, (v) => {
      try { localStorage.setItem(nsKey(PREFS_KEY), JSON.stringify({ ...loadPrefs(), sort: v })); } catch (e) { /* 表示の設定なので保存できなくても続ける */ }
    });
    const searchQuery = ref('');

    const isGenreActive = (item, value) => {
      if (value === '') return !item.genres || item.genres.length === 0;
      return !!(item.genres && item.genres.includes(value));
    };

    const toggleItemGenre = (id, genre) => {
      const item = placedItems.value.find((i) => i.id === id);
      if (!item) return;
      if (genre === '') { item.genres = []; return; }
      if (!item.genres) item.genres = [];
      const idx = item.genres.indexOf(genre);
      if (idx === -1) item.genres.push(genre);
      else item.genres.splice(idx, 1);
    };

    // 状態の絞り込み（統計の4つの箱と一覧のバーで共通の1つの状態）。null＝絞り込みなし
    const STATUS_KEYS = ['expired', 'warning', 'active', 'pending'];
    const statusFilter = ref(null);
    const statusOf = (item) => {
      if (item.isSuspended) return 'pending';
      const days = getDaysLeft(item.placedDate);
      if (days < 0) return 'expired';
      if (days <= 3) return 'warning';
      return 'active';
    };
    // 旧来の「期限間近だけ表示」は statusFilter==='warning' と同じもの
    const expiringSoonOnly = computed({
      get: () => statusFilter.value === 'warning',
      set: (v) => { statusFilter.value = v ? 'warning' : (statusFilter.value === 'warning' ? null : statusFilter.value); },
    });

    const filteredPlacedItems = computed(() => {
      let list = placedItems.value;
      if (activeGenres.value.size > 0) {
        const selected = [...activeGenres.value];
        list = list.filter((item) => selected.some((g) => (g === '' ? (!item.genres || item.genres.length === 0) : (item.genres && item.genres.includes(g)))));
      }
      if (listAreaFilter.value !== 'all') list = list.filter((item) => (item.area || '') === listAreaFilter.value);
      if (statusFilter.value) list = list.filter((item) => statusOf(item) === statusFilter.value);
      const q = searchQuery.value.trim().toLowerCase();
      if (q) list = list.filter((item) => (item.memo || '').toLowerCase().includes(q));
      return list;
    });

    const activeFilterCount = computed(() => (activeGenres.value.size > 0 ? 1 : 0) + (listAreaFilter.value !== 'all' ? 1 : 0) + (searchQuery.value.trim() !== '' ? 1 : 0) + (statusFilter.value ? 1 : 0));
    const hasActiveFilters = computed(() => activeFilterCount.value > 0);
    const clearAllFilters = () => {
      activeGenres.value.clear();
      listAreaFilter.value = 'all';
      searchQuery.value = '';
      statusFilter.value = null;
    };

    // 表示上の並び（保存データの配列順は変えない）。状態ごとのグループに分け、
    // グループ内は残り日数の少ない順、保留中は設置日の新しい順
    const groupedItems = computed(() => {
      const buckets = { expired: [], warning: [], active: [], pending: [] };
      filteredPlacedItems.value.forEach((item) => { buckets[statusOf(item)].push(item); });
      const areaIdx = (it) => { const i = AREA_OPTIONS.findIndex((o) => o.value && o.value === it.area); return i === -1 ? 99 : i; };
      const memoOf = (it) => (it.memo || '').trim();
      const byDays = (a, b) => getDaysLeft(a.placedDate) - getDaysLeft(b.placedDate);
      const byNewest = (a, b) => new Date(b.placedDate) - new Date(a.placedDate);
      const cmp = {
        daysLeft: null, // 既定: 残り日数の少ない順（保留中は設置日の新しい順）
        newest: byNewest,
        area: (a, b) => (areaIdx(a) - areaIdx(b)) || byDays(a, b),
        memo: (a, b) => {
          const ma = memoOf(a), mb = memoOf(b);
          if (!ma !== !mb) return ma ? -1 : 1; // メモの無いものは最後
          return ma.localeCompare(mb, CURRENT_LANG === 'en' ? 'en' : 'ja') || byDays(a, b);
        },
      }[sortMode.value];
      STATUS_KEYS.forEach((k) => {
        if (cmp) buckets[k].sort(cmp);
        else if (k === 'pending') buckets[k].sort(byNewest);
        else buckets[k].sort(byDays);
      });
      return STATUS_KEYS.filter((k) => buckets[k].length).map((k) => ({ key: k, items: buckets[k] }));
    });
    const sortedPlacedItems = computed(() => groupedItems.value.flatMap((g) => g.items));

    const STAT_BOXES = [
      { key: 'active', label: 'stats.active', color: 'var(--green)' },
      { key: 'warning', label: 'stats.warning', color: 'var(--orange)' },
      { key: 'pending', label: 'stats.pending', color: 'var(--text-2)' },
      { key: 'expired', label: 'stats.expired', color: 'var(--red)' },
    ];
    const statLabelOf = (key) => (STAT_BOXES.find((b) => b.key === key) || {}).label || '';
    const scrollToList = () => nextTick(() => {
      if (listSectionRef.value && listSectionRef.value.scrollIntoView) listSectionRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    const toggleStatusFilter = (key) => {
      if (statusFilter.value === key) { statusFilter.value = null; return; }
      statusFilter.value = key;
      scrollToList();
    };

    // 次の消滅（保留・期限切れを除いた一番近い日）。日数は getDaysLeft() をそのまま使う
    const nextExpiry = computed(() => {
      let min = Infinity; let count = 0; let sample = null;
      placedItems.value.forEach((item) => {
        if (item.isSuspended) return;
        const d = getDaysLeft(item.placedDate);
        if (d < 0) return;
        if (d < min) { min = d; count = 1; sample = item; } else if (d === min) count++;
      });
      if (!sample) return null;
      return { days: min, count, date: shortExpiry(sample.placedDate), group: min <= 3 ? 'warning' : 'active' };
    });
    const jumpToGroup = (key) => {
      if (statusFilter.value && statusFilter.value !== key) statusFilter.value = null;
      nextTick(() => {
        let el = document.getElementById('sv-group-' + key);
        if (!el) { clearAllFilters(); }
        nextTick(() => {
          el = document.getElementById('sv-group-' + key);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
    };

    // 登録したばかりの印（メモリ上だけ。ほかの画面へ移るか読み直すと消える）
    const newIds = ref([]);
    const isNew = (id) => newIds.value.includes(id);
    // 一括操作の間は、行を押すと選択の切り替え。それ以外は編集のシートを開く
    const onSummaryClick = (id) => { if (bulkMode.value) toggleSelected(id); else openEdit(id); };

    const genreColor = (g) => { const o = GENRE_OPTIONS.find((x) => x.value === g); return o ? o.color : '#757579'; };
    const genreLabel = (g) => { const o = GENRE_OPTIONS.find((x) => x.value === g); return o ? optLabel(o) : g; };
    const badgeClass = (item) => { const d = getDaysLeft(item.placedDate); return d < 0 ? 'sv-badge-red' : (d <= 3 ? 'sv-badge-yellow' : 'sv-badge-green'); };
    const badgeText = (item) => {
      const d = getDaysLeft(item.placedDate);
      return d < 0 ? t('badge.expired') : (d === 0 ? t('badge.dueToday') : t('badge.daysLeft', { n: d }));
    };
    // 要約に出す短い消滅日（例: 12/9（水））
    const shortExpiry = (placedDate) => {
      const e = new Date(placedDate); e.setDate(e.getDate() + 14);
      if (CURRENT_LANG === 'en') return e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' });
      return (e.getMonth() + 1) + '/' + e.getDate() + '（' + '日月火水木金土'[e.getDay()] + '）';
    };

    const stats = computed(() => {
      let active = 0; let warning = 0; let pending = 0; let expired = 0;
      placedItems.value.forEach((item) => {
        if (item.isSuspended) { pending++; } else {
          const days = getDaysLeft(item.placedDate);
          if (days < 0) expired++;
          else if (days <= 3) warning++;
          else active++;
        }
      });
      return { active, warning, pending, expired };
    });

    const formatDateForInput = (date) => {
      if (!date || isNaN(date.getTime())) return '';
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const updateItemDate = (id, dateString) => {
      if (!dateString) return;
      const item = placedItems.value.find((i) => i.id === id);
      if (item) {
        const [year, month, day] = dateString.split('-').map(Number);
        item.placedDate = new Date(year, month - 1, day);
      }
    };

    // 🏆 称号(実績)。累計追加数(lifetimeCreated)はハイウォーターマークで
    // 一方向にしか増やさない(削除しても減らない)
    const titlesData = ref({ lifetimeCreated: 0, earned: [] });
    const titleToasts = ref([]);
    let titleToastSeq = 0;

    const loadTitles = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(nsKey(TITLES_KEY)));
        if (saved && typeof saved === 'object') {
          titlesData.value = {
            lifetimeCreated: Number(saved.lifetimeCreated) || 0,
            earned: Array.isArray(saved.earned) ? saved.earned : [],
          };
        }
      } catch (e) { /* noop */ }
    };
    const saveTitles = () => { localStorage.setItem(nsKey(TITLES_KEY), JSON.stringify(titlesData.value)); };

    const earnedTitleList = computed(() => {
      const earnedIds = new Set(titlesData.value.earned.map((e) => e.id));
      return TITLES.filter((ti) => earnedIds.has(ti.id));
    });
    // 称号一覧への案内（獲得した称号が増えると描き直す）
    const titlesLinkMarkup = computed(() => { void earnedTitleList.value.length; return titlesLinkHtml('share', 'in-share'); });
    const titleChipList = computed(() => {
      const earnedIds = new Set(titlesData.value.earned.map((e) => e.id));
      return TITLES.map((ti) => ({ ...ti, earned: earnedIds.has(ti.id) }));
    });

    const showTitleToast = (title) => {
      const seq = ++titleToastSeq;
      titleToasts.value.push({ seq, icon: title.icon, name: t('titles.' + title.id + '.name') });
      setTimeout(() => {
        const idx = titleToasts.value.findIndex((tt2) => tt2.seq === seq);
        if (idx !== -1) titleToasts.value.splice(idx, 1);
      }, 3600);
    };

    const checkTitles = () => {
      const earnedIds = new Set(titlesData.value.earned.map((e) => e.id));
      TITLES.forEach((title) => {
        if (titlesData.value.lifetimeCreated >= title.threshold && !earnedIds.has(title.id)) {
          titlesData.value.earned.push({ id: title.id, earnedAt: new Date().toISOString() });
          earnedIds.add(title.id);
          showTitleToast(title);
        }
      });
    };

    const bumpLifetimeCreated = () => {
      titlesData.value.lifetimeCreated += 1;
      checkTitles();
      saveTitles();
    };

    // 直前に編集したカードのエリア・ジャンル（メモリ上だけ。保存しない）
    const lastCond = ref(null);
    const rememberCond = (item) => { lastCond.value = { area: item.area || '', genres: [...(item.genres || [])] }; };
    const lastCondLabel = computed(() => {
      const c = lastCond.value;
      if (!c || (!c.area && !c.genres.length)) return '';
      return [c.area ? areaLabel(c.area) : '', ...c.genres.map((g) => genreLabel(g))].filter(Boolean).join('・');
    });

    // ── 📝 登録・編集のシート（2026-12-20〜）─────────────────────────────
    // 以前は「追加」を押した瞬間に空のカードができ、カードの開閉で中身を書く作りだった
    // （登録した手応えが無く、開いたカードを1枚ずつ閉じる手間があった）。
    // 追加は下書き（addDraft）に書いて「登録する」で初めて一覧へ入れる。編集は今のカードをその場で書き換える（従来どおり自動保存）。
    const todayDate = () => { const d = new Date(); return d; };
    const emptyDraft = () => ({ memo: '', genres: [], area: '', placedDate: todayDate(), thumbnail: null });
    const addDraft = ref(emptyDraft());
    const draftHasContent = () => !!((addDraft.value.memo || '').trim() || addDraft.value.thumbnail);
    const sheet = ref(null);      // { mode: 'add'|'edit', id?, restored?, before?, snap? }
    const sheetOpen = ref(false);
    const sheetMemoRef = ref(null);
    let sheetClearTimer = null;
    const sf = computed(() => {
      if (!sheet.value) return null;
      if (sheet.value.mode === 'add') return addDraft.value;
      return placedItems.value.find((i) => i.id === sheet.value.id) || null;
    });
    const editSig = (it) => JSON.stringify([it.memo || '', [...(it.genres || [])].sort(), it.area || '', new Date(it.placedDate).getTime(), it.thumbnail || '', !!it.isSuspended]);
    const showSheet = (state) => {
      clearTimeout(sheetClearTimer);
      confirmDeleteId.value = null;
      // 画面の下の知らせはシートのボタンに重なるので、シートを開いたら下げる
      clearTimeout(snackTimer); snack.value = null; undoSnapshot = null;
      sheet.value = state;
      sheetOpen.value = true;
      if (state.mode === 'add') {
        // 開く動き（0.32秒）が終わってから入力欄へ。途中で入れるとiOSで画面がずれる
        setTimeout(() => { if (sheetOpen.value && sheetMemoRef.value) sheetMemoRef.value.focus({ preventScroll: true }); }, 340);
      }
    };
    const openAdd = ({ same = false } = {}) => {
      if (bulkMode.value) toggleBulkMode();
      const restored = draftHasContent();
      if (!restored) addDraft.value = emptyDraft();
      addDraft.value.placedDate = restored ? addDraft.value.placedDate : todayDate();
      if (same && lastCond.value) { addDraft.value.area = lastCond.value.area; addDraft.value.genres = [...lastCond.value.genres]; }
      showSheet({ mode: 'add', restored });
    };
    const openEdit = (id) => {
      const it = placedItems.value.find((i) => i.id === id);
      if (!it) return;
      showSheet({ mode: 'edit', id, before: editSig(it), snap: snapshotOf([id], { full: true }) });
    };
    // 閉じる。編集で中身が変わっていたら「保存しました」と取り消しを出す（quiet＝別の知らせを出す操作の後）
    const closeSheet = ({ quiet = false } = {}) => {
      if (!sheetOpen.value) return;
      const st = sheet.value;
      sheetOpen.value = false;
      confirmDeleteId.value = null;
      if (st && st.mode === 'edit' && !quiet) {
        const it = placedItems.value.find((i) => i.id === st.id);
        if (it && editSig(it) !== st.before) {
          if (it.area || (it.genres && it.genres.length)) rememberCond(it);
          showSnack(t('toast.edited', { memo: memoShort(it) }), { undo: st.snap, ms: 8000 });
          flashCard(st.id);
        }
      }
      clearTimeout(sheetClearTimer);
      sheetClearTimer = setTimeout(() => { if (!sheetOpen.value) sheet.value = null; }, 380); // 閉じる動きの間は中身を残す
    };
    const memoShort = (it) => {
      const m = (it.memo || '').trim();
      if (!m) return t('item.noMemo');
      return m.length > 16 ? m.slice(0, 15) + '…' : m;
    };
    const toggleSheetGenre = (g) => {
      const it = sf.value;
      if (!it) return;
      if (g === '') { it.genres = []; return; }
      if (!it.genres) it.genres = [];
      const idx = it.genres.indexOf(g);
      if (idx === -1) it.genres.push(g); else it.genres.splice(idx, 1);
    };
    const setSheetDate = (dateString) => {
      if (!dateString || !sf.value) return;
      const [year, month, day] = dateString.split('-').map(Number);
      const d = new Date(year, month - 1, day);
      if (sheet.value.mode === 'add') {
        // 今日を選んだ時は今の時刻のまま（従来の「追加」と同じ扱い）
        const now = new Date();
        if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) { sf.value.placedDate = now; return; }
      }
      sf.value.placedDate = d;
    };
    const onSheetPhoto = (e) => {
      const target = sf.value;
      readThumb(e, (url) => { if (target) target.thumbnail = url; });
    };
    // 登録前に、いつまで掲示されるかを見せる
    const sheetPreview = computed(() => {
      const it = sf.value;
      if (!it) return { text: '', tone: 'active' };
      const d = getDaysLeft(it.placedDate);
      const date = shortExpiry(it.placedDate);
      if (d < 0) return { text: t('sheet.previewExpired', { date }), tone: 'expired' };
      return { text: t('sheet.preview', { date, n: d }), tone: d <= 3 ? 'warning' : 'active' };
    });
    // 登録した数字を一瞬はずませる（状態の箱）
    const statBump = ref({ key: null, seq: 0 });
    const flashCard = (id, ms = 2400) => {
      highlightedItemId.value = id;
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => { highlightedItemId.value = null; }, ms);
    };
    const submitAdd = () => {
      const d = addDraft.value;
      const id = uuid();
      const item = { id, memo: (d.memo || '').trim(), placedDate: new Date(d.placedDate), isSuspended: false, genres: [...(d.genres || [])], area: d.area || '', thumbnail: d.thumbnail || null };
      placedItems.value.push(item);
      bumpLifetimeCreated();
      if (item.area || item.genres.length) rememberCond(item);
      addDraft.value = emptyDraft();
      newIds.value.push(id);
      closeSheet({ quiet: true });
      // 絞り込みで隠れるなら外す
      nextTick(() => {
        if (!filteredPlacedItems.value.some((i) => i.id === id)) clearAllFilters();
        statBump.value = { key: statusOf(item), seq: statBump.value.seq + 1 };
        nextTick(() => {
          const el = document.getElementById('share-item-card-' + id);
          if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          flashCard(id, 3000);
        });
      });
      showSnack(t('toast.registered', { memo: memoShort(item), date: shortExpiry(item.placedDate) }), { undo: [{ added: id }], ms: 8000 });
    };
    const cancelAdd = () => { addDraft.value = emptyDraft(); closeSheet({ quiet: true }); };
    const clearDraft = () => { addDraft.value = emptyDraft(); if (sheet.value) sheet.value.restored = false; };
    const onSheetEnter = (e) => {
      if (e.isComposing || e.keyCode === 229) return; // 日本語の変換を確定するEnterでは登録しない
      if (sheet.value && sheet.value.mode === 'add') submitAdd(); else e.target.blur();
    };
    // 複製: 元のメモ・ジャンル・エリア・写真を下書きに写して、登録のシートに切り替える（設置日は今日）
    const openDuplicate = () => {
      const src = sf.value;
      if (!src) return;
      const st = sheet.value;
      if (st && st.mode === 'edit' && editSig(src) !== st.before) showSnack(t('toast.edited', { memo: memoShort(src) }), { undo: st.snap, ms: 8000 });
      addDraft.value = { memo: src.memo || '', genres: [...(src.genres || [])], area: src.area || '', placedDate: todayDate(), thumbnail: src.thumbnail || null };
      showSheet({ mode: 'add', restored: false, dup: true });
    };
    const sheetAct = (kind) => {
      const it = sf.value;
      if (!it) return;
      const id = it.id;
      closeSheet({ quiet: true });
      if (kind === 'replace') rePlaceItem(id);
      else if (kind === 'suspend') suspendItem(id);
      else if (kind === 'unsuspend') unsuspendItem(id);
      flashCard(id);
    };
    const sheetDelete = () => {
      const it = sf.value;
      if (!it) return;
      const id = it.id;
      closeSheet({ quiet: true });
      deleteItem(id);
    };
    const onSheetKey = (e) => { if (e.key === 'Escape' && sheetOpen.value && !photoView.value) closeSheet(); };

    // ↩️ 取り消し: 実行の直前に対象のアイテムを丸ごと控える（メモリ上だけ）。戻す時は設置日・保留・存在を元に戻す
    const snapshotOf = (ids, { full = false } = {}) => ids.map((id) => {
      const index = placedItems.value.findIndex((i) => i.id === id);
      if (index === -1) return null;
      const it = placedItems.value[index];
      return { index, full, item: { ...it, placedDate: new Date(it.placedDate), genres: [...(it.genres || [])] } };
    }).filter(Boolean);
    const runUndo = () => {
      const snap = undoSnapshot;
      if (!snap) return;
      undoSnapshot = null;
      // 登録の取り消し（{ added: id }）は、その1件を一覧から外す
      snap.filter((e) => e.added).forEach((e) => {
        removeItem(e.added);
        const ni = newIds.value.indexOf(e.added);
        if (ni !== -1) newIds.value.splice(ni, 1);
      });
      snap.filter((e) => !e.added).sort((a, b) => a.index - b.index).forEach(({ index, item, full }) => {
        const cur = placedItems.value.find((i) => i.id === item.id);
        if (cur) {
          cur.placedDate = new Date(item.placedDate); cur.isSuspended = item.isSuspended;
          // シートでの編集の取り消しは、メモ・ジャンル・エリア・写真も戻す
          if (full) { cur.memo = item.memo || ''; cur.genres = [...(item.genres || [])]; cur.area = item.area || ''; cur.thumbnail = item.thumbnail || null; }
        }
        else placedItems.value.splice(Math.min(index, placedItems.value.length), 0, { ...item, placedDate: new Date(item.placedDate), genres: [...item.genres] });
      });
      showSnack(t('toast.undone'));
    };

    const confirmDeleteId = ref(null);
    const removeItem = (id) => {
      const idx = placedItems.value.findIndex((i) => i.id === id);
      if (idx !== -1) placedItems.value.splice(idx, 1);
      if (confirmDeleteId.value === id) confirmDeleteId.value = null;
      const selIdx = selectedIds.value.indexOf(id);
      if (selIdx !== -1) selectedIds.value.splice(selIdx, 1);
    };

    const deleteItem = (id) => {
      const snap = snapshotOf([id]);
      removeItem(id);
      showSnack(t('toast.deleted'), { undo: snap, ms: 8000 });
    };
    const rePlaceItem = (id) => {
      const snap = snapshotOf([id]);
      const item = placedItems.value.find((i) => i.id === id);
      if (item) { item.placedDate = new Date(); item.isSuspended = false; showSnack(t('toast.replaced'), { undo: snap, ms: 8000 }); }
    };
    const suspendItem = (id, { quiet = false } = {}) => {
      const snap = quiet ? null : snapshotOf([id]);
      const item = placedItems.value.find((i) => i.id === id);
      if (item) { item.isSuspended = true; if (!quiet) showSnack(t('toast.suspended'), { undo: snap, ms: 8000 }); }
    };
    // 保留を解除（設置日はそのまま）
    const unsuspendItem = (id) => {
      const snap = snapshotOf([id]);
      const item = placedItems.value.find((i) => i.id === id);
      if (item) { item.isSuspended = false; showSnack(t('toast.unsuspended'), { undo: snap, ms: 8000 }); }
    };
    const isSuspendedId = (id) => { const it = placedItems.value.find((i) => i.id === id); return !!(it && it.isSuspended); };

    // 📷 写真サムネイル添付：FileReaderで読み込み→<canvas>に縮小して描画→
    // toDataURL('image/png')でdata URI化（最大辺MAX_THUMB_DIMに縮小）
    const readThumb = (e, done) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(MAX_THUMB_DIM / img.width, MAX_THUMB_DIM / img.height, 1);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          done(canvas.toDataURL('image/png'));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    };


    // ☑️ 一括操作（選択して今日再設置・保留・削除）
    const bulkMode = ref(false);
    const selectedIds = ref([]);
    const toggleBulkMode = () => {
      bulkMode.value = !bulkMode.value;
      if (!bulkMode.value) { selectedIds.value = []; confirmBulkDelete.value = false; }
    };
    const isSelected = (id) => selectedIds.value.includes(id);
    const toggleSelected = (id) => {
      const idx = selectedIds.value.indexOf(id);
      if (idx === -1) selectedIds.value.push(id);
      else selectedIds.value.splice(idx, 1);
    };
    const allVisibleSelected = computed(() => sortedPlacedItems.value.length > 0 && sortedPlacedItems.value.every((i) => selectedIds.value.includes(i.id)));
    const selectAllVisible = () => {
      const visibleIds = sortedPlacedItems.value.map((i) => i.id);
      selectedIds.value = allVisibleSelected.value ? [] : visibleIds.slice();
    };
    const bulkRePlace = () => {
      const snap = snapshotOf(selectedIds.value);
      const n = snap.length;
      selectedIds.value.forEach((id) => {
        const item = placedItems.value.find((i) => i.id === id);
        if (item) { item.placedDate = new Date(); item.isSuspended = false; }
      });
      selectedIds.value = [];
      bulkMode.value = false;
      expiringSoonOnly.value = false;
      showSnack(t('toast.bulkReplaced', { n }), { undo: snap, ms: 8000 });
    };

    const confirmBulkDelete = ref(false);
    const bulkSuspend = () => {
      const snap = snapshotOf(selectedIds.value);
      selectedIds.value.forEach((id) => suspendItem(id, { quiet: true }));
      selectedIds.value = [];
      bulkMode.value = false;
      expiringSoonOnly.value = false;
      showSnack(t('toast.bulkSuspended', { n: snap.length }), { undo: snap, ms: 8000 });
    };
    const bulkUnsuspend = () => {
      const targets = selectedIds.value.filter(isSuspendedId);
      const snap = snapshotOf(targets);
      targets.forEach((id) => { const it = placedItems.value.find((i) => i.id === id); if (it) it.isSuspended = false; });
      selectedIds.value = [];
      bulkMode.value = false;
      expiringSoonOnly.value = false;
      showSnack(t('toast.bulkUnsuspended', { n: snap.length }), { undo: snap, ms: 8000 });
    };
    const bulkDelete = () => {
      const snap = snapshotOf(selectedIds.value);
      [...selectedIds.value].forEach((id) => removeItem(id));
      selectedIds.value = [];
      bulkMode.value = false;
      confirmBulkDelete.value = false;
      expiringSoonOnly.value = false;
      showSnack(t('toast.bulkDeleted', { n: snap.length }), { undo: snap, ms: 8000 });
    };

    const listSectionRef = ref(null);
    const focusExpiringSoon = () => {
      const targetIds = placedItems.value
        .filter((item) => !item.isSuspended && getDaysLeft(item.placedDate) >= 0 && getDaysLeft(item.placedDate) <= 3)
        .map((item) => item.id);
      if (targetIds.length === 0) return;
      activeGenres.value.clear();
      listAreaFilter.value = 'all';
      searchQuery.value = '';
      statusFilter.value = 'warning';
      bulkMode.value = true;
      selectedIds.value = targetIds;
      scrollToList();
    };

    // 📅 .ics書き出し（RFC5545最低限フィールド＋前日通知のVALARM）
    const icsEscape = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const icsDateStamp = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const downloadTextFile = (filename, mime, content) => {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    };
    const buildIcsVevent = (item) => {
      const expiry = new Date(item.placedDate);
      expiry.setDate(expiry.getDate() + 14);
      expiry.setHours(0, 0, 0, 0);
      const dtEnd = new Date(expiry);
      dtEnd.setDate(dtEnd.getDate() + 1);
      const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
      const memo = item.memo && item.memo.trim() ? item.memo.trim() : t('ics.summaryFallback');
      const lines = [
        'BEGIN:VEVENT',
        'UID:' + item.id + '@share.taipak5000.github.io',
        'DTSTAMP:' + dtStamp,
        'DTSTART;VALUE=DATE:' + icsDateStamp(expiry),
        'DTEND;VALUE=DATE:' + icsDateStamp(dtEnd),
        'SUMMARY:' + icsEscape(t('ics.summary', { memo })),
        'DESCRIPTION:' + icsEscape(t('ics.description')),
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:' + icsEscape(t('ics.summary', { memo })),
        'TRIGGER:-P1D',
        'END:VALARM',
        'END:VEVENT',
      ];
      return { lines, expiry };
    };

    const exportItemIcs = (item) => {
      const { lines: veventLines, expiry } = buildIcsVevent(item);
      const lines = [
        'BEGIN:VCALENDAR', 'VERSION:2.0',
        'PRODID:-//taipak5000.github.io//share//' + (CURRENT_LANG === 'en' ? 'EN' : 'JA'),
        'CALSCALE:GREGORIAN', ...veventLines, 'END:VCALENDAR',
      ];
      downloadTextFile('sky-creation-expiry_' + icsDateStamp(expiry) + '.ics', 'text/calendar;charset=utf-8', lines.join('\r\n'));
    };

    const activeItemsForIcs = computed(() => placedItems.value.filter((item) => !item.isSuspended));
    const exportAllIcs = () => {
      const targets = activeItemsForIcs.value;
      if (targets.length === 0) return;
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//taipak5000.github.io//share//' + (CURRENT_LANG === 'en' ? 'EN' : 'JA'), 'CALSCALE:GREGORIAN'];
      targets.forEach((item) => { lines.push(...buildIcsVevent(item).lines); });
      lines.push('END:VCALENDAR');
      downloadTextFile('sky-creation-expiry-all_' + icsDateStamp(new Date()) + '.ics', 'text/calendar;charset=utf-8', lines.join('\r\n'));
    };

    const exportListText = () => {
      const lines = [t('export.header'), t('export.exportedAt') + ': ' + new Date().toLocaleString(CURRENT_LANG === 'en' ? 'en-US' : 'ja-JP'), ''];
      const list = [...placedItems.value].sort((a, b) => getDaysLeft(a.placedDate) - getDaysLeft(b.placedDate));
      list.forEach((item, idx) => {
        const genreLabels = (item.genres && item.genres.length)
          ? item.genres.map((g) => { const opt = GENRE_OPTIONS.find((o) => o.value === g); return opt ? optLabel(opt) : g; }).join(', ')
          : optLabel(GENRE_OPTIONS[0]);
        const status = item.isSuspended
          ? t('badge.suspended')
          : (getDaysLeft(item.placedDate) < 0 ? t('badge.expired') : (getDaysLeft(item.placedDate) === 0 ? t('badge.dueToday') : t('badge.daysLeft', { n: getDaysLeft(item.placedDate) })));
        lines.push((idx + 1) + '. ' + (item.memo && item.memo.trim() ? item.memo.trim() : t('export.noMemo')));
        lines.push('   ' + t('export.genreLabel') + ': ' + genreLabels);
        if (item.area) lines.push('   ' + t('export.areaLabel') + ': ' + areaLabel(item.area));
        lines.push('   ' + t('item.placedDate') + ': ' + formatDateForInput(item.placedDate));
        lines.push('   ' + t('item.expiryDate') + ': ' + getExpiryDateString(item.placedDate));
        lines.push('   ' + t('export.statusLabel') + ': ' + status);
        lines.push('');
      });
      downloadTextFile('sky-creation-list_' + icsDateStamp(new Date()) + '.txt', 'text/plain;charset=utf-8', lines.join('\n'));
    };

    // 📅 画面上の消滅カレンダー（月グリッド）
    const dateKeyOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const parseDateKey = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

    // カレンダーのエリアは一覧の絞り込み（listAreaFilter）と共通（2026-11-29に一元化）

    const expiryByDate = computed(() => {
      const map = {};
      placedItems.value.forEach((item) => {
        if (item.isSuspended) return;
        if (listAreaFilter.value !== 'all' && (item.area || '') !== listAreaFilter.value) return;
        const expiry = new Date(item.placedDate);
        expiry.setDate(expiry.getDate() + 14);
        expiry.setHours(0, 0, 0, 0);
        const key = dateKeyOf(expiry);
        if (!map[key]) map[key] = [];
        map[key].push(item);
      });
      return map;
    });
    const hasAnyCalendarEvents = computed(() => placedItems.value.some((item) => !item.isSuspended));

    const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
    const calendarMonthCursor = ref(startOfMonth(new Date()));
    const calendarMonthLabel = computed(() => calendarMonthCursor.value.toLocaleDateString(CURRENT_LANG === 'en' ? 'en-US' : 'ja-JP', { year: 'numeric', month: 'long' }));
    const calendarWeekdayLabels = computed(() => {
      const loc = CURRENT_LANG === 'en' ? 'en-US' : 'ja-JP';
      return Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(loc, { weekday: 'short' }));
    });
    const isCurrentMonthShown = computed(() => {
      const now = new Date();
      return calendarMonthCursor.value.getFullYear() === now.getFullYear() && calendarMonthCursor.value.getMonth() === now.getMonth();
    });
    const goToPrevMonth = () => {
      const d = calendarMonthCursor.value;
      calendarMonthCursor.value = new Date(d.getFullYear(), d.getMonth() - 1, 1);
      selectedCalendarDate.value = null;
    };
    const goToNextMonth = () => {
      const d = calendarMonthCursor.value;
      calendarMonthCursor.value = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      selectedCalendarDate.value = null;
    };
    const goToCurrentMonth = () => { calendarMonthCursor.value = startOfMonth(new Date()); selectedCalendarDate.value = null; };

    // 折りたたみ状態はプロフィールごとの好みとして永続化する
    const calendarCollapsed = ref(localStorage.getItem(nsKey('sky_share_calendar_collapsed')) === '1');
    const toggleCalendarCollapsed = () => {
      calendarCollapsed.value = !calendarCollapsed.value;
      localStorage.setItem(nsKey('sky_share_calendar_collapsed'), calendarCollapsed.value ? '1' : '0');
    };

    const calendarCells = computed(() => {
      const monthStart = calendarMonthCursor.value;
      const year = monthStart.getFullYear(); const month = monthStart.getMonth();
      const firstWeekday = monthStart.getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const todayKey = dateKeyOf(today);
      const cells = [];
      for (let i = 0; i < firstWeekday; i++) cells.push(null);
      for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month, day);
        const key = dateKeyOf(date);
        const items = expiryByDate.value[key] || [];
        let severity = 'none';
        if (items.length) {
          const diffDays = Math.round((date - today) / (1000 * 60 * 60 * 24));
          severity = diffDays < 0 ? 'past' : (diffDays <= 3 ? 'soon' : 'later');
        }
        cells.push({ key, day, items, severity, isToday: key === todayKey });
      }
      return cells;
    });
    const calendarSeverityColor = (severity) => {
      if (severity === 'past') return 'var(--red)';
      if (severity === 'soon') return 'var(--orange)';
      if (severity === 'later') return 'var(--green)';
      return 'transparent';
    };

    const selectedCalendarDate = ref(null);
    const selectCalendarDay = (cell) => {
      if (!cell || !cell.items.length) return;
      selectedCalendarDate.value = selectedCalendarDate.value === cell.key ? null : cell.key;
    };
    const selectedDayItems = computed(() => (selectedCalendarDate.value ? (expiryByDate.value[selectedCalendarDate.value] || []) : []));
    const selectedCalendarDateLabel = computed(() => {
      if (!selectedCalendarDate.value) return '';
      return parseDateKey(selectedCalendarDate.value).toLocaleDateString(CURRENT_LANG === 'en' ? 'en-US' : 'ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });
    });
    // エリアで絞り込むと選択中の日付に該当項目が無くなり得るため、月移動時と同様にリセットする
    watch(listAreaFilter, () => { selectedCalendarDate.value = null; });

    // 🖼️ 写真の拡大表示（保存している写真そのもの＝最大辺200pxを画面いっぱいに出す）
    const photoView = ref(null);
    const photoClosing = ref(false);
    const onPhotoKey = (e) => { if (e.key === 'Escape') closePhoto(); };
    const openPhoto = (item) => {
      if (!item.thumbnail) return;
      photoClosing.value = false;
      photoView.value = { src: item.thumbnail, alt: (item.memo && item.memo.trim()) || t('item.thumbnailAlt') };
      document.addEventListener('keydown', onPhotoKey);
    };
    const closePhoto = () => {
      if (!photoView.value) return;
      document.removeEventListener('keydown', onPhotoKey);
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { photoView.value = null; return; }
      photoClosing.value = true; // 閉じるアニメーションの後に消す（onPhotoAnimEnd）
    };
    const onPhotoAnimEnd = () => { if (photoClosing.value) { photoView.value = null; photoClosing.value = false; } };

    // 📅➡📍 カレンダー日別詳細の「一覧で見る」
    const highlightedItemId = ref(null);
    let highlightTimer = null;
    const jumpToListItem = (id) => {
      clearAllFilters();
      highlightedItemId.value = id;
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => { highlightedItemId.value = null; }, 2500);
      nextTick(() => {
        const el = document.getElementById('share-item-card-' + id);
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    };

    onMounted(() => {
      load();
      // 🏆 称号の読み込み。導入前から創作物を追加していたユーザーのため、
      // 現在の設置数を下回らないようハイウォーターマークを引き上げる
      loadTitles();
      if (placedItems.value.length > titlesData.value.lifetimeCreated) {
        titlesData.value.lifetimeCreated = placedItems.value.length;
      }
      checkTitles();
      saveTitles();
      // お知らせから開いた時（#/share/soon）は、期限間近の項目だけを選んだ状態にする
      if (opts.sub === 'soon') focusExpiringSoon();
      document.addEventListener('keydown', onSheetKey);
      nextTick(() => { saveReady = true; }); // 読み込みで走る最初の保存では「保存しました」を出さない
    });
    onUnmounted(() => {
      clearTimeout(snackTimer); clearTimeout(savedTimer); clearTimeout(savedHideTimer); clearTimeout(sheetClearTimer);
      document.removeEventListener('keydown', onPhotoKey);
      document.removeEventListener('keydown', onSheetKey);
    });

    watch(placedItems, () => { if (save() && saveReady) flashSaved(); }, { deep: true });

    return {
      t, optLabel,
      placedItems, sortedPlacedItems, stats, getDaysLeft, getExpiryDateString, formatDateForInput,
      updateItemDate, removeItem, rePlaceItem, suspendItem, confirmDeleteId,
      genreOptions: GENRE_OPTIONS, filterOptions: FILTER_OPTIONS, activeGenres, isGenreFilterActive, toggleGenreFilter, isGenreActive, toggleItemGenre, searchQuery,
      hasActiveFilters, clearAllFilters,
      areaOptions: AREA_OPTIONS, areaLabel, listAreaFilter,
      bulkMode, selectedIds, toggleBulkMode, isSelected, toggleSelected, allVisibleSelected, selectAllVisible, bulkRePlace,
      confirmBulkDelete, bulkSuspend, bulkDelete,
      expiringSoonOnly, focusExpiringSoon, listSectionRef,
      statusFilter, statusOf, groupedItems, statBoxes: STAT_BOXES, statLabelOf, toggleStatusFilter,
      isNew, onSummaryClick,
      sheet, sheetOpen, sf, sheetMemoRef, openAdd, openEdit, closeSheet, toggleSheetGenre, setSheetDate, onSheetPhoto, sheetPreview,
      submitAdd, cancelAdd, clearDraft, onSheetEnter, openDuplicate, sheetAct, sheetDelete, statBump,
      rememberCond, lastCondLabel, nextExpiry, jumpToGroup,
      sortMode, sortOptions: SORT_OPTIONS, activeFilterCount, snack, runUndo, savedFlash,
      unsuspendItem, isSuspendedId, bulkUnsuspend, deleteItem, photoView, photoClosing, openPhoto, closePhoto, onPhotoAnimEnd, genreColor, genreLabel, badgeClass, badgeText, shortExpiry,
      exportItemIcs, exportListText, exportAllIcs, activeItemsForIcs,
      earnedTitleList, titleChipList, titleToasts, titlesLinkMarkup,
      hasAnyCalendarEvents, calendarMonthLabel, calendarWeekdayLabels, calendarCells, calendarSeverityColor,
      isCurrentMonthShown, goToPrevMonth, goToNextMonth, goToCurrentMonth,
      selectedCalendarDate, selectCalendarDay, selectedDayItems, selectedCalendarDateLabel,
      calendarCollapsed, toggleCalendarCollapsed,
      highlightedItemId, jumpToListItem,
    };
  };
}

/* ================================================================
   公開API
   ================================================================ */
let app = null;
let mountToken = 0;

export async function mount(container, sub) {
  const myToken = ++mountToken;
  injectStylesheet();
  injectLocalIconSprite();

  await ensureVue();
  // Vueの読み込み待ち中に別ルートへ遷移/unmountされていたら何もしない
  if (myToken !== mountToken) return;

  container.innerHTML = '<div id="share-vue-root"></div>';

  const Vue = window.Vue;
  app = Vue.createApp({
    setup: buildSetup(Vue, { sub }),
    template: TEMPLATE,
  });
  app.mount('#share-vue-root');
}

export function unmount() {
  mountToken++; // 進行中のmount()（Vue読み込み待ち等）を無効化
  if (app) {
    app.unmount();
    app = null;
  }
}
