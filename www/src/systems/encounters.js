// 随机事件（ES-EVENT-01，设计指导 §11）：隔一段时间在玩家附近刷一个事件点，屏幕外时边缘有箭头，走进去触发。
// 触发后由 GameScene 打开升级界面那套卡片（open()）；选择的结果写进共鸣额外点 / 遗物 / 诅咒，进快照。
/**
 * @module M12
 * @feature ES-EVENT-01
 * @owner Claude（主要开发者，直接推 main；设计 / 数值 / 演出 Codex）
 * @status REVIEW
 * @contract 同一时间最多一个事件点；训练场不刷；祭坛给一个还没满阶的已有元素共鸣点，卡上写的就是实际涨的（T-103）；诅咒宝箱给遗物 + 本局诅咒，遗物满了不刷宝箱；
 *           共鸣全满改刷宝箱，宝箱也没得给就不刷；走到跟前才满的，改成开宝箱或回血，不会白走一趟；
 *           都可以「离开」不拿；共鸣额外点和诅咒进快照，续局照旧（场上没触发的事件点不存，重新计时）
 * @depends M12/config.encounters, M03/ResonanceSystem.extra, M12/RelicSystem.offer add, M02/UpgradeSystem.curseMods, M08/run-save
 * @verify tools/test/check-encounters.mjs
 * @evidence pending
 * @completed pending
 */
import { ENCOUNTER, ENCOUNTERS, CURSES } from '../config/encounters.js';
import { MAP_EVENTS } from '../config/map-events.js';
import { MapEvents } from './map-events.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { DEPTH, FONT } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { RES_DMG_PER_TIER } from '../config/resonance.js';
import { randRange } from '../core/math.js';
import { rand } from '../core/rng.js';
import { eventView, eventTrigger } from './event-art/painted.js'; // 事件点的画面（T-093～095）
import { EventPointer } from './event-art/pointer.js';


const elOf = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el, color: HEX.uiAccent };

export class Encounters {
  get arrow() { return this.pointer.g; } // 测试脚本读取

  constructor(gs) {
    this.gs = gs;
    this.t = ENCOUNTER.firstAt;
    this.active = null;   // { kind, x, y, life, view }
    this.pending = null;  // 已触发、等 GameScene 打开界面的事件
    this.curses = [];     // 本局诅咒 id
    this.count = 0;       // 本局刷过几个（轮换种类）
    this.more = new MapEvents(this); // 三种地图事件（T-122，试验，没打开时什么都不做）
    this.pointer = new EventPointer(gs, gs.add.graphics().setScrollFactor(0).setDepth(DEPTH.joystick - 1)); // 屏外指引（T-095）
  }

  update(dt) {
    this.more.update(dt);
    const a = this.active;
    if (!a) {
      this.t -= dt;
      if (this.t <= 0 && !this.more.siege && !((this.more.on || this.quick) && this.more.hold())) this.spawn();
      return;
    }
    const p = this.gs.player;
    const d = Math.hypot(a.x - p.x, a.y - p.y);
    if (a.kind === 'rift') { // 守圈的事件：不弹卡片
      if (this.more.rift(dt, a, d)) this.clear(); else this.pointer.update(dt, a);
      return;
    }
    a.life -= dt;
    if (a.life <= 0) { this.clear(); return; }
    if (d <= ENCOUNTER.radius) {
      this.pending = a.kind;
      const fire = eventTrigger(a.kind);
      if (fire) fire(this.gs, a.x, a.y, ENCOUNTER.radius, DEPTH.effect);
      this.clear();
      return;
    }
    if (a.art) a.art.update(dt, d);
    a.view.setAlpha(a.life < 8 ? 0.4 + 0.6 * Math.abs(Math.sin(a.life * 5)) : 1);
    this.pointer.update(dt, a);
  }

  // 祭坛能给的元素：身上有、还没满阶，点数多的在前，最多三个
  altarEls() {
    const res = this.gs.resonance;
    res.refresh();
    return Object.keys(res.points).filter((el) => res.room(el) > 0).sort((a, b) => res.points[b] - res.points[a]).slice(0, 3);
  }

  // 宝箱还有没有遗物可给（不在这里抽，不多消耗逻辑随机）
  chestOk() {
    const relics = this.gs.relics;
    return !!relics && !relics.full && relics.pool().length > 0 && this.curses.length < CURSES.length;
  }

