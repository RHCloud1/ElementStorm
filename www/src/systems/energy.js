// 主线元素能量（T-013，Codex D18 §2；数值在 config/energy.js）。
//   - 存档 Save.data.energy = { value, at（恢复计时基准，毫秒）, daily: { day, used: { 地图序号: 1 } }（今天的免费次数，用掉 = 通关或直接领）,
//     noAsk（选过「照样开战」的日期，当天不再问）, charge: { runId, stage, cost, refunded } }；旧字段 free（首战免费）不再用，留着给旧版本读
//   - sync(now)：按整 6 分钟补点数，保留不足 6 分钟的余量；满了不存时间；时钟回拨不倒扣、不多发
//     T-042：回拨时基准不动（回到原时点前不恢复，回去后余量照算，来回拨不多发）；回拨超过 rollbackCapMs → 基准拉回现在（防误设未来后长期锁死）
//     T-066（Codex D21）：回拨超过上限时不再把「拉回的那段」当新流逝：基准跟着往回挪（余量保留、不锁），回拨量记进 e.gap = { to, owed }；
//       之后时钟拨回去（越过 gap.to）时基准同样往前挪 min(欠的, 这次跳过的)，所以回拨→还原不多给，期间真实等待照常恢复。
//       同一进程里另用单调时钟（performance.now）对比：墙上时间比真实时间多走 / 少走超过 2 秒 = 手动改时间，直接按差值挪基准
//       （往前多走只在有回拨欠账时才抵，没有欠账时可能是手机休眠，照常算）。满额时回拨也记欠账（防满额回拨→扣费→还原）。
//       限制：离线、重启时又改了时间，无法区分「拨回去」和「真等了这么久」，按 min(欠的, 离上次打开的时间) 抵，最多损失这一段。
//       e.last = 上次同步的墙上时间（不单独写盘，跟着下次写盘走）。
//   - costFor(n)：没通关过的关 0；这张图今天还没通关过 0；其余 10（负责人 12-24，config/farm.js）
//   - deal(n)：这一局的条件 { why, cost, mul }：free 今天第一次（碎片 ×2）/ first 没通关过的关 / paid 扣能量 / none 能量不够（不掉碎片，照样能打）
//   - charge(gs)：开局后第一帧（可操作时）按 deal 扣款，定下 run.loot（systems/farm.js）；同一局只记一次（run.energyDone 跟快照走，续局 / 复活不再扣）
//   - refund(gs)：扣过费的主线局最终战败（不再复活）返 5，最多补到上限；免费局、胜利、主动放弃、通关后无尽死亡都不返；同一局只返一次
//   - T-041 战败登记：死亡时（结算页还能复活）在 charge 上记 defeat（和清快照同一次写盘）；复活立刻取消；
//     结算页被关掉（重启后这一局已没法复活）→ 下次进主菜单 settleDefeat 补返一次。没有登记的（普通中断、无快照）不推断战败
/**
 * @module M08
 * @feature ES-ENERGY-01
 * @owner Claude（主要开发者，直接推 main；设计 Codex）
 * @status REVIEW
 * @contract 见文件头；零能量时所有关卡仍可进（要扣能量的关不掉碎片）
 * @depends systems/save, GameScene.step / settle, MenuScene.startStage
 * @verify tools/test/check-energy.mjs
 * @evidence pending
 * @completed pending
 */
import { ENERGY } from '../config/energy.js';
import { FARM, dropsOf, mapOf } from '../config/farm.js';
import { Save } from './save.js';
import { Daily } from './daily.js';
import { Hunt } from './hunt.js';

