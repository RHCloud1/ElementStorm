// 精英怪与 Boss 的节奏和技能数值（逻辑在 systems/bosses.js）。
// 精英 = 普通怪的强化版（更大、金色描边、血量/伤害更高、难击退），必掉宝箱（宝箱 = 一次免费升级）。
// Boss 每 5 分钟一个（P3 关卡制后改为按关卡配置）；第一个是石巨人：砸地（预警圈）+ 召唤小怪。

export const ELITE = {
  firstAt: 60,              // 第几秒开始出精英
  interval: [35, 50],       // 之后每隔多少秒一个（随机）
  hpMul: 8,
  dmgMul: 1.5,
  sizeMul: 1.45,            // 体型放大
  knockbackResist: 0.6,
  xpMul: 5,
};

// 韧性（用户：精英怪韧性应该更强）：
//   tenacity 韧性 0～100（ES-TOUGH-01，规则见 config/enemies.js 开头）：精英 = 这种怪自己的 + add，至少 tenacity、最多 cap；
//   frostMax 冻结条上限：冻结效果不直接冻住，按"冻结秒数"累计（冷冻光束照射每秒 +frostRate），满了冻结 frostFreeze 秒，冻结结束后从 0 重新累计
export const TENACITY = {
  elite: { tenacity: 50, add: 20, cap: 70, frostMax: 3, frostFreeze: 1.0 },
  boss:  { tenacity: 70, frostMax: 6, frostFreeze: 0.8 },
};

export const eliteTenacity = (def) => { const t = TENACITY.elite; return Math.min(t.cap, Math.max(t.tenacity, (def.tenacity || 0) + t.add)); };

export const BOSS = {
  every: 300,               // 每 5 分钟一个 Boss
  warnTime: 3,              // 出现前多少秒显示"BOSS 来袭"
  order: ['golem', 'tidejelly', 'magmafiend'], // 依次出现的 Boss（循环；关卡制后由关卡配置）
  gemCount: 24,             // 死亡时爆出的经验水晶数量
  gemValue: 12,
};

// 石巨人的新打法（试验玩法 golem，systems/golem.js；V3.1 第 11 章，数值 REVIEW）：
//   gap 两套之间走几秒 / reach 多近才出招 / fist 单拳（预警、半径、伤害）/ link 末段拳落地后隔多久才亮冲的路 / charge 直冲（亮路几秒、冲多长、多快；伤害 = 撞上那一下）
//   rest 出完招站着不动几秒（给人打的空档）/ stagger 冲到一半被土截住多晃几秒 / first、last 血剩几成换下一段
export const GOLEM = {
  gap: 1.8, reach: 430,
  fist: { warn: 1, radius: 150, damage: 26 }, // T-136：0.8 → 1。站着走出 150 要 0.65 秒，加上反应 0.25 秒，0.8 躲不掉
  link: 0.35,
  charge: { warn: 0.9, len: 560, speed: 560 },
  rest: { fist: 1.2, rush: 1.6 },
  stagger: 1.2,
  first: 0.66, last: 0.33,
};

// 潮渊水母的新打法（试验玩法 golem，systems/jelly.js；V3.1 第 11 章「触须先封一侧，下一拍召小水母」，数值 REVIEW）：
//   gap 两套之间走几秒 / reach 多近才出招 / wall 触须（预警、站多久、离主角多远、多长、半宽、碰着多久疼一下、多疼）/ beat 触须立起来以后隔多久召小水母
//   pack 召几只、从多远来、什么怪（先用水蛭：一直是湿的，电会传一片）/ slam 末段在两排触须中间砸一下 / rest 出完招停几秒 / first、last 血剩几成换下一段
//   cut 哪些元素打中它，触须会提前缩回去
export const JELLY = {
  gap: 2.4, reach: 460,
  wall: { warn: 0.9, life: 3.6, off: 165, len: 640, half: 32, tick: 0.5, damage: 9 },
  beat: 0.8, pack: { n: 6, far: 380, gap: 54, type: 'leech' },
  slam: { warn: 1, radius: 115, damage: 20 },
  rest: 1.6, first: 0.66, last: 0.33, cut: ['thunder', 'ice'],
};

// 另外五个首领的新打法（试验玩法 golem，systems/boss-moves.js；V3.1 第 11 章，数值 REVIEW）。drop = 被它换掉的旧技能，没写的旧技能照常（出招时先等着）
//   通用：gap 两套之间走几秒 / reach 多近才出招 / low 血剩几成进后半段 / rest 出完招停几秒 / warn 预警几秒 / foe 炸到小怪扣最大生命几成（精英三成效果，首领不吃）
export const MOVES = {
  magmafiend: { drop: ['pools'], gap: 2, reach: 480, low: 0.5, rest: 1.5, fist: { n: 3, every: 0.7, warn: 0.8, radius: 108, damage: 20 }, vent: { warn: 1, later: 0.95, off: 190, len: 1100, half: 64, damage: 22, foe: 0.4 } },
  frostwitch: { drop: ['ring', 'summon'], gap: 2.2, reach: 520, low: 0.5, rest: 1.5, beat: 0.9, wolves: { type: 'wolf', n: 2, far: 400 }, spear: { n: 7, keep: 1.4, every: 0.12, warn: 0.7, radius: 60, damage: 16, chill: 1.2 } },
  stormlord: { drop: ['bolts'], gap: 2, reach: 560, low: 0.5, rest: 1.5, pillar: { n: [5, 7], r: 215, open: 2.1, every: 0.18, warn: 0.95, radius: 84, damage: 10, foe: 0.35 }, bolt: { warn: 0.8, radius: 105, damage: 18 } },
  broodmother: { drop: ['pools', 'summon'], gap: 2.2, reach: 520, low: 0.5, rest: 1.5, beat: 1, pod: { n: [5, 7], r: [150, 290], open: 1.7, life: 8, near: 46, fuse: 0.55, radius: 105, damage: 18, foe: 0.45 }, pack: { type: 'spider', n: 8, far: 400 } },
  voideye: { drop: ['ring'], gap: 2.2, reach: 600, low: 0.5, rest: 1.5, caught: 0.8, blink: { warn: 1, near: [200, 260] }, curve: { show: 0.8, n: [7, 10], spread: 4.4, speed: 210, turn: 0.75, damage: 14, radius: 14, life: 3.4 } },
};

