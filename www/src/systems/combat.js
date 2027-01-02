// 战斗结算：技能命中走 hit()（技能元素/融合元素 → 暴击 → 反应 → 扣血 → 元素特性），
// 其他伤害（灼烧跳伤、反应连带、电弧）直接走 damage()。还负责飘字、爆炸/闪电/粒子特效、死亡与掉落回调。
// 元素状态在 status.js，元素反应在 reactions.js，元素特性在 traits.js。
// 特效统一用白色贴图 + 运行时着色 + ADD 叠加（暗黑霓虹风的发光感来自这里）。
import { SpreadFx } from './spread-fx.js';
import { Pool } from '../core/pool.js';
import { Sound } from './sound.js';
import { Lightning } from './lightning.js';
import { DEPTH, LIMITS, FONT } from '../config/game.js';
import { ELEMENTS, GROUND_ON_AIR, TRAITS, STATUS, BUILDUP, MAIN_ELEMENTS, LIGHT, REACTIONS, MATERIALS } from '../config/elements.js';
import { HEX } from '../config/palette.js';
import { StatusSystem } from './status.js';
import { Reactions } from './reactions.js';
import { ElementTraits } from './traits.js';
import { DeathFx } from './death-fx.js';
import { Buildup } from './buildup.js';
import { Ledger, skillLabel } from './ledger.js';
import { CombatEvents } from './events.js';
import { Settings } from './settings.js';
import { rand, fxRand } from '../core/rng.js';
import { num } from '../core/num.js';

const ADD = Phaser.BlendModes.ADD;
const CRIT_COLOR = '#fff3a0';
const KEEP_DEBUFF = new Set(['water', 'fire', 'poison']); // 融合后一定保留的主体 debuff

const RESIST_COLOR = '#8b88a8';
const WARD_MUL = 0.4;      // 精英词缀「元素护盾」的减伤（config/affixes.js warded.mul 同值）
const NUMBER_LIFE = 0.65;  // 伤害数字存在时间（秒）
const NUMBER_MERGE = 0.3;  // 同一只怪这段时间内的数字合并（T-023：0.2 → 0.3，且不再要求同色同大小；暴击仍单独显示）
const NUMBER_RESERVE = 4;  // T-023：数字池快满时留给暴击的位置；普通数字到这里改为并进这只怪还在飘的数字，并不进就不显示（numbersThrottled）
const FLASH_SMALL = 200;   // T-023：小于这个尺寸的光斑算「命中白闪」，限量；首领 / 拾取 / 大爆炸等大光斑不限
const FLASHES_PER_FRAME = 6; // T-023：每帧最多新开几个小光斑（重叠的白闪不再盖住敌方弹道和预警）
const FLASH_RESERVE = 8;   // T-023：光斑池留给大光斑的位置
const REACTION_TEXT_GAP = 0.35;
const BOSS_RESIST_FLOOR = 0.5;  // Boss 元素抗性下限（设计指导 v2 D10） // 同一种反应全屏飘字的最小间隔（秒）
const HURT_COLOR = '#ff6b5e'; // 主角挨打
const DOT_POP = 5; // 持续伤害攒够这么多（显示 50）才飘一次：刚中毒 / 刚点着时一跳只有零点几
const RESIST_NOTE = { name: '抵抗', css: '#a8a4c8' };
const REACTION_ID = new Map(Object.entries(REACTIONS).map(([id, r]) => [r, id])); // 反应对象 → id（事件总线用）
const WEAK_NOTE = { name: '弱点', css: '#ffe066' };

