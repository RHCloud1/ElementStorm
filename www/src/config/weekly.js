// 每周风暴（ES-WEEK-01，V3.1 第 12 章「长期目标」）：一周一局固定的题，所有人关卡、起始元素、两条规则、随机种子都一样，只和自己比，也能把分享码发给好友比。
// 试验玩法 week。规则、成绩算法、称号名都是 Claude 定的试验值（REVIEW，等 Codex 改）。
//   公平：不带元素核心、天赋、研修，角色固定用漫游者 —— 比的是打法，不是养成
//   成绩：先比有没有通关，再比打死多少只，还一样比谁用时短；版本不同不比
export const WEEKLY = {
  stages: [2, 3, 4, 5],
  trials: ['storm', 'why'], // 大家都带这几样，和各人设置里开没开无关
  hero: 'wanderer',
  pals: 3,                  // 留几个好友的成绩
};

// 规则一：改打法的一条（下面抽一条）；规则二：从灾变里抽一条
//   wet 所有怪一直潮湿 / charge 风暴充能倍率 / elites 每次多来一只精英（不掉东西）/ relic 开局就带的遗物
export const WEEK_RULES = [
  { id: 'wet', name: '全城大雨', desc: '所有怪一直是湿的', wet: true },
  { id: 'gale', name: '风暴季', desc: '元素风暴充能快一倍', charge: 2 },
  { id: 'pack', name: '精英结伴', desc: '精英每次多来一只', elites: 1 },
  { id: 'feast', name: '暴食', desc: '能融合 3 组，不能觉醒', relic: 'feast' },
  { id: 'vow', name: '独行', desc: '能觉醒 4 个，只融合 1 组', relic: 'vow' },
];

// 通关过几周 → 称号（写在主界面角色名牌上面，在每周风暴里戴上）
export const WEEK_TITLES = [[1, '追风客'], [4, '乘风客'], [12, '御风客']];
