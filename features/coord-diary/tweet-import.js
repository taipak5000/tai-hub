/* ================================================================
   🐦 ポストから取り込む（コーデ日記。2026-12-18）
   XのポストのURLから、本文・日付・画像を読み込んでコーデ日記の入力欄に入れる（保存は利用者が「保存」を押した時）。

   ・本文: Xの公式の埋め込み用の窓口（publish.twitter.com/oembed。ブラウザから直接読める＝CORS可）。
     返ってくるのは埋め込み用のHTMLなので DOMParser で文字だけ取り出す（スクリプトは動かない）。
   ・日付: ポストのIDから計算する（IDの上位ビットが投稿時刻＝ミリ秒。端末の日付にする）。
   ・画像: Xの公式の窓口では画像の場所が取れない（cdn.syndication.twimg.com はブラウザから読めない）。
     USE_FXTWITTER が true の時だけ、第三者の FxTwitter（api.fxtwitter.com）で画像の場所を調べ、
     画像そのものは X の画像サーバー（pbs.twimg.com。CORS可）から取る。false の間は、画像は利用者が選ぶ。
   ・このツールの「Xでポスト」で投稿したポストなら、見出し（◯月◯日のコーデ（場所））・ハッシュタグ・サイトのURLを外し、
     日付・場所・メモに分けて入れる。
   ================================================================ */
import { PLACES } from '../shared/places.js';
import { HUB_BASE_URL } from '../../js/site-config.js';

// 第三者サービス（FxTwitter）で画像を取り込むか。利用者の確認が取れるまで false
export const USE_FXTWITTER = false;

const TWEET_URL_RE = /(?:^|\/\/)(?:www\.|mobile\.|m\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/(?:[A-Za-z0-9_]{1,15}|i(?:\/web)?)\/status(?:es)?\/(\d{5,25})/i;
const TWITTER_EPOCH = 1288834974657n;

// URL（または数字だけのID）からポストのIDを取り出す。読めなければ ''
export function parseTweetId(input) {
  const s = String(input || '').trim();
  if (/^\d{5,25}$/.test(s)) return s;
  const m = s.match(TWEET_URL_RE);
  return m ? m[1] : '';
}

// ポストのIDから投稿時刻（Date）。2010年11月より前の古いIDは時刻を持たないので null
export function tweetTime(id) {
  try {
    const big = BigInt(id);
    if (big < 30000000000000000n) return null;
    return new Date(Number((big >> 22n) + TWITTER_EPOCH));
  } catch (e) { return null; }
}
function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

// 埋め込み用HTMLの <p> から文字だけ取り出す。画像のリンク（pic.x.com / pic.twitter.com）は消し、改行は保つ
export function textFromOembedHtml(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const p = doc.querySelector('blockquote p') || doc.querySelector('p');
  if (!p) return '';
  p.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  p.querySelectorAll('a').forEach(a => {
    const label = a.textContent || '';
    if (/^pic\.(x|twitter)\.com\//i.test(label)) a.remove();
    else a.replaceWith(label);
  });
  return (p.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function fetchJson(url, ms = 12000) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), ms) : null;
  try {
    const r = await fetch(url, { credentials: 'omit', signal: ctl ? ctl.signal : undefined });
    if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; }
    return await r.json();
  } finally { if (timer) clearTimeout(timer); }
}

async function fetchOembed(id) {
  const target = `https://twitter.com/i/status/${id}`;
  const j = await fetchJson(`https://publish.twitter.com/oembed?omit_script=1&dnt=true&lang=ja&url=${encodeURIComponent(target)}`);
  return { text: textFromOembedHtml(j && j.html), author: (j && j.author_name) || '' };
}

const PBS_RE = /^https:\/\/pbs\.twimg\.com\/media\/[A-Za-z0-9_-]+/;
async function fetchFxPhotos(id) {
  const j = await fetchJson(`https://api.fxtwitter.com/status/${id}`);
  const tw = j && j.tweet;
  if (!tw) return { photos: [], text: '' };
  const photos = ((tw.media && tw.media.photos) || []).map(p => String(p.url || '').split('?')[0]).filter(u => PBS_RE.test(u)).slice(0, 4);
  return { photos, text: typeof tw.text === 'string' ? tw.text : '' };
}

