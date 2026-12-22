/* ================================================================
   ☁️ データ引継ぎの画面の「ログインして同期」の欄（js/cloud-sync.js の画面側）
   js/cloud-config.js が未設定の間は、欄そのものを出さない（cloudSectionHtml() が空を返す）。
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from '../../js/i18n.js';
import { isCloudConfigured, CLOUD_AUTH_PROVIDERS } from '../../js/cloud-config.js';

function tt(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }

let rootEl = null;
let unsubscribe = null;
let deleteConfirming = false;
let message = null; // { kind: 'ok' | 'err', text }

export function cloudSectionHtml() {
  if (!isCloudConfigured()) return '';
  return `
        <p class="sec-label" id="dtCloudSection">${escapeHtml(tt('ログインして同期（試験中）', 'Sign in and sync (beta)'))}</p>
        <div class="card" id="dtCloudCard"><div class="hint" style="margin:0;">${escapeHtml(tt('読み込み中…', 'Loading…'))}</div></div>`;
}

export async function mountCloudSection(container) {
  if (!isCloudConfigured()) return;
  rootEl = container.querySelector('#dtCloudCard');
  if (!rootEl) return;
  deleteConfirming = false;
  message = null;
  const [CS, B] = await Promise.all([import('../../js/cloud-sync.js'), import('../../js/cloud-sync-banner.js')]);
  if (!rootEl || !rootEl.isConnected) return;
  B.injectCloudStyles();
  B.hideBanner();
  rootEl.addEventListener('click', ev => onClick(ev, CS));
  rootEl.addEventListener('submit', ev => onSubmit(ev, CS));
  if (unsubscribe) unsubscribe();
  unsubscribe = CS.onStatusChange(st => render(st, B));
  render(CS.getStatus(), B);
  // ログインしたことのある端末だけ、ここで supabase-js を読んでログイン状態を確かめる
  // （ログインしていない人には、ボタンを押すまで外部との通信を起こさない。設定・クレジットのプライバシーポリシーに合わせる）
  if (!CS.wasSignedIn()) return;
  CS.getClient().then(c => c.auth.getSession()).then(() => render(CS.getStatus(), B)).catch(() => {
    message = { kind: 'err', text: tt('同期の仕組みを読み込めませんでした。通信できる所でもう一度開いてください。', 'Could not load sync. Try again when online.') };
    render(CS.getStatus(), B);
  });
}

export function unmountCloudSection() {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  rootEl = null;
}

function render(st, B) {
  if (!rootEl || !rootEl.isConnected) return;
  const msg = message ? `<div class="status-msg ${message.kind}">${escapeHtml(message.text)}</div>` : '';
  const err = st.phase === 'error' && st.error ? `<div class="status-msg err">${escapeHtml(tt('同期できませんでした。少し待ってから「今すぐ同期」を押してください。', 'Sync failed. Wait a moment and press "Sync now".'))}</div>` : '';
  if (!st.signedIn) {
    const google = CLOUD_AUTH_PROVIDERS.includes('google')
      ? `<button type="button" class="action-btn primary" data-cs="google">${escapeHtml(tt('Googleでログイン', 'Sign in with Google'))}</button>` : '';
    const email = CLOUD_AUTH_PROVIDERS.includes('email')
      ? `<form class="cs-email-form" data-cs-form="email">
          <div class="hint" style="margin:12px 0 0;">${escapeHtml(tt('メールアドレスでログインする場合は、届いたメールのリンクを、この端末のこのブラウザ（またはホーム画面のアプリ）で開いてください。', 'To sign in by email, open the link in the email on this device, in this browser (or home-screen app).'))}</div>
          <div class="cs-email-row">
            <input type="email" name="email" autocomplete="email" required placeholder="${escapeHtml(tt('メールアドレス', 'Email address'))}">
            <button type="submit" class="cs-btn">${escapeHtml(tt('リンクを送る', 'Send link'))}</button>
          </div>
        </form>` : '';
    rootEl.innerHTML = `
      <div class="hint">${escapeHtml(tt('ログインすると、全部のツールの記録をクラウドに保存し、同じアカウントでログインしたほかの端末と自動でそろえます。ログインしなくても、今まで通りこの端末の中だけで使えます。写真は同期しません。引継ぎコードもこれまで通り使えます。', 'Sign in to save all tool records to the cloud and keep other devices signed in to the same account in sync. Without signing in, everything keeps working on this device as before. Photos are not synced. Transfer codes still work.'))}</div>
      ${google}${email}${msg}${err}`;
    return;
  }
  const last = st.lastSyncAt ? B.fmtCloudAt(st.lastSyncAt) : tt('まだ', 'not yet');
  const choice = B.choiceText(st);
  const choiceHtml = choice ? `<div class="cs-choice">
      <div class="cs-choice-title">${escapeHtml(choice.title)}</div>
      <div class="cs-choice-body">${escapeHtml(choice.body)}</div>
      <div class="cs-actions">${B.choiceButtonsHtml(st)}</div>
    </div>` : '';
  const syncing = st.phase === 'syncing';
  const confirm = deleteConfirming ? `<div class="cs-confirm">
      <div class="hint" style="margin:0 0 8px;">${escapeHtml(tt('クラウドに保存した記録を消して、ログアウトします。この端末の記録はそのまま残ります。ほかの端末の記録も消えません。', 'The records saved in the cloud are deleted and you are signed out. Records on this device and other devices stay.'))}</div>
      <div class="cs-actions">
        <button type="button" class="cs-btn danger" data-cs="delete-go">${escapeHtml(tt('クラウドの記録を消す', 'Delete cloud records'))}</button>
        <button type="button" class="cs-btn" data-cs="delete-cancel">${escapeHtml(tt('やめる', 'Cancel'))}</button>
      </div>
    </div>` : '';
  rootEl.innerHTML = `
    <div class="cs-status">${escapeHtml(tt('ログイン中', 'Signed in'))}${st.email ? `: ${escapeHtml(st.email)}` : ''}
      <small>${escapeHtml(syncing ? tt('同期しています…', 'Syncing…') : tt(`最後に同期: ${last}`, `Last synced: ${last}`))}</small>
    </div>
    ${choiceHtml}
    <div class="cs-actions">
      <button type="button" class="cs-btn primary" data-cs="sync" ${syncing ? 'disabled' : ''}>${escapeHtml(tt('今すぐ同期', 'Sync now'))}</button>
      <button type="button" class="cs-btn" data-cs="signout">${escapeHtml(tt('ログアウト', 'Sign out'))}</button>
      ${deleteConfirming ? '' : `<button type="button" class="cs-btn quiet" data-cs="delete-ask">${escapeHtml(tt('クラウドの記録を消す', 'Delete cloud records'))}</button>`}
    </div>
    ${confirm}${msg}${err}`;
}

async function onClick(ev, CS) {
  const cloudBtn = ev.target.closest('[data-cloud-act]');
  if (cloudBtn) { cloudBtn.disabled = true; await CS.resolveChoice(cloudBtn.dataset.cloudAct); return; }
  const btn = ev.target.closest('[data-cs]');
  if (!btn) return;
  message = null;
  try {
    switch (btn.dataset.cs) {
      case 'google': btn.disabled = true; await CS.signInWithGoogle(); break;
      case 'sync': await CS.syncNow('manual'); break;
      case 'signout': await CS.signOut(); message = { kind: 'ok', text: tt('ログアウトしました。この端末の記録はそのまま残っています。', 'Signed out. Records on this device are kept.') }; break;
      case 'delete-ask': deleteConfirming = true; break;
      case 'delete-cancel': deleteConfirming = false; break;
      case 'delete-go':
        deleteConfirming = false;
        await CS.deleteCloudData();
        message = { kind: 'ok', text: tt('クラウドの記録を消して、ログアウトしました。', 'Cloud records deleted and signed out.') };
        break;
      default: break;
    }
  } catch (e) {
    message = { kind: 'err', text: tt('うまくいきませんでした。少し待ってからもう一度お試しください。', 'Something went wrong. Please try again in a moment.') };
    btn.disabled = false;
  }
  const B = await import('../../js/cloud-sync-banner.js');
  render(CS.getStatus(), B);
}

async function onSubmit(ev, CS) {
  const form = ev.target.closest('[data-cs-form="email"]');
  if (!form) return;
  ev.preventDefault();
  const input = form.querySelector('input[name="email"]');
  const email = (input && input.value || '').trim();
  if (!email) return;
  const btn = form.querySelector('button');
  if (btn) btn.disabled = true;
  try {
    await CS.signInWithEmail(email);
    message = { kind: 'ok', text: tt('ログイン用のリンクを送りました。メールを開いてリンクを押してください。', 'We sent a sign-in link. Open the email and tap the link.') };
  } catch (e) {
    message = { kind: 'err', text: tt('送れませんでした。少し時間をおいてからもう一度お試しください。', 'Could not send. Please try again later.') };
  }
  const B = await import('../../js/cloud-sync-banner.js');
  render(CS.getStatus(), B);
}
