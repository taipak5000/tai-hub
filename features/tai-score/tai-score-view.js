/* ================================================================
   tai-score（楽譜づくり）のtai-hub移植版。公開面は mount(container, sub)/
   unmount() の2関数のみ（js/router-registry.js からマウントされる）。

   移植元: tai-score/index.html （~5979行のスタンドアロンページ）のうち、
   共有chrome（サイトドック・ツール引き出し・表示設定モーダル・プロフィール・
   独自nav・サイドバー）を除いた「このツール自身」の部分：ヒーローバナー・
   称号・ライブラリ・共有/読み込み/音声・画像・MIDIから作成/確認モーダル・
   フッター。作曲モード（エディタ）は tai-score-editor.js、演奏オーバーレイ
   （練習/試験/フリー演奏）は tai-score-perf.js に分けている。

   【意図的な簡略化・アダプテーション】
   - 独自のnav（タイトル+EN切替）・サイドバー（関連ツールドロワー）・
     独自のsite-dock・独自の表示設定モーダル（テーマ/言語/ショートカット
     有効化）は移植していない。tai-hubの共有chrome（js/chrome/tools-drawer.js・
     settings-modal.js・js/shortcuts.js）が同機能を既に提供しているため。
   - 独自の「バックアップ・復元」モーダル（曲データ(taiScoreSongs_v1)だけを
     対象にした書き出し/読み込み/全削除）は移植していない。tai-hubの共有
     設定モーダルが「全ツール共通のバックアップ・復元」（このツールの
     曲データを含む全localStorageキーが対象）を既に提供しており、狭い機能は
     重複するため。
   - 共有リンク（元は `#song=<code>` というページ自身のURLハッシュ）は、
     tai-hubのハッシュルーティング（#/tai-score）と衝突するため、ルーターの
     サブルートとして `#/tai-score/song=<code>` に載せ替えている
     （mount(container, sub)のsubを見て、'song='で始まっていれば共有コードとして
     デコードし、取り込んだあとlocation.hashを#/tai-scoreへ正規化する）。
   - モーダル（共有・保存/読み込み/音声・画像・MIDIから作成/確認/キー設定/
     作曲ツール）の開閉アニメーションは、tai-hubの共有.modal-overlay/
     .modal-cardのメカニクス（chrome.css。iosFade+sheetSlideUp、常にフルワイド
     ボトムシート）をそのまま流用する。独自のドラッグ&フリック物理演算
     （requestAnimationFrameのスプリング運動、~200行）は移植していない
     ──tai-hub全体でこの簡略化済みの「タップでの開閉のみ」方式に統一されて
     いるため足並みを揃えている（他の移植済みツールと同じ判断）。
   - inline onclick文字列ではなく、pf-modal.js等と同じ data-act 委譲方式で
     イベントを配線している（フレームストリップ・ライブラリ一覧など
     再描画されるDOMにも同じ委譲だけで対応できる）。
   ================================================================ */
import { titlesSlotHtml, refreshTitleLinks } from '../../js/titles.js';
import { CURRENT_LANG } from '../../js/i18n.js';
import { t } from './data/i18n-score.js';
import { PITCHES, INSTRUMENT_LABELS, instrumentLabel, noteLabel } from './data/constants.js';
import * as S from './tai-score-state.js';
import * as A from './tai-score-audio.js';
import {
  RT, escapeHtml, showToast, openModal, closeModal, closeOtherTopLevelOverlays,
  composeToolsSwitchTo, registerResetShareModalOutputs, showConfirm, closeConfirm,
  resetRuntimeForMount, teardownTrap, resetToastQueue,
} from './tai-score-runtime.js';
import * as E from './tai-score-editor.js';
import * as P from './tai-score-perf.js';
import * as AudioImport from './import/audio-import.js';
import * as ImageImport from './import/image-import.js';
import * as MidiImport from './import/midi-import.js';
import * as Sheet from './tai-score-sheet.js';
import * as R from './tai-score-recorder.js';
import { BUTTON_SYMBOLS_HTML, getButtonStyle, setButtonStyle } from './controller-buttons.js';
import * as GP from './tai-score-gamepad.js';

const STYLE_LINK_ID = 'tai-score-view-styles';
const ICON_SPRITE_ID = 'tai-score-icon-sprite';

E.registerTitlesRenderer(() => renderTitles());
// 「弾いて録音」: パネルが開いている間の音は録音へ回し、「作る」で新しい曲を登録する
E.setNoteInterceptor(idx => R.hit(idx));
R.registerSongCreator(song => {
  const songs = S.loadSongs();
  songs.unshift(song);
  S.saveSongs(songs);
  announceNewTitles(S.recordSongCreated());
  announceNewTitles(S.recordNoteCount(S.songNoteCount(song)));
  if (RT.perfMode) P.closePerformance();
  openEditor(song.id);
  showToast(t('recCreatedToast', { name: song.name }));
});
P.registerTitlesRenderer(() => renderTitles());

/* ================================================================
   公開API
   ================================================================ */
export function mount(container, sub) {
  injectStylesheet();
  injectLocalIconSprite();

  RT.containerEl = container;
  resetRuntimeForMount();
  RT.keyBindings = S.loadKeyBindings();
  RT.frameClipboard = S.loadFrameClipboard();
  RT.freePlayInstrument = S.getFreePlayInstrument();

  container.innerHTML = renderShell();
  registerResetShareModalOutputs(resetShareModalOutputs);

  E.populatePitchSelect();
  wireStaticEvents();
  wireDelegatedEvents();
  installGlobalKeydown();
  GP.start({ note: onGamepadNote, start: onGamepadStart, back: onGamepadBack, connected: onGamepadConnected });

  renderLibrary();
  renderTitles();

  if (sub && sub.startsWith('song=')) {
    // ⚠️ js/router.js の parseHashRoute() は `raw.split('/')` で toolKey/subの
    // 2要素しか取らないため、共有コード自体に"/"（標準Base64に頻出）が含まれると
    // subパラメータ側では途中で切れてしまう。router.js自体は編集対象外のため、
    // location.hashを自前で読み直し、"song="以降を"/"を保ったまま復元する。
    loadSharedSongFromSub(recoverFullSongCodeFromHash() || sub.slice('song='.length));
  }
}
// location.hash（例: "#/tai-score/song=G1:AbC/xYz=="）から、ルーターの2分割に
// よる欠落なしで "song=" 以降全体を取り出す。tai-score以外のルートや
// song=形式でない場合はnullを返す。
function recoverFullSongCodeFromHash() {
  // decodeURIComponent()はloadSharedSongFromSub()側で1回だけ行う（ここでは生のまま分割する）
  const raw = location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/');
  if (parts[0] !== 'tai-score' || !parts[1] || !parts[1].startsWith('song=')) return null;
  return parts.slice(1).join('/').slice('song='.length);
}

export function unmount() {
  GP.stop();
  R.discard(true); // 録音の途中で画面を離れたら、何も保存せずに捨てる
  Sheet.teardown();
  E.stopPlayback();
  A.cancelCountIn();
  resetToastQueue();
  teardownTrap();
  if (RT.boundKeydown) { document.removeEventListener('keydown', RT.boundKeydown); RT.boundKeydown = null; }
  RT.listenersAttached = false;
  RT.containerEl = null;
  RT.currentSong = null;
}

/* ================================================================
   スタイルシート・追加アイコンスプライトの注入（初回のみ）
   ================================================================ */
function injectStylesheet() {
  if (document.getElementById(STYLE_LINK_ID)) return;
  const link = document.createElement('link');
  link.id = STYLE_LINK_ID;
  link.rel = 'stylesheet';
  link.href = new URL('../../css/tai-score.css', import.meta.url).href;
  document.head.appendChild(link);
}
// tai-hub共有の#pf-icon-sprite(js/icon-sprite.js)にはこのツールでしか使わない
// アイコン(keyboard/lock/clock/medal/bolt/chevron-left/chevron-right/undo/redo/
// duplicate/download/stop/hammer)が含まれないため、衝突しない専用プレフィックス
// (ts-i-*)で少数だけ追加のスプライトを自前で持つ（共有ファイルは編集しない）。
// 中身は元のtai-score/index.html自身のスプライト定義そのまま。
const LOCAL_SPRITE_HTML = `<svg id="${ICON_SPRITE_ID}" style="position:absolute;width:0;height:0;overflow:hidden;" aria-hidden="true"><defs>
<symbol id="ts-i-keyboard" viewBox="0 0 24 24"><path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5Z"/><path d="M6.5 9.5h.01M9.5 9.5h.01M12.5 9.5h.01M15.5 9.5h.01M17.5 9.5h.01M6.5 12.5h.01M9.5 12.5h.01M12.5 12.5h.01M15.5 12.5h.01M17.5 12.5h.01M8 15.5h8"/></symbol>
<symbol id="ts-i-lock" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.094) translate(-12 -12)"><path d="M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z"/><path d="M8 11V8a4 4 0 1 1 8 0v3"/></g></symbol>
<symbol id="ts-i-clock" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.167) translate(-12 -12)"><path d="M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Z"/><path d="M12 8.2V12.3l3 1.8"/></g></symbol>
<symbol id="ts-i-medal" viewBox="0 0 24 24"><path d="M8 3l3 8M16 3l-3 8"/><path d="M12 20a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z"/><path d="M10 14.5l2-1.2 2 1.2"/></symbol>
<symbol id="ts-i-bolt" viewBox="0 0 24 24"><path d="M13 3L5 14h5l-1 7 9-12h-5Z"/></symbol>
<symbol id="ts-i-undo" viewBox="0 0 24 24"><path d="M7 8H4V5"/><path d="M4 8c2-3 5.5-4 8.5-3a7 7 0 1 1-4.5 12.5"/></symbol>
<symbol id="ts-i-redo" viewBox="0 0 24 24"><path d="M17 8h3V5"/><path d="M20 8c-2-3-5.5-4-8.5-3a7 7 0 1 0 4.5 12.5"/></symbol>
<symbol id="ts-i-duplicate" viewBox="0 0 24 24"><path d="M8.5 8.5V5.5A1.5 1.5 0 0 1 10 4h8.5A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H15.5"/><path d="M4 9.5A1.5 1.5 0 0 1 5.5 8h8A1.5 1.5 0 0 1 15 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 18.5Z"/></symbol>
<symbol id="ts-i-download" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.094) translate(-12 -12)"><path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></g></symbol>
<symbol id="ts-i-stop" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M6 6h12v12H6Z"/></symbol>
<symbol id="ts-i-print" viewBox="0 0 24 24"><path d="M7 9V4.5h10V9"/><path d="M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17"/><path d="M7 14h10v6H7Z"/></symbol>
<symbol id="ts-i-range" viewBox="0 0 24 24"><path d="M8 5H5v14h3M16 5h3v14h-3"/><path d="M9.5 12h5"/></symbol>
<symbol id="ts-i-paste" viewBox="0 0 24 24"><path d="M9 4.5h6v2.5H9Z"/><path d="M15 5.5h2.5A1.5 1.5 0 0 1 19 7v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V7a1.5 1.5 0 0 1 1.5-1.5H9"/><path d="M12 10.5v6M9.5 14l2.5 2.5 2.5-2.5"/></symbol>
<symbol id="ts-i-insert" viewBox="0 0 24 24"><path d="M4.5 6.5h5v11h-5ZM14.5 6.5h5v11h-5Z"/><path d="M12 3.5v17" stroke-dasharray="2 2"/></symbol>
<symbol id="ts-i-eraser" viewBox="0 0 24 24"><path d="M15.5 4.5l4 4-9 9h-4l-2-2a1.4 1.4 0 0 1 0-2Z"/><path d="M10 9l5 5M10.5 19.5H20"/></symbol>
<symbol id="ts-i-hammer" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.389) translate(-11.5 -12.1)"><path d="M14.8 6.2l3 3-2.1 2.1-3-3Z"/><path d="M12.7 8.3l-7.5 7.5v2.2h2.2l7.5-7.5Z"/></g></symbol>
${BUTTON_SYMBOLS_HTML}
</defs></svg>`;
function injectLocalIconSprite() {
  if (document.getElementById(ICON_SPRITE_ID)) return;
  document.body.insertAdjacentHTML('afterbegin', LOCAL_SPRITE_HTML);
}

/* ================================================================
   マークアップ（外枠）
   ================================================================ */
