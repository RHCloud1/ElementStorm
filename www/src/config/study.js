// 元素研修（Codex D16 docs/design-review-modes.md §4，首测值）：花现有金币，九种元素分别强化，最高 5 阶，每阶该元素技能基础伤害 +2%（封顶 +10%）。
// 成本逐阶 100 / 200 / 350 / 550 / 800（单元素 2000，九元素 18000）。不花研究经验；不另设九种货币。
// 伤害口径：在单个伤害来源上应用一次；融合技能取两个元素研修百分比的平均（例如火 +10%、风 +4% → 火焰旋风 +7%）。
// T-015（Codex D18 §5 docs/design-review-endless.md，首测值）突破：每元素独立进度，三种材料全元素通用（只从无尽时长产出，T-014）。
//   Lv5 突破 精华 30 → 开 Lv6～10：每级 250 金币 + 精华 10，伤害每级再 +1%（累计封顶 +15%）
//   Lv10 突破 结晶 3 → 开一项元素特性 + Lv11～15：每级 300 金币 + 结晶 1，只强化这项特性，不再加通用伤害。首测只开火（灼烧持续每级 +2%），
//     其余元素特性没验证 → 突破按钮禁用，不扣材料
//   D19（Codex docs/design-review-d19.md §B，首测值）：每组验证后才加进 STUDY_TRAITS（没加的照旧禁用、不收费）
//     T-043 水 基础潮湿维持 / 冰 寒冷层保留时间，每级 +2%（systems/status.js wet 默认时长、chill 的 chillTime）
//     T-044 电 相邻目标跳跃距离每级 +1.5%（连锁闪电 bounceRange、元素电弧 range 各一次；首跳 / 跳数 / 天雷不变）
//           风 主旋风有效半径每级 +1%（画面和判定同一个半径；子旋风、击退、移动、扩散次数不变）—— 倍率在 systems/traits.js arcMul / galeMul
//     T-045 土 土特性眩晕的基础时长每级 +1%（0.5 → 0.525，再乘技能等级加成、距离、韧性；其他技能自带的眩晕不变）—— traits.js quakeMul
//           毒 基础中毒持续每级 +2%（4 → 4.4；毒沼额外延时另加，层数上限 / 毒潭寿命 / 锈蚀 / 百分比不变）—— status.js poisonMul
//     T-046 光 激光第一道主光束直击精英 / 首领的伤害每级 +1%（精英又是首领也只乘一次；穿透、分裂束、溅射、真空射线不吃）—— traits.js lumenMul
//           暗 黑洞对普通地面小怪（非精英、非首领、非飞行）的牵引速度每级 +1.5%（视界范围、锁定、精英 / 首领、百分比伤害不变）—— traits.js voidMul
//           T-062 / T-070：飞行怪按 config/enemies.js 的 flying 标记（蝙蝠、雷灵、小眼魔，召唤出来的也一样）；飞行怪保留原基础吸力
// 负责人 12-24：Lv6～15 每级改用这个元素自己的碎片（主线地图掉，config/farm.js），不再用精华 / 结晶；三次突破照旧用无尽的三种材料。
//   Lv15 最终突破 风暴之心 3：只解锁该元素专属演出；演出还没做 → 禁用，不扣材料
// 存档：study[el] = 等级 0～15（旧档 0～5 照旧），studyBreak[el] = 已完成的突破数 0～3。
import { STATUS, TRAITS } from './elements.js';

export const STUDY = { maxTier: 5, perTier: 0.02, costs: [100, 200, 350, 550, 800] };
export const STUDY_ELEMENTS = ['fire', 'water', 'ice', 'thunder', 'wind', 'earth', 'poison', 'light', 'void'];
export const STUDY_MAX = 15;
export const BREAKS = [
  { at: 5, cost: { essence: 30 }, name: '第一次突破', opens: '开放 Lv6～10（伤害每级再 +1%）' },
  { at: 10, cost: { crystal: 3 }, name: '第二次突破', opens: '开放元素特性和 Lv11～15', trait: true },
  { at: 15, cost: { heart: 3 }, name: '最终突破', opens: '解锁该元素专属演出', final: true, ready: false }, // 演出做好后 ready: true
];
export const TIER2 = { from: 6, to: 10, gold: 250, shard: [60, 75, 90, 105, 120], per: 0.01, cap: 0.15 };
export const TIER3 = { from: 11, to: 15, gold: 300, shard: [140, 160, 180, 200, 220] };
// Lv11～15 强化的元素特性（每级）；没有的元素第二次突破禁用。base：有基础秒数的（测试对照用）；研修页一律写百分比；
// 名字带上生效条件（光只对精英 / 首领的主光束直击、暗只对普通小怪），不能读成全伤害
export const STUDY_TRAITS = {
  fire: { name: '灼烧持续', per: 0.02, base: () => TRAITS.fire.burnTime, desc: (n) => `灼烧持续时间 +${Math.round(n * 2)}%` },
  water: { name: '基础潮湿', per: 0.02, base: () => STATUS.wetTime, desc: (n) => `基础潮湿时间 +${Math.round(n * 2)}%` },
  ice: { name: '寒冷保留', per: 0.02, base: () => STATUS.chillTime, desc: (n) => `寒冷层保留时间 +${Math.round(n * 2)}%` },
  thunder: { name: '跳跃距离', per: 0.015, desc: (n) => `相邻目标跳跃距离 +${Math.round(n * 1.5)}%` },
  wind: { name: '主旋风半径', per: 0.01, desc: (n) => `主旋风半径 +${n}%（风系主体的融合同样只加一次）` },
  earth: { name: '土眩晕基础', per: 0.01, base: () => TRAITS.earth.time, desc: (n) => `土特性基础眩晕 +${n}%` },
  poison: { name: '基础中毒', per: 0.02, base: () => TRAITS.poison.time, desc: (n) => `基础中毒持续 +${Math.round(n * 2)}%` },
  light: { name: '主束直击精英 / 首领', per: 0.01, desc: (n) => `主光束直击精英 / 首领伤害 +${n}%` },
  void: { name: '黑洞牵引地面小怪', per: 0.015, desc: (n) => `黑洞牵引普通地面小怪 +${Math.round(n * 1.5)}%（飞行怪、精英、首领不加）` },
};

