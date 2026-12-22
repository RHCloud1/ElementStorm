// 随机事件（ES-EVENT-01，设计指导 §11）：隔一段时间在玩家附近刷一个事件点，屏幕外时边缘有箭头，走进去触发。
// 触发后由 GameScene 打开升级界面那套卡片（open()）；选择的结果写进共鸣额外点 / 遗物 / 诅咒，进快照。
/**
 * @module M12
 * @feature ES-EVENT-01
 * @owner Claude（主要开发者，直接推 main；设计 / 数值 / 演出 Codex）
 * @status REVIEW
 * @contract 同一时间最多一个事件点；训练场不刷；祭坛给一个已有元素共鸣点；诅咒宝箱给遗物 + 本局诅咒，遗物满了不刷宝箱；
 *           都可以「离开」不拿；共鸣额外点和诅咒进快照，续局照旧（场上没触发的事件点不存，重新计时）
 * @depends M12/config.encounters, M03/ResonanceSystem.extra, M12/RelicSystem.offer add, M02/UpgradeSystem.curseMods, M08/run-save
 * @verify tools/test/check-encounters.mjs
 * @evidence pending
 * @completed pending
 */
import { ENCOUNTER, ENCOUNTERS, CURSES } from '../config/encounters.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { DEPTH, GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { randRange } from '../core/math.js';
import { rand } from '../core/rng.js';
import { AltarView } from './event-art/altar.js';
import { CursedChestView } from './event-art/chest.js';

const VIEWS = { altar: AltarView, cursed: CursedChestView }; // 事件点的画面（Claude 美术 T-093～095）；没有的用原来的占位圈

const elOf = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el, color: HEX.uiAccent };

export class Encounters {
  constructor(gs) {
    this.gs = gs;
    this.t = ENCOUNTER.firstAt;
    this.active = null;   // { kind, x, y, life, view }
    this.pending = null;  // 已触发、等 GameScene 打开界面的事件
    this.curses = [];     // 本局诅咒 id
    this.count = 0;       // 本局刷过几个（轮换种类）
    this.arrow = gs.add.graphics().setScrollFactor(0).setDepth(DEPTH.joystick - 1);
  }

  update(dt) {
    const a = this.active;
    if (!a) {
      this.t -= dt;
      if (this.t <= 0) this.spawn();
      return;
    }
    a.life -= dt;
    const p = this.gs.player;
    const d = Math.hypot(a.x - p.x, a.y - p.y);
    if (a.life <= 0) { this.clear(); return; }
    if (d <= ENCOUNTER.radius) {
      this.pending = a.kind;
      const V = VIEWS[a.kind];
      if (V) V.trigger(this.gs, a.x, a.y, ENCOUNTER.radius, DEPTH.effect);
      this.clear();
      return;
    }
    if (a.art) a.art.update(dt, d);
    a.view.setAlpha(a.life < 8 ? 0.4 + 0.6 * Math.abs(Math.sin(a.life * 5)) : 1);
    this.drawArrow(a);
  }

  // 种类轮换：祭坛 → 宝箱 → 祭坛 …；遗物满了 / 没有可给的遗物就只刷祭坛
  nextKind() {
    const relics = this.gs.relics;
    const chestOk = relics && !relics.full; // 不在这里抽遗物（不多消耗逻辑随机）
    return this.count % 2 === 1 && chestOk ? 'cursed' : 'altar';
  }

