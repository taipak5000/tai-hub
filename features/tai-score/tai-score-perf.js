/* ================================================================
   tai-score（楽譜づくり）の演奏オーバーレイ（練習モード／試験モード／
   フリー演奏モード共通、#perfOverlay 全画面固定表示）。

   移植元: tai-score/index.html 行3805-4025・3865-3885（フリー演奏）。
   ================================================================ */
import { t } from './data/i18n-score.js';
import { isControllerStyle, buttonGlyph, buttonName } from './controller-buttons.js';
import { NOTE_LABELS, noteLabel, INSTRUMENT_LABELS, instrumentLabel } from './data/constants.js';
import * as S from './tai-score-state.js';
import * as A from './tai-score-audio.js';
import { RT, escapeHtml, showToast, trapPush, trapPop } from './tai-score-runtime.js';
import { getPracticeRange, stopPlayback, renderLastResult, registerPerfKeyHintRefresher, onPracticeRangeChange } from './tai-score-editor.js';
import * as R from './tai-score-recorder.js';

let titlesRenderer = null;
export function registerTitlesRenderer(fn) { titlesRenderer = fn; }

registerPerfKeyHintRefresher(() => {
  if (document.getElementById('perfOverlay')?.classList.contains('open')) {
    renderPerfGrid();
    if (RT.perfMode === 'practice') highlightPerfTargets();
  }
});

export function openPractice() { startPerfSession('practice'); }
export function openTestMode() { startPerfSession('test'); }

// opts.again: 練習を続けてもう一周する時（演奏画面は開いたまま）。opts.noCountIn: お手本を聞いた直後など、カウントインを省く
function startPerfSession(mode, opts = {}) {
  const song = RT.currentSong;
  stopLapTimers();
  if (!song || song.frames.length === 0) {
    showToast(t('noSongToast'));
    return;
  }
  const range = getPracticeRange();
  const hasNotes = song.frames.slice(range.start, range.end + 1).some(f => f.length > 0);
  if (!hasNotes) {
    showToast(mode === 'practice' ? t('noNotesInRangePractice') : t('noNotesInRangeTest'));
    return;
  }
  stopPlayback();
  RT.perfMode = mode;
  RT.perfRangeStart = range.start;
  RT.perfRangeEnd = range.end;
  RT.perfMistakeCount = 0;
  RT.perfFrameMistakes = {}; // このセッションで間違えた音の数（マス番号→回数）。終わった時にまとめて曲へ足す
  const isFullRange = range.start === 0 && range.end === song.frames.length - 1;
  const rangeLabel = isFullRange ? '' : t('rangeLabelTemplate', { start: range.start + 1, end: range.end + 1 });
  const songName = song.name || t('untitledSong');
  document.getElementById('perfTitle').textContent = mode === 'practice'
    ? t('practiceModeTitle', { name: songName, range: rangeLabel })
    : t('testModeTitle', { name: songName, range: rangeLabel });
  document.getElementById('perfCloseBtn').textContent = t('perfCloseEnd');
  document.getElementById('perfInstrumentRow').style.display = 'none';
  document.getElementById('perfRecBtn').style.display = 'none';
  renderPerfGrid();
  RT.perfFrameIndex = RT.perfRangeStart - 1;
  RT.perfLapTouched = false; // この周でまだ何も押していない（「お手本を聞く」を出しておける）
  RT.perfLapDone = false;
  showLapActions(false);
  syncPracticeTools();
  const overlay = document.getElementById('perfOverlay');
  if (!(opts.again && overlay.classList.contains('open'))) openPerfOverlay();
  if (S.metronomeEnabled() && !opts.noCountIn) {
    // 練習・試験モードはユーザーの入力待ちで進むため、一定間隔のメトロノームは
    // 鳴らし続けられない。代わりに開始前の4拍カウントインだけを鳴らす。
    RT.perfCountingIn = true;
    document.getElementById('perfProgress').textContent = '';
    A.runCountIn(S.effectiveBpmAtFrame(song, range.start), (beat, total) => {
      document.getElementById('perfFooter').textContent = t('countInBeatLabel', { n: total - beat + 1 });
    }, () => {
      RT.perfCountingIn = false;
      goToNextPerfFrame();
    });
  } else {
    goToNextPerfFrame();
  }
}

