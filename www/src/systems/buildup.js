// 元素累积（用户：每种元素加一个累计值，满了触发效果）：数值和规则见 config/elements.js BUILDUP。
//   毒 毒发：一次性结算剩余毒伤 + 少量最大生命伤害       电 易碎：短时间受到的所有伤害 +25%
//   火 爆燃：炸开，自己和周围受伤，周围被点燃             水 水牢：困在水泡里不能动、不造成碰撞伤害（Boss：浸透 = 减速）
//   风 卷起：卷上天（浮空，落地受伤）（Boss：失衡 = 小幅易伤）  土 石化：长眩晕（Boss：破甲 = 易伤）
//   冰 不在这里：原来的寒冷叠 3 层冻结就是冰的累积（精英 / Boss 是冻结条）。
// combat.hit() 调用 add()；update() 每帧处理回落、冷却、易碎 / 水牢计时。Boss 的累积条画在 HUD 血条下。
import { BUILDUP, ELEMENTS } from '../config/elements.js';
import { HEX } from '../config/palette.js';

export const BUILDUP_ELEMENTS = ['poison', 'thunder', 'fire', 'water', 'wind', 'earth'];

export class Buildup {
  constructor(combat) {
    this.combat = combat;
    this.status = combat.status;
    this._near = [];
    this.triggers = {}; // 测试脚本读取：各效果触发次数
  }

  // 生成时初始化（enemy-manager.spawn）
  init(e) {
    if (!e.bu) {
      e.bu = {};
      e.buCd = {};
    }
    for (const k of BUILDUP_ELEMENTS) {
      e.bu[k] = 0;
      e.buCd[k] = 0;
    }
    e.buIdle = 0;
    e.brittleT = 0;
    e.brittleVuln = 0;
    e.rootT = 0;
  }

  add(e, element, amount) {
    if (e.dead || !e.bu || e.bu[element] === undefined) return;
    if (e.buCd[element] > 0) return;
    const B = BUILDUP;
    let gain = Math.max(B.minGain, Math.min(B.maxGain, (amount / e.maxHp) * B.hpScale));
    gain *= e.boss ? B.bossMul : e.elite ? B.eliteMul : 1;
    e.bu[element] += gain;
    e.buIdle = 0;
    if (e.bu[element] >= B.max) {
      e.bu[element] = 0;
      e.buCd[element] = B.cooldown;
      this.trigger(e, element);
    }
  }

  pop(e, name, element) {
    const el = ELEMENTS[element];
    this.combat.showReaction(e, { name, css: el.css });
    this.triggers[name] = (this.triggers[name] || 0) + 1;
  }

  brittle(e, vuln, time) {
    e.brittleVuln = Math.max(e.brittleT > 0 ? e.brittleVuln : 0, vuln);
    e.brittleT = Math.max(e.brittleT, time);
  }

