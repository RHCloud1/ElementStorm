// 管理玩家已拥有的技能（主武器激光 + 元素技能）。新增技能：在 REGISTRY 注册类，并在 config/weapons.js 加数值。
import { Aura, Miasma } from './aura.js';
import { Laser, Vacuum } from './laser.js';
import { Eclipse } from './eclipse.js';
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
  eclipse: Eclipse,
  tornado: Tornado,
  tempest: Tempest,
};

/**
 * 风融合保留原旋风（负责人 12-24 提议并批准）：旋风和别的元素融合 / 合成后，原来那股满级纯旋风照样放，融合旋风是额外的。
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
  if (!KEEP_GALE || !w.fusion || w.fusion.host !== 'tornado' || w.noGale) return; // noGale：主角就是旋风，已经整个留在场上了（kept）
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

/**
 * 主角技能永远留在场上（ES-MAIN-01，负责人 12-24：「保留一定的颜色丰富性…每局也可以有一个主角元素」「有时候主元素想融合也没机会」）。
 *   主角自己当主体：直接变成融合后的样子，不另外多放一份。
 *   主角被别的技能吃掉，或者两个一起变成全新的技能：原来那一份留在场上，伤害 × KEPT_MUL，不占技能格，也不能再觉醒 / 融合。
 *   旋风照 ES-FUSE-12 的规矩：留下来的伤害不减。
 * @module M03
 * @feature ES-MAIN-01.d
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 每局最多留一份；留下的照样吃被动、词缀、共鸣；快照存等级和词缀，读档原样回来；老规则的局不会触发（主角不能融合）
 * @depends M02/upgrades.fusionChoices, M06/ElementArt（照画）, M08/run-save
 * @verify tools/test/check-main-rules.mjs
 * @evidence pending
 * @completed pending
 */
export const KEPT_MUL = 0.5;

export class WeaponManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.owned = new Map();     // id -> 实例
    this.consumed = new Set();  // 被融合消耗掉的元素（不再刷出，占技能名额）
    this.starter = null;        // 起始技能 id（GameScene 设置；12-24 以前开的局不能融合）
    this.kept = null;           // 主角技能被融合用掉后留在场上的那一份（ES-MAIN-01）
  }

  // 主角技能现在在哪：自己还在（含当了融合主体），或者被融合用掉后留下的那一份
  get mainInst() {
    return (this.starter && this.owned.get(this.starter)) || this.kept;
  }

  // 被融合用掉的技能：主角的留在场上，别的清掉
  retire(inst, into) {
    if (inst.id !== this.starter || this.kept) { inst.destroy(); return; }
    this.keep(inst, into);
  }

  keep(inst, into) {
    inst.keptMul = inst.id === 'tornado' || this.fullKept ? 1 : KEPT_MUL; // fullKept：寄生种子（ES-RELIC-02）
    if (inst.id === 'tornado' && into) into.noGale = true;
    this.kept = inst;
  }

  // 场上在放的全部技能（含留下的主角技能）：画面用
  *live() {
    yield* this.owned.values();
    if (this.kept) yield this.kept;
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
      this.retire(host, R);
      this.retire(mat, R);
      this.owned.delete(hostId);
      this.owned.delete(materialId);
      this.consumed.add(elementOfSkill(host.def));
      this.consumed.add(elementOfSkill(mat.def));
      this.owned.set(fusion.result, R);
      return;
    }
    host.fuse(elementOfSkill(mat.def), fusion);
    this.retire(mat, host);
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
    for (const w of this.live()) {
      // 技能词缀（ES-AFFIX-01）和范围成长：这个技能更新期间玩家属性换成它自己的那份（中途 recalc 过就不换回旧的）
      const base = p.stats;
      const own = w.ownStats(base);
      p.stats = own;
      try {
        keepGale(w, this.ctx);
        w.update(dt);
        if (w.absorbed) for (const a of w.absorbed) a.update(dt); // 被吸收的技能继续生效
      } finally {
        if (p.stats === own) p.stats = base;
      }
    }
  }
}