export function openFreeMode() {
  stopPlayback();
  RT.perfMode = 'free';
  RT.freePlayInstrument = S.getFreePlayInstrument();
  document.getElementById('perfTitle').textContent = t('freePlayModeTitle');
  document.getElementById('perfProgress').textContent = '';
  document.getElementById('perfFooter').textContent = t('freePlayFooterHint');
  document.getElementById('perfCloseBtn').textContent = t('perfCloseClose');
  document.getElementById('perfInstrumentRow').style.display = 'flex';
  document.getElementById('perfRecBtn').style.display = ''; // フリー演奏だけ「録音して曲にする」を出す
  renderFreePlayInstrumentRow();
  renderPerfGrid();
  clearPerfTargets();
  syncPracticeTools(); // 練習用の道具（ヒント・予告）は隠す
  openPerfOverlay();
}
export function setFreePlayInstrument(code) {
  RT.freePlayInstrument = code;
  S.setFreePlayInstrument(code);
  renderFreePlayInstrumentRow();
}
function renderFreePlayInstrumentRow() {
  const row = document.getElementById('perfInstrumentRow');
  const noteIcon = '<svg class="inline-icon" width="15" height="15"><use href="#i-music-note"/></svg>';
  row.innerHTML = Object.keys(INSTRUMENT_LABELS).map(code => `
    <button type="button" class="perf-instrument-btn${code === RT.freePlayInstrument ? ' active' : ''}" data-act="set-free-instrument" data-code="${code}">${noteIcon} ${escapeHtml(instrumentLabel(code))}</button>
  `).join('');
}

function openPerfOverlay() {
  document.getElementById('perfOverlay').classList.add('open');
  trapPush('perfOverlay', document.getElementById('perfOverlay'));
  acquireWakeLock();
}

/* ── 画面スリープの防止（Phase 5）。演奏画面を開いている間だけ Screen Wake Lock を持つ。
   未対応・失敗は何も出さずに無視する。ほかのアプリに切り替えると放されるので、戻った時に取り直す ── */
let wakeLock = null;
async function acquireWakeLock() {
  try {
    if (!('wakeLock' in navigator) || wakeLock) return;
    const lock = await navigator.wakeLock.request('screen');
    if (!document.getElementById('perfOverlay')?.classList.contains('open')) { lock.release().catch(() => {}); return; } // 取れる前に閉じていた
    wakeLock = lock;
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch (e) { wakeLock = null; }
}
function releaseWakeLock() {
  const lock = wakeLock;
  wakeLock = null;
  if (lock) lock.release().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.getElementById('perfOverlay')?.classList.contains('open')) acquireWakeLock();
});
export function closePerformance() {
  releaseWakeLock();
  stopLapTimers();
  showLapActions(false);
  R.discard(); // フリー演奏の録音の途中で閉じたら、何も保存せずに捨てる
  A.cancelCountIn();
  RT.perfCountingIn = false;
  document.getElementById('perfOverlay').classList.remove('open');
  trapPop('perfOverlay');
  RT.perfMode = null;
  renderLastResult(); // 練習・試験モード終了で結果が更新されている場合、下の画面にも反映する
}

/* ================================================================
   練習・試験結果の記憶
   ================================================================ */
function recordPerfResult() {
  const song = RT.currentSong;
  if (!song) return;
  const at = Date.now();
  if (RT.perfMode === 'test') {
    song.lastTestResult = { at, mistakes: RT.perfMistakeCount };
    S.pushTestHistory(song, { at, mistakes: RT.perfMistakeCount, rangeStart: RT.perfRangeStart, rangeEnd: RT.perfRangeEnd });
  } else if (RT.perfMode === 'practice') {
    song.lastPracticeResult = { at };
  }
  S.addFrameMistakes(song, RT.perfFrameMistakes); // このセッションで間違えたマスを苦手マスの記録に足す（保存は下の1回だけ）
  RT.perfFrameMistakes = {};
  const songs = S.loadSongs();
  const idx = songs.findIndex(s => s.id === song.id);
  if (idx >= 0) songs[idx] = song; else songs.unshift(song);
  S.saveSongs(songs);
  if (RT.perfMode === 'practice') S.recordPracticeCompleted();
  if (titlesRenderer) titlesRenderer();
}

