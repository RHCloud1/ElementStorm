// 同元素共鸣（设计指导 v2 §4.3，ES-RES-01）：投入同一元素越多，共鸣阶数越高（1～6 阶），让纯元素流派有自己的收益。
// 这里是框架 + 试验值（REVIEW）。每阶的正式效果（火：灼烧时间 + / 灼烧传播 / 死亡爆炸 / 第 5 阶专属进化 / 第 6 阶终极形态……）
// 由负责人 / Codex 设计，写进 RES_TIERS[元素][阶-1].mods 即可，技能类用 this.mod(键) 读（优先级：融合 > 觉醒 > 共鸣 > 默认值）。
//
// 共鸣点来源（RES_POINTS）：
//   skill    每个带这个元素的技能 1 点（融合 / 合成技能两个元素各 1 点）
//   starter  起始技能的元素 2 点（代替 skill 的 1 点）
//   awaken   起始技能每次觉醒 +1（Codex 设计复核 docs/design-review-v2.md：免费首局要能算出点数从哪来）
//   以后：遗物、符文、元素祭坛（事件）在 extra 里加
// 阶数 = 满足的阈值个数（RES_THRESHOLDS）。
// 试验效果：每阶这个元素的技能伤害 +RES_DMG_PER_TIER（只是让框架看得出效果，正式效果设计好以后可以改成 0）。
export const RES_POINTS = { skill: 1, starter: 2, awaken: 1 };
export const RES_THRESHOLDS = [1, 2, 3, 4, 5, 6];
export const RES_DMG_PER_TIER = 0.03;

// RES_TIERS[元素] = 6 阶，每阶 { name, desc, mods }；没写的阶 = 只有试验伤害加成
export const RES_TIERS = {};

// 元素护体（ES-WARD-01，systems/ward.js；负责人 2026-12-25：「不能一个元素就挂机 最好是几个元素一起能挂机」）：
// 站定 still 秒后生效，一走动就没有。从第 from 种不同的元素开始一种一层，第 max 种封顶。
//   dr 每层少受多少伤害    regen 每层每秒回最大生命的多少。数值 REVIEW，量法 tools/test/balance-intel.mjs（@afk=0.75）
export const WARD = { still: 1, from: 3, max: 6, dr: 0.08, regen: 0.01 };

export const wardTier = (n) => Math.max(0, Math.min(n, WARD.max) - WARD.from + 1);
