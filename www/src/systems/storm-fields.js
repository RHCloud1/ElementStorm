// 三种风暴的效果（V3.1 第 08 章，T-112 天罚 / T-113 绝寒 / T-114 永夜），数值 config/storm.js，流程 storm.js。另外六种在 storm-fields2.js。
// 每种四个函数，A = Storm，a = 这一场 { cfg, lv, lock, s, src, dur, left }：
//   start(A, a, eye)  开始（续局也会再调一次，之后 load 把状态换回来）
//   run(A, a, dt)     每帧；a.s.t 是刮了多久
//   end(A, a)         结束：把动过的规则全还回去
//   draw 在 storm-art.js；save / load 续局要留的东西（位置存成相对主角的）
/**
 * @module M06
 * @feature ES-STORM-02
 * @owner Claude（主要开发者，直接推 main；设计 V3.1 第 08 章）
 * @status REVIEW
 * @contract 天罚：一轮里同一只怪最多挨一次主击 + 一次电网，只有主击的那一只会触发反应，不再往外跳电弧；没有怪时空劈不算伤害；
 *           绝寒：只改怪的转弯和敌方子弹的快慢，冲刺照旧、不冻住怪，结束立刻恢复；永夜：首领拉不动、不碰子弹，结束后没有残余的力
 * @depends M03/BlackHole, M04/combat, M05/enemy-manager.slip, M05/behaviors.shotMul, M05/bosses.shotMul
 * @verify tools/test/check-storm.mjs
 * @evidence pending
 * @completed pending
 */
import { BlackHole } from '../weapons/black-hole.js';
import { HEX } from '../config/palette.js';
import { rand, fxRand } from '../core/rng.js';
import { Sound } from './sound.js';

const { hypot, cos, sin, atan2, min, max, PI } = Math;
const TAU = PI * 2;

// 屏幕里（多放一点边）的怪
export const seen = (A, pad = 0) => {
  const v = A.gs.cameras.main.worldView;
  return A.gs.enemies.list.filter((e) => !e.dead && e.x > v.x - pad && e.x < v.right + pad && e.y > v.y - pad && e.y < v.bottom + pad);
};
export const near = (A, x, y, r) => A.gs.enemies.grid.queryCircle(x, y, r, A._buf || (A._buf = []));
export const worth = (e) => (e.boss || e.elite ? 1 : 0);

// 点到线段的距离
const toLine = (x, y, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1, t = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / L));
  return hypot(x1 + dx * t - x, y1 + dy * t - y);
};

