// 被动道具：每个最多 5 级。apply(stats, level) 在玩家基础属性上叠加效果（每次从基础属性重新计算）。
import { HEX } from './palette.js';
import { num } from '../core/num.js';

export const PASSIVES = {
  power: {
    name: '元素之力', color: HEX.fire,
    levelDesc: (lv) => `所有伤害 +${lv * 10}%`,
    apply: (s, lv) => { s.damageMul += 0.1 * lv; },
  },
  vitality: {
    name: '生命水晶', color: HEX.hp,
    levelDesc: (lv) => `最大生命 +${num(lv * 20)}，每秒回血 ${num(lv * 0.3)}`,
    apply: (s, lv) => { s.maxHp += 20 * lv; s.regen += 0.3 * lv; },
  },
  boots: {
    name: '轻灵之靴', color: HEX.wind,
    levelDesc: (lv) => `移动速度 +${lv * 8}%`,
    apply: (s, lv) => { s.moveSpeed *= 1 + 0.08 * lv; },
  },
  haste: {
    name: '咏唱加速', color: HEX.thunder,
    levelDesc: (lv) => `技能冷却 -${lv * 8}%`,
    apply: (s, lv) => { s.cooldownMul *= 1 - 0.08 * lv; },
  },
  area: {
    name: '法术范围', color: HEX.ice,
    // 负责人 12-24：绝大部分技能基础体积偏小、满级又太大 → 基础放大（config/weapons.js），每级 10% → 5%，
    // 大小和攻击距离用同一个数（以前分全吃 / 六成 / 一半三种，卡上说不清）。数值 REVIEW，见 docs/design-skill-size.md
    levelDesc: (lv) => `技能范围 +${lv * 5}%`,
    apply: (s, lv) => { s.areaMul += 0.05 * lv; },
  },
  multicast: {
    name: '多重施法', color: HEX.uiAccent,
    // @module M01 @feature ES-DRAFT-01.b @owner Codex @status REVIEW @verify check-draft
    levelDesc: (lv) => lv % 2 ? '投射物数量 +1（受各技能上限限制）' : '多重技能伤害再 +4%（最多 +8%）',
    apply: (s, lv) => { s.projectileBonus += multicastBonus(lv); s.multicastDamage = Math.floor(lv / 2) * 0.04; },
  },
  luck: {
    name: '幸运星', color: HEX.gold,
    levelDesc: (lv) => `暴击率 +${lv * 5}%，经验获取 +${lv * 5}%`,
    apply: (s, lv) => { s.critChance += 0.05 * lv; s.xpMul += 0.05 * lv; },
  },
  magnet: {
    name: '磁石', color: HEX.xp,
    levelDesc: (lv) => `拾取范围 +${lv * 25}%`,
    apply: (s, lv) => { s.pickupRadius *= 1 + 0.25 * lv; },
  },
};

export const PASSIVE_MAX_LEVEL = 5;

function multicastBonus(lv) {
  return lv >= 5 ? 3 : lv >= 3 ? 2 : 1;
}

// 升级选项权重：越大越容易出现
export const CHOICE_WEIGHTS = {
  weaponUpgrade: 3,
  weaponNew: 2.5,
  passiveUpgrade: 2,
  passiveNew: 1.5,
};

// 保底（负责人 12-17：第一个学的元素没满级，别的元素融合后就再也刷不出来）：觉醒卡 + 融合 / 专精卡各占一格后只剩一格随机，
// 已学没满的技能连续这么多次升级没出现，就把它的升级卡塞进来（顶最后一张普通卡，不顶觉醒 / 融合 / 锁定）。试验值
export const DRAFT_STARVE = 3;

export const HEAL_FALLBACK = 0.3; // 全部满级时的选项：回复 30% 生命

// 技能点（ES-POTION-01，负责人 12-24，systems/potions.js）：能学的都学完以后，升级不弹窗、存成技能点；又有得学时自动弹出来选，
// 没得学时点一下按钮回一口血，或者换基础属性。数值 REVIEW
export const POTION = {
  heal: HEAL_FALLBACK, // 用一点回多少血（最大生命的比例）
  gap: 3,              // 两次回血至少隔几秒
  cap: 30,             // 最多存几点（进无尽最多还能再选二十几次，存得下）；存满以后再升级自动换成下面的属性
  // 用技能点换的基础属性，本局有效。有上限：脆的角色能扛一点，但站着不动照样会死
  stats: {
    hp: { name: '生命上限', icon: '命', color: HEX.hp, max: 10, text: (n) => `+${n * 5}%`, apply: (s, n) => { s.maxHp *= 1 + 0.05 * n; } },
    dr: { name: '减伤', icon: '盾', color: HEX.earth, max: 10, text: (n) => `受到的伤害 -${n * 2}%`, apply: (s, n) => { s.takenMul *= 1 - 0.02 * n; } },
  },
};

// 升级卡工具（设计指导 v2 §7.1，ES-DRAFT-02）：每局次数。蓝图里次数来自局外天赋「命运」线（ES-TALENT-01）和刷新券，
// 那些还没做，先给试验值让功能能用；数值 REVIEW，等负责人 / Codex 定（可以改成 0，界面会显示成灰色）。
//   refresh 刷新：重新抽这一次的选项（锁定的卡保留）
//   lock    锁定：选一张卡，下次升级它还会出现（只能锁技能 / 被动）
//   banish  放逐：选一张卡，本局不再出现（只能放逐技能 / 被动；当场补一张新的）
//   skip    跳过：不选，拿 skipGold 金币（不限次数）
// D17：跳过给 2 金币，每局前 skipPaidMax 次发钱，之后仍可跳过（旧 5，不限）
// 单局容量（Codex D16 docs/design-review-modes.md，负责人 2026-12-15：一起做；首测值）：
//   stage   闯关：同时在场的小技能 4 个（融合后让出一个位置）、起始之外累计 6 种元素、普通专精 1 项（主动算在里面、最多 1 个）、融合最多 3 组
//   endless 通关后续打无尽：放宽到 8 / 8 / 2 项专精（主动仍最多 1 个）/ 4 组融合
// 起始技能单列（两档觉醒），不占这些名额。旧存档里已经超出的技能不删，只是不再给新的。
// 12-24 起（ES-MAIN-01）：起始元素之外再学 5 种，2 组融合 + 2 个觉醒，6 个元素刚好都有去处（2×2+2）；无尽 9 个元素 = 3×2+3。
// 主角元素不占「累计元素」，但和别的元素一样用融合 / 觉醒的名额。specs = 觉醒。
export const RUN_CAPS = {
  stage: { slots: 4, elements: 5, specs: 2, actives: 0, fusions: 2 },
  endless: { slots: 8, elements: 8, specs: 3, actives: 0, fusions: 3 },
};
// 12-24 以前开的局按原来的名额打完
export const OLD_CAPS = {
  stage: { slots: 4, elements: 6, specs: 1, actives: 1, fusions: 3 },
  endless: { slots: 8, elements: 8, specs: 2, actives: 1, fusions: 4 },
};

export const DRAFT_TOOLS = { refresh: 2, lock: 1, banish: 2, skipGold: 2, skipPaidMax: 10 };