  // 种类轮换：祭坛 → 宝箱 → 祭坛 …；轮到的那种给不出东西就换另一种，两种都给不出 = null（这次不刷）
  nextKind() {
    const altar = this.altarEls().length > 0, chest = this.chestOk();
    if (altar && this.gs.storm && this.gs.storm.wantAltar) return 'altar'; // 风暴充满了、共鸣还差几点（T-111）：给一条补点的路
    if (this.more.on) return this.more.next(this.count);
    if (this.count % 2 === 1) return chest ? 'cursed' : altar ? 'altar' : null;
    return altar ? 'altar' : chest ? 'cursed' : null;
  }

  spawn(kind = this.nextKind(), x, y) {
    if (!kind) { this.clear(); return null; }
    const p = this.gs.player;
    if (x === undefined) {
      const ang = rand() * Math.PI * 2;
      const r = randRange(ENCOUNTER.dist[0], ENCOUNTER.dist[1]);
      x = p.x + Math.cos(ang) * r;
      y = p.y + Math.sin(ang) * r;
    }
    const def = ENCOUNTERS[kind] || MAP_EVENTS[kind];
    const sc = this.gs;
    const name = sc.add.text(0, ENCOUNTER.radius + 18, def.name, { fontFamily: FONT, fontSize: '22px', color: '#ffffff' }).setOrigin(0.5).setStroke('#000000', 4);
    const V = eventView(sc, kind);
    const art = V ? new V(sc, x, y, ENCOUNTER.radius, name) : null;
    const view = art ? art.box.setDepth(DEPTH.gem + 1) : kind === 'rift' ? this.more.riftView(def, x, y, name) : this.placeholder(def, x, y, name);
    this.active = { kind, x, y, life: ENCOUNTER.life * (this.quick && kind !== 'rift' ? this.quick.life : 1), view, art, tint: def === MAP_EVENTS[kind] ? [def.color, 0xffffff] : undefined };
    this.count++;
    return this.active;
  }

