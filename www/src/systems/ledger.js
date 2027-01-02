// 战斗记账（设计指导 §5 接口约定 5、§6 平衡验证）：本局每次扣血都记一笔，结算战报 / 平衡脚本 / 测试读取。
//   伤害：按来源（技能名；没有技能的持续伤害 / 反应连带按元素归类）记 有效伤害（实际扣掉的生命）和 溢出伤害（超出剩余生命的部分，单列），
//         直接命中 / 次级（持续、反应、百分比）分开；击杀算给最后一击的来源。
//   反应：每种反应触发次数。
//   玩家受伤：碰撞 / 弹幕 / 技能（Boss 砸地、毒池）分开（entities/player.js takeDamage 的 kind）。
//   对象池：池满被丢弃的次数（core/pool.js Pool.drops）。
//   事件日志（log = true 时）：最近 LOG_MAX 条 { t, cast, src, target, direct, el, amt, over }，target 用 e.serial（对象池复用时不靠引用）。
/**
 * @module M04
 * @feature ES-BAL-02.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 每次扣血只记一次（有效 + 溢出 = 结算前伤害）；同一只怪只算一次击杀；记账不改变伤害结果
 * @depends M04/combat.damage kill showReaction, M09/Pool.drops, M03/WeaponBase.castId
 * @verify tools/test/check-ledger.mjs
 * @evidence pending
 * @completed pending
 */
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';

const LOG_MAX = 600;

// 技能显示名：融合 / 合成技能用组合名，觉醒过的起始技能带路线名
export function skillLabel(w) {
  if (!w) return null;
  if (w.actName) return w.actName;  // 主角按钮（ES-MAIN-01）
  if (w.triad) return w.triad.name; // 三元素终极技（ES-TRI-01）
  if (w.fusion && (w.fused || w.fusion.result === w.id)) return w.fusion.name;
  return w.def ? w.def.name : String(w.id);
}

function elName(el) {
  const c = ELEMENTS[el] || MAIN_ELEMENTS[el];
  return c ? c.name : '无';
}

export class Ledger {
  constructor(run) {
    this.run = run;
    this.src = new Map();      // 来源名 -> { eff, over, hits, kills, direct, secondary }
    this.reactions = {};       // 反应名 -> 次数
    this.reactionFirst = {};   // 反应名 -> 第一次触发的时间
    this.spread = {};          // 反应 id -> { n 一共多打中几只, times 往外传了几次 }（ES-REPORT-04）
    this.log = false;
    this.events = [];
    this.kills = 0;
    this.perMin = [];          // 每分钟（局内时间）有效伤害（ES-REPORT-02 伤害曲线）
    this.byEl = {};            // 元素 -> 有效伤害（元素研究院经验，ES-LAB-01）
  }

  // 来源：直接命中 / 带 weapon 的连带 → 技能名；持续伤害带 src（挂上它的技能）；命中过程中触发的反应 → 正在结算的技能（hitSrc）；
  // 都没有（Boss 技能反弹之类）→ 按元素归类
  sourceOf(opts, hitSrc) {
    if (opts && opts.weapon) return skillLabel(opts.weapon);
    if (opts && opts.src) return opts.src;
    if (hitSrc) return hitSrc;
    const el = opts && (opts.element || opts.fx);
    return `${elName(el)}·其他`;
  }

  // combat.damage 扣血时调用：amount = 结算后的伤害，hpBefore = 扣血前生命
  damage(e, amount, hpBefore, opts, hitSrc) {
    const eff = Math.max(0, Math.min(amount, hpBefore));
    const over = amount - eff;
    const key = this.sourceOf(opts, hitSrc);
    let s = this.src.get(key);
    if (!s) this.src.set(key, (s = { eff: 0, over: 0, hits: 0, kills: 0, direct: 0, secondary: 0 }));
    s.eff += eff;
    const el = opts && (opts.element || opts.fx);
    if (el) this.byEl[el] = (this.byEl[el] || 0) + eff;
    const m = Math.floor(this.run.time / 60);
    this.perMin[m] = (this.perMin[m] || 0) + eff;
    s.over += over;
    s.hits++;
    if (opts && opts.direct) s.direct += eff;
    else s.secondary += eff;
    e.lastSrc = key;
    if (this.log) {
      if (this.events.length >= LOG_MAX) this.events.shift();
      this.events.push({
        t: +this.run.time.toFixed(3), cast: (opts && opts.weapon && opts.weapon.castId) ?? null, src: key, target: e.serial,
        direct: !!(opts && opts.direct), el: (opts && (opts.element || opts.fx)) || null, amt: +amount.toFixed(2), over: +over.toFixed(2),
      });
    }
  }

  kill(e) {
    this.kills++;
    const s = this.src.get(e.lastSrc);
    if (s) s.kills++;
  }

  // 一次反应往外多打中 n 只（一只都没多打中也算一次，平均数才不会虚高）
  spreadHit(id, n) {
    const s = this.spread[id] || (this.spread[id] = { n: 0, times: 0 });
    s.n += n;
    s.times++;
  }

  reaction(name) {
    this.reactions[name] = (this.reactions[name] || 0) + 1;
    if (this.reactionFirst[name] === undefined) this.reactionFirst[name] = this.run.time;
  }

  // 结算 / 测试用的纯数据
  summary() {
    const rows = [...this.src.entries()].map(([name, s]) => ({ name, ...s }));
    rows.sort((a, b) => b.eff - a.eff);
    const total = rows.reduce((a, r) => a + r.eff, 0);
    return {
      total, overkill: rows.reduce((a, r) => a + r.over, 0), kills: this.kills,
      rows: rows.map((r) => ({ ...r, eff: Math.round(r.eff), over: Math.round(r.over), direct: Math.round(r.direct), secondary: Math.round(r.secondary), share: total ? r.eff / total : 0 })),
      reactions: { ...this.reactions },
      perMin: Array.from(this.perMin, (v) => Math.round(v || 0)),
    };
  }
}
