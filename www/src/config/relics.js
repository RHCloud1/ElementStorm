// 遗物（设计指导 v2 §7.3，ES-RELIC-01）：改变规则的被动，精英宝箱三选一获得，最多 RELIC_SLOTS 件。
// 第一批 6 个取自蓝图（docs/BLUEPRINT_v1.md 遗物表），全部能用 Demo 现有数据实现。
// 数值都是试验值（REVIEW），由负责人 / Codex 定；效果代码在 systems/relics.js，这里只放名字、说明和参数。
// desc 是游戏内卡片文字，写给玩家看；改参数时同步改 desc。
import { HEX } from './palette.js';

export const RELIC_SLOTS = 3;

export const RELICS = {
  glass: {
    name: '玻璃之心', color: HEX.hp,
    desc: '最大生命 -40%，所有伤害 +30%',
    hpMul: 0.6, dmgAdd: 0.3,
  },
  perpetual: {
    name: '永动核心', color: HEX.thunder,
    desc: '每 10 次元素反应，技能冷却一共缩短 3 秒（每次随机分给一个技能，每秒最多算 5 次）',
    haste: 0.3, gap: 0.2,
  },
  still: {
    name: '静止之眼', color: HEX.ice,
    desc: '站着不动时技能范围逐渐提高，2 秒内最多 +15%；一移动就清零',
    max: 0.15, ramp: 2, step: 0.03, // 12-24 技能大小重排：和「法术范围」一起减小（0.25 → 0.15）
  },
  runner: {
    name: '狂奔者之靴', color: HEX.wind,
    desc: '移动速度加成的一半转化为技能冷却缩减（最多 -30%）',
    ratio: 0.5, cap: 0.3,
  },
  crown: {
    name: '孤独王冠', color: 0xffd166,
    desc: '每个空着的技能名额，所有伤害 +8%',
    per: 0.08,
  },
  prism: {
    name: '元素棱镜', color: HEX.water,
    desc: '每 10 秒里有 4 秒，技能命中额外附带一种随机元素的状态（能触发反应）',
    period: 10, on: 4,
  },
  // 改名额的两件（T-121，试验玩法 vows）：只在闯关出、互斥；现在的构筑还凑得齐才出（systems/plan.js）。接着打无尽按无尽的名额
  feast: {
    name: '暴食之口', color: HEX.voidEl, trial: 'vows',
    desc: '这一关能融合 3 组，但不能觉醒',
    caps: { fusions: 3, specs: 0 },
  },
  vow: {
    name: '独行誓约', color: HEX.earth, trial: 'vows',
    desc: '这一关能觉醒 4 个，多一个技能格，但只能融合 1 组',
    caps: { fusions: 1, specs: 4, slots: 5 }, // 多一格：主角被融合用掉时成品要占一格，再放四个觉醒正好 5 格，不多这一格凑不齐
  },
};
