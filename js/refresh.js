/* ================================================================
   🔄 「最新の状態に更新」。
   tai-hubはService Worker（service-worker.js、stale-while-revalidate）で、保存してある版を
   すぐ表示して裏で最新版を取り直す。そのため公開直後は、開いた1回目に前の版が出ることがある。
   このボタンは保存してある版（Cache Storage の tai-hub-*）を消し、Service Worker自体の更新も
   確かめてから読み込み直す。次の表示は必ずネットワークから取る（Service Workerはサーバーに
   最新かどうかを毎回問い合わせる＝ブラウザの使い回しを経由しない）。
   消す前に、保存してあったファイルを配信網（CDN）を通らない ?fresh 付きで取り直して保存し直す
   （GitHub Pagesの配信網は最大10分古い版を返すことがあり、何度も押さないと新しい版にならなかったため。2026-11-10）。
   利用者のデータ（localStorage・IndexedDBの壁紙）には触らない。
   2026-12-18 の見直し（押しても前の版のまま・お知らせが出続けることがあった）:
   ・このページがService Workerに見てもらえていない時（ホーム画面のアプリを起動し直した直後など）は、
     保存分を作り直しても次の表示で使われず、ブラウザ自体のキャッシュ（GitHub Pagesは最大10分）から前の版が出ていた。
     → Service Workerの登録と有効化を待ってから読み込み直す。見てもらえていない時は、ブラウザのキャッシュも
       cache:'reload' で取り直し、ページは ?_r=… 付きで開き直す（読み込み直しではなく新しく開く）。
   ・準備の途中で止まっても必ず読み込み直す（全体で最大20秒）。
   ・読み込み直しても前の版のままなら1回だけやり直し、それでもだめなら同じ帯を出し続けずに、待つか開き直す案内を出す。
   ・Service Workerは stale-while-revalidate のまま（cache-first にはしない）。
   ================================================================ */
const RELOADED_FLAG = 'sky_hub_refreshed_at';

const timeout = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), timeout(ms)]);

/** このブラウザでService Workerを使うか（js/app.js の登録と同じ条件。localhost系は ?sw=1 の時だけ） */
export function swEnabled() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return false;
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  return !isLocal || /[?&]sw=1\b/.test(location.search);
}
/** 今このページがService Workerに見てもらえているか */
export function swControlled() {
  try { return !!(navigator.serviceWorker && navigator.serviceWorker.controller); } catch (e) { return false; }
}

// Service Workerの更新を確かめ、新しい版があれば有効になるまで少し待つ（最大3秒）。
// 登録が無ければ登録し、有効なService Workerができるまで待つ（次の表示をService Workerに見てもらうため）。
// 有効なService Workerがあれば true
async function updateServiceWorker() {
  if (!swEnabled()) return false;
  let reg = await within(navigator.serviceWorker.getRegistration(), 3000);
  if (!reg) reg = await within(navigator.serviceWorker.register('service-worker.js'), 5000);
  if (!reg) return false;
  await within(reg.update(), 5000);
  const worker = reg.installing || reg.waiting;
  if (worker) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000);
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated' || worker.state === 'redundant') { clearTimeout(timer); resolve(); }
      });
    });
  }
  if (!reg.active) await within(navigator.serviceWorker.ready, 4000);
  return !!reg.active;
}

const CACHE_NAME = 'tai-hub-v1'; // service-worker.js の CACHE_NAME と同じ
const TARGET_KEY = 'sky_hub_update_target';
const RETRIED_KEY = 'sky_hub_update_retried';
const LAST_KEY = 'sky_hub_update_last'; // localStorage: 最後に「最新に更新」を試した時の様子（うまくいかない時の調べ用）
const RELOAD_PARAM = '_r'; // 開き直す時にページのアドレスへ付ける（起動時に消す）
const APP_FILE = /\.(?:js|css|json|html)$/;

// 今の保存分に入っているアプリのファイル（js・css・json・html）と、このページが読み込んだファイルのURL
async function collectAppUrls() {
  const urls = new Set();
  const add = (u) => {
    try {
      const x = new URL(u, location.href);
      if (x.origin !== location.origin || x.searchParams.has('fresh')) return;
      if (APP_FILE.test(x.pathname)) urls.add(x.origin + x.pathname + x.search);
    } catch (e) { /* noop */ }
  };
  if ('caches' in window) {
    for (const n of (await caches.keys()).filter((k) => k.startsWith('tai-hub-'))) {
      (await (await caches.open(n)).keys()).forEach((r) => add(r.url));
    }
  }
  performance.getEntriesByType('resource').forEach((e) => add(e.name));
  return [...urls];
}

