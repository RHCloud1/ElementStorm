// 三种地图事件的规则（T-122，试验玩法 events）：刷新、外观占位、存档走 systems/encounters.js 那一套，这里只管内容。
/**
 * @module M12
 * @feature ES-EVENT-02
 * @owner Claude（主要开发者，直接推 main；设计 V3.1 第 10 章）
 * @status REVIEW
 * @contract 没打开试验 = 种类轮换、逻辑随机、存档和原来一样；都能放弃；元素试验一次只进行一场、奖励只发一次、结束后伤害倍率还原；
 *           商人不会把人卖死（付完至少剩 floor）；裂隙要风暴在充能且还差得多才出，走出去只暂停；进行中的试验和守了一半的裂隙进快照
 * @depends M12/Encounters, M03/ResonanceSystem.extra, M12/RelicSystem, M02/UpgradeSystem.tools, M03/Storm.gain, M04/combat.focus
 * @verify tools/test/check-map-events.mjs
 * @evidence pending
 * @completed pending
 */
import { MAP_EVENTS, TRIAL, MERCHANT, SIEGE, RIFT, EVENT_BOSS_GAP } from '../config/map-events.js';
import { STORM } from '../config/storm.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { enemyHpMul } from '../config/enemies.js';
import { DEPTH, FONT, GAME_WIDTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { num } from '../core/num.js';
import { Trials } from './trials.js';

const elOf = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el, color: HEX.uiAccent };

export class MapEvents {
  constructor(enc) {
    this.enc = enc;
    this.gs = enc.gs;
    this.on = Trials.on(this.gs.run, 'events');
    this.siege = null;  // 进行中的怪潮 { relic, left, x, y, away, n }
    this.trial = null;  // 进行中的元素试验 { el, count, goal, n, left, seen:Set }
    this.bar = null;    // 屏幕上那一行进度
    this.pace = [];     // 最近 20 秒每秒的击杀总数（定目标用）
    this.paceT = 0;
    this.done = { trial: 0, trialWon: 0, merchant: 0, rift: 0, siege: 0, siegeWon: 0 }; // 战报 / 测试读取
    if (!this.on) return;
    const { combat } = this.gs;
    combat.bus.on('hit', (ev) => this.hit(ev));
    combat.onKill((e) => { const t = this.trial; if (t && !t.count && t.seen.has(e.serial)) this.score(1); });
  }

  // ---- 轮流出哪一种 ----
  order() { return ['altar', 'trial', 'cursed', 'merchant', 'rift']; }

  ok(kind) {
    const gs = this.gs, p = gs.player;
    if (kind === 'altar') return this.enc.altarEls().length > 0;
    if (kind === 'cursed') return this.enc.chestOk();
    if (kind === 'trial') return !this.trial && !this.siege && this.enc.altarEls().length > 0;
    if (kind === 'merchant') return p.hp / p.stats.maxHp >= MERCHANT.reroll + MERCHANT.floor;
    const s = gs.storm;
    if (this.pinned) return false;
    return !!s && s.on && s.state === 'charge' && STORM.need - s.charge >= RIFT.room;
  }

  // 噩梦 3「安全区迁移」：已经有一个圈管着站哪儿，要守圈的事件不出
  get pinned() { return !!(this.gs.run.oaths && this.gs.run.oaths.includes('drift')); }

  next(count) {
    const list = this.order();
    for (let i = 0; i < list.length; i++) { const k = list[(count + i) % list.length]; if (this.ok(k)) return k; }
    return null;
  }

  // 首领要来了 / 在场：先不刷新的事件点
  hold() {
    const b = this.gs.bosses;
    return !!((b.boss && !b.boss.dead) || b.nextBossAt - this.gs.run.time < EVENT_BOSS_GAP);
  }

  // ---- 每帧 ----
  update(dt) {
    if (!this.on) return;
    if ((this.paceT += dt) >= 1) { this.paceT -= 1; this.pace.push(this.gs.run.kills); if (this.pace.length > 21) this.pace.shift(); }
    if (this.siege) this.runSiege(dt);
    const t = this.trial;
    if (!t) return;
    const sc = this.gs;
    if (t.el === 'ice') { const k = sc.shotsBlocked || 0; if (k > t.shots) this.score(k - t.shots); t.shots = k; }
    if (t.el === 'earth') { const k = (sc.behaviors.stats && sc.behaviors.stats.dashCut) || 0; if (k > t.cuts) this.score(k - t.cuts); t.cuts = k; }
    if (this.trial !== t) return;
    t.left -= dt;
    if (t.left <= 0) this.end(false);
    else this.show();
  }