function renderShell() {
  return `
  <div class="tai-score-view">
    <div class="app-layout">
      <div>
        <header class="tool-nav-head"><h1><svg class="inline-icon" width="19" height="19"><use href="#i-music-note"/></svg> ${CURRENT_LANG === 'en' ? 'Sheet Music Maker' : '楽譜づくり'}</h1></header>

        <div class="banner banner-compact">
          <div class="banner-inner">
            <div class="banner-icon-wrap"><span class="banner-icon"><svg class="inline-icon" width="20" height="20"><use href="#i-sheet-music"/></svg></span></div>
            <div class="banner-text">
              <div class="banner-nums">
                <div class="bnum">
                  <span class="bnum-val" id="heroSongsVal">--</span>
                  <span class="bnum-lbl">${escapeHtml(t('heroSongsLabel'))}</span>
                </div>
                <div class="bnum">
                  <span class="bnum-val" id="heroPracticeVal">--</span>
                  <span class="bnum-lbl">${escapeHtml(t('heroPracticeLabel'))}</span>
                </div>
              </div>
              <div class="banner-desc">${escapeHtml(t('heroIntroShort'))}</div>
            </div>
          </div>
        </div>

        <div class="view-tabs">
          <button type="button" class="view-tab active" id="tabLibraryBtn" data-act="switch-view" data-view="library">${escapeHtml(t('tabLibrary'))}</button>
          <button type="button" class="view-tab" id="tabEditorBtn" data-act="switch-view" data-view="editor">${escapeHtml(t('tabEditor'))}</button>
          <button type="button" class="view-tab" data-act="open-free-mode">${escapeHtml(t('tabFreePlay'))}</button>
        </div>

        <section class="view-section active" id="viewLibrary">
          <div class="lib-toolbar">
            <input type="search" class="lib-search" id="librarySearch" placeholder="${escapeHtml(t('librarySearchPlaceholder'))}" aria-label="${escapeHtml(t('librarySearchPlaceholder'))}">
            <button type="button" class="new-song-btn" data-act="create-new-song">${escapeHtml(t('btnNewSong'))}</button>
          </div>
          <div class="lib-toolbar-sub">
            <button type="button" class="mini-btn lib-sub-btn" data-act="open-modal" data-modal="importModal">${escapeHtml(t('btnImport'))}</button>
            <button type="button" class="mini-btn lib-sub-btn" data-act="export-library-text">${escapeHtml(t('btnExportAllText'))}</button>
          </div>
          <div class="lib-import" role="group" aria-labelledby="libImportLabel">
            <div class="lib-import-label" id="libImportLabel">${escapeHtml(t('importOtherLabel'))}</div>
            <button type="button" class="lib-import-btn" data-act="open-audio-import">
              <svg class="inline-icon" width="18" height="18"><use href="#i-music-note"/></svg>
              <span class="lib-import-name">${escapeHtml(t('btnAudioImport'))}</span>
              <span class="lib-import-desc">${escapeHtml(t('audioImportShort'))}</span>
            </button>
            <button type="button" class="lib-import-btn" data-act="open-image-import">
              <svg class="inline-icon" width="18" height="18"><use href="#i-image"/></svg>
              <span class="lib-import-name">${escapeHtml(t('btnImageImport'))}</span>
              <span class="lib-import-desc">${escapeHtml(t('imageImportShort'))}</span>
            </button>
            <button type="button" class="lib-import-btn" data-act="open-midi-import">
              <svg class="inline-icon" width="18" height="18"><use href="#i-sheet-music"/></svg>
              <span class="lib-import-name">${escapeHtml(t('btnMidiImport'))}</span>
              <span class="lib-import-desc">${escapeHtml(t('midiImportShort'))}</span>
            </button>
          </div>
          <div class="lib-sort-row">
            <label>${escapeHtml(t('librarySortLabel'))}</label>
            <select id="librarySortSelect">
              <option value="updated">${escapeHtml(t('sortUpdated'))}</option>
              <option value="name">${escapeHtml(t('sortName'))}</option>
              <option value="bpm">${escapeHtml(t('sortBpm'))}</option>
              <option value="notes">${escapeHtml(t('sortNotes'))}</option>
            </select>
            <button type="button" class="mini-btn" data-act="clear-library-filters">${escapeHtml(t('clearLibraryFiltersBtn'))}</button>
          </div>
          <div class="song-list" id="songList"></div>
          ${titlesSlotHtml('score', 'in-score')}
        </section>

        <section class="view-section" id="viewEditor"></section>
      </div>
    </div>

    ${renderShareModal()}
    ${renderImportModal()}
    ${renderAudioImportModal()}
    ${renderImageImportModal()}
    ${renderMidiImportModal()}
    ${renderConfirmModal()}
    ${renderKeyBindModal()}
    ${renderPerfOverlay()}
    ${renderComposeOverlay()}
    ${renderComposeToolsModal()}
    ${Sheet.renderSheetOverlay()}


    <button type="button" class="floating-stop-btn" id="floatingStopBtn" data-act="stop-playback" title="${escapeHtml(t('stopBtn'))}" aria-label="${escapeHtml(t('stopBtn'))}"><svg class="inline-icon" width="16" height="16"><use href="#ts-i-stop"/></svg></button>

    <div class="toast" id="toast"></div>
  </div>`;
}