const MONO_TOL = 2000; // 墙上时间和单调时间差超过 2 秒才算改了时间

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

  // 单调时钟（同一进程内的真实流逝）；测试只设了墙上时钟 clock 时不用（按跨进程的规则算），也可以单独设 monoClock
  mono() {
    if (this.monoClock) return this.monoClock();
    if (this.clock) return null;
    return typeof performance !== 'undefined' ? performance.now() : null;
  },

  // 记一次回拨：欠账 += back；已结算到的墙上时间记在 gap.to
  rollback(e, now, back, settledTo) {
    const g = e.gap || (e.gap = { to: settledTo, owed: 0 });
    g.to = Math.max(g.to, settledTo);
    g.owed += back;
    this.stats.rollbacks++;
    Save.markDirty();
  },

  // 拨回去：基准往前挪 shift（不超过欠账），欠账清完就去掉
  restore(e, shift) {
    const g = e.gap;
    const s = Math.max(0, Math.min(g.owed, shift));
    if (e.value < ENERGY.max) e.at += s;
    g.owed -= s;
    if (g.owed <= 0) e.gap = null;
    this.stats.restored += s;
    Save.markDirty();
  },

  stats: { rollbacks: 0, restored: 0 }, // 测试读取

  sync(now = this.now()) {
    const e = this.data();
    const max = ENERGY.max;
    if (!Number.isFinite(e.at)) e.at = now;
    if (!Number.isFinite(e.last)) e.last = e.at;
    const last = e.last;
    // 1) 同一进程：墙上时间和单调时间对不上 = 手动改了时间（T-066）
    const mono = this.mono();
    let handled = false;
    if (mono !== null && this._mono !== null && this._mono !== undefined && this._wall !== null && this._wall !== undefined) { // 上一次也有单调时钟才比（切换测试时钟时不会拿旧值乱比）
      const drift = (now - this._wall) - (mono - this._mono);
      if (drift < -MONO_TOL) { this.rollback(e, now, -drift, last); if (e.value < max) e.at += drift; }
      else if (drift > MONO_TOL && e.gap) this.restore(e, drift);
      handled = true;
    }
    this._wall = now;
    this._mono = mono;
    e.last = now;
    // 2) 跨进程 / 只有墙上时钟：和上次同步的时间比
    if (!handled) {
      if (e.gap && now >= e.gap.to && now > last) this.restore(e, now - last); // 越过回拨前的时间 = 拨回去了
      else if (now < last && (e.value >= max || last - now > ENERGY.rollbackCapMs)) {
        this.rollback(e, now, last - now, last);
        if (e.value < max) e.at -= last - now; // 基准跟着往回挪：余量保留、不锁
      } else if (e.value < max && e.at - now > ENERGY.rollbackCapMs) { // 旧档 / 旧版本留下的基准在很远的将来：同样当回拨处理
        this.rollback(e, now, e.at - now, e.at);
        e.at = now;
      }
    }
    if (e.value >= max) { e.at = now; return e.value; } // 满了不存时间
    if (now < e.at) return e.value; // 上限内的回拨：基准不动，回到原时点前不恢复（T-042）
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

  today() { return Daily.key(this.now()); },

  // 今天的免费记录；日期往后走才换新的（把手机时间往回拨不会多给）
  daily() {
    const e = this.data(), day = this.today();
    if (!e.daily || typeof e.daily !== 'object' || !e.daily.used || day > e.daily.day) e.daily = { day, used: {} };
    return e.daily;
  },

  // 第 n 关所在的那张图，今天的免费次数还在不在
  freeToday(n) { return !this.daily().used[mapOf(n)]; },

  // 用掉 day 那天的免费次数（通关或直接领）；跨了零点的旧局不占新一天的次数。返回是否用成
  useFree(n, day = this.daily().day) {
    const d = this.daily(), i = mapOf(n);
    if (day !== d.day) return day < d.day; // 昨天开的局：昨天那次照算
    if (d.used[i]) return false;
    d.used[i] = 1;
    Save.markDirty();
    return true;
  },

  // 这一关现在开战的条件
  deal(n) {
    const b = Save.best(n), cost = this.costFor(n);
    if (cost > 0) return this.value >= cost ? { why: 'paid', cost, mul: 1 } : { why: 'none', cost, mul: 0 };
    return this.freeToday(n) ? { why: 'free', cost: 0, mul: FARM.freeMul } : { why: b && b.cleared ? 'paid' : 'first', cost: 0, mul: 1 };
  },

  // 这一关这次开战要扣多少
  costFor(n) {
    if (!ENERGY.enabled) return 0;
    const b = Save.best(n);
    if (!(b && b.cleared) || this.freeToday(n)) return 0;
    return ENERGY.cost;
  },

  canStart(n) { return this.costFor(n) <= this.value; }, // 够不够掉碎片（不够也能开战）

  // 能量不够时今天还要不要先问一声
  get noAsk() { return this.data().noAsk === this.today(); },
  skipAsk() { this.data().noAsk = this.today(); Save.markDirty(); },

  // 开局后第一帧：扣款或登记免费。主线正常开局才算（训练场 / 独立无尽 / 每日挑战 / 续局都不扣）
  charge(gs) {
    const run = gs.run;
    if (run.energyDone) return null;
    run.energyDone = true;
    if (gs.trial || gs.solo || gs.daily || gs.realm || gs.resumeSnap) return null;
    const n = gs.stageN;
    const e = this.data();
    this.sync();
    const deal = this.deal(n), cost = deal.why === 'paid' ? deal.cost : 0;
    run.loot = { why: deal.why, mul: deal.mul, day: this.daily().day, /* 用记录里的那天，不用手机上的：手机时间往回拨时两者不同，写手机的会被当成昨天开的局，免费的能一直刷 */ els: dropsOf(gs.stage), got: {}, turn: 0 };
    Hunt.begin(run); // 定向刷核心（T-125 试验）：这一局刷哪种、运气多少，开局定下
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
    return !!(c && c.runId === run.id && !c.refunded && run.over && !run.victory && !run.endless && !gs.trial && !gs.solo && !gs.daily && !gs.realm);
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
