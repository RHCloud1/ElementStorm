// 噩梦第三层（V3.1 第 13 章「开局从几条明确的负面规则中自选两条」；试验玩法 night，系统 systems/nightmare.js）。
// 噩梦 3 起每次开局先挑两条；冲突的（两种都管「该站哪儿」、灾变已经断了回血）不让一起选。奖励只有称号，不多给东西。数值 REVIEW。
export const NIGHT = { loop: 3, picks: 2 }; // 从噩梦几开始、挑几条

// no 和哪一条不能一起选；noHeal 灾变选了「断愈」时不能选
export const NIGHT_RULES = [
  { id: 'drift', name: '安全区迁移', desc: '地上一圈安全区慢慢挪，出圈太久会掉血', no: 'burst' },
  { id: 'heir', name: '精英传承', desc: '每只精英多带上一只精英的一条词缀' },
  { id: 'dry', name: '药石稀缺', desc: '所有回血只剩四成', noHeal: true },
  { id: 'burst', name: '精英遗爆', desc: '精英倒下的地方过一会儿炸开，看到红圈就走', no: 'drift' },
  { id: 'rush', name: '首领早到', desc: '首领提前五分之一到场' },
];

// 安全区：from 第几秒出现 / R 半径 / speed 挪多快 / leg 每次挪多远 / rest 到了停几秒 / grace 出圈几秒后开始掉血 / pct 每秒掉最大生命几成
export const DRIFT = { from: 30, R: 440, speed: 42, leg: [420, 760], rest: 6, grace: 3, pct: 0.03 };
export const DRY = 0.4;                                       // 回血剩几成
export const BURST = { warn: 1.3, radius: 130, damage: 24 };  // 精英倒下后的爆炸
export const RUSH = 0.8;                                      // 首领到场时间乘几
// 传来的词缀不和这些凑一起（V3.1 第 11 章：快上加快躲不开，硬上加回血打不死）
export const HEIR_CLASH = [['swift', 'frenzy'], ['armored', 'regen']];

// 称号：通关噩梦 3 以上一次 / 五条规则都带着通关过
export const NIGHT_TITLES = ['守夜人', '破晓者'];