// pointerdown（押した瞬間）で反応させ、和音の同時押しに対応する
// 演奏画面のマスの下の小さな印（キーボードの文字、またはコントローラーのボタンの絵）
function perfHintHtml(i) {
  if (isControllerStyle()) return `<span class="perf-key-hint is-btn" title="${escapeHtml(buttonName(i))}">${buttonGlyph(i, 22)}</span>`;
  return `<span class="perf-key-hint">${escapeHtml(S.keyDisplayLabel(RT.keyBindings[i]))}</span>`;
}
export function renderPerfGrid() {
  const grid = document.getElementById('perfGrid');
  grid.innerHTML = NOTE_LABELS.map((_, i) => `<div class="perf-key" data-idx="${i}"><span class="perf-key-label">${escapeHtml(noteLabel(i))}</span>${perfHintHtml(i)}</div>`).join('');
  grid.querySelectorAll('.perf-key').forEach(el => {
    el.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      onPerfKeyPress(parseInt(el.dataset.idx, 10));
    });
  });
}

export function onPerfKeyPress(idx) {
  const song = RT.currentSong;
  // pitch（調）は演奏モードに関わらず常に現在の曲のpitchを使う（フリー演奏でも移植元と同じ挙動）。
  // instrumentだけフリー演奏時は専用に選んだ楽器(freePlayInstrument)に差し替える。
  A.playNote(idx, song && song.pitch, RT.perfMode === 'free' ? RT.freePlayInstrument : ((song && song.instrument) || 'Harp'));
  const el = document.querySelector(`#perfGrid .perf-key[data-idx="${idx}"]`);
  if (el) {
    el.classList.add('pressed-flash');
    setTimeout(() => el.classList.remove('pressed-flash'), 120);
  }
  if (RT.perfMode === 'free') { R.hit(idx); return; } // フリー演奏の録音中は、弾いた音を記録する
  if (RT.perfCountingIn || RT.perfDemoPlaying) return; // カウントイン中・お手本の再生中は判定しない（音のプレビューだけは鳴らす）
  if (RT.perfMode !== 'practice' && RT.perfMode !== 'test') return;
  if (RT.perfLapDone) return; // 通し終わった後は、次の周を始めるまで判定しない
  if (!RT.perfLapTouched) { RT.perfLapTouched = true; syncPracticeTools(); } // 弾き始めたら「お手本を聞く」は周回の合間まで隠す
  const frame = song.frames[RT.perfFrameIndex];
  if (!frame) return;
  if (!frame.includes(idx)) {
    // 苦手マスの記録（練習・試験とも）。練習では画面の動きは変えず、裏で数えるだけ
    const fi = RT.perfFrameIndex;
    RT.perfFrameMistakes = RT.perfFrameMistakes || {};
    RT.perfFrameMistakes[fi] = (RT.perfFrameMistakes[fi] || 0) + 1;
  }
  if (frame.includes(idx)) {
    if (!RT.perfHitSet.has(idx)) {
      RT.perfHitSet.add(idx);
      if (el) el.classList.add('hit');
      if (frame.every(n => RT.perfHitSet.has(n))) {
        setTimeout(() => goToNextPerfFrame(), 220);
      }
    }
  } else if (RT.perfMode === 'test') {
    // 試験モードでは、お手本（光っているマス）が出ていない状態で不正解を押した場合は
    // ミスとして数え、そのマスをもう一度最初からやり直させる
    RT.perfMistakeCount++;
    RT.perfHitSet = new Set();
    syncHitMarks(); // やり直しなので、このマスで押せていた分の緑も消す
    if (el) {
      el.classList.add('miss-flash');
      setTimeout(() => el.classList.remove('miss-flash'), 250);
    }
    document.getElementById('perfFooter').innerHTML = t('wrongAnswerFooter', { count: RT.perfMistakeCount });
  }
}

