// 元素风暴的流程（V3.1 第 08 章，T-109～111）：充能、排名、风眼、释放、续局。九种风暴的效果在 storm-fields.js（电冰暗）和 storm-fields2.js，画面在 storm-art.js，数值在 config/storm.js。
//   off     还没有第一次融合 / 觉醒
//   charge  充能中，每 10 秒结一次账
//   wait    充满了，但共鸣最高的元素还不够 4 点：下一个事件一定是祭坛，够了马上出风眼
//   eye     风眼在场上（元素、阶数、强度这时就定下，之后换卡不变）
//   gap     没走进去，等 10 秒换个地方再出，重新排名
//   active  风暴进行中（不充能）
/**
 * @module M03
 * @feature ES-STORM-01
 * @owner Claude（主要开发者，直接推 main；设计 V3.1 第 08 章）
 * @status REVIEW
 * @contract 只在打开试验的局里起作用，没打开时什么都不改；时间只随 GameScene.step 走（暂停、选卡不动）；空打不充能；
 *           风暴自己的伤害、反应、击杀不充能；充能不看命中次数；同时最多一场；续局的位置（相对主角）、剩余时间、元素、强度照旧；
 *           不认识的快照版本只留充能，不恢复风眼和风暴；次元素字段 second 留空
 * @depends M01/config.storm, M08/Trials, M03/ResonanceSystem.rank, M04/Ledger, M12/Encounters, M06/storm-fields, M08/run-save
 * @verify tools/test/check-storm.mjs
 * @evidence pending
 * @completed pending
 */
import { STORM, STORMS, stormOf } from '../config/storm.js';
import { Research } from './research.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { WEAPONS } from '../config/weapons.js';
import { elementOfSkill } from '../config/fusions.js';
import { WeaponBase } from '../weapons/weapon-base.js';
import { rand } from '../core/rng.js';
import { Sound } from './sound.js';
import { Trials } from './trials.js';
import { FIELDS as FIRST3 } from './storm-fields.js';
import { FIELDS2 } from './storm-fields2.js';
import { Rival } from './storm-rival.js';
import { StormArt } from './storm-art.js';

export const elInfo = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el, color: 0xffffff, core: 0xffffff, css: '#ffffff' };
const TAG = '风暴 · ', FIELDS = { ...FIRST3, ...FIELDS2 };

// 风暴的伤害来源：技能的元素和等级，强度在生成风眼时锁定，不吃词缀 / 多重施法 / 觉醒
class StormSource extends WeaponBase {
  constructor(ctx, cfg, lock) {
    super(ctx, cfg.src);
    this.actName = TAG + cfg.name;
    this.level = 5;
    this.lock = lock;
  }

  hit(e, amount, fromX, fromY, knockback, extra = {}) {
    this.ctx.combat.hit(e, amount * this.lock, { weapon: this, fromX, fromY, knockback, color: this.palette.text, small: extra.small, blast: extra.blast, noTrait: true, noReact: extra.noReact });
  }
}