  // ---- 元素试验 ----
  hit({ e, weapon }) {
    const t = this.trial;
    if (!t || !weapon.hasElement || !weapon.hasElement(t.el) || t.seen.has(e.serial)) return;
    t.seen.add(e.serial);
    if (t.count) this.score(1);
  }

  goalOf(el) {
    const k = this.pace.length > 1 ? this.pace[this.pace.length - 1] - this.pace[0] : 0, count = TRIAL.count.includes(el);
    return { count, goal: Math.round(Math.min(TRIAL.max, Math.max(TRIAL.min, k * TRIAL.share * (count ? TRIAL.reach : 1)))) };
  }

  task(el, { count, goal }) {
    const n = elOf(el).name, also = el === 'ice' ? '拦弹' : el === 'earth' ? '截冲' : '';
    return count ? (also ? `打中不同的怪或${also}，共 ${goal} 次` : `用${n}打中 ${goal} 只不同的怪`) : `打死 ${goal} 只被${n}打过的怪`;
  }

  begin(el, g) {
    const sc = this.gs;
    this.trial = { el, count: g.count, goal: g.goal, n: g.n, left: g.left, seen: new Set(), shots: sc.shotsBlocked || 0, cuts: (sc.behaviors.stats && sc.behaviors.stats.dashCut) || 0 };
    sc.combat.focus = { el, mul: TRIAL.others };
    this.show();
  }

  score(k) {
    const t = this.trial;
    if (!t) return;
    t.n = Math.min(t.goal, t.n + k);
    if (t.n >= t.goal) this.end(true);
  }

  end(won) {
    const t = this.trial, gs = this.gs;
    this.trial = null;
    gs.combat.focus = null;
    if (this.bar) { this.bar.destroy(); this.bar = null; }
    if (!won) { gs.onDiscover('试验没完成'); return; }
    const res = gs.resonance;
    res.refresh();
    const n = Math.min(TRIAL.points, res.room(t.el));
    this.done.trialWon++;
    if (n) res.extra[t.el] = (res.extra[t.el] || 0) + n;
    res.refresh();
    gs.upgrades.note('event', `${elOf(t.el).name}的试验完成${n ? `，共鸣 +${n}` : ''}`);
    gs.onDiscover(`试验完成！${n ? `${elOf(t.el).name}共鸣 +${n}` : ''}`);
    if (gs.storm) gs.storm.event('trial');
  }

  show() {
    const t = this.trial, e = elOf(t.el);
    this.say(`${e.name}的试验　${t.n}/${t.goal}　还剩 ${Math.ceil(t.left)} 秒`, e.css || '#ffffff');
  }

  // ---- 诅咒宝箱的第三种拿法：扛一阵厚怪潮（不背诅咒，跑开就算放弃） ----
  /** 宝箱卡片里多的那张；首领快来了、正在做试验时没有 */
  siegeCard(relic) {
    const b = this.gs.bosses;
    if (!this.on || this.siege || this.trial || this.pinned || (b.boss && !b.boss.dead) || b.nextBossAt - this.gs.run.time < SIEGE.room) return null;
    return {
      kind: 'event', id: 'siege', relic: relic.id, later: true, level: 0, isNew: false, name: `${relic.name} · 扛住怪潮`,
      desc: `${relic.desc}\n代价：${SIEGE.time} 秒里多来很多厚怪，撑住才拿到；跑出圈就算放弃`, color: SIEGE.color, icon: '潮',
    };
  }

  startSiege(relic, s) {
    const p = this.gs.player;
    this.siege = { relic, left: SIEGE.time, x: p.x, y: p.y, away: 0, next: 0.6, ...s };
    if (!s) { this.done.siege++; this.gs.onDiscover(`怪潮来了，守住 ${SIEGE.time} 秒`); }
    this.ring = this.gs.add.graphics().setDepth(DEPTH.shadow - 1);
  }

