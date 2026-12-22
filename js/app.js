/* ================================================================
   起動処理：テーマ初期化・アイコンスプライト注入・chromeマウント・
   router.start()。
   ================================================================ */
// 🛡 一番最初に: データが意図せず消えないための見張り（新しい版で最初に開いた時の退避・保存が大きく減る直前の退避。js/storage-guard.js）
import './storage-guard.js';
import { applyThemeToDOM, resolveSkyTheme, getSkyThemeMode, pfDisplayName, ensureProfilesInit, getActiveProfileId, applyProfileTint, ACTIVE_PROFILE_KEY, SKY_THEME_KEY } from './state.js';
import { initSiteFooter } from './site-footer.js';
import { injectIconSprite } from './icon-sprite.js';
import { initRouter, startRouter } from './router.js';
import { initShortcuts } from './shortcuts.js';
import * as siteDock from './chrome/site-dock.js';
import * as sidePanels from './chrome/side-panels.js';
import { initPinBar } from './chrome/pin-bar.js';
import { initBackFloat } from './chrome/back-float.js';
import { initTheme } from './theme.js';
import { initSheetEngine } from './sheet-engine.js';
import { showRefreshedToastIfNeeded } from './refresh.js';
import { initAppUpdate } from './app-update.js';
import { initCollectionHistory } from './collection-history.js';
import { applyHomeIconFromStorage } from './chrome/home-icon.js';
import { CURRENT_LANG } from './i18n.js';

// 🩹 applyThemeToDOM(isDark)は真偽値を受け取る（'light'/'dark'の文字列をそのまま
// 渡すと、'light'も空でない文字列なので常にtruthy判定され、常にダークになって
// しまうバグがあった。resolveSkyTheme()の返り値は必ず==='dark'で真偽値化すること
// ——state.jsのtoggleTheme()と同じ規約）
applyThemeToDOM(resolveSkyTheme(getSkyThemeMode() === 'system' ? null : getSkyThemeMode()) === 'dark');
injectIconSprite();
applyHomeIconFromStorage(); // 📱 表示設定で選んだホーム画面のアイコン（「ホーム画面に追加」の前に差し替えておく）
initTheme(); // 🎨 着せ替え（保存済みなら配色・壁紙・きらめきを反映。ライト/ダーク切替にも追従）
initShortcuts();
initSheetEngine(); // ボトムシートのドラッグ/フリックで閉じる＋モーダルのフォーカストラップ

const dockMount = document.getElementById('dock-root');
siteDock.render(dockMount);
sidePanels.init(); // ワイド画面: 関連ツール(左端)・ダッシュボード(右端)の常設パネル
initPinBar(); // ピン留めしたツールを画面の上に並べる（js/chrome/pin-bar.js）
const activeProfile = ensureProfilesInit().find(p => p.id === getActiveProfileId());
siteDock.refreshProfileLabel(pfDisplayName(activeProfile));
applyProfileTint(activeProfile && activeProfile.color); // 🎨 起動時、選択中プロフィールのアカウントカラーを反映

initSiteFooter(document.getElementById('site-footer'), document.getElementById('route-root')); // 全ツール共通のフッター（js/site-footer.js）
initRouter(document.getElementById('route-root')); // ツールは #route-root に描く（下の #site-footer は描き直しで消えない）
initBackFloat(document.getElementById('app-root')); // 上端の「← 一覧へ戻る」が見えなくなったら左下に浮かぶボタンを出す
startRouter();

// 🔁 別タブ・別サイトでの変更に追従する（storageイベントは変更した当のタブでは発火しない）。
//  ・選択中のプロフィールが切り替えられた → このタブの表示・保存先が古くならないよう再読み込み
//  ・プロフィール名/アカウントカラーの編集 → ドックの名前とティントを更新
//  ・テーマ（ライト/ダーク/システム）の変更 → 即座に反映
window.addEventListener('storage', (e) => {
  if (e.key === ACTIVE_PROFILE_KEY) { location.reload(); return; }
  if (e.key === 'skyProfiles_v1') {
    const p = ensureProfilesInit().find(x => x.id === getActiveProfileId());
    siteDock.refreshProfileLabel(pfDisplayName(p));
    applyProfileTint(p && p.color);
  }
  if (e.key === SKY_THEME_KEY) applyThemeToDOM(resolveSkyTheme(getSkyThemeMode() === 'system' ? null : getSkyThemeMode()) === 'dark');
});

