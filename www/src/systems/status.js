// 元素状态：灼烧(火) / 潮湿(水) / 寒冷叠层(冰) / 感电(电) / 冻结 / 中毒叠层(毒) / 眩晕(土)；另有控制状态 击飞（旋风）。
// 负责：挂状态、每帧倒计时、灼烧跳伤害、算减速、敌人背后的状态色光（暗色剪影上着色看不出，改用背光）。
// 敌人身上的字段在 enemy-manager.js 的 spawn() 里初始化。
import { STATUS, BURN_TICK, ELEMENTS, TRAITS, REACTIONS, MATERIALS, FIRE_POISON } from '../config/elements.js';
import { Sound } from './sound.js';
import { HEX } from '../config/palette.js';
import { rand, fxRand } from '../core/rng.js';
import { Save } from './save.js';
import { studyTraitMul } from '../config/study.js';

const AURA_SCALE = 2.8 / 128;  // 背光直径 = 半径 × 2.8
const AURA_ALPHA = 0.55;
const AIR_HEIGHT = 70;   // 击飞最高点（像素）
const AIR_SPIN = 9;      // 浮空时的旋转速度
const FROST_DECAY_DELAY = 1.5; // 冻结条多久没涨开始回落（秒）
const FROST_DECAY = 0.5;       // 回落速度（冻结秒数 / 秒）
const RESIST = { name: '抵抗', css: '#c8c4d8' };
const hot = (e) => FIRE_POISON.rule === 'cata' && e.burnTime > 0; // 催化（ES-CATA-01）：着火的怪，毒发作快、叠层快
const RUST = { name: '锈蚀', css: '#e0a070' }; // 金属 × 酸（ES-ACID-01）

// 同时有多个状态时，背光显示优先级最高的那个
const AURA_COLOR = {
  frozen: HEX.frozen,
  stun: HEX.earth,
  poison: HEX.poison,
  shock: HEX.thunder,
  chill: HEX.ice,
  wet: HEX.water,
  burn: HEX.fire,
  brittle: HEX.thunderCore, // 易碎 / 破甲（元素累积）
  soak: HEX.waterCore,      // 浸透
};

// 状态来源标记（T-086）：e.spreadMask 里有这一位 = 身上的这种状态是传播来的（扩散 / 传染 / 风携带），不是技能直接打上的
const SPREAD_BIT = { burn: 1, poison: 2, wet: 4, chill: 8 };
const CARRIED = 4; // 左移 4 位 = 风携带来的（连原扩散也不能再拿它当来源，避免递归）

export class StatusSystem {
  constructor(combat) {
    this.combat = combat;
    // 研修 Lv11～15 特性（T-043，局外成长，每局开局读一次）：水 = 基础潮湿时长（显式传时长的浸透等不变），冰 = 寒冷层保留时间（冻结门槛 / 时长不变）
    this.wetMul = studyTraitMul(Save, 'water');
    this.chillMul = studyTraitMul(Save, 'ice');
    this.clock = 0; // 状态时钟（游戏时间，再冻间隔用）
    this.poisonMul = studyTraitMul(Save, 'poison'); // T-045：基础中毒持续（TRAITS.poison.time 的那一段；额外延时另加）
    // 灼烧火苗：往上飘、由大变小
    this.sand = combat.emitter('ember', 0xe0bf86, { speed: 40, life: 500, scale: 0.55 });
    this.flames = combat.emitter('ember', HEX.fire, { speed: 30, life: 520, scale: 1.1, gravityY: -240 });
    this.flameCores = combat.emitter('ember', HEX.fireCore, { speed: 20, life: 320, scale: 0.6, gravityY: -260 });
  }

  // T-086：挂状态时记来源。传播（this.spreading）只在目标原来没有这种状态时标记；技能直接打上就清掉标记（变回原生）
  origin(e, kind, had) {
    const bit = SPREAD_BIT[kind];
    if (this.spreading && had) return;
    e.spreadMask &= ~(bit | (bit << CARRIED));
    if (this.spreading) e.spreadMask |= bit;
  }

