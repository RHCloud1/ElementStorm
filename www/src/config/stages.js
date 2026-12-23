// 关卡（P3，用户 2026-12-12：做点关卡，地图背景随关卡变化，部分地图部分元素比较强势）。
// 每关：名字、地面贴图、氛围粒子、时长、刷怪表、数值倍率、Boss 时间表、元素环境（elementBias：该元素伤害倍数，>1 强势、<1 受压制）。
// 胜利条件：击败关底 Boss（bosses 里 final: true 的那个），再把场上剩下的怪清完（systems/sweep.js）。第 8 关起主题循环、倍率递增（stageAt(n)）。
// 12-13（用户：做一做新的关卡、加一加新的 Boss）：第 4～7 关换成各自的专属关底 Boss（霜冠女巫 / 雷霆君主 / 腐沼毒母 / 虚空之眼），
// 新增第 6 关 腐毒林地、第 7 关 虚空深渊（新怪：毒蛛、孢子菇、暗影、小眼魔）。
// 敌人的元素抗性 / 弱点在 config/enemies.js（elementMul），和地图环境叠乘。
import { HEX } from './palette.js';

// 氛围粒子：ambient = { tex, color, rate(每秒), speed, gravityY, scale, life, alpha }
export const THEMES = [
  {
    key: 'meadow', name: '幽暗草原', ground: 'ground', accent: HEX.wind,
    desc: '开阔的草原，风势很盛',
    elementBias: { wind: 1.25, poison: 1.15 },
    ambient: { tex: 'ember', color: 0xb8ff4d, rate: 5, speed: 12, gravityY: -6, scale: 0.45, life: 3200, alpha: 0.55 }, // 萤火虫
    enemies: ['slime', 'bat', 'beetle'],
    spawn: [
      { time: 0,   rate: 1.3, rateEnd: 2.6, types: [['slime', 1]] },
      { time: 60,  rate: 2.6, rateEnd: 4.0, types: [['slime', 3], ['bat', 1]] },
      { time: 150, rate: 4.0, rateEnd: 5.5, types: [['slime', 3], ['bat', 2], ['beetle', 1]] },
      { time: 270, rate: 5.5, rateEnd: 7.0, types: [['slime', 2], ['bat', 2], ['beetle', 1]] },
    ],
    bosses: [{ at: 360, id: 'golem', final: true }],
  },
  {
    key: 'marsh', name: '潮渊沼泽', ground: 'ground_marsh', accent: HEX.water,
    desc: '湿漉漉的沼泽：电在这里格外凶猛，火不容易烧起来',
    elementBias: { thunder: 1.3, water: 1.2, fire: 0.8 },
    ambient: { tex: 'ember', color: 0x4fb4ff, rate: 6, speed: 8, gravityY: -18, scale: 0.4, life: 2600, alpha: 0.45 },  // 气泡
    enemies: ['slime', 'leech', 'toad'],
    spawn: [
      { time: 0,   rate: 1.6, rateEnd: 3.0, types: [['slime', 2], ['leech', 1]] },
      { time: 75,  rate: 3.0, rateEnd: 4.6, types: [['slime', 2], ['leech', 2], ['toad', 1]] },
      { time: 200, rate: 4.6, rateEnd: 6.4, types: [['slime', 1], ['leech', 3], ['toad', 1]] },
      { time: 330, rate: 6.4, rateEnd: 8.0, types: [['leech', 3], ['toad', 2], ['slime', 1]] },
    ],
    bosses: [{ at: 240, id: 'golem' }, { at: 480, id: 'tidejelly', final: true }],
  },
  {
    key: 'lava', name: '熔火裂谷', ground: 'ground_lava', accent: HEX.fire,
    desc: '岩浆裂谷：火焰暴烈、土更坚硬，冰在这里很快融化',
    elementBias: { fire: 1.3, earth: 1.15, ice: 0.75 },
    ambient: { tex: 'ember', color: 0xff6a2a, rate: 9, speed: 14, gravityY: -40, scale: 0.5, life: 2200, alpha: 0.7 },  // 飘升的火星
    enemies: ['bat', 'imp', 'exploder'],
    spawn: [
      { time: 0,   rate: 1.8, rateEnd: 3.2, types: [['bat', 1], ['exploder', 1]] },
      { time: 75,  rate: 3.2, rateEnd: 5.0, types: [['bat', 2], ['exploder', 2], ['imp', 1]] },
      { time: 200, rate: 5.0, rateEnd: 6.8, types: [['bat', 1], ['exploder', 2], ['imp', 2]] },
      { time: 330, rate: 6.8, rateEnd: 8.4, types: [['bat', 1], ['exploder', 3], ['imp', 2]] },
    ],
    bosses: [{ at: 240, id: 'tidejelly' }, { at: 480, id: 'magmafiend', final: true }],
  },
  {
    key: 'ice', name: '霜寂冰原', ground: 'ground_ice', accent: HEX.ice,
    desc: '冰封的荒原：冰更容易冻住敌人，火被寒气压制',
    elementBias: { ice: 1.3, water: 1.15, fire: 0.8 },
    ambient: { tex: 'ember', color: 0xe6f7ff, rate: 14, speed: 20, gravityY: 30, scale: 0.4, life: 3000, alpha: 0.6 },  // 雪
    enemies: ['wolf', 'crystal', 'bat'],
    // 用户 12-12：第四关难度太高，几乎不能移动还有子弹 → 刷怪 ×0.7、冰晶怪比例降低（冰晶怪射击也放慢，见 enemies.js）
    spawn: [
      { time: 0,   rate: 1.3, rateEnd: 2.2, types: [['bat', 2], ['wolf', 1]] },
      { time: 90,  rate: 2.2, rateEnd: 3.5, types: [['bat', 2], ['wolf', 2], ['crystal', 1]] },
      { time: 240, rate: 3.5, rateEnd: 4.9, types: [['bat', 2], ['wolf', 2], ['crystal', 1]] },
      { time: 420, rate: 4.9, rateEnd: 6.3, types: [['wolf', 3], ['crystal', 1], ['bat', 2]] },
    ],
    bosses: [{ at: 300, id: 'magmafiend' }, { at: 600, id: 'frostwitch', final: true }],
  },
  {
    key: 'storm', name: '雷鸣荒原', ground: 'ground_storm', accent: HEX.thunder,
    desc: '雷暴不息的荒原：电和风都被放大，土被削弱',
    elementBias: { thunder: 1.3, wind: 1.2, earth: 0.85 },
    ambient: { tex: 'spark', color: 0xb7a8ff, rate: 6, speed: 60, gravityY: 0, scale: 0.4, life: 500, alpha: 0.8 },   // 电火花
    enemies: ['wisp', 'gargoyle', 'bat'],
    spawn: [
      { time: 0,   rate: 1.8, rateEnd: 3.2, types: [['bat', 2], ['wisp', 1]] },
      { time: 90,  rate: 3.2, rateEnd: 5.0, types: [['bat', 1], ['wisp', 2], ['gargoyle', 1]] },
      { time: 240, rate: 5.0, rateEnd: 7.0, types: [['bat', 1], ['wisp', 3], ['gargoyle', 1]] },
      { time: 420, rate: 7.0, rateEnd: 9.0, types: [['wisp', 3], ['gargoyle', 2], ['bat', 1]] },
    ],
    bosses: [{ at: 200, id: 'tidejelly' }, { at: 400, id: 'frostwitch' }, { at: 600, id: 'stormlord', final: true }],
  },
  {
    key: 'blight', name: '腐毒林地', ground: 'ground_blight', accent: HEX.poison,
    desc: '腐烂的毒林：毒和火（瘴气易燃）都更猛，水被毒液污染',
    elementBias: { poison: 1.3, fire: 1.2, water: 0.85 },
    ambient: { tex: 'ember', color: 0xa6e83a, rate: 8, speed: 10, gravityY: -10, scale: 0.5, life: 3400, alpha: 0.5 }, // 飘浮的孢子
    enemies: ['spider', 'shroom', 'toad'],
    spawn: [
      { time: 0,   rate: 1.8, rateEnd: 3.2, types: [['spider', 2], ['slime', 1]] },
      { time: 90,  rate: 3.2, rateEnd: 5.0, types: [['spider', 2], ['shroom', 1], ['toad', 1]] },
      { time: 240, rate: 5.0, rateEnd: 7.0, types: [['spider', 3], ['shroom', 1], ['toad', 1], ['beetle', 1]] },
      { time: 420, rate: 7.0, rateEnd: 9.0, types: [['spider', 3], ['shroom', 2], ['toad', 1]] },
    ],
    bosses: [{ at: 200, id: 'magmafiend' }, { at: 400, id: 'stormlord' }, { at: 600, id: 'broodmother', final: true }],
  },
  {
    key: 'abyss', name: '虚空深渊', ground: 'ground_abyss', accent: HEX.voidEl,
    desc: '吞噬光线的深渊：暗被放大，光在这里格外刺眼，火焰黯淡',
    elementBias: { void: 1.3, light: 1.2, fire: 0.85 },
    ambient: { tex: 'ember', color: 0xc77dff, rate: 7, speed: 16, gravityY: 12, scale: 0.45, life: 2600, alpha: 0.55 }, // 往下沉的紫色光尘
    enemies: ['shade', 'eyeling', 'gargoyle'],
    spawn: [
      { time: 0,   rate: 1.8, rateEnd: 3.2, types: [['bat', 2], ['shade', 1]] },
      { time: 90,  rate: 3.2, rateEnd: 5.0, types: [['bat', 1], ['shade', 2], ['eyeling', 1]] },
      { time: 240, rate: 5.0, rateEnd: 7.0, types: [['shade', 2], ['eyeling', 2], ['gargoyle', 1]] },
      { time: 420, rate: 7.0, rateEnd: 9.0, types: [['shade', 3], ['eyeling', 2], ['gargoyle', 1], ['bat', 1]] },
    ],
    bosses: [{ at: 200, id: 'broodmother' }, { at: 400, id: 'frostwitch' }, { at: 620, id: 'voideye', final: true }],
  },
];

