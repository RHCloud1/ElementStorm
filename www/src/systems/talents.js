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
import { TALENT_LINES, TALENT_POINTS, MAX_RANK, TALENT_SETS, OWN_SETS } from '../config/talents.js';
import { Research } from './research.js';

/**
 * 天赋预设：三套现成的 + 自己存两套，随时换，不花东西。
 * @module M11
 * @feature ES-TALENT-02
 * @owner Claude（主要开发者，直接推 main；设计 Codex 第 8 章）
 * @status REVIEW
 * @contract 换一套 = 重置再照着加，永远不超过现在有的点数和每条上限；存的时候点数多、现在少了就按顺序加到用完；存在 Save.data.talents.sets，没打开试验时界面和原来一样
 * @depends M11/ES-TALENT-01, config/talents.js TALENT_SETS
 * @verify tools/test/check-talent-sets.mjs
 * @evidence pending
 * @completed pending
 */
export const Presets = {
  own() { const d = Talents.data(); if (!Array.isArray(d.sets)) d.sets = []; return d.sets; },
  // 现成的一套在现在这么多点数下怎么加
  plan(id) {
    const s = TALENT_SETS.find((x) => x.id === id), out = {};
    let left = Talents.earned();
    const spread = (ids) => { for (let r = 0; r < MAX_RANK; r++) for (const k of ids) if (left > 0) { out[k] = (out[k] || 0) + 1; left--; } };
    spread(s.prefer.slice(0, 2));
    spread(s.prefer.slice(2));
    return out;
  },
  mine(i) {
    const s = this.own()[i], out = {};
    if (!s) return null;
    let left = Talents.earned();
    for (const l of TALENT_LINES) { const n = Math.min(MAX_RANK, s[l.id] || 0, left); if (n > 0) { out[l.id] = n; left -= n; } }
    return out;
  },
  save(i) {
    if (i < 0 || i >= OWN_SETS || !Talents.spent()) return false;
    const s = {};
    for (const l of TALENT_LINES) if (Talents.rank(l.id)) s[l.id] = Talents.rank(l.id);
    this.own()[i] = s;
    Save.markDirty();
    return true;
  },
  wear(alloc) { if (!alloc) return false; Talents.data().alloc = { ...alloc }; Save.markDirty(); return true; },
  same(alloc) { return !!alloc && Talents.spent() > 0 && TALENT_LINES.every((l) => (alloc[l.id] || 0) === Talents.rank(l.id)); },
};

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
