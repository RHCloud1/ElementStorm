// 元素状态：灼烧(火) / 潮湿(水) / 寒冷叠层(冰) / 感电(电) / 冻结；另有控制状态 击飞（旋风）。
// 负责：挂状态、每帧倒计时、灼烧跳伤害、算减速、敌人背后的状态色光（暗色剪影上着色看不出，改用背光）。
// 敌人身上的字段在 enemy-manager.js 的 spawn() 里初始化。
import { STATUS, BURN_TICK, ELEMENTS } from '../config/elements.js';
import { HEX } from '../config/palette.js';

const AURA_SCALE = 2.8 / 128;  // 背光直径 = 半径 × 2.8
const AURA_ALPHA = 0.55;
const AIR_HEIGHT = 70;   // 击飞最高点（像素）
const AIR_SPIN = 9;      // 浮空时的旋转速度

// 同时有多个状态时，背光显示优先级最高的那个
const AURA_COLOR = {
  frozen: HEX.frozen,
  shock: HEX.thunder,
  chill: HEX.ice,
  wet: HEX.water,
  burn: HEX.fire,
};

export class StatusSystem {
  constructor(combat) {
    this.combat = combat;
  }

  burn(e, dps, time) {
    if (e.dead) return;
    e.burnPer = Math.max(e.burnPer, dps);
    e.burnStacks = Math.max(1, e.burnStacks);
    e.burnDps = e.burnPer * e.burnStacks;
    e.burnTime = Math.max(e.burnTime, time);
  }

  // 灼烧叠一层（火的特性）：每层 dps 取最大值，层数到上限后只刷新时间
  burnStack(e, dpsPerStack, time, maxStacks) {
    if (e.dead) return;
    e.burnPer = Math.max(e.burnPer, dpsPerStack);
    e.burnStacks = Math.min(maxStacks, e.burnStacks + 1);
    e.burnDps = e.burnPer * e.burnStacks;
    e.burnTime = time;
  }

  wet(e, time = STATUS.wetTime) {
    if (e.dead) return;
    e.wet = Math.max(e.wet, time);
  }

  shock(e, time = STATUS.shockTime) {
    if (e.dead) return;
    e.shock = Math.max(e.shock, time);
  }

  // 寒冷叠一层，叠满冻结
  chill(e, stacks = 1) {
    if (e.dead || e.frozen > 0) return;
    e.chill = Math.min(STATUS.chillMaxStacks, e.chill + stacks);
    e.chillTime = STATUS.chillTime;
    if (e.chill >= STATUS.chillMaxStacks) this.freeze(e, STATUS.freezeTime);
  }

  // 击飞：浮空 time 秒（不能移动、不造成接触伤害），落地时受到 landDamage 伤害。
  // 浮空的高度用改变贴图原点实现（位置不变，碰撞/索敌照常）。已经浮空的不会再次击飞。
  knockup(e, time, landDamage) {
    if (e.dead || e.airborne > 0) return false;
    if (e.def.knockupImmune) return false;
    this.knockupCount = (this.knockupCount || 0) + 1; // 测试脚本读取
    e.airborne = time;
    e.airTime = time;
    e.airDamage = landDamage;
    return true;
  }

  freeze(e, time) {
    if (e.dead) return;
    if (!(e.frozen > 0)) this.combat.freezeFx(e);
    e.frozen = Math.max(e.frozen, time);
    e.chill = 0;
    e.chillTime = 0;
    this.combat.enemies.refreshTint(e);
  }

  clearBurn(e) { e.burnTime = 0; e.burnDps = 0; e.burnTick = 0; e.burnPer = 0; e.burnStacks = 0; }
  clearChill(e) {
    e.chill = 0;
    e.chillTime = 0;
    if (e.frozen > 0) {
      e.frozen = 0;
      this.combat.enemies.refreshTint(e);
    }
  }