  runSiege(dt) {
    const s = this.siege, gs = this.gs, p = gs.player, sp = gs.spawner, out = Math.hypot(p.x - s.x, p.y - s.y) > SIEGE.radius;
    s.left -= dt;
    s.away = out ? s.away + dt : 0;
    if (s.away >= SIEGE.away) { this.endSiege(false); return; }
    if (s.left <= 0) { this.endSiege(true); return; }
    if ((s.next -= dt) <= 0 && s.left > 2) { // 最后两秒不再加，别让人拿到东西的同时被新来的围住
      s.next += SIEGE.every;
      const { seg } = sp.segmentAt(gs.run.time), dmg = sp.dmgMul || 1;
      sp.dmgMul = dmg * SIEGE.hurt;
      for (let i = 0; i < SIEGE.squads; i++) sp.spawnFrom({ types: seg.types, crowd: true, thick: SIEGE.thick }, enemyHpMul(gs.run.time));
      sp.dmgMul = dmg;
    }
    const g = this.ring, blink = out && Math.floor(s.away * 6) % 2;
    g.clear().fillStyle(SIEGE.color, 0.05).fillCircle(s.x, s.y, SIEGE.radius).lineStyle(blink ? 9 : 5, blink ? 0xffffff : SIEGE.color, 0.75).strokeCircle(s.x, s.y, SIEGE.radius);
    this.say(out ? `快回圈里　${Math.ceil(SIEGE.away - s.away)}` : `守住怪潮　还剩 ${Math.ceil(s.left)} 秒`, '#ffb3dc');
  }

  endSiege(won) {
    const s = this.siege, gs = this.gs;
    this.siege = null;
    if (this.ring) { this.ring.destroy(); this.ring = null; }
    if (this.bar) { this.bar.destroy(); this.bar = null; }
    if (!won) { gs.onDiscover('离开了怪潮，宝箱合上了'); return; }
    this.done.siegeWon++;
    const got = gs.relics.add(s.relic); // 这段时间里遗物满了：换成一次升级
    if (!got) gs.xp.pending++;
    gs.upgrades.note('event', '扛住了一阵怪潮');
    gs.onDiscover(got ? '守住了！遗物到手' : '守住了！换成一次升级');
    if (gs.storm) gs.storm.event('cursed');
  }

