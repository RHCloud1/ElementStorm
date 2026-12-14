// 通用对象池：对象创建一次后反复使用，避免频繁 new/destroy 导致卡顿。
//
//   const pool = new Pool(() => scene.add.image(0, 0, 'tex'), 200);
//   const obj = pool.obtain();   // 池满返回 null
//   pool.release(obj);
//   pool.forEachActive(fn);      // 遍历在用对象（遍历中可安全 release）
//
// 被池管理的 Phaser 对象：obtain 时 setActive(true).setVisible(true)，
// release 时 setActive(false).setVisible(false)。

export class Pool {
  static drops = 0;
  static dropsBy = {}; // 池名字 -> 丢弃次数（创建后设置 pool.name）

  constructor(factory, max) {
    this.factory = factory;
    this.max = max;
    this.free = [];
    this.active = [];
  }

  get size() {
    return this.active.length;
  }

  obtain() {
    let obj = this.free.pop();
    if (!obj) {
      if (this.active.length >= this.max) {
        Pool.drops++; // 池满丢弃次数（设计指导 §6 平衡表的"池丢弃数"）
        const k = this.name || 'other';
        Pool.dropsBy[k] = (Pool.dropsBy[k] || 0) + 1;
        return null;
      }
      obj = this.factory();
    }
    obj._poolIndex = this.active.length;
    this.active.push(obj);
    if (obj.setActive) obj.setActive(true).setVisible(true);
    return obj;
  }

  release(obj) {
    const i = obj._poolIndex;
    if (i === undefined || i < 0 || this.active[i] !== obj) return; // 已释放
    // 与末尾交换后弹出，O(1)
    const last = this.active.pop();
    if (last !== obj) {
      this.active[i] = last;
      last._poolIndex = i;
    }
    obj._poolIndex = -1;
    if (obj.setActive) obj.setActive(false).setVisible(false);
    this.free.push(obj);
  }

  // 倒序遍历，回调里 release 当前对象不会跳过其他对象
  forEachActive(fn) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const obj = this.active[i];
      if (obj) fn(obj);
    }
  }

  releaseAll() {
    this.forEachActive((obj) => this.release(obj));
  }
}