  // 传播期间挂的状态都算传播产物
  asSpread(fn) {
    const prev = this.spreading;
    this.spreading = true;
    try { fn(); } finally { this.spreading = prev; }
  }

  // 这种状态是不是风携带来的
  isCarried(e, kind) {
    return !!(e.spreadMask & (SPREAD_BIT[kind] << CARRIED));
  }

  // 身上由技能直接打上的状态（风携带只从这里取，传播产物不算）
  nativeKinds(e, out) {
    out.length = 0;
    const m = e.spreadMask;
    if (e.burnTime > 0 && !(m & SPREAD_BIT.burn)) out.push('burn');
    if (e.poison > 0 && !(m & SPREAD_BIT.poison)) out.push('poison');
    if (e.wet > 0 && !(m & SPREAD_BIT.wet)) out.push('wet');
    if ((e.chill > 0 || e.frozen > 0) && !(m & SPREAD_BIT.chill)) out.push('chill');
    return out;
  }

  /**
   * T-086 纯风携带：把 c = { kind, per, layers, time, src } 挂给 e，算传播产物。
   * 灼烧补到 c.layers 层（不往上加）、毒 +1 层、潮湿照常（能接传导）、寒冷只减速（windChillT，不进寒冷层数，攒不出冻结）。
   * 已经有这种状态时不改记账来源
   */
  carryTo(e, c) {
    if (e.dead) return;
    const combat = this.combat;
    const prev = combat.hitSrc;
    const had = c.kind === 'burn' ? e.burnTime > 0 : c.kind === 'poison' ? e.poison > 0 : c.kind === 'wet' ? e.wet > 0 : true;
    combat.hitSrc = c.src;
    this.asSpread(() => {
      if (c.kind === 'burn') {
        const src = e.burnTime > 0 ? e.burnSrc : c.src;
        this.burn(e, c.per, c.time);
        e.burnStacks = Math.max(e.burnStacks, c.layers);
        e.burnDps = e.burnPer * e.burnStacks;
        e.burnSrc = src;
      } else if (c.kind === 'poison') {
        const src = e.poison > 0 ? e.poisonSrc : c.src;
        this.poisonStack(e, c.per, Math.max(c.time, e.poisonTime), TRAITS.poison.maxStacks);
        e.poisonSrc = src;
      } else if (c.kind === 'wet') this.wet(e, c.time);
      else if (c.kind === 'chill' && !e.dashing) e.windChillT = Math.max(e.windChillT, c.time);
    });
    if (!had) e.spreadMask |= SPREAD_BIT[c.kind] << CARRIED;
    combat.hitSrc = prev;
  }

  // 事件总线：挂上状态（ES-CORE-02）。叠层类（灼烧 / 寒冷 / 中毒）每叠一层发一次，其余只在新挂上时发
  emit(e, kind) {
    const bus = this.combat.bus;
    if (bus && bus.has('status')) bus.emit('status', { e, kind, src: this.combat.hitSrc || null });
  }

  burn(e, dps, time) {
    if (e.dead) return;
    this.origin(e, 'burn', e.burnTime > 0);
    if (!(e.burnTime > 0)) this.emit(e, 'burn');
    if (this.combat.hitSrc) e.burnSrc = this.combat.hitSrc; // 记账：灼烧跳伤算给挂上它的技能
    e.burnPer = Math.max(e.burnPer, dps);
    e.burnStacks = Math.max(1, e.burnStacks);
    e.burnDps = e.burnPer * e.burnStacks;
    e.burnTime = Math.max(e.burnTime, time);
  }

