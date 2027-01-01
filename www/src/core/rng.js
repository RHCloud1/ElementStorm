// 随机源（设计指导 v2 §14 Core / Random）：逻辑随机和表现随机分开。
//   rand()    逻辑随机：会影响结算的一切（暴击、刷怪位置、怪的行为、Boss 技能落点、掉落、升级卡、技能选目标）。
//             带种子、可复现：同一种子 + 同样的操作 = 同样的结果（每日挑战、平衡对照、Bug 复现都靠它）。
//   fxRand()  表现随机：只影响画面和声音（粒子、闪电折线、飘字抖动、音高微调）。不带种子，用多少次都不会改变逻辑随机的序列，
//             所以"低特效"少放粒子也不会改变战斗结算（蓝图：特效强度不影响结算）。
// 规则：www/src 里不再直接写 Math.random（CI 的 check-rng 会查）；拿不准算哪种时按逻辑随机处理。
// 种子：GameScene 开局时 Rng.seed(run.seed)；进行中一局的快照存 Rng.state()，继续游戏时 Rng.setState() 接上（读档不能重抽升级卡）。
/**
 * @module M13
 * @feature ES-CORE-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 同一种子 + 同样输入 → 逻辑结果一致；表现随机的调用次数不影响逻辑结果；快照恢复后逻辑随机序列接着走
 * @depends —
 * @verify tools/test/check-core.mjs（rng）、tools/test/ci.sh（源码里没有裸 Math.random）
 * @evidence pending
 * @completed pending
 */

// mulberry32：32 位状态，够快、分布够用；状态就是一个整数，存档方便
class Stream {
  constructor(seed) {
    this.seed(seed);
  }

  seed(s) {
    this.s = (s >>> 0) || 0x9e3779b9;
    this.calls = 0;
  }

  next() {
    this.calls++;
    let a = (this.s = (this.s + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

// 新种子（不可复现的来源，只在开局取一次）
export function newSeed() {
  return (Math.random() * 4294967296) >>> 0;
}

const logic = new Stream(newSeed());

export const Rng = {
  get calls() { return logic.calls; }, // 测试读取：逻辑随机用了多少次
  seed(s) { logic.seed(s); },
  state() { return logic.s >>> 0; },
  setState(s) { if (Number.isFinite(s)) logic.s = s | 0; },
};

// 逻辑随机 [0, 1)
export function rand() {
  return logic.next();
}

// 单独的一条随机：同一个种子永远抽出同一串，不动战斗那一条（秘境掉落用）
export function streamOf(seed) {
  const s = new Stream(seed);
  return () => s.next();
}

// 这一局里某一种奖励专用的一条：只看开局种子和名字，和打的过程、别的奖励都没关系（种子进快照，续局还是同一条）
export function rewardStream(seed, name) {
  let h = (seed ^ 0x51ed270b) | 0;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ (h >>> 15) ^ name.charCodeAt(i), 0x9e3779b1);
  return streamOf(h ^ (h >>> 13));
}

// 表现随机 [0, 1)
export function fxRand() {
  return Math.random();
}