// 🔔 通知リマインダー: 以前オプトインして通知が許可済みの時だけ、起動時にバックグラウンドの
// チェックを始める（ダッシュボードを一度も開かなくても通知が届くように。許可の新規リクエストは
// 絶対に出さない）。無効・未許可の端末ではevent-dashboard.js自体を読み込まない（起動を重くしない）。
try {
  if (localStorage.getItem('sky_dash_reminder_enabled') === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    import('../features/shared/event-dashboard.js').then(m => m.startRemindersIfEnabled()).catch(() => {});
  }
} catch (e) { /* localStorageが使えない環境では何もしない */ }

// 🔔 ノマキャン計算機プロの通知（黒シャード発生前／デイリーリセット前）: オン＋許可済みの時だけ、
// 起動時に予約を始める（ハブは1つのタブで全ツールを行き来するため、ツールを開いていなくても届くように）。
try {
  const shardOn = localStorage.getItem('sky_shard_notify_enabled') === '1';
  const resetOn = localStorage.getItem('sky_dailyreset_notify_enabled') === '1';
  if ((shardOn || resetOn) && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    import('../features/tai-nomacan-pro/nomacan-pro-notify.js').then(m => m.startIfEnabled()).catch(() => {});
  }
} catch (e) { /* localStorageが使えない環境では何もしない */ }

// 🔄 関連ツール一覧の「最新の状態に更新」で読み込み直した直後なら、短く知らせる
// 🆕 新しいバージョンの確認を始める。新しい版で開いた最初の1回は「Ver.… に更新しました」を出す（その時は上の知らせと重ねない）
if (!initAppUpdate()) showRefreshedToastIfNeeded(CURRENT_LANG === 'en' ? 'Updated to the latest version' : '最新の状態にしました');
initCollectionHistory(); // 所持チェックを変えた日ごとに達成率を記録する（js/collection-history.js）

// 💾 自動バックアップ（js/auto-backup.js）: 起動を遅くしないよう、読み込みが落ち着いてから呼ぶ。
// 24時間以上空いていれば1件とる。失敗しても何もしない（モジュール自体は storage-guard.js が先に読み込んでいる）
setTimeout(() => {
  import('./auto-backup.js').then(m => m.maybeAutoBackup()).catch(() => {});
}, 4000);

// ☁️ ログインして端末間で同期（js/cloud-sync.js）: js/cloud-config.js にSupabaseのURLと公開用キーが入っている時だけ読み込む。
// 未設定なら何も読まない（今まで通り端末内の保存だけで動く）。設定済みでも、ログインしたことのない端末ではsupabase-jsを読まない。
// 起動の依存に入れないよう、設定ファイル（小さい）も後から読む。ログインから戻った直後（URLに ?code= がある）は待たずに始める
{
  const startCloud = () => import('./cloud-config.js').then((c) => {
    if (!c.isCloudConfigured()) return null;
    // ログインしたことのない端末（ログインから戻った直後を除く）では、同期の仕組み自体を読まない（今まで通りの動き）
    let on = false;
    try { on = !!(JSON.parse(localStorage.getItem('taiHubCloudSync_v1')) || {}).on; } catch (e) { on = false; }
    if (!on && !/[?&](code|error_description)=/.test(location.search)) return null;
    return import('./cloud-sync.js').then((m) => {
      if (m.consumeAppliedFlag()) {
        import('./refresh.js').then(r => r.showToastMessage(CURRENT_LANG === 'en' ? 'Applied records from your other device' : 'ほかの端末の記録を反映しました')).catch(() => {});
      }
      return m.initCloudSync();
    });
  }).catch(() => {});
  if (/[?&](code|error_description|cloudpreview)=/.test(location.search)) startCloud();
  else setTimeout(startCloud, 2500);
}

// 📲 Service Worker（オフライン対応・起動の高速化。service-worker.js、stale-while-revalidate方式）。
// 開発中に「更新したのに古い画面が出る」混乱を避けるため、localhost系では ?sw=1 を付けた時だけ登録する。
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!isLocal || /[?&]sw=1\b/.test(location.search)) {
    const registerSw = () => navigator.serviceWorker.register('service-worker.js').catch(err => console.warn('service worker registration failed', err));
    if (document.readyState === 'complete') registerSw();
    else window.addEventListener('load', registerSw);
  }
}
