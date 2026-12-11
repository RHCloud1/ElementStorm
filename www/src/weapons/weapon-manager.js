// 管理玩家已拥有的元素技能。新增技能：在 REGISTRY 注册类，并在 config/elements.js 的 WEAPONS 加数值。
import { Fireball } from './fireball.js';
import { Tide } from './tide.js';
import { Windblade } from './windblade.js';
import { ChainLightning } from './chain.js';
import { Frost } from './frost.js';
import { AWAKEN_REGISTRY } from './awaken.js';
import { WEAPONS } from '../config/elements.js';

const REGISTRY = {
  fireball: Fireball,
  tide: Tide,
  windblade: Windblade,
  chain: ChainLightning,
  frost: Frost,
};

export class WeaponManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.owned = new Map(); // id -> 实例
    this.awakened = new Map(); // 技能 id -> 觉醒效果实例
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

  isAwakened(id) {
    return this.awakened.has(id);
  }

  // 觉醒：在原技能之外追加效果（条件由 upgrades.js 判断）
  awaken(id) {
    if (this.awakened.has(id)) return;
    this.awakened.set(id, new AWAKEN_REGISTRY[id](this.ctx));
  }

  update(dt) {
    for (const w of this.owned.values()) w.update(dt);
    for (const a of this.awakened.values()) a.update(dt);
  }
}
