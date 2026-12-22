/* ================================================================
   ☁️ ログインと同期の画面部品（js/cloud-sync.js の画面側）
   ・ログイン画面（#/login、features/login/login-view.js）と、データ引継ぎの画面の「ログインして同期」の欄で共通。
   ・ログインは Google が主（2026-12-22〜）。メールのリンクは予備で、「メールでログインする」を開いた時だけ出す。
     メールのリンクは送った端末の同じブラウザでしか使えない（ホーム画面のアプリ・別の端末で開くと失敗する）ので、そう案内する。
     Supabase標準のメールには数字が載らないため、数字を入れる方式（verifyEmailCode）は、独自のメール送信を設定するまで使わない。
     どの方法を出すかは js/cloud-config.js の CLOUD_AUTH_PROVIDERS。
   ・js/cloud-config.js が使えない（未設定、または試験中の形で ?cloudpreview=1 を開いていない）間は何も出さない。
   ・ログインしたことのない端末では、ボタンを押すまで supabase-js を読まない（プライバシーポリシーの文言の前提）。
   ================================================================ */
import { CURRENT_LANG, escapeHtml } from '../../js/i18n.js';
import { isCloudConfigured, CLOUD_AUTH_PROVIDERS } from '../../js/cloud-config.js';

function tt(ja, en) { return CURRENT_LANG === 'en' ? en : ja; }

