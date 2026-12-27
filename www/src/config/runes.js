// 元素核心（负责人 2026-12-24 批准的第二步：带三枚、每枚只强化一种元素、白绿蓝紫橙、随机词缀、分解和重洗）。数值全部是首测值（REVIEW）。
//   - 三枚要是不同的元素：同一种元素只算一枚，不会越叠越高；想每局颜色多一点，也是带得杂更划算。
//   - 词缀分三档，档越高给得越多；数字全是写死的整数，不出小数。评分 = 每条的档数相加 × 10，两枚比一眼就知道哪枚好。
//   - 「伤害」这一条和研修、力量天赋加在一起最多 +30%（RUNE.cap），到顶就不再加；其他几条不加伤害，给的是方向：
//     更容易抽到这个元素、主角按钮转得快、这个元素自己的特性、学会以后更耐打 / 跑得快 / 升得快。
//   - 特性走研修 Lv11～15 已经验证过的那九个口子（config/study.js STUDY_TRAITS），元素职责不变：光不穿透、只有暗会吸。
//   - 掉落：每张图每天第一次通关必掉一枚，第一次通关某一关也必掉一枚；是这张图加成的两种元素之一。没有核心也能通关。
//   - 不卖核心、不卖重洗（D17）。橙色的专属效果是第三步，要美术，现在橙色只是词缀最多、档最高。
// 名字：代码里叫 rune；cores 是「风暴晶核」（钱包），别混。
/**
 * @module M08
 * @feature ES-RUNE-01.a
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 纯数据和纯函数，不碰存档；随机只用传进来的函数；同一枚核心上不会有两条一样的词缀
 * @depends config/study.js STUDY_TRAITS
 * @verify tools/test/check-runes.mjs
 * @evidence pending
 * @completed pending
 */
import { num } from '../core/num.js';
import { ELEMENTS, MAIN_ELEMENTS } from './elements.js';
import { LEVEL_COLORS } from './game.js';

export const RUNE = {
  slots: 3,
  bag: 60,       // 背包最多几枚，带着的不算；满了的先放待领取，不替玩家分解（T-123）
  cap: 0.3,      // 伤害：研修 + 力量天赋 + 核心，加起来最多
};

// 五档。lines 几条词缀；steps 每条是一 / 二 / 三档的权重；scrap 分解给几枚这个元素的碎片；reroll 重洗一条要几枚
export const TIERS = [
  { name: '白', color: LEVEL_COLORS[0], lines: 1, steps: [80, 20, 0], scrap: 5, reroll: 10 },
  { name: '绿', color: LEVEL_COLORS[1], lines: 2, steps: [60, 35, 5], scrap: 10, reroll: 15 },
  { name: '蓝', color: LEVEL_COLORS[2], lines: 3, steps: [40, 45, 15], scrap: 20, reroll: 25 },
  { name: '紫', color: LEVEL_COLORS[3], lines: 4, steps: [20, 50, 30], scrap: 40, reroll: 40 },
  { name: '橙', color: LEVEL_COLORS[4], lines: 5, steps: [0, 50, 50], scrap: 80, reroll: 60 },
];
const ODDS = [[40, 35, 18, 6, 1], [5, 30, 38, 21, 6]]; // 第 1 关、第 14 关各档的权重，中间按关数推

// 这个元素自己的特性，三档各加百分之几（倍数加在研修特性上）
const TRAIT = {
  fire: ['灼烧时间', [10, 15, 20]],
  water: ['潮湿时间', [10, 15, 20]],
  ice: ['寒冷保留', [10, 15, 20]],
  thunder: ['跳跃距离', [6, 9, 12]],
  wind: ['旋风大小', [3, 5, 7]],
  earth: ['眩晕时间', [6, 9, 12]],
  poison: ['中毒时间', [10, 15, 20]],
  light: ['主光束打精英首领', [4, 6, 8]],
  void: ['黑洞拉小怪', [8, 12, 16]],
};

