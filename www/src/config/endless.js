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

// 无尽轮换（V3.1 第 13 章「试让不同区间交替考验覆盖、单体、走位与持续防守」；试验玩法 shift，系统 systems/endless-shift.js）。数值 REVIEW。
//   从 from 秒起每 every 秒一考，一考 last 秒；首领在 60、180、300…… 秒来，正好隔开（首领后 40 秒开始、下一个前 20 秒结束）。
//   order 按时间轮，不随机，读档接得上。前三种的怪和「怕什么」用敌情那一套（config/intel.js），volley 是这里新加的。
export const SHIFT = {
  from: 220, every: 120, last: 60, warn: 8,
  order: ['swarm', 'armor', 'volley', 'rush'],
  test: { swarm: '考铺场', armor: '考单体', rush: '考走位', volley: '考防守' },
  // 齐射：慢怪在前面挡，吐子弹的站在后面；怕挡得住子弹的和够得着后排的。ranged = 吐子弹的最多同时几只
  volley: { name: '齐射', desc: '前面慢怪挡路，后面一排吐子弹', fit: ['ice', 'light', 'thunder'], weak: 1.5, tough: 0.8, front: ['slime', 3, 3], ranged: 12 },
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
// 35 分钟起两档交替：35 精华 10 + 结晶 2、40 风暴之心 1、45 精华 + 结晶……（Codex D19 T-050 已确认）
const LOOP = [{ essence: 10, crystal: 2 }, { heart: 1 }];
export function tierReward(k) {
  return k <= TIERS.length ? TIERS[k - 1] : LOOP[(k - TIERS.length - 1) % LOOP.length];
}

// 某种材料最早在无尽第几分钟产出（研修页「首次产出」，T-047）；表里没有 = null
export function firstTierMinute(m) {
  for (let k = 1; k <= TIERS.length + LOOP.length; k++) if (tierReward(k)[m]) return k * TIER_EVERY;
  return null;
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

// 无尽压力分段（Codex D18 §3，首测值，未经实战平衡）。时间按「无尽有效战斗秒数」（run.time - run.endlessAt），
// 新怪强度仍按战斗总时间走 enemyHpMul / enemyDmgMul（续战不降档、不叠第二条曲线）。各段效果累加，systems/endless-pressure.js 执行。
//   mix：把一部分普通刷怪换成该类怪（ranged 远程 / metal 金属 / dash 突进），按份额；alive 上限防止远程堆满（保留近身突破口）
//   elites：独立无尽 5 分钟前不刷精英（续战沿用主线精英）；elitePair：精英成对出现，词缀按顺序轮换
//   swarm：两次首领之间插一波特殊怪群（围成一圈、留一个缺口）；surge：高压波 + 喘息期循环（只改刷怪速率，同屏上限不变）
export const PRESSURE = {
  phases: [
    { at: 0, name: '建立构筑' },
    { at: 300, name: '远程怪和精英加入', mix: { ranged: 0.1 }, elites: true },
    { at: 600, name: '金属怪和突进怪混入', mix: { ranged: 0.1, metal: 0.1, dash: 0.08 } },
    { at: 900, name: '精英成对出现', elitePair: true },
    { at: 1200, name: '首领与特殊怪群交替', swarm: true },
    { at: 1800, name: '高压波与喘息期', swarm: false, surge: true },
  ],
  // 各类怪：续战优先用本关自己的同类怪（关卡 enemies 里有的），没有再用这里的默认
  ranged: ['toad', 'imp'],
  metal: ['riveter'],
  dash: ['wolf'],
  rangedAlive: 14,        // 同屏远程怪上限（到了就刷普通怪）
  swarm: { count: 18, gap: 3, margin: 60, offset: 60 }, // 一圈 count 只、空 gap 个位置；贴着屏幕边外面 margin 像素；首领之间（首领后 offset 秒）
  surge: { period: 60, high: 40, highMul: 1.6, lowMul: 0.45 }, // 每 period 秒：前 high 秒刷怪 ×highMul，余下喘息 ×lowMul
  soloBossHp: [0.6, 0.6, 0.8], // 独立无尽前几个首领的血量倍数（早期数值校准，不照搬主线关底血量）；之后 ×1
};
