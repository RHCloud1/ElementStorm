// 管理玩家已拥有的技能（主武器激光 + 元素技能）。新增技能：在 REGISTRY 注册类，并在 config/weapons.js 加数值。
import { Aura, Miasma } from './aura.js';
import { Laser, Vacuum } from './laser.js';
import { elementOfSkill } from '../config/fusions.js';
import { VoidOrb } from './voidorb.js';
import { ChainLightning } from './chain.js';
import { Nova } from './nova.js';
import { Orbit } from './orbit.js';
import { Trail } from './trail.js';
import { Meteor } from './meteor.js';
import { Fissure } from './fissure.js';
import { Guard } from './guard.js';
import { Storm } from './storm.js';
import { Mudslide } from './mudslide.js';
import { Sandstorm } from './sandstorm.js';
import { Toxnet } from './toxnet.js';
import { Rodpillar } from './rodpillar.js';
import { Tornado } from './tornado.js';
import { Tempest } from './tempest.js';
import { Flame } from './flame.js';
import { WEAPONS } from '../config/weapons.js';

export const REGISTRY = {
  aura: Aura,
  flame: Flame,
  miasma: Miasma,
  laser: Laser,
  voidorb: VoidOrb,
  chain: ChainLightning,
  nova: Nova,
  orbit: Orbit,
  trail: Trail,
  meteor: Meteor,
  fissure: Fissure,
  guard: Guard,
  storm: Storm,
  mudslide: Mudslide,
  sandstorm: Sandstorm,
  toxnet: Toxnet,
  rodpillar: Rodpillar,
  vacuum: Vacuum,
  tornado: Tornado,
  tempest: Tempest,
};

/**
 * 风融合保留原旋风（负责人 12-24 提议，试玩中）：旋风和别的元素融合 / 合成后，原来那股满级纯旋风照样放，融合旋风是额外的。
 * 第一次更新时才建（融合、合成、读档续局都走同一处），放进 absorbed：跟着融合技能更新，吃同一份玩家属性、共鸣和词缀倍率，不占技能格。
 * @module M03
 * @feature ES-FUSE-12
 * @owner Claude（负责人直接点名）
 * @status REVIEW
 * @contract 只对 host 是旋风的配方生效；和融合旋风各自计命中间隔（e.galeNext / e.tornadoNext）；虚空龙卷旁边的纯旋风不往外推，不拆散它聚的怪；和融合旋风错开半拍、错开方向
 * @depends M03/Tornado, M04/ledger（伤害记在「旋风」名下）
 * @verify tools/test/check-wind-keep.mjs
 * @evidence pending
 * @completed pending
 */
export const KEEP_GALE = true;
function keepGale(w, ctx) {
  if (!KEEP_GALE || !w.fusion || w.fusion.host !== 'tornado') return;
  if (!w.gale) {
    const gale = (w.gale = new Tornado(ctx));
    gale.nextKey = 'galeNext';
    gale.timer = (w.timer || 0) + 0.9; // 晚半个冷却放（旋风 Lv5 冷却 1.8 秒），和融合旋风错开
    gale.avoidOf = w;
    (w.absorbed || (w.absorbed = [])).push(gale);
    const destroy = w.destroy;
    w.destroy = function () { destroy.call(w); gale.destroy(); };
  }
  w.gale.level = w.level;
  w.gale.resMods = w.mod('pull', 0) > 0 ? { ...w.resMods, pushMul: 0 } : w.resMods;
}

export class WeaponManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.owned = new Map();     // id -> 实例
    this.consumed = new Set();  // 被融合消耗掉的元素（不再刷出，占技能名额）
    this.starter = null;        // 起始技能 id（不能融合，满级后出觉醒卡；GameScene 设置）
  }

  has(id) {
    return this.owned.has(id);
  }

  levelOf(id) {
    const w = this.owned.get(id);
    return w ? w.level : 0;
  }

  maxLevel(id) {
    return WEAPONS[id].levels.length;
  }

  // 所有已实现的技能 id（升级选项从这里挑）
  availableIds() {
    return Object.keys(REGISTRY).filter((id) => !WEAPONS[id].hidden); // hidden：代码保留但不进升级选项
  }

  add(id) {
    if (this.owned.has(id)) return this.levelUp(id);
    const Cls = REGISTRY[id];
    if (!Cls) throw new Error(`未知技能: ${id}`);
    this.owned.set(id, new Cls(this.ctx));
  }

  levelUp(id) {
    const w = this.owned.get(id);
    if (w && w.level < this.maxLevel(id)) w.level++;
  }

  // 融合（条件由 upgrades.js 判断）：材料技能被**消耗**（移除、不再刷出），它的关键效果并入主体，
  // 主体伤害大幅提升（config/fusions.js 的 dmgMul + mods）→ 融合后不比原来两者弱（用户：要消耗，但要用数值和效果补回来）
  fuse(hostId, materialId, fusion) {
    const host = this.owned.get(hostId);
    const mat = this.owned.get(materialId);
    if (!host || !mat || host.fused || host.locked) return;
    if (fusion.result) {
      // 合成新技能（例：火土 → 陨火）：新技能满级登场，主体和材料都被消耗，新技能不能再融合
      const R = new REGISTRY[fusion.result](this.ctx);
      R.level = this.maxLevel(fusion.result);
      R.fusion = fusion;
      R.locked = true;
      host.destroy();
      mat.destroy();
      this.owned.delete(hostId);
      this.owned.delete(materialId);
      this.consumed.add(elementOfSkill(host.def));
      this.consumed.add(elementOfSkill(mat.def));
      this.owned.set(fusion.result, R);
      return;
    }
    host.fuse(elementOfSkill(mat.def), fusion);
    mat.destroy();
    this.owned.delete(materialId);
    this.consumed.add(elementOfSkill(mat.def));
  }

  // 三元素融合（ES-TRI-01）：组合技原地升级成终极技，第三个元素的技能被消耗（条件由 upgrades.js 判断）
  triFuse(hostKey, materialId, triad) {
    const host = this.owned.get(hostKey);
    const mat = this.owned.get(materialId);
    if (!host || !mat || host === mat) return false;
    const el = elementOfSkill(mat.def);
    if (!host.triWith(triad, el)) return false;
    mat.destroy();
    this.owned.delete(materialId);
    this.consumed.add(el);
    return true;
  }

  // 已拥有的元素技能数量（不含主武器）
  skillCount() {
    let n = 0;
    for (const w of this.owned.values()) if (!w.def.main) n++;
    return n;
  }

  update(dt) {
    const p = this.ctx.player;
    for (const w of this.owned.values()) {
      // 技能词缀（ES-AFFIX-01）：这个技能更新期间玩家属性换成带词缀倍率的那份（中途 recalc 过就不换回旧的）
      const base = w.affix ? p.stats : null;
      if (base) p.stats = w.affixStats(base);
      try {
        keepGale(w, this.ctx);
        w.update(dt);
        if (w.absorbed) for (const a of w.absorbed) a.update(dt); // 被吸收的技能继续生效
      } finally {
        if (base && p.stats === w._afStats) p.stats = base;
      }
    }
  }
}
