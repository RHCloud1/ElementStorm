// 试炼题的一局（T-129，题目在 config/quiz.js）：建在训练场试用（trial）之上，不扣能量、不发奖励、不写进度和续局快照，只记过没过和最快用时。
/**
 * @module M12
 * @feature ES-QUIZ-01
 * @owner Claude（主要开发者，直接推 main；题目 Codex 第 13 章）
 * @status REVIEW
 * @contract 只在试炼局里计数；计数都来自真实战斗事件（命中、拦弹、黑洞里的怪），同一次闪电同一只、同一个黑洞只算一次；暂停不走时间；
 *           不改技能的效果和数值；存档只写 quiz = { 题: 最快秒数 }，更慢的不覆盖
 * @depends scenes/GameScene（trial）, M13/events hit, systems/shotblock（shotsBlocked）, weapons/voidorb.pool, systems/main-actives abyss
 * @verify tools/test/check-quiz.mjs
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
    this.bar = gs.add.text(GAME_WIDTH / 2, 206, '', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#ffe9b8', align: 'center' }).setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.joystick - 2).setStroke('#0a0f1d', 5);
    this.fill();
    this.show();
  }

  put(type, x, y, tag, hp) {
    const p = this.gs.player, e = this.gs.enemies.spawn(type, p.x + x, p.y + y, 1);
    if (!e) return;
    e.maxHp = e.hp = hp;
    if (ENEMIES[type].behavior && this.id === 'ice') e.bT = 1e9; // 冰那题的射手只按轮次一起开火
    this.side.set(e.serial, tag);
  }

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
