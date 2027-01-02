// 精英词缀（设计指导 v2 §10，ES-ELITE-01）：精英怪随机带词缀，名字头上显示（例如「迅捷 · 甲壳虫」），让每个精英打法不一样。
// 第 1～4 关每个精英 1 个词缀，第 5 关起和噩梦关 2 个（AFFIX_COUNT）。数值都是试验值（REVIEW）。效果代码在 systems/affixes.js。
export const ELITE_AFFIXES = {
  swift: { name: '迅捷', css: '#8ff0ff', desc: '移动更快', speedMul: 1.35 },
  armored: { name: '坚甲', css: '#e8d4a0', desc: '生命 +50%，更难击退', hpMul: 1.5, kbResist: 0.9 },
  regen: { name: '再生', css: '#7dff9a', desc: '2 秒没挨打就每秒回 3% 生命', delay: 2, pct: 0.03 },
  warded: { name: '元素护盾', css: '#c9a6ff', desc: '对一种随机元素只受 40% 伤害（名字后面标出元素）', mul: 0.4 },
  splitter: { name: '分裂', css: '#ffb36b', desc: '死后分裂成 3 只小怪', count: 3, hpPct: 0.15 },
  frenzy: { name: '狂乱', css: '#ff7b7b', desc: '半血以下移动 +40%、伤害 +30%', below: 0.5, speedMul: 1.4, dmgMul: 1.3 },
};

export const AFFIX_IDS = Object.keys(ELITE_AFFIXES);
// 不该凑在同一只身上的（噩梦「传承」、元素生态都用）：追得太快；伤害低的磨不死
export const AFFIX_CLASH = [['swift', 'frenzy'], ['armored', 'regen']];
export const affixClash = (id, own) => AFFIX_CLASH.some(([a, b]) => (id === a && own.includes(b)) || (id === b && own.includes(a)));

// 第 n 关的精英带几个词缀
export function affixCount(stageN) {
  return stageN >= 5 ? 2 : 1;
}

// 技能词缀（ES-AFFIX-01，设计指导 §5.4）：满级技能在升级卡里可以加一个词缀（每个技能一个，SKILL_AFFIX.perSkill）。
// 规则是 Claude 定的试验版（REVIEW，等 Codex 改数值 / 定演出）。为了九个技能都能吃，只改技能共用的三个属性
// （范围 areaMul / 伤害 damageMul / 冷却 cooldownMul，只对这一个技能生效）+ 命中计数，不用改每个技能的代码：
//   巨大化 areaMul；蓄能 damageMul + cooldownMul；回响 每命中 every 次追加一次 echoMul 伤害（不叠元素效果）；
//   复制 能多放一个的技能（countIds，且出卡时数量还没到上限）数量 +1，其余冷却 / 伤害间隔 ×copyCdMul；not：不出卡的技能。
//   暗球固定一个黑洞（Codex 12-21：保持单黑洞），走冷却，卡上写 descCdBy 里的说法
export const SKILL_AFFIX = { perSkill: 1, weight: 1.5 }; // weight：每个满级技能所有词缀卡加起来的抽卡权重（技能升级卡是 3）
export const SKILL_AFFIXES = {
  giant: { name: '巨大化', icon: '巨', css: '#ffd36b', desc: '范围 +15%，伤害 +10%', areaMul: 1.15, damageMul: 1.1 }, // 负责人 12-24：叠上范围后满级太大 1.3 → 1.15，补一点伤害
  charge: { name: '蓄能', icon: '蓄', css: '#ff9a6b', desc: '伤害 +45%，冷却 / 伤害间隔 +20%', damageMul: 1.45, cooldownMul: 1.2 },
  echo: { name: '回响', icon: '响', css: '#8fe6ff', desc: '每命中 3 次，追加一次 60% 伤害', every: 3, echoMul: 0.6 },
  copy: { name: '复制', icon: '复', css: '#c792ff', desc: '数量 +1', descCd: '冷却 / 伤害间隔 −20%', descCdBy: { voidorb: '黑洞消失后等待时间 −20%' }, countIds: ['orbit', 'tornado'], countAdd: 1, copyCdMul: 0.8, not: ['laser', 'vacuum'] },
};