  spawn(kind = this.nextKind(), x, y) {
    const p = this.gs.player;
    if (x === undefined) {
      const ang = rand() * Math.PI * 2;
      const r = randRange(ENCOUNTER.dist[0], ENCOUNTER.dist[1]);
      x = p.x + Math.cos(ang) * r;
      y = p.y + Math.sin(ang) * r;
    }
    const def = ENCOUNTERS[kind];
    const sc = this.gs;
    const name = sc.add.text(0, ENCOUNTER.radius + 18, def.name, { fontFamily: FONT, fontSize: '22px', color: '#ffffff' }).setOrigin(0.5).setStroke('#000000', 4);
    const V = VIEWS[kind];
    const art = V ? new V(sc, x, y, ENCOUNTER.radius, name) : null;
    const view = art ? art.box.setDepth(DEPTH.gem + 1) : this.placeholder(def, x, y, name);
    this.active = { kind, x, y, life: ENCOUNTER.life, view, art };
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
    this.arrow.clear();
    this.t = randRange(ENCOUNTER.interval[0], ENCOUNTER.interval[1]);
  }

  // 屏幕外：屏幕边缘画一个指向事件点的三角
  drawArrow(a) {
    const g = this.arrow;
    g.clear();
    const cam = this.gs.cameras.main;
    const v = cam.worldView;
    if (v.contains(a.x, a.y)) return;
    const cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2;
    const dx = a.x - (v.x + v.width / 2), dy = a.y - (v.y + v.height / 2);
    const k = Math.min((GAME_WIDTH / 2 - 40) / Math.abs(dx || 1e-6), (GAME_HEIGHT / 2 - 160) / Math.abs(dy || 1e-6));
    const x = cx + dx * k, y = cy + dy * k;
    const ang = Math.atan2(dy, dx);
    const pt = (r, t) => ({ x: x + Math.cos(ang + t) * r, y: y + Math.sin(ang + t) * r });
    const def = ENCOUNTERS[a.kind];
    g.fillStyle(def.color, 0.95).fillTriangle(pt(22, 0).x, pt(22, 0).y, pt(16, 2.4).x, pt(16, 2.4).y, pt(16, -2.4).x, pt(16, -2.4).y);
  }

  // 触发后的卡片（GameScene.openEncounter 用）：{ title, subtitle, cards, pick(card) }
  open(kind) {
    const gs = this.gs;
    const leave = { kind: 'event', id: 'leave', level: 0, isNew: false, name: '离开', desc: '什么都不拿', color: HEX.uiDim, icon: '走' };
    if (kind === 'altar') {
      const pts = gs.resonance.points;
      const els = Object.keys(pts).sort((a, b) => pts[b] - pts[a]).slice(0, 3);
      const n = ENCOUNTERS.altar.points;
      const cards = els.map((el) => ({
        kind: 'event', id: el, level: 0, isNew: false, name: `${elOf(el).name}元素 · 共鸣 +${n}`,
        desc: `本局${elOf(el).name}元素共鸣点 +${n}（现在 ${pts[el] || 0} 点），同元素技能更容易升到下一阶`, color: elOf(el).color, icon: elOf(el).name,
      }));
      return {
        title: '元素祭坛', subtitle: '选一个元素献上共鸣', cards: [...cards, leave],
        pick: (c) => {
          if (c.id === 'leave') return;
          const ex = gs.resonance.extra;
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
      desc: `${relic.desc}\n代价：${cu.desc}`, color: ENCOUNTERS.cursed.color, icon: '咒',
    }));
    return {
      title: '诅咒宝箱', subtitle: '拿走遗物，背负一个诅咒', cards: [...cards, leave],
      pick: (c) => {
        if (c.id === 'leave') return;
        if (!gs.relics.add(c.relic)) return;
        this.addCurse(c.id);
        gs.upgrades.note('event', `诅咒「${(CURSES.find((x) => x.id === c.id) || {}).name}」`);
      },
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
    return { t: this.t, count: this.count, curses: this.curses.slice(), extra: { ...this.gs.resonance.extra } };
  }

  loadState(s) {
    if (!s) return;
    this.t = Number.isFinite(s.t) ? s.t : this.t;
    this.count = s.count || 0;
    this.gs.resonance.extra = { ...(s.extra || {}) };
    this.curses = [];
    for (const id of s.curses || []) if (CURSES.some((c) => c.id === id)) this.curses.push(id);
    if (this.curses.length) this.applyCurses();
  }
}
