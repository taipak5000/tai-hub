// エモート → 精霊ツリー管理の精霊（guid）の対応表を作る（features/emote/data/emote-spirit-map.js）。
// 結ぶのは「その精霊のツリーにそのエモートのノードがあり、かつ精霊の名前（日本語か英語）が一致する」ものだけ。
// 案内人・デフォルト所持・名前の合わないものは結ばない（推測で別の精霊へ飛ばさないため）。
// 実行: node tools/build-emote-spirit-map.mjs   （エモートや精霊ツリーのデータを更新したら作り直す）
import { writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { EMOTES } = await import(new URL('features/emote/data/emotes.js', root));
const { SPIRIT_TREE_DATA } = await import(new URL('features/spirit-catalog/data/spirit-tree-data.js', root));
const map = {};
const skipped = [];
EMOTES.forEach((e) => {
  if (!e.spirit || e.isGuide) { skipped.push(`${e.id} ${e.name}（${e.isGuide ? '案内人' : '精霊なし'}）`); return; }
  const hits = SPIRIT_TREE_DATA.filter((s) => (s.nodes || []).some((n) => n.emoteId === e.id)
    && (s.nameJa === e.spirit || (e.spiritEn && s.name === e.spiritEn)));
  if (hits.length === 1) map[e.id] = hits[0].guid;
  else skipped.push(`${e.id} ${e.name}（${e.spirit}: 候補${hits.length}件）`);
});
const body = `/* ================================================================
   エモート → 精霊ツリー管理の精霊（guid）。tools/build-emote-spirit-map.mjs で作ったもの（手で直さない）。
   その精霊のツリーにそのエモートのノードがあり、精霊の名前も一致するものだけを入れてある。
   エモート所持率管理の「ツリーで見る」（#/spirit-catalog/<guid>）に使う。
   ================================================================ */
export const EMOTE_SPIRIT_GUID = ${JSON.stringify(map, null, 2)};
`;
writeFileSync(new URL('features/emote/data/emote-spirit-map.js', root), body);
console.log(`結んだ: ${Object.keys(map).length} / ${EMOTES.length}`);
console.log('結ばなかった:\n  ' + skipped.join('\n  '));