  trigger(e, element) {
    const c = this.combat;
    const st = this.status;
    const B = BUILDUP;
    const el = ELEMENTS[element];
    switch (element) {
      case 'poison': {
        const cfg = B.poison;
        const rest = (e.poisonPer || 0) * (e.poison || 0) * Math.max(0, e.poisonTime || 0);
        const dmg = rest * cfg.burst + e.maxHp * (e.boss ? cfg.bossPct : cfg.pct);
        this.pop(e, cfg.name, element);
        c.burst(e.x, e.y, el.core, 10, 'ember', { speed: 160, life: 420, scale: 0.8 });
        c.flash(e.x, e.y, e.radius * 4, el.color, 0.7, 260);
        c.damage(e, dmg, { color: el.text, fx: 'poison' });
        break;
      }
      case 'thunder': {
        const cfg = B.thunder;
        this.brittle(e, cfg.vuln, e.boss ? cfg.bossTime : cfg.time);
        this.pop(e, cfg.name, element);
        c.burst(e.x, e.y, el.core, 8, 'spark', { speed: 220, life: 260, scale: 0.7 });
        break;
      }
      case 'fire': {
        const cfg = B.fire;
        const dmg = (e.burnDps || 0) * cfg.dpsMul + e.maxHp * (e.boss ? cfg.bossPct : cfg.pct);
        this.pop(e, cfg.name, element);
        c.flash(e.x, e.y, cfg.radius * 2.2, el.color, 0.85, 300);
        c.shockwave(e.x, e.y, cfg.radius, el.color);
        c.burst(e.x, e.y, el.core, 12, 'ember', { speed: 240, life: 420, scale: 1 });
        const x = e.x;
        const y = e.y;
        const per = Math.max(e.burnPer || 0, dmg * 0.1);
        let n = 0;
        for (const o of c.enemies.grid.queryCircle(x, y, cfg.radius, this._near)) {
          if (o.dead || o === e) continue;
          c.damage(o, Math.min(dmg, o.maxHp * 0.25), { fromX: x, fromY: y, color: el.text, small: true, fx: 'fire' });
          if (!o.dead) st.burn(o, per, 2);
          if (++n >= cfg.max) break;
        }
        c.damage(e, dmg, { color: el.text, fx: 'fire' });
        break;
      }
      case 'water': {
        const cfg = B.water;
        if (e.boss) {
          const a = cfg.bossAlt;
          e.fieldSlow = Math.max(e.fieldSlow, a.slow);
          e.fieldSlowT = Math.max(e.fieldSlowT, a.time);
          st.wet(e, a.time + 2);
          this.pop(e, a.name, element);
        } else {
          e.rootT = Math.max(e.rootT, cfg.time * e.ccMul);
          e.harmlessT = Math.max(e.harmlessT, e.rootT);
          st.wet(e);
          this.pop(e, cfg.name, element);
        }
        c.shockwave(e.x, e.y, e.radius * 1.8, el.color);
        c.burst(e.x, e.y, el.core, 8, 'ember', { speed: 120, life: 400, scale: 0.7 });
        break;
      }
      case 'wind': {
        const cfg = B.wind;
        if (e.boss || e.def.knockupImmune) {
          const a = cfg.bossAlt;
          this.brittle(e, a.vuln, a.time);
          this.pop(e, a.name, element);
        } else {
          st.knockup(e, cfg.time, e.maxHp * 0.03);
          this.pop(e, cfg.name, element);
        }
        c.burst(e.x, e.y, el.core, 8, 'ember', { speed: 200, life: 380, scale: 0.7 });
        break;
      }
      case 'earth': {
        const cfg = B.earth;
        if (e.boss || e.def.stunImmune) {
          const a = cfg.bossAlt;
          this.brittle(e, a.vuln, a.time);
          this.pop(e, a.name, element);
        } else {
          st.stun(e, cfg.time);
          this.pop(e, cfg.name, element);
        }
        c.burst(e.x, e.y, el.core, 10, 'shard', { speed: 180, life: 420, scale: 0.25 });
        break;
      }
      default:
        break;
    }
  }

  update(dt) {
    const B = BUILDUP;
    for (const e of this.combat.enemies.list) {
      if (!e.bu) continue;
      e.buIdle += dt;
      for (const k of BUILDUP_ELEMENTS) {
        if (e.buCd[k] > 0) e.buCd[k] -= dt;
        if (e.buIdle > B.decayDelay && e.bu[k] > 0) e.bu[k] = Math.max(0, e.bu[k] - B.decayRate * dt);
      }
      if (e.brittleT > 0) {
        e.brittleT -= dt;
        if (Math.random() < 0.08) this.combat.burst(e.x + (Math.random() - 0.5) * e.radius, e.y - e.radius * 0.3, HEX.thunderCore, 1, 'spark', { speed: 60, life: 200, scale: 0.4 });
      }
      if (e.rootT > 0) {
        e.rootT -= dt;
        if (Math.random() < 0.25) this.combat.burst(e.x + (Math.random() - 0.5) * e.radius * 1.6, e.y + (Math.random() - 0.5) * e.radius * 1.6, HEX.waterCore, 1, 'ember', { speed: 20, life: 400, scale: 0.6 });
      }
    }
  }
}
