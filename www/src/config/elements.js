// 元素：颜色、元素特性（TRAITS）、元素状态（STATUS）与元素反应（REACTIONS）的数值。
// 每个元素技能命中必定附带本元素（融合后改为融合元素），见 systems/traits.js。

import { HEX, CSS } from './palette.js';

// color 主色（光晕/拖尾），core 核心高光（弹体中心/火花），text 伤害数字颜色
export const ELEMENTS = {
  fire:    { name: '火', color: HEX.fire,    core: HEX.fireCore,    css: CSS.fire,    text: '#ffb38a', scorch: 0x2a0d06 },
  water:   { name: '水', color: HEX.water,   core: HEX.waterCore,   css: CSS.water,   text: '#bfe6ff' },
  wind:    { name: '风', color: HEX.wind,    core: HEX.windCore,    css: CSS.wind,    text: '#c8ffe8' },
  thunder: { name: '电', color: HEX.thunder, core: HEX.thunderCore, css: CSS.thunder, text: '#d6d0ff' },
  ice:     { name: '冰', color: HEX.ice,     core: HEX.iceCore,     css: CSS.ice,     text: '#e6f7ff' },
  poison:  { name: '毒', color: HEX.poison,  core: HEX.poisonCore,  css: CSS.poison,  text: '#c8ec78', dark: HEX.poisonDark },
  earth:   { name: '土', color: HEX.earth,   core: HEX.earthCore,   css: CSS.earth,   text: '#f0d29a', dark: HEX.earthDark },
};

// 主武器的"元素"（不参与反应）：光 = 激光，黄色；暗 = 虚空，深紫 + 品红边
export const LIGHT = { name: '光', color: HEX.light, core: HEX.lightCore, css: CSS.light, text: '#fff1a0' };
export const VOID = { name: '暗', color: HEX.voidEl, core: HEX.voidRim, css: CSS.voidEl, text: '#e2b4ff', dark: 0x0b0216 };
export const MAIN_ELEMENTS = { light: LIGHT, void: VOID };

// 哪两种元素能触发哪种反应（升级卡片上提示"可触发 XX"用）。风可以把任何元素状态"扩散"给周围敌人。
const REACTION_PAIRS = [
  ['fire', 'ice', 'melt'],
  ['fire', 'water', 'vaporize'],
  ['ice', 'water', 'freeze'],
  ['thunder', 'water', 'conduct'],
  ['fire', 'thunder', 'overload'],
  ['fire', 'poison', 'toxic'],
  ['earth', 'ice', 'shatter'],
];

/**
 * 反应提示与实际结算一致（设计指导 §4：检查 reactionsBetween 的风系提示，特别是光风、暗风）。
 * @module M01
 * @feature ES-REACT-01.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只提示真的能触发的反应：风只和火 / 毒 / 水提示扩散
 * @depends M04/reactions SPREADABLE
 * @verify tools/test/check-ledger.mjs（hints）
 * @evidence pending
 * @completed pending
 */
// 设计指导 §4（ES-REACT-01）：提示要和实际结算一致——风的扩散只能扩散灼烧 / 中毒 / 潮湿（systems/reactions.js SPREADABLE），
// 所以只有另一方是火 / 毒 / 水时才提示"扩散"（光 / 暗 / 电 / 冰 / 土不挂可扩散的状态）
const SWIRL_WITH = new Set(['fire', 'poison', 'water']);
export function reactionsBetween(a, b) {
  if (a === b) return [];
  if (a === 'wind' || b === 'wind') return SWIRL_WITH.has(a === 'wind' ? b : a) ? ['swirl'] : [];
  return REACTION_PAIRS.filter(([x, y]) => (x === a && y === b) || (x === b && y === a)).map((p) => p[2]);
}

