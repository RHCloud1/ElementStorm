// 元素特性：武器命中附带元素时（元素核心几率触发，或融合武器必定触发）施加的效果。
//   火 灼烧：叠层持续伤害      冰 冰冻：叠寒冷，3 层冻结
//   电 连锁：电弧跳附近敌人    水 潮湿：潮湿 + 击退加强
//   风 扩散：强击退（扩散反应在 reactions.js）
// 击退加强在 combat.hit() 里扣血前处理（knockbackMul），这里处理扣血之后的部分。
import { TRAITS, ELEMENTS, WET_PRIORITY } from '../config/elements.js';
import { Save } from './save.js';
import { studyTraitMul } from '../config/study.js';
import { Runes } from './runes.js';

// 研修 Lv11～15 的火特性（T-015）：灼烧持续 × (1 + 每级 2%)；局外成长，开局后不变，每局第一次用时算一次
let burnMul = null;
export function resetStudyTraits() { burnMul = null; }
const burnTime = (t) => t.burnTime * (burnMul === null ? (burnMul = studyTraitMul(Save, 'fire') + Runes.trait('fire')) : burnMul);

export class ElementTraits {
  constructor(combat) {
    resetStudyTraits(); // 每局（Combat 新建）重读研修
    this.combat = combat;
    this.status = combat.status;
    this.grid = combat.enemies.grid;
    this._near = [];
    this.stunMul = 1; // combat.hit 设置：这一击的眩晕时间倍数（岩盾：越远越短）
    // 研修 Lv11～15 特性（T-044，每局读一次）：电 = 相邻跳跃距离（元素电弧 range、连锁闪电 bounceRange 各乘一次），风 = 主旋风半径（weapons/tornado.js）
    this.arcMul = studyTraitMul(Save, 'thunder') + Runes.trait('thunder');
    this.galeMul = studyTraitMul(Save, 'wind') + Runes.trait('wind');
    this.quakeMul = studyTraitMul(Save, 'earth') + Runes.trait('earth'); // T-045：土特性眩晕的基础时长（不含技能等级加成）
    this.lumenMul = studyTraitMul(Save, 'light') + Runes.trait('light'); // T-046：激光主光束直击精英 / 首领（weapons/laser.js）
    this.voidMul = studyTraitMul(Save, 'void') + Runes.trait('void');   // T-046：黑洞对普通地面小怪的牵引速度（weapons/voidorb.js；T-062 飞行怪不加）
  }

  knockbackMul(element) {
    return TRAITS[element].knockbackMul || 1;
  }

  // 只挂状态、不放电弧（融合的 dual：命中额外附带主体自身元素的状态）
  applyStatus(e, element, amount, lv) {
    if (e.dead) return;
    const st = this.status;
    const t = TRAITS[element];
    if (element === 'fire') st.burnStack(e, amount * (t.burnRatio + t.burnPerLevel * (lv - 1)), burnTime(t), t.maxStacks);
    else if (element === 'ice') st.chill(e, t.stacks);
    else if (element === 'water') st.wet(e);
    else if (element === 'thunder') st.shock(e);
    else if (element === 'poison') this.poison(e, amount, lv);
    else if (element === 'earth') st.stun(e, (TRAITS.earth.time * this.quakeMul + TRAITS.earth.perLevel * (lv - 1)) * this.stunMul);
  }

  poison(e, amount, lv) {
    const t = TRAITS.poison;
    this.status.poisonStack(e, amount * (t.ratio + t.perLevel * (lv - 1)), t.time * this.status.poisonMul, t.maxStacks);
  }

  // e 可能已经被这一击打死（电弧仍从它的位置 x, y 发出）
  apply(e, element, amount, lv, x, y) {
    const st = this.status;
    const t = TRAITS[element];
    switch (element) {
      case 'fire':
        if (!e.dead) st.burnStack(e, amount * (t.burnRatio + t.burnPerLevel * (lv - 1)), burnTime(t), t.maxStacks);
        break;
      case 'ice':
        if (!e.dead) st.chill(e, t.stacks);
        break;
      case 'water':
        if (!e.dead) st.wet(e);
        break;
      case 'poison':
        if (!e.dead) this.poison(e, amount, lv);
        break;
      case 'earth':
        if (!e.dead) st.stun(e, (t.time * this.quakeMul + t.perLevel * (lv - 1)) * this.stunMul);
        break;
      case 'thunder':
        if (!e.dead) st.shock(e);
        this.arc(e, amount, x, y, t);
        break;
      default:
        break;
    }
  }

  // 电弧：跳到最近的几个敌人，伤害不带元素（不会再触发特性/反应），并让它们感电
  arc(src, amount, x, y, t) {
    const c = this.combat;
    const el = ELEMENTS.thunder;
    const near = this.grid.queryCircle(x, y, t.range * this.arcMul, this._near);
    // 按距离挑最近的 t.targets 个（数量很小，直接选择）
    for (let k = 0; k < t.targets; k++) {
      let best = null;
      let bestD = Infinity;
      for (const o of near) {
        if (o === src || o.dead || o._arcMark === c.hitSeq) continue;
        const d0 = (o.x - x) ** 2 + (o.y - y) ** 2;
        const d = o.wet > 0 ? d0 * WET_PRIORITY * WET_PRIORITY : d0; // 优先潮湿的
        if (d < bestD) {
          bestD = d;
          best = o;
        }
      }
      if (!best) break;
      best._arcMark = c.hitSeq;
      c.bolt(x, y, best.x, best.y, el.color, el.core, 0.7);
      c.damage(best, amount * t.mul, { fromX: x, fromY: y, color: el.text, small: true, fx: 'thunder' });
      if (!best.dead) this.status.shock(best);
    }
  }
}
