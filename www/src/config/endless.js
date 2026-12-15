// 无尽模式（设计指导 v2 D3，ES-MODE-01）：通关后在结算页选「无尽模式」继续打，坚持越久奖励越多。
// 一局正常流程不超过 15 分钟（各关关底 Boss 在 6～10 分钟出现）；无尽是可选的延长。
// 数值都是试验值（REVIEW）。
export const ENDLESS = {
  firstBoss: 60,     // 进入无尽后多少秒来第一个 Boss
  bossEvery: 120,    // 之后每隔多少秒来一个（本关的 Boss 轮流，打死不会结束这一局）
  rewardEvery: 60,   // 每坚持多少秒给一次奖励
  goldBase: 20,      // 第 1 次奖励的金币
  goldGrow: 5,       // 之后每次多给的金币（第 k 次 = min(goldCap, goldBase + goldGrow × (k-1))）；D17 首测，旧 10 不封顶
  goldCap: 40,
  chest: true,       // 每次奖励掉一个宝箱（遗物没满 = 遗物三选一，满了 = 免费升级）
};

// T-014 无尽时长奖励（Codex D18 §4，docs/design-review-endless.md；首测值，未经实战平衡）。
// 时间都按「无尽有效战斗秒数」算（独立无尽从 0、通关续战从进入无尽算，暂停 / 选卡 / 教学 / 后台不计）。
// 定时金币和材料达标时记进本局待领，最终死亡（不再复活）或确认退出时入账；关应用不算退出。
export const MATERIALS = {
  essence: { name: '元素精华', short: '精华' },
  crystal: { name: '共鸣结晶', short: '结晶' },
  heart: { name: '风暴之心', short: '风暴之心' }, // 暖红旋涡图标（Codex 出图），别和蓝紫色的风暴晶核混
};

export const TIER_EVERY = 5; // 分钟
// 第 k 档（k × 5 分钟）本次新增的材料；30 分钟前按表，35 分钟起两档交替循环
const TIERS = [
  { essence: 10 },              // 5
  { essence: 20, crystal: 1 },  // 10
  { crystal: 2 },               // 15
  { heart: 1 },                 // 20
  { crystal: 3 },               // 25
  { heart: 2 },                 // 30
];
// 35 分钟起「依次循环 10 精华和 2 结晶、1 颗风暴之心」：按两档交替理解（35 精华 + 结晶、40 心、45 精华 + 结晶……），待 Codex 确认
const LOOP = [{ essence: 10, crystal: 2 }, { heart: 1 }];
export function tierReward(k) {
  return k <= TIERS.length ? TIERS[k - 1] : LOOP[(k - TIERS.length - 1) % LOOP.length];
}

// 首次达成的额外奖励（全档一次，独立无尽和通关续战共享）：cores = 风暴晶核；flag = 只存达成标记（外观 / 页面做好后补领）
export const FIRSTS = {
  5: { flag: 'breakthroughInfo', name: '解锁研究院的突破说明' },
  10: { cores: 5, name: '风暴晶核 5' },
  15: { flag: 'advancedResearch', name: '高阶研究展示页' },
  20: { flag: 'frameEye', name: '头像框「风眼」' },
  30: { flag: 'skinAurora', name: '技能外观「极光」' },
  45: { flag: 'titleWindchaser', name: '称号「逐风者」' },
  60: { flag: 'badge60', name: '纪录徽记' },
};