// 各 Boss 的技能（systems/bosses.js 按有哪些键来执行，每个技能独立计时）：
//   slam   在玩家脚下画预警圈，warn 秒后落下（圈内受伤）
//   summon 在身边召唤一圈小怪
//   volley 朝玩家扇形发射 count 发弹幕（spread = 扇形总角度，弧度），碰到玩家受伤
//   pools  在玩家附近 scatter 范围内画 count 个预警圈，落下后变成持续 life 秒的伤害地面（每 0.6 秒结算一次）
//          color / core（可选）：地面颜色（默认 Boss 颜色 / 火）
// 12-13 新增（每关专属 Boss）：
//   volley / ring 的 chill：打中玩家后减速 40%，持续 chill 秒
//   ring   以 Boss 为中心朝四周一圈发射 count 发弹；waves 波、每波间隔 waveGap 秒、每波转 twist 弧度（螺旋）
//   bolts  在玩家附近 scatter 范围画 count 个小预警圈（第一个在脚下），warn 秒后天雷劈下
//   blink  在玩家附近 near 距离处显示落点预警，warn 秒后瞬移过去
//   pull   引力：time 秒内把玩家往 Boss 拉（force 像素 / 秒，走路能顶住但很吃力），离 Boss 140 以内不再拉
//   enrage 狂暴（多阶段）：血量低于 at 时技能计时 × speed，并加入 add 里的技能
export const BOSS_SKILLS = {
  golem: {
    slam: { every: 4.5, warn: 1.0, radius: 170, damage: 26 },
    summon: { every: 10, count: 6, type: 'slime', radius: 90 },
  },
  // 潮渊水母：扇形水弹 + 大范围潮汐冲击 + 召唤蝙蝠群
  tidejelly: {
    volley: { every: 3.2, count: 7, spread: 1.0, speed: 230, damage: 14, radius: 16, life: 4 },
    slam: { every: 6.5, warn: 1.3, radius: 230, damage: 22 },
    summon: { every: 12, count: 8, type: 'bat', radius: 110 },
  },
  // 熔岩魔：熔岩池（持续伤害地面）+ 火球扇射 + 召唤史莱姆
  magmafiend: {
    pools: { every: 5, count: 3, warn: 0.9, radius: 95, life: 4.5, damage: 10, scatter: 170 },
    volley: { every: 4.2, count: 5, spread: 0.7, speed: 290, damage: 16, radius: 14, life: 3.5 },
    summon: { every: 12, count: 6, type: 'slime', radius: 90 },
  },
  // 霜冠女巫（第 4 关关底）：扇形冰锥（减速）+ 一圈寒冰弹 + 召唤冰狼；狂暴后寒冰弹变成两波
  frostwitch: {
    volley: { every: 3.4, count: 9, spread: 1.4, speed: 220, damage: 12, radius: 14, life: 4, chill: 1.6 },
    ring: { every: 7, count: 16, speed: 180, damage: 12, radius: 13, life: 4.5, chill: 1.2 },
    summon: { every: 14, count: 3, type: 'wolf', radius: 130 },
    enrage: { at: 0.5, speed: 1.3, add: { ring: { every: 7, count: 16, speed: 190, damage: 12, radius: 13, life: 4.5, chill: 1.2, waves: 2, waveGap: 0.35, twist: 0.2 } } },
  },
  // 雷霆君主（第 5 关关底，多阶段）：天雷（脚下 + 周围一串预警圈）+ 瞬移 + 召唤雷灵；狂暴后更快、加螺旋电弹
  stormlord: {
    bolts: { every: 3.6, count: 5, warn: 0.9, radius: 70, damage: 20, scatter: 220 },
    blink: { every: 9, warn: 0.7, near: [200, 260] },
    summon: { every: 13, count: 4, type: 'wisp', radius: 120 },
    enrage: { at: 0.5, speed: 1.4, add: { ring: { every: 6, count: 12, speed: 200, damage: 14, radius: 13, life: 4, waves: 3, waveGap: 0.25, twist: 0.13 } } },
  },
  // 腐沼毒母（第 6 关关底）：毒池 + 毒液扇射 + 一大群毒蛛
  broodmother: {
    pools: { every: 5, count: 4, warn: 0.9, radius: 90, life: 5, damage: 10, scatter: 190, color: 0x6aa61c, core: 0xc6e85c },
    volley: { every: 3.8, count: 5, spread: 0.8, speed: 240, damage: 14, radius: 14, life: 4 },
    summon: { every: 10, count: 8, type: 'spider', radius: 110 },
    enrage: { at: 0.5, speed: 1.3 },
  },
  // 虚空之眼（第 7 关关底）：引力（把你往它身上拉）+ 螺旋虚空弹 + 召唤暗影；狂暴后更快
  voideye: {
    pull: { every: 10, time: 2.6, force: 120 },
    ring: { every: 5, count: 12, speed: 170, damage: 14, radius: 14, life: 5, waves: 3, waveGap: 0.25, twist: 0.13 },
    summon: { every: 12, count: 4, type: 'shade', radius: 140 },
    enrage: { at: 0.5, speed: 1.4 },
  },
};
