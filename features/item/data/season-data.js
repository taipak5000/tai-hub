/* ================================================================
   シーズン・イベント・アップデート予定・再訪精霊スケジュール。
   item/index.htmlの同名定数を実定数としてexportする（旧実装は
   index.htmlや各カテゴリページを自己fetch+正規表現で読み直して
   いたが、SPA化により直接importできるためその仕組みは廃止した）。

   ⚠️ 季節・イベントが切り替わったら、item/index.html側の更新と
   同じタイミングでここも手動更新すること（tai-hubは独立したデータ
   コピーであり、item本体の変更が自動反映されるわけではない）。
   ================================================================ */

import { cycleIndexAt, cycleBounds } from '../../../js/pacific-time.js';

// startDate（開始日時）は省略可能で、開始前の間だけ働く: まだ始まっていない季節は「開催中」とは
// 扱わず、ダッシュボードには「開始まで」の予定として出し、アイテム検索の「現在開催中」にも含めない
// （isSeasonStarted/seasonInProgress/scheduleWithUpcomingSeason参照）。開始日時を過ぎると自動で通常の表示へ切り替わる。
// 次の季節が発表済みなら、開始前でもここへ入れておいてよい（EVENT_SCHEDULEへ重複して入れないこと）。
export const CURRENT_SEASON = {
  name: '遥かなる真珠の季節',
  startDate: '2026-10-16T00:00:00-07:00', // 日本時間 2026/10/16 16:00（デイリーリセット）
  endDate: '2026-12-31T23:59:59-08:00',   // 日本時間 2027/1/1 16:59:59
};

// 名前に「季節」を含まない季節（親愛なるファン・ゴッホへ）。CURRENT_SEASONが次の季節に切り替わっても
// 季節扱いが外れないよう、名前で固定している（名前に「季節」を含まない季節が新しく登場したら追加する）
export const SEASON_LIKE_EVENTS_WITHOUT_KISETSU = ['親愛なるファン・ゴッホへ'];
// イベント名が「季節」系かどうか（item/index.htmlのisSeasonLikeEventと同一ロジック）
export function isSeasonLikeEvent(e) {
  return e.includes('季節') || e === CURRENT_SEASON.name || SEASON_LIKE_EVENTS_WITHOUT_KISETSU.includes(e);
}

// 季節が開始済みかどうか（startDateが無ければ開始済み扱い）
export function isSeasonStarted(season = CURRENT_SEASON) {
  return !season.startDate || Date.now() >= new Date(season.startDate).getTime();
}
// 「進行中の季節」として扱える季節だけを返す。開始前の季節は「進行中の季節なし」（終了済み扱い）にして、
// 代わりにscheduleWithUpcomingSeason()でEVENT_SCHEDULEの1件（開始前のイベント）として渡す。
export function seasonInProgress(season = CURRENT_SEASON) {
  if (!season || isSeasonStarted(season)) return season;
  return { name: season.name, endDate: '1970-01-01T00:00:00Z' };
}
export function scheduleWithUpcomingSeason(schedule = EVENT_SCHEDULE, season = CURRENT_SEASON) {
  const list = schedule || [];
  if (!season || isSeasonStarted(season)) return list;
  return list.filter(ev => ev.name !== season.name)
    .concat([{ name: season.name, start: season.startDate, end: season.endDate }]);
}