  // 时钟下面那一行字：元素试验和怪潮共用
  say(text, color) {
    if (!this.bar) this.bar = this.gs.add.text(GAME_WIDTH / 2, 206, '', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color }).setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.joystick - 1).setStroke('#0a1022', 5);
    if (this.bar.text !== text) this.bar.setText(text);
  }

  // ---- 走进去以后的卡片 ----
  open(kind, leave) { return kind === 'trial' ? this.openTrial(leave) : this.openMerchant(leave); }

  openTrial(leave) {
    const els = this.enc.altarEls(), goals = Object.fromEntries(els.map((el) => [el, this.goalOf(el)]));
    if (!els.length || this.trial) return null;
    const res = this.gs.resonance;
    return {
      title: '元素试验', subtitle: `选一个元素，${TRIAL.time} 秒内完成；这段时间别的元素伤害只剩 ${Math.round(TRIAL.others * 100)}%`,
      cards: [...els.map((el) => {
        const n = Math.min(TRIAL.points, res.room(el)), p = res.points[el];
        return { kind: 'event', id: el, later: true, level: 0, isNew: false, name: `${elOf(el).name}的试验`, desc: `${this.task(el, goals[el])}\n完成：${elOf(el).name}共鸣 ${p} → ${p + n}`, color: elOf(el).color, icon: elOf(el).name };
      }), leave],
      pick: (c) => { if (c.id !== 'leave' && !this.trial) { this.done.trial++; this.begin(c.id, { ...goals[c.id], n: 0, left: TRIAL.time }); } },
    };
  }

  // 付得起吗：付完至少剩 floor
  price(part) {
    const p = this.gs.player, max = p.stats.maxHp, cost = Math.round(max * part), left = Math.floor(p.hp - cost);
    return left >= max * MERCHANT.floor ? { cost, left, text: `付 ${num(cost)} 生命，剩 ${num(left)} / ${num(max)}${left < max * MERCHANT.danger ? '，会很危险' : ''}` } : null;
  }

  openMerchant(leave) {
    const gs = this.gs, cards = [], a = this.price(MERCHANT.reroll), b = this.price(MERCHANT.relic);
    if (a) cards.push({ kind: 'event', id: 'reroll', level: 0, isNew: false, name: '买一次刷新', desc: `升级时可以多刷新一次选项\n${a.text}`, color: MAP_EVENTS.merchant.color, icon: '刷' });
    const [relic] = b ? gs.relics.offer(1) : [];
    if (relic) cards.push({ kind: 'event', id: 'relic', relic: relic.id, level: 0, isNew: false, name: `买遗物 · ${relic.name}`, desc: `${b.text}\n${relic.desc}`, color: relic.color, icon: relic.icon });
    return {
      title: '流动商人', subtitle: cards.length ? '只收生命，不买就走' : '剩下的生命太少，商人不肯卖', cards: [...cards, leave],
      pick: (c) => {
        const x = c.id === 'reroll' ? this.price(MERCHANT.reroll) : c.id === 'relic' ? this.price(MERCHANT.relic) : null;
        if (!x) return;
        if (c.id === 'relic' && !gs.relics.add(c.relic)) return;
        if (c.id === 'reroll') gs.upgrades.tools.refresh++;
        gs.player.hp = Math.max(1, gs.player.hp - x.cost);
        this.done.merchant++;
        gs.upgrades.note('event', c.id === 'reroll' ? '商人：刷新 +1' : '商人：一件遗物');
      },
    };
  }

  // ---- 风暴裂隙 ----
  /** 裂隙在场时每帧调用：守在圈里走进度；返回 true = 结束了，收掉 */
  rift(dt, a, d) {
    const s = this.gs.storm;
    a.prog = a.prog || 0;
    if (!s || s.state !== 'charge') { this.gs.onDiscover('风暴已经充满，裂隙合上了'); return true; }
    if (d <= MAP_EVENTS.rift.radius) {
      if (!a.prog) this.gs.onDiscover(`守住裂隙 ${RIFT.hold} 秒，风暴直接充满`);
      a.prog += dt;
      a.away = 0;
      if (a.prog >= RIFT.hold) { this.done.rift++; s.gain('rift', STORM.need); this.gs.onDiscover('裂隙打开，风暴充满了'); return true; }
    } else if (a.prog) {
      a.away = (a.away || 0) + dt;
      if (a.away >= RIFT.gone) { this.gs.onDiscover('离开太久，裂隙合上了'); return true; }
    } else {
      a.life -= dt;
      if (a.life <= 0) return true;
    }
    this.drawRift(a, d);
    return false;
  }

  // 占位画面：地上一圈，守了多少画多少
  riftView(def, x, y, name) {
    const sc = this.gs, view = sc.add.container(x, y).setDepth(DEPTH.shadow - 1), g = sc.add.graphics();
    view.add([g, name.setY(def.radius + 22)]);
    view.ring = g;
    return view;
  }

  drawRift(a, d) {
    const g = a.view.ring, R = MAP_EVENTS.rift.radius, c = MAP_EVENTS.rift.color, k = a.prog / RIFT.hold, inn = d <= R, sig = `${Math.round(k * 200)}|${inn}`;
    if (a.sig === sig) return;
    a.sig = sig;
    g.clear().fillStyle(c, inn ? 0.13 : 0.07).fillCircle(0, 0, R);
    g.lineStyle(3, c, inn ? 0.55 : 0.35).strokeCircle(0, 0, R);
    if (k > 0) g.lineStyle(8, 0xf0eaff, inn ? 0.95 : 0.5).beginPath().arc(0, 0, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k).strokePath();
  }

  // ---- 存档 ----
  saveState() {
    if (!this.on) return undefined;
    const t = this.trial, a = this.enc.active, p = this.gs.player, w = this.siege;
    return {
      done: { ...this.done }, pace: this.pace.slice(),
      trial: t ? { el: t.el, count: t.count, goal: t.goal, n: t.n, left: +t.left.toFixed(2) } : null,
      siege: w ? { relic: w.relic, left: +w.left.toFixed(2), away: +w.away.toFixed(2), next: +w.next.toFixed(2), dx: Math.round(w.x - p.x), dy: Math.round(w.y - p.y) } : null,
      rift: a && a.kind === 'rift' ? { dx: Math.round(a.x - p.x), dy: Math.round(a.y - p.y), life: a.life, prog: a.prog || 0 } : null,
    };
  }

  loadState(s) {
    if (!this.on || !s) return;
    Object.assign(this.done, s.done);
    this.pace = s.pace || [];
    if (s.trial) this.begin(s.trial.el, s.trial);
    if (s.siege) { const p = this.gs.player, { dx, dy, relic, ...rest } = s.siege; this.startSiege(relic, { ...rest, x: p.x + dx, y: p.y + dy }); }
    if (s.rift) { const p = this.gs.player, a = this.enc.spawn('rift', p.x + s.rift.dx, p.y + s.rift.dy); a.life = s.rift.life; a.prog = s.rift.prog; this.enc.count--; }
  }
}
