// 精英词缀（设计指导 v2 §10，ES-ELITE-01）：精英怪随机带词缀，名字头上显示（例如「迅捷 · 甲壳虫」），让每个精英打法不一样。
// 第 1～4 关每个精英 1 个词缀，第 5 关起和噩梦关 2 个（AFFIX_COUNT）。数值都是试验值（REVIEW）。效果代码在 systems/affixes.js。
export const ELITE_AFFIXES = {
  swift: { name: '迅捷', css: '#8ff0ff', desc: '移动更快', speedMul: 1.35 },
  armored: { name: '坚甲', css: '#e8d4a0', desc: '生命 ×1.5，更难击退', hpMul: 1.5, kbResist: 0.9 },
  regen: { name: '再生', css: '#7dff9a', desc: '2 秒没挨打就每秒回 3% 生命', delay: 2, pct: 0.03 },
  warded: { name: '元素护盾', css: '#c9a6ff', desc: '对一种随机元素只受 40% 伤害（名字后面标出元素）', mul: 0.4 },
  splitter: { name: '分裂', css: '#ffb36b', desc: '死后分裂成 3 只小怪', count: 3, hpPct: 0.15 },
  frenzy: { name: '狂乱', css: '#ff7b7b', desc: '半血以下移动 ×1.4、伤害 ×1.3', below: 0.5, speedMul: 1.4, dmgMul: 1.3 },
};

export const AFFIX_IDS = Object.keys(ELITE_AFFIXES);

// 第 n 关的精英带几个词缀
export function affixCount(stageN) {
  return stageN >= 5 ? 2 : 1;
}
