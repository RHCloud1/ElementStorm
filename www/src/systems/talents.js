// 全局天赋（ES-TALENT-01）：Save.data.talents = { alloc: { 路线 id: 级数 } }。点数 = 首通关卡 × perClear + 研究等级之和 × perResearchLv。
// 开局时 GameScene.applyTalents：属性修正放进 upgrades.baseMods（在被动之前），命运线加升级卡工具次数，元素线设 combat.reactionMul。
/**
 * @module M11
 * @feature ES-TALENT-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 分配不超过可用点数和每条上限；重置免费；开局生效、局内不变；命运线加刷新 / 锁定 / 放逐次数；存档持久
 * @depends M11/Research.totalLevels, M08/Save.best（首通）, M02/UpgradeSystem.tools baseMods, M04/combat.reactionMul
 * @verify tools/test/check-meta.mjs（talents）
 * @evidence pending
 * @completed pending
 */
import { Save } from './save.js';
import { TALENT_LINES, TALENT_POINTS, MAX_RANK } from '../config/talents.js';
import { Research } from './research.js';

export const Talents = {
  data() {
    const d = Save.data;
    if (!d.talents || typeof d.talents !== 'object') d.talents = {};
    if (!d.talents.alloc) d.talents.alloc = {};
    return d.talents;
  },
  rank(id) {
    return Math.min(MAX_RANK, this.data().alloc[id] || 0);
  },
  earned() {
    const clears = Object.values(Save.data.best || {}).filter((b) => b && b.cleared).length;
    return clears * TALENT_POINTS.perClear + Research.totalLevels() * TALENT_POINTS.perResearchLv;
  },
  spent() {
    return TALENT_LINES.reduce((a, l) => a + this.rank(l.id), 0);
  },
  free() {
    return Math.max(0, this.earned() - this.spent());
  },
  add(id, n = 1) {
    if (!TALENT_LINES.some((l) => l.id === id)) return false;
    const r = this.rank(id);
    if (n > 0 && (r >= MAX_RANK || this.free() < 1)) return false;
    if (n < 0 && r <= 0) return false;
    this.data().alloc[id] = r + (n > 0 ? 1 : -1);
    Save.markDirty();
    return true;
  },
  reset() {
    this.data().alloc = {};
    Save.markDirty();
  },

  // 开局生效
  apply(gs) {
    const line = (id) => TALENT_LINES.find((l) => l.id === id);
    const r = (id) => this.rank(id);
    const mods = [];
    if (r('power')) mods.push((s) => { s.damageMul += line('power').per * r('power'); });
    if (r('survival')) mods.push((s) => { s.maxHp += line('survival').per * r('survival'); });
    if (r('arcane')) mods.push((s) => { s.cooldownMul *= 1 - line('arcane').per * r('arcane'); });
    if (r('explore')) mods.push((s) => { s.pickupRadius *= 1 + line('explore').per * r('explore'); });
    gs.upgrades.baseMods = mods;
    gs.combat.reactionMul = 1 + line('element').per * r('element');
    for (const t of line('fate').tools.slice(0, r('fate'))) gs.upgrades.tools[t] = (gs.upgrades.tools[t] || 0) + 1;
    gs.upgrades.recalcPlayer();
    const hpFull = gs.player.stats.maxHp;
    if (gs.player.hp < hpFull && !gs.resumeSnap) gs.player.hp = hpFull; // 开局满血（生存天赋加的上限）
    return { mods: mods.length, reactionMul: gs.combat.reactionMul };
  },
};
