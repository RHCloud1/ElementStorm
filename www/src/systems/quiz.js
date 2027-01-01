// 试炼题的一局（T-129，题目在 config/quiz.js）：建在训练场试用（trial）之上，不扣能量、不发奖励、不写进度和续局快照，只记过没过和最快用时。
/**
 * @module M12
 * @feature ES-QUIZ-01
 * @owner Claude（主要开发者，直接推 main；题目 Codex 第 13 章）
 * @status REVIEW
 * @contract 只在试炼局里计数；计数都来自真实战斗事件（命中、拦弹、黑洞里的怪），同一次闪电同一只、同一个黑洞只算一次；暂停不走时间；
 *           不改技能的效果和数值；存档只写 quiz = { 题: 最快秒数 }，更慢的不覆盖
 * @depends scenes/GameScene（trial）, M13/events hit, systems/shotblock（shotsBlocked）, weapons/voidorb.pool, systems/main-actives abyss
 * @verify tools/test/check-quiz.mjs, tools/test/check-quiz-2.mjs
 * @evidence pending
 * @completed pending
 */
import { QUIZ } from '../config/quiz.js';
import { ENEMIES } from '../config/enemies.js';
import { DEPTH, FONT, GAME_WIDTH } from '../config/game.js';
import { Save } from './save.js';

export const Quizzes = {
  best(id) { return (Save.data.quiz && Save.data.quiz[id]) || 0; },
  // 记成绩：返回是不是新纪录
  pass(id, sec) {
    const d = Save.data.quiz || (Save.data.quiz = {});
    if (d[id] && d[id] <= sec) return false;
    d[id] = sec;
    Save.markDirty();
    return true;
  },
};

// 每种元素数什么
const WATCH = { light: 'focus', fire: 'blaze', water: 'waves', wind: 'gusts', earth: 'stops', poison: 'pools' };