// 各元素特性（trait）的数值：元素技能命中必定附带本元素特性，lv 为技能等级（融合按 Lv5 算）
export const TRAITS = {
  fire:    { name: '灼烧', burnRatio: 0.25, burnPerLevel: 0.05, burnTime: 3, maxStacks: 5 },  // 每层 dps = 命中伤害 × (ratio + 每级加成)
  ice:     { name: '冰冻', stacks: 1 },                                   // 叠寒冷，3 层冻结（STATUS）
  thunder: { name: '连锁', targets: 2, mul: 0.5, range: 170 },            // 电弧跳到附近敌人（连锁闪电自己弹跳，不再额外放电弧）
  water:   { name: '潮湿', knockbackMul: 1.2 },                           // 潮湿 + 击退加强
  wind:    { name: '扩散', knockbackMul: 1.5 },                           // 击退加强；扩散反应见 reactions.js
  poison:  { name: '中毒', ratio: 0.08, perLevel: 0.02, time: 4, maxStacks: 10, vuln: 0.02,  // 每层 dps = 命中伤害 × (ratio + 每级)；每层易伤 +2%（最多 +20%）
             spreadRadius: 140, spreadMax: 4 },                                   // 传染：中毒的敌人死亡时，毒传给周围最多 4 只（带一半层数）
  earth:   { name: '眩晕', time: 0.5, perLevel: 0.08, knockbackMul: 2.0 },  // 眩晕 + 强击退（用户：土给个击退）
};

// 电系优先锁定潮湿的敌人（用户）：挑目标时潮湿敌人的距离按这个比例算（越小越优先）
export const WET_PRIORITY = 0.33;

export const BURN_TICK = 0.5; // 灼烧每隔多少秒结算一次

// 元素状态：被对应元素命中后挂在敌人身上（风没有状态，负责把别的状态扩散出去）
export const STATUS = {
  wetTime: 4,          // 潮湿（水）持续秒数
  chillTime: 3,        // 寒冷（冰）持续秒数，每次命中刷新
  chillSlow: 0.3,      // 寒冷减速 30%
  chillMaxStacks: 3,   // 叠满 3 层 → 冻结
  freezeTime: 1.5,     // 叠层冻结的时长
  shockTime: 2,        // 感电（电）持续秒数
  poisonTick: 0.5,     // 中毒结算间隔
  blindSpeed: 0.55,    // 致盲（沙尘暴）：看不见主角，朝随机方向乱走的速度倍数
  blindVuln: 0.15,     // 致盲易伤：看不见、防不住，受到的伤害 +15%
  // T-082 普通冰脱围（REVIEW，Codex 复核）：refreezeGap 解冻后多少秒内不能再冻（主动冰不受限）；freezePush 冻结瞬间朝远离主角方向的推力。
  // check-breakout 15 秒对照（满级冰）：原版 移动损血 76 / 原地 216 / 冻结覆盖 64%；间隔 0.8：56 / 292 / 38%；外推 160：56 / 252 / 48% → 选外推
  refreezeGap: 0,
  freezePush: 160,
};

// 元素累积（用户：每种元素加一个累计值，满了触发效果；冰的已经有了 = 寒冷叠 3 层冻结，所以冰不在这里）。
// 带元素的技能直接命中时给敌人对应元素的累积条加值（持续伤害 / 反应连带伤害不加）：
//   每次加 = 命中伤害 / 敌人最大生命 × hpScale，限制在 minGain～maxGain，精英 × eliteMul、Boss × bossMul；满 max 触发，
//   触发后 cooldown 秒内这一元素不再累积；decayDelay 秒没被这个元素打到开始以 decayRate/秒 回落。
// 控制类效果被 Boss 免疫时换成 bossAlt（Boss 也有收益）。
// 用户第二次：爆燃不炸自己；风的落地伤害不要；水还是"容易被电" + 小减速；土的眩晕和冻结太像 → 改成崩裂（爆发伤害 + 把周围震开）；
// 破甲和易碎都是增伤太像 → 去掉破甲（土对 Boss 也是崩裂），风对 Boss 改成打断技能（失衡），只有电的易碎是全伤害增伤，水的浸透只增电伤。
export const BUILDUP = {
  max: 100, hpScale: 200, minGain: 6, maxGain: 25, eliteMul: 0.6, bossMul: 0.4,
  cooldown: 2, decayDelay: 3, decayRate: 20,
  poison:  { name: '毒发', burst: 0.8, pct: 0.04, bossPct: 0.012 },   // 一次性结算剩余毒伤 × burst + 最大生命 pct
  thunder: { name: '易碎', vuln: 0.25, time: 4, bossTime: 2.5 },      // 短时间受到的所有伤害 +25%
  fire:    { name: '爆燃', radius: 90, dpsMul: 1.5, pct: 0.04, bossPct: 0.012, max: 8, gainMul: 2 }, // 炸开：周围的敌人受伤并被点燃（不炸自己）；火的主要效果（用户：火就是爆炸）→ 累积速度 ×2
  water:   { name: '浸透', wet: 6, slow: 0.25, time: 3, thunderVuln: 0.3 },               // 长时间潮湿 + 小减速，期间受到的电伤害 +30%
  wind:    { name: '卷起', time: 0.9, bossAlt: { name: '失衡', delay: 2 } },              // 卷上天（浮空，不再有落地伤害）；Boss：技能全部推迟 2 秒
  earth:   { name: '崩裂', pct: 0.06, bossPct: 0.02, radius: 80, push: 300 },             // 脚下岩刺崩裂：最大生命 6% 伤害，周围敌人被震开（12-13：范围 100 → 80，越近震得越远）
};