function renderShareModal() {
  return `
  <div class="modal-overlay" id="shareModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="shareModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="shareModalTitle">${escapeHtml(t('shareModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-modal" data-modal="shareModal"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>
      <div class="hint">${escapeHtml(t('shareHint1'))}</div>
      <button type="button" class="action-btn primary" data-act="generate-share-code">${escapeHtml(t('createShareCodeBtn'))}</button>
      <div id="shareOutputArea"></div>
      <div style="height:14px; border-top:1px solid var(--sep); margin-top:14px;"></div>
      <div class="hint" style="margin-top:14px;">${escapeHtml(t('shareHint2'))}</div>
      <button type="button" class="action-btn secondary" data-act="generate-text-sheet">${escapeHtml(t('createTextSheetBtn'))}</button>
      <div id="shareTextArea"></div>
      <div style="height:14px;"></div>
      <div class="hint">${escapeHtml(t('shareHint3'))}</div>
      <button type="button" class="action-btn secondary" data-act="download-native-file">${escapeHtml(t('downloadNativeBtn'))}</button>
      <button type="button" class="action-btn secondary" data-act="download-specy-file">${escapeHtml(t('downloadSpecyBtn'))}</button>
      <div id="shareStatus" class="status-msg"></div>
    </div>
  </div>`;
}
// 読み込みで「音の間隔をマスの長さで表す」チェック。4つの読み込み画面に同じ設定のチェックを置き、どれを変えても全部そろえる
function importLengthsToggleHtml(labelKey) {
  return `<label class="metronome-row import-lengths-row">
        <input type="checkbox" class="import-lengths-toggle">
        <span>${escapeHtml(t(labelKey))}</span>
      </label>`;
}
function syncImportLengthsToggles() {
  const on = S.importUseLengthsEnabled();
  document.querySelectorAll('.import-lengths-toggle').forEach(el => { el.checked = on; });
}
function renderImportModal() {
  return `
  <div class="modal-overlay" id="importModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="importModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="importModalTitle">${escapeHtml(t('importModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-modal" data-modal="importModal"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>
      <div class="hint">${escapeHtml(t('importHint'))}</div>
      <textarea class="code-box" id="importCodeInput" placeholder="${escapeHtml(t('importCodePlaceholder'))}"></textarea>
      <button type="button" class="action-btn secondary" data-act="import-from-code">${escapeHtml(t('loadFromCodeBtn'))}</button>
      <input type="file" id="importFileInput" accept=".json,.txt" style="display:none">
      <button type="button" class="action-btn secondary" data-act="trigger-file-input" data-target="importFileInput">${escapeHtml(t('loadFromFileBtn'))}</button>
      ${importLengthsToggleHtml('importUseLengthsSkyStudioLabel')}
      <div id="importStatus" class="status-msg"></div>
    </div>
  </div>`;
}
function renderAudioImportModal() {
  return `
  <div class="modal-overlay" id="audioImportModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="audioImportModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="audioImportModalTitle">${escapeHtml(t('audioImportModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-audio-import"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>
      <div class="hint">${escapeHtml(t('audioImportHint'))}</div>
      <div id="audioImportStep1">
        <input type="file" id="audioFileInput" accept="video/*,audio/*">
      </div>
      ${importLengthsToggleHtml('importUseLengthsLabel')}
      <div id="audioImportStep2" style="display:none;">
        <div class="hint" style="margin-top:10px;">${escapeHtml(t('audioDetectHint'))}</div>
        <div class="bpm-row" style="margin-top:8px;">
          <label>${escapeHtml(t('pitchLabel'))}</label>
          <select id="audioPitchSelect">${PITCHES.map(p => `<option value="${p}">${p}</option>`).join('')}</select>
        </div>
        <div class="sensitivity-row">
          <label>${escapeHtml(t('sensitivityLabel'))}</label>
          <input type="range" id="audioSensitivity" min="10" max="80" value="30">
        </div>
        <button type="button" class="action-btn primary" data-act="start-audio-analysis" id="audioAnalyzeBtn">${escapeHtml(t('startAudioAnalysisBtn'))}</button>
        <button type="button" class="action-btn secondary" data-act="audio-pick-again">${escapeHtml(t('pickAnotherFileBtn'))}</button>
      </div>
      <div class="import-review" id="audioImportReview" hidden></div>
      <div id="audioImportStep3" style="display:none;">
        <div class="hint">${escapeHtml(t('audioAnalyzingHint'))}</div>
        <div class="video-progress-bar"><div class="video-progress-fill" id="audioProgressFill"></div></div>
        <div id="audioProgressText" class="hint"></div>
        <button type="button" class="action-btn secondary" data-act="cancel-audio-analysis">${escapeHtml(t('cancelRetryBtn'))}</button>
      </div>
      <div id="audioImportStatus" class="status-msg"></div>
    </div>
  </div>`;
}
function renderImageImportModal() {
  return `
  <div class="modal-overlay" id="imageImportModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="imageImportModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="imageImportModalTitle">${escapeHtml(t('imageImportModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-image-import"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>
      <div class="hint">${t('imageImportHint')}</div>
      <div id="imageImportStep1">
        <input type="file" id="imageFileInput" accept="image/*" multiple>
        <div id="imageImportFileList" class="hint" style="margin-top:8px;"></div>
        ${importLengthsToggleHtml('importUseLengthsLabel')}
        <button type="button" class="action-btn primary" data-act="start-image-analysis">${escapeHtml(t('startImageAnalysisBtn'))}</button>
      </div>
      <div id="imageImportStep2" style="display:none;">
        <div class="hint">${escapeHtml(t('imageAnalyzingHint'))}</div>
        <div class="video-progress-bar"><div class="video-progress-fill" id="imageProgressFill"></div></div>
        <div id="imageProgressText" class="hint"></div>
        <button type="button" class="action-btn secondary" data-act="cancel-image-analysis">${escapeHtml(t('cancelRetryBtn'))}</button>
      </div>
      <div class="import-review" id="imageImportReview" hidden></div>
      <div id="imageImportStatus" class="status-msg"></div>
    </div>
  </div>`;
}
function renderMidiImportModal() {
  return `
  <div class="modal-overlay" id="midiImportModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="midiImportModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="midiImportModalTitle">${escapeHtml(t('midiImportModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-midi-import"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>
      <div class="hint">${escapeHtml(t('midiImportHint'))}</div>
      <!-- 端末によっては.midの種類（MIME）が分からず選べなくなるため、選べる種類は絞らない（中身の先頭で判定する） -->
      ${importLengthsToggleHtml('importUseLengthsLabel')}
      <input type="file" id="midiFileInput">
      <div id="midiImportParts" class="midi-parts" style="display:none;">
        <div class="hint midi-parts-hint">${escapeHtml(t('midiPartsHint'))}</div>
        <div class="midi-parts-list" id="midiPartsList" role="group" aria-label="${escapeHtml(t('midiPartsHint'))}"></div>
        <div class="midi-key-row">
          <label class="midi-key-label">${escapeHtml(t('midiKeyLabel'))}
            <select id="midiKeySelect"></select>
          </label>
          <p class="midi-key-note" id="midiKeyNote"></p>
        </div>
        <div class="import-review" id="midiImportReview" hidden></div>
      </div>
      <div id="midiImportStatus" class="status-msg"></div>
    </div>
  </div>`;
}
function renderConfirmModal() {
  return `
  <div class="modal-overlay" id="confirmModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="confirmModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="confirmModalTitle">${escapeHtml(t('confirmModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-confirm"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>
      <div class="hint" id="confirmModalMessage"></div>
      <button type="button" class="action-btn secondary" id="confirmModalOkBtn" data-act="confirm-ok" style="background:var(--red-btn); color:#fff; border-color:var(--red-btn);"></button>
      <button type="button" class="action-btn secondary" data-act="close-confirm">${escapeHtml(t('cancelBtn'))}</button>
    </div>
  </div>`;
}
/* ボタンの表示（キーボード／コントローラー）を切り替えた時に、キーの文字・ボタンの絵が出る所を全部描き直す */
function onButtonStyleChanged({ fromSheet = false } = {}) {
  const style = getButtonStyle();
  document.querySelectorAll('[data-act="set-button-style"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.style === style)));
  E.refreshAllKeyHints(); // 作曲画面のグリッド・ピアノ・五線譜と、開いている演奏画面
  E.renderKeyBindModal();
  if (!fromSheet) Sheet.refreshIfOpen();
}
function renderKeyBindModal() {
  return `
  <div class="modal-overlay" id="keyBindModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="keyBindModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="keyBindModalTitle">${escapeHtml(t('keyBindModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-key-bind-modal"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>
      <div class="btn-style-block">
        <div class="btn-style-label">${escapeHtml(t('buttonStyleLabel'))}</div>
        <div class="sheet-seg btn-style-seg" role="group" aria-label="${escapeHtml(t('buttonStyleLabel'))}">
          <button type="button" class="sheet-seg-btn" data-act="set-button-style" data-style="keyboard" aria-pressed="false">${escapeHtml(t('buttonStyleKeyboard'))}</button>
          <button type="button" class="sheet-seg-btn" data-act="set-button-style" data-style="controller" aria-pressed="false">${escapeHtml(t('buttonStyleController'))}</button>
        </div>
        <div class="hint btn-style-hint">${escapeHtml(t('buttonStyleHint'))}</div>
        <div class="hint btn-style-hint">${escapeHtml(t('gamepadHint'))}</div>
      </div>
      <div class="hint">${escapeHtml(t('keyBindHint'))}</div>
      <div class="keybind-list" id="keyBindList"></div>
      <button type="button" class="action-btn secondary" data-act="reset-key-bindings">${escapeHtml(t('resetKeyBindingsBtn'))}</button>
    </div>
  </div>`;
}
function renderPerfOverlay() {
  return `
  <div class="perf-overlay" id="perfOverlay">
    <div class="perf-header">
      <div style="display:flex; gap:6px;">
        <button type="button" class="perf-close" id="perfCloseBtn" data-act="close-performance">${escapeHtml(t('perfCloseEnd'))}</button>
        <button type="button" class="perf-close" data-act="open-key-bind-modal" title="${escapeHtml(t('keySettingsBtn'))}"><svg class="inline-icon" width="16" height="16"><use href="#ts-i-keyboard"/></svg></button>
        <button type="button" class="perf-close rec-open-btn" id="perfRecBtn" data-act="rec-open" data-host="free" title="${escapeHtml(t('recFreeOpenTitle'))}" style="display:none;"><span class="rec-dot" aria-hidden="true"></span>${escapeHtml(t('recFreeOpenBtn'))}</button>
      </div>
      <div class="perf-title" id="perfTitle"></div>
      <div class="perf-progress" id="perfProgress"></div>
    </div>
    <div class="perf-instrument-row" id="perfInstrumentRow" style="display:none;"></div>
    <div class="perf-grid" id="perfGrid"></div>
    <div class="perf-practice-tools" id="perfPracticeTools" hidden>
      <div class="perf-hint-seg" role="group" aria-label="${escapeHtml(t('hintLevelLabel'))}">
        <span class="perf-hint-label">${escapeHtml(t('hintLevelLabel'))}</span>
        ${[3, 2, 1, 0].map(lv => `<button type="button" class="perf-hint-btn" data-act="set-hint-level" data-level="${lv}" aria-pressed="false">${escapeHtml(t('hintLevel' + lv))}</button>`).join('')}
      </div>
      <label class="perf-preview-toggle">
        <input type="checkbox" id="perfPreviewToggle">
        <span>${escapeHtml(t('nextPreviewLabel'))}</span>
      </label>
      <label class="perf-preview-toggle">
        <input type="checkbox" id="perfAutoRepeatToggle">
        <span>${escapeHtml(t('autoRepeatLabel'))}</span>
      </label>
      <button type="button" class="perf-tool-btn" id="perfDemoBtn" data-act="perf-demo">${escapeHtml(t('demoBtn'))}</button>
    </div>
    <div class="perf-preview" id="perfPreview" aria-live="polite" hidden></div>
    <div class="perf-footer" id="perfFooter"></div>
    <div class="perf-lap-actions" id="perfLapActions" hidden></div>
    <div class="record-panel" id="perfRecordPanel" role="region" aria-label="${escapeHtml(t('recTitle'))}" hidden></div>
  </div>`;
}
function renderComposeOverlay() {
  return `
  <div class="compose-overlay" id="composeOverlay">
    <div class="compose-header">
      <button type="button" class="compose-close" data-act="switch-view" data-view="library" title="${escapeHtml(t('composeCloseTitle'))}" aria-label="${escapeHtml(t('composeCloseTitle'))}"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></button>
      <input type="text" id="songNameInput" class="compose-title-input" placeholder="${escapeHtml(t('songNamePlaceholder'))}">
      <div class="compose-header-actions">
        <button type="button" class="transport-btn primary" id="playBtn" data-act="toggle-playback">${escapeHtml(t('playBtn'))}</button>
        <button type="button" class="transport-btn" id="stopBtn" data-act="stop-playback" style="display:none;">${escapeHtml(t('stopBtn'))}</button>
        <button type="button" class="compose-tools-btn rec-open-btn" data-act="rec-open" data-host="compose" title="${escapeHtml(t('recOpenTitle'))}" aria-label="${escapeHtml(t('recOpenTitle'))}"><span class="rec-dot" aria-hidden="true"></span></button>
        <button type="button" class="compose-tools-btn" data-act="open-sheet-current" title="${escapeHtml(t('sheetOpenTitle'))}" aria-label="${escapeHtml(t('sheetOpenTitle'))}"><svg class="inline-icon" width="16" height="16"><use href="#i-sheet-music"/></svg></button>
        <button type="button" class="compose-tools-btn" data-act="open-modal" data-modal="composeToolsModal" title="${escapeHtml(t('composeToolsBtnTitle'))}" aria-label="${escapeHtml(t('composeToolsModalTitle'))}"><svg class="inline-icon" width="16" height="16"><use href="#ts-i-hammer"/></svg></button>
      </div>
    </div>

    <div class="last-result-row" id="lastResultRow"></div>

    <div class="compose-timeline-head">
      <span class="compose-timeline-label">${escapeHtml(t('frameSectionLabel'))}</span>
      <div class="compose-timeline-actions">
        <div class="jump-box">
          <input type="number" id="jumpFrameInput" min="1" inputmode="numeric" placeholder="${escapeHtml(t('jumpFramePlaceholder'))}" aria-label="${escapeHtml(t('jumpFrameAria'))}">
          <button type="button" class="mini-btn" data-act="jump-frame">${escapeHtml(t('jumpFrameBtn'))}</button>
        </div>
        <div class="timeline-view-tabs" role="group" aria-label="${escapeHtml(t('timelineViewGroupLabel'))}">
          <button type="button" class="timeline-view-tab" data-view="tile" data-act="set-timeline-view" title="${escapeHtml(t('timelineViewTileTitle'))}">${escapeHtml(t('timelineViewTile'))}</button>
          <button type="button" class="timeline-view-tab" data-view="column" data-act="set-timeline-view" title="${escapeHtml(t('timelineViewColumnTitle'))}">${escapeHtml(t('timelineViewColumn'))}</button>
        </div>
      </div>
    </div>
    <div class="compose-nav-row">
      <div class="section-chips" id="sectionChips" role="group" aria-label="${escapeHtml(t('sectionLabel'))}" hidden></div>
    </div>
    <div class="frame-strip compose-timeline view-tile" id="frameStrip"></div>

    <div class="compose-input-row compose-input-area">
      <div class="current-frame-card">
        <div class="current-frame-head">
          <div class="current-frame-label">${escapeHtml(t('currentFrameLabel'))}</div>
          <div class="current-frame-controls">
            <div class="input-mode-tabs">
              <button type="button" class="input-mode-tab" data-mode="grid" data-act="set-input-mode">${escapeHtml(t('inputModeGrid'))}</button>
              <button type="button" class="input-mode-tab" data-mode="piano" data-act="set-input-mode">${escapeHtml(t('inputModePiano'))}</button>
              <button type="button" class="input-mode-tab" data-mode="staff" data-act="set-input-mode">${escapeHtml(t('inputModeStaff'))}</button>
            </div>
          </div>
        </div>
        <div class="frame-len-row">
          <span class="frame-len-label" title="${escapeHtml(t('frameLenHint'))}">${escapeHtml(t('frameLenLabel'))}</span>
          <div class="frame-len-chips" id="frameLengthChips" role="group" aria-label="${escapeHtml(t('frameLenLabel'))}"></div>
        </div>
        <div class="triad-row">
          <span class="frame-len-label" title="${escapeHtml(t('triadHint'))}">${escapeHtml(t('triadLabel'))}</span>
          <div class="triad-chips" role="group" aria-label="${escapeHtml(t('triadLabel'))}">
            ${[0, 1, 2, 3, 4, 5, 6].map(r => `<button type="button" class="len-chip triad-chip" data-act="toggle-triad" data-root="${r}" title="${escapeHtml(t('triadChipTitle', { notes: [r, r + 2, r + 4].map(i => noteLabel(i)).join('・') }))}">${escapeHtml(noteLabel(r))}</button>`).join('')}
          </div>
        </div>
        <div class="frame-bpm-row" id="frameBpmRow">
          <label class="frame-bpm-toggle">
            <input type="checkbox" id="frameBpmOverrideToggle">
            <span>${escapeHtml(t('frameBpmOverrideLabel'))}</span>
          </label>
          <input type="number" id="frameBpmOverrideValue" min="40" max="999" style="display:none;">
          <span class="frame-bpm-range-note" id="frameBpmRangeNote" hidden></span>
        </div>
        <div class="big-grid" id="bigGrid"></div>
        <div class="piano-keys-wrap" id="pianoKeysWrap" style="display:none;">
          <div class="piano-keys" id="pianoKeys"></div>
          <div class="piano-hint">${escapeHtml(t('pianoWhiteKeysHint'))}</div>
        </div>
        <div class="staff-wrap" id="staffWrap" style="display:none;">
          <svg id="staffSvg" class="staff-svg" viewBox="0 0 170 162"></svg>
          <div class="piano-hint">${escapeHtml(t('staffClickHint'))}</div>
        </div>
      </div>
    </div>

    <div class="compose-edit-bar" role="toolbar" aria-label="${escapeHtml(t('editBarLabel'))}">
      <div class="edit-bar-nav">
        <button type="button" class="edit-nav-btn" data-act="select-prev-frame" title="${escapeHtml(t('railPrevFrameTitle'))} (←)" aria-label="${escapeHtml(t('railPrevFrameTitle'))}"><svg class="inline-icon" width="18" height="18"><use href="#i-chevron-left"/></svg></button>
        <span class="edit-pos-stack">
          <span class="edit-pos" id="editPos" aria-live="polite"></span>
          <span class="edit-time" id="editTime"></span>
        </span>
        <label class="auto-advance-toggle" title="${escapeHtml(t('autoAdvanceTitle'))}">
          <input type="checkbox" id="autoAdvanceToggle">
          <span>${escapeHtml(t('autoAdvanceLabel'))}</span>
        </label>
        <button type="button" class="edit-nav-btn primary" data-act="next-or-add-frame" title="${escapeHtml(t('nextOrAddTitle'))} (Enter)" aria-label="${escapeHtml(t('nextOrAddTitle'))}"><span class="edit-next-label" id="editNextLabel">${escapeHtml(t('nextFrameShort'))}</span><svg class="inline-icon" width="18" height="18"><use href="#i-chevron-right"/></svg></button>
      </div>
      <div class="edit-bar-tools">
        <button type="button" class="edit-tool-btn undo-edit-btn" data-act="undo-edit" disabled title="${escapeHtml(t('undoEditBtnTitle'))} (Ctrl+Z)" aria-label="${escapeHtml(t('undoEditBtnTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#ts-i-undo"/></svg></button>
        <button type="button" class="edit-tool-btn redo-edit-btn" data-act="redo-edit" disabled title="${escapeHtml(t('redoEditBtnTitle'))} (Ctrl+Y)" aria-label="${escapeHtml(t('redoEditBtnTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#ts-i-redo"/></svg></button>
        <span class="edit-bar-sep" aria-hidden="true"></span>
        <button type="button" class="edit-tool-btn range-mode-btn" data-act="toggle-range-mode" aria-pressed="false" title="${escapeHtml(t('rangeModeTitle'))} (Shift+←→)" aria-label="${escapeHtml(t('rangeModeTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#ts-i-range"/></svg><span class="edit-tool-label">${escapeHtml(t('rangeModeShort'))}</span></button>
        <button type="button" class="edit-tool-btn" data-act="copy-frame-range" title="${escapeHtml(t('copyEditRangeTitle'))} (Ctrl+C)" aria-label="${escapeHtml(t('copyEditRangeTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#ts-i-duplicate"/></svg></button>
        <button type="button" class="edit-tool-btn paste-frame-btn" data-act="paste-frame-range" disabled title="${escapeHtml(t('railPasteRangeTitle'))} (Ctrl+V)" aria-label="${escapeHtml(t('railPasteRangeTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#ts-i-paste"/></svg></button>
        <button type="button" class="edit-tool-btn" data-act="insert-frame-here" title="${escapeHtml(t('insertFrameAfterTitle'))} (Insert)" aria-label="${escapeHtml(t('insertFrameAfterTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#ts-i-insert"/></svg></button>
        <button type="button" class="edit-tool-btn" data-act="clear-frame-range" title="${escapeHtml(t('clearEditRangeTitle'))} (Backspace)" aria-label="${escapeHtml(t('clearEditRangeTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#ts-i-eraser"/></svg></button>
        <button type="button" class="edit-tool-btn danger" data-act="delete-frame-range" title="${escapeHtml(t('deleteEditRangeTitle'))} (Shift+Delete)" aria-label="${escapeHtml(t('deleteEditRangeTitle'))}"><svg class="inline-icon" width="17" height="17"><use href="#i-trash"/></svg></button>
      </div>
    </div>

    <div class="record-panel" id="recordPanel" role="region" aria-label="${escapeHtml(t('recTitle'))}" hidden></div>

    <div class="compose-bpm-footer">
      <div class="compose-bpm-row bpm-row compact">
        <label>BPM</label>
        <input type="range" id="bpmSlider" min="40" max="999" value="150">
        <input type="number" id="bpmNumber" min="40" max="999" value="150">
        <label class="playback-rate" title="${escapeHtml(t('playbackRateTitle'))}">${escapeHtml(t('playbackRateLabel'))}
          <select id="playbackRateSelect">${S.PLAYBACK_RATES.map(r => `<option value="${r}">×${r}</option>`).join('')}</select>
        </label>
      </div>
    </div>
  </div>`;
}
function renderComposeToolsModal() {
  return `
  <div class="modal-overlay" id="composeToolsModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="composeToolsModalTitle" tabindex="-1">
      <div class="modal-header">
        <span class="modal-title" id="composeToolsModalTitle">${escapeHtml(t('composeToolsModalTitle'))}</span>
        <button type="button" class="modal-close" data-act="close-modal" data-modal="composeToolsModal" aria-label="${escapeHtml(t('cancelBtn'))}"><span class="icon-chip" style="width:22px; height:22px;"><svg class="inline-icon" width="16" height="16"><use href="#i-close"/></svg></span></button>
      </div>

      <div class="compose-tools-section">
        <div class="editor-top-row" style="margin-bottom:0;">
          <select id="songPitchInput"></select>
          <select id="songInstrumentInput">
            ${Object.keys(INSTRUMENT_LABELS).map(code => `<option value="${code}">${escapeHtml(t('instrument' + code))}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="compose-tools-section">
        <div class="tap-tempo-row" style="margin-bottom:10px;">
          <button type="button" class="tap-tempo-btn" id="tapTempoBtn" data-act="tap-tempo">${escapeHtml(t('tapTempoBtn'))}</button>
          <span class="tap-tempo-hint" id="tapTempoHint">${escapeHtml(t('tapTempoHint'))}</span>
        </div>
        <label class="metronome-row" style="margin-bottom:0;">
          <input type="checkbox" id="metronomeToggle">
          <span>${escapeHtml(t('metronomeToggleLabel'))}</span>
        </label>
      </div>

      <div class="compose-tools-section">
        <p class="compose-tools-section-label">${escapeHtml(t('practiceRangeLabel'))}</p>
        <div class="practice-range-row">
          <input type="number" id="practiceRangeStart" min="1" value="1">
          <span class="range-sep">〜</span>
          <input type="number" id="practiceRangeEnd" min="1" value="1">
          <span class="range-unit">${escapeHtml(t('rangeUnit'))}</span>
          <button type="button" class="mini-btn" data-act="copy-practice-range">${escapeHtml(t('copyFrameRangeBtn'))}</button>
        </div>
        <select class="practice-section-select" id="practiceSectionSelect" aria-label="${escapeHtml(t('practiceSectionLabel'))}" hidden></select>
        <label class="metronome-row">
          <input type="checkbox" id="loopRangeToggle">
          <span>${escapeHtml(t('loopRangeToggleLabel'))}</span>
        </label>
        <label class="metronome-row" style="margin-bottom:0;">
          <input type="checkbox" id="noScrollToggle">
          <span>${escapeHtml(t('noScrollToggleLabel'))}</span>
        </label>
        <div class="frame-clipboard-row" style="margin-top:10px; margin-bottom:0;">
          <button type="button" class="mini-btn paste-frame-btn" data-act="paste-frame-range" disabled>${escapeHtml(t('pasteFrameRangeBtn'))}</button>
          <span class="frame-clipboard-hint" id="frameClipboardHint"></span>
        </div>
      </div>

      <div class="compose-tools-section section-tools">
        <p class="compose-tools-section-label">${escapeHtml(t('sectionLabel'))}</p>
        <div class="range-tools-btns">
          <input type="text" id="sectionLabelInput" maxlength="20" placeholder="${escapeHtml(t('sectionLabelPlaceholder'))}" aria-label="${escapeHtml(t('sectionLabelAria'))}">
          <button type="button" class="mini-btn" data-act="add-section" id="sectionAddHere"></button>
        </div>
        <ul class="section-list" id="sectionList"></ul>
      </div>

      <div class="compose-tools-section">
        <p class="compose-tools-section-label">${escapeHtml(t('blankBulkLabel'))}</p>
        <div class="range-tools-btns">
          <input type="number" id="blankCountInput" min="1" max="100" value="4" aria-label="${escapeHtml(t('blankCountAria'))}">
          <span class="range-unit">${escapeHtml(t('blankCountUnit'))}</span>
          <button type="button" class="mini-btn" data-act="insert-blank-frames" data-where="after">${escapeHtml(t('blankInsertBtn'))}</button>
          <button type="button" class="mini-btn" data-act="insert-blank-frames" data-where="end">${escapeHtml(t('blankAppendBtn'))}</button>
        </div>
      </div>

      <div class="compose-tools-section range-tools">
        <p class="compose-tools-section-label">${escapeHtml(t('rangeToolsLabel'))}</p>
        <p class="range-tools-target" id="rangeToolsTarget"></p>
        <div class="range-tools-group">
          <button type="button" class="mini-btn" id="selToPracticeBtn" data-act="selection-to-practice-range">${escapeHtml(t('selToPracticeBtn'))}</button>
        </div>

        <div class="range-tools-group">
          <span class="range-tools-sub">${escapeHtml(t('pasteModeLabel'))}</span>
          <div class="seg" role="group" aria-label="${escapeHtml(t('pasteModeLabel'))}">
            <button type="button" class="seg-btn paste-mode-btn" data-act="set-paste-mode" data-mode="insert" aria-pressed="true">${escapeHtml(t('pasteModeInsert'))}</button>
            <button type="button" class="seg-btn paste-mode-btn" data-act="set-paste-mode" data-mode="overwrite" aria-pressed="false">${escapeHtml(t('pasteModeOverwrite'))}</button>
          </div>
        </div>

        <div class="range-tools-group">
          <span class="range-tools-sub">${escapeHtml(t('shiftNotesLabel'))}</span>
          <div class="range-tools-btns">
            <button type="button" class="mini-btn" data-act="shift-range-notes" data-delta="-7" title="${escapeHtml(t('shiftOctaveDownTitle'))}">−7</button>
            <button type="button" class="mini-btn" data-act="shift-range-notes" data-delta="-1">−1</button>
            <button type="button" class="mini-btn" data-act="shift-range-notes" data-delta="1">＋1</button>
            <button type="button" class="mini-btn" data-act="shift-range-notes" data-delta="7" title="${escapeHtml(t('shiftOctaveUpTitle'))}">＋7</button>
          </div>
          <label class="range-tools-inline">${escapeHtml(t('shiftModeLabel'))}
            <select id="shiftModeSelect">
              <option value="wrap">${escapeHtml(t('shiftModeWrap'))}</option>
              <option value="drop">${escapeHtml(t('shiftModeDrop'))}</option>
              <option value="abort">${escapeHtml(t('shiftModeAbort'))}</option>
            </select>
          </label>
          <p class="range-tools-hint">${escapeHtml(t('shiftNotesHint'))}</p>
        </div>

        <div class="range-tools-group">
          <span class="range-tools-sub">${escapeHtml(t('rangeShapeLabel'))}</span>
          <div class="range-tools-btns">
            <button type="button" class="mini-btn" data-act="reverse-range">${escapeHtml(t('reverseRangeBtn'))}</button>
            <button type="button" class="mini-btn" data-act="invert-range">${escapeHtml(t('invertRangeBtn'))}</button>
          </div>
        </div>

        <div class="range-tools-group">
          <span class="range-tools-sub">${escapeHtml(t('stretchLabel'))}</span>
          <div class="range-tools-btns">
            <button type="button" class="mini-btn" data-act="stretch-range" data-factor="2">${escapeHtml(t('stretchDoubleBtn'))}</button>
            <button type="button" class="mini-btn" data-act="stretch-range" data-factor="0.5">${escapeHtml(t('stretchHalfBtn'))}</button>
          </div>
          <p class="range-tools-hint">${escapeHtml(t('stretchHint'))}</p>
        </div>

        <div class="range-tools-group">
          <span class="range-tools-sub">${escapeHtml(t('repeatPasteLabel'))}</span>
          <div class="range-tools-btns">
            <label class="range-tools-inline"><input type="radio" name="repeatSource" value="range" checked> ${escapeHtml(t('repeatSourceRange'))}</label>
            <label class="range-tools-inline"><input type="radio" name="repeatSource" value="clipboard" id="repeatSourceClipboard"> ${escapeHtml(t('repeatSourceClipboard'))}</label>
          </div>
          <div class="range-tools-btns">
            <input type="number" id="repeatCountInput" min="2" max="16" value="2" aria-label="${escapeHtml(t('repeatCountLabel'))}">
            <span class="range-unit">${escapeHtml(t('repeatCountUnit'))}</span>
            <button type="button" class="mini-btn" data-act="repeat-paste">${escapeHtml(t('repeatPasteBtn'))}</button>
          </div>
        </div>
      </div>

      <div class="compose-tools-section" style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:0;">
        <button type="button" class="transport-btn" data-act="compose-tools-switch" data-target="practice">${escapeHtml(t('practiceModeBtn'))}</button>
        <button type="button" class="transport-btn" data-act="compose-tools-switch" data-target="test">${escapeHtml(t('testModeBtn'))}</button>
        <button type="button" class="transport-btn" data-act="compose-tools-switch" data-target="share">${escapeHtml(t('shareBtn'))}</button>
        <button type="button" class="transport-btn" data-act="compose-tools-switch" data-target="keybind">${escapeHtml(t('keySettingsBtn'))}</button>
      </div>
    </div>
  </div>`;
}

/* ================================================================
   称号（実績）の描画・ヒーローバナー更新
   ================================================================ */
// 称号の一覧は称号一覧（#/titles）へ移した。ここでは獲得数の案内だけを最新にする（ヒーローの数字は今まで通り）
function renderTitles() {
  const d = S.loadTitlesData();
  refreshTitleLinks(document.querySelector('.tai-score-view') || document);
  const songsValEl = document.getElementById('heroSongsVal');
  const practiceValEl = document.getElementById('heroPracticeVal');
  if (songsValEl) songsValEl.textContent = d.songsCreatedTotal;
  if (practiceValEl) practiceValEl.textContent = d.practiceCountTotal;
}
function announceNewTitles(newlyEarned) {
  if (!newlyEarned || !newlyEarned.length) return;
  newlyEarned.forEach(ti => showToast(t('titleUnlockedToast', { name: t(ti.nameKey) })));
  renderTitles();
}

/* ================================================================
   ライブラリ
   ================================================================ */
let librarySort = S.loadLibrarySort();
function onLibrarySortChange(v) {
  librarySort = S.LIBRARY_SORT_MODES.includes(v) ? v : 'updated';
  S.saveLibrarySort(librarySort);
  renderLibrary();
}
function clearLibraryFilters() {
  const searchInput = document.getElementById('librarySearch');
  if (searchInput) searchInput.value = '';
  librarySort = 'updated';
  S.saveLibrarySort(librarySort);
  renderLibrary();
  if (searchInput) searchInput.focus(); // 押したボタンが隠れるので、検索欄へフォーカスを移す
}
function getSortedFilteredSongs() {
  const q = (document.getElementById('librarySearch').value || '').trim().toLowerCase();
  let songs = S.sortSongs(S.loadSongs(), librarySort);
  if (q) songs = songs.filter(s => s.name.toLowerCase().includes(q));
  return songs;
}
function renderLibrary() {
  const sortSelect = document.getElementById('librarySortSelect');
  if (sortSelect) sortSelect.value = librarySort;
  const hasAnySongs = S.loadSongs().length > 0;
  const songs = getSortedFilteredSongs();
  const container = document.getElementById('songList');
  if (!container) return;
  // 曲が無いうちは並び替え・一括書き出しを出さない。絞り込み・並び替えを変えていない間は「クリア」も出さない
  const searchEl = document.getElementById('librarySearch');
  const filtered = !!(searchEl && searchEl.value.trim()) || librarySort !== 'updated';
  const sortRow = document.querySelector('.tai-score-view .lib-sort-row');
  if (sortRow) sortRow.hidden = !hasAnySongs;
  const clearBtn = document.querySelector('.tai-score-view [data-act="clear-library-filters"]');
  if (clearBtn) clearBtn.hidden = !filtered;
  const exportBtn = document.querySelector('.tai-score-view [data-act="export-library-text"]');
  if (exportBtn) exportBtn.hidden = !hasAnySongs;
  if (songs.length === 0) {
    container.innerHTML = hasAnySongs
      ? `<div class="empty-state">${escapeHtml(t('noSearchResultsText'))}</div>`
      : `<div class="empty-state">${escapeHtml(t('emptyLibraryText'))}<br><br>
        <button type="button" class="mini-btn primary" data-act="open-modal" data-modal="importModal">${escapeHtml(t('importModalTitle'))}</button></div>`;
    return;
  }
  const dateOf = ts => { const d = new Date(ts); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
  const chip = (label, value) => `<span class="song-chip"><span class="song-chip-k">${escapeHtml(label)}</span>${escapeHtml(String(value))}</span>`;
  container.innerHTML = songs.map(s => {
    const name = s.name || t('untitledSong');
    const chips = [
      S.needsReview(s) ? `<span class="song-chip review-chip" title="${escapeHtml(t('reviewChipTitle'))}">${escapeHtml(t('reviewChip'))}</span>` : '',
      chip('BPM', s.bpm),
      s.pitch ? chip(t('pitchLabel'), s.pitch) : '',
      s.instrument ? chip(t('chipInstrument'), INSTRUMENT_LABELS[s.instrument] ? t('instrument' + s.instrument) : instrumentLabel(s.instrument)) : '',
      chip(t('chipFrames'), s.frames.length),
      chip(t('chipNotes'), S.songNoteCount(s)),
      chip(t('chipUpdated'), dateOf(s.updatedAt)),
    ].join('');
    const results = [];
    const pr = s.lastPracticeResult;
    const tr = s.lastTestResult;
    if (pr && pr.at) results.push(t('lastPracticeResultText', { date: dateOf(pr.at) }));
    if (tr && tr.at) results.push(t(tr.mistakes === 0 ? 'lastTestResultTextNoMistake' : 'lastTestResultText', { date: dateOf(tr.at), count: tr.mistakes }));
    // カード本体のタップでも開く（中のボタンは closest('[data-act]') が先に拾うので競合しない）
    return `
      <div class="song-card" data-song-id="${s.id}" data-act="open-editor" data-id="${s.id}">
        <div class="song-card-head">
          <div class="song-card-name">${escapeHtml(name)}</div>
          <button type="button" class="song-card-del" data-act="delete-song" data-id="${s.id}" title="${escapeHtml(t('deleteBtn'))}" aria-label="${escapeHtml(t('deleteSongAria', { name }))}"><svg class="inline-icon" width="16" height="16"><use href="#i-trash"/></svg></button>
        </div>
        <div class="song-chips">${chips}</div>
        ${results.length ? `<div class="song-card-results">${results.map(r => `<div>${escapeHtml(r)}</div>`).join('')}</div>` : ''}
        <div class="song-card-btns">
          <button type="button" class="mini-btn primary" data-act="open-editor" data-id="${s.id}">${escapeHtml(t('openBtn'))}</button>
          <button type="button" class="mini-btn" data-act="practice-song" data-id="${s.id}">${escapeHtml(t('practiceSongBtn'))}</button>
          <button type="button" class="mini-btn" data-act="open-sheet" data-id="${s.id}">${escapeHtml(t('sheetViewBtn'))}</button>
          <button type="button" class="mini-btn" data-act="duplicate-song" data-id="${s.id}">${escapeHtml(t('duplicateBtn'))}</button>
        </div>
      </div>`;
  }).join('');
}
function exportLibraryAsTextSheets() {
  const songs = S.sortSongs(S.loadSongs(), librarySort);
  if (songs.length === 0) { showToast(t('noSongToast')); return; }
  const SEP = '\n\n' + '─'.repeat(32) + '\n\n';
  const text = songs.map(s => S.songToTextSheet(s)).join(SEP);
  const dateStr = new Date().toISOString().slice(0, 10);
  S.downloadBlob(text, `tai-score-library_${dateStr}.txt`, 'text/plain');
  showToast(t('downloadedToast'));
}

let creatingNewSongLock = false;
function createNewSong() {
  if (creatingNewSongLock) return;
  creatingNewSongLock = true;
  setTimeout(() => { creatingNewSongLock = false; }, 1500);

  RT.currentSong = {
    id: S.genId(), name: t('newSongName'), bpm: 150, pitch: 'C', instrument: 'Harp',
    frames: [[], [], [], [], [], [], [], []], updatedAt: Date.now(),
  };
  RT.selectedFrameIndex = 0;
  const songs = S.loadSongs();
  songs.unshift(RT.currentSong);
  S.saveSongs(songs);
  announceNewTitles(S.recordSongCreated());
  openEditor(RT.currentSong.id);
}
function openEditor(id, frameIndex) {
  R.discard(true); // 曲を切り替える時は、録音の途中のものを捨てる
  const songs = S.loadSongs();
  const song = songs.find(s => s.id === id);
  if (!song) return;
  RT.currentSong = song;
  RT.selectedFrameIndex = frameIndex || 0;
  switchView('editor');
  E.renderEditor();
  if (frameIndex) scrollEditorToFrame(frameIndex);
}
function scrollEditorToFrame(fi) {
  const box = document.getElementById('frameBox_' + fi);
  if (box) box.scrollIntoView({ block: 'nearest', inline: 'center' });
}
/* 譜面ビュー（tai-score-sheet.js）。ライブラリからは保存済みの曲を、作曲モードからは編集中の曲を見せる。
   「このマスを編集」は、ライブラリからならその曲をそのマスで開き、作曲モードからならそのマスを選び直す。 */
function openSheetForSong(id) {
  const song = S.loadSongs().find(s => s.id === id);
  if (!song) return;
  Sheet.open(song, 0, fi => openEditor(id, fi));
}
function openSheetForCurrent() {
  if (!RT.currentSong) return;
  E.stopPlayback();
  Sheet.open(RT.currentSong, RT.selectedFrameIndex, fi => {
    RT.selectedFrameIndex = fi;
    E.renderFrameStrip();
    E.renderBigGrid();
    scrollEditorToFrame(fi);
  });
}
function focusLibraryFallback() {
  const first = document.querySelector('#songList .mini-btn') || document.getElementById('librarySearch');
  if (first) first.focus();
}
function focusLibraryRowNear(index) {
  const cards = document.querySelectorAll('#songList .song-card');
  if (cards.length === 0) { focusLibraryFallback(); return; }
  const card = cards[Math.max(0, Math.min(index, cards.length - 1))];
  const btn = card.querySelector('.song-card-del') || card.querySelector('.mini-btn');
  if (btn) btn.focus(); else focusLibraryFallback();
}
function focusSongCardButton(songId, selector) {
  const card = document.querySelector(`#songList .song-card[data-song-id="${songId}"]`);
  const btn = card && card.querySelector(selector);
  if (btn) { btn.focus(); return true; }
  return false;
}
function deleteSong(id) {
  showConfirm(t('deleteSongConfirm'), () => {
    const idx = getSortedFilteredSongs().findIndex(s => s.id === id);
    S.saveSongs(S.loadSongs().filter(s => s.id !== id));
    if (RT.currentSong && RT.currentSong.id === id) RT.currentSong = null;
    renderLibrary();
    showToast(t('deletedToast'));
    focusLibraryRowNear(idx);
  }, t('deleteConfirmBtn'));
}
let duplicatingSongLock = false;
function duplicateSong(id) {
  if (duplicatingSongLock) return;
  duplicatingSongLock = true;
  setTimeout(() => { duplicatingSongLock = false; }, 1500);

  const songs = S.loadSongs();
  const song = songs.find(s => s.id === id);
  if (!song) return;
  const clone = JSON.parse(JSON.stringify(song));
  clone.id = S.genId();
  clone.name = song.name + t('duplicateSuffix');
  clone.updatedAt = Date.now();
  delete clone.lastPracticeResult;
  delete clone.lastTestResult;
  delete clone.frameMistakes; // 練習の記録は複製しない（新しい曲として始める）
  delete clone.testHistory;
  delete clone.practiceHintLevel;
  songs.unshift(clone);
  S.saveSongs(songs);
  announceNewTitles(S.recordSongCreated());
  announceNewTitles(S.recordNoteCount(S.songNoteCount(clone)));
  renderLibrary();
  showToast(t('duplicatedToast'));
  if (!focusSongCardButton(clone.id, '.mini-btn.primary')) focusLibraryFallback();
}

function switchView(view) {
  closeOtherTopLevelOverlays();
  document.getElementById('viewLibrary').classList.toggle('active', view === 'library');
  document.getElementById('viewEditor').classList.toggle('active', view === 'editor');
  document.getElementById('tabLibraryBtn').classList.toggle('active', view === 'library');
  document.getElementById('tabEditorBtn').classList.toggle('active', view === 'editor');
  if (view === 'library') { R.discard(); E.stopPlayback(); E.closeComposeMode(); RT.currentSong = null; renderLibrary(); return; }
  if (view === 'editor' && !RT.currentSong) {
    const songs = S.loadSongs();
    if (songs.length > 0) openEditor(S.sortSongs(songs, 'updated')[0].id);
    else createNewSong();
    return;
  }
  if (view === 'editor') { E.renderEditor(); E.openComposeMode(); }
}

/* ================================================================
   共有・保存モーダル
   ================================================================ */
function resetShareModalOutputs() {
  RT.lastShareCode = null;
  const outputEl = document.getElementById('shareOutputArea');
  const textEl = document.getElementById('shareTextArea');
  const statusEl = document.getElementById('shareStatus');
  if (outputEl) outputEl.innerHTML = '';
  if (textEl) textEl.innerHTML = '';
  if (statusEl) { statusEl.textContent = ''; statusEl.className = 'status-msg'; }
}
async function generateShareCode() {
  const statusEl = document.getElementById('shareStatus');
  const outputEl = document.getElementById('shareOutputArea');
  statusEl.textContent = '';
  try {
    RT.lastShareCode = await S.encodeShareCode({ kind: 'tai-score-song', v: 1, song: S.stripPersonalPracticeData(RT.currentSong) });
    outputEl.innerHTML = `
      <textarea class="code-box" id="shareCodeOutput" readonly data-act="select-all">${escapeHtml(RT.lastShareCode)}</textarea>
      <button type="button" class="action-btn secondary" data-act="copy-share-code">${escapeHtml(t('copyShareCodeBtn'))}</button>`;
  } catch (e) {
    statusEl.className = 'status-msg err';
    statusEl.textContent = t('codeGenFailed');
  }
}
async function copyShareCode() {
  const ta = document.getElementById('shareCodeOutput');
  if (!ta) return;
  ta.select();
  const statusEl = document.getElementById('shareStatus');
  try {
    await navigator.clipboard.writeText(ta.value);
    statusEl.className = 'status-msg ok';
    statusEl.textContent = t('copySuccessShare');
  } catch (e) {
    statusEl.className = 'status-msg err';
    statusEl.textContent = t('copyFailedShare');
  }
}
function generateTextSheet() {
  const text = S.songToTextSheet(RT.currentSong);
  document.getElementById('shareTextArea').innerHTML = `
    <textarea class="code-box" id="shareTextOutput" readonly data-act="select-all" style="min-height:130px; font-family:monospace;">${escapeHtml(text)}</textarea>
    <button type="button" class="action-btn secondary" data-act="copy-text-sheet">${escapeHtml(t('copyTextBtn'))}</button>
    <button type="button" class="action-btn secondary" data-act="download-text-sheet">${escapeHtml(t('downloadTextBtn'))}</button>`;
}
async function copyTextSheet() {
  const ta = document.getElementById('shareTextOutput');
  if (!ta) return;
  ta.select();
  const statusEl = document.getElementById('shareStatus');
  try {
    await navigator.clipboard.writeText(ta.value);
    statusEl.className = 'status-msg ok';
    statusEl.textContent = t('copySuccessText');
  } catch (e) {
    statusEl.className = 'status-msg err';
    statusEl.textContent = t('copyFailedText');
  }
}
function downloadTextSheet() {
  S.downloadBlob(S.songToTextSheet(RT.currentSong), `${S.sanitizeFilename(RT.currentSong.name || 'song')}.txt`, 'text/plain');
  showToast(t('downloadedToast'));
}
function downloadNativeFile() {
  S.downloadBlob(JSON.stringify({ kind: 'tai-score-song', v: 1, song: S.stripPersonalPracticeData(RT.currentSong) }, null, 1),
    `${S.sanitizeFilename(RT.currentSong.name || 'song')}.taiscore.json`, 'application/json');
  showToast(t('downloadedToast'));
}
function downloadSpecyFile() {
  S.downloadBlob(JSON.stringify(S.songToSpecyFormat(RT.currentSong), null, 1),
    `${S.sanitizeFilename(RT.currentSong.name || 'song')}.json`, 'application/json');
  showToast(t('downloadedToast'));
}

/* ================================================================
   インポート（共有コード・テキスト譜面・ファイル）
   ================================================================ */
async function importFromCode() {
  const statusEl = document.getElementById('importStatus');
  const code = document.getElementById('importCodeInput').value.trim();
  if (!code) return;
  try {
    if (S.isAbcTextSheet(code)) {
      finishImport(S.textSheetToSong(code), statusEl, '');
      return;
    }
    let payload;
    try {
      payload = await S.decodeShareCode(code);
    } catch (e) {
      payload = JSON.parse(code);
    }
    const { songs, extraNote } = S.pickImportableSongs(payload);
    finishImport(songs, statusEl, extraNote);
  } catch (e) {
    statusEl.className = 'status-msg err';
    statusEl.textContent = t('importFailedCode');
  }
}
function importFromFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('importStatus');
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const text = S.decodeFileBuffer(reader.result);
      let songs, extraNote = '';
      if (S.isAbcTextSheet(text)) {
        songs = [S.textSheetToSong(text)];
      } else {
        const parsed = JSON.parse(text);
        ({ songs, extraNote } = S.pickImportableSongs(parsed));
      }
      finishImport(songs, statusEl, extraNote);
    } catch (e) {
      statusEl.className = 'status-msg err';
      statusEl.textContent = t('importFailedFile');
    }
  };
  reader.readAsArrayBuffer(file);
  event.target.value = '';
}
function finishImport(songOrSongs, statusEl, extraNote, modalId) {
  modalId = modalId || 'importModal';
  const newSongs = Array.isArray(songOrSongs) ? songOrSongs : [songOrSongs];
  newSongs.forEach(song => { if (!song.frames || song.frames.length === 0) song.frames = [[]]; });
  const songs = S.loadSongs();
  songs.unshift(...newSongs);
  S.saveSongs(songs);
  newSongs.forEach(song => {
    announceNewTitles(S.recordSongCreated());
    announceNewTitles(S.recordNoteCount(S.songNoteCount(song)));
  });
  statusEl.className = 'status-msg ok';
  statusEl.textContent = t('importedSongStatus', { name: newSongs[0].name, note: extraNote || '' });
  if (modalId === 'importModal') {
    const codeInput = document.getElementById('importCodeInput');
    if (codeInput) codeInput.value = '';
  }
  setTimeout(() => {
    closeModal(modalId);
    openEditor(newSongs[0].id);
    const nameInput = document.getElementById('songNameInput');
    if (nameInput) nameInput.focus();
  }, 700);
}

