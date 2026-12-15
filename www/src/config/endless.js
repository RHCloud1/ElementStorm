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
