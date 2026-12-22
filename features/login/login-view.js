/* ================================================================
   ☁️ ログイン画面（#/login。2026-12-22〜）
   関連ツール一覧（引き出し・ワイド画面の左パネル）の下の「ログイン」から開く。
   真ん中に1枚のカード: 一言の説明 → ログインの方法（メールの数字／Googleは設定した時だけ）→「ログインせずに使う」。
   ログイン後は同じカードに、ログイン中のアドレス・最後に同期した時刻・今すぐ同期・ログアウトを出す。
   中身は features/data-transfer/cloud-sync-section.js の mountCloudPanel（データ引継ぎの欄と共通）。
   同期が使えない端末（未設定・試験中で ?cloudpreview=1 を開いていない）では、その旨だけ出す。
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from '../../js/i18n.js';
import { isCloudConfigured } from '../../js/cloud-config.js';
import { mountCloudPanel } from '../data-transfer/cloud-sync-section.js';

function tt(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }
let stopPanel = null;

export function mount(container) {
  injectStyles();
  container.innerHTML = `
    <div class="login-view">
      <div class="login-card cs-panel" id="hubLoginCard">
        <h1 class="login-title">${escapeHtml(tt('ログイン', 'Sign in'))}</h1>
        <div id="hubLoginBody"></div>
      </div>
      <p class="login-foot">${escapeHtml(tt('ログインの安全性と、保存する物は「設定・クレジット」に書いてあります。', 'Safety and what is stored are explained in Settings & Credits.'))}
        <a href="#/tai-info/settings:cloud">${escapeHtml(tt('くわしく', 'Details'))}</a></p>
    </div>`;
  const body = container.querySelector('#hubLoginBody');
  if (!isCloudConfigured()) {
    body.innerHTML = `<p class="cs-lead">${escapeHtml(tt('ログインはまだ準備中です。今まで通り、この端末の中で使えます。', 'Sign-in is not available yet. Everything keeps working on this device.'))}</p>
      <a class="cs-back" href="#/">${escapeHtml(tt('← ツールに戻る', '← Back to tools'))}</a>`;
    return;
  }
  import('../../js/cloud-sync-banner.js').then(m => { m.injectCloudStyles(); m.hideBanner(); }).catch(() => {});
  stopPanel = mountCloudPanel(body, { place: 'page' });
}

export function unmount() {
  if (stopPanel) stopPanel();
  stopPanel = null;
}

function injectStyles() {
  if (document.getElementById('cloud-sync-styles')) return; // js/cloud-sync-banner.js の injectCloudStyles() と同じ id
  const link = document.createElement('link');
  link.id = 'cloud-sync-styles';
  link.rel = 'stylesheet';
  link.href = new URL('../../css/cloud-sync.css', import.meta.url).href;
  document.head.appendChild(link);
}
