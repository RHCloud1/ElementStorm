// 三种地图事件（T-122，V3.1 第 10 章；试验玩法 events，默认关）：和祭坛、宝箱同一套事件点，轮流出现。数值 REVIEW。
//   trial    元素试验：挑一个带着的元素，限时达标，成功那一系共鸣 +2。这段时间别的元素伤害降低。
//            打伤害的五系数击杀；冰、土、水、风数「打中几只不同的怪」，冰拦子弹、土截冲刺也算，不拿辅助系去比击杀。
//   merchant 流动商人：付生命换一次刷新或一件遗物。按最大生命的比例收，付完至少剩 floor，不够就不卖；血少的角色占不到便宜。
//   rift     风暴裂隙（要同时打开「元素风暴」）：在圈里守满 hold 秒，风暴直接充满；走出去只是暂停，离开太久才合上。
export const MAP_EVENTS = {
  trial: { name: '元素试验', color: 0xffd98a, icon: '试' },
  merchant: { name: '流动商人', color: 0x9be8b0, icon: '商' },
  rift: { name: '风暴裂隙', color: 0xb9a4ff, icon: '隙', radius: 170 },
};
export const TRIAL = {
  time: 20, points: 2, others: 0.4,       // 限时、成功给几点共鸣、别的元素伤害乘几
  share: 0.5, min: 10, max: 60,           // 目标 = 最近 20 秒击杀数 × share，夹在 min～max
  count: ['ice', 'earth', 'water', 'wind'], // 这几系数「打中几只不同的怪」，目标再 × reach
  reach: 1.4,
};
export const MERCHANT = { reroll: 0.2, relic: 0.35, floor: 0.15, danger: 0.3 }; // 价格、付完至少剩多少、低于多少提醒危险（都是最大生命的比例）
export const RIFT = { hold: 20, gone: 20, room: 25 };  // 守几秒；离开几秒合上；风暴还差不到 room 就不出
//   siege    诅咒宝箱多一张卡（第 10 章「让玩家短时承受强化怪潮，离开可放弃」）：time 秒里每 every 秒多来 squads 队厚一点的怪（血 × thick、伤害 × hurt），
//            撑住就拿到那件遗物，不背诅咒；离箱子超过 radius 开始倒数，away 秒不回来算放弃；首领 room 秒内要来就不给这张卡
export const SIEGE = { time: 20, every: 2.5, squads: 2, thick: 1.5, hurt: 1.25, radius: 420, away: 3, room: 26, color: 0xff6fc0 };
export const EVENT_BOSS_GAP = 12; // 首领出场前这么多秒、首领在场时不刷新的事件点