// 配信網（CDN）のため込みを避けて ?fresh 付きで取り直し、元のURLで保存し直す。
// 読み込み直した直後の表示は、Service Workerがこの保存分をすぐ返す（新旧のファイルが混ざらない）
async function prefill(urls) {
  if (!('caches' in window)) return;
  const cache = await caches.open(CACHE_NAME);
  const scope = new URL('./', location.href);
  const jobs = [new URL('index.html', scope).href, ...urls];
  let i = 0;
  const worker = async () => {
    while (i < jobs.length) {
      const u = jobs[i++];
      try {
        const b = new URL(u);
        b.searchParams.set('fresh', Date.now().toString(36) + i);
        const res = await fetch(b.href, { cache: 'no-store', credentials: 'same-origin' });
        if (!res.ok) continue;
        const copy = new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
        await cache.put(u === jobs[0] ? new Request(new URL('index.html', scope).href) : new Request(u), copy);
      } catch (e) { /* 取れなかったものは、開いた時にService Workerが取る */ }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

// Service Workerに見てもらえていない時に備えて、ブラウザ自体のキャッシュも取り直す（cache:'reload' は保存してある分を使わずに取り、取ったもので置き換える）
async function warmHttpCache(urls) {
  let i = 0;
  const worker = async () => {
    while (i < urls.length) {
      const u = urls[i++];
      try { await fetch(u, { cache: 'reload', credentials: 'same-origin' }); } catch (e) { /* noop */ }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

/**
 * 保存分を消して最新版を取り直し、読み込み直す。
 * targetVersion（公開中の新しい版）を渡すと、読み込み直してもまだ前の版だった時に1回だけ自動でやり直す
 */
let refreshing = null;
export function refreshToLatest(targetVersion) {
  if (refreshing) return refreshing;
  const controlledBefore = swControlled();
  const prepare = (async () => {
    const urls = await collectAppUrls();
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('tai-hub-')).map((n) => caches.delete(n)));
    }
    const hasWorker = await updateServiceWorker();
    const jobs = [within(prefill(urls), 15000)];
    // このページがService Workerに見てもらえていない時は、次の表示もブラウザのキャッシュから出ることがある
    if (!controlledBefore) jobs.push(within(warmHttpCache(urls), 15000));
    await Promise.all(jobs);
    return hasWorker;
  })();
  refreshing = within(prepare, 20000).then((hasWorker) => {
    try {
      sessionStorage.setItem(RELOADED_FLAG, String(Date.now()));
      if (targetVersion) sessionStorage.setItem(TARGET_KEY, targetVersion);
      localStorage.setItem(LAST_KEY, JSON.stringify({ at: Date.now(), target: targetVersion || '', controlled: controlledBefore, worker: !!hasWorker }));
    } catch (e) { /* noop */ }
    if (controlledBefore) { location.reload(); return; }
    // 見てもらえていない時は読み込み直し（前の表示の取り方を引き継ぐことがある）ではなく、アドレスを変えて新しく開く
    const u = new URL(location.href);
    u.searchParams.set(RELOAD_PARAM, Date.now().toString(36));
    location.replace(u.href);
  });
  return refreshing;
}

/** 起動時に呼ぶ。開き直す時に付けた ?_r=… をアドレスから消す（ハッシュと他の値はそのまま） */
export function cleanReloadParam() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has(RELOAD_PARAM)) return;
    u.searchParams.delete(RELOAD_PARAM);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  } catch (e) { /* noop */ }
}

/** 最後に「最新に更新」を試した時の様子（なければ null） */
export function lastRefreshAttempt() {
  try { return JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch (e) { return null; }
}

/**
 * 起動時に呼ぶ。更新ボタンで目指した版にまだなっていなければ、1回だけ自動でやり直す。
 * 戻り値: 'retrying'（やり直し中）／'failed'（やり直してもまだ前の版）／false（目指した版になった・目指していない）
 * compare は js/app-update.js の compareVersion（ここで読み込むと循環するので渡してもらう）
 */
export function retryRefreshIfBehind(currentVersion, compare) {
  try {
    const target = sessionStorage.getItem(TARGET_KEY);
    if (!target) return false;
    const reached = !currentVersion || compare(currentVersion, target) >= 0;
    if (reached || sessionStorage.getItem(RETRIED_KEY)) {
      sessionStorage.removeItem(TARGET_KEY);
      sessionStorage.removeItem(RETRIED_KEY);
      return reached ? false : 'failed';
    }
    sessionStorage.setItem(RETRIED_KEY, '1');
    refreshToLatest(target);
    return 'retrying';
  } catch (e) { return false; }
}

// 更新ボタンで読み込み直した直後なら true（1回だけ）
function consumeRefreshedFlag() {
  try {
    const at = Number(sessionStorage.getItem(RELOADED_FLAG));
    sessionStorage.removeItem(RELOADED_FLAG);
    return at > 0 && Date.now() - at < 60000;
  } catch (e) { return false; }
}

/** 起動時に呼ぶ。更新ボタンで読み込み直した直後だけ「最新の状態にしました」を短く出す */
export function showRefreshedToastIfNeeded(message) {
  if (!consumeRefreshedFlag()) return;
  showToastMessage(message);
}
// 短い知らせ（読み込み直した直後など。ほかのモジュールからも使う）
export function showToastMessage(message) {
  const el = document.createElement('div');
  el.className = 'hub-refresh-toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 250);
  }, 2400);
}
