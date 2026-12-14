// 性能监控（设计指导 v2 §15，ES-PERF-03）：每帧记一笔（帧间隔、逻辑耗时），算 FPS / P50 / P95 / 最大值 / 卡顿次数 / 最卡的几帧，
// 同屏怪数峰值、屏幕外怪数、粒子数、对象池丢弃、反应预算截断。测试版（DEBUG_PANEL）里：
//   HUD 右上一行小字（暂停菜单底部「性能面板」开关，存在 Save.data.perfHud）；结算战报多一行性能汇总。
// 逻辑耗时 = GameScene.update 里各系统的耗时（不含渲染）；帧间隔 = 浏览器给的 delta（含渲染，真机看这个）。
// 只用 performance.now 计时，不影响结算。
/**
 * @module M09
 * @feature ES-PERF-03
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 每帧记录、环形缓冲 WINDOW 帧；summary() 纯数据；只在测试版显示；不影响结算
 * @depends GameScene.update, core/pool.drops, systems/reactions.skipped
 * @verify tools/test/check-perf.mjs（monitor）
 * @evidence pending
 * @completed pending
 */
import { Pool } from '../core/pool.js';

const WINDOW = 600;     // 最近多少帧（约 10 秒）
const SPIKE_MS = 50;    // 帧间隔超过这个算卡顿

export class PerfMonitor {
  constructor(gs) {
    this.gs = gs;
    this.frameMs = new Float32Array(WINDOW);
    this.logicMs = new Float32Array(WINDOW);
    this.i = 0;
    this.n = 0;
    this.spikes = 0;
    this.worst = [];      // [{ t, ms }] 最卡的 5 帧（整局）
    this.peakEnemies = 0;
    this.drops0 = Pool.drops;
  }

  frame(deltaMs, logicMs) {
    this.frameMs[this.i] = deltaMs;
    this.logicMs[this.i] = logicMs;
    this.i = (this.i + 1) % WINDOW;
    if (this.n < WINDOW) this.n++;
    const gs = this.gs;
    if (deltaMs > SPIKE_MS) {
      this.spikes++;
      const t = gs.run ? +gs.run.time.toFixed(1) : 0;
      this.worst.push({ t, ms: Math.round(deltaMs) });
      this.worst.sort((a, b) => b.ms - a.ms);
      if (this.worst.length > 5) this.worst.length = 5;
    }
    const ne = gs.enemies ? gs.enemies.pool.active.length : 0;
    if (ne > this.peakEnemies) this.peakEnemies = ne;
  }

  static pct(arr, n, p) {
    if (!n) return 0;
    const a = Array.from(arr.subarray(0, n)).sort((x, y) => x - y);
    return a[Math.min(n - 1, Math.floor(n * p))];
  }

  summary() {
    const n = this.n;
    const avg = n ? this.frameMs.subarray(0, n).reduce((a, b) => a + b, 0) / n : 0;
    const gs = this.gs;
    return {
      fps: avg ? Math.round(1000 / avg) : 0,
      frameP50: +PerfMonitor.pct(this.frameMs, n, 0.5).toFixed(1),
      frameP95: +PerfMonitor.pct(this.frameMs, n, 0.95).toFixed(1),
      logicP50: +PerfMonitor.pct(this.logicMs, n, 0.5).toFixed(2),
      logicP95: +PerfMonitor.pct(this.logicMs, n, 0.95).toFixed(2),
      logicMax: +Math.max(0, ...this.logicMs.subarray(0, n)).toFixed(1),
      spikes: this.spikes,
      worst: this.worst.slice(),
      enemies: gs.enemies ? gs.enemies.pool.active.length : 0,
      offscreen: gs.enemies ? gs.enemies.offscreen || 0 : 0,
      peakEnemies: this.peakEnemies,
      drops: Pool.drops - this.drops0,
      reactionSkipped: gs.combat ? gs.combat.reactions.skipped : 0,
      mergedNumbers: gs.combat ? gs.combat.mergedNumbers : 0,
    };
  }

  // HUD 一行
  hudText() {
    const s = this.summary();
    return `${s.fps}fps 帧P95 ${s.frameP95}ms 逻辑P95 ${s.logicP95}ms 怪${s.enemies}(外${s.offscreen}) 卡顿${s.spikes}`;
  }
}
