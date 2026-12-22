/* ================================================================
   ☁️ ログインと同期の画面部品（js/cloud-sync.js の画面側）
   ・ログイン画面（#/login、features/login/login-view.js）と、データ引継ぎの画面の「ログインして同期」の欄で共通。
   ・ログインは Google が主（2026-12-22〜）。メールのリンクは予備で、「メールでログインする」を開いた時だけ出す。
     メールのリンクは送った端末の同じブラウザでしか使えない（ホーム画面のアプリ・別の端末で開くと失敗する）ので、そう案内する。
     Supabase標準のメールには数字が載らないため、数字を入れる方式（verifyEmailCode）は、独自のメール送信を設定するまで使わない。
     どの方法を出すかは js/cloud-config.js の CLOUD_AUTH_PROVIDERS。
   ・js/cloud-config.js が使えない（未設定・試験中で ?cloudpreview=1 を開いていない）間は何も出さない。
   ・ログインしたことのない端末では、ボタンを押すまで supabase-js を読まない（プライバシーポリシーの文言の前提）。
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from '../../js/i18n.js';
import { isCloudConfigured, CLOUD_AUTH_PROVIDERS } from '../../js/cloud-config.js';

function tt(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }

/** データ引継ぎの画面の欄（中身は mountCloudPanel が描く） */
export function cloudSectionHtml() {
  if (!isCloudConfigured()) return '';
  return `
        <p class="sec-label" id="dtCloudSection">${escapeHtml(tt('ログインして同期（試験中）', 'Sign in and sync (beta)'))}</p>
        <div class="card cs-panel" id="dtCloudCard"><div class="hint" style="margin:0;">${escapeHtml(tt('読み込み中…', 'Loading…'))}</div></div>`;
}
export function mountCloudSection(container) {
  if (!isCloudConfigured()) return null;
  const el = container.querySelector('#dtCloudCard');
  return el ? mountCloudPanel(el, { place: 'section' }) : null;
}
export function unmountCloudSection() { /* 各パネルは自分の要素が画面から外れたら止まる */ }

/**
 * root にログイン・同期の部品を描く。place: 'page'（ログイン画面）| 'section'（データ引継ぎの欄）
 * 返す関数を呼ぶと止まる（要素が画面から外れた時も自動で止まる）。
 */
