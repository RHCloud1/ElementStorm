// 元素连锁（V3.1 第 06 章，数在 config/links.js）：听元素反应的事件，接成一段看得懂的因果。不改伤害、不改反应本身。
/**
 * @module M04
 * @feature ES-LINK-01
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 06 章）
 * @status REVIEW
 * @contract 只听 reaction / spread 事件，不碰伤害和逻辑随机；同一种反应反复触发不算接上；线和字都限频；「多打中几只」是真实打中的数；没打开时不建
 * @depends config/links.js, M13/events（reaction、spread）, M04/reactions（spread）, M04/ES-STORM-01（gain）
 * @verify tools/test/check-links.mjs
 * @evidence pending
 * @completed pending
 */
import { LINKS } from '../config/links.js';
import { REACTIONS } from '../config/elements.js';
import { DEPTH, FONT, GAME_WIDTH } from '../config/game.js';
import { Trials } from './trials.js';
import { Sound } from './sound.js';

const tint = (id) => parseInt((REACTIONS[id].css || '#ffffff').slice(1), 16);

export class Links {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'links');
    this.steps = [];      // 正在接的 [{ id, x, y, t }]
    this.hits = 0;        // 这一段里靠反应多打中几只
    this.lines = [];      // 画着的线 { a, b, ca, cb, t }
    this.lineAt = this.doneAt = -99;
    this.wait = null;     // 刚成的一段：等这一下的范围伤害算完再写字
    this.label = null;
    this.stats = { made: 0, best: 0, last: '' };
    if (!this.on) return;
    this.g = gs.add.graphics().setDepth(DEPTH.effect + 1).setBlendMode(Phaser.BlendModes.ADD);
    gs.combat.bus.on('reaction', (ev) => this.react(ev));
    gs.combat.bus.on('spread', ({ n }) => { this.hits += n; });
  }

  react({ e, id }) {
    const t = this.gs.run.time, last = this.steps[this.steps.length - 1];
    if (!REACTIONS[id] || t - this.doneAt < LINKS.gap) return;
    const near = last && t - last.t <= LINKS.within && Math.hypot(e.x - last.x, e.y - last.y) <= LINKS.reach;
    if (near && this.steps.some((s) => s.id === id)) { if (last.id === id) Object.assign(last, { x: e.x, y: e.y, t }); return; } // 同一种反复触发：只把终点往前挪
    if (!near) { this.steps = []; this.hits = 0; }
    this.steps.push({ id, x: e.x, y: e.y, t });
    if (this.steps.length < 2) return;
    const [a, b] = this.steps.slice(-2);
    if (t - this.lineAt >= LINKS.lineGap || this.steps.length >= LINKS.need) { this.lineAt = t; this.lines.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ca: tint(a.id), cb: tint(b.id), t: 0 }); }
    if (this.steps.length >= LINKS.need) { this.doneAt = t; this.wait = { x: e.x, y: e.y }; }
  }

  finish() {
    const { gs, steps } = this, names = steps.map((s) => REACTIONS[s.id].name).join(' → '), n = this.hits, w = this.wait;
    this.wait = null;
    this.steps = [];
    this.hits = 0;
    this.stats.made++;
    this.stats.best = Math.max(this.stats.best, n);
    this.stats.last = n ? `${names}　多打中 ${n} 只` : names;
    Sound.play('link');
    if (gs.storm) gs.storm.gain('link', LINKS.charge);
    if (this.label) { gs.tweens.killTweensOf(this.label); this.label.destroy(); } // 新的一条顶掉旧的，别叠在一起
    const s = this.label = gs.add.text(w.x, w.y - 74, this.stats.last, { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#fff3c8' }).setOrigin(0.5).setStroke('#0a1022', 5).setDepth(DEPTH.damageText);
    const edge = GAME_WIDTH / 2 - s.width / 2 - 14, px = gs.player.x; // 靠边的怪：字往里收，别伸出屏幕
    s.x = Math.max(px - edge, Math.min(px + edge, s.x));
    gs.tweens.add({ targets: s, y: s.y - 26, alpha: { from: 1, to: 0 }, delay: 500, duration: 900, onComplete: () => { s.destroy(); if (this.label === s) this.label = null; } });
  }

  update(dt) {
    if (!this.on) return;
    if (this.wait) this.finish();
    if (!this.lines.length) return;
    const { g } = this;
    g.clear();
    this.lines = this.lines.filter((l) => (l.t += dt) < LINKS.show);
    for (const { a, b, ca, cb, t } of this.lines) {
      const k = 1 - t / LINKS.show, head = Math.min(1, t / 0.16), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.min(60, Math.hypot(b.x - a.x, b.y - a.y) * 0.22);
      const at = (u) => ({ x: (1 - u) * (1 - u) * a.x + 2 * u * (1 - u) * mx + u * u * b.x, y: (1 - u) * (1 - u) * a.y + 2 * u * (1 - u) * my + u * u * b.y });
      for (let i = 0; i < 12; i++) {
        const u0 = i / 12, u1 = Math.min(head, (i + 1) / 12);
        if (u0 >= head) break;
        const p = at(u0), q = at(u1);
        g.lineStyle(4, i < 6 ? ca : cb, 0.75 * k).lineBetween(p.x, p.y, q.x, q.y);
      }
      g.lineStyle(3, ca, 0.8 * k).strokeCircle(a.x, a.y, 13 + 8 * (1 - k));
      if (head >= 1) g.lineStyle(3, cb, 0.8 * k).strokeCircle(b.x, b.y, 16 + 14 * (1 - k));
    }
  }
}
