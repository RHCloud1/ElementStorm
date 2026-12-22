// 技能板外框颜色（T-099，指导书 §16.2）：框色 = 成长阶段，图标 = 元素，文字和角标 = 类别。
// 升级界面、技能摘要、战斗栏、暂停页共用。融合 / 专精优先于等级色，一律红；其他按 Lv1～5 白绿蓝紫橙。
// @module M07 @feature ES-FRAME-01 @owner Claude @status REVIEW
// @contract 只读状态、只管颜色；返回 null = 这张卡没有等级（觉醒、回复、遗物、词缀……），沿用原来的语义色
// @verify tools/test/skill-frame-shots.mjs
import { levelColor, FUSED_COLOR } from './game.js';

// 已学技能：当前等级
export const ownedFrame = (inst) => levelColor(inst.level, !!(inst.fusion || inst.spec));

// 候选卡：选了之后的等级（choice.level 本来就是目标等级）
export function choiceFrame(c) {
  if (c.pairs || c.kind === 'fusion' || c.kind === 'spec' || c.kind === 'triad') return FUSED_COLOR;
  if (c.kind === 'weapon' || c.kind === 'passive') return levelColor(c.level || 1, false);
  return null;
}
