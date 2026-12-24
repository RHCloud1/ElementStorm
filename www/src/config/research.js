// 元素研究院（设计指导 v2 §8 / 蓝图 8.1，ES-LAB-01）：每个元素一个研究等级，经验 = 每局这个元素造成的有效伤害（战斗记账按元素汇总）。
// 等级解锁新玩法而不是纯数值：第一批是把五条框架觉醒路线（冰攻 / 水攻 / 风守 / 毒守 / 暗守）在研究到 Lv3 后放进正式卡池。
// 12-24（ES-MAIN-01）：觉醒合成一次、两种开局就都能选，这五条解锁没用了 → old: true 不再显示，只给更新前开的局用。新的解锁内容待定。
// 以后：新融合（PAIRS.reserved）、元素专属遗物、元素试炼……都往 RESEARCH_UNLOCKS 里加。
// 阈值和解锁等级都是试验值（REVIEW）。
export const RESEARCH_ELEMENTS = ['fire', 'water', 'wind', 'thunder', 'ice', 'poison', 'earth', 'light', 'void'];

// 累计经验阈值：达到 RESEARCH_XP[i] 即 Lv i+1（最高 Lv10）
export const RESEARCH_XP = [20000, 60000, 150000, 320000, 600000, 1000000, 1600000, 2400000, 3500000, 5000000];

// 元素 -> [{ lv, route?, text }]
export const RESEARCH_UNLOCKS = {
  ice: [{ lv: 3, old: true, route: 'ice.offense', text: '觉醒形态 冰 · 攻势（主动「寒潮封界」）' }],
  water: [{ lv: 3, old: true, route: 'water.offense', text: '觉醒形态 水 · 攻势' }],
  wind: [{ lv: 3, old: true, route: 'wind.defense', text: '觉醒形态 风 · 守势（主动「破阵风暴」）' }],
  poison: [{ lv: 3, old: true, route: 'poison.defense', text: '觉醒形态 毒 · 守势' }],
  void: [{ lv: 3, old: true, route: 'void.defense', text: '觉醒形态 暗 · 守势' }],
};
