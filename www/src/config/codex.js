// 元素图鉴与发现（设计指导 v2 §8 / 蓝图 8.4，ES-CODEX-01）：第一次触发反应、合成融合、选到觉醒形态、遇到怪物、拿到遗物都会记进图鉴。
// 没发现的条目显示模糊提示（元素组合），名字用「？？？」。提示文字给玩家看；以后 Codex 可以给每个融合加诗意提示（PAIRS[i].hint）。
// 形态印记（设计指导第二部分 §4）：每条觉醒路线两枚——第一次选到它点亮「演示」，完成一次特点鲜明的挑战点亮「印记」。
// 挑战数值是试验值（REVIEW）；stat = 该技能实例上的计数字段（技能的 formStats 用的同一批计数）。
export const CODEX_CATS = [
  { id: 'reactions', name: '反应' },
  { id: 'fusions', name: '融合' },
  { id: 'routes', name: '觉醒' },
  { id: 'enemies', name: '怪物' },
  { id: 'relics', name: '遗物' },
];

// 反应的元素提示（没发现时显示）
export const REACTION_HINT = {
  melt: '火 + 冰', vaporize: '火 + 水', freeze: '冰 + 潮湿', conduct: '电 + 潮湿', overload: '火 + 电',
  toxic: '火 + 毒', shatter: '土 + 冻结', swirl: '风 + 任意状态', contagion: '毒 · 敌人死亡时',
};

// spec = 12-24 起对应的觉醒键（ES-MAIN-01）；没有的（留烬）只在更新前开的局里还能点亮，图鉴里不再列
export const FORM_MARKS = {
  'fire.defense': { name: '越线爆燃', desc: '一局里回燃 8 次', weapon: 'flame', stat: 'emberBlasts', need: 8 },
  'earth.offense': { name: '末峰断岳', desc: '用岩峰重击击杀一只精英', weapon: 'guard', spec: 'guard.b', stat: 'peakEliteKills', need: 1 },
  'thunder.defense': { name: '储能连放', desc: '一局里储能放电 10 次', weapon: 'chain', spec: 'chain.b', stat: 'chargeUsed', need: 10 },
};
