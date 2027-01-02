// 圣所里点开一张图：这里的规律一句，打赢过首领以后再多一句这里变成什么样了。字在 config/map-notes.js。
/**
 * @module M11
 * @feature ES-HALL-02
 * @owner Claude（设计 Codex 第 2 章）
 * @status REVIEW
 * @contract 只拼字，不写存档、不改伤害；强弱按 config/stages.js 的 elementBias 现拼；没打赢的不剧透变化
 * @depends config/stages.js（elementBias）, config/map-notes.js
 * @verify tools/test/check-map-notes.mjs
 * @evidence pending
 * @completed pending
 */
import { MAP_NOTES } from '../config/map-notes.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';

const names = (els) => els.map((el) => (ELEMENTS[el] || MAIN_ELEMENTS[el]).name).join('、');

export const MapNotes = {
  // 「沼泽到处是水汽：电、水打得更疼，火弱一些」
  law(theme) {
    const all = Object.entries(theme.elementBias).sort((a, b) => b[1] - a[1]), up = all.filter(([, m]) => m > 1).map(([el]) => el), low = all.filter(([, m]) => m < 1).map(([el]) => el);
    return `${MAP_NOTES[theme.key].why}：${names(up)}打得更疼${low.length ? `，${names(low)}弱一些` : ''}`;
  },
  after: (theme) => MAP_NOTES[theme.key].after,
};