export class Combat {
  constructor(scene, enemies, run, player) {
    this.scene = scene;
    this.enemies = enemies;
    this.run = run;
    this.player = player;
    this.elementBias = null; // 关卡元素环境（GameScene 按关卡设置）
    this.clear = null;       // 画面清爽（systems/clarity.js，T-105 试验）
    this.killListeners = []; // (enemy) => void，例如掉经验球

    this.texts = new Pool(() => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '26px', fontStyle: 'bold',
      color: '#ffffff', stroke: '#0a0814', strokeThickness: 5,
    }).setOrigin(0.5).setDepth(DEPTH.damageText), LIMITS.maxDamageTexts);

    this.flashes = new Pool(() => scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD), 40);
    this.rings = new Pool(() => scene.add.image(0, 0, 'ring').setDepth(DEPTH.effect).setBlendMode(ADD), 30);
    this.spreadFx = new SpreadFx(scene);
    this.streaks = new Pool(() => scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.effect).setBlendMode(ADD), 24);
    this.bolts = new Pool(() => new Lightning(scene).setDepth(DEPTH.effect).setBlendMode(ADD), 40);
    this.reactionTexts = new Pool(() => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff',
      stroke: '#0a0814', strokeThickness: 5,
    }).setOrigin(0.5).setPadding(12).setDepth(DEPTH.damageText + 1), 12);
    this.emitters = new Map(); // `${texture}:${color}` -> 粒子发射器
    // 对象池名字（池满丢弃按名字统计，core/pool.js Pool.dropsBy）
    this.texts.name = 'damageTexts';
    this.flashes.name = 'flashes';
    this.rings.name = 'rings';
    this.streaks.name = 'streaks';
    this.bolts.name = 'bolts';
    this.reactionTexts.name = 'reactionTexts';

    this.status = new StatusSystem(this);
    this.reactions = new Reactions(this);
    this.traits = new ElementTraits(this);
    this.buildup = new Buildup(this); // 元素累积（满了触发毒发 / 易碎 / 爆燃 / 水牢 / 卷起 / 石化）
    this.deathFx = new DeathFx(this);
    this.bus = new CombatEvents(); // 战斗事件总线（ES-CORE-02）：遗物 / 角色 / 图鉴监听这里；GameScene.bus 是同一个
    this.ledger = new Ledger(run); // 战斗记账：有效 / 溢出伤害、击杀、反应（结算战报、平衡脚本读取）
    this.reactionShownAt = {};      // 反应名 -> 上次飘字时间（全屏限频）
    this.frame = 0;         // 帧计数（反应预算按帧清零）
    this.mergedNumbers = 0; // 合并掉的伤害数字（测试读取）
    this.numbersThrottled = 0; // T-023：池快满、并不进去而没显示的普通数字（测试读取；和池丢弃分开计）
    this.flashesThrottled = 0; // T-023：超过每帧限量没开的小光斑（测试读取）
    this.reactionMul = 1;   // 增伤反应的额外倍数（全局天赋「元素」线，systems/talents.js）
    this.hitSeq = 0;        // 每次 hit() 自增，电弧用来避免重复选中
    this._opts = {};
  }

  onKill(fn) {
    this.killListeners.push(fn);
  }

  focus = null; // { el, mul }：元素试验进行中（systems/map-events.js）

  // 技能命中。opts: { weapon, fromX, fromY, knockback, color, small, noTrait, bare }；bare：不加元素累积、不挂状态，只有伤害（冰棱多打的那几下，ES-HASTE-02）
  // 附带的元素 = 融合元素 ?? 技能自身元素（激光未融合时没有元素）；noTrait：不施加元素特性（连锁闪电自己处理）
  hit(e, amount, opts) {
    if (e.dead || amount <= 0) return;
    const air = opts.ground && this.aloft(e); // 地面来源打到飞着的怪（ES-AIR-01）
    if (this.focus && opts.weapon.hasElement && !opts.weapon.hasElement(this.focus.el)) amount *= this.focus.mul; // 元素试验（T-122）进行中：别的元素伤害降低
    this.hitSeq++;
    const prevSrc = this.hitSrc;
    this.hitSrc = skillLabel(opts.weapon); // 记账：这次命中引起的反应 / 连带伤害 / 挂上的持续伤害都算给这个技能
    const w = opts.weapon;
    // ES-AUDIO-03：连锁由 bolt 发声，火焰命中加短促的灼烧声。
    if (w.id === 'flame') Sound.play('sear');
    else if (!opts.small && w.id !== 'chain') Sound.play('hit');
    // 附带的元素：融合元素（暗 / 光这类主武器元素不算，用主体自己的元素）?? 技能自身元素
    const element = (w.fused && ELEMENTS[w.fused] ? w.fused : null) || w.def.element;
    const lv = w.fused ? 5 : w.level;
    if (this.bus.has('hit')) this.bus.emit('hit', { e, amount, weapon: w, element: element || null });
    const o = this._opts;
    o.element = element;
    o.direct = true;
    o.fromX = opts.fromX;
    o.fromY = opts.fromY;
    o.knockback = (opts.knockback || 0) * (element && !opts.rawKnock ? this.traits.knockbackMul(element) : 1);
    this.traits.stunMul = air ? 0 : opts.stunMul ?? 1;
    o.small = opts.small || false;
    o.blast = opts.blast || false;     // 爆心在怪身上的爆炸：不往主角这边推（ES-BLAST-01）
    o.noReact = opts.noReact || false; // 这一击不触发元素反应（极寒奇点外圈：潮湿的怪不会被冻在黑洞外面）
    o.weapon = w;
    o.fx = element || w.def.mainElement || 'light'; // 没有元素的命中来自主武器（光 / 暗）→ 对应击杀特效
    o.color = element ? ELEMENTS[element].text : (opts.color || (MAIN_ELEMENTS[o.fx] || LIGHT).text);
    o.fx2 = w.fused ? (w.def.element || w.def.mainElement || 'light') : null; // 融合技能：主体自己的元素作为第二击杀特效
    const x = e.x;
    const y = e.y;
    // 融合 / 合成技能 = 双属性伤害（用户 12-12：都独立计算，保留原本属性的数字显示，颜色也对应）：
    // 伤害一半按融合元素（触发反应）、一半按另一个元素（只算抗性 / 弱点 / 地图环境，不重复触发反应），各自飘自己颜色的数字
    const second = this.secondElement(w, o.fx), soft = (el) => (air && el === 'earth' ? GROUND_ON_AIR : 1); // 只减土的那一份
    if (second) {
      this.damage(e, amount * 0.5 * soft(o.fx), o);
      if (!e.dead) {
        const o2 = this._opts2 || (this._opts2 = {});
        o2.element = null;
        o2.direct = true;
        o2.fromX = opts.fromX;
        o2.fromY = opts.fromY;
        o2.knockback = 0;
        o2.small = o.small;
        o2.weapon = w;
        o2.fx = second;
        o2.fx2 = o.fx;
        o2.color = (ELEMENTS[second] || MAIN_ELEMENTS[second] || LIGHT).text;
        this.damage(e, amount * 0.5 * soft(second), o2);
      }
    } else {
      this.damage(e, amount * soft(o.fx), o);
    }
    // 暗的特色：最大生命百分比伤害（暗系融合 / 真空射线，mod pctHp；精英一半、Boss 四分之一）
    const pct = opts.pctHp ?? (w.mod ? w.mod('pctHp', 0) : 0);
    if (pct > 0 && !e.dead) this.damage(e, e.maxHp * pct * (e.boss ? 0.25 : e.elite ? 0.5 : 1), { small: true, fx: 'void', color: MAIN_ELEMENTS.void.text, weapon: w });
    if (element && !opts.noTrait) this.traits.apply(e, element, amount, lv, x, y);
    if (!e.dead && !opts.bare) {
      // 元素累积：技能带的所有元素都累积（融合 / 合成技能两个元素都算；用户：所有属性的额外效果在融合后的新技能都具备）
      if (element) this.buildup.add(e, element, amount);
      const host = w.fused ? (w.def.element || w.def.mainElement) : null;
      if (host && host !== element) this.buildup.add(e, host, amount);
      if (w.fusion && w.fusion.result === w.id) for (const el of w.fusion.els) if (el !== element) this.buildup.add(e, el, amount);
      // 三元素终极技（ES-TRI-01）：第三个元素也累积、挂状态、触发元素特效（电弧等），按一半强度
      if (w.triEl && w.triEl !== element && !e.dead) {
        this.buildup.add(e, w.triEl, amount);
        if (!opts.noTrait) this.traits.apply(e, w.triEl, amount * 0.5, 5, x, y);
      }
      // 土的特殊效果：打断突进（冰狼蓄力 / 冲刺、爆裂虫引信、雷灵瞬移计时）；融合 / 合成的土系技能也有
      if (!e.dead && !air && e.def.behavior && w.hasElement && w.hasElement('earth') && this.scene.behaviors) this.scene.behaviors.interrupt(e);
      // 光的特殊效果：照住会瞬移的怪（ES-COUNTER-01，behaviors.expose）；融合后的光系技能也有
      if (!e.dead && e.def.behavior && w.hasElement && w.hasElement('light') && this.scene.behaviors) this.scene.behaviors.expose(e);
    }
    // 融合后保留主体自己的元素状态：dual 组合都保留；水 / 火 / 毒（潮湿、灼烧、中毒这类 debuff）任何组合都保留（用户）
    if (!opts.bare && w.fusion && w.def.element && (w.fusion.dual || KEEP_DEBUFF.has(w.def.element))) this.traits.applyStatus(e, w.def.element, amount, 5);
    this.traits.stunMul = 1;
    if (this.scene.terrain && !opts.echo) this.scene.terrain.onHit(x, y, e, element, second); // 元素地块（T-090）：只有技能直接命中会触发
    this.hitSrc = prevSrc;
  }

  /**
   * 飞在空中、贴地的攻击只能擦到：蝙蝠、雷灵、小眼魔一直算；剪翼鳐高飞时本来就打不到，落下来算在地上；首领不算。试验没开 = 一律不算
   * @module M03
   * @feature ES-AIR-01
   * @owner Claude（任务 T-188，设计 Codex 大纲第 11 章）
   * @status REVIEW
   * @contract 默认关；只减地面来源里土的那一份伤害，不晕、不打断、不截停；直接打击、反震、融合另一系、地形和领域都不动
   * @depends config/elements.js GROUND_ON_AIR, config/enemies.js flying
   * @verify tools/test/check-earth-air.mjs
   * @evidence pending
   * @completed pending
   */
  aloft(e) {
    if (!this.airSoft || !e.def.flying || e.boss || e.def.behavior?.type === 'swooper') return false;
    const t = this.scene.training;
    if (t && !t.airTold) { t.airTold = true; this.scene.scene.get('Hud')?.showDiscovery?.('飞在空中：地刺只伤一半，也晕不住'); }
    return true;
  }

  // 融合技能的第二个元素（主体自己的元素 / 合成技能组合里的另一个元素）；不是融合技能返回 null
  secondElement(w, first) {
    if (w.fused) {
      const host = w.def.element || w.def.mainElement || 'light';
      const other = host !== first ? host : w.fused; // 暗融合进火：第一部分是火，第二部分是暗
      return other !== first ? other : null;
    }
    if (w.fusion && w.fusion.result === w.id && w.fusion.els) return w.fusion.els.find((el) => el !== first) || null;
    return null;
  }

  // opts: { element, direct, fromX, fromY, knockback, color, small, blast, noReact }
  // direct（武器直接命中）时判定暴击；带 element 时结算元素反应（可能改变伤害、触发额外效果）。
  // 持续伤害、反应连带伤害、电弧都不带 element，不会再触发反应。
  // fx：击杀特效用的元素（没有 element 的连带伤害也可以指定，例如灼烧跳伤 = fire）
  damage(e, amount, opts = {}) {
    if (e.dead || amount <= 0) return;
    const fx = opts.element || opts.fx;
    if (fx) {
      e.lastElement = fx;
      e.lastElement2 = opts.fx2 || null;
    }
    if (opts.fromX !== undefined) {
      e.lastFromX = opts.fromX;
      e.lastFromY = opts.fromY;
    }
    let crit = false;
    if (opts.direct) {
      const ps = this.player.stats;
      if (ps.critChance > 0 && rand() < ps.critChance) {
        crit = true;
        amount *= ps.critMul;
      }
    }
    if (e.poison > 0) amount *= 1 + e.poison * TRAITS.poison.vuln; // 中毒易伤
    if (e.blindT > 0) amount *= 1 + STATUS.blindVuln;               // 致盲易伤（沙尘暴）
    if (e.brittleT > 0) amount *= 1 + e.brittleVuln;                // 易碎（元素累积 · 电）
    if (e.openUp > 0 && e.openUp !== 1) amount *= e.openUp;         // 角锤犀卡住角、炭炉兽歇着（多受伤），霜绒有壳挡着（少受伤）（ES-FOE-01）
    if (e.elite && this.eliteUp) amount *= this.eliteUp;            // 猎王徽记（ES-RELIC-02）
    if (this.bared) amount *= this.bared.get(e.serial) || 1;        // 极昼的光照出的弱点（systems/storm-fields2.js）：{ 怪的编号 → 倍数 }，平时没有
    if (e.soakT > 0 && (opts.element || opts.fx) === 'thunder') amount *= 1 + BUILDUP.water.thunderVuln; // 浸透（元素累积 · 水）：电伤害 +30%
    // 元素抗性 / 弱点：敌人配置 elementMul，例如 { fire: 0.5, water: 1.5 }（P3 关卡的新怪用）
    const fxEl = opts.element || opts.fx;
    let elMul = 1;
    // 材质默认倍率（ES-ACID-01）：怪自己的 elementMul 有这个元素时优先用自己的；锈蚀期间去掉材质自带的抗性（< 1 的项）
    let mul = fxEl && e.def.elementMul ? e.def.elementMul[fxEl] : undefined;
    if (mul === undefined && fxEl && e.def.material) {
      const mm = MATERIALS[e.def.material] && MATERIALS[e.def.material].mul[fxEl];
      if (mm !== undefined && !(mm < 1 && e.rustT > 0)) mul = mm;
    }
    const fear = !!(e.fears && fxEl && e.fears.fit.includes(fxEl)); // 敌情（ES-INTEL-01）：这一类怪怕它，自己的抗性不算
    if (fear) mul = Math.max(1, mul ?? 1);
    if (mul !== undefined) {
      elMul = mul;
      if (e.boss && elMul < BOSS_RESIST_FLOOR) elMul = BOSS_RESIST_FLOOR; // 设计指导 v2 D10：Boss 不接近免疫任何元素
      amount *= elMul;
      this.noteElementMul(e, elMul);
    }
    if (fear) {
      amount *= e.fears.weak;
      const now = this.scene.time.now;
      if (now - (this.fearAt || 0) > 2500) { this.fearAt = now; this.showReaction(e, WEAK_NOTE); } // 一群怪一起怕：全场隔 2.5 秒提示一次
    }
    // 精英词缀「元素护盾」（systems/affixes.js）：对一种元素只受 40% 伤害
    if (fxEl && e.wardEl === fxEl) {
      amount *= WARD_MUL;
      if (elMul >= 1) this.noteElementMul(e, WARD_MUL);
      elMul = Math.min(elMul, WARD_MUL);
    }
    // 关卡元素环境（config/stages.js elementBias）：例如沼泽 电 ×1.3、火 ×0.8
    if (fxEl && this.elementBias && this.elementBias[fxEl] !== undefined) amount *= this.elementBias[fxEl];
    if (opts.element && !opts.noReact) {
      const pre = amount;
      amount = this.reactions.resolve(e, amount, opts.element, opts);
      if (amount > pre) {
        if (this.reactionMul !== 1) amount *= this.reactionMul; // 天赋「元素」：增伤反应再加成
        if (this.scene.resonance) amount *= this.scene.resonance.reactMul(opts.element); // 共鸣 5 点（风暴试验，T-109）
      }
      if (e.dead) return; // 反应的连带伤害可能已经把它打死
    }
    const hpBefore = e.hp;
    e.hp -= amount;
    this.ledger.damage(e, amount, hpBefore, opts, this.hitSrc);
    if (this.bus.has('damage')) {
      const eff = Math.max(0, Math.min(amount, hpBefore));
      this.bus.emit('damage', { e, amount, eff, over: amount - eff, element: fxEl || null, direct: !!opts.direct, crit, src: e.lastSrc || null });
    }
    if (opts.blast) this.enemies.blastReact(e, opts.fromX, opts.fromY, opts.knockback || 0); // 爆心在怪身上的爆炸（ES-BLAST-01）
    else if (!opts.small) this.enemies.hitReact(e, opts.fromX ?? e.x, opts.fromY ?? e.y, opts.knockback || 0);
    // 被抵抗的伤害数字变灰
    this.showNumber(e.x, e.y - e.radius, amount, crit ? CRIT_COLOR : elMul < 1 ? RESIST_COLOR : opts.color, opts.small && elMul <= 1, crit, e, !!opts.small);
    if (e.hp <= 0) this.kill(e);
  }

  // 元素抗性 / 弱点提示：同一敌人 1.2 秒内最多飘一次"抵抗" / "弱点"
  noteElementMul(e, mul) {
    if (mul === 1) return;
    const now = this.scene.time.now;
    if (now - (e.elNoteAt || 0) < 1200) return;
    e.elNoteAt = now;
    this.showReaction(e, mul < 1 ? RESIST_NOTE : WEAK_NOTE);
  }

  kill(e) {
    if (e.dead) return;
    this.run.kills++;
    this.ledger.kill(e);
    this.bus.kill(e, e.lastSrc);
    if (e.lastElement === 'fire') Sound.play('sear');
    else if (e.lastElement === 'thunder') Sound.play('arc');
    else Sound.play('kill');
    if (e.poison > 0) this.status.contagion(e); // 毒的传染：死亡时毒传给周围
    this.deathFx.play(e); // 按最后受到的元素播放击杀特效
    for (const fn of this.killListeners) fn(e);
    this.enemies.release(e);
  }

  // 主角挨打飘的红字（ES-NUM-02）。不和打怪的数字合并；数字池快满时照样出（主角的血最要紧）
  showHurt(x, y, text) {
    if (!Settings.numbers) return;
    const t = this.texts.obtain();
    if (!t) return;
    t.total = 0;
    t.owner = -1;
    t.color0 = HURT_COLOR;
    t.crit = true; // 当成暴击处理：别的数字不会并进来
    t.setText('−' + text).setPosition(x, y).setColor(HURT_COLOR).setFontSize(30).setScale(1.25).setAlpha(1);
    t.life = NUMBER_LIFE;
    t.small = false;
  }

  /**
   * @module M09
   * @feature ES-PERF-05
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 同一只怪短时间内同颜色同大小的伤害数字合并；暴击不合并；只影响显示
   * @depends M04/combat.damage
   * @verify tools/test/check-perf.mjs（merge）
   * @evidence pending
   * @completed pending
   */
  // e（可选）：同一只怪 NUMBER_MERGE 秒内同颜色、同大小的数字合并成一个（设计指导 v2 §15，ES-PERF-05）——
  // 持续伤害、连锁、扩散叠在一起时不再刷满屏，暴击单独显示。合并后数字回弹一下，表示又加了。
  // dot = 持续伤害的一跳（打到弱点时字号会放大，所以和 small 分开传）
  showNumber(x, y, amount, color = '#ffffff', small = false, crit = false, e = null, dot = small) {
    if (!Settings.numbers) return; // 设置：伤害数字关
    // T-023：同一只怪 NUMBER_MERGE 秒内的数字合并（不管颜色 / 大小，保留第一个的颜色）；数字池快满时并进这只怪还在飘的数字
    // T-038：暴击既不并进别的数字，也不当后续普通 / 持续伤害的合并目标（池复用后旧引用指到同一只怪的暴击文字也不行）
    const c = e && crit && this.clear ? e.critText : null; // 画面清爽（T-105 试验）：同一只怪的暴击也合并，还带感叹号
    if (c && c.crit && c.owner === e.serial && c.life > NUMBER_LIFE - NUMBER_MERGE && c._poolIndex >= 0) {
      c.total += amount;
      c.setText(num(c.total) + '!').setScale(1.35);
      this.mergedNumbers++;
      return;
    }
    const m = e && !crit ? e.numText : null;
    const alive = m && !m.crit && m.owner === e.serial && m.life > 0.1 && m._poolIndex >= 0;
    const crowded = !crit && this.texts.size >= this.texts.max - NUMBER_RESERVE;
    if (alive && (m.life > NUMBER_LIFE - NUMBER_MERGE || crowded)) {
      m.total += amount;
      m.setText(num(m.total));
      if (!m.small) m.setScale(1.25);
      this.mergedNumbers++;
      return;
    }
    if (crowded) { this.numbersThrottled++; return; }
    // 一跳太小的先攒着，够了再飘（负责人 12-24：不能小到 1 和 2）。攒的数不丢，合在下一次里；对象池复用时按 serial 清零
    if (dot && !crit && e) {
      if (e.dotOf !== e.serial) { e.dotOf = e.serial; e.dotAcc = 0; }
      e.dotAcc += amount;
      if (e.dotAcc < DOT_POP) return;
      amount = e.dotAcc;
      e.dotAcc = 0;
    }
    const t = this.texts.obtain();
    if (!t) return;
    t.total = amount;
    t.owner = e ? e.serial : -1;
    t.color0 = color;
    t.crit = crit;
    if (e && !crit) e.numText = t; // 暴击不覆盖这只怪的普通合并引用
    t.setText(num(amount) + (crit ? '!' : '')) // 显示 ×10 取整（ES-NUM-02，core/num.js）
      .setPosition(x + (fxRand() - 0.5) * 20, y)
      .setColor(color)
      .setFontSize(small ? 20 : crit ? 36 : 28)
      .setScale(small ? 1 : crit ? 1.5 : 1.25)
      .setAlpha(1);
    t.life = NUMBER_LIFE;
    t.small = small;
    if (this.clear) {
      if (e && crit) e.critText = t;
      this.clear.place(t, [this.texts, this.reactionTexts]);
    }
  }

  /**
   * @module M04
   * @feature ES-REACT-02.a
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 反应次数照常记账；本局第一次一定飘字；同种反应全屏限频
   * @depends M04/Ledger.reaction
   * @verify tools/test/check-ledger.mjs（labels）
   * @evidence pending
   * @completed pending
   */
  // 反应名飘字：比伤害数字大、带同色发光，同一敌人短时间内只显示一次。
  // 设计指导 §4：本局第一次出现的反应飘得更大更久（"第一次成功传导时显示'导电'"）；之后同一种反应全屏
  // REACTION_TEXT_GAP 秒内只飘一次（满屏潮湿时风一刮全是"扩散"），次数照常记账。
  showReaction(e, reaction) {
    const note = reaction === RESIST_NOTE || reaction === WEAK_NOTE;
    const now = this.scene.time.now;
    const first = !note && this.ledger.reactions[reaction.name] === undefined;
    if (!note) {
      this.reactionCount = (this.reactionCount || 0) + 1; // 测试脚本读取
      this.ledger.reaction(reaction.name);
      const id = REACTION_ID.get(reaction);
      if (id && this.bus.has('reaction')) this.bus.emit('reaction', { e, id, name: reaction.name, src: this.hitSrc || null });
    }
    if (!first && now - (this.reactionShownAt[reaction.name] ?? -1e9) < REACTION_TEXT_GAP * 1000) return;
    if (e.reactionTextAt === now) return;
    Sound.play('reaction');
    this.reactionShownAt[reaction.name] = now;
    e.reactionTextAt = now;
    const t = this.reactionTexts.obtain();
    if (!t) return;
    t.setText(reaction.name).setPosition(e.x, e.y - e.radius - 26)
      .setColor(reaction.css).setShadow(0, 0, reaction.css, 10, false, true)
      .setScale(first ? 2.1 : 1.5).setAlpha(1);
    t.life = first ? 1.5 : 0.8;
    if (this.clear) this.clear.place(t, [this.texts, this.reactionTexts]);
    this.reactionLabels = (this.reactionLabels || 0) + 1; // 测试脚本读取（实际飘出的字数）
  }

  // 闪电：中点位移法生成自然的折线路径，画法（柔边渐变光带、分叉、两端光团）见 systems/lightning.js，220ms 淡出。
  // sfx：'thunder' 落雷（天雷 / 雷暴 / Boss）、'zap' 闪电出手、'arc' 小电弧；不传按粗细选（12-14 用户：闪电声音分几种、多了不能吵）
  // edge：再缠一条另一种颜色的细电弧（炎链：橙色主电 + 电紫细弧）
  bolt(x1, y1, x2, y2, color, core, width = 1, sfx, edge = 0) {
    Sound.play(sfx || (width >= 1.4 ? 'thunder' : width >= 0.9 ? 'zap' : 'arc'));
    const g = this.bolts.obtain();
    if (!g) return;
    const pts = this.boltPath(x1, y1, x2, y2);
    g.bolt(pts, width, color, core, sfx === 'thunder' || width >= 1.4);
    if (edge) { // 发光层里会被橙光冲白：交给 FusionHues 的实色层画
      const list = this.edgeArcs || (this.edgeArcs = []);
      if (list.length < 28) list.push({ pts: this.boltPath(x1, y1, x2, y2), color: edge, width, at: this.scene.run.time });
    }
    g.setAlpha(1);
    this.scene.tweens.add({
      targets: g, alpha: 0, duration: 220, ease: 'Quad.easeIn',
      onComplete: () => this.bolts.release(g),
    });
  }

  // 中点位移：每轮在每段中点沿法线随机偏移，偏移量逐轮减半 → 大弯 + 小抖动
  boltPath(x1, y1, x2, y2) {
    let pts = [x1, y1, x2, y2];
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    let disp = Math.min(40, len * 0.16);
    const rounds = Math.min(5, Math.max(2, Math.ceil(Math.log2(len / 16))));
    for (let r = 0; r < rounds; r++) {
      const next = [pts[0], pts[1]];
      for (let i = 0; i < pts.length - 2; i += 2) {
        const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3];
        const sx = bx - ax, sy = by - ay;
        const sl = Math.hypot(sx, sy) || 1;
        const o = (fxRand() - 0.5) * 2 * disp;
        next.push((ax + bx) / 2 - (sy / sl) * o, (ay + by) / 2 + (sx / sl) * o, bx, by);
      }
      pts = next;
      disp *= 0.5;
    }
    return pts;
  }

  // 一次性光斑（爆炸闪光、死亡闪光）
  flash(x, y, size, color, alpha = 0.9, duration = 220) {
    // T-023：小光斑（命中白闪）每帧限量、给大光斑留位置；大光斑（首领、拾取、大爆炸）照常
    if (size < FLASH_SMALL) {
      if (this.flashFrame !== this.frame) { this.flashFrame = this.frame; this.flashBudget = FLASHES_PER_FRAME; }
      if (this.flashBudget <= 0 || this.flashes.size >= this.flashes.max - FLASH_RESERVE) { this.flashesThrottled++; return; }
      this.flashBudget--;
    }
    const f = this.flashes.obtain();
    if (!f) return;
    const s = size / 128;
    if (this.clear) alpha *= this.clear.dim(x, y);
    f.setPosition(x, y).setTint(color).setScale(s * 0.7).setAlpha(alpha);
    this.scene.tweens.add({
      targets: f, scale: s, alpha: 0, duration, ease: 'Quad.easeOut',
      onComplete: () => this.flashes.release(f),
    });
  }

  // 冲击波环
  shockwave(x, y, radius, color) {
    const r = this.rings.obtain();
    if (!r) return;
    const s = (radius * 2) / 108; // ring 贴图里环的直径约 108px
    r.setPosition(x, y).setTint(color).setScale(s * 0.35).setAlpha(1);
    this.scene.tweens.add({
      targets: r, scale: s, alpha: 0, duration: 300, ease: 'Cubic.easeOut',
      onComplete: () => this.rings.release(r),
    });
  }

  // 元素爆炸 = 闪光 + 冲击波 + 火花
  explosion(x, y, radius, element) {
    Sound.play('explode');
    const el = ELEMENTS[element];
    this.flash(x, y, radius * 2.4, el.color, 0.85, 260);
    this.shockwave(x, y, radius, el.color);
    this.burst(x, y, el.core, 9, 'spark', { speed: 320, life: 300, scale: 0.9 });
  }

  emitter(texture, color, cfg = {}) {
    const key = `${texture}:${color}:${cfg.speed || 0}:${cfg.life || 0}:${cfg.gravityY || 0}`;
    let em = this.emitters.get(key);
    if (!em) {
      const sp = cfg.speed || 200;
      em = this.scene.add.particles(0, 0, texture, {
        speed: { min: sp * 0.35, max: sp },
        lifespan: { min: (cfg.life || 380) * 0.6, max: cfg.life || 380 },
        scale: { start: cfg.scale || 0.8, end: 0 },
        alpha: { start: 1, end: 0 },
        rotate: texture === 'spark' || texture === 'shard' ? { min: 0, max: 360 } : 0,
        tint: color,
        gravityY: cfg.gravityY || 0,   // 负数 = 往上飘（火苗）
        blendMode: 'ADD',
        emitting: false,
      }).setDepth(DEPTH.effect);
      this.emitters.set(key, em);
    }
    return em;
  }

  burst(x, y, color, count, texture = 'ember', cfg) {
    this.emitter(texture, color, cfg).explode(count, x, y);
  }

  // 风痕：从 (x1,y1) 甩到 (x2,y2) 的一道细光，沿方向伸长后淡出（保留给直接攻击）
  streak(x1, y1, x2, y2, color) {
    const s = this.streaks.obtain();
    if (!s) return;
    const len = Math.hypot(x2 - x1, y2 - y1);
    s.setPosition(x1, y1).setRotation(Math.atan2(y2 - y1, x2 - x1)).setTint(color).setAlpha(1).setScale(0.05, 0.9);
    this.scene.tweens.add({
      targets: s, scaleX: len / 64, duration: 160, ease: 'Quad.easeOut',
      onComplete: () => this.scene.tweens.add({
        targets: s, alpha: 0, duration: 380, onComplete: () => this.streaks.release(s),
      }),
    });
    this.burst(x2, y2, color, 5, 'spark', { speed: 160, life: 300, scale: 0.7 });
    this.flash(x2, y2, 60, color, 0.6, 220);
  }

  // 冻结特效：冰晶迸开 + 冷光（status.freeze 刚冻住时调用）
  freezeFx(e) {
    this.flash(e.x, e.y, e.radius * 3.2, HEX.ice, 0.7, 220);
    this.burst(e.x, e.y, HEX.iceCore, 5, 'shard', { speed: 150, life: 360, scale: 0.25 });
  }

  update(dt) {
    this.frame++;
    this.frameDt = dt; // 反应预算按时长折算
    this.status.update(dt);
    this.buildup.update(dt);
    this.deathFx.update(dt);
    this.spreadFx.update(dt);

    // 飘字：弹出后上浮淡出
    this.texts.forEachActive((t) => {
      t.life -= dt;
      t.y -= 70 * dt;
      if (!t.small && t.scale > 1) t.setScale(Math.max(1, t.scale - dt * 3));
      t.setAlpha(Math.min(1, t.life / 0.3));
      if (t.life <= 0) this.texts.release(t);
    });
    this.reactionTexts.forEachActive((t) => {
      t.life -= dt;
      t.y -= 40 * dt;
      if (t.scale > 1) t.setScale(Math.max(1, t.scale - dt * 4));
      t.setAlpha(Math.min(1, t.life / 0.25));
      if (t.life <= 0) this.reactionTexts.release(t);
    });
  }
}