  // 返回敌人当前带的状态（扩散反应用），结果写入 out 数组
  list(e, out) {
    out.length = 0;
    if (e.burnTime > 0) out.push('burn');
    if (e.wet > 0) out.push('wet');
    if (e.chill > 0 || e.frozen > 0) out.push('chill');
    if (e.shock > 0) out.push('shock');
    return out;
  }

  // 把 from 身上的某个状态复制给 to（扩散）
  copy(from, to, kind) {
    if (kind === 'burn') this.burn(to, from.burnPer, Math.max(from.burnTime, 2));
    else if (kind === 'wet') this.wet(to);
    else if (kind === 'chill') this.chill(to, 1);
    else if (kind === 'shock') this.shock(to);
  }

  update(dt) {
    const combat = this.combat;
    const list = combat.enemies.list;
    const fire = ELEMENTS.fire;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];

      // 灼烧跳伤害（每次冒两粒火星）
      if (e.burnTime > 0) {
        e.burnTime -= dt;
        e.burnTick += dt;
        if (e.burnTick >= BURN_TICK) {
          e.burnTick -= BURN_TICK;
          combat.burst(e.x, e.y - e.radius * 0.3, fire.color, 2, 'ember', { speed: 70, life: 500, scale: 0.7 });
          combat.damage(e, e.burnDps * BURN_TICK, { color: '#ffb070', small: true, fx: 'fire' });
          if (e.dead) continue;
        }
        if (e.burnTime <= 0) this.clearBurn(e);
      }

      if (e.wet > 0) e.wet -= dt;
      if (e.shock > 0) e.shock -= dt;
      if (e.chillTime > 0) {
        e.chillTime -= dt;
        if (e.chillTime <= 0) e.chill = 0;
      }
      if (e.frozen > 0) {
        e.frozen -= dt;
        if (e.frozen <= 0) combat.enemies.refreshTint(e);
      }

      if (e.airborne > 0) {
        e.airborne -= dt;
        const k = 1 - Math.max(0, e.airborne) / e.airTime;  // 0 → 1
        const lift = Math.sin(Math.PI * k) * AIR_HEIGHT;
        e.setOrigin(0.5, 0.5 + lift / e.height);
        e.rotation += AIR_SPIN * dt * e.facing;
        if (e.airborne <= 0) {
          e.setOrigin(0.5, 0.5);
          e.rotation = 0;
          combat.burst(e.x, e.y + e.radius * 0.5, 0x8b88b0, 4, 'ember', { speed: 90, life: 300, scale: 0.6 });
          combat.damage(e, e.airDamage, { color: '#ffffff', small: true, fx: 'wind' });
          if (e.dead) continue;
        }
      }

      e.slowMul = e.frozen > 0 || e.airborne > 0 ? 0 : e.chill > 0 ? 1 - STATUS.chillSlow : 1;
      if (e.fieldSlowT > 0) {          // 领域减速（由 aura.js 每次结算时刷新）
        e.fieldSlowT -= dt;
        e.slowMul *= 1 - e.fieldSlow;
      }
      this.updateAura(e);
    }
  }

  updateAura(e) {
    const kind = e.frozen > 0 ? 'frozen'
      : e.shock > 0 ? 'shock'
      : e.chill > 0 ? 'chill'
      : e.wet > 0 ? 'wet'
      : e.burnTime > 0 ? 'burn'
      : null;
    const aura = e.aura;
    if (kind !== e.auraKind) {
      e.auraKind = kind;
      aura.setVisible(kind !== null);
      if (kind) aura.setTint(AURA_COLOR[kind]).setScale(e.radius * AURA_SCALE);
    }
    if (kind) {
      // 感电时背光闪烁
      const a = kind === 'shock' ? AURA_ALPHA * (0.6 + Math.random() * 0.6) : AURA_ALPHA;
      aura.setPosition(e.x, e.y).setAlpha(a);
    }
  }
}