/** データ引継ぎの画面の欄（中身は mountCloudPanel が描く） */
export function cloudSectionHtml() {
  if (!isCloudConfigured()) return '';
  return `
        <p class="sec-label" id="dtCloudSection">${escapeHtml(tt('ログインして同期', 'Sign in and sync'))}</p>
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
  const ui = { step: 'email', email: '', busy: false, message: null, resendAt: 0, deleteConfirming: false, forgot: false };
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
      if (act === 'forgot') ui.forgot = !ui.forgot;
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
      const kind = form.dataset.csForm;
      if (kind === 'pass-create' || kind === 'pass-enter' || kind === 'pass-reset') {
        const p1 = form.querySelector('input[name="pass"]')?.value || '';
        const p2 = form.querySelector('input[name="pass2"]')?.value;
        const cs = await load();
        if (p1.length < cs.MIN_PASSPHRASE) throw Object.assign(new Error('short'), { code: 'short' });
        if (p2 !== undefined && p1 !== p2) throw Object.assign(new Error('mismatch'), { code: 'mismatch' });
        if (kind === 'pass-reset') await cs.resetWithNewPassphrase(p1);
        else await cs.setPassphrase(p1, kind === 'pass-create' ? 'create' : 'enter');
        ui.forgot = false;
        ui.message = { kind: 'ok', text: tt('合言葉を覚えました。この端末では、次から入れなくても同期します。', 'Passphrase saved on this device. You will not need to enter it again here.') };
      } else if (kind === 'email') {
        if (emailVal) await sendCode(emailVal);
      } else if (kind === 'code') {
        await (await load()).verifyEmailCode(ui.email, codeVal);
        ui.step = 'email';
      }
    } catch (e) {
      if (form.dataset.csForm === 'email') ui.email = emailVal;
      const code = e && e.code;
      ui.message = { kind: 'err', text: code === 'short' || code === 'mismatch' || code === 'bad_key' || code === 'no_crypto' ? errorText(code) : errorText(CS ? CS.authErrorKind(e) : 'other') };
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
    case 'provider': return tt('Googleでのログインが今は使えません。サイトの作者にお知らせください。', 'Sign-in with Google is not available right now. Please let the site creator know.');
    case 'redirect': return tt('ログインの戻り先が設定されていません。サイトの作者にお知らせください。', 'The sign-in return address is not set up. Please let the site creator know.');
    case 'short': return tt('合言葉は8文字以上にしてください。', 'Use at least 8 characters.');
    case 'mismatch': return tt('2回入れた合言葉が同じではありません。もう一度入れてください。', 'The two passphrases do not match.');
    case 'bad_key': return tt('合言葉が違います。ほかの端末で決めた合言葉を、大文字・小文字も同じように入れてください。', 'Wrong passphrase. Enter the one you set on your other device, with the same upper and lower case.');
    case 'no_crypto': return tt('このブラウザでは暗号化が使えないため、同期できません。新しいブラウザでお試しください。', 'This browser cannot encrypt, so sync is not available. Please try a newer browser.');
    case 'network': return tt('通信できませんでした。電波のよい所で、もう一度お試しください。', 'Could not connect. Please try again with a better connection.');
    default: return tt('うまくいきませんでした。少し待ってからもう一度お試しください。', 'Something went wrong. Please try again in a moment.');
  }
}

function signedOutHtml(st, ui, place) {
  const msg = ui.message ? `<div class="status-msg ${ui.message.kind}">${escapeHtml(ui.message.text)}</div>` : '';
  const authErr = st.authError && !ui.message ? `<div class="status-msg err">${escapeHtml(errorText(st.authError))}</div>` : '';
  const lead = place === 'page'
    ? tt('Googleアカウントでログインすると、どの端末でも同じ記録を使えます。ログインしなくても、今まで通りこの端末だけで使えます。', 'Sign in with your Google account to use the same records on any device. Without signing in, everything keeps working on this device.')
    : tt('ログインすると、全部のツールの記録をこの端末の中で暗号化してからクラウドに保存し、同じアカウントのほかの端末と自動でそろえます。写真は同期しません。', 'Sign in to encrypt all tool records on this device, save them to the cloud and keep your other devices in sync. Photos are not synced.');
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

function passphraseHtml(st, ui, place) {
  const msg = ui.message ? `<div class="status-msg ${ui.message.kind}">${escapeHtml(ui.message.text)}</div>` : '';
  const who = `<div class="cs-status"><span class="cs-dot" aria-hidden="true"></span>${escapeHtml(tt('ログイン中', 'Signed in'))}${st.email ? `: ${escapeHtml(st.email)}` : ''}</div>`;
  const back = place === 'page' ? `<a class="cs-back" href="#/">${escapeHtml(tt('← ツールに戻る', '← Back to tools'))}</a>` : '';
  const out = `<div class="cs-actions"><button type="button" class="cs-btn quiet" data-cs="signout">${escapeHtml(tt('ログアウト', 'Sign out'))}</button></div>`;
  const pass = (name, ac, ph) => `<input type="password" name="${name}" autocomplete="${ac}" minlength="8" required placeholder="${escapeHtml(ph)}" class="cs-input">`;
  if (st.needKey === 'create') {
    return `${who}
      <form data-cs-form="pass-create" class="cs-form cs-pass">
        <div class="cs-step-note">${escapeHtml(tt('同期の合言葉を決めてください', 'Set a sync passphrase'))}</div>
        <div class="cs-hint">${escapeHtml(tt('記録は、この合言葉から作った鍵で、この端末の中で暗号化（鍵をかけること）してから送ります。合言葉はこの端末の外へ出ないので、サイトの運営者にも記録の中身は読めません。ほかの端末でログインした時に、同じ合言葉を入れます。', 'Records are encrypted on this device with a key made from this passphrase before they are sent. The passphrase never leaves this device, so even the site operator cannot read your records. Enter the same passphrase on your other devices.'))}</div>
        ${pass('pass', 'new-password', tt('合言葉（8文字以上）', 'Passphrase (8+ characters)'))}
        ${pass('pass2', 'new-password', tt('もう一度', 'Again'))}
        <button type="submit" class="cs-btn primary cs-wide" ${ui.busy ? 'disabled' : ''}>${escapeHtml(ui.busy ? tt('鍵を作っています…', 'Creating key…') : tt('この合言葉で始める', 'Start with this passphrase'))}</button>
        <div class="cs-hint cs-warn">${escapeHtml(tt('合言葉を忘れると、クラウドの記録はだれにも戻せません（運営者にも戻せません）。この端末の記録は残ります。ほかで使っていない、8文字以上の言葉にしてください。ほかの端末ですでに合言葉を決めた時は、それと同じ合言葉を入れてください。', 'If you forget it, nobody can recover the cloud records (not even the operator). Records on this device stay. Use 8+ characters you do not use elsewhere. If you already set one on another device, enter the same one.'))}</div>
      </form>${msg}${out}${back}`;
  }
  const changed = st.keyError === 'changed' ? `<div class="status-msg err">${escapeHtml(tt('ほかの端末で合言葉が決め直されたか、この端末が覚えていた鍵が合わなくなりました。合言葉を入れ直してください。', 'The passphrase was changed on another device, or the saved key no longer matches. Please enter it again.'))}</div>` : '';
  const reset = ui.forgot ? `<form data-cs-form="pass-reset" class="cs-form cs-pass cs-confirm">
        <div class="cs-hint">${escapeHtml(tt('クラウドの記録を消して、新しい合言葉で、この端末の記録から始め直します。ほかの端末の記録は、その端末の中に残ります（ほかの端末では、新しい合言葉を入れ直します）。', 'The cloud records are deleted and sync starts again from this device with a new passphrase. Other devices keep their own records (enter the new passphrase there).'))}</div>
        ${pass('pass', 'new-password', tt('新しい合言葉（8文字以上）', 'New passphrase (8+ characters)'))}
        ${pass('pass2', 'new-password', tt('もう一度', 'Again'))}
        <button type="submit" class="cs-btn danger cs-wide" ${ui.busy ? 'disabled' : ''}>${escapeHtml(tt('クラウドの記録を消して始め直す', 'Delete cloud records and start over'))}</button>
      </form>` : '';
  return `${who}${changed}
      <form data-cs-form="pass-enter" class="cs-form cs-pass">
        <div class="cs-step-note">${escapeHtml(tt('同期の合言葉を入れてください', 'Enter your sync passphrase'))}</div>
        <div class="cs-hint">${escapeHtml(tt('ほかの端末で決めた合言葉です。記録はこの合言葉の鍵で暗号化されているので、入れると、この端末でも読めるようになります。', 'The passphrase you set on your other device. Your records are encrypted with it; entering it lets this device read them.'))}</div>
        ${pass('pass', 'current-password', tt('合言葉', 'Passphrase'))}
        <button type="submit" class="cs-btn primary cs-wide" ${ui.busy ? 'disabled' : ''}>${escapeHtml(ui.busy ? tt('確かめています…', 'Checking…') : tt('合言葉を入れる', 'Enter passphrase'))}</button>
      </form>
      ${msg}
      <div class="cs-actions"><button type="button" class="cs-btn quiet" data-cs="forgot">${escapeHtml(tt('合言葉を忘れた時', 'Forgot passphrase'))}</button></div>
      ${reset}${out}${back}`;
}

function signedInHtml(st, ui, B, place) {
  if (st.needKey) return passphraseHtml(st, ui, place);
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
      <small>${escapeHtml(syncing ? tt('同期しています…', 'Syncing…') : tt(`最後に同期: ${last}（記録は暗号化して、自動でそろいます）`, `Last synced: ${last} (encrypted, syncs automatically)`))}</small>
    </div>
    ${choiceHtml}
    <div class="cs-actions">
      <button type="button" class="cs-btn primary" data-cs="sync" ${syncing ? 'disabled' : ''}>${escapeHtml(tt('今すぐ同期', 'Sync now'))}</button>
      <button type="button" class="cs-btn" data-cs="signout">${escapeHtml(tt('ログアウト', 'Sign out'))}</button>
      ${ui.deleteConfirming ? '' : `<button type="button" class="cs-btn quiet" data-cs="delete-ask">${escapeHtml(tt('クラウドの記録を消す', 'Delete cloud records'))}</button>`}
    </div>
    ${confirm}${msg}${err}${place === 'page' ? `<a class="cs-back" href="#/">${escapeHtml(tt('← ツールに戻る', '← Back to tools'))}</a>` : ''}`;
}