/* ================================================================
   読み込みの「確かめてから作る」（音声・MIDI・楽譜画像で共通）
   解析が終わっても曲は作らず、要約と試聴を出す。「この内容で曲を作る」を押した時だけ
   finishImport() で登録する（やめた時・条件を変えた時は、曲も称号の累計も増えない）。
   ================================================================ */
let pendingImport = null;   // { modalId, song, note }
let importPreviewTimer = null;
function stopImportPreview() {
  clearTimeout(importPreviewTimer);
  importPreviewTimer = null;
  document.querySelectorAll('[data-act="import-preview"]').forEach(btn => { btn.textContent = t('importPreviewBtn'); });
}
function clearImportReview() {
  stopImportPreview();
  pendingImport = null;
  document.querySelectorAll('.import-review').forEach(el => { el.hidden = true; el.innerHTML = ''; });
}
function showImportReview(modalId, reviewId, song, note, extraLine) {
  stopImportPreview();
  pendingImport = { modalId, song, note };
  const box = document.getElementById(reviewId);
  if (!box) return;
  box.hidden = false;
  box.innerHTML = `
    <p class="import-review-summary">${escapeHtml(t('importSummary', { notes: S.songNoteCount(song), frames: song.frames.length, bpm: song.bpm, time: S.formatDuration(S.songDurationSec(song)) }))}</p>
    ${extraLine ? `<p class="import-review-extra">${escapeHtml(extraLine)}</p>` : ''}
    <div class="import-review-actions">
      <button type="button" class="action-btn secondary" data-act="import-preview">${escapeHtml(t('importPreviewBtn'))}</button>
      <button type="button" class="action-btn primary" data-act="import-create">${escapeHtml(t('importCreateBtn'))}</button>
    </div>`;
}
function toggleImportPreview(btn) {
  if (!pendingImport) return;
  if (importPreviewTimer) { stopImportPreview(); return; }
  const song = pendingImport.song;
  let i = 0;
  btn.textContent = t('importPreviewStop');
  const step = () => {
    if (!pendingImport || pendingImport.song !== song || i >= song.frames.length) { stopImportPreview(); return; }
    A.playFrame(song.frames[i], song.pitch, song.instrument);
    const wait = S.frameDurationMs(song, i);
    i++;
    importPreviewTimer = setTimeout(step, wait);
  };
  step();
}
function createFromImportReview() {
  if (!pendingImport) return;
  const { modalId, song, note } = pendingImport;
  stopImportPreview();
  pendingImport = null;
  const statusEl = document.getElementById({ audioImportModal: 'audioImportStatus', imageImportModal: 'imageImportStatus', midiImportModal: 'midiImportStatus' }[modalId]);
  document.querySelectorAll('.import-review').forEach(el => { el.hidden = true; el.innerHTML = ''; });
  finishImport(song, statusEl, note, modalId);
}