  // 灼烧叠一层（火的特性）：每层 dps 取最大值，层数到上限后只刷新时间
  burnStack(e, dpsPerStack, time, maxStacks) {
    if (e.dead) return;
    this.origin(e, 'burn', e.burnTime > 0);
    if (this.combat.hitSrc) e.burnSrc = this.combat.hitSrc;
    e.burnPer = Math.max(e.burnPer, dpsPerStack);
    e.burnStacks = Math.min(maxStacks, e.burnStacks + 1);
    this.emit(e, 'burn');
    e.burnDps = e.burnPer * e.burnStacks;
    e.burnTime = time;
  }

  wet(e, time = STATUS.wetTime * this.wetMul) {
    if (e.dead) return;
    this.origin(e, 'wet', e.wet > 0);
    if (!(e.wet > 0)) this.emit(e, 'wet');
    e.wet = Math.max(e.wet, time);
  }

  shock(e, time = STATUS.shockTime) {
    if (e.dead) return;
    if (!(e.shock > 0)) this.emit(e, 'shock');
    e.shock = Math.max(e.shock, time);
  }

  // 寒冷叠一层，叠满冻结。T-082：冲刺中免疫（不攒层，冲刺结束要新的命中才能冻）
  chill(e, stacks = 1) {
    if (e.dead || e.frozen > 0 || e.dashing) return;
    this.origin(e, 'chill', e.chill > 0);
    e.chill = Math.min(STATUS.chillMaxStacks, e.chill + stacks);
    e.chillTime = STATUS.chillTime * this.chillMul;
    this.emit(e, 'chill');
    if (e.chill >= STATUS.chillMaxStacks) this.freeze(e, STATUS.freezeTime);
  }

  // 击飞：浮空 time 秒（不能移动、不造成接触伤害），落地时受到 landDamage 伤害。
  // 浮空的高度用改变贴图原点实现（位置不变，碰撞/索敌照常）。已经浮空的不会再次击飞。
  knockup(e, time, landDamage, src) {
    if (e.dead || e.airborne > 0 || e.dashing) return false; // T-082：冲刺中不吃风的击飞
    if (e.def.knockupImmune) { this.resisted(e); return false; }
    time *= e.ccMul; // 韧性：精英浮空时间缩短
    this.knockupCount = (this.knockupCount || 0) + 1; // 测试脚本读取
    e.airborne = time;
    e.airTime = time;
    e.airDamage = landDamage;
    e.airSrc = src || this.combat.hitSrc || null; // 记账：落地伤害算给击飞它的技能（在命中结算外击飞的由调用方传 src）
    this.emit(e, 'knockup');
    return true;
  }

  // 中毒叠一层（毒的特性）：每层 dps 取最大值，层数上限内叠加，刷新持续时间；中毒的敌人受到的伤害提高（易伤，见 combat.damage）
  poisonStack(e, dpsPerStack, time, maxStacks) {
    if (e.dead) return;
    this.origin(e, 'poison', e.poison > 0);
    if (this.combat.hitSrc) e.poisonSrc = this.combat.hitSrc; // 记账：中毒跳伤算给挂上它的技能
    e.poisonPer = Math.max(e.poisonPer, dpsPerStack);
    e.poison = Math.min(maxStacks, e.poison + 1 + (hot(e) ? FIRE_POISON.layers : 0));
    this.emit(e, 'poison');
    e.poisonTime = time;
    // 锈蚀（ES-ACID-01）：金属怪腐蚀叠到 rustStacks 层 → 锈蚀 rustTime 秒；持续命中只刷新
    const mat = e.def.material && MATERIALS[e.def.material];
    if (mat && mat.rustStacks && e.poison >= mat.rustStacks) {
      const fresh = !(e.rustT > 0);
      e.rustT = mat.rustTime;
      if (fresh) {
        this.rusts = (this.rusts || 0) + 1; // 测试脚本 / 对照实验读取
        this.combat.showReaction(e, RUST);
        this.combat.enemies.refreshTint(e);
      }
    }
  }