  placeholder(def, x, y, name) {
    const sc = this.gs;
    const view = sc.add.container(x, y).setDepth(DEPTH.gem + 1);
    const g = sc.add.graphics();
    g.fillStyle(def.color, 0.16).fillCircle(0, 0, ENCOUNTER.radius);
    g.lineStyle(4, def.color, 0.9).strokeCircle(0, 0, ENCOUNTER.radius);
    g.fillStyle(0x0b1020, 0.9).fillCircle(0, 0, 30);
    g.lineStyle(3, def.color, 1).strokeCircle(0, 0, 30);
    const t = sc.add.text(0, 0, def.icon, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
    view.add([g, t, name]);
    sc.tweens.add({ targets: g, scale: { from: 0.94, to: 1.04 }, yoyo: true, repeat: -1, duration: 700 });
    return view;
  }

  clear() {
    if (this.active) this.active.view.destroy();
    this.active = null;
    this.pointer.reset();
    this.t = randRange(ENCOUNTER.interval[0], ENCOUNTER.interval[1]) * (this.quick ? this.quick.rate : 1);
  }

  // 流浪者地图（ES-RELIC-02）：来得勤、留得短；首领快来或在场时顺延
  nomad(d) {
    this.quick = d;
    this.t = Math.min(this.t, ENCOUNTER.interval[1] * d.rate);
  }

  // 触发后的卡片（GameScene.openEncounter 用）：{ title, subtitle, cards, pick(card) }
  open(kind) {
    const gs = this.gs;
    const leave = { kind: 'event', id: 'leave', level: 0, isNew: false, name: '离开', desc: '什么都不拿', color: HEX.uiDim, icon: '走' };
    if (MAP_EVENTS[kind]) return this.more.open(kind, leave);
    if (kind === 'altar') {
      const els = this.altarEls();
      if (!els.length) return this.chestOk() ? this.open('cursed') : this.fullAltar(leave); // 走过来的路上刚好满了
      const res = gs.resonance;
      const gain = (el) => Math.min(ENCOUNTERS.altar.points, res.room(el)); // 快满了就只涨到满，卡上写实际涨的
      const cards = els.map((el) => {
        const n = gain(el), p = res.points[el], pct = Math.round(n * RES_DMG_PER_TIER * 100);
        return {
          kind: 'event', id: el, level: 0, isNew: false, name: `${elOf(el).name}元素 · 共鸣 +${n}`,
          desc: `${elOf(el).name}共鸣 ${p} → ${p + n}${res.room(el) === n ? '（满）' : ''}，这一局带${elOf(el).name}元素的技能伤害再加 ${pct}%`, color: elOf(el).color, icon: elOf(el).name,
        };
      });
      return {
        title: '元素祭坛', subtitle: '选一个元素献上共鸣', cards: [...cards, leave],
        pick: (c) => {
          if (c.id === 'leave') return;
          const ex = gs.resonance.extra, n = gain(c.id);
          if (!n) return;
          ex[c.id] = (ex[c.id] || 0) + n;
          gs.upgrades.note('event', `祭坛 ${elOf(c.id).name}共鸣 +${n}`);
        },
      };
    }
    // 诅咒宝箱：一件遗物，两种诅咒里挑一种代价
    const [relic] = gs.relics.offer(1);
    if (!relic) return null;
    const pool = CURSES.filter((c) => !this.curses.includes(c.id));
    const picks = [];
    while (picks.length < 2 && pool.length) picks.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    const cards = picks.map((cu) => ({
      kind: 'event', id: cu.id, relic: relic.id, level: 0, isNew: false, name: `${relic.name} · 代价「${cu.name}」`,
      desc: `代价：${cu.desc}\n遗物：${relic.desc}`, color: ENCOUNTERS.cursed.color, icon: '咒',
    }));
    const siege = this.more.siegeCard(relic); // 试验：不背诅咒，扛一阵怪潮
    if (siege) cards.push(siege);
    return {
      title: '诅咒宝箱', subtitle: siege ? '拿遗物要付代价：背一个诅咒，或者扛一阵怪潮' : '拿走遗物，背负一个诅咒', cards: [...cards, leave],
      pick: (c) => {
        if (c.id === 'leave') return;
        if (c.id === 'siege') { this.more.startSiege(c.relic); return; }
        if (!gs.relics.add(c.relic)) return;
        this.addCurse(c.id);
        gs.upgrades.note('event', `诅咒「${(CURSES.find((x) => x.id === c.id) || {}).name}」`);
      },
    };
  }

  // 共鸣全满、遗物也满了：祭坛改成回血
  fullAltar(leave) {
    const gs = this.gs, part = ENCOUNTERS.altar.heal;
    return {
      title: '元素祭坛', subtitle: '元素共鸣都满了，祭坛改为治疗',
      cards: [{ kind: 'event', id: 'heal', level: 0, isNew: false, name: '治疗', desc: `马上回复 ${Math.round(part * 100)}% 生命`, color: HEX.hp, icon: '药' }, leave],
      pick: (c) => { if (c.id === 'heal') gs.player.heal(gs.player.stats.maxHp * part); },
    };
  }

  addCurse(id) {
    if (!CURSES.some((c) => c.id === id) || this.curses.includes(id)) return;
    this.curses.push(id);
    this.applyCurses();
  }

  // 诅咒合并后写进刷怪倍率和玩家属性（UpgradeSystem.curseMods）
  applyCurses() {
    const gs = this.gs;
    const list = this.curses.map((id) => CURSES.find((c) => c.id === id)).filter(Boolean);
    let spawn = 1;
    for (const c of list) if (c.spawnMul) spawn *= c.spawnMul;
    this.spawnMul = spawn;
    gs.spawner.rateMul = gs.stage.spawnMul * (gs.calamity ? gs.calamity.spawnMul : 1) * spawn;
    gs.upgrades.curseMods = list.length ? () => list.map((c) => (s) => {
      if (c.maxHpMul) s.maxHp *= c.maxHpMul;
      if (c.cooldownMul) s.cooldownMul *= c.cooldownMul;
    }) : null;
    gs.upgrades.recalcPlayer();
  }

  saveState() {
    return { t: this.t, count: this.count, pending: this.pending || undefined, /* 走进去了还没选：读档回来接着选（T-134） */ curses: this.curses.slice(), extra: { ...this.gs.resonance.extra }, more: this.more.saveState() };
  }

  loadState(s) {
    if (!s) return;
    this.t = Number.isFinite(s.t) ? s.t : this.t;
    this.count = s.count || 0;
    this.pending = ENCOUNTERS[s.pending] || MAP_EVENTS[s.pending] ? s.pending : null;
    this.gs.resonance.extra = { ...(s.extra || {}) };
    this.curses = [];
    for (const id of s.curses || []) if (CURSES.some((c) => c.id === id)) this.curses.push(id);
    if (this.curses.length) this.applyCurses();
    this.more.loadState(s.more);
  }
}