export class Quiz {
  constructor(gs, id) {
    this.gs = gs;
    this.id = id;
    this.def = QUIZ[id];
    this.t = 0;
    this.n = 0;
    this.done = null;       // null 进行中 / { won, line }
    this.side = new Map();  // 怪的编号 -> 'front' / 'back' / 'L' / 'R'
    this.seen = new Set();  // 已经算过的（这一次闪电的这一只、这个黑洞）
    this.miss = 0;          // 电：打中前排几次；冰：没拦住几发；暗：只抓到一边的黑洞几个
    const off = () => {}, p = gs.player;
    gs.spawner.update = off;
    gs.bosses.update = off;
    gs.xp.drop = off;
    gs.coins.drop = off;
    gs.pickups.update = off;
    gs.pickups.dropChest = off;
    gs.combat.elementBias = null;
    gs.weapons.owned.get(this.def.main).level = this.def.lv;
    const recalc = gs.upgrades.recalcPlayer.bind(gs.upgrades);
    gs.upgrades.recalcPlayer = () => { const hp = p.hp; recalc(); p.stats.maxHp = this.def.hp; p.hp = Math.min(hp, this.def.hp); };
    gs.upgrades.recalcPlayer();
    p.hp = p.stats.maxHp;
    if (id === 'thunder') gs.bus.on('hit', (ev) => this.hop(ev));
    if (id === 'ice') { this.fired = 0; this.shots0 = gs.shotsBlocked || 0; this.next = this.def.first; }
    this.dir = 0;           // 一排 / 两群从哪边来，轮着换
    this.bar = gs.add.text(GAME_WIDTH / 2, 206, '', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#ffe9b8', align: 'center' }).setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.joystick - 2).setStroke('#0a0f1d', 5);
    this.fill();
    this.show();
  }

  put(type, x, y, tag, hp) {
    const p = this.gs.player, e = this.gs.enemies.spawn(type, p.x + x, p.y + y, 1);
    if (!e) return null;
    e.maxHp = e.hp = hp;
    e.damage *= this.def.harm || 1; // 这一题的怪打人多疼
    e.speed *= this.def.pace || 1;  // 走多快
    if (ENEMIES[type].behavior && this.id === 'ice') e.bT = 1e9; // 冰那题的射手只按轮次一起开火
    this.side.set(e.serial, tag);
    return e;
  }

  tagged(tag) { return this.gs.enemies.list.filter((e) => !e.dead && this.side.get(e.serial) === tag); }

  count(tag) {
    let n = 0;
    for (const e of this.gs.enemies.list) if (!e.dead && this.side.get(e.serial) === tag) n++;
    return n;
  }

  // 缺几只补几只，都在屏幕边上来
  fill() {
    const d = this.def;
    if (this.id === 'thunder') {
      for (let i = this.count('front'); i < d.front; i++) this.put('beetle', (i - (d.front - 1) / 2) * 62, -250 - (i % 2) * 24, 'front', 900);
      for (let i = this.count('back'); i < d.back; i++) this.put('toad', (i - (d.back - 1) / 2) * 90, -400, 'back', 700);
    } else if (this.id === 'light') {
      for (let i = this.count('mob'); i < d.minions; i++) this.put('slime', 380 * Math.cos(i * 2.4 + this.dir), 380 * Math.sin(i * 2.4 + this.dir), 'mob', 120);
      if (!this.count('elite')) {
        const a = -Math.PI / 2 + this.dir++ * 2.1, { player: p, bosses } = this.gs, e = bosses.makeElite('beetle', { x: p.x + 330 * Math.cos(a), y: p.y + 330 * Math.sin(a) }, []);
        if (e) { e.maxHp = e.hp = 1e6; e.damage *= d.harm || 1; this.side.set(e.serial, 'elite'); }
      }
    } else if (this.id === 'fire') {
      if (this.count('row')) return;
      const a = -Math.PI / 2 + this.dir++ * 2.1, c = Math.cos(a), s = Math.sin(a);
      for (let i = 0; i < d.row; i++) { const o = (i - (d.row - 1) / 2) * d.gap; r = 400 + (i % 2) * d.lag; this.put('beetle', c * r - s * o, s * r + c * o, 'row', d.foeHp); }
      this.lit = 0;
    } else if (this.id === 'water') {
      if (!this.count('big')) { const e = this.put('beetle', 0, -260, 'big', 1e6); if (e) { e.kbResist = d.kb; e.pushN = 0; } }
      for (let i = this.count('mob'); i < d.minions; i++) this.put('slime', 400 * Math.cos(i * 2.4), 400 * Math.sin(i * 2.4), 'mob', 60);
    } else if (this.id === 'wind') {
      if (this.count('A') && this.t - this.setAt < d.hold) return; // 两群站着不动，隔一阵换个地方
      this.setAt = this.t;
      for (const e of [...this.tagged('A'), ...this.tagged('B')]) this.gs.combat.kill(e);
      const a = -Math.PI / 2 + this.dir++ * 2.1;
      for (const [tag, t, r] of [['A', a - d.apart / 2, d.near], ['B', a + d.apart / 2, d.far]]) for (let i = 0; i < d.side; i++) this.put('slime', r * Math.cos(t) + (i % 3 - 1) * 34, r * Math.sin(t) + (Math.floor(i / 3) - 0.5) * 34, tag, 1e6);
    } else if (this.id === 'earth') {
      for (let i = this.count('rhino'); i < d.foes; i++) { const a = this.dir++ * 2.1, e = this.put('rhino', 390 * Math.cos(a), 390 * Math.sin(a), 'rhino', 1e6); if (e) e.bT = 0.8 + (i % 3) * 1.2; }
    } else if (this.id === 'poison') {
      for (let i = this.count('prey'); i < d.foes; i++) { const a = this.dir++ * 2.1; this.put('slime', 360 * Math.cos(a), 360 * Math.sin(a), 'prey', 1e6); }
    } else if (this.id === 'void') {
      for (const [tag, k] of [['L', -1], ['R', 1]]) if (this.count(tag) < d.need + 1) for (let i = this.count(tag); i < d.side; i++) this.put('slime', k * (330 + (i % 3) * 34), (Math.floor(i / 3) - 1) * 46, tag, 1500);
    }
  }

  // ---- 电：同一次闪电、同一只射手只算一次；那一刻前排还有活着的、离主角更近的才算「越过」 ----
  hop({ e, weapon }) {
    if (this.done || weapon.id !== 'chain') return;
    const tag = this.side.get(e.serial), p = this.gs.player;
    if (tag === 'front') { this.miss++; return; }
    if (tag !== 'back') return;
    const key = `${weapon.castId ?? this.gs.run.time.toFixed(2)}.${e.serial}`;
    if (this.seen.has(key)) return;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (!this.gs.enemies.list.some((o) => !o.dead && this.side.get(o.serial) === 'front' && Math.hypot(o.x - p.x, o.y - p.y) < d - 30)) return;
    this.seen.add(key);
    this.score(1);
  }

  // ---- 冰：轮到了就从一个方向齐射 ----
  volley() {
    const d = this.def, p = this.gs.player, a = -Math.PI / 2 + this.fired * 2.4, x = p.x + Math.cos(a) * 340, y = p.y + Math.sin(a) * 340;
    const from = { x, y, damage: 1, def: { damage: 1, name: '齐射' } }, b = { count: d.shots, spread: d.arc, speed: d.speed, damage: d.damage, radius: 11, color: 0x9fdcff, core: 0xffffff };
    this.gs.combat.shockwave(x, y, 70, 0x9fdcff);
    this.gs.behaviors.shoot(from, b, -Math.cos(a), -Math.sin(a));
    this.fired++;
  }

  // ---- 暗：现在张开着的黑洞（自动的和按钮的） ----
  holes() {
    const w = this.gs.weapons.owned.get('voidorb'), out = [], fx = this.gs.actives.fx;
    if (w && w.pool) for (const b of w.pool.active) if (!b.flying && b.life > 0) out.push({ key: b, x: b.x, y: b.y, r: b.r * w.def.horizon });
    if (fx && fx.s && fx.s.hole && fx.s.h) out.push({ key: fx.s, x: fx.s.x, y: fx.s.y, r: fx.s.h });
    return out;
  }

  pit() {
    const open = this.holes(), now = new Map();
    for (const h of open) {
      const c = { L: 0, R: 0 };
      for (const e of this.gs.enemies.list) { const tag = this.side.get(e.serial); if (tag && !e.dead && Math.hypot(e.x - h.x, e.y - h.y) < h.r) c[tag]++; }
      now.set(h.key, true);
      if (!this.seen.has(h.key) && c.L >= this.def.need && c.R >= this.def.need) { this.seen.add(h.key); this.score(1); }
    }
    // 对象池会重复用同一个黑洞：散了就把记号去掉；一次都没聚齐的算漏
    for (const k of this.last || []) if (!now.has(k) && !this.seen.delete(k)) this.miss++;
    this.last = [...now.keys()];
  }

  // ---- 光：主光束对着精英，专注到顶 ----
  focus() {
    const w = this.gs.weapons.owned.get('laser'), b = w && w.beams && w.beams[0], t = b && b.target;
    if (!t || t.dead || this.side.get(t.serial) !== 'elite') { if (this.hot > 1) this.miss++; this.hot = 0; return; }
    if (b.focusT < (this.hot || 0) && this.hot > 1) this.miss++; // 断过，从头来
    this.hot = b.focusT;
    if (b.focusT >= (w.def.rampMax - 1) / w.def.rampRate) { this.hot = 0; this.score(1); this.gs.combat.kill(t); }
  }

  // ---- 火：一排怪从烧到第一只起，几秒内全倒 ----
  blaze() {
    const live = this.tagged('row');
    if (!this.lit) { if (live.length && (live.length < this.def.row || live.some((e) => e.hp < e.maxHp))) this.lit = this.t; else return; }
    if (!live.length) { this.lit = 0; this.score(1); this.fillT = 1e9; } else if (this.t - this.lit > this.def.within) {
      this.lit = 0;
      this.miss++;
      for (const e of live) this.gs.combat.kill(e); // 这一排不算，换下一排
      this.fillT = 1e9;
    }
  }

  // ---- 水：每道浪散掉的时候看有没有打到那只厚的；漏一道从头数 ----
  waves() {
    const w = this.gs.weapons.owned.get('nova'), big = this.tagged('big')[0], now = new Map();
    if (!w || !big) return;
    for (const [id, [o, hit]] of this.last || []) {
      // 散掉的那一帧才打到也算：浪收回去以后，打到过谁的名单还在，编号没变就能查
      const got = hit || (o.id === id && o.seen.has(big.serial));
      if (o.id === id && o.active) { now.set(id, [o, got]); continue; }
      if (got) this.score(1); else if (!this.done && this.n) { this.miss++; this.n = 0; }
    }
    w.pool.forEachActive((o) => { if (!now.has(o.id)) now.set(o.id, [o, o.seen.has(big.serial)]); });
    this.last = now;
  }

  // ---- 风：同一股旋风经过两群，各卷到几只 ----
  gusts() {
    const w = this.gs.weapons.owned.get('tornado'), now = new Map();
    if (!w) return;
    w.pool.forEachActive((t) => {
      let s = (this.last || new Map()).get(t);
      if (!s || t.life > s.life + 0.01) s = { A: new Set(), B: new Set(), done: false }; // 对象池重复用同一个
      s.life = t.life;
      for (const k of ['A', 'B']) for (const e of this.tagged(k)) if (Math.hypot(e.x - t.x, e.y - t.y) < t.radius + e.radius) s[k].add(e.serial);
      now.set(t, s);
      if (s.done || s.A.size < this.def.need || s.B.size < this.def.need) return;
      s.done = true;
      this.score(1);
      for (const e of [...this.tagged('A'), ...this.tagged('B')]) this.gs.combat.kill(e);
      this.fillT = 1e9;
    });
    for (const [t, s] of this.last || []) if (!now.has(t) && !s.done && s.A.size + s.B.size) this.miss++;
    this.last = now;
  }

  // ---- 土：冲锋路上被土截停的次数（震地、按钮都算） ----
  stops() {
    const s = this.gs.behaviors.stats, k = (s.cut_earth || 0) + (s.cut_guard || 0), all = s.dashes || 0;
    if (k > (this.cuts || 0)) { const add = k - (this.cuts || 0); this.cuts = k; this.score(add); }
    this.miss = Math.max(0, all - k);
  }

  // ---- 毒：同一只踩进几片隔开的毒 ----
  pools() {
    const w = this.gs.weapons.owned.get('trail'), at = this.at || (this.at = new Map());
    if (!w) return;
    for (const e of this.tagged('prey')) {
      const got = at.get(e.serial) || [];
      w.pool.forEachActive((f) => { if (Math.hypot(e.x - f.x, e.y - f.y) < f.r && got.every(([x, y]) => Math.hypot(x - f.x, y - f.y) >= this.def.apart)) got.push([f.x, f.y]); });
      at.set(e.serial, got);
      if (got.length >= this.def.pools) { at.delete(e.serial); this.score(1); this.gs.combat.kill(e); }
    }
  }

  score(k) {
    if (this.done) return;
    this.n = Math.min(this.def.goal, this.n + k);
    if (this.n >= this.def.goal) this.end(true);
  }

  update(dt) {
    if (this.done) return;
    const d = this.def;
    this.t += dt;
    if ((this.fillT = (this.fillT || 0) + dt) >= 1.5) { this.fillT = 0; this.fill(); }
    if (this.id === 'ice') {
      if (this.fired < d.volleys && this.t >= this.next) { this.volley(); this.next += d.every; }
      const got = (this.gs.shotsBlocked || 0) - this.shots0, live = this.gs.behaviors.shots.filter((s) => s.life > 0).length;
      this.miss = this.fired * d.shots - got - live;
      if (got > this.n) this.score(got - this.n);
      if (!this.done && this.n + live + (d.volleys - this.fired) * d.shots < d.goal) { this.end(false, '剩下的全拦住也不够了'); return; }
    } else if (this.id === 'void') this.pit();
    else if (WATCH[this.id]) this[WATCH[this.id]]();
    if (!this.done && this.t >= d.time) this.end(false, '时间到了');
    if (!this.done) this.show();
  }

  show() {
    const text = `${this.def.name}　${this.n}/${this.def.goal} ${this.def.unit}　还剩 ${Math.ceil(this.def.time - this.t)} 秒`;
    if (this.bar.text !== text) this.bar.setText(text);
  }

  // 没过的原因：只写这一局数出来的
  detail() {
    const { n, miss, def } = this, less = def.goal - n;
    if (this.id === 'thunder') return `还差 ${less} 次\n闪电打中前排 ${miss} 次，越过去打中射手 ${n} 次`;
    if (this.id === 'ice') return `还差 ${less} 发\n放过来 ${this.fired * def.shots} 发，拦下 ${n} 发`;
    if (this.id === 'light') return `还差 ${less} 只\n专注断了 ${miss} 次`;
    if (this.id === 'fire') return `还差 ${less} 排\n没赶在 ${def.within} 秒内清完的有 ${miss} 排`;
    if (this.id === 'water') return `还差 ${less} 道\n中间漏浪重新数了 ${miss} 次`;
    if (this.id === 'wind') return `还差 ${less} 次\n只卷到一群的旋风有 ${miss} 股`;
    if (this.id === 'earth') return `还差 ${less} 次\n没截住的冲锋有 ${miss} 次`;
    if (this.id === 'poison') return `还差 ${less} 只\n踩到毒但没凑够三片的有 ${[...(this.at || new Map()).values()].filter((g) => g.length).length} 只`;
    return `还差 ${less} 次\n没聚齐两边的黑洞有 ${miss} 个`;
  }

  end(won, why = '') {
    if (this.done) return;
    const sec = Math.max(1, Math.ceil(this.t));
    this.done = { won, sec, record: won && Quizzes.pass(this.id, sec), line: won ? `用了 ${sec} 秒` : `${why}，${this.detail()}` };
    this.bar.setVisible(false);
    this.gs.endRun(won);
  }

  // 结算页用；主角倒下时还没有 done
  result() {
    if (!this.done) this.done = { won: false, sec: Math.ceil(this.t), record: false, line: `被打倒了，${this.detail()}` };
    this.bar.setVisible(false);
    return { id: this.id, name: this.def.name, how: this.def.how, best: Quizzes.best(this.id), ...this.done };
  }
}
