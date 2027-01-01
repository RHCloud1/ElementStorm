// 元素圣器（ES-REGALIA-01，Codex 大纲第 9 章，T-159 / T-160）：角色管被动，起手元素管第一项自动攻击，圣器管唯一的主动按钮，可以跨系搭配。
// 第一轮只有九件白色基础件。主动本身在 config/actives.js（MAIN_ACTIVES），这里只写是哪一件、什么时候用。
//   键 = 元素（稳定标识，存档里存的就是它）/ skill 主动取自哪个起手技能 / use 什么时候用
export const REGALIA = {
  light: { skill: 'laser', name: '破晓圣棱', use: '近处的怪从侧面围上来时，扫过一圈' },
  void: { skill: 'voidorb', name: '深渊之眼', use: '几路怪分头过来时，拉到一起' },
  fire: { skill: 'flame', name: '熔火之心', use: '被贴身围住时，反过来烧它们' },
  water: { skill: 'nova', name: '潮汐权杖', use: '推开前排，给自己留条路' },
  thunder: { skill: 'chain', name: '雷霆战锤', use: '子弹太密时，把怪麻住' },
  wind: { skill: 'tornado', name: '风神之翼', use: '连续推开身边的怪，冲出包围' },
  ice: { skill: 'orbit', name: '永冻之冠', use: '冻住全场，穿出危险的地方' },
  poison: { skill: 'trail', name: '腐蚀圣杯', use: '脚下铺毒，后面打得更疼' },
  earth: { skill: 'guard', name: '大地之盾', use: '先挨几下，再一次震开' },
};
export const REGALIA_IDS = Object.keys(REGALIA);

// 白色基础件的收益（首测值）：对应元素的伤害 +5%；起手和圣器同系时，按钮冷却再 -5%
export const REGALIA_BONUS = { dmg: 0.05, cd: 0.05 };

// 普通圣器的图（Codex tools/reliquary/base，T-162）：assets/regalia/<元素>.png，192 见方、透明，四边各留两成空。只在圣器页用到时才加载
export const regaliaArt = (el) => `regalia-${el}`;
