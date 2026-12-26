// 随机事件（ES-EVENT-01，设计指导 §11）：局内隔一段时间在玩家附近刷一个事件点，走进去触发，交互用升级界面那套卡片。
// 第一批两个：元素祭坛（共鸣点）、诅咒宝箱（遗物换诅咒）。变异泉水等 ES-EVO-01（普通技能形态）做了再加。
// 数值全是 Claude 的试验值（REVIEW），演出 / 美术等 Codex（现在是程序画的占位圈）。
export const ENCOUNTER = {
  firstAt: 75,           // 第一个事件点出现的局内秒数
  interval: [70, 110],   // 之后每隔多少秒（上一个消失或触发后才开始计）
  dist: [400, 700],      // 刷在离玩家多远
  radius: 70,            // 走进多近触发
  life: 60,              // 没去就消失
};

export const ENCOUNTERS = {
  altar: { name: '元素祭坛', color: 0x8fe6ff, icon: '坛', points: 2, heal: 0.3 }, // heal：走过去之前共鸣刚好全满了，又没有遗物可给 → 改成回血
  cursed: { name: '诅咒宝箱', color: 0xc792ff, icon: '咒' },
};

// 诅咒：本局一直生效。spawnMul 刷怪倍率 / maxHpMul 最大生命倍率 / cooldownMul 技能冷却倍率
export const CURSES = [
  { id: 'frail', name: '虚弱', desc: '本局最大生命 −15%', maxHpMul: 0.85 },
  { id: 'swarm', name: '招引', desc: '本局敌人数量 +20%', spawnMul: 1.2 },
  { id: 'dull', name: '迟钝', desc: '本局技能冷却 +10%', cooldownMul: 1.1 },
];