// 词缀：v 三档的数；short 格子里的短句；long 详情里的整句；mod 学会这个元素以后才算的基础属性
const pct = (sign) => (n) => `${sign}${n}%`;
const up = pct('+'), down = pct('-');
const LINES = {
  dmg: { v: [4, 7, 10], short: (n) => `伤害 ${up(n)}`, long: (n, el) => `${el}技能伤害 ${up(n)}` },
  trait: { v: null, short: (n, el, k) => `${TRAIT[k][0]} ${up(n)}`, long: (n, el, k) => `${TRAIT[k][0]} ${up(n)}` },
  card: { v: [40, 70, 100], short: (n) => `更容易抽到 ${up(n)}`, long: (n, el) => `升级时更容易抽到${el}技能 ${up(n)}` },
  main: { v: [6, 9, 12], short: (n) => `主角按钮冷却 ${down(n)}`, long: (n, el) => `${el}当主角时，按钮冷却 ${down(n)}` },
  hp: { v: [4, 6, 8], short: (n) => `生命 +${num(n)}`, long: (n, el) => `学会${el}以后，最大生命 +${num(n)}`, mod: (n) => (s) => { s.maxHp += n; } },
  guard: { v: [2, 3, 4], short: (n) => `受伤 ${down(n)}`, long: (n, el) => `学会${el}以后，受到的伤害 ${down(n)}`, mod: (n) => (s) => { s.takenMul *= 1 - n / 100; } },
  speed: { v: [2, 3, 4], short: (n) => `移动速度 ${up(n)}`, long: (n, el) => `学会${el}以后，移动速度 ${up(n)}`, mod: (n) => (s) => { s.moveSpeed *= 1 + n / 100; } },
  xp: { v: [3, 4, 6], short: (n) => `经验 ${up(n)}`, long: (n, el) => `学会${el}以后，经验 ${up(n)}`, mod: (n) => (s) => { s.xpMul += n / 100; } },
};
export const LINE_KEYS = Object.keys(LINES);
export const RUNE_ELEMENTS = Object.keys(TRAIT);

export const elOf = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el];
export const tierOf = (r) => TIERS[r.q - 1];
export const runeName = (r) => `${tierOf(r).name} · ${elOf(r.el).name}核心`;
export const scoreOf = (r) => r.l.reduce((n, [, s]) => n + s, 0) * 10;

// 一条词缀在某一档的数
export function valueOf(el, [key, step]) {
  return (key === 'trait' ? TRAIT[el][1] : LINES[key].v)[step - 1];
}
// 对比、重洗预告用（T-124）：词缀叫什么、数怎么写
const KIND = { dmg: '伤害', card: '更容易抽到', main: '主角按钮冷却', hp: '生命', guard: '受伤', speed: '移动速度', xp: '经验' };
export const lineKind = (el, key) => KIND[key] || TRAIT[el][0];
export const lineNum = (key, n) => (!n ? '0' : key === 'hp' ? `+${num(n)}` : `${key === 'main' || key === 'guard' ? '−' : '+'}${n}%`);
// 这一档的核心能洗出来的几档数，例如 [4, 7]（白色洗不出三档）
export const lineSteps = (el, key, q) => [1, 2, 3].filter((s) => TIERS[q - 1].steps[s - 1] > 0).map((s) => valueOf(el, [key, s]));
export function lineText(el, line, short = false) {
  return LINES[line[0]][short ? 'short' : 'long'](valueOf(el, line), elOf(el).name, el);
}
// 「学会以后」那几条换成主角属性的修正；其他的返回 null
export function lineMod(el, line) {
  const d = LINES[line[0]];
  return d.mod ? d.mod(valueOf(el, line)) : null;
}

function pick(weights, rnd) {
  let x = rnd() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) < 0) return i;
  return 0;
}

// 第 n 关各档的权重
export function oddsAt(n) {
  const k = Math.min(1, Math.max(0, (n - 1) / 13));
  return ODDS[0].map((a, i) => a + (ODDS[1][i] - a) * k);
}
export const rollTier = (n, rnd) => pick(oddsAt(n), rnd) + 1;

// 抽一条词缀：不和 have 里的重复；not = 重洗前的那一条，不会原样洗回来
export function rollLine(q, have, rnd, not = null) {
  const keys = LINE_KEYS.filter((k) => !have.includes(k));
  const steps = TIERS[q - 1].steps;
  for (;;) {
    const line = [keys[Math.floor(rnd() * keys.length)], pick(steps, rnd) + 1];
    if (!not || line[0] !== not[0] || line[1] !== not[1]) return line;
  }
}

export function rollRune(el, q, rnd) {
  const l = [];
  while (l.length < TIERS[q - 1].lines) l.push(rollLine(q, l.map(([k]) => k), rnd));
  return { el, q, l: l.sort((a, b) => LINE_KEYS.indexOf(a[0]) - LINE_KEYS.indexOf(b[0])) };
}