// ⚠️ ゲームの時刻は太平洋時間(PT)基準のため、夏時間が終わる2026/11/1 18:00(JST)から翌年3月までは、
// デイリーリセットが日本時間17:00になる（例：11/12 17:00〜11/26 16:59）。11/1以降の日時は17:00始まり／
// 16:59終わりで指定すること（太平洋時間のオフセット-08:00で書くと迷わない。例：'2026-11-12T00:00:00-08:00'）。
export const EVENT_SCHEDULE = [
  { name: '月灯りの日々', start: '2026-09-19T16:00:00+09:00', end: '2026-10-10T15:59:59+09:00' },
  { name: 'いたずらな日々', start: '2026-10-23T16:00:00+09:00', end: '2026-11-12T23:59:59-08:00' }, // 終了は日本時間 2026/11/13（金）16:59:59（夏時間の終了後）
  { name: 'お洒落な日々', start: '2026-11-27T00:00:00-08:00', end: '2026-12-10T23:59:59-08:00' }, // 日本時間 2026/11/27 17:00 〜 12/11 16:59:59
  { name: '分かち合いの日々', start: '2026-12-04T00:00:00-08:00', end: '2026-12-17T23:59:59-08:00' }, // 日本時間 2026/12/4 17:00 〜 12/18 16:59:59
  { name: '光に染まるイベント', start: '2026-12-04T00:00:00-08:00', end: '2026-12-17T23:59:59-08:00' }, // 日本時間 2026/12/4 17:00 〜 12/18 16:59:59
  { name: '聖なる星の日々', start: '2026-12-18T00:00:00-08:00', end: '2027-01-07T23:59:59-08:00' }, // 日本時間 2026/12/18 17:00 〜 2027/1/8 16:59:59
];

export const CANDLE_BONUS_SCHEDULE = [
  // 終了したボーナスはこの配列から削除してよい
  { name: 'ハート2倍キャンペーン', start: '2026-11-13T00:00:00-08:00', end: '2026-11-26T23:59:59-08:00' }, // 日本時間 2026/11/13 17:00 〜 11/27 16:59:59
];

export const NEXT_UPDATE = {
  date: null, // 次回アップデート日が未定（発表されたら '2026-XX-XXT00:00:00-07:00' の形式で設定）
};