/* ================================================================
   音声から楽譜を作成
   ================================================================ */
function closeAudioImportModal() {
  RT.audioAnalysisCancelled = true;
  RT.audioDecoded = null; // デコードした音声はモーダルを閉じるまで持つ
  clearImportReview();
  closeModal('audioImportModal');
}
function openAudioImportModal() {
  RT.audioDecoded = null;
  clearImportReview();
  resetAudioAnalyzeBtn();
  document.getElementById('audioImportStep1').style.display = 'block';
  document.getElementById('audioImportStep2').style.display = 'none';
  document.getElementById('audioImportStep3').style.display = 'none';
  const statusEl = document.getElementById('audioImportStatus');
  statusEl.textContent = '';
  statusEl.className = 'status-msg';
  openModal('audioImportModal');
}
function resetAudioAnalyzeBtn() {
  const btn = document.getElementById('audioAnalyzeBtn');
  if (btn) btn.textContent = t('startAudioAnalysisBtn');
}
// 別のファイルを選び直す（前のファイルとデコードした音声・結果は捨てる）
function audioPickAgain() {
  RT.audioDecoded = null;
  RT.audioImportFile = null;
  clearImportReview();
  resetAudioAnalyzeBtn();
  document.getElementById('audioImportStep2').style.display = 'none';
  document.getElementById('audioImportStep1').style.display = 'block';
  const statusEl = document.getElementById('audioImportStatus');
  statusEl.textContent = ''; statusEl.className = 'status-msg';
}
function onAudioFileSelected(event) {
  const file = event.target.files[0];
  if (!file) return;
  RT.audioImportFile = file;
  RT.audioDecoded = null;
  clearImportReview();
  resetAudioAnalyzeBtn();
  document.getElementById('audioImportStep1').style.display = 'none';
  document.getElementById('audioImportStep2').style.display = 'block';
  event.target.value = '';
}
function cancelAudioAnalysis() {
  RT.audioAnalysisCancelled = true;
  document.getElementById('audioImportStep3').style.display = 'none';
  document.getElementById('audioImportStep2').style.display = 'block';
}
async function startAudioAnalysis() {
  RT.audioAnalysisCancelled = false;
  clearImportReview();
  document.getElementById('audioImportStep2').style.display = 'none';
  document.getElementById('audioImportStep3').style.display = 'block';
  const progressFill = document.getElementById('audioProgressFill');
  const progressText = document.getElementById('audioProgressText');
  progressFill.style.width = '0%';
  progressText.textContent = t('audioLoadingText');
  const statusEl = document.getElementById('audioImportStatus');
  const backToStep2 = (message) => {
    document.getElementById('audioImportStep3').style.display = 'none';
    document.getElementById('audioImportStep2').style.display = 'block';
    statusEl.className = 'status-msg err';
    statusEl.textContent = message;
  };

  const pitch = document.getElementById('audioPitchSelect').value || 'C';
  const sensitivityValue = parseFloat(document.getElementById('audioSensitivity').value);

  let result;
  try {
    result = await AudioImport.analyzeAudioFile({
      file: RT.audioImportFile,
      audioBuffer: RT.audioDecoded, // 2回目からは前回デコードした音声を使う（ファイルを選び直さずに再解析）
      pitch,
      sensitivityValue,
      onProgress: (pct, count) => {
        progressFill.style.width = pct + '%';
        progressText.textContent = pct < 100
          ? t('detectedCountProgress', { pct, count })
          : t('analysisCompleteCount', { count });
      },
      isCancelled: () => RT.audioAnalysisCancelled,
    });
  } catch (e) {
    backToStep2(t('audioExtractFailed'));
    return;
  }
  if (RT.audioAnalysisCancelled || !result) return;
  RT.audioDecoded = result.audioBuffer || null;

  const song = {
    id: S.genId(),
    name: (RT.audioImportFile && RT.audioImportFile.name) ? RT.audioImportFile.name.replace(/\.[^.]+$/, '') : t('audioDefaultSongName'),
    bpm: result.bpm, pitch, instrument: 'Harp', frames: result.frames, updatedAt: Date.now(),
  };
  if (result.frameLengths) song.frameLengths = result.frameLengths;
  // すぐには作らない: 調・感度の欄に戻し、その下に結果の要約と試聴を出す
  document.getElementById('audioImportStep3').style.display = 'none';
  document.getElementById('audioImportStep2').style.display = 'block';
  document.getElementById('audioAnalyzeBtn').textContent = t('reanalyzeBtn');
  statusEl.className = 'status-msg'; statusEl.textContent = '';
  if (!result.noteCount) { statusEl.className = 'status-msg err'; statusEl.textContent = t('audioNoNotesDetected'); return; }
  showImportReview('audioImportModal', 'audioImportReview', song, t('autoAnalysisNote') + packedNote(result.packedFrom, song.frames.length),
    t('audioReviewExtra', { count: result.noteCount, pitch }));
}

