// 全局天赋（设计指导 v2 §8 / 蓝图 8.2，ES-TALENT-01）：六条路线，有限点数，免费重置，开局前在主菜单配置。
// 永久数值加成控制上限（每条最多 MAX_RANK 级，每级小幅），避免难度只看刷了多久。
// 点数来源（试验值，REVIEW）：每个首通关卡 perClear 点 + 所有元素研究等级之和 × perResearchLv。
// 每条线 desc(r) 是给玩家看的文字（r = 当前级数）；效果在 systems/talents.js。
import { num } from '../core/num.js';

export const MAX_RANK = 5;
export const TALENT_POINTS = { perClear: 2, perResearchLv: 1 };

export const TALENT_LINES = [
  { id: 'power', name: '力量', desc: (r) => `所有伤害 +${r * 3}%`, per: 0.03 },
  { id: 'survival', name: '生存', desc: (r) => `最大生命 +${num(r * 10)}`, per: 10 },
  { id: 'arcane', name: '奥术', desc: (r) => `技能冷却 -${r * 2}%`, per: 0.02 },
  { id: 'element', name: '元素', desc: (r) => `增伤反应（融化 / 蒸发 / 传导 / 碎裂）伤害 +${r * 4}%`, per: 0.04 },
  { id: 'explore', name: '探索', desc: (r) => `经验拾取范围 +${r * 10}%`, per: 0.1 },
  // 命运：第 1～5 级依次给每局 +1 刷新 / +1 放逐 / +1 锁定 / +1 刷新 / +1 放逐
  { id: 'fate', name: '命运', desc: (r) => fateDesc(r), tools: ['refresh', 'banish', 'lock', 'refresh', 'banish'] },
];

const TOOL_NAME = { refresh: '刷新', banish: '放逐', lock: '锁定' };
function fateDesc(r) {
  const n = {};
  for (const t of TALENT_LINES.find((l) => l.id === 'fate').tools.slice(0, r)) n[t] = (n[t] || 0) + 1;
  const parts = Object.entries(n).map(([t, k]) => `${TOOL_NAME[t]} +${k}`);
  return parts.length ? `每局升级卡 ${parts.join('、')}` : '每局升级卡的刷新 / 锁定 / 放逐次数';
}

// 免费预设（ES-TALENT-02，试验玩法 sets；V3.1 第 8 章「避免一次加错永久落后」）：prefer 前两条先轮流加满，剩下的点按顺序铺开
export const TALENT_SETS = [
  { id: 'hit', name: '打得快', prefer: ['power', 'arcane', 'element', 'explore', 'survival', 'fate'] },
  { id: 'hold', name: '站得住', prefer: ['survival', 'power', 'explore', 'arcane', 'element', 'fate'] },
  { id: 'mix', name: '凑反应', prefer: ['element', 'fate', 'arcane', 'power', 'explore', 'survival'] },
];
export const OWN_SETS = 2; // 自己能存几套