export const FIELDS = {
  // ---- 天罚 ----
  thunder: {
    start(A, a) {
      a.s.next = 0.3;
      a.s.hits = [];  // 最近几下 { x, y, at }，画面用
      a.s.nets = [];  // 最近的电网 { x1, y1, x2, y2, at }
      a.s.last = null;
      Sound.play('thunder');
    },
    run(A, a, dt) {
      const s = a.s, c = a.cfg;
      s.hits = s.hits.filter((h) => s.t - h.at < 0.7);
      s.nets = s.nets.filter((h) => s.t - h.at < 0.5);
      if (s.t < s.next) return;
      s.next += c.every;
      const cb = A.gs.combat, picks = this.choose(A, a);
      const done = new Set(picks.map((e) => e.serial)); // 这一轮打过的（被雷直接劈中的，电网不再打一下：单独一个首领每轮只挨一下）
      let from = s.last && s.t - s.last.at < 1.2 ? s.last : null;
      for (const e of picks) {
        const x = e.x, y = e.y;
        cb.bolt(x + (fxRand() - 0.5) * 160, y - 640, x, y, HEX.thunder, HEX.thunderCore, 1.5, s.hits.length % 3 ? 'zap' : 'thunder');
        cb.flash(x, y, c.R * 1.7, HEX.thunderCore, 0.6, 200);
        s.hits.push({ x, y, at: s.t });
        for (const o of near(A, x, y, c.R).slice()) if (!o.dead) a.src.hit(o, c.damage * (o === e ? 1 : 0.6), x, y, 0, { noReact: o !== e, small: o !== e });
        if (from && hypot(x - from.x, y - from.y) < c.link) this.link(A, a, from, { x, y }, done);
        from = { x, y };
      }
      if (picks.length) s.last = { ...from, at: s.t };
      else { // 没有怪：空劈一下，只是画面
        const p = A.gs.player, w = fxRand() * TAU, d = 120 + fxRand() * 220;
        cb.bolt(p.x + cos(w) * d, p.y + sin(w) * d - 640, p.x + cos(w) * d, p.y + sin(w) * d, HEX.thunder, HEX.thunderCore, 1);
      }
    },
    // 先劈精英和首领，再劈湿的，再劈扎堆的；两下之间隔开一点，上一轮劈过的往后排
    choose(A, a) {
      const c = a.cfg, list = seen(A, 20), old = a.s.old || new Set();
      const base = list.map((e) => ({ e, v: worth(e) * 100 + (e.wet > 0 ? 40 : 0) + (old.has(e.serial) && !worth(e) ? -60 : 0) + rand() }));
      base.sort((x, y) => y.v - x.v);
      const top = base.slice(0, 40);
      for (const o of top) o.v += min(12, near(A, o.e.x, o.e.y, c.R).length) * 3;
      top.sort((x, y) => y.v - x.v);
      const out = [];
      for (const { e } of top) {
        if (out.length >= c.n[a.lv]) break;
        if (out.some((o) => hypot(o.x - e.x, o.y - e.y) < c.R)) continue;
        out.push(e);
      }
      a.s.old = new Set(out.map((e) => e.serial));
      return out;
    },
    link(A, a, p, q, done) {
      const c = a.cfg, mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, L = hypot(q.x - p.x, q.y - p.y);
      A.gs.combat.bolt(p.x, p.y, q.x, q.y, HEX.thunder, HEX.thunderCore, 0.8, 'arc');
      a.s.nets.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, at: a.s.t });
      for (const e of near(A, mx, my, L / 2 + c.linkW).slice()) {
        if (e.dead || done.has(e.serial) || toLine(e.x, e.y, p.x, p.y, q.x, q.y) > c.linkW + e.radius) continue;
        done.add(e.serial);
        a.src.hit(e, c.linkDamage, mx, my, 0, { noReact: true, small: true });
      }
    },
    end() {},
  },

  // ---- 绝寒 ----
  ice: {
    start(A, a) {
      const c = a.cfg, gs = A.gs;
      a.s.next = 0.4;
      a.s.lines = []; // { x, y, a, at, hit } 霜线：先画一道，warn 秒后冒出冰刺
      gs.enemies.slip = c.turn[a.lv];
      gs.enemies.slipId = (gs.enemies.slipId || 0) + 1;
      gs.behaviors.shotMul = gs.bosses.shotMul = c.shot[a.lv];
      Sound.play('freeze');
    },
    run(A, a) {
      const s = a.s, c = a.cfg, p = A.gs.player;
      if (s.t >= s.next) {
        s.next += c.every;
        for (let i = 0; i < c.lines[a.lv]; i++) this.lay(A, a, i);
      }
      for (const l of s.lines) {
        if (l.hit || s.t - l.at < c.warn) continue;
        l.hit = true;
        const x2 = l.x + cos(l.a) * c.len, y2 = l.y + sin(l.a) * c.len;
        for (const e of near(A, (l.x + x2) / 2, (l.y + y2) / 2, c.len / 2 + c.w).slice()) {
          if (!e.dead && toLine(e.x, e.y, l.x, l.y, x2, y2) <= c.w + e.radius * 0.5) a.src.hit(e, c.damage, p.x, p.y, 0, { noReact: true }); // 不触发冻结：冻住全场是冰主角按钮的事
        }
        Sound.play('icequake');
      }
      s.lines = s.lines.filter((l) => s.t - l.at < 2.6);
    },
    // 从脚下往怪最多的方向铺一道；一次两道时第二道往第二多的方向
    lay(A, a, i) {
      const p = A.gs.player, list = seen(A), n = new Array(16).fill(0);
      for (const e of list) n[Math.round((atan2(e.y - p.y, e.x - p.x) / TAU) * 16 + 16) % 16] += worth(e) ? 6 : 1;
      const prev = a.s.lines.length ? a.s.lines[a.s.lines.length - 1].k : -1;
      const order = n.map((v, k) => ({ k, v: v + (k === prev ? -0.5 : 0) })).sort((x, y) => y.v - x.v || x.k - y.k);
      const { k, v } = order[min(i * 2, order.length - 1)];
      const ang = v > 0 ? (k / 16) * TAU : rand() * TAU;
      a.s.lines.push({ x: p.x + cos(ang) * 30, y: p.y + sin(ang) * 30, a: ang, k, at: a.s.t, hit: false });
    },
    end(A) {
      const gs = A.gs;
      gs.enemies.slip = 0;
      gs.behaviors.shotMul = gs.bosses.shotMul = 1;
    },
  },

  // ---- 永夜 ----
  void: {
    start(A, a) {
      const c = a.cfg, p = A.gs.player, s = a.s, list = seen(A);
      // 放在怪多的那一边、离主角 away 远：主角在外圈，不把怪往脸上收
      let sx = 0, sy = 0;
      for (const e of list) { const d = hypot(e.x - p.x, e.y - p.y) || 1; sx += (e.x - p.x) / d; sy += (e.y - p.y) / d; }
      const ang = hypot(sx, sy) > 0.5 ? atan2(sy, sx) : atan2(p.facingY || 0, p.facingX || 1);
      s.x = p.x + cos(ang) * c.away;
      s.y = p.y + sin(ang) * c.away;
      s.R = c.R[a.lv];
      s.next = 0;
      s.done = false;
      s.hole = new BlackHole(a.src, { core: 0.24, swirl: 1.1, sink: 0.35, spin: 0.6, cover: true, near: c.near, far: c.far });
      Sound.play('hole');
    },
    run(A, a, dt) {
      const s = a.s, c = a.cfg, p = A.gs.player, cb = A.gs.combat;
      if (s.done) return;
      const grow = min(1, s.t / 0.8), d = hypot(p.x - s.x, p.y - s.y);
      // 主角走远了慢慢跟过来，停在 away 远
      const v = d > c.away * 1.35 ? c.follow : 0, vx = v ? ((p.x - s.x) / d) * v : 0, vy = v ? ((p.y - s.y) / d) * v : 0;
      s.x += vx * dt;
      s.y += vy * dt;
      s.h = s.R * grow;
      s.hole.at(s.x, s.y, s.h, s.R, vx, vy).suck(dt, c.pull[a.lv]);
      if (s.t >= s.next) {
        s.next += c.tick;
        for (const e of near(A, s.x, s.y, s.h).slice()) if (!e.dead) a.src.hit(e, c.damage * s.hole.hurtK(e), s.x, s.y, 0, { small: true, noReact: true });
      }
      if (a.left > 0.35) return;
      // 塌下去：抓到的越多越疼，封顶 most 只
      s.done = true;
      const inside = near(A, s.x, s.y, s.R * 0.62).filter((e) => !e.dead), hurt = c.collapse * (1 + min(c.most, inside.length) * c.per);
      for (const e of inside) { s.hole.gather(e, 0.6); a.src.hit(e, hurt, s.x, s.y, 0, {}); }
      cb.flash(s.x, s.y, s.R * 1.8, 0x7a3cff, 0.9, 320);
      cb.shockwave(s.x, s.y, s.R, 0xb57aff);
      Sound.play('implode');
    },
    end(A, a) { a.s.hole = null; },
    save: (a, p) => ({ dx: a.s.x - p.x, dy: a.s.y - p.y }),
    load(a, s, p) { a.s.x = p.x + s.dx; a.s.y = p.y + s.dy; },
  },
};