// intervalDaysありの周期は「太平洋時間の壁時計」で数えるため、夏時間の切替（11/1・3月）をまたいでも
// 日本時間の時刻（16:00→17:00）が自動で追従する（js/pacific-time.js）。
export const REVISIT_SPIRIT_SCHEDULES = [
  {
    // 2週間おきに4日間だけ来る旅の精霊の再訪周期。来訪ごとに違う精霊が来るため、
    // 入れ替わるたびにitemsとanchorStart/anchorEndを直近の実際の来訪に合わせて更新する
    // （intervalDaysは周期そのものなので変更不要）。
    // 次の来訪(日本時間 2026-12-03 17:00〜12-07 16:59)は「ダブルタッチの光採取者」（12/2に確定）。
    // items は精霊ツリーでキャンドルで買えるアイテム（mask_012＝マスク, hairstyle_045＝ヘアスタイル, portable_item_008＝フルート）。
    // その前(11-19〜11-23)は「思慮深き座長」(mask_024＝マスク, portable_item_013＝シロフォン, cape_033＝ケープ)。
    // 🕐 夏時間が11/1に終わったので、日本時間では17:00始まり・16:59終わり。太平洋時間（-08:00）の0:00〜23:59:59で書いておくと、
    //    3月に夏時間へ戻った後の周期も自動で16:00始まりに戻る（周期は太平洋時間の壁時計で数えるため）。
    // spiritJa/spiritEn はお知らせ（js/notices.js）が「待っている精霊」と照らし合わせるのに使う。精霊が入れ替わったら一緒に更新する
    spiritJa: 'ダブルタッチの光採取者',
    spiritEn: 'Doublefive Light Catcher',
    items: [
      { catKey: 'mask', id: 'mask_012' },
      { catKey: 'hairstyle', id: 'hairstyle_045' },
      { catKey: 'portable_item', id: 'portable_item_008' },
    ],
    anchorStart: '2026-12-03T00:00:00-08:00', // 日本時間 2026/12/3 17:00
    anchorEnd: '2026-12-06T23:59:59-08:00',   // 日本時間 2026/12/7 16:59:59
    intervalDays: 14,
  },
  {
    // 来訪する精霊団（日本時間 2026/11/13 17:00 〜 11/27 16:59:59）。labelJa/labelEn はお知らせ・ダッシュボードに出す名前。
    // 複数の精霊が一緒に来る時は spiritsJa/spiritsEn に並べる（spiritsEn は「待っている」印との照合に使う）。
    // items は各精霊の精霊ツリーでキャンドルで買えるアイテム
    labelJa: '来訪する精霊団',
    labelEn: 'Traveling Spirit Group',
    spiritsJa: ['そっと覗く郵便屋', 'ハグ好きの隠者', 'のんびり屋の音楽家', '一生懸命な舞台美術家'],
    spiritsEn: ['Peeking Postman', 'Bearhug Hermit', 'Mellow Musician', 'Frantic Stagehand'],
    items: [
      // そっと覗く郵便屋（夢かなう季節）
      { catKey: 'shoes', id: 'shoes_001' },
      { catKey: 'outfit', id: 'outfit_010' },
      { catKey: 'mask', id: 'mask_036' },
      { catKey: 'cape', id: 'cape_045' },
      // ハグ好きの隠者（夢かなう季節）
      { catKey: 'hairstyle', id: 'hairstyle_068' },
      { catKey: 'head_accessory', id: 'head_accessory_003' },
      { catKey: 'outfit', id: 'outfit_076' },
      // のんびり屋の音楽家（表現者たちの季節）
      { catKey: 'hairstyle', id: 'hairstyle_094' },
      { catKey: 'mask', id: 'mask_059' },
      { catKey: 'cape', id: 'cape_066' },
      // 一生懸命な舞台美術家（表現者たちの季節）
      { catKey: 'hairstyle', id: 'hairstyle_092' },
      { catKey: 'mask', id: 'mask_056' },
    ],
    start: '2026-11-13T00:00:00-08:00',
    end: '2026-11-26T23:59:59-08:00',
  },
  {
    // 特別な再訪: 「舞い踊る表現者」（夢かなう季節）が1週間だけ来る（日本時間 2026/11/26 17:00 〜 12/3 16:59:59）。
    // items は精霊ツリーでキャンドルで買えるアイテム（hairstyle_069＝ヘアスタイル, mask_037＝マスク, portable_item_018＝リュート, cape_046＝ケープ）
    spiritJa: '舞い踊る表現者',
    spiritEn: 'Dancing Performer',
    items: [
      { catKey: 'hairstyle', id: 'hairstyle_069' },
      { catKey: 'mask', id: 'mask_037' },
      { catKey: 'portable_item', id: 'portable_item_018' },
      { catKey: 'cape', id: 'cape_046' },
    ],
    start: '2026-11-26T00:00:00-08:00',
    end: '2026-12-02T23:59:59-08:00',
  },
  {
    items: [
      { catKey: 'mask', id: 'mask_077' },
      { catKey: 'mask', id: 'mask_078' },
      { catKey: 'head_accessory', id: 'head_accessory_008' },
      { catKey: 'cape', id: 'cape_095' },
    ],
    start: '2026-09-19T16:00:00+09:00',
    end: '2026-10-10T15:59:59+09:00',
  },
];

export function getCurrentEventNames() {
  const now = new Date();
  const names = [];
  if (CURRENT_SEASON.endDate && now < new Date(CURRENT_SEASON.endDate) && isSeasonStarted()) {
    names.push(CURRENT_SEASON.name);
  }
  EVENT_SCHEDULE.forEach(ev => {
    const end = new Date(ev.end);
    const start = ev.start ? new Date(ev.start) : null;
    if (now <= end && (!start || now >= start)) names.push(ev.name);
  });
  return names;
}

export function isRevisitScheduleActive(schedule) {
  const now = new Date();
  if (schedule.intervalDays) {
    const k = cycleIndexAt(schedule, now);
    const start = cycleBounds(schedule, k).start;
    const end = cycleBounds(schedule, k).end;
    return start <= now && now <= end;
  }
  return new Date(schedule.start) <= now && now <= new Date(schedule.end);
}

export function isRevisitSpiritCurrentlyActive() {
  return REVISIT_SPIRIT_SCHEDULES.some(isRevisitScheduleActive);
}