  // 传染（毒的特性）：中毒的敌人死亡时，毒传给周围最多 spreadMax 只（带一半层数），抛出带高光的毒滴
  contagion(e) {
    if (this.isCarried(e, 'poison')) return; // 风携带来的毒不再传（T-086）
    const t = TRAITS.poison;
    const c = this.combat;
    const stacks = Math.max(1, Math.ceil(e.poison / 2));
    const near = c.enemies.grid.queryCircle(e.x, e.y, t.spreadRadius, this._near || (this._near = []));
    let n = 0;
    for (const o of near) {
      if (o === e || o.dead) continue;
      this.asSpread(() => { for (let k = 0; k < stacks; k++) this.poisonStack(o, e.poisonPer, t.time * this.poisonMul, t.maxStacks); });
      c.spreadFx.emit(e, o, HEX.poison, true);
      if (++n >= t.spreadMax) break;
    }
    if (n > 0) c.showReaction(e, REACTIONS.contagion);
  }

  clearPoison(e) { e.poison = 0; e.poisonTime = 0; e.poisonPer = 0; e.poisonTick = 0; }

  // 眩晕（土的特性）：不能移动、不造成接触伤害
  // 韧性：精英 / Boss 的眩晕时长 × ccMul
  stun(e, time) {
    if (e.dead) return;
    if (e.def.stunImmune) { this.resisted(e); return; }
    if (!(e.stun > 0)) this.emit(e, 'stun');
    e.stun = Math.max(e.stun, time * e.ccMul);
  }

  // 致盲（风土 · 沙尘暴）：看不见主角，朝随机方向乱走、不造成碰撞伤害、受到伤害 +15%。
  // 韧性：精英时长 × ccMul；Boss 免疫（显示"抵抗"）
  blind(e, time) {
    if (e.dead) return;
    if (e.boss) { this.resisted(e); return; }
    const t = time * e.ccMul;
    if (!(e.blindT > 0)) {
      this.emit(e, 'blind');
      // 朝远离主角的方向（± 40°）乱走
      const p = this.combat.player;
      e.blindA = Math.atan2(e.y - p.y, e.x - p.x) + (rand() - 0.5) * 1.4;
    }
    e.blindT = Math.max(e.blindT || 0, t);
    e.harmlessT = Math.max(e.harmlessT || 0, e.blindT);
  }

  // 冻结。韧性（用户：精英怪韧性更强）：精英 / Boss（frostMax > 0）不会被直接冻住，
  // 冻结效果先按"冻结秒数"累计冻结条，满了才冻结 frostFreeze 秒；冻结期间不累计，结束后从 0 重新累计
  freeze(e, time) {
    if (e.dead || e.dashing) return; // T-082：冲刺中免疫被动冻结（主动冰先 endDash 再冻）
    if (e.frostMax > 0) {
      this.frostBuild(e, time);
      return;
    }
    this.applyFreeze(e, time * e.ccMul); // 韧性高的冻得短
  }

  // 累计冻结条（精英 / Boss）；普通怪直接冻结
  frostBuild(e, amount) {
    if (e.dead || e.frozen > 0 || e.dashing) return;
    if (!(e.frostMax > 0)) return;
    e.frost += amount;
    e.frostIdle = 0;
    e.chill = 0;
    e.chillTime = 0;
    if (e.frost >= e.frostMax) {
      e.frost = 0;
      this.applyFreeze(e, e.frostFreeze);
      this.combat.showReaction(e, REACTIONS.freeze);
    }
  }

  // 控制被抵抗（Boss 免疫击飞 / 眩晕）：偶尔飘一个"抵抗"
  resisted(e) {
    const now = this.combat.scene.time.now;
    if (now - (e.resistAt || 0) < 1500) return;
    e.resistAt = now;
    this.combat.showReaction(e, RESIST);
  }

