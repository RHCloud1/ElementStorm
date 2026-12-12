// 本地存档（localStorage JSON，带版本号；用户：暂时不做云服务，每次进去可以接着上次的玩）。
// 存：金币、关卡进度（unlocked 已解锁到第几关、best 每关最好成绩）、上次选的关卡 / 主武器、进行中的一局（run，见 systems/run-save.js）。
// 用法：Save.gold、Save.addGold(n)、Save.spendGold(n) → 是否成功、Save.flush() 立即写盘（加减金币会自动延迟写盘）；
//       Save.unlocked、Save.clearStage(n, record) → 是否首通、Save.best(n)、Save.run / Save.setRun(snap)。
import { GOLD } from '../config/economy.js';

const KEY = 'es.save';
const VERSION = 1;

function fresh() {
  return { v: VERSION, gold: GOLD.startGold, characters: [], unlocked: 1, best: {}, lastStage: 1, lastMain: 'laser', run: null };
}

class SaveStore {
  constructor() {
    this.data = fresh();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && d.v === VERSION) this.data = { ...fresh(), ...d };
      }
    } catch (e) { /* 隐私模式 / 数据损坏：用新存档 */ }
    this.dirty = false;
  }

  get gold() {
    return Math.floor(this.data.gold);
  }

  addGold(n) {
    if (!(n > 0)) return;
    this.data.gold += n;
    this.markDirty();
  }

  spendGold(n) {
    if (this.data.gold < n) return false;
    this.data.gold -= n;
    this.flush(); // 花钱立即写盘
    return true;
  }

  // ---- 关卡进度 ----
  get unlocked() {
    return this.data.unlocked || 1;
  }

  best(n) {
    return this.data.best[n] || null;
  }

  // 记录一局成绩（通关或失败都记最好存活时间 / 击杀）；通关解锁下一关。返回是否首次通关
  record(n, { time, kills, cleared }) {
    const b = this.data.best[n] || { time: 0, kills: 0, cleared: false };
    const first = cleared && !b.cleared;
    b.time = Math.max(b.time, Math.floor(time));
    b.kills = Math.max(b.kills, kills);
    b.cleared = b.cleared || !!cleared;
    this.data.best[n] = b;
    if (cleared) this.data.unlocked = Math.max(this.unlocked, n + 1);
    this.flush();
    return first;
  }

  setLast(stage, main) {
    this.data.lastStage = stage;
    this.data.lastMain = main;
    this.markDirty();
  }

  // ---- 进行中的一局（继续游戏）----
  get run() {
    return this.data.run || null;
  }

  // snap = null 表示这一局结束了（死亡 / 通关 / 退出）
  setRun(snap, now = false) {
    this.data.run = snap;
    if (now) this.flush();
    else this.markDirty();
  }

  markDirty() {
    if (this.dirty) return;
    this.dirty = true;
    setTimeout(() => this.flush(), 2000);
  }

  flush() {
    this.dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* 忽略 */ }
  }
}

export const Save = new SaveStore();

// 切到后台 / 关闭页面前立刻写盘（安卓 WebView 切后台也会触发 visibilitychange）
try {
  document.addEventListener('visibilitychange', () => { if (document.hidden) Save.flush(); });
  window.addEventListener('pagehide', () => Save.flush());
} catch (e) { /* 非浏览器环境 */ }
