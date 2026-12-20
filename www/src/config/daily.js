// 每日挑战（ES-MODE-01，设计指导 §12）：按本地日期定一局，同一天所有人关卡、起始元素、灾变、随机种子都一样
// （同样的操作 → 同样的刷怪和升级卡，core/rng.js）。规则是 Claude 定的试验版（REVIEW，等 Codex 改）：
//   第 1 关通关后开放；关卡从 stages 里抽，起始元素九个里抽（没解锁的也能用，当试玩），灾变抽 calamities 条；
//   不耗能量、不能复活、不能接无尽、不记主线成绩 / 星级 / 解锁；当天第一次通关给 reward 金币，之后只记最好成绩。
export const DAILY = {
  unlockStage: 1,
  stages: [1, 2, 3, 4],
  calamities: 2,
  reward: 300,
};