// 画像のURL（pbs.twimg.com）から画像を取る。大きすぎない「large」で取る
export async function fetchTweetPhoto(url) {
  const m = String(url || '').match(PBS_RE);
  if (!m) throw new Error('bad url');
  const ext = (String(url).match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i) || [, 'jpg'])[1].toLowerCase();
  const r = await fetch(`${m[0]}?format=${ext === 'jpeg' ? 'jpg' : ext}&name=large`, { credentials: 'omit' });
  if (!r.ok) throw new Error('http ' + r.status);
  const b = await r.blob();
  if (!b.type.startsWith('image/')) throw new Error('not image');
  return b;
}

// 「Xでポスト」で作った文から、日付（月日）・場所・メモに分ける。当てはまらなければ本文をそのままメモにする
export function splitOwnPost(text, postedAt) {
  let body = String(text || '');
  // ハッシュタグとこのサイトのURL（ポストでは短縮URLになるので、行末の https:// も外す）
  const ownTags = /#Skyコーデ日記/.test(body);
  if (ownTags) {
    body = body.replace(/#Skyコーデ日記/g, '').replace(/#Sky星を紡ぐ子どもたち/g, '')
      .split(HUB_BASE_URL).join('').replace(/https?:\/\/t\.co\/\S+/g, '');
  }
  const lines = body.split('\n');
  let date = postedAt ? ymd(postedAt) : '';
  let place = '';
  const first = (lines[0] || '').trim();
  const ja = first.match(/^(\d{1,2})月(\d{1,2})日のコーデ(?:（(.+)）)?$/);
  const en = first.match(/^My outfit on (\d{1,2})\/(\d{1,2})(?: \((.+)\))?$/);
  const hit = ja || en;
  if (hit) {
    const m = Number(hit[1]), d = Number(hit[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      let y = postedAt ? postedAt.getFullYear() : new Date().getFullYear();
      // 1月に投稿した「12月◯日のコーデ」は前の年
      if (postedAt && m > postedAt.getMonth() + 1) y -= 1;
      date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    if (hit[3]) {
      const name = hit[3].trim();
      const p = PLACES.find(x => x.ja === name || x.en === name);
      if (p) place = p.id;
    }
    lines.shift();
  }
  const memo = lines.join('\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return { date, place, memo, own: !!hit || ownTags };
}

/* ポストを読み込む。返り値: { id, url, date, place, memo, photos: [url], photoError, textError }
   本文が読めなくても、画像が読めれば（またはその逆でも）返す。どちらも読めなければ例外 */
export async function importTweet(input) {
  const id = parseTweetId(input);
  if (!id) { const e = new Error('bad url'); e.code = 'url'; throw e; }
  const postedAt = tweetTime(id);
  const [o, fx] = await Promise.allSettled([
    fetchOembed(id),
    USE_FXTWITTER ? fetchFxPhotos(id) : Promise.resolve({ photos: [], text: '' }),
  ]);
  let text = o.status === 'fulfilled' ? o.value.text : '';
  if (o.status !== 'fulfilled' && fx.status === 'fulfilled' && fx.value.text) text = fx.value.text;
  const photos = fx.status === 'fulfilled' ? fx.value.photos : [];
  if (o.status !== 'fulfilled' && !(fx.status === 'fulfilled' && (fx.value.text || photos.length))) {
    const e = new Error('not found'); e.code = (o.reason && o.reason.status === 404) || (o.reason && o.reason.status === 403) ? 'missing' : 'network'; throw e;
  }
  const parts = splitOwnPost(text, postedAt);
  return {
    id, date: parts.date, place: parts.place, memo: parts.memo,
    photos, photoError: USE_FXTWITTER && fx.status !== 'fulfilled',
  };
}