// 元素反应：敌人带状态时被另一元素命中触发（规则见 systems/reactions.js）
export const REACTIONS = {
  melt:      { name: '融化', css: CSS.fireCore,    mul: 2 },                          // 火 ↔ 冰
  vaporize:  { name: '蒸发', css: CSS.waterCore,   mul: 1.5 },                        // 火 ↔ 水
  freeze:    { name: '冻结', css: CSS.ice,         time: 2 },                         // 冰 → 潮湿
  conduct:   { name: '传导', css: CSS.thunderCore, mul: 1.6, radius: 360, max: 10, spread: 0.6, gap: 0.3 },
  // 电 → 潮湿：目标电伤害 ×1.6，并且电到附近所有潮湿的敌人（每只 = 本次伤害 × 0.6 × 1.6，同一只 0.3 秒内只吃一次）；潮湿不消耗
  overload:  { name: '超载', css: CSS.fire,        radius: 90, mul: 0.8, knockback: 120 }, // 火 ↔ 电（负责人 12-24：推得太远，280 → 120 ≈ 16 像素）
  toxic:     { name: '毒爆', css: CSS.poisonCore,  radius: 110, mul: 0.7, perStack: 0.12, knockback: 60 }, // 火 ↔ 毒：引爆毒素，层数越多越痛（击退 120 → 60 ≈ 8 像素，同时好几个不叠加）
  shatter:   { name: '碎裂', css: CSS.earthCore,   mul: 2.5 },                         // 土 → 冻结：一击敲碎冰雕
  swirl:     { name: '扩散', css: CSS.windCore,    radius: 200, mul: 0.5, max: 8 },   // 风 → 任意状态：把状态扩散给周围（中间改名过"传染"，用户要求改回扩散，传染给毒）
  contagion: { name: '传染', css: CSS.poisonCore },                                   // 毒：中毒的敌人死亡时毒传给周围
};

// 火 × 毒怎么配合（ES-CATA-01，试，REVIEW）。负责人 12-24：「火和酸的配合效果其实就是加快反应速度 表现上来说还是增伤」。
//   burst = 毒爆（现行）：引爆毒素，炸周围    cata = 催化（试）：不炸、不清层，着火的怪毒发作快 speed 倍、每次多叠 layers 层
// 正式打用 rule 这一种；训练场的技能面板里能换着比，退出就换回来
export const FIRE_POISON = { rule: 'burst', name: '催化', css: CSS.poisonCore, speed: 2, layers: 1 };

// 材质（设计指导 D13 + Codex 评审 docs/design-review-d12-d14.md，负责人 2026-12-15 同意试做；ES-ACID-01）：
// 元素仍叫「毒」（内部 poison 不变），伤害性质叫「酸性」，可叠状态叫「腐蚀」（原中毒层数，每层易伤 2% 照旧）。
// 怪物配置 material: 'metal' → 按下表取材质默认倍率；怪物自己的 elementMul 有同元素的值时优先用自己的（不重复相乘）；Boss 仍有 0.5 下限。
// 锈蚀：金属怪腐蚀叠到 rustStacks 层进入锈蚀 rustTime 秒，期间只去掉材质自带的抗电（电倍率回到 1），持续命中只刷新，不额外增伤。
// 首测值（Codex）：酸 ×1.30、电 ×0.75，3 层、3 秒。
export const MATERIALS = {
  metal: { name: '金属', mul: { poison: 1.3, thunder: 0.75 }, rustStacks: 3, rustTime: 3 },
};
// 金属怪混入波次（首测值，等 Codex 按 0% / 20% / 40% 对照调）：fromStage 起每次刷普通怪有 share 的概率换成铆甲爬虫；精英有 eliteChance 换成铁甲重卫
export const METAL = { fromStage: 2, share: 0.15, unit: 'riveter', elite: 'ironclad', eliteChance: 0.3 };
