// 管理玩家已拥有的技能（主武器激光 + 元素技能）。新增技能：在 REGISTRY 注册类，并在 config/weapons.js 加数值。
import { Aura } from './aura.js';
import { Laser } from './laser.js';
import { ChainLightning } from './chain.js';
import { Nova } from './nova.js';
import { Orbit } from './orbit.js';
import { Trail } from './trail.js';
import { Meteor } from './meteor.js';
import { Fissure } from './fissure.js';
import { Guard } from './guard.js';
import { Tornado } from './tornado.js';
import { WEAPONS } from '../config/weapons.js';

const REGISTRY = {
  aura: Aura,
  laser: Laser,
  chain: ChainLightning,
  nova: Nova,
  orbit: Orbit,
  trail: Trail,
  meteor: Meteor,
  fissure: Fissure,
  guard: Guard,
  tornado: Tornado,
};

export class WeaponManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.owned = new Map();     // id -> 实例
    this.consumed = new Set();  // 被融合消耗掉的元素（仍占 5 选 4 名额，不再刷出）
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
    return Object.keys(REGISTRY).filter((id) => !WEAPONS[id].hidden); // hidden：代码保留但不进升级选项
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

  // 融合（条件由 upgrades.js 判断）：主体获得融合加成；材料技能"被吸收"——
  // 从技能栏移除（不占格子、不能再升级、不再刷出），但它的效果保留，由主体代为运行 → 融合后一定不比原来弱
  fuse(hostId, materialId, fusion) {
    const host = this.owned.get(hostId);
    const mat = this.owned.get(materialId);
    if (!host || !mat || host.fused) return;
    host.fuse(mat.def.element, fusion);
    host.absorbed = mat;
    mat.absorbedBy = host;
    this.owned.delete(materialId);
    this.consumed.add(mat.def.element);
  }

  // 已拥有的元素技能数量（不含主武器）
  skillCount() {
    let n = 0;
    for (const w of this.owned.values()) if (!w.def.main) n++;
    return n;
  }

  update(dt) {
    for (const w of this.owned.values()) {
      w.update(dt);
      if (w.absorbed) w.absorbed.update(dt); // 被吸收的材料技能继续生效
    }
  }
}