// 每关的数值倍率（血量 / 接触伤害 / 刷怪数量）；第 6 关起在主题循环的基础上每轮再 ×LOOP
const STAGE_MUL = [
  { hp: 1.0, dmg: 1.0, spawn: 1.0 },
  { hp: 1.25, dmg: 1.15, spawn: 1.05 },
  { hp: 1.55, dmg: 1.3, spawn: 1.1 },
  { hp: 1.75, dmg: 1.35, spawn: 1.05 }, // 第 4 关（用户：太难）1.9/1.45/1.15 → 1.75/1.35/1.05
  { hp: 2.3, dmg: 1.6, spawn: 1.2 },
  { hp: 2.7, dmg: 1.75, spawn: 1.2 },  // 第 6 关 腐毒林地（12-13 新增）
  { hp: 3.1, dmg: 1.9, spawn: 1.25 },  // 第 7 关 虚空深渊（12-13 新增）
];
const LOOP = { hp: 2.2, dmg: 1.5, spawn: 1.1 };

// 通关金币 = min(cap, clear + perStage × (n-1))；首通 ×firstClearMul，只限前 firstClearStages 关（噩梦循环首通 ×1）
// D17 首测值（旧：120 + 40 ×（n-1），不封顶，所有关首通 ×2）
export const STAGE_REWARD = { clear: 60, perStage: 15, cap: 150, firstClearMul: 2, firstClearStages: 7 };