export class Storm {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'storm');
    this.ownGain = true;      // 本系补偿（对照用：关掉 = 基础版）
    this.state = 'off';
    this.charge = 0;
    this.winT = 0;            // 这 10 秒过了多久
    this.t = 0;               // gap 还剩几秒
    this.eye = null;          // { x, y, el, tier, lv, lock, life }
    this.act = null;          // { el, tier, lv, lock, left, dur, def, s, src }
    this.pick = null;         // 第一次融合：等玩家选投哪一边 [el, el]
    this.gave = false;        // 第一次的那一点给过没有
    this.first = null;        // 第一次是融合还是觉醒，等下一帧送
    // 记录（战报、测试读取）：opened 第几秒开始充能 / full 每次充满 / starts 每场 / missed 没走进去几次 / gains 各项来源加了多少
    this.log = { opened: null, ready: null, full: [], starts: [], missed: 0, gains: {}, peakShots: 0 };
    this.mark = null;
    this.alts = this.on && Trials.on(gs.run, 'study') ? Research.alts() : {}; // 研究 Lv6 的变体：开局定下，这一局不变
    this.once = false;        // 训练场：只刮点出来的那一场，不充能
    this.art = this.on ? new StormArt(gs) : null;
    this.rival = new Rival(this); // 首领争风眼（ES-STORM-07）
    if (!this.on) return;
    this.listen();
    const chain = gs.upgrades.onNote; // 任务计数也听这个
    gs.upgrades.onNote = (kind) => { if (chain) chain(kind); this.note(kind); };
  }

  // 打死怪：精英首领给充能；风暴里的焚世、瘟疫要知道谁死在哪
  listen() {
    this.gs.combat.onKill((e) => {
      if (((e.elite && !e.extra) || e.boss) && !this.mine(e.lastSrc)) this.gain('elite', STORM.gain.elite);
      if (this.act && this.act.def.kill) this.act.def.kill(this, this.act, e);
    });
  }

  mine(src) { return !!src && src.startsWith(TAG); }

  get main() { return elementOfSkill(WEAPONS[this.gs.mainWeapon]); }

  // 这一局这种元素的风暴是哪一个样子（名字、说明、数值）
  cfg(el) { return stormOf(el, this.alts[el]); }

  // 领先的元素：{ el, n } 或 null
  lead() {
    this.gs.resonance.refresh();
    return this.gs.resonance.rank(this.main)[0] || null;
  }

  say(text) { if (this.gs.onDiscover) this.gs.onDiscover(text); }

  // ---- 充能 ----
  gain(why, n) {
    if (this.state !== 'charge' || !(n > 0)) return;
    n = Math.min(n * (this.gainMul || 1), STORM.need - this.charge); // gainMul：每周风暴「风暴季」
    this.charge += n;
    this.log.gains[why] = (this.log.gains[why] || 0) + n;
  }

  // 学卡记录：融合 / 觉醒。第一次 = 打开量表 + 送一点共鸣（觉醒投自己，融合让玩家选一边）
  note(kind) {
    if (!this.on || (kind !== 'fusion' && kind !== 'awaken' && kind !== 'spec')) return;
    if (this.state === 'off') {
      this.state = 'charge';
      this.log.opened = Math.round(this.gs.run.time);
      this.remark();
      this.say('元素风暴开始充能');
    }
    this.gain('terminal', STORM.gain.terminal);
    if (!this.gave) this.first = kind; // 这一刻融合 / 觉醒还没真的装上（upgrades.apply 先记一笔再改），下一帧再看是哪种元素
  }

  // 第一次融合 / 觉醒送的那一点
  firstGift() {
    const kind = this.first;
    this.first = null;
    if (this.gave) return;
    this.gave = true;
    const els = this.fresh(kind);
    if (els.length > 1) this.pick = els;
    else if (els.length) this.give(els[0]);
  }

  // 刚融合 / 觉醒的是哪几种元素
  fresh(kind) {
    const list = [...this.gs.weapons.owned.values()];
    const inst = kind === 'fusion' ? list.find((i) => i.fusion && i.fusion.els) : list.find((i) => i.spec || i.awaken);
    return inst ? (kind === 'fusion' ? [...new Set(inst.fusion.els)] : [elementOfSkill(inst.def)]) : [this.main];
  }

  give(el) {
    const ex = this.gs.resonance.extra;
    ex[el] = (ex[el] || 0) + STORM.first;
    this.gs.resonance.refresh();
    this.say(`${elInfo(el).name}共鸣 +${STORM.first}`);
  }

  // 第一次融合：两边选一个（GameScene.openStormPick 用，和随机事件同一套卡片）
  open() {
    const els = this.pick, res = this.gs.resonance;
    this.pick = null;
    if (!els) return null;
    res.refresh();
    return {
      title: '元素共鸣', subtitle: '第一次融合：选一边多加一点共鸣，点数最高的元素会刮起风暴',
      cards: els.map((el) => {
        const p = res.points[el] || 0;
        return { kind: 'event', id: el, level: 0, isNew: false, name: `${elInfo(el).name}共鸣 +${STORM.first}`, desc: `${elInfo(el).name}共鸣 ${p} → ${p + STORM.first}${STORMS[el] ? `，风暴「${STORMS[el].name}」：${STORMS[el].tip}` : ''}`, color: elInfo(el).color, icon: elInfo(el).name };
      }),
      pick: (c) => this.give(c.id),
    };
  }

  // 事件拿到东西了（离开不算）
  event(kind) { if (this.on) this.gain(kind, STORM.gain[kind] || 0); }

  // 一个时间窗的起点：记下现在的伤害和反应次数，结账时看多了多少
  remark() {
    const L = this.gs.combat.ledger;
    this.winT = 0;
    this.mark = { byEl: { ...L.byEl }, reactions: { ...L.reactions } };
  }

  settle() {
    const L = this.gs.combat.ledger, m = this.mark, lead = this.lead();
    let sum = 0, own = 0, kinds = 0;
    for (const [el, v] of Object.entries(L.byEl)) {
      const d = v - (m.byEl[el] || 0);
      sum += d;
      if (lead && el === lead.el) own = d;
    }
    for (const [k, v] of Object.entries(L.reactions)) if (v > (m.reactions[k] || 0)) kinds++;
    if (sum > 0) {
      this.gain('base', STORM.gain.base);
      this.gain('react', kinds * STORM.gain.react);
      if (this.ownGain) this.gain('own', Math.round((own / sum) * STORM.gain.own));
    }
    this.remark();
  }

  // ---- 每帧 ----
  update(dt) {
    if (!this.on) return;
    if (this.first) this.firstGift();
    const p = this.gs.player;
    if (this.state === 'charge') {
      this.winT += dt;
      if (this.winT >= STORM.window) this.settle();
      if (this.charge >= STORM.need) this.full();
    } else if (this.state === 'wait') {
      this.t -= dt;
      if (this.t <= 0) { this.t = 0.5; this.tryEye(); }
    } else if (this.state === 'gap') {
      this.t -= dt;
      if (this.t <= 0) { this.state = 'wait'; this.t = 0; } // 重新排名、换个地方
    } else if (this.state === 'eye') {
      const o = this.eye;
      o.life -= dt;
      if (p.alive && Math.hypot(o.x - p.x, o.y - p.y) <= STORM.eyeR) { this.rival.drop(); this.release(); } // 主角先到
      else if (this.rival.update(dt, o)) { this.eye = null; this.state = 'gap'; this.t = STORM.gap; } // 被首领抢走（噩梦第二层）
      else if (o.life <= 0) {
        this.rival.drop();
        this.log.missed++;
        this.eye = null;
        this.state = 'gap';
        this.t = STORM.gap;
      }
    } else if (this.state === 'active') this.run(dt);
    this.art.update(this, dt);
  }

  full() {
    this.log.full.push(Math.round(this.gs.run.time));
    this.state = 'wait';
    this.t = 0;
    if (!this.tryEye()) this.say(this.why());
  }

  // 为什么出不来风眼
  why() {
    const l = this.lead();
    return l && l.n < STORM.tier ? `风暴充满了，${elInfo(l.el).name}共鸣还差 ${STORM.tier - l.n} 点：去下一个祭坛补` : '';
  }

  // 量表满了、还差共鸣：下一个事件一定刷祭坛（Encounters.nextKind 读）
  get wantAltar() { return this.on && this.state === 'wait' && (this.lead()?.n || 0) < STORM.tier; }

  tryEye() {
    const l = this.lead();
    if (!l || l.n < STORM.tier) return false;
    if (this.log.ready === null) this.log.ready = Math.round(this.gs.run.time); // 统计用：第几秒起出得来
    if (this.gs.run.sweep) return false;
    this.spawnEye(l.el, l.n);
    return true;
  }

  spawnEye(el, tier) {
    const at = this.spot();
    this.eye = { ...at, el, tier, lv: STORM.strong.filter((n) => tier >= n).length, lock: this.strength(tier), life: STORM.eyeLife };
    this.state = 'eye';
    this.say(`${this.cfg(el).name}风眼出现：${this.cfg(el).tip}`);
    Sound.play('open');
    return this.eye;
  }

  // 风暴多强：主角的伤害加成 × 共鸣加成，生成时定下
  strength(tier) { return this.gs.player.stats.damageMul * this.gs.resonance.dmgOf(tier); }

  // 周围一圈里怪最少的方向（12 个方向，从随机角度开始数，同样少取第一个）。地图没有墙，地上也没有会伤人的东西，只看怪
  spot() {
    const p = this.gs.player, a0 = rand() * Math.PI * 2, near = this._near || (this._near = []);
    let best = null, low = 1e9;
    for (let k = 0; k < 12; k++) {
      const a = a0 + (k / 12) * Math.PI * 2, x = p.x + Math.max(-STORM.side, Math.min(STORM.side, Math.cos(a) * STORM.dist)), y = p.y + Math.sin(a) * STORM.dist;
      let n = 0;
      for (const e of this.gs.grid.queryCircle(x, y, 190, near)) if (!e.dead) n += e.boss ? 20 : e.elite ? 6 : 1;
      if (n < low) { low = n; best = { x, y }; }
    }
    return best;
  }

  // ---- 释放 ----
  release() {
    const o = this.eye;
    this.eye = null;
    this.begin(o);
  }

  begin(o, left) {
    const cfg = this.cfg(o.el), dur = o.dur || STORM.dur[o.tier >= STORM.long ? 1 : 0]; // dur：主线领域自己定的时长
    this.state = 'active';
    this.act = { el: o.el, tier: o.tier, lv: o.lv, lock: o.lock, dur, left: left ?? dur, fresh: left === undefined, cfg, def: FIELDS[o.el], s: { t: 0 }, src: new StormSource(this.gs.weapons.ctx, cfg, o.lock) };
    if (left === undefined) {
      this.log.starts.push({ t: Math.round(this.gs.run.time), el: o.el, tier: o.tier });
      this.say(`${cfg.name} · ${dur} 秒`);
      if (this.gs.replay) this.gs.replay.mark('storm', `${cfg.name}（${dur} 秒）`);
    }
    this.act.def.start(this, this.act, o);
    this.art.begin(this.act);
  }

  run(dt) {
    const a = this.act;
    a.s.t += dt;
    a.left -= dt;
    a.def.run(this, a, dt);
    let n = 0;
    for (const list of [this.gs.behaviors.shots, this.gs.bosses.shots]) for (const s of list || []) if (s.life > 0) n++;
    if (n > this.log.peakShots) this.log.peakShots = n;
    if (a.left <= 0 || !this.gs.player.alive) this.finish();
  }

  finish() {
    const a = this.act;
    if (!a) return;
    a.def.end(this, a);
    this.act = null;
    this.state = this.once ? 'off' : 'charge';
    this.charge = 0;
    this.remark();
  }

  draw(ports) { if (this.on) this.art.draw(this, ports); }

  // 训练场（scenes/DebugScene.js「风暴」那一行）/ 测试：直接刮一场
  test(el, tier = STORM.tier) {
    if (!this.on) {
      if (!this.gs.training) return false;
      this.on = this.once = true;
      this.art = new StormArt(this.gs);
      this.listen();
    }
    if (this.act) this.finish();
    this.eye = null;
    this.begin({ el, tier, lv: STORM.strong.filter((n) => tier >= n).length, lock: this.strength(tier) });
    return true;
  }

  // ---- 快照 ----
  saveState() {
    if (!this.on) return undefined;
    const p = this.gs.player, a = this.act, o = this.eye;
    const rel = (q) => ({ ...q, x: undefined, y: undefined, dx: q.x - p.x, dy: q.y - p.y });
    return {
      v: STORM.ver, state: this.state, charge: this.charge, winT: this.winT, t: this.t, gave: this.gave, pick: this.pick,
      eye: o ? rel(o) : null,
      act: a ? { el: a.el, tier: a.tier, lv: a.lv, lock: a.lock, left: a.left, s: a.def.save ? a.def.save(a, p) : null } : null,
      log: { ...this.log, gains: { ...this.log.gains } },
      alts: Object.keys(this.alts).length ? this.alts : undefined, // 这一局用的变体
      second: null, // 次元素（风暴 C）：以后用
    };
  }

  loadState(s) {
    if (!this.on || !s) return;
    this.charge = Math.min(STORM.need, Math.max(0, +s.charge || 0));
    this.gave = !!s.gave;
    this.alts = s.alts || {};
    if (s.log) this.log = { ...this.log, ...s.log };
    this.state = s.state === 'off' ? 'off' : 'charge';
    this.remark();
    if (s.v !== STORM.ver) return; // 别的版本存的：充能留着，风眼和风暴重新来
    this.winT = +s.winT || 0;
    this.t = +s.t || 0;
    this.pick = s.pick || null;
    const p = this.gs.player;
    if (s.state === 'eye' && s.eye && STORMS[s.eye.el]) {
      const { dx, dy, rival, tried, ...o } = s.eye; // 首领续局后重新出场，争风眼也重新来
      this.eye = { ...o, x: p.x + dx, y: p.y + dy };
      this.state = 'eye';
    } else if (s.state === 'active' && s.act && STORMS[s.act.el]) {
      this.begin(s.act, s.act.left);
      if (s.act.s && this.act.def.load) this.act.def.load(this.act, s.act.s, p);
    } else if (s.state === 'gap' || s.state === 'wait') this.state = s.state;
  }
}