// 每周风暴（ES-WEEK-01）大家一样：这一局里研修都按 0 级算。GameScene 开局打开、离开时关掉
let fair = false;
export function studyFair(on) { fair = !!on; }

export function studyLevel(save, el) {
  if (fair) return 0;
  const s = save && save.data && save.data.study;
  return Math.max(0, Math.min(STUDY_MAX, (s && s[el]) || 0));
}
export function studyBreaks(save, el) {
  const b = save && save.data && save.data.studyBreak;
  return Math.max(0, Math.min(BREAKS.length, (b && b[el]) || 0));
}
// 旧名：基础五阶（0～5）
export function studyTier(save, el) {
  return Math.min(STUDY.maxTier, studyLevel(save, el));
}

// 单元素伤害加成：Lv1～5 每级 2%，Lv6～10 每级 1%，封顶 15%；Lv11 起不再加伤害
export function studyElBonus(lv) {
  const base = Math.min(STUDY.maxTier, lv) * STUDY.perTier;
  const extra = Math.max(0, Math.min(TIER2.to, lv) - STUDY.maxTier) * TIER2.per;
  return Math.min(TIER2.cap, base + extra);
}

export function studyBonus(save, els) {
  if (!els || !els.length) return 0;
  let sum = 0;
  for (const el of els) sum += studyElBonus(studyLevel(save, el));
  return sum / els.length;
}

// 特性倍数（Lv11～15）：例如火 Lv13 → 灼烧持续 ×1.06
export function studyTraitMul(save, el) {
  const t = STUDY_TRAITS[el];
  if (!t) return 1;
  return 1 + Math.max(0, studyLevel(save, el) - TIER2.to) * t.per;
}

/**
 * 下一步做什么：{ kind: 'tier' | 'break' | 'max', level, cost: { gold?, shard?（这个元素的碎片）, essence?, crystal?, heart? }, enabled, reason, label, effect }
 * enabled = false 时不能花（未开放 / 演出未就绪）；够不够钱另算（canAfford）。
 */
export function studyNext(save, el) {
  const lv = studyLevel(save, el);
  const br = studyBreaks(save, el);
  const trait = STUDY_TRAITS[el];
  if (lv < STUDY.maxTier) return { kind: 'tier', level: lv + 1, cost: { gold: STUDY.costs[lv] }, enabled: true, label: `Lv${lv + 1}`, effect: `伤害 +${Math.round(studyElBonus(lv + 1) * 100)}%` };
  const b = BREAKS.find((x) => x.at === lv);
  if (b && br < BREAKS.indexOf(b) + 1) {
    let enabled = true, reason = null;
    if (b.trait && !trait) { enabled = false; reason = '这个元素的特性还在验证，暂未开放'; }
    if (b.final && !b.ready) { enabled = false; reason = '专属演出还没做好，暂不开放'; }
    return { kind: 'break', level: lv, cost: { ...b.cost }, enabled, reason, label: b.name, effect: b.opens + (b.trait && trait ? `：${trait.name}` : '') };
  }
  if (lv < TIER2.to) return { kind: 'tier', level: lv + 1, cost: { gold: TIER2.gold, shard: TIER2.shard[lv + 1 - TIER2.from] }, enabled: true, label: `Lv${lv + 1}`, effect: `伤害 +${Math.round(studyElBonus(lv + 1) * 100)}%` };
  if (lv < TIER3.to) return { kind: 'tier', level: lv + 1, cost: { gold: TIER3.gold, shard: TIER3.shard[lv + 1 - TIER3.from] }, enabled: !!trait, reason: trait ? null : '特性未开放', label: `Lv${lv + 1}`, effect: trait ? trait.desc(lv + 1 - TIER2.to) : '' };
  return { kind: 'max', level: lv, cost: {}, enabled: false, label: '已满', effect: '' };
}

// 特性在某个研修等级的值（研修页显示）：整数百分比
export function studyTraitText(el, lv) {
  const t = STUDY_TRAITS[el];
  if (!t) return '';
  const m = 1 + Math.max(0, lv - TIER2.to) * t.per;
  return `+${Math.round((m - 1) * 100)}%`; // 12-24 负责人：不要小数（以前有基础秒数的写「3.06 秒」）
}

// 研修页详情（T-047）：下一步的前后值。升级到 Lv10 以内 = 伤害；Lv11～15 = 特性；突破 = 开放内容
export function studyPreview(save, el) {
  const lv = studyLevel(save, el);
  const step = studyNext(save, el);
  const t = STUDY_TRAITS[el];
  const pct = (x) => `+${Math.round(x * 100)}%`;
  const lines = [];
  if (step.kind === 'tier' && step.level <= TIER2.to) lines.push({ name: '伤害', before: pct(studyElBonus(lv)), after: pct(studyElBonus(step.level)) });
  else if (step.kind === 'tier' && t) lines.push({ name: t.name, before: studyTraitText(el, lv), after: studyTraitText(el, step.level) });
  else if (step.kind === 'break') lines.push({ name: step.label, before: '', after: step.effect });
  return { step, lines };
}