export function mountCloudPanel(root, { place = 'section' } = {}) {
  if (!isCloudConfigured() || !root) return () => {};
  const ui = { step: 'email', email: '', busy: false, message: null, resendAt: 0, deleteConfirming: false };
  let CS = null, B = null, unsubscribe = null, timer = null;
  const stop = () => { if (unsubscribe) unsubscribe(); unsubscribe = null; if (timer) clearInterval(timer); timer = null; };

  const render = () => {
    if (!root.isConnected) { stop(); return; }
    const st = CS ? CS.getStatus() : { signedIn: false };
    root.innerHTML = st.signedIn ? signedInHtml(st, ui, B, place) : signedOutHtml(st, ui, place);
  };
  const load = async () => {
    if (!CS) [CS, B] = await Promise.all([import('../../js/cloud-sync.js'), import('../../js/cloud-sync-banner.js')]);
    B.injectCloudStyles();
    if (!unsubscribe) unsubscribe = CS.onStatusChange(() => render());
    return CS;
  };
  const sendCode = async (email) => {
    const cs = await load();
    await cs.signInWithEmail(email);
    ui.email = email;
    ui.step = 'code';
    ui.resendAt = Date.now() + 60 * 1000;
  };

  root.addEventListener('click', async (ev) => {
    const cloudBtn = ev.target.closest('[data-cloud-act]');
    if (cloudBtn) { cloudBtn.disabled = true; await (await load()).resolveChoice(cloudBtn.dataset.cloudAct); render(); return; }
    const btn = ev.target.closest('[data-cs]');
    if (!btn || ui.busy) return;
    ui.message = null;
    const act = btn.dataset.cs;
    try {
      if (act === 'google') {
        ui.busy = true; render();
        await (await load()).signInWithGoogle(); // 成功するとGoogleの画面へ移る。移らなかった時のため、少したったらボタンを戻す
        setTimeout(() => { ui.busy = false; render(); }, 8000);
        return;
      }
      if (act === 'change-email') { ui.step = 'email'; (await load()).clearPendingEmail(); }
      if (act === 'resend') { ui.busy = true; render(); await sendCode(ui.email); ui.message = { kind: 'ok', text: tt('もう一度送りました。新しいメールのリンクを開いてください。', 'Sent again. Open the link in the newest email.') }; }
      if (act === 'sync') await (await load()).syncNow('manual');
      if (act === 'signout') { await (await load()).signOut(); ui.step = 'email'; ui.message = { kind: 'ok', text: tt('ログアウトしました。この端末の記録はそのまま残っています。', 'Signed out. Records on this device are kept.') }; }
      if (act === 'delete-ask') ui.deleteConfirming = true;
      if (act === 'delete-cancel') ui.deleteConfirming = false;
      if (act === 'delete-go') {
        ui.deleteConfirming = false;
        await (await load()).deleteCloudData();
        ui.message = { kind: 'ok', text: tt('クラウドの記録を消して、ログアウトしました。', 'Cloud records deleted and signed out.') };
      }
    } catch (e) {
      ui.message = { kind: 'err', text: errorText(CS ? CS.authErrorKind(e) : 'other') };
    }
    ui.busy = false;
    render();
  });

  root.addEventListener('submit', async (ev) => {
    const form = ev.target.closest('[data-cs-form]');
    if (!form) return;
    ev.preventDefault();
    if (ui.busy) return;
    const emailVal = (form.querySelector('input[name="email"]')?.value || '').trim();
    const codeVal = (form.querySelector('input[name="code"]')?.value || '').trim();
    ui.busy = true; ui.message = null; render();
    try {
      if (form.dataset.csForm === 'email') {
        if (emailVal) await sendCode(emailVal);
      } else if (form.dataset.csForm === 'code') {
        await (await load()).verifyEmailCode(ui.email, codeVal);
        ui.step = 'email';
      }
    } catch (e) {
      if (form.dataset.csForm === 'email') ui.email = emailVal;
      ui.message = { kind: 'err', text: errorText(CS ? CS.authErrorKind(e) : 'other') };
    }
    ui.busy = false;
    render();
  });

  // 送り直しのボタンの残り秒数
  timer = setInterval(() => {
    if (!root.isConnected) { stop(); return; }
    if (ui.step !== 'code' || !ui.resendAt || Date.now() > ui.resendAt + 1500) return;
    const b = root.querySelector('[data-cs="resend"]');
    if (!b || ui.busy) return;
    const left = Math.max(0, Math.ceil((ui.resendAt - Date.now()) / 1000));
    b.disabled = left > 0;
    b.textContent = left > 0 ? tt(`送り直す（${left}秒後）`, `Resend (${left}s)`) : tt('メールを送り直す', 'Resend email');
  }, 1000);

  render();
  // ログインしたことのある端末・コードを送った途中の端末だけ、ここで supabase-js を読んで状態を確かめる
  const readLs = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const wasOn = !!(readLs('taiHubCloudSync_v1') || {}).on;
  if (wasOn || readLs('taiHubCloudPendingEmail_v1')) {
    load().then((cs) => {
      const p = cs.getPendingEmail();
      if (p && !cs.getStatus().signedIn) { ui.email = p.email; ui.step = 'code'; ui.resendAt = p.at + 60 * 1000; }
      render();
      return wasOn ? cs.getClient().then(c => c.auth.getSession()) : null;
    }).then(() => render()).catch(() => {
      ui.message = { kind: 'err', text: errorText('network') };
      render();
    });
  }
  return stop;
}