/* ================================================================
   楽譜画像から楽譜を作成
   ================================================================ */
function closeImageImportModal() {
  RT.imageAnalysisCancelled = true;
  clearImportReview();
  closeModal('imageImportModal');
}
function openImageImportModal() {
  clearImportReview();
  RT.imageImportFiles = [];
  document.getElementById('imageFileInput').value = '';
  document.getElementById('imageImportFileList').textContent = '';
  document.getElementById('imageImportStep1').style.display = 'block';
  document.getElementById('imageImportStep2').style.display = 'none';
  const statusEl = document.getElementById('imageImportStatus');
  statusEl.textContent = '';
  statusEl.className = 'status-msg';
  openModal('imageImportModal');
}
function cancelImageAnalysis() {
  RT.imageAnalysisCancelled = true;
  document.getElementById('imageImportStep2').style.display = 'none';
  document.getElementById('imageImportStep1').style.display = 'block';
}
function onImageFilesSelected(event) {
  const files = Array.from(event.target.files || []);
  if (files.length === 0) return;
  RT.imageImportFiles = files;
  const sep = CURRENT_LANG === 'en' ? ', ' : '、';
  document.getElementById('imageImportFileList').textContent =
    t('imageSelectedCount', { n: files.length, names: files.map(f => f.name).join(sep) });
}
async function startImageAnalysis() {
  RT.imageAnalysisCancelled = false;
  if (RT.imageImportFiles.length === 0) { showToast(t('noImageSelectedToast')); return; }
  document.getElementById('imageImportStep1').style.display = 'none';
  document.getElementById('imageImportStep2').style.display = 'block';
  const progressFill = document.getElementById('imageProgressFill');
  const progressText = document.getElementById('imageProgressText');
  const statusEl = document.getElementById('imageImportStatus');
  statusEl.textContent = '';
  statusEl.className = 'status-msg';
  progressFill.style.width = '0%';

  const result = await ImageImport.analyzeImageFiles({
    files: RT.imageImportFiles,
    onProgress: (page, total) => {
      progressText.textContent = t('imageAnalyzingProgress', { page, total });
      progressFill.style.width = `${Math.round((page - 1) / total * 90)}%`;
    },
    isCancelled: () => RT.imageAnalysisCancelled,
  });
  if (RT.imageAnalysisCancelled || !result) return;
  progressFill.style.width = '100%';

  if (!result.frames) {
    document.getElementById('imageImportStep2').style.display = 'none';
    document.getElementById('imageImportStep1').style.display = 'block';
    statusEl.className = 'status-msg err';
    statusEl.textContent = result.pagesOk === 0 ? t('imageLoadFailed') : t('staffNotDetected');
    return;
  }
  const song = {
    id: S.genId(),
    name: (result.firstFileName || t('imageDefaultSongName')).replace(/\.[^.]+$/, ''),
    bpm: result.bpm, pitch: 'C', instrument: 'Harp', frames: result.frames, updatedAt: Date.now(),
  };
  if (result.frameLengths) song.frameLengths = result.frameLengths;
  // すぐには作らない: 画像を選ぶ欄に戻し、結果の要約と試聴を出す（選び直してもう一度解析できる）
  document.getElementById('imageImportStep2').style.display = 'none';
  document.getElementById('imageImportStep1').style.display = 'block';
  showImportReview('imageImportModal', 'imageImportReview', song, t('imageAutoAnalysisNote') + packedNote(result.packedFrom, song.frames.length));
}

