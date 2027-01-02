// 刷碎片（负责人 2026-12-24：「这个体力值能量机制可以利用起来，每个关卡每天免费，每个地图可以刷材料，可以掉落强化每个元素的材料」）。数值 REVIEW。
//   - 每张图掉它加成的两种元素的碎片，用在「研修」6 级以后（config/study.js）；突破仍然用无尽的三种材料。
//   - 每张图每天第一次通关免费，碎片 × freeMul（同一张图的普通和噩梦共用一次）；没通关过的关一直免费；之后每次 ENERGY.cost 点能量。
//   - 能量不够照样能打，只是不掉碎片。通关才拿得到，战败不算用掉当天的免费次数。
//   - 三星过的图可以直接领当天免费的那份（只有通关的底数，自己打还有精英和首领掉的）。
//   完整方案（含后面的元素核心和随机词缀）：docs/design-loot-loop.md
import { THEMES } from './stages.js';

export const FARM = {
  freeMul: 2,       // 每天第一次通关
  clear: 20,        // 通关：两种元素各多少
  elite: 4,         // 打死一只精英：两种元素轮流给
  boss: 5,          // 中途的首领：两种元素各多少
  perStage: 0.1,    // 每往后一关，全部 +10%（噩梦接着往上加）
  claimStars: 3,    // 几颗星可以直接领
};

// 定向刷核心（T-125 试验，systems/hunt.js）：赢的头几次各有 odds 的机会，第 sure 次一定给。平均约 2.31 次一枚
// floor：第 sure 次一定给的那枚最低是哪一档 [普通, 噩梦]（2 绿、3 蓝；负责人 12-28）。前两次碰运气得到的不保底
export const HUNT = { odds: 0.25, sure: 3, floor: [2, 3] };

export const MAPS = THEMES.length;
// 第 n 关是第几张图（0～6）；噩梦和普通是同一张
export const mapOf = (n) => (n - 1) % MAPS;

// 这一关掉哪两种元素：地图加成的那两种，加成多的在前
export function dropsOf(stage) {
  return Object.entries(stage.elementBias).filter(([, m]) => m > 1).sort((a, b) => b[1] - a[1]).map(([el]) => el);
}

export const lootMul = (n) => 1 + FARM.perStage * (n - 1);

// 掉某种元素碎片的地图名（研修页写来源）
export function mapsFor(el) {
  return THEMES.filter((t) => (t.elementBias[el] || 1) > 1).map((t) => t.name);
}

// 掉得最多的那一关是第几关，只在打得开的里面挑；一张都没开 = 0（研修页「去打」用）
export function bestStageFor(el, unlocked) {
  let n = 0, most = 1;
  THEMES.forEach((t, i) => { const m = t.elementBias[el] || 1; if (i < unlocked && m > most) { most = m; n = i + 1; } });
  return n;
}
