// 管理玩家已拥有的技能（主武器激光 + 元素技能）。新增技能：在 REGISTRY 注册类，并在 config/weapons.js 加数值。
import { Aura } from './aura.js';
import { Laser } from './laser.js';
import { ChainLightning } from './chain.js';
import { Nova } from './nova.js';
import { Orbit } from './orbit.js';
import { Tornado } from './tornado.js';
import { WEAPONS } from '../config/weapons.js';

const REGISTRY = {
  aura: Aura,
  laser: Laser,
  chain: ChainLightning,
  nova: Nova,
  orbit: Orbit,
  tornado: Tornado,
};

export class WeaponManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.owned = new Map(); // id -> 实例
  }

  has(id) {
    return this.owned.has(id);
  }

  levelOf(id) {
    const w = this.owned.get(id);
    return w ? w.level : 0;
  }

  maxLevel(id) {
    return WEAPONS[id].levels.length;
  }

  // 所有已实现的技能 id（升级选项从这里挑）
  availableIds() {
    return Object.keys(REGISTRY);
  }

  add(id) {
    if (this.owned.has(id)) return this.levelUp(id);
    const Cls = REGISTRY[id];
    if (!Cls) throw new Error(`未知技能: ${id}`);
    this.owned.set(id, new Cls(this.ctx));
  }

  levelUp(id) {
    const w = this.owned.get(id);
    if (w && w.level < this.maxLevel(id)) w.level++;
  }

  // 融合（条件由 upgrades.js 判断）
  fuse(id, element) {
    const w = this.owned.get(id);
    if (w) w.fuse(element);
  }

  // 已拥有的元素技能数量（不含主武器）
  skillCount() {
    let n = 0;
    for (const w of this.owned.values()) if (!w.def.main) n++;
    return n;
  }

  update(dt) {
    for (const w of this.owned.values()) w.update(dt);
  }
}
