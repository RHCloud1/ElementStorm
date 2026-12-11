// 空间网格：每帧把敌人按坐标放进格子，查询"某点附近的敌人"时只看周围格子。
// 每帧先 clear() 再 insert() 所有敌人。对象需要有 x、y 属性。

export class SpatialGrid {
  constructor(cellSize) {
    this.cellSize = cellSize;
    this.cells = new Map();   // key -> 对象数组
    this.used = [];           // 本帧用过的数组，clear 时清空复用
  }

  _key(cx, cy) {
    // 坐标偏移到正数区间后拼成一个整数键
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  clear() {
    for (const arr of this.used) arr.length = 0;
    this.used.length = 0;
  }

  insert(obj) {
    const cx = Math.floor(obj.x / this.cellSize);
    const cy = Math.floor(obj.y / this.cellSize);
    const key = this._key(cx, cy);
    let arr = this.cells.get(key);
    if (!arr) {
      arr = [];
      this.cells.set(key, arr);
    }
    if (arr.length === 0) this.used.push(arr);
    arr.push(obj);
  }

  // 把 (x,y) 半径 r 范围内**可能**相交的对象放进 out（按格子粗筛，调用方再精确判断距离）
  queryRadius(x, y, r, out) {
    out.length = 0;
    const cs = this.cellSize;
    const x0 = Math.floor((x - r) / cs);
    const x1 = Math.floor((x + r) / cs);
    const y0 = Math.floor((y - r) / cs);
    const y1 = Math.floor((y + r) / cs);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = this.cells.get(this._key(cx, cy));
        if (!arr || arr.length === 0) continue;
        for (let i = 0; i < arr.length; i++) out.push(arr[i]);
      }
    }
    return out;
  }

  // 精确查询：返回圆内（考虑对象自身 radius）的对象
  queryCircle(x, y, r, out) {
    const tmp = this._tmp || (this._tmp = []);
    this.queryRadius(x, y, r + 32, tmp);
    out.length = 0;
    for (const o of tmp) {
      if (!o.active) continue;
      const rr = r + (o.radius || 0);
      const dx = o.x - x;
      const dy = o.y - y;
      if (dx * dx + dy * dy <= rr * rr) out.push(o);
    }
    return out;
  }

  // 定期清理长期为空的格子，防止 Map 无限增长（玩家一直往一个方向跑时）
  prune() {
    if (this.cells.size < 4096) return;
    for (const [k, arr] of this.cells) {
      if (arr.length === 0) this.cells.delete(k);
    }
  }
}