  // force：主动冰（绕过再冻间隔）
  applyFreeze(e, time, force = false) {
    if (e.dead || e.dashing) return;
    if (!force && !(e.frozen > 0) && STATUS.refreezeGap > 0 && e.thawAt != null && this.clock - e.thawAt < STATUS.refreezeGap) { // T-082 试验：解冻后短暂不能再冻
      this.refreezeBlocked = (this.refreezeBlocked || 0) + 1;
      return;
    }
    if (!(e.frozen > 0)) {
      this.freezes = (this.freezes || 0) + 1; // 测试读取
      if (STATUS.freezePush > 0 && !e.boss) { // T-082 试验：冻结瞬间朝远离主角的方向小推一下（冻住后惯性照走）
        const p = this.combat.player;
        const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
        const k = STATUS.freezePush * (1 - (e.kbResist || 0));
        e.kbX += (dx / d) * k;
        e.kbY += (dy / d) * k;
      }
      this.combat.freezeFx(e);
      Sound.play('freeze');
      const bus = this.combat.bus;
      if (bus && bus.has('freeze')) bus.emit('freeze', { e, src: this.combat.hitSrc || null }, e.serial);
    }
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
      e.thawAt = this.clock;
      e.ice.setVisible(false);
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
    if (e.poison > 0) out.push('poison');
    return out;
  }

  // 把 from 身上的某个状态复制给 to（扩散）；复制出来的算传播产物（T-086）
  copy(from, to, kind) {
    this.asSpread(() => this.copyRaw(from, to, kind));
  }

  copyRaw(from, to, kind) {
    if (kind === 'burn') this.burn(to, from.burnPer, Math.max(from.burnTime, 2));
    else if (kind === 'wet') this.wet(to);
    else if (kind === 'chill') this.chill(to, 1);
    else if (kind === 'shock') this.shock(to);
    else if (kind === 'poison') this.poisonStack(to, from.poisonPer, 3, Math.max(1, Math.ceil(from.poison / 2)));
  }

  update(dt) {
    this.clock += dt;
    const combat = this.combat;
    const list = combat.enemies.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];

      // 致盲：头顶绕着沙尘
      if (e.blindT > 0) {
        e.blindT -= dt;
        if (fxRand() < 0.18) this.sand.emitParticleAt(e.x + (fxRand() - 0.5) * e.radius * 1.6, e.y - e.radius * (0.6 + fxRand() * 0.5), 1);
      }

      // 灼烧：身上持续冒火苗（层数越多火越旺），每 0.5 秒跳一次伤害
      if (e.burnTime > 0) {
        if (fxRand() < 0.08 + 0.035 * e.burnStacks) {
          this.flames.emitParticleAt(e.x + (fxRand() - 0.5) * e.radius * 1.3, e.y + (fxRand() - 0.2) * e.radius, 1);
        }
        e.burnTime -= dt;
        e.burnTick += dt;
        if (e.burnTick >= BURN_TICK) {
          e.burnTick -= BURN_TICK;
          this.flameCores.emitParticleAt(e.x, e.y, 2);
          combat.damage(e, e.burnDps * BURN_TICK, { color: '#ffb070', small: true, fx: 'fire', src: e.burnSrc });
          if (e.dead) continue;
        }
        if (e.burnTime <= 0) this.clearBurn(e);
      }