/* ================================================================
   MIDIファイルから楽譜を作成
   ================================================================ */
let midiPending = null; // パートを選んでいる間のファイル（{ midi, fileName }）
function closeMidiImportModal() { midiPending = null; clearImportReview(); closeModal('midiImportModal'); }
function resetMidiParts() {
  midiPending = null;
  clearImportReview();
  const box = document.getElementById('midiImportParts');
  if (box) box.style.display = 'none';
  const list = document.getElementById('midiPartsList');
  if (list) list.innerHTML = '';
}
function openMidiImportModal() {
  document.getElementById('midiFileInput').value = '';
  resetMidiParts();
  const statusEl = document.getElementById('midiImportStatus');
  statusEl.textContent = '';
  statusEl.className = 'status-msg';
  openModal('midiImportModal');
}
function midiFail(statusEl, e) {
  statusEl.className = 'status-msg err';
  statusEl.textContent = t(e && e.midiUserMessage ? e.midiUserMessage : 'midiParseFailed');
}
// 「◯マスを◯マスに詰めました」の一言（詰めていない・減っていない時は何も出さない）
function packedNote(from, to) {
  return from && from > to ? t('midiPackedNote', { from, to }) : '';
}
// 選んでいるパート（パートが1つだけのファイルでは null＝全部）
function midiSelectedPartIds() {
  if (!midiPending || midiPending.singlePart) return null;
  return [...document.querySelectorAll('#midiPartsList input[type=checkbox]:checked')].map(el => el.value);
}
// 調の候補を出し直す（パートを選び直した時も）。手で調を選んでいなければ、おすすめに合わせる
function refreshMidiKeys() {
  if (!midiPending) return;
  const ids = midiSelectedPartIds();
  if (ids && !ids.length) return;
  const list = MidiImport.suggestKeys(midiPending.midi, ids);
  const byPitch = new Map(list.map(k => [k.pitch, k]));
  const best = list[0];
  midiPending.keys = byPitch;
  midiPending.best = best.pitch;
  if (!midiPending.keyChosenByUser) midiPending.pitch = best.pitch;
  const sel = document.getElementById('midiKeySelect');
  sel.innerHTML = PITCHES.map(p => {
    const k = byPitch.get(p);
    return `<option value="${p}"${p === midiPending.pitch ? ' selected' : ''}>${escapeHtml(t(p === best.pitch ? 'midiKeyOptionBest' : 'midiKeyOption', { key: p, pct: Math.round(k.fit * 100) }))}</option>`;
  }).join('');
  refreshMidiPreview();
}
// 今の選び方（パート・調・長さで詰めるか）で楽譜を作り直し、要約と試聴を出す（まだ保存しない）
function refreshMidiPreview() {
  if (!midiPending) return;
  const statusEl = document.getElementById('midiImportStatus');
  const ids = midiSelectedPartIds();
  if (ids && !ids.length) { clearImportReview(); statusEl.className = 'status-msg err'; statusEl.textContent = t('midiNoPartSelected'); return; }
  const k = midiPending.keys && midiPending.keys.get(midiPending.pitch);
  const best = midiPending.keys && midiPending.keys.get(midiPending.best);
  const note = document.getElementById('midiKeyNote');
  if (note && k && best) {
    note.textContent = t('midiKeyRecommend', { key: best.pitch, pct: Math.round(best.fit * 100) })
      + ' ' + t('midiKeyDetail', { key: k.pitch, snaps: k.snaps, folds: k.folds });
  }
  try {
    const { song, tempoAdjusted, packedFrom } = MidiImport.buildSongFromMidi(midiPending.midi, midiPending.fileName, t, ids, { useLengths: S.importUseLengthsEnabled(), pitch: midiPending.pitch });
    const extra = t('midiAutoAnalysisNote') + (tempoAdjusted ? t('midiTempoAdjustedNote') : '') + packedNote(packedFrom, song.frames.length);
    statusEl.className = 'status-msg'; statusEl.textContent = '';
    showImportReview('midiImportModal', 'midiImportReview', song, extra, t('midiReviewExtra', { key: song.pitch }));
  } catch (e) { clearImportReview(); midiFail(statusEl, e); }
}
async function onMidiFileSelected(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  resetMidiParts();
  const statusEl = document.getElementById('midiImportStatus');
  statusEl.className = 'status-msg';
  statusEl.textContent = t('midiConvertingText');
  let buf;
  try { buf = await file.arrayBuffer(); } catch (e) { midiFail(statusEl, e); return; }
  try {
    const { midi, parts } = MidiImport.inspectMidiFile(buf, t);
    // パートが1つでも、すぐには作らない（調を選び、要約と試聴で確かめてから作る）。
    // 複数の楽器が入っている時は、使うパートも選んでもらう（低音のパートは既定で外す）
    midiPending = { midi, fileName: file.name, singlePart: parts.length === 1, keyChosenByUser: false };
    document.getElementById('midiPartsList').innerHTML = parts.map(p => `
      <label class="midi-part-row">
        <input type="checkbox" value="${escapeHtml(p.id)}" ${p.defaultOn ? 'checked' : ''}>
        <span class="midi-part-name">${escapeHtml(p.label)}</span>
        <span class="midi-part-meta">${escapeHtml(t('midiPartNotes', { n: p.noteCount }))}${p.isBass ? escapeHtml(t('midiPartBass')) : ''}</span>
      </label>`).join('');
    document.getElementById('midiImportParts').style.display = '';
    document.getElementById('midiPartsList').style.display = parts.length === 1 ? 'none' : '';
    document.querySelector('#midiImportParts .midi-parts-hint').style.display = parts.length === 1 ? 'none' : '';
    statusEl.textContent = parts.length === 1 ? '' : t('midiPartsFound', { n: parts.length });
    refreshMidiKeys();
  } catch (e) { midiFail(statusEl, e); }
}

/* ================================================================
   共有された楽譜の読み込み（tai-hubのサブルート #/tai-score/song=<code> 経由）
   移植元は自サイトのURLハッシュ `#song=<code>` を直接読んでいたが、tai-hubの
   ハッシュルーティングと衝突するため、ルーターのサブルートとして受け取る形に
   変更している（挙動・トースト文言は同一）。
   ================================================================ */
async function loadSharedSongFromSub(encoded) {
  try {
    const payload = await S.decodeShareCode(decodeURIComponent(encoded));
    if (payload && payload.kind === 'tai-score-song' && payload.song) {
      const song = payload.song;
      song.id = S.genId();
      song.updatedAt = Date.now();
      const songs = S.loadSongs();
      songs.unshift(song);
      S.saveSongs(songs);
      announceNewTitles(S.recordSongCreated());
      announceNewTitles(S.recordNoteCount(S.songNoteCount(song)));
      openEditor(song.id);
      showToast(t('sharedSongLoadedToast', { name: song.name }));
      history.replaceState(null, '', location.pathname + location.search + '#/tai-score');
    }
  } catch (e) { /* 不正なリンクは無視 */ }
}

/* ================================================================
   イベント配線
   ================================================================ */
