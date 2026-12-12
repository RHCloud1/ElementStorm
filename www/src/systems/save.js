// 本地存档（localStorage JSON，带版本号）。目前只存金币；P3/P4 再加关卡进度、角色、养成。
// 用法：Save.gold、Save.addGold(n)、Save.spendGold(n) → 是否成功、Save.flush() 立即写盘（加减金币会自动延迟写盘）。
import { GOLD } from '../config/economy.js';

const KEY = 'es.save';
const VERSION = 1;

function fresh() {
  return { v: VERSION, gold: GOLD.startGold, characters: [] };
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