      if (e.rustT > 0) {
        e.rustT -= dt;
        if (e.rustT <= 0) { e.rustT = 0; this.combat.enemies.refreshTint(e); }
      }
      // 中毒跳伤害（冒黑绿气泡）
      if (e.poisonTime > 0) {
        e.poisonTime -= dt;
        e.poisonTick += hot(e) ? dt * FIRE_POISON.speed : dt;
        if (e.poisonTick >= STATUS.poisonTick) {
          e.poisonTick -= STATUS.poisonTick;
          combat.burst(e.x, e.y - e.radius * 0.2, HEX.poisonCore, 1, 'ember', { speed: 40, life: 600, scale: 0.6 });
          combat.damage(e, e.poisonPer * e.poison * STATUS.poisonTick, { color: '#a6d65a', small: true, fx: 'poison', src: e.poisonSrc });
          if (e.dead) continue;
        }
        if (e.poisonTime <= 0) this.clearPoison(e);
      }
      if (e.stun > 0) e.stun -= dt;
      if (e.wet > 0) e.wet -= dt;
      if (e.shock > 0) e.shock -= dt;
      if (e.windChillT > 0) e.windChillT -= dt; // 风带来的寒意（T-086）：只减速
      if (e.chillTime > 0) {
        e.chillTime -= dt;
        if (e.chillTime <= 0) e.chill = 0;
      }
      if (e.frozen > 0) {
        e.frozen -= dt;
        if (e.frozen <= 0) e.thawAt = this.clock;
        // 冰壳：罩在身上，快化开时闪烁
        const melt = e.frozen < 0.3 && Math.floor(e.frozen * 20) % 2 === 0 ? 0.4 : 0.85;
        e.ice.setVisible(true).setPosition(e.x, e.y).setScale((e.radius * 2.5) / 72).setAlpha(melt);
        if (e.frozen <= 0) {
          combat.enemies.refreshTint(e);
          e.ice.setVisible(false);
          combat.burst(e.x, e.y, HEX.iceCore, 3, 'shard', { speed: 120, life: 300, scale: 0.22 });
        }
      }

      if (e.airborne > 0) {
        e.airborne -= dt;
        const k = 1 - Math.max(0, e.airborne) / e.airTime;  // 0 → 1
        const lift = Math.sin(Math.PI * k) * AIR_HEIGHT;
        e.setOrigin(0.5, 0.5 + lift / (e.height * (e.texScale || 1))); // T-034：新贴图按 2 倍分辨率打包，按显示高度换算
        e.rotation += AIR_SPIN * dt * e.facing;
        if (e.airborne <= 0) {
          e.setOrigin(0.5, 0.5);
          e.rotation = 0;
          combat.burst(e.x, e.y + e.radius * 0.5, 0x8b88b0, 4, 'ember', { speed: 90, life: 300, scale: 0.6 });
          combat.damage(e, e.airDamage, { color: '#ffffff', small: true, fx: 'wind', src: e.airSrc });
          if (e.dead) continue;
        }
      }

      // 冻结条：一段时间没继续累计就慢慢回落
      if (e.frost > 0) {
        e.frostIdle += dt;
        if (e.frostIdle > FROST_DECAY_DELAY) e.frost = Math.max(0, e.frost - FROST_DECAY * dt);
      }

      // 减速：韧性 slowResist 让精英 / Boss 的减速打折
      const sr = 1 - e.slowResist;
      e.slowMul = e.frozen > 0 || e.airborne > 0 || e.stun > 0 ? 0 : e.chill > 0 || e.windChillT > 0 ? 1 - STATUS.chillSlow * sr : 1;
      if (e.fieldSlowT > 0) {          // 领域减速（由 aura.js 每次结算时刷新）
        e.fieldSlowT -= dt;
        e.slowMul *= 1 - e.fieldSlow * sr;
      }
      this.updateAura(e);
    }
  }

  updateAura(e) {
    const kind = e.frozen > 0 ? 'frozen'
      : e.stun > 0 ? 'stun'
      : e.brittleT > 0 ? 'brittle'
      : e.soakT > 0 ? 'soak'
      : e.shock > 0 ? 'shock'
      : e.chill > 0 ? 'chill'
      : e.poison > 0 ? 'poison'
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
      const a = kind === 'shock' ? AURA_ALPHA * (0.6 + fxRand() * 0.6) : AURA_ALPHA;
      aura.setPosition(e.x, e.y).setAlpha(a);
    }
  }
}