function wireStaticEvents() {
  const $ = id => document.getElementById(id);
  $('librarySearch').addEventListener('input', () => renderLibrary());
  $('librarySortSelect').addEventListener('change', e => onLibrarySortChange(e.target.value));
  $('importFileInput').addEventListener('change', importFromFile);
  $('audioFileInput').addEventListener('change', onAudioFileSelected);
  $('imageFileInput').addEventListener('change', onImageFilesSelected);
  $('midiFileInput').addEventListener('change', onMidiFileSelected);
  $('midiPartsList').addEventListener('change', () => refreshMidiKeys());
  $('midiKeySelect').addEventListener('change', e => { if (!midiPending) return; midiPending.pitch = e.target.value; midiPending.keyChosenByUser = true; refreshMidiPreview(); });
  $('sheetCollapseToggle').addEventListener('change', e => Sheet.onCollapseChange(e.target.checked));
  $('sheetButtonsToggle').addEventListener('change', e => Sheet.onButtonsChange(e.target.checked));
  $('perfPreviewToggle').addEventListener('change', e => P.setNextPreview(e.target.checked));
  $('practiceSectionSelect').addEventListener('change', e => E.practiceRangeFromSection(e.target.value));
  $('perfAutoRepeatToggle').addEventListener('change', e => P.setAutoRepeat(e.target.checked));
  Sheet.onButtonStyleChanged(() => onButtonStyleChanged({ fromSheet: true }));

  $('songNameInput').addEventListener('input', () => E.onSongMetaChange());
  $('songPitchInput').addEventListener('change', () => E.onSongMetaChange());
  $('songInstrumentInput').addEventListener('change', () => E.onSongMetaChange());
  $('bpmSlider').addEventListener('input', e => E.onBpmChange(e.target.value));
  $('bpmSlider').addEventListener('change', e => E.onBpmChange(e.target.value, null, true)); // 離した時点で1回の「元に戻す」にまとめる
  $('bpmNumber').addEventListener('input', e => E.onBpmChange(e.target.value, 'number'));
  $('bpmNumber').addEventListener('change', e => E.onBpmChange(e.target.value, null, true));
  $('shiftModeSelect').addEventListener('change', e => E.setShiftMode(e.target.value));
  $('playbackRateSelect').addEventListener('change', e => E.setPlaybackRate(e.target.value));
  // 入力欄でEnterを押したら、その欄のボタンと同じことをする
  // （stopPropagation: 画面全体のショートカット「Enter＝次のマスへ」まで届かないようにする）
  $('jumpFrameInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); E.jumpToFrameNumber(e.target.value); e.target.blur(); } });
  $('sectionLabelInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); if (E.addSectionHere(e.target.value)) e.target.value = ''; } });
  RT.containerEl.querySelectorAll('input[name="repeatSource"]').forEach(el => el.addEventListener('change', e => { if (e.target.checked) E.setRepeatSource(e.target.value); }));
  $('frameBpmOverrideToggle').addEventListener('change', e => E.onFrameBpmOverrideToggle(e.target.checked));
  $('autoAdvanceToggle').addEventListener('change', e => E.setAutoAdvance(e.target.checked));
  RT.containerEl.querySelectorAll('.import-lengths-toggle').forEach(el => el.addEventListener('change', e => {
    S.setImportUseLengthsEnabled(e.target.checked);
    syncImportLengthsToggles();
    if (midiPending) refreshMidiPreview(); // MIDIは選び方を変えたらその場で作り直す（音声・画像は次の解析から）
  }));
  syncImportLengthsToggles();
  $('frameBpmOverrideValue').addEventListener('change', e => E.onFrameBpmOverrideValueChange(e.target.value));
  $('metronomeToggle').addEventListener('change', e => S.setMetronomeEnabled(e.target.checked));
  $('loopRangeToggle').addEventListener('change', e => {
    if (!RT.currentSong) return;
    RT.currentSong.loopRangeEnabled = e.target.checked;
    E.persistCurrentSong();
  });
  $('noScrollToggle').addEventListener('change', e => S.setNoScrollDuringPlaybackEnabled(e.target.checked));
  $('practiceRangeStart').addEventListener('change', () => E.onPracticeRangeChange());
  $('practiceRangeEnd').addEventListener('change', () => E.onPracticeRangeChange());
}

const COMPOSE_TOOLS_TARGETS = {
  practice: () => composeToolsSwitchTo(P.openPractice),
  test: () => composeToolsSwitchTo(P.openTestMode),
  share: () => composeToolsSwitchTo(() => openModal('shareModal')),
  keybind: () => composeToolsSwitchTo(E.openKeyBindModal),
};

function wireDelegatedEvents() {
  RT.containerEl.addEventListener('click', onContainerClick);
  E.wireFrameStripDrag();
}
// モーダルの背景（.modal-overlay自身。中の.modal-cardではない）をクリックしたら閉じる
// （移植元の each `onclick="if(event.target===this)closeXxx()"` に相当）。
const OVERLAY_BACKDROP_CLOSE = {
  audioImportModal: closeAudioImportModal,
  imageImportModal: closeImageImportModal,
  midiImportModal: closeMidiImportModal,
  confirmModal: closeConfirm,
  keyBindModal: () => E.closeKeyBindModal(),
};
function onContainerClick(e) {
  if (e.target.classList && e.target.classList.contains('modal-overlay') && e.target.id) {
    (OVERLAY_BACKDROP_CLOSE[e.target.id] || (() => closeModal(e.target.id)))();
    return;
  }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act.startsWith('sheet-') && Sheet.handleClick(act, el)) return;
  if (act.startsWith('rec-') && R.handleClick(act, el)) return;
  // 録音パネルが開いている間は、モーダルや別の画面を開く操作を受け付けない（作曲画面を閉じる×だけは、録音を捨てて閉じる）
  if (R.isActive() && act !== 'toggle-note' && act !== 'toggle-triad' && act !== 'set-input-mode' && act !== 'switch-view' && act !== 'close-performance' && act !== 'set-free-instrument') return;
  switch (act) {
    case 'open-sheet': openSheetForSong(el.dataset.id); break;
    case 'open-sheet-current': openSheetForCurrent(); break;
    case 'switch-view': switchView(el.dataset.view); break;
    case 'open-free-mode': P.openFreeMode(); break;
    case 'open-modal':
      if (el.dataset.modal === 'composeToolsModal') E.renderRangeTools(); // 対象の範囲と選択の状態を、開いた時点の値にする
      openModal(el.dataset.modal);
      break;
    case 'set-paste-mode': E.setPasteMode(el.dataset.mode); break;
    case 'import-preview': toggleImportPreview(el); break;
    case 'toggle-triad': E.toggleTriad(parseInt(el.dataset.root, 10)); break;
    case 'stretch-range': E.stretchRange(parseFloat(el.dataset.factor)); break;
    case 'import-create': createFromImportReview(); break;
    case 'audio-pick-again': audioPickAgain(); break;
    case 'jump-section':
      if (el.dataset.close) closeModal('composeToolsModal');
      E.jumpToFrame(parseInt(el.dataset.frame, 10), false);
      break;
    case 'remove-section': E.removeSectionAt(parseInt(el.dataset.frame, 10)); break;
    case 'add-section': if (E.addSectionHere(document.getElementById('sectionLabelInput').value)) document.getElementById('sectionLabelInput').value = ''; break;
    case 'jump-frame': E.jumpToFrameNumber(document.getElementById('jumpFrameInput').value); break;
    case 'insert-blank-frames': E.insertBlankFrames(document.getElementById('blankCountInput').value, el.dataset.where); break;
    case 'shift-range-notes': E.shiftRangeNotes(parseInt(el.dataset.delta, 10)); break;
    case 'reverse-range': E.reverseRangeFrames(); break;
    case 'invert-range': E.invertRangeNotes(); break;
    case 'repeat-paste': E.repeatPaste(document.getElementById('repeatCountInput').value); break;
    case 'close-modal': closeModal(el.dataset.modal); break;
    case 'export-library-text': exportLibraryAsTextSheets(); break;
    case 'create-new-song': createNewSong(); break;
    case 'open-audio-import': openAudioImportModal(); break;
    case 'open-image-import': openImageImportModal(); break;
    case 'open-midi-import': openMidiImportModal(); break;
    case 'close-audio-import': closeAudioImportModal(); break;
    case 'close-image-import': closeImageImportModal(); break;
    case 'close-midi-import': closeMidiImportModal(); break;
    case 'start-audio-analysis': startAudioAnalysis(); break;
    case 'cancel-audio-analysis': cancelAudioAnalysis(); break;
    case 'start-image-analysis': startImageAnalysis(); break;
    case 'cancel-image-analysis': cancelImageAnalysis(); break;
    case 'clear-library-filters': clearLibraryFilters(); break;
    case 'open-editor': openEditor(el.dataset.id); break;
    // カードの「練習」: 作曲画面で開いてから（練習の範囲は作曲画面の入力欄から読むため）、保存済みの範囲・ヒントで練習を始める
    case 'practice-song': openEditor(el.dataset.id); if (RT.currentSong && RT.currentSong.id === el.dataset.id) P.openPractice(); break;
    case 'duplicate-song': duplicateSong(el.dataset.id); break;
    case 'delete-song': deleteSong(el.dataset.id); break;
    case 'trigger-file-input': document.getElementById(el.dataset.target).click(); break;
    case 'generate-share-code': generateShareCode(); break;
    case 'copy-share-code': copyShareCode(); break;
    case 'generate-text-sheet': generateTextSheet(); break;
    case 'copy-text-sheet': copyTextSheet(); break;
    case 'download-text-sheet': downloadTextSheet(); break;
    case 'download-native-file': downloadNativeFile(); break;
    case 'download-specy-file': downloadSpecyFile(); break;
    case 'select-all': el.select(); break;
    case 'import-from-code': importFromCode(); break;
    case 'close-confirm': closeConfirm(); break;
    case 'confirm-ok': {
      const cb = RT.confirmModalCallback;
      closeModal('confirmModal');
      RT.confirmModalCallback = null;
      if (cb) cb();
      break;
    }
    case 'close-key-bind-modal': E.closeKeyBindModal(); break;
    case 'open-key-bind-modal': E.openKeyBindModal(); break;
    case 'reset-key-bindings': E.resetKeyBindings(); break;
    case 'set-button-style': setButtonStyle(el.dataset.style); onButtonStyleChanged(); break;
    case 'set-hint-level': P.setHintLevel(parseInt(el.dataset.level, 10)); break;
    case 'perf-demo': P.toggleDemo(); break;
    case 'lap-again': P.lapAgain(); break;
    case 'lap-lower-hint': P.lapLowerHint(); break;
    case 'lap-widen': P.lapWiden(); break;
    case 'selection-to-practice-range': E.selectionToPracticeRange(); break;
    case 'jump-weak-frame': E.jumpToFrame(parseInt(el.dataset.frame, 10), false); break;
    case 'reset-weak': E.resetFrameMistakes(); break;
    case 'practice-weak': if (E.setPracticeRangeToWeakFrames()) P.openPractice(); break;
    case 'start-key-capture': E.startKeyCapture(parseInt(el.dataset.idx, 10)); break;
    case 'close-performance': P.closePerformance(); break;
    case 'set-free-instrument': P.setFreePlayInstrument(el.dataset.code); break;
    case 'toggle-playback': E.togglePlayback(); break;
    case 'stop-playback': E.stopPlayback(); break;
    case 'undo-edit': E.undoEdit(); break;
    case 'redo-edit': E.redoEdit(); break;
    case 'set-timeline-view': E.setTimelineView(el.dataset.view); break;
    case 'set-input-mode': E.setInputMode(el.dataset.mode); break;
    case 'toggle-note': E.toggleNote(parseInt(el.dataset.note, 10)); break;
    case 'select-frame': if (!E.consumeFrameClickAfterDrag()) E.onFrameClick(parseInt(el.dataset.frame, 10), e.shiftKey); break;
    case 'delete-frame': e.stopPropagation(); E.deleteFrame(parseInt(el.dataset.frame, 10)); break;
    case 'insert-frame-after': e.stopPropagation(); E.insertBlankFrameAfter(parseInt(el.dataset.frame, 10)); break;
    case 'add-frame': E.addFrame(); break;
    case 'select-prev-frame': E.selectPrevFrame(); break;
    case 'select-next-frame': E.selectNextFrame(); break;
    case 'delete-frame-range': E.deleteFrameRange(); break;
    case 'copy-frame-range': E.copyFrameRange(); break;
    case 'copy-practice-range': E.copyFrameRange(E.getPracticeRange()); break;
    case 'next-or-add-frame': E.nextOrAddFrame(); break;
    case 'toggle-range-mode': E.toggleRangeMode(); break;
    case 'insert-frame-here': E.insertBlankFrameAfter(RT.selectedFrameIndex); break;
    case 'clear-frame-range': E.clearFrameRange(); break;
    case 'set-frame-length': E.setFrameLengthForRange(parseFloat(el.dataset.len)); break;
    case 'paste-frame-range': E.pasteFrameRange(); break;
    case 'tap-tempo': E.tapTempo(); break;
    case 'compose-tools-switch': {
      const fn = COMPOSE_TOOLS_TARGETS[el.dataset.target];
      if (fn) fn();
      break;
    }
    default: break;
  }
}

/* ================================================================
   キーボード操作の受付（音マスの演奏・編集、←→でのマス移動、
   キー割り当てのキャプチャ）。「?」（表示設定を開く）・Escape・d/D
   （テーマ切替）はtai-hubの共有ショートカット（js/shortcuts.js）が
   既に担当しているため、ここでは扱わない。
   ================================================================ */
const NON_TEXT_INPUT_TYPES = ['checkbox', 'radio', 'range', 'color', 'button', 'submit', 'reset', 'file', 'image', 'hidden'];
function handleGlobalKeydown(e) {
  if (Sheet.handleKeydown(e)) return; // 譜面ビューが開いている間はそちらが受け持つ
  if (e.repeat && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (E.captureKeyForBinding(e)) return; // キー割り当て待ち中

  const activeEl = document.activeElement;
  const activeTag = activeEl && activeEl.tagName;
  const isTextInput = activeTag === 'INPUT' && NON_TEXT_INPUT_TYPES.indexOf((activeEl.type || '').toLowerCase()) === -1;
  const isTyping = isTextInput || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

  const anyOverlayOpen = () => !!RT.containerEl.querySelector('.modal-overlay.open');
  const perfOpen = RT.perfMode && document.getElementById('perfOverlay').classList.contains('open');
  const composing = !perfOpen && RT.currentSong && document.getElementById('composeOverlay')?.classList.contains('open');
  if (isTyping || anyOverlayOpen()) return;
  // 録音パネルが開いている間は、音のキーだけを受け付ける（再生・マスの移動などのショートカットは止める）
  if (R.isActive()) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const ri = RT.keyBindings.indexOf(S.normalizeKeyEvent(e));
    if (ri < 0) return;
    e.preventDefault();
    if (perfOpen) P.onPerfKeyPress(ri); else if (composing) E.toggleNote(ri);
    return;
  }

  // 作曲中のショートカット（ほかの楽譜作成サイトと同じ割り当て）
  if (composing) {
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && !e.altKey) {
      const hasTextSel = !!(window.getSelection && String(window.getSelection()));
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); E.undoEdit(); return; }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); E.redoEdit(); return; }
      if (k === 'c' && !hasTextSel) { e.preventDefault(); E.copyFrameRange(); return; }
      if (k === 'x' && !hasTextSel) { e.preventDefault(); E.copyFrameRange(); E.deleteFrameRange(); return; }
      if (k === 'v') { e.preventDefault(); E.pasteFrameRange(); return; }
      if (k === 'a') { e.preventDefault(); E.selectAllFrames(); return; }
      return;
    }
    if (e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); E.togglePlayback(); return; }
    if (e.key === 'Enter') { e.preventDefault(); E.nextOrAddFrame(); return; }
    // [ ] でマスの長さを1段階短く／長く（キー割り当てに使っている時は音の入力を優先する）
    if ((e.key === '[' || e.key === ']') && RT.keyBindings.indexOf(e.key) === -1) { e.preventDefault(); E.stepFrameLength(e.key === '[' ? -1 : 1); return; }
    if (e.key === 'Insert') { e.preventDefault(); E.insertBlankFrameAfter(RT.selectedFrameIndex); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (e.shiftKey) E.deleteFrameRange(); else E.clearFrameRange();
      return;
    }
    if (e.key === 'Home') { e.preventDefault(); E.jumpToFrame(0, e.shiftKey); return; }
    if (e.key === 'End') { e.preventDefault(); E.jumpToFrame(RT.currentSong.frames.length - 1, e.shiftKey); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const fi = RT.selectedFrameIndex + (e.key === 'ArrowLeft' ? -1 : 1);
      E.jumpToFrame(Math.max(0, Math.min(RT.currentSong.frames.length - 1, fi)), e.shiftKey);
      return;
    }
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  const idx = RT.keyBindings.indexOf(S.normalizeKeyEvent(e));
  if (idx >= 0) {
    if (perfOpen) {
      P.onPerfKeyPress(idx);
      e.preventDefault();
    } else if (composing) {
      E.toggleNote(idx);
      e.preventDefault();
    }
  }
}
/* ── コントローラー（tai-score-gamepad.js）。音のボタンはキーボードの音のキーと同じ所へ渡す ── */
function gamepadScene() {
  if (!RT.containerEl || Sheet.isOpen()) return null;
  if (RT.containerEl.querySelector('.modal-overlay.open')) return null; // 設定などの画面が開いている間は何もしない
  const perfOpen = RT.perfMode && document.getElementById('perfOverlay').classList.contains('open');
  if (perfOpen) return 'perf';
  if (RT.currentSong && document.getElementById('composeOverlay')?.classList.contains('open')) return 'compose';
  return null;
}
function onGamepadNote(i) {
  const scene = gamepadScene();
  if (scene === 'perf') P.onPerfKeyPress(i);
  else if (scene === 'compose') E.toggleNote(i);
}
// メニュー（Start）＝作曲画面で「次へ」、ビュー（Back）＝作曲画面で再生／停止（録音中は音のボタンだけ受け付ける）
function onGamepadStart() { if (gamepadScene() === 'compose' && !R.isActive()) E.nextOrAddFrame(); }
function onGamepadBack() { if (gamepadScene() === 'compose' && !R.isActive()) E.togglePlayback(); }
function onGamepadConnected() {
  // つないだら、マスの表示もコントローラーのボタンにする（キーボードに戻したい時は設定で戻せる）
  if (getButtonStyle() !== 'controller') {
    setButtonStyle('controller');
    onButtonStyleChanged();
    showToast(t('gamepadConnectedSwitched'));
  } else {
    showToast(t('gamepadConnected'));
  }
}
function installGlobalKeydown() {
  if (RT.listenersAttached) return;
  RT.listenersAttached = true;
  RT.boundKeydown = handleGlobalKeydown;
  document.addEventListener('keydown', RT.boundKeydown);
}
