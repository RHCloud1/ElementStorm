// 游戏货币（用户 2026-12-12：增加游戏币，可以一键清场、复活、买角色等）。
// 金币：局内捡（怪掉落）+ 结算奖励，存在本地存档（systems/save.js）。以后内购的魔晶可以兑换金币 / 直接用于高级角色（5 节）。
export const GOLD = {
  startGold: 300,           // 新存档送的金币（方便马上试用清场 / 复活）
  // 掉落：普通怪 chance 概率掉 1 枚；精英掉 eliteCoins 枚、每枚 eliteValue；Boss 掉 bossCoins 枚、每枚 bossValue
  dropChance: 0.04,
  eliteCoins: 5, eliteValue: 2,
  bossCoins: 12, bossValue: 5,
  // 结算奖励：每存活 60 秒 perMinute 金币；胜利额外 victory
  perMinute: 6,
  victory: 100,
};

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

// 角色价格（P4 角色系统做好后在商店使用；付费角色走魔晶 / 内购）
export const CHARACTER_PRICES = {
  normal: 1500,             // 普通角色：金币
  premiumGems: 680,         // 高级角色：魔晶（内购货币）
};
