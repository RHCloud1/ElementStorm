// 元素研究院（ES-LAB-01）：Save.data.research = { xp: { 元素: 累计经验 } }。
// 每局结束（GameScene.grantResearch，在 endRun / settle 调用，按差值发，复活后再结束不会重复算）把记账里按元素汇总的有效伤害加进去。
// 等级解锁见 config/research.js；路线解锁通过 setRouteUnlock 接进 offeredRoutes（模块加载时装好）。
/**
 * @module M11
 * @feature ES-LAB-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 经验 = 元素有效伤害；同一局只按增量发一次；等级按阈值；解锁项在达到等级后进入正式卡池（框架路线）；存档持久
 * @depends M04/Ledger.byEl, M01/mains.setRouteUnlock, M08/Save.research（ES-SAVE-02）
 * @verify tools/test/check-meta.mjs（research）
 * @evidence pending
 * @completed pending
 */
import { Save } from './save.js';
import { RESEARCH_ELEMENTS, RESEARCH_XP, RESEARCH_UNLOCKS } from '../config/research.js';
import { setRouteUnlock } from '../config/mains.js';

export const Research = {
  data() {
    const d = Save.data;
    if (!d.research || typeof d.research !== 'object') d.research = {};
    if (!d.research.xp) d.research.xp = {};
    return d.research;
  },
  xp(el) {
    return this.data().xp[el] || 0;
  },
  level(el) {
    const x = this.xp(el);
    return RESEARCH_XP.filter((t) => x >= t).length;
  },
  totalLevels() {
    return RESEARCH_ELEMENTS.reduce((a, el) => a + this.level(el), 0);
  },
  // 下一级还差多少：{ next, need } 或 null（满级）
  nextOf(el) {
    const lv = this.level(el);
    if (lv >= RESEARCH_XP.length) return null;
    return { next: lv + 1, need: RESEARCH_XP[lv] - this.xp(el), at: RESEARCH_XP[lv] };
  },
  unlocksOf(el) {
    return (RESEARCH_UNLOCKS[el] || []).filter((u) => !u.old).map((u) => ({ ...u, done: this.level(el) >= u.lv }));
  },
  routeUnlocked(routeId) {
    for (const [el, list] of Object.entries(RESEARCH_UNLOCKS)) {
      for (const u of list) if (u.route === routeId && this.level(el) >= u.lv) return true;
    }
    return false;
  },
  // gains：{ 元素: 增加的经验 } → 返回 [{ el, gain, from, to, unlocks: [text] }]（只列有增加的）
  grant(gains) {
    const out = [];
    const xp = this.data().xp;
    for (const [el, g] of Object.entries(gains)) {
      if (!RESEARCH_ELEMENTS.includes(el) || !(g > 0)) continue;
      const from = this.level(el);
      xp[el] = (xp[el] || 0) + Math.round(g);
      const to = this.level(el);
      const unlocks = (RESEARCH_UNLOCKS[el] || []).filter((u) => !u.old && u.lv > from && u.lv <= to).map((u) => u.text);
      out.push({ el, gain: Math.round(g), from, to, unlocks });
    }
    if (out.length) Save.markDirty();
    return out;
  },
};

setRouteUnlock((id) => Research.routeUnlocked(id));