// 第 n 关（从 1 开始）
/**
 * 关卡 3 星评价（试验规则）：★1 通关；★2 通关且没有复活；★3 通关、没有复活、也没用金币清场。
 * 每关记最高星数（Save.best[n].stars，旧存档通关过 = 1 星）；主菜单关卡卡片和通关结算页显示。
 * @module M05
 * @feature ES-STAR-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 星数只在通关时计算、存最高；旧存档按 1 星显示；条件为试验规则
 * @depends M08/Save.record, GameScene.settle
 * @verify tools/test/check-elite.mjs（stars）
 * @evidence pending
 * @completed pending
 */
export const STAR_RULES = [
  { name: '通关', test: () => true },
  { name: '不复活', test: (run) => !run.revives },
  { name: '不用清场', test: (run) => !run.revives && !run.clears },
];

export function starsOf(run) {
  if (!run.victory) return 0;
  let n = 0;
  for (const r of STAR_RULES) if (r.test(run)) n++;
  return n;
}

export function starText(n, total = STAR_RULES.length) {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, total - n));
}

// 关卡缩时（Codex D16 docs/design-review-modes.md §2，首测）：关底首领登场时间压到 target 秒，刷怪分段和中途首领按同一比例前移，
// 刷怪速率不变（不靠加密度补时间）；经验掉落 ×xpMul 补回少掉的升级次数（首关约 46 → 45 次）。on = false 回到原时间表。
// 第 1 关 6 → 5 分、第 2～3 关 8 → 6、第 4～5 关 10 → 7、第 6～7 关约 10 → 7.5
export const STAGE_TIME = { on: true, target: [300, 360, 360, 420, 420, 450, 450], xpMul: 1.15 };

function compress(theme, idx) {
  if (!STAGE_TIME.on) return { spawn: theme.spawn, bosses: theme.bosses, xpMul: 1 };
  const end = theme.bosses[theme.bosses.length - 1].at;
  const f = Math.min(1, STAGE_TIME.target[idx] / end);
  return {
    spawn: theme.spawn.map((s) => ({ ...s, time: Math.round(s.time * f) })),
    bosses: theme.bosses.map((b) => ({ ...b, at: Math.round(b.at * f) })),
    xpMul: f < 1 ? STAGE_TIME.xpMul : 1,
  };
}

export function stageAt(n) {
  const i = Math.max(0, n - 1);
  const theme = THEMES[i % THEMES.length];
  const timed = compress(theme, i % THEMES.length);
  const loop = Math.floor(i / THEMES.length);
  const m = STAGE_MUL[i % THEMES.length];
  const k = (key) => m[key] * LOOP[key] ** loop;
  return {
    n,
    ...theme,
    title: loop > 0 ? `${theme.name} · 噩梦${loop > 1 ? ' ' + loop : ''}` : theme.name,
    hpMul: k('hp'),
    dmgMul: k('dmg'),
    spawnMul: k('spawn'),
    reward: Math.min(STAGE_REWARD.cap, STAGE_REWARD.clear + STAGE_REWARD.perStage * i),
    firstClearMul: n <= STAGE_REWARD.firstClearStages ? STAGE_REWARD.firstClearMul : 1,
    spawn: timed.spawn,
    bosses: timed.bosses,
    xpMul: timed.xpMul,
    duration: timed.bosses[timed.bosses.length - 1].at,
  };
}

// 元素环境的文字说明，例如 "电 +30% · 水 +20% · 火 -20%"
export function biasText(bias, names) {
  return Object.entries(bias)
    .sort((a, b) => b[1] - a[1])
    .map(([el, m]) => `${names[el] ?? el} ${m >= 1 ? '+' : '-'}${Math.round(Math.abs(m - 1) * 100)}%`)
    .join(' · ');
}
