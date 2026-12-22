/* ================================================================
   ☁️ 同期の帯（js/cloud-sync.js が、本人の選択が要る時・ほかの端末の新しい記録がある時に出す）
   どの画面にいても下端に出る。選ぶと cloud-sync.js の resolveChoice() へ渡す。
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from './i18n.js';

const STYLE_ID = 'cloud-sync-styles';
const BANNER_ID = 'cloud-sync-banner';
function tt(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }

export function injectCloudStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const link = document.createElement('link');
  link.id = STYLE_ID;
  link.rel = 'stylesheet';
  link.href = new URL('../css/cloud-sync.css', import.meta.url).href;
  document.head.appendChild(link);
}

export function fmtCloudAt(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return '';
  try {
    return new Intl.DateTimeFormat(CURRENT_LANG === 'en' ? 'en-US' : 'ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
  } catch (e) { return d.toLocaleString(); }
}

/** 選択の文言（データ引継ぎの画面の同期の欄でも使う） */
export function choiceText(st) {
  const c = st.choice;
  if (c) {
    const remote = tt(`クラウド: ${c.remote.keyCount}件（${fmtCloudAt(c.remote.updatedAt)}）`, `Cloud: ${c.remote.keyCount} records (${fmtCloudAt(c.remote.updatedAt)})`);
    const local = tt(`この端末: ${c.local.keyCount}件`, `This device: ${c.local.keyCount} records`);
    if (c.type === 'first') {
      return { title: tt('どちらの記録を使いますか？', 'Which records should be used?'), body: tt('このアカウントには、ほかの端末で保存した記録があります。', 'This account already has records saved from another device.') + ` ${remote} ／ ${local}` };
    }
    if (c.type === 'shrink') {
      return { title: tt('この端末の記録がクラウドより大きく少なくなっています', 'This device has far fewer records than the cloud'), body: tt('消えた状態でクラウドを上書きしないよう、送る前に止めています。', 'Sync is paused so the cloud is not overwritten by missing data.') + ` ${remote} ／ ${local}` };
    }
    return { title: tt('この端末とほかの端末の両方で記録が変わっています', 'Records changed on this device and another device'), body: tt('どちらか一方の記録に合わせます（選ばなかった方の変更は消えます。この端末の今の状態は自動バックアップに1件残します）。', 'One side will replace the other (changes on the other side are lost; this device\'s current state is kept in automatic backups).') + ` ${remote} ／ ${local}` };
  }
  if (st.needKey) {
    return st.needKey === 'create'
      ? { title: tt('同期の合言葉を決めてください', 'Set a sync passphrase'), body: tt('記録を暗号化してから送るための合言葉です。決めるまで同期は止まっています（この端末の記録はそのままです）。', 'Used to encrypt your records before sending. Sync is paused until you set it (records on this device are kept).') }
      : { title: tt('同期の合言葉を入れてください', 'Enter your sync passphrase'), body: tt('入れるまで同期は止まっています（この端末の記録はそのままです）。', 'Sync is paused until you enter it (records on this device are kept).') };
  }
  if (st.remoteNewer) {
    return { title: tt('ほかの端末で保存した新しい記録があります', 'Newer records were saved on another device'), body: tt(`反映すると、ページを読み込み直します（${fmtCloudAt(st.remoteNewer.updatedAt)}の記録）。`, `Applying them reloads the page (saved ${fmtCloudAt(st.remoteNewer.updatedAt)}).`) };
  }
  return null;
}

/** 選択のボタン（data-cloud-act を付けたボタン。押されたら resolveChoice へ） */
export function choiceButtonsHtml(st) {
  if (st.choice) {
    return `<button type="button" class="cs-btn primary" data-cloud-act="cloud">${escapeHtml(tt('クラウドの記録を使う', 'Use cloud records'))}</button>
      <button type="button" class="cs-btn" data-cloud-act="device">${escapeHtml(tt('この端末の記録を使う', 'Use this device'))}</button>
      <button type="button" class="cs-btn quiet" data-cloud-act="later">${escapeHtml(tt('あとで', 'Later'))}</button>`;
  }
  if (st.needKey) {
    return `<button type="button" class="cs-btn primary" data-cloud-act="open-login">${escapeHtml(tt('開く', 'Open'))}</button>
      <button type="button" class="cs-btn quiet" data-cloud-act="dismiss">${escapeHtml(tt('あとで', 'Later'))}</button>`;
  }
  if (st.remoteNewer) {
    return `<button type="button" class="cs-btn primary" data-cloud-act="cloud">${escapeHtml(tt('反映する', 'Apply'))}</button>
      <button type="button" class="cs-btn quiet" data-cloud-act="later">${escapeHtml(tt('あとで', 'Later'))}</button>`;
  }
  return '';
}

let dismissedNeedKey = false; // 「あとで」を押したら、このページを開いている間は合言葉の帯を出さない
export function showBanner(st) {
  if (st.needKey && !st.choice && !st.remoteNewer && dismissedNeedKey) { hideBanner(); return; }
  // データ引継ぎの画面では、同期の欄に同じ選択を出すので帯は出さない
  if (/^#\/(data-transfer|login)\b/.test(location.hash)) { hideBanner(); return; }
  const text = choiceText(st);
  if (!text) { hideBanner(); return; }
  injectCloudStyles();
  let el = document.getElementById(BANNER_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = BANNER_ID;
    el.className = 'cs-banner';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-live', 'polite');
    el.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-cloud-act]');
      if (!btn) return;
      const act = btn.dataset.cloudAct;
      if (act === 'open-login') { hideBanner(); location.hash = '#/login'; return; }
      if (act === 'dismiss') { dismissedNeedKey = true; hideBanner(); return; }
      el.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      import('./cloud-sync.js').then(m => m.resolveChoice(act)).catch(() => {});
    });
    document.body.appendChild(el);
  }
  el.innerHTML = `<div class="cs-banner-title">${escapeHtml(text.title)}</div>
    <div class="cs-banner-body">${escapeHtml(text.body)}</div>
    <div class="cs-banner-actions">${choiceButtonsHtml(st)}</div>`;
}

export function hideBanner() {
  const el = document.getElementById(BANNER_ID);
  if (!el) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 220);
}
