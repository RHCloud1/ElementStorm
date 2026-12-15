// 游戏货币（用户 2026-12-12：增加游戏币，可以一键清场、复活、买角色等）。
// 金币：局内捡（怪掉落）+ 结算奖励，存在本地存档（systems/save.js）。以后内购的魔晶可以兑换金币 / 直接用于高级角色（5 节）。
// D17（Codex docs/design-review-currency.md，负责人 2026-12-15 同意做）首测值；旧值写在注释里
export const GOLD = {
  startGold: 100,           // 新存档送的金币（旧 300）
  // 掉落：普通怪 chance 概率掉 1 枚；精英掉 eliteCoins 枚、每枚 eliteValue；Boss 掉 bossCoins 枚、每枚 bossValue
  dropChance: 0.025,        // 旧 0.04
  eliteCoins: 5, eliteValue: 1,   // 旧 5 × 2
  bossCoins: 10, bossValue: 2,    // 旧 12 × 5
  // 结算奖励：每存活 60 秒 perMinute 金币（通关奖励在 config/stages.js STAGE_REWARD，GOLD.victory 不参与结算）
  perMinute: 3,             // 旧 6
  victory: 100,
};

// 风暴晶核（D17，ES-ECON-01）：只用来招募角色（以后可买纯外观）；局内不掉。50 金币单向凝炼 1 枚（整数、无随机、无日限）。
// 首通发晶核：第 1 关 10 枚，第 2～7 关各 5 枚（前七关一次性，噩梦循环 / 重玩 / 续局 / 无尽不重复发）。
// 角色：漫游者免费；出售的角色只收晶核，常规 60，首次招募（任选一位）30；以后新角色沿用同一档。真实支付不做。
export const CORES = {
  perCore: 50,
  firstClear: [10, 5, 5, 5, 5, 5, 5], // 第 1～7 关首通
  charPrice: 60,
  charFirstPrice: 30,
};
export function firstClearCores(n) {
  return n >= 1 && n <= CORES.firstClear.length ? CORES.firstClear[n - 1] : 0;
}

// 一键清场：屏幕内非 Boss 的敌人全部消灭，Boss 受到最大生命 bossPct 的伤害；冷却 cooldown 秒，每局价格逐次上涨
export const CLEAR = {
  cost: 50,
  costGrow: 1.5,            // 每用一次价格 ×1.5（同一局内）
  cooldown: 20,
  bossPct: 0.08,
};

// 复活：满血 + 清屏冲击波 + 2 秒无敌；每局最多 costs.length 次，价格依次
export const REVIVE = {
  costs: [100, 200],
  invuln: 2,
  clearRadius: 420,         // 冲击波范围内非 Boss 敌人消灭
};

// 旧的角色价格占位（D17 废弃，角色改为晶核招募，见 CORES）
// export const CHARACTER_PRICES = { normal: 1500, premiumGems: 680 };