function errorText(kind) {
  switch (kind) {
    case 'rate': return tt('短い間に何度も送ったため、少し待つ必要があります。1分ほどたってから、それでもだめなら1時間ほどたってから、もう一度お試しください。', 'Too many requests. Wait a minute (or up to an hour) and try again.');
    case 'code': return tt('数字が違うか、期限が切れています。メールの数字をもう一度確かめるか、「コードを送り直す」を押してください。', 'The code is wrong or expired. Check the number in the email, or tap "Resend code".');
    case 'browser': return tt('ログインできませんでした。メールのリンクを、ログインを始めたのとは別のブラウザ（またはアプリ）で開いたか、リンクの期限が切れています。ログインを始めたブラウザでもう一度送って開くか、Googleでログインしてください。', 'Could not sign in. The email link was opened in a different browser or app, or it expired. Send it again and open it in the browser where you started, or sign in with Google.');
    case 'provider': return tt('Googleでのログインは、まだ準備中です。今はメールでログインしてください。', 'Sign-in with Google is not ready yet. Please sign in with email for now.');
    case 'redirect': return tt('ログインの戻り先が設定されていません。サイトの作者にお知らせください。', 'The sign-in return address is not set up. Please let the site creator know.');
    case 'network': return tt('通信できませんでした。電波のよい所で、もう一度お試しください。', 'Could not connect. Please try again with a better connection.');
    default: return tt('うまくいきませんでした。少し待ってからもう一度お試しください。', 'Something went wrong. Please try again in a moment.');
  }
}

function signedOutHtml(st, ui, place) {
  const msg = ui.message ? `<div class="status-msg ${ui.message.kind}">${escapeHtml(ui.message.text)}</div>` : '';
  const authErr = st.authError && !ui.message ? `<div class="status-msg err">${escapeHtml(errorText(st.authError))}</div>` : '';
  const lead = place === 'page'
    ? tt('Googleアカウントでログインすると、どの端末でも同じ記録を使えます。ログインしなくても、今まで通りこの端末だけで使えます。', 'Sign in with your Google account to use the same records on any device. Without signing in, everything keeps working on this device.')
    : tt('ログインすると、全部のツールの記録をクラウドに保存し、同じアカウントのほかの端末と自動でそろえます。写真は同期しません。', 'Sign in to save all tool records to the cloud and keep your other devices in sync. Photos are not synced.');
  const hasGoogle = CLOUD_AUTH_PROVIDERS.includes('google');
  const google = hasGoogle && ui.step === 'email'
    ? `<button type="button" class="cs-btn primary cs-wide" data-cs="google" ${ui.busy ? 'disabled' : ''}>${escapeHtml(tt('Googleでログイン', 'Sign in with Google'))}</button>
` : '';
  let email = '';
  if (CLOUD_AUTH_PROVIDERS.includes('email')) {
    const form = ui.step === 'code'
      ? `<div class="cs-form">
          <div class="cs-step-note">${escapeHtml(tt(`${ui.email} に、ログイン用のメールを送りました。`, `We sent a sign-in email to ${ui.email}.`))}</div>
          <div class="cs-hint">${escapeHtml(tt('メールの「Log In」のリンクを、この画面を開いているのと同じブラウザで開くとログインできます。届くまで1分ほどかかることがあります。見つからない時は、迷惑メールのフォルダも見てください。', 'Open the "Log In" link in the email in this same browser to sign in. It can take about a minute; check your spam folder too.'))}</div>
          <div class="cs-actions">
            <button type="button" class="cs-btn quiet" data-cs="resend" ${Date.now() < ui.resendAt ? 'disabled' : ''}>${escapeHtml(tt('メールを送り直す', 'Resend email'))}</button>
            <button type="button" class="cs-btn quiet" data-cs="change-email">${escapeHtml(tt('アドレスを変える', 'Use another address'))}</button>
          </div>
        </div>`
      : `<form data-cs-form="email" class="cs-form">
          <input type="email" name="email" autocomplete="email" required placeholder="${escapeHtml(tt('メールアドレス', 'Email address'))}" class="cs-input" value="${escapeHtml(ui.email)}">
          <button type="submit" class="cs-btn ${hasGoogle ? '' : 'primary '}cs-wide" ${ui.busy ? 'disabled' : ''}>${escapeHtml(ui.busy ? tt('送っています…', 'Sending…') : tt('ログイン用のメールを送る', 'Send sign-in email'))}</button>
          <div class="cs-hint">${escapeHtml(tt('届いたメールのリンクを、この画面と同じブラウザで開くとログインできます。ホーム画面に追加したアプリで使っている時は、Googleでログインしてください。パスワードは使いません。', 'Open the link in the email in this same browser to sign in. If you use the home-screen app, sign in with Google instead. No password needed.'))}</div>
        </form>`;
    // Googleがある時は、メールは「メールでログインする」を開いた時だけ出す（迷わないよう、最初に見えるボタンは1つ）
    email = hasGoogle
      ? `<details class="cs-more"${ui.step === 'code' || ui.email || ui.message ? ' open' : ''}><summary>${escapeHtml(tt('メールでログインする', 'Sign in with email'))}</summary>${form}</details>`
      : form;
  }
  const back = place === 'page' ? `<a class="cs-back" href="#/">${escapeHtml(tt('← ログインせずに使う', '← Continue without signing in'))}</a>` : '';
  return `<p class="cs-lead">${escapeHtml(lead)}</p>${authErr}${google}${email}${msg}${back}`;
}

