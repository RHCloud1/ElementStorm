// 主线元素能量（T-013，Codex D18 §2；数值在 config/energy.js）。
//   - 存档 Save.data.energy = { value, at（恢复计时基准，毫秒）, free: { 关卡号: 1 }（首战免费已用）, charge: { runId, stage, cost, refunded } }
//   - sync(now)：按整 6 分钟补点数，保留不足 6 分钟的余量；满了不存时间；时钟回拨不倒扣、不多发
//     T-042：回拨时基准不动（回到原时点前不恢复，回去后余量照算，来回拨不多发）；回拨超过 rollbackCapMs → 基准拉回现在（防误设未来后长期锁死）
//   - costFor(n)：第 1 关首通前 0；某关第一次开战 0（历史已通关的关视为用过）；其余 10
//   - charge(gs)：开局后第一帧（可操作时）扣款或登记免费；同一局只记一次（run.energyDone 跟快照走，续局 / 复活不再扣）
//   - refund(gs)：扣过费的主线局最终战败（不再复活）返 5，最多补到上限；免费局、胜利、主动放弃、通关后无尽死亡都不返；同一局只返一次
//   - T-041 战败登记：死亡时（结算页还能复活）在 charge 上记 defeat（和清快照同一次写盘）；复活立刻取消；
//     结算页被关掉（重启后这一局已没法复活）→ 下次进主菜单 settleDefeat 补返一次。没有登记的（普通中断、无快照）不推断战败
/**
 * @module M08
 * @feature ES-ENERGY-01
 * @owner Claude（主要开发者，直接推 main；设计 Codex）
 * @status REVIEW
 * @contract 见文件头；零能量时独立无尽 / 训练场 / 免费关卡仍可进
 * @depends systems/save, GameScene.step / settle, MenuScene.startStage
 * @verify tools/test/check-energy.mjs
 * @evidence pending
 * @completed pending
 */
import { ENERGY } from '../config/energy.js';
import { Save } from './save.js';

export const Energy = {
  clock: null, // 测试用：() => 毫秒；平时 Date.now

  now() { return this.clock ? this.clock() : Date.now(); },

  data() {
    let e = Save.data.energy;
    if (!e || typeof e !== 'object') e = Save.data.energy = { value: ENERGY.max, at: this.now(), free: {}, charge: null };
    if (!e.free) e.free = {};
    return e;
  },

  get max() { return ENERGY.max; },

  sync(now = this.now()) {
    const e = this.data();
    const max = ENERGY.max;
    if (e.value >= max) { e.at = now; return e.value; } // 满了不存时间
    if (!Number.isFinite(e.at)) { e.at = now; return e.value; }
    if (now < e.at) { // 时钟回拨：不倒扣、不多发
      if (e.at - now > ENERGY.rollbackCapMs) { e.at = now; Save.markDirty(); }
      return e.value;
    }
    const n = Math.floor((now - e.at) / ENERGY.regenMs);
    if (n > 0) {
      e.value = Math.min(max, e.value + n);
      e.at = e.value >= max ? now : e.at + n * ENERGY.regenMs; // 保留余量；满了不存时间
      Save.markDirty();
    }
    return e.value;
  },

  get value() { return this.sync(); },

  // 距离下一点（毫秒）；满了 0
  nextIn(now = this.now()) {
    const e = this.data();
    this.sync(now);
    if (e.value >= ENERGY.max) return 0;
    return Math.max(0, e.at + ENERGY.regenMs - now);
  },

  // 还要多久才够 need 点（毫秒）
  timeFor(need, now = this.now()) {
    const v = this.sync(now);
    if (v >= need) return 0;
    return this.nextIn(now) + (need - v - 1) * ENERGY.regenMs;
  },

  freeUsed(n) {
    const b = Save.best(n);
    return !!(this.data().free[n] || (b && b.cleared));
  },

  // 这一关这次开战要扣多少
  costFor(n) {
    if (!ENERGY.enabled) return 0;
    const b1 = Save.best(1);
    if (!(b1 && b1.cleared) && n === 1) return 0; // 第一关首通前不限重试
    if (!this.freeUsed(n)) return 0;              // 新关卡编号首次开战免费
    return ENERGY.cost;
  },

  canStart(n) { return this.costFor(n) <= this.value; },

  // 开局后第一帧：扣款或登记免费。主线正常开局才算（训练场 / 独立无尽 / 续局都不扣）
  charge(gs) {
    const run = gs.run;
    if (run.energyDone) return null;
    run.energyDone = true;
    if (gs.trial || gs.solo || gs.resumeSnap || !ENERGY.enabled) return null;
    const n = gs.stageN;
    const cost = this.costFor(n);
    const e = this.data();
    this.sync();
    if (cost === 0 && n !== 1 && !this.freeUsed(n)) e.free[n] = 1; // 登记首战免费（第一关首通前不登记，通关后才开始收费）
    if (cost > 0) {
      const wasFull = e.value >= ENERGY.max;
      e.value = Math.max(0, e.value - cost);
      if (wasFull) e.at = this.now(); // 从满额扣下来：恢复从现在算
      e.charge = { runId: run.id, stage: n, cost, refunded: false };
    }
    run.energyCost = cost;
    Save.flush();
    return cost;
  },

  // 这一局最终战败能不能返（结算页提示用）
  refundable(gs) {
    const run = gs.run;
    const c = this.data().charge;
    return !!(c && c.runId === run.id && !c.refunded && run.over && !run.victory && !run.endless && !gs.trial && !gs.solo);
  },

  // 结算页提示：现在离开能返多少（到上限为止；不能返 = null）
  refundAmount(gs) {
    if (!this.refundable(gs)) return null;
    return Math.max(0, Math.min(ENERGY.refund, ENERGY.max - this.sync()));
  },

  // 最终战败（离开结算页、不再复活）时调；返回返还的点数
  refund(gs) {
    if (!this.refundable(gs)) return 0;
    return this.give(this.data().charge);
  },

  give(c) {
    const e = this.data();
    this.sync();
    const before = e.value;
    e.value = Math.min(ENERGY.max, e.value + ENERGY.refund);
    if (e.value >= ENERGY.max) e.at = this.now();
    c.refunded = true;
    c.defeat = false;
    Save.flush();
    return e.value - before;
  },

  // 死亡、结算页还能复活：登记待返（GameScene.endRun 清快照前调，同一次写盘）
  markDefeat(gs) {
    if (!this.refundable(gs)) return;
    this.data().charge.defeat = true;
  },

  // 复活：取消待返（再死重新登记）
  clearDefeat(gs) {
    const c = this.data().charge;
    if (!c || c.runId !== gs.run.id || !c.defeat) return;
    c.defeat = false;
    Save.flush();
  },

  // 主菜单：上一局死在结算页时关了应用 → 补返一次。返回返还的点数（没有 = 0）
  settleDefeat() {
    const c = this.data().charge;
    if (!c || !c.defeat || c.refunded) return 0;
    return this.give(c);
  },
};
