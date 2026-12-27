// 倒下和复活（V3.1 第 12 章「战败与复活」；试验玩法 fall）：最后那一下定住，画出是谁、从哪儿来的；复活后先告诉往哪边空，敌人的子弹过一会儿才恢复。
/**
 * @module M07
 * @feature ES-FALL-01
 * @owner Claude（主要开发者，直接推 main；设计 Codex 第 12 章）
 * @status REVIEW
 * @contract 倒下只画、不改结算；复活后只收走敌弹、推迟远程和首领出招 quiet 秒，不多给无敌和血；没打开时什么都不做；数值为试验值
 * @depends M06/player.fatal, M05/behaviors.shots e.coolT, M05/bosses.shots timers driver, GameScene endRun revive
 * @verify tools/test/check-fall.mjs
 * @evidence pending
 * @completed pending
 */
import { DEPTH, FONT, UNDER_FOES } from '../config/game.js';
import { Trials } from './trials.js';

export const FALL = {
  hold: 1300,              // 倒下到弹结算多久（毫秒；原来 700）
  zoom: 1.14, trail: 0.9,  // 镜头推近多少；弹道往回画几秒
  quiet: 1.6,              // 复活后敌弹停几秒（无敌是 2 秒，先恢复子弹、再没了无敌）
  guide: 3, reach: 90,     // 「这边空」指多久；离它多近算走到了
  dirs: 16, far: [200, 400, 560], ring: 260,
};

export class Fall {
  constructor(gs) {
    this.gs = gs;
    this.parts = [];
    this.quiet = 0;
    this.guideT = 0;
    this.way = null;
    this.art = null;
    this.stats = { shown: 0, wiped: 0 };
  }

  get on() { return Trials.on(this.gs.run, 'fall'); }

  // 一句话：最后那一下是谁
  line() {
    const f = this.gs.player.fatal;
    if (!f || !f.from) return null;
    if (f.kind === 'contact') return `被${f.from}撞倒`;
    if (f.kind === 'shot') return /自爆$/.test(f.from) ? `倒在${f.from}里` : `倒在${f.from}的子弹下`;
    return f.kind === 'skill' ? `倒在${f.from}的技能下` : `倒在${f.from}`;
  }

  // 倒下：压暗地面、推近镜头、画出来路。返回多少毫秒后弹结算（没打开返回 0，用原来的）
  show() {
    if (!this.on) return 0;
    const { gs } = this, p = gs.player, f = p.fatal, cam = gs.cameras.main;
    this.stats.shown++;
    const dark = gs.add.rectangle(p.x, p.y, 2400, 3200, 0x03050c, 1).setDepth(UNDER_FOES).setAlpha(0);
    gs.tweens.add({ targets: dark, alpha: 0.62, duration: 220 });
    cam.zoomTo(FALL.zoom, 320, 'Sine.easeOut');
    const g = gs.add.graphics().setDepth(DEPTH.damageText - 1);
    this.parts.push(dark, g);
    if (f && f.at) {
      const RED = 0xff6a5a, a = f.at;
      if (a.vx !== undefined) { // 子弹：顺着来路往回画，越远越淡；会拐弯的也按弯的画
        let { x, y, vx, vy } = a;
        const step = 0.045, n = Math.round(FALL.trail / step);
        for (let i = 0; i < n; i++) {
          if (a.turn) { const c = Math.cos(-a.turn * step), q = Math.sin(-a.turn * step), nx = vx * c - vy * q; vy = vx * q + vy * c; vx = nx; }
          x -= vx * step; y -= vy * step;
          g.fillStyle(RED, 0.95 * (1 - i / n)).fillCircle(x, y, 7 - (i / n) * 4);
        }
        g.lineStyle(4, 0xffffff, 0.95).strokeCircle(a.x, a.y, 20);
      } else if (a.half) { // 带子
        const dx = a.ux * a.len / 2, dy = a.uy * a.len / 2;
        g.lineStyle(a.half * 2, RED, 0.28).lineBetween(a.x - dx, a.y - dy, a.x + dx, a.y + dy);
      } else if (a.r) g.fillStyle(RED, 0.22).fillCircle(a.x, a.y, a.r).lineStyle(5, RED, 0.95).strokeCircle(a.x, a.y, a.r);
      else { // 撞上来的那一只
        g.lineStyle(5, RED, 0.95).strokeCircle(a.x, a.y, a.size + 14).lineStyle(4, RED, 0.7).lineBetween(a.x, a.y, p.x, p.y);
      }
    }
    const str = this.line();
    if (str) {
      const t = gs.add.text(p.x, p.y - 150, str, { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: '#ffd9cf' }).setOrigin(0.5).setStroke('#1a0608', 8).setDepth(DEPTH.damageText + 1).setAlpha(0);
      if (t.width > 560) t.setScale(560 / t.width);
      gs.tweens.add({ targets: t, alpha: 1, y: p.y - 164, duration: 240 });
      this.parts.push(t);
      this.text = t;
    }
    return FALL.hold;
  }

