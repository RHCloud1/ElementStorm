// 每日任务 + 成就（ES-QUEST-01，设计指导 §20 长期目标）：给每天进来玩一个小理由、给长线玩家一串看得见的目标。
//   规则是 Claude 定的试验版（REVIEW，数值等 Codex 改）：
//   - 第 1 关通关后开放；每天三件（轻松的 / 打怪的 / 搭配的各抽一件），按日期抽，同一天所有人一样，换一天重置；
//   - 每件给 DAILY_QUEST.gold 金币，三件都领完再给一枚元素核心。都是平常打就会顺手做完的，不逼人换打法；
//   - 成就只算一次，只给金币（不给晶核，D17）；进度大多直接看存档，老玩家打过的都算。
//   - 门槛按机器人整局数据定：一局（第 2～5 关）杀 4800～5500、精英 6～8、首领 2～3、反应 9000～22000、最高连杀 2300～3800，每件大约一局做完；
//   计数（Save.data.quests.n / life）由 systems/quests.js 的 QuestTracker 记：
//     time 战斗秒数、kills 击败、elites 精英、bosses 首领、clears 通关、fuse 融合、awake 觉醒、reacts 元素反应、streak 最高连杀（取最大，不累加）
export const DAILY_QUEST = {
  gold: 60,
  cores: 1, // 三件都领完：几枚元素核心
  // 三栏各抽一件：{ id, key 计数, need, text }
  pools: [
    [
      { id: 'clear', key: 'clears', need: 1, text: '通关任意一关' },
      { id: 'time', key: 'time', need: 600, text: '战斗满 10 分钟' },
      { id: 'awake', key: 'awake', need: 1, text: '觉醒 1 个技能' },
    ],
    [
      { id: 'kills', key: 'kills', need: 5000, text: '击败 5000 个敌人' },
      { id: 'elites', key: 'elites', need: 8, text: '击败 8 个精英' },
      { id: 'bosses', key: 'bosses', need: 2, text: '击败 2 个首领' },
    ],
    [
      { id: 'fuse', key: 'fuse', need: 2, text: '融合 2 次' },
      { id: 'reacts', key: 'reacts', need: 5000, text: '触发 5000 次元素反应' },
      { id: 'streak', key: 'streak', need: 1000, text: '一口气连杀 1000 个' },
    ],
  ],
};

// 取最大、不累加的计数
export const PEAKS = ['streak'];

// 成就：{ id, name, desc, need, gold, of(x) → 现在到多少 }。x 由 Quests.facts() 从存档里算好
export const ACHIEVEMENTS = [
  { id: 'clear1', name: '初出茅庐', desc: '通关第 1 关', need: 1, gold: 50, of: (x) => x.cleared },
  { id: 'clear4', name: '走到半途', desc: '通关第 4 关', need: 4, gold: 100, of: (x) => x.cleared },
  { id: 'clear7', name: '七境尽头', desc: '通关第 7 关', need: 7, gold: 200, of: (x) => x.cleared },
  { id: 'night', name: '噩梦来客', desc: '通关噩梦第 1 关', need: 1, gold: 200, of: (x) => x.nightmare },
  { id: 'star12', name: '摘星', desc: '累计 12 颗星', need: 12, gold: 100, of: (x) => x.stars },
  { id: 'star21', name: '满天星', desc: '累计 21 颗星', need: 21, gold: 200, of: (x) => x.stars },
  { id: 'kill1', name: '万敌', desc: '累计击败 10000 个敌人', need: 1e4, gold: 100, of: (x) => x.kills },
  { id: 'kill2', name: '十万敌', desc: '累计击败 100000 个敌人', need: 1e5, gold: 300, of: (x) => x.kills },
  { id: 'streak1', name: '停不下来', desc: '一口气连杀 2000 个', need: 2000, gold: 100, of: (x) => x.streak },
  { id: 'streak2', name: '割草机', desc: '一口气连杀 5000 个', need: 5000, gold: 200, of: (x) => x.streak },
  { id: 'boss50', name: '弑王者', desc: '累计击败 50 个首领', need: 50, gold: 200, of: (x) => x.bosses },
  { id: 'fuse5', name: '融合学徒', desc: '发现 5 种融合', need: 5, gold: 100, of: (x) => x.fusions },
  { id: 'fuse20', name: '融合大师', desc: '发现 20 种融合', need: 20, gold: 300, of: (x) => x.fusions },
  { id: 'awake9', name: '九重觉醒', desc: '发现 9 种觉醒', need: 9, gold: 200, of: (x) => x.awakens },
  { id: 'solo10', name: '风暴不停', desc: '无尽挑战坚持 10 分钟', need: 600, gold: 150, of: (x) => x.solo, time: true },
  { id: 'study10', name: '学有所成', desc: '任意一种元素研修到 10 级', need: 10, gold: 200, of: (x) => x.study },
  { id: 'rune5', name: '橙光', desc: '得到一枚橙色元素核心', need: 1, gold: 200, of: (x) => x.orange },
  { id: 'days7', name: '天天不落', desc: '7 天做完三件每日任务', need: 7, gold: 300, of: (x) => x.days },
];