function goToNextPerfFrame() {
  const song = RT.currentSong;
  if (!song || (RT.perfMode !== 'practice' && RT.perfMode !== 'test')) return;
  RT.perfFrameIndex++;
  while (RT.perfFrameIndex <= RT.perfRangeEnd && song.frames[RT.perfFrameIndex].length === 0) RT.perfFrameIndex++;
  RT.perfHitSet = new Set();
  const totalInRange = RT.perfRangeEnd - RT.perfRangeStart + 1;
  if (RT.perfFrameIndex > RT.perfRangeEnd) {
    clearPerfTargets();
    if (RT.perfMode === 'test') {
      document.getElementById('perfFooter').innerHTML = RT.perfMistakeCount === 0
        ? t('passNoMistake')
        : t('passWithMistakes', { count: RT.perfMistakeCount });
    } else {
      document.getElementById('perfFooter').textContent = t('practiceLapDoneFooter'); // 続ける時は下のボタン（もう一周など）
    }
    document.getElementById('perfProgress').textContent = `${totalInRange} / ${totalInRange}`;
    recordPerfResult();
    if (RT.perfMode === 'practice') onPracticeLapDone();
    return;
  }
  const posInRange = RT.perfFrameIndex - RT.perfRangeStart + 1;
  document.getElementById('perfProgress').textContent = `${posInRange} / ${totalInRange}`;
  if (RT.perfMode === 'practice') {
    highlightPerfTargets();
    document.getElementById('perfFooter').textContent = practiceFooterText();
  } else {
    clearPerfTargets();
    document.getElementById('perfFooter').textContent = t('testTargetFooter');
  }
}
// お手本の光らせ方は、練習モードのヒントの段階で変える（3＝全部・2＝全部をうすく・1＝最初の1音だけをうすく・0＝光らせない）。
// 押せた音（.hit）は今のマスで押せた分だけ残す（段階を切り替えても、押せたことが分かるように）。
// 前のマスで押せた分は消す（消さないと、マスを進むたびに緑が積み重なっていた。2026-12-10）
function syncHitMarks() {
  const hits = RT.perfHitSet || new Set();
  document.querySelectorAll('#perfGrid .perf-key').forEach(el => el.classList.toggle('hit', hits.has(parseInt(el.dataset.idx, 10))));
}
function highlightPerfTargets() {
  document.querySelectorAll('#perfGrid .perf-key').forEach(el => el.classList.remove('target', 'target-weak'));
  syncHitMarks();
  const frame = RT.currentSong.frames[RT.perfFrameIndex] || [];
  const level = RT.perfMode === 'practice' ? S.practiceHintLevel(RT.currentSong) : 3;
  const shown = level === 3 || level === 2 ? frame : level === 1 ? frame.slice(0, 1) : [];
  shown.forEach(idx => {
    const el = document.querySelector(`#perfGrid .perf-key[data-idx="${idx}"]`);
    if (el) el.classList.add('target', ...(level < 3 ? ['target-weak'] : []));
  });
  renderNextPreview();
}
function clearPerfTargets() {
  document.querySelectorAll('#perfGrid .perf-key').forEach(el => el.classList.remove('target', 'target-weak', 'hit'));
  renderNextPreview();
}