  wipe() {
    for (const o of this.parts) o.destroy();
    this.parts = [];
    this.text = null;
  }

  // 复活：收掉画的、收走飞着的敌弹，指一个空的方向
  rise() {
    const { gs } = this;
    if (!this.on) return;
    this.wipe();
    gs.cameras.main.zoomEffect.reset();
    gs.cameras.main.setZoom(1);
    gs.player.fatal = null;
    for (const s of [...gs.behaviors.shots, ...gs.bosses.shots]) {
      if (s.life <= 0) continue;
      s.life = 0;
      s.glow.setVisible(false);
      s.core.setVisible(false);
      this.stats.wiped++;
    }
    this.quiet = FALL.quiet;
    this.guideT = FALL.guide;
    this.way = this.safest();
  }

  // 哪边最空：看三段路附近有多少怪、首领要打哪儿
  safest() {
    const { gs } = this, p = gs.player, D = gs.bosses.driver, marks = D && D.marks && D.inside ? D.marks : [];
    let best = null;
    for (let i = 0; i < FALL.dirs; i++) {
      const a = (i / FALL.dirs) * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a);
      let cost = 0;
      for (const r of FALL.far) {
        const x = p.x + ux * r, y = p.y + uy * r;
        for (const e of gs.enemies.list) if (!e.dead) cost += (e.boss ? 5 : e.elite ? 3 : 1) / (1 + ((e.x - x) ** 2 + (e.y - y) ** 2) / 14400);
        for (const m of marks) if (D.inside(m, x, y, p.radius)) cost += 5;
      }
      if (!best || cost < best.cost - 1e-6) best = { cost, x: p.x + ux * FALL.ring, y: p.y + uy * FALL.ring };
    }
    return best;
  }

  update(dt) {
    const { gs } = this;
    if (this.quiet > 0) { // 远程和首领先等一等
      this.quiet -= dt;
      const q = Math.max(0, this.quiet), B = gs.bosses;
      for (const e of gs.enemies.list) if (e.def.behavior) e.coolT = Math.max(e.coolT || 0, q);
      for (const k in B.timers || {}) B.timers[k] = Math.max(B.timers[k], q);
      if (B.driver && B.driver.state === 'walk') B.driver.t = Math.max(B.driver.t, q);
    }
    if (!this.way) return;
    this.guideT -= dt;
    const p = gs.player, w = this.way, dx = w.x - p.x, dy = w.y - p.y, d = Math.hypot(dx, dy);
    if (this.guideT <= 0 || d < FALL.reach) {
      this.way = null;
      if (this.art) { this.art.g.destroy(); this.art.t.destroy(); this.art = null; }
      return;
    }
    if (!this.art) this.art = { g: gs.add.graphics().setDepth(DEPTH.player - 1), t: gs.add.text(0, 0, '这边空', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#c9ffd9' }).setOrigin(0.5).setStroke('#062014', 6).setDepth(DEPTH.damageText) };
    const { g, t } = this.art, k = Math.min(1, this.guideT * 2), ux = dx / d, uy = dy / d, c = 0x8dffb0, beat = (FALL.guide - this.guideT) * 2 % 1;
    g.clear().lineStyle(4, c, 0.9 * k).strokeCircle(w.x, w.y, 54).fillStyle(c, 0.14 * k).fillCircle(w.x, w.y, 54);
    for (let r = 70 + beat * 44; r < d - 60; r += 44) { // 一串箭头往那边走
      const x = p.x + ux * r, y = p.y + uy * r;
      g.lineStyle(6, c, 0.85 * k).beginPath().moveTo(x - ux * 12 - uy * 13, y - uy * 12 + ux * 13).lineTo(x, y).lineTo(x - ux * 12 + uy * 13, y - uy * 12 - ux * 13).strokePath();
    }
    t.setPosition(w.x, w.y).setAlpha(k);
  }
}
