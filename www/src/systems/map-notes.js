// 进图时说一句这里的规律，头两次才说；打赢过以后圣所里能看到这张图的变化。字在 config/map-notes.js。
/**
 * @module M11
 * @feature ES-HALL-02
 * @owner Claude（设计 Codex 第 2 章）
 * @status REVIEW
 * @contract 只有主线、从头开的局才说；不暂停、不挡操作；普通和噩梦算同一张图；没打开「圣所展陈」时不说、不记；不改伤害
 * @depends config/stages.js（elementBias）, systems/save.js（mapSeen）, systems/trials.js（hall）
 * @verify tools/test/check-map-notes.mjs
 * @evidence pending
 * @completed pending
 */
import { MAP_NOTES, NOTE_TIMES, NOTE_AT } from '../config/map-notes.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { Save } from './save.js';
import { Trials } from './trials.js';

const names = (els) => els.map((el) => (ELEMENTS[el] || MAIN_ELEMENTS[el]).name).join('、');

export const MapNotes = {
  // 「沼泽到处是水汽：电、水打得更疼，火弱一些」
  law(theme) {
    const all = Object.entries(theme.elementBias).sort((a, b) => b[1] - a[1]), up = all.filter(([, m]) => m > 1).map(([el]) => el), low = all.filter(([, m]) => m < 1).map(([el]) => el);
    return `${MAP_NOTES[theme.key].why}：${names(up)}打得更疼${low.length ? `，${names(low)}弱一些` : ''}`;
  },
  after: (theme) => MAP_NOTES[theme.key].after,

  // 开局叫一次（GameScene）
  greet(gs) {
    const key = gs.stage.key;
    if (!MAP_NOTES[key] || gs.trial || gs.solo || gs.daily || gs.realm || gs.resumeSnap || !Trials.on(gs.run, 'hall')) return false;
    const seen = Save.data.mapSeen || (Save.data.mapSeen = {}), n = seen[key] || 0;
    if (n >= NOTE_TIMES) return false;
    seen[key] = n + 1;
    Save.markDirty();
    gs.time.delayedCall(NOTE_AT, () => { if (!gs.run.over) gs.onDiscover(this.law(gs.stage)); });
    return true;
  },
};