function signedInHtml(st, ui, B, place) {
  const msg = ui.message ? `<div class="status-msg ${ui.message.kind}">${escapeHtml(ui.message.text)}</div>` : '';
  const err = st.phase === 'error' && st.error ? `<div class="status-msg err">${escapeHtml(tt('同期できませんでした。少し待ってから「今すぐ同期」を押してください。', 'Sync failed. Wait a moment and press "Sync now".'))}</div>` : '';
  const done = st.justSignedIn ? `<div class="status-msg ok">${escapeHtml(tt('ログインしました。', 'You are signed in.'))}</div>` : '';
  const syncing = st.phase === 'syncing';
  const last = st.lastSyncAt && B ? B.fmtCloudAt(st.lastSyncAt) : tt('まだ', 'not yet');
  const choice = B ? B.choiceText(st) : null;
  const choiceHtml = choice ? `<div class="cs-choice">
      <div class="cs-choice-title">${escapeHtml(choice.title)}</div>
      <div class="cs-choice-body">${escapeHtml(choice.body)}</div>
      <div class="cs-actions">${B.choiceButtonsHtml(st)}</div>
    </div>` : '';
  const confirm = ui.deleteConfirming ? `<div class="cs-confirm">
      <div class="cs-hint">${escapeHtml(tt('クラウドに保存した記録を消して、ログアウトします。この端末の記録はそのまま残ります。ほかの端末の記録も消えません。', 'The records saved in the cloud are deleted and you are signed out. Records on this device and other devices stay.'))}</div>
      <div class="cs-actions">
        <button type="button" class="cs-btn danger" data-cs="delete-go">${escapeHtml(tt('クラウドの記録を消す', 'Delete cloud records'))}</button>
        <button type="button" class="cs-btn" data-cs="delete-cancel">${escapeHtml(tt('やめる', 'Cancel'))}</button>
      </div>
    </div>` : '';
  return `${done}
    <div class="cs-status"><span class="cs-dot" aria-hidden="true"></span>${escapeHtml(tt('ログイン中', 'Signed in'))}${st.email ? `: ${escapeHtml(st.email)}` : ''}
      <small>${escapeHtml(syncing ? tt('同期しています…', 'Syncing…') : tt(`最後に同期: ${last}（記録は自動でそろいます）`, `Last synced: ${last} (records sync automatically)`))}</small>
    </div>
    ${choiceHtml}
    <div class="cs-actions">
      <button type="button" class="cs-btn primary" data-cs="sync" ${syncing ? 'disabled' : ''}>${escapeHtml(tt('今すぐ同期', 'Sync now'))}</button>
      <button type="button" class="cs-btn" data-cs="signout">${escapeHtml(tt('ログアウト', 'Sign out'))}</button>
      ${ui.deleteConfirming ? '' : `<button type="button" class="cs-btn quiet" data-cs="delete-ask">${escapeHtml(tt('クラウドの記録を消す', 'Delete cloud records'))}</button>`}
    </div>
    ${confirm}${msg}${err}${place === 'page' ? `<a class="cs-back" href="#/">${escapeHtml(tt('← ツールに戻る', '← Back to tools'))}</a>` : ''}`;
}