/* ── 練習モードのヒントの段階と「次のマスを予告」（Phase 2） ── */
// 練習モードの時だけ道具を出し、今の曲の段階・予告の設定を映す
function syncPracticeTools() {
  const tools = document.getElementById('perfPracticeTools');
  if (!tools) return;
  const practice = RT.perfMode === 'practice';
  tools.hidden = !practice;
  if (practice) {
    const level = S.practiceHintLevel(RT.currentSong);
    tools.querySelectorAll('[data-act="set-hint-level"]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.level === level)));
    const ui = S.loadUiState();
    const tg = document.getElementById('perfPreviewToggle');
    if (tg) tg.checked = !!ui.nextPreview;
    const ar = document.getElementById('perfAutoRepeatToggle');
    if (ar) ar.checked = !!ui.autoRepeat;
    // 「お手本を聞く」は、弾き始める前と周回の合間（と再生中の「止める」）だけ出す
    const demo = document.getElementById('perfDemoBtn');
    if (demo) {
      demo.hidden = !(RT.perfDemoPlaying || !RT.perfLapTouched) || RT.perfLapDone;
      demo.textContent = RT.perfDemoPlaying ? t('demoStopBtn') : t('demoBtn');
      demo.classList.toggle('active', !!RT.perfDemoPlaying);
    }
  }
  renderNextPreview();
}
// 曲の練習の設定だけを保存する（作曲の更新日時は変えない。練習結果の保存と同じ書き方）
function saveSongPracticeSetting(song) {
  const songs = S.loadSongs();
  const idx = songs.findIndex(s => s.id === song.id);
  if (idx < 0) return;
  songs[idx] = song;
  S.saveSongs(songs);
}
// 練習中の下の文言（ヒントの段階に合わせる。「なし」で「光っているマスを」と出さない）
function practiceFooterText() {
  const level = S.practiceHintLevel(RT.currentSong);
  return t(level === 0 ? 'practiceNoHintFooter' : level === 1 ? 'practiceFirstHintFooter' : 'practiceTargetFooter');
}
/** ヒントの段階を変える（曲に保存し、今のマスの光り方にすぐ反映する） */
export function setHintLevel(level) {
  const song = RT.currentSong;
  if (!song || RT.perfMode !== 'practice' || !S.HINT_LEVELS.includes(level)) return;
  if (level === 3) delete song.practiceHintLevel; else song.practiceHintLevel = level; // 3（ふつう）は書かない＝無い曲と同じ
  saveSongPracticeSetting(song);
  syncPracticeTools();
  if (RT.perfFrameIndex >= RT.perfRangeStart && RT.perfFrameIndex <= RT.perfRangeEnd && !RT.perfCountingIn) {
    highlightPerfTargets();
    document.getElementById('perfFooter').textContent = practiceFooterText();
  }
}
/* ── 練習ループ・区間拡張・お手本再生（Phase 3） ── */
function stopLapTimers() {
  clearTimeout(RT.perfAutoTimer); RT.perfAutoTimer = null;
  clearTimeout(RT.perfDemoTimer); RT.perfDemoTimer = null;
  RT.perfDemoPlaying = false;
}
function practiceRangeIsAtSongEnd() {
  const song = RT.currentSong;
  return !song || RT.perfRangeEnd >= song.frames.length - 1;
}
function showLapActions(show) {
  const el = document.getElementById('perfLapActions');
  if (!el) return;
  if (!show) { el.hidden = true; el.innerHTML = ''; return; }
  const level = S.practiceHintLevel(RT.currentSong);
  const btn = (act, label, primary) => `<button type="button" class="perf-lap-btn${primary ? ' primary' : ''}" data-act="${act}">${escapeHtml(label)}</button>`;
  el.innerHTML = btn('lap-again', t('lapAgainBtn'), true)
    + (level >= 1 ? btn('lap-lower-hint', t('lapLowerHintBtn')) : '')
    + (practiceRangeIsAtSongEnd() ? '' : btn('lap-widen', t('lapWidenBtn')))
    + btn('perf-demo', t('demoBtn'));
  el.hidden = false;
}
// 練習を通し終わった時。自動でもう一周ならボタンを出さず、1秒ほど完了の表示を見せてから次の周へ
function onPracticeLapDone() {
  RT.perfLapDone = true;
  syncPracticeTools();
  if (S.loadUiState().autoRepeat) {
    document.getElementById('perfFooter').textContent = t('autoRepeatFooter');
    RT.perfAutoTimer = setTimeout(() => { RT.perfAutoTimer = null; if (RT.perfMode === 'practice') startPerfSession('practice', { again: true }); }, 1100);
    return;
  }
  showLapActions(true);
}
/** もう一周（同じ範囲・同じヒント） */
export function lapAgain() { if (RT.perfMode === 'practice') startPerfSession('practice', { again: true }); }
/** ヒントを1段下げてもう一周（段階は曲に保存） */
export function lapLowerHint() {
  if (RT.perfMode !== 'practice') return;
  const level = S.practiceHintLevel(RT.currentSong);
  if (level >= 1) setHintLevel(level - 1);
  startPerfSession('practice', { again: true });
}
/** 練習範囲の終わりを2マス広げてもう一周（曲の終わりで止める。範囲の保存は入力欄と同じ経路） */
export function lapWiden() {
  const song = RT.currentSong;
  if (RT.perfMode !== 'practice' || !song) return;
  const total = song.frames.length;
  const endInput = document.getElementById('practiceRangeEnd');
  const startInput = document.getElementById('practiceRangeStart');
  startInput.value = RT.perfRangeStart + 1; // 入力欄は1始まり
  endInput.value = Math.min(total, RT.perfRangeEnd + 1 + 2);
  onPracticeRangeChange();
  startPerfSession('practice', { again: true });
}
/** 自動でもう一周のオン・オフ（UI状態に保存） */
export function setAutoRepeat(on) { S.saveUiState({ autoRepeat: !!on }); }

/** お手本を聞く（もう一度押すと止める）。練習範囲を、チェック再生の速さ・テンポ変化・マスの長さのとおりに1回鳴らし、
    終わったらその周を最初から始める。鳴らしている間は判定しない */
export function toggleDemo() {
  if (RT.perfMode !== 'practice') return;
  if (RT.perfDemoPlaying) { finishDemo(); return; }
  const song = RT.currentSong;
  if (!song) return;
  stopLapTimers();
  A.cancelCountIn();
  RT.perfCountingIn = false;
  RT.perfDemoPlaying = true;
  RT.perfLapDone = false;
  clearPerfTargets();
  showLapActions(false);
  syncPracticeTools();
  document.getElementById('perfFooter').textContent = t('demoPlayingFooter');
  const rate = S.loadUiState().playbackRate || 1;
  let i = RT.perfRangeStart;
  const step = () => {
    if (!RT.perfDemoPlaying) return;
    if (i > RT.perfRangeEnd) { finishDemo(); return; }
    const frame = song.frames[i] || [];
    A.playFrame(frame, song.pitch, song.instrument || 'Harp');
    frame.forEach(idx => {
      const el = document.querySelector(`#perfGrid .perf-key[data-idx="${idx}"]`);
      if (el) { el.classList.add('demo-on'); setTimeout(() => el.classList.remove('demo-on'), 200); }
    });
    document.getElementById('perfProgress').textContent = `${i - RT.perfRangeStart + 1} / ${RT.perfRangeEnd - RT.perfRangeStart + 1}`;
    const wait = S.frameDurationMs(song, i) / rate; // テンポ変化（bpmOverrides）とマスの長さ（frameLengths）を反映した待ち時間
    i++;
    RT.perfDemoTimer = setTimeout(step, wait);
  };
  step();
}
function finishDemo() {
  clearTimeout(RT.perfDemoTimer); RT.perfDemoTimer = null;
  RT.perfDemoPlaying = false;
  document.querySelectorAll('#perfGrid .demo-on').forEach(el => el.classList.remove('demo-on'));
  if (RT.perfMode === 'practice') startPerfSession('practice', { again: true, noCountIn: true }); // 聞き終えたら、その周を最初から
}

/** 「次のマスを予告」のオン・オフ（UI状態に保存。曲ごとではない） */
export function setNextPreview(on) {
  S.saveUiState({ nextPreview: !!on });
  renderNextPreview();
}
// 次に音のあるマス（範囲の中）の音名を、下に小さく並べる。ヒントなし（段階0）の時は出さない（暗記の妨げになるため）
function renderNextPreview() {
  const el = document.getElementById('perfPreview');
  if (!el) return;
  const song = RT.currentSong;
  const active = song && RT.perfMode === 'practice' && !RT.perfCountingIn && !RT.perfDemoPlaying && S.loadUiState().nextPreview
    && S.practiceHintLevel(song) > 0 && RT.perfFrameIndex >= RT.perfRangeStart && RT.perfFrameIndex <= RT.perfRangeEnd;
  let next = -1;
  if (active) {
    for (let i = RT.perfFrameIndex + 1; i <= RT.perfRangeEnd; i++) if ((song.frames[i] || []).length) { next = i; break; }
  }
  if (next < 0) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<span class="perf-preview-label">${escapeHtml(t('nextPreviewHead'))}</span>`
    + song.frames[next].map(i => `<span class="perf-preview-chip">${escapeHtml(noteLabel(i))}</span>`).join('');
}
