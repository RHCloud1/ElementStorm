// 九个主角按钮的效果（ES-MAIN-01，配置 config/actives.js）。每个效果三个函数，都只读写 A（systems/actives.js 的 ActiveSkills）和自己的状态 s：
//   start(A, s)   按下的那一下；s 里先放好 { t: 0 }，返回 false = 按了没用（不进冷却）
//   run(A, s, dt) 每帧；s.t 是按下多久了（秒），返回 true = 结束
//   draw(P, A, s) 画（systems/fx-pen.js 的画笔，用现有的光晕、丝带、圆环拼；正式美术交给 Codex）
// 伤害走 A.hit(怪, 基础值, 从哪边打来, 推多远, 选项)：算主角技能的元素、等级和伤害加成，记账单独一行「主动 · 名字」。
/**
 * @module M06
 * @feature ES-MAIN-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只补主角元素最差的一项，不比本行的元素强；推怪一律往主角外面推；光的自动光束照旧不穿透，只有按钮能打一圈；暗的按钮不碰子弹
 * @depends M03/BlackHole WeaponBase.hit, M04/status, M05/behaviors.endDash, M06/fx-pen
 * @verify tools/test/check-main-actives.mjs
 * @evidence pending
 * @completed pending
 */
import { BlackHole } from '../weapons/black-hole.js';
import { DEPTH } from '../config/game.js';
import { SEALS } from '../config/seals.js';
import { skillLabel } from './ledger.js';
import { HEX } from '../config/palette.js';
import { Sound } from './sound.js';
import { prand, frac } from './fx-pen.js';
import { rand } from '../core/rng.js';

const { sin, cos, PI, min, max, hypot, atan2, floor } = Math;
const TAU = PI * 2;
const cl = (x) => max(0, min(1, x));
const turn = (a) => ((a % TAU) + TAU) % TAU;

const around = (A, x, y, r, buf = A.buf) => A.gs.enemies.grid.queryCircle(x, y, r, buf);
const onScreen = (A) => {
  const v = A.gs.cameras.main.worldView;
  return A.gs.enemies.list.filter((e) => !e.dead && v.contains(e.x, e.y));
};
const heavy = (e, k) => e.boss || e.elite || (e.ccMul ?? 1) <= k; // 推不动的：首领、精英、韧性高的
const stopDash = (A, e, why) => { const b = A.gs.enemies.behaviors; if (b && b.endDash(e, why)) A.stats.dashCut = (A.stats.dashCut || 0) + 1; };

// 朝哪边怪最多（一圈分 16 份，每份看左右各 half 弧度）；一只都没有就朝面前
function crowdSide(A, R, half) {
  const p = A.gs.player, near = around(A, p.x, p.y, R);
  let best = atan2(p.facingY || 0, p.facingX || 1), most = 0;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    let n = 0;
    for (const e of near) if (!e.dead && cos(atan2(e.y - p.y, e.x - p.x) - a) > cos(half)) n += e.boss ? 12 : e.elite ? 4 : 1;
    if (n > most) { most = n; best = a; }
  }
  return best;
}

export const EFFECTS = {
  // ---- 光 · 扫光 ----
  sweep: {
    start(A, s) {
      const p = A.gs.player;
      s.a0 = atan2(p.facingY || 0, p.facingX || 1) - 0.4;
      s.seen = new Set();
      s.R = A.act.range * p.stats.areaMul;
      Sound.play('hole');
    },
    run(A, s) {
      const p = A.gs.player, c = A.act;
      const k = min(1, s.t / c.turn);
      s.ang = TAU * k;
      for (const e of around(A, p.x, p.y, s.R)) {
        if (e.dead || s.seen.has(e.serial)) continue;
        const d = hypot(e.x - p.x, e.y - p.y);
        if (d > 40 && turn(atan2(e.y - p.y, e.x - p.x) - s.a0) > s.ang + min(0.5, e.radius / d)) continue; // 光束还没扫到；贴着身子的立刻算
        s.seen.add(e.serial);
        A.count++;
        A.hit(e, c.damage, p.x, p.y, 0, {});
        A.gs.combat.flash(e.x, e.y, 70, HEX.lightCore, 0.7, 160);
      }
      return k >= 1;
    },
    draw(P, A, s) {
      const p = A.gs.player, q = A.q, a = s.a0 + (s.ang || 0), R = s.R, f = cl(s.t * 9) * cl((A.act.turn - s.t) * 7);
      P.save().translate(p.x, p.y - 6);
      // 扫过的地方留一截渐暗的光扇
      const n = q > 0.8 ? 11 : 6;
      for (let j = n; j >= 1; j--) {
        const b = a - j * 0.075;
        if (b < s.a0) continue;
        P.poly([[0, 0], [R * cos(b), R * sin(b)], [R * cos(b + 0.08), R * sin(b + 0.08)]], '#ffcf5a', 0.2 * f * (1 - j / (n + 1)));
      }
      P.rotate(a);
      P.glow(R * 0.5, 0, 60, '#ffb52e', 0.35 * f).glow(0, 0, 80, '#ffd56e', 0.7 * f);
      P.ribbon((k) => [R * k, 3 * sin(k * 21 + s.t * 40)], 46, '#ff9d1c', 0.4 * f, 14);
      P.ribbon((k) => [R * k, 0], 24, '#ffd45c', 0.8 * f, 10);
      P.ribbon((k) => [R * k, 0], 9, '#fffbe6', f, 10);
      for (let j = 0; j < 3; j++) P.star(R * (0.35 + 0.3 * j), 0, 26 - j * 5, '#fff0a8', f);
      P.star(0, 0, 44, '#fff4c4', f);
      P.restore();
    },
  },

  // ---- 暗 · 大黑洞（公共类 weapons/black-hole.js）----
  abyss: {
    start(A, s) {
      const p = A.gs.player, c = A.act, list = onScreen(A);
      let best = null, most = -1;
      for (let k = 0; k < 24 && list.length; k++) {
        const e = list[(rand() * list.length) | 0];
        if (hypot(e.x - p.x, e.y - p.y) > 620) continue;
        const n = around(A, e.x, e.y, 150).reduce((m, o) => m + (o.dead ? 0 : o.boss ? 10 : o.elite ? 4 : 1), 0);
        if (n > most) { most = n; best = e; }
      }
      // 离主角至少 away：不把怪往脸上吸
      const a = best ? atan2(best.y - p.y, best.x - p.x) : atan2(p.facingY || 0, p.facingX || 1);
      const d = max(c.away, best ? hypot(best.x - p.x, best.y - p.y) : 0);
      // 中心留在屏幕里，看得见整团在转
      const v = A.gs.cameras.main.worldView;
      s.x = max(v.x + 90, min(v.right - 90, p.x + cos(a) * d));
      s.y = max(v.y + 90, min(v.bottom - 90, p.y + sin(a) * d));
      s.R = c.R * p.stats.areaMul;
      s.hole = new BlackHole(A.source(), { core: 0.35, swirl: 1.3, sink: 0.55, spin: 0.8, boss: true, cover: true, lock: true, near: c.near, far: c.far });
      s.hits = new Map();
      const cb = A.gs.combat;
      cb.flash(s.x, s.y, s.R * 2.2, 0x7a3cff, 0.8, 300);
      cb.shockwave(s.x, s.y, s.R * 1.2, 0xb57aff);
      Sound.play('hole');
    },
    run(A, s, dt) {
      const c = A.act, left = c.life - s.t;
      const grow = min(1, s.t / 0.22) * min(1, left / 0.3 + 0.35);
      s.h = s.R * grow;
      s.hole.at(s.x, s.y, s.h, s.R).suck(dt, c.pull);
      Sound.hold('vortex', 1);
      for (const e of around(A, s.x, s.y, s.h)) {
        if (e.dead || s.t < (s.hits.get(e.serial) || 0)) continue;
        s.hits.set(e.serial, s.t + c.tick);
        A.hit(e, c.damage * s.hole.hurtK(e), s.x, s.y, 0, { small: true });
      }
      if (left > 0) return false;
      A.count += s.hits.size;
      A.gs.combat.shockwave(s.x, s.y, s.R * 0.5, 0xe0a0ff);
      Sound.play('implode');
      return true;
    },
    // 归寂（T-127）：开着时再按一次，当场坍缩；伤害按抓住几只算，有封顶。一个黑洞只能按一次
    can(A, s) { return !s.shut && s.t >= SEALS.void.from && s.t < A.act.life && A.sealed('void'); },
    again(A, s) {
      const c = SEALS.void, list = around(A, s.x, s.y, s.h || s.R).filter((e) => !e.dead), n = min(c.cap, list.length), cb = A.gs.combat;
      s.shut = true;
      s.caught = n;
      for (const e of list) A.hit(e, c.base + c.per * n, s.x, s.y, 0, {});
      cb.flash(s.x, s.y, s.R * 2.4, 0xc79bff, 0.9, 260);
      cb.shockwave(s.x, s.y, s.R * 1.25, 0xe0a0ff);
      s.t = A.act.life; // 下一帧收掉
    },
    // 和满级黑洞同一套画法，只是更大（systems/fx-ports.js condense）
    draw(P, A, s, ports) {
      P.rear().save().translate(s.x, s.y).rotate(-0.42);
      ports.condense(P, max(6, s.h || 0), s.t, A.q);
      P.restore();
    },
  },

  // ---- 火 · 火甲 ----
  armor: {
    start(A, s) {
      s.next = new Map();
      s.tick = 0;
      s.booms = 0;
      A.gs.combat.explosion(A.gs.player.x, A.gs.player.y, 70, 'fire');
      Sound.play('sear');
    },
    run(A, s) {
      const p = A.gs.player, c = A.act, cb = A.gs.combat;
      let n = 0;
      for (const e of around(A, p.x, p.y, p.radius + c.reach)) {
        if (e.dead || s.t < (s.next.get(e.serial) || 0)) continue;
        if (n >= c.max) break;
        n++;
        s.booms++;
        A.count++;
        stopDash(A, e, 'armor');
        const R = c.blast * p.stats.areaMul, x = e.x, y = e.y;
        cb.explosion(x, y, R, 'fire');
        for (const o of around(A, x, y, R, A.buf2)) {
          if (o.dead || s.t < (s.next.get(o.serial) || 0)) continue;
          s.next.set(o.serial, s.t + c.gap); // 每只 gap 秒最多炸一次，一堆怪不会叠着炸
          A.hit(o, c.damage, p.x, p.y, c.knock, {});
        }
        Sound.play('explode');
      }
      return s.t >= c.dur;
    },
    guard: (A, s, amount, kind) => (kind === 'contact' ? 0 : amount),
    draw(P, A, s) {
      const p = A.gs.player, q = A.q, t = s.t, f = cl(t * 6) * cl((A.act.dur - t) * 3);
      P.save().translate(p.x, p.y + 6);
      P.glow(0, 0, 105, '#ff5a14', 0.62 * f).glow(0, -8, 62, '#ffb23c', 0.5 * f);
      P.restore();
      // 火从脚下一圈往上烧，把人裹住：用喷火那套火焰序列帧竖起来，后面几道画在人背后，前面几道矮一点、半透明，看得见人
      const n = q > 0.5 ? 9 : 6;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU + 0.35, back = sin(a) < 0.25;
        const h = (back ? 118 + 26 * prand(j) : 62 + 14 * prand(j)) * (0.55 + 0.45 * f) * (1 + 0.07 * sin(t * 11 + j * 2));
        P.art.image('fire-stream', p.x + 30 * cos(a), p.y + 30 + 11 * sin(a), back ? DEPTH.player - 0.5 : DEPTH.player + 1.5, true, back ? 'armor-back' : 'armor-front')
          .setFrame((floor(t * 30) + j * 7) % 24).setOrigin(0, 0.5).setRotation(-PI / 2 + 0.3 * cos(a))
          .setDisplaySize(h, back ? 74 : 50).setAlpha((back ? 0.95 : 0.6) * f);
      }
    },
  },

  // ---- 水 · 大浪 ----
  wave: {
    start(A, s) {
      const p = A.gs.player, c = A.act;
      s.a = crowdSide(A, 560, 0.55);
      s.x = p.x;
      s.y = p.y;
      s.len = c.len * min(1.25, p.stats.areaMul);
      s.half = c.half * min(1.25, p.stats.areaMul);
      s.u = 0;
      s.seen = new Set();
      s.pound = [];
      Sound.play('whoosh');
      Sound.play('hole');
    },
    run(A, s, dt) {
      const c = A.act, ca = cos(s.a), sa = sin(s.a);
      const k = min(1, s.t / c.time);
      s.u = 1 - (1 - k) ** 1.25; // 先快后慢
      const front = s.len * s.u;
      if (k < 1) for (const e of around(A, s.x + ca * front * 0.5, s.y + sa * front * 0.5, front * 0.5 + s.half)) {
        if (e.dead || s.seen.has(e.serial)) continue;
        const dx = e.x - s.x, dy = e.y - s.y, along = dx * ca + dy * sa, side = Math.abs(dy * ca - dx * sa);
        if (along < -10 || along > front + e.radius || side > this.width(s, along) + e.radius) continue;
        s.seen.add(e.serial);
        A.count++;
        const big = heavy(e, c.heavy);
        // 从浪的后面推：推的方向就是浪走的方向，离主角越来越远
        A.hit(e, c.damage * (big ? c.poundMul : 1), e.x - ca * 60, e.y - sa * 60, big ? 0 : c.knock, {});
        if (big && !e.dead) s.pound.push({ e, serial: e.serial, n: c.pound, t: c.poundEvery });
      }
      for (let i = s.pound.length - 1; i >= 0; i--) {
        const b = s.pound[i];
        if (b.e.dead || b.e.serial !== b.serial) { s.pound.splice(i, 1); continue; }
        b.t -= dt;
        if (b.t > 0) continue;
        b.t += c.poundEvery;
        A.hit(b.e, c.damage * c.poundMul, b.e.x - ca * 60, b.e.y - sa * 60, 0, { small: true });
        A.gs.combat.burst(b.e.x, b.e.y - 8, HEX.waterCore, 7, 'ember', { speed: 230, life: 380, scale: 0.9, gravityY: 260 });
        A.gs.combat.flash(b.e.x, b.e.y, b.e.radius * 3.4, HEX.water, 0.6, 180);
        if (--b.n <= 0 || b.e.dead) s.pound.splice(i, 1);
      }
      return k >= 1 && !s.pound.length;
    },
    // 浪刚出来时窄一点，走着走着展开
    width: (s, along) => s.half * (0.42 + 0.58 * cl(along / (s.len * 0.45))),
    draw(P, A, s) {
      const k = s.t / A.act.time;
      if (k >= 1) return;
      const q = A.q, front = s.len * s.u, W = this.width(s, front), f = cl(k * 9) * cl((1 - k) * 3.2), t = s.t;
      P.save().translate(s.x, s.y).rotate(s.a);
      // 浪头是一条朝前鼓的弧，后面拖三道水
      const crest = (v, back) => { const y = (v * 2 - 1) * W; return [front - back - (y * y) / (W * 5.2) + 7 * sin(v * 17 + t * 13), y]; };
      P.ribbon((v) => crest(v, 46), 120, '#1a6fd0', 0.3 * f, 22);
      P.ribbon((v) => crest(v, 22), 58, '#2f9bf2', 0.6 * f, 22);
      P.ribbon((v) => crest(v, 6), 24, '#79dcff', 0.85 * f, 22);
      P.ribbon((v) => crest(v, 0), 8, '#f0ffff', f, 22);
      for (let j = 1; j <= 3; j++) P.ribbon((v) => crest(v, 60 + j * 44), 10, '#58c4ff', f * (0.5 - j * 0.12), 16);
      const n = q > 0.8 ? 34 : q > 0.5 ? 18 : 8;
      for (let j = 0; j < n; j++) {
        const [x, y] = crest(prand(j), -6), u = frac(t * 2.2 + prand(j + 5));
        P.ball(x + u * 34, y + (prand(j + 9) - 0.5) * 30, 2 + prand(j + 2) * 4, '#dcffff', f * (1 - u));
      }
      P.restore();
    },
  },

  // ---- 电 · 天雷 ----
  storm: {
    start(A, s) {
      s.next = 0;
      s.n = 0;
      s.hit = new Map(); // 每只挨了几道：先劈还没挨过的
    },
    run(A, s) {
      const c = A.act, p = A.gs.player, cb = A.gs.combat;
      while (s.next <= s.t && s.next < c.dur) {
        s.next += c.every;
        const list = onScreen(A);
        if (!list.length) continue;
        // 三道里一道给首领 / 精英，其余先劈挨得少的
        const big = list.filter((e) => e.boss || e.elite);
        let e = null;
        if (big.length && A.count % 3 === 0) e = big.find((o) => o.boss) || big[(rand() * big.length) | 0];
        else for (let k = 0; k < 6; k++) { const o = list[(rand() * list.length) | 0]; if (!e || (s.hit.get(o.serial) || 0) < (s.hit.get(e.serial) || 0)) e = o; }
        A.count++;
        const R = c.R * p.stats.areaMul, x = e.x, y = e.y;
        cb.bolt(x + (prand(A.count) - 0.5) * 80, y - 430, x, y, 0x950aff, 0xd27aff, 1.4, s.n++ % 4 ? 'arc' : 'thunder'); // 雷声每四道一声，别的紧跟着就不响（负责人嫌闪电音效多了像噪声）
        cb.flash(x, y, R * 2.1, 0xa64dff, 0.75, 200);
        cb.shockwave(x, y, R, 0xd27aff);
        for (const o of around(A, x, y, R)) {
          if (o.dead) continue;
          s.hit.set(o.serial, (s.hit.get(o.serial) || 0) + 1);
          A.hit(o, c.damage * (o === e ? 1.4 : 1), x, y, 0, { small: true, noTrait: true });
          if (o.dead || o.boss) continue;
          stopDash(A, o, 'storm');
          cb.status.stun(o, c.stun);
          if (A.sealed('thunder')) A.mark(o, SEALS.thunder.time); // 引雷针（T-127）
        }
      }
      return s.t >= c.dur;
    },
    draw(P, A, s) {
      const p = A.gs.player, f = cl(s.t * 5) * cl((A.act.dur - s.t) * 3);
      P.save().translate(p.x, p.y);
      P.glow(0, -4, 95, '#8a3dff', 0.4 * f);
      for (let j = 0; j < 4; j++) P.arc(0, 0, 40 + 8 * j, s.t * (6 - j) + j * 1.7, 1.1, 5, j % 2 ? '#e7cdff' : '#9a4dff', 0.8 * f, 0.55, 10);
      P.restore();
    },
  },

  // ---- 风 · 破阵：推怪在 actives.js updateGale，这里只管撞在一起的伤害 ----
  gale: {
    start(A, s) {
      s.fly = new Map(); // 推出去的怪：serial → { e, till }
      s.bumped = new Map();
      A.startGale(A.cfg);
    },
    pushed(A, s, e) { s.fly.set(e.serial, { e, till: s.t + A.act.bumpT }); },
    run(A, s) {
      const c = A.act;
      let left = 10; // 每帧最多算几对，怪堆里别炸满屏数字
      const crash = (e, from) => {
        if (e.dead || s.t < (s.bumped.get(e.serial) || 0)) return false;
        s.bumped.set(e.serial, s.t + c.bumpGap);
        A.hit(e, c.bump, from.x, from.y, 0, { small: true, noTrait: true });
        return true;
      };
      for (const [id, b] of s.fly) {
        const e = b.e;
        if (e.dead || e.serial !== id || s.t > b.till) { s.fly.delete(id); continue; }
        if (left <= 0) continue;
        const x = e.x, y = e.y;
        for (const o of around(A, x, y, e.radius + 6, A.buf2)) {
          if (o === e || o.dead) continue;
          const one = crash(o, e), two = crash(e, o);
          if (!one && !two) continue;
          A.count++;
          left--;
          A.gs.combat.flash((x + o.x) / 2, (y + o.y) / 2, 46, HEX.windCore, 0.7, 150);
          break;
        }
      }
      return A.galeT <= 0 && !s.fly.size;
    },
    draw() {},
  },

  // ---- 冰 · 寒潮：冻住在 actives.js castFrost，这里只管解冻时碎一下 ----
  frost: {
    start(A, s) {
      s.ice = A.castFrost(A.cfg).map((e) => ({ e, serial: e.serial }));
    },
    run(A, s) {
      const cb = A.gs.combat, p = A.gs.player, walk = A.sealed('ice');
      for (let i = s.ice.length - 1; i >= 0; i--) {
        const { e, serial } = s.ice[i];
        // 踏霜（T-127）：走过去撞碎冻住的普通怪；精英、首领不行
        if (walk && !e.dead && e.serial === serial && e.frozen > 0 && !e.elite && !e.boss && hypot(e.x - p.x, e.y - p.y) < p.radius + e.radius + SEALS.ice.reach) {
          s.ice.splice(i, 1);
          s.broke = (s.broke || 0) + 1;
          A.count++;
          cb.burst(e.x, e.y, HEX.iceCore, 10, 'shard', { speed: 320, life: 460, scale: 0.34 });
          cb.flash(e.x, e.y, e.radius * 4, HEX.ice, 0.7, 180);
          if (s.t > (s.snd || 0)) { s.snd = s.t + 0.12; Sound.play('icequake'); }
          for (let k = 0; k < 6 && !e.dead; k++) cb.damage(e, k < 5 ? e.hp + 0.01 : e.hp * 20, { small: true, fx: 'ice', src: skillLabel(A.source()) }); // 有抗性的多补几下，数字就是它剩下的血
          continue;
        }
        if (!e.dead && e.serial === serial && e.frozen > 0 && s.t < 6) continue;
        s.ice.splice(i, 1);
        if (e.dead || e.serial !== serial) continue;
        A.count++;
        cb.burst(e.x, e.y, HEX.iceCore, 7, 'shard', { speed: 260, life: 420, scale: 0.3 });
        cb.flash(e.x, e.y, e.radius * 3.4, HEX.ice, 0.6, 200);
        A.hit(e, A.act.thaw, e.x, e.y, 0, { small: true, noTrait: true, noReact: true });
        if (!s.rang) { s.rang = true; Sound.play('icequake'); }
      }
      return !s.ice.length;
    },
    draw() {},
  },

  // ---- 毒 · 毒泉 ----
  spring: {
    start(A, s) {
      const p = A.gs.player, c = A.act;
      s.x = p.x;
      s.y = p.y;
      s.R = c.R * p.stats.areaMul;
      s.next = 0;
      s.seen = new Set();
      A.gs.combat.shockwave(s.x, s.y, s.R, HEX.poison);
      Sound.play('hole');
    },
    run(A, s) {
      const c = A.act;
      if (s.t >= s.next && s.next < c.life) {
        s.next += c.tick;
        const T = A.poisonTrait();
        for (const e of around(A, s.x, s.y, s.R)) {
          if (e.dead) continue;
          A.hit(e, c.damage, s.x, s.y, 0, { small: true });
          if (e.dead || s.seen.has(e.serial)) continue;
          s.seen.add(e.serial);
          A.count++;
          for (let k = 1; k < c.stacks; k++) A.gs.combat.status.poisonStack(e, e.poisonPer || 0, T.time, T.maxStacks); // 第一次踩进来：一下子中毒好几层
        }
      }
      return s.t >= c.life;
    },
    draw(P, A, s) {
      const q = A.q, t = s.t, R = s.R * (1 - (1 - cl(t / 0.35)) ** 2), f = cl(t * 5) * cl((A.act.life - t) * 1.6);
      P.floor().save().translate(s.x, s.y);
      P.glow(0, 0, R * 1.15, '#5f9e12', 0.55 * f).glow(0, 0, R * 0.7, '#a6e02a', 0.35 * f);
      const edge = (j) => (u) => { const a = u * TAU * 0.24 + (j * TAU) / 5 + t * 0.12, d = R * (0.93 + 0.045 * sin(a * 7 + t * 2) + 0.03 * sin(a * 13 - t * 3)); return [d * cos(a), d * sin(a)]; };
      for (let j = 0; j < 5; j++) { P.ribbon(edge(j), 22, '#6fb515', 0.5 * f, 14); P.ribbon(edge(j), 6, '#d8ff62', 0.8 * f, 14); }
      const n = q > 0.8 ? 20 : q > 0.5 ? 12 : 6;
      for (let j = 0; j < n; j++) {
        const u = frac(t * (0.6 + 0.5 * prand(j)) + prand(j + 4)), a = j * 2.4, d = R * 0.88 * Math.sqrt(prand(j + 8));
        const r = (5 + 13 * prand(j + 2)) * sin(u * PI) ** 0.6;
        P.arc(d * cos(a), d * sin(a) - 18 * u, r, 0, 5.6, 2.4, '#d6ff5a', 0.75 * f, 1, 10);
        P.glow(d * cos(a), d * sin(a) - 18 * u, r * 2, '#a4e01e', 0.4 * f);
      }
      P.restore();
    },
  },

  // ---- 土 · 反震 ----
  bulwark: {
    start(A, s) {
      s.saved = 0;
      s.hits = 0;
      Sound.play('rock');
    },
    // 挨打：只吃 take 成，减掉的和吃进去的都攒着
    guard(A, s, amount) {
      if (s.done) return amount;
      s.saved += amount;
      s.hits++;
      s.shake = s.t;
      return amount * A.act.take;
    },
    run(A, s) {
      const c = A.act, p = A.gs.player;
      if (s.t < c.dur) return false;
      if (!s.done) {
        s.done = true;
        const R = c.R * p.stats.areaMul, cb = A.gs.combat;
        const extra = min(c.backMax, s.saved * c.back);
        s.power = extra / c.backMax;
        cb.shockwave(p.x, p.y, R, HEX.earth);
        cb.shockwave(p.x, p.y, R * 0.7, HEX.earthCore);
        cb.flash(p.x, p.y, R * 1.6, HEX.earth, 0.7, 260);
        cb.burst(p.x, p.y, HEX.earthCore, 18, 'shard', { speed: 420, life: 460, scale: 0.4 });
        for (const e of around(A, p.x, p.y, R)) {
          if (e.dead) continue;
          A.count++;
          A.hit(e, c.damage + extra, p.x, p.y, c.knock, {});
          if (!e.dead && !e.boss) cb.status.stun(e, c.stun);
        }
        Sound.play('quake');
        A.gs.cameras.main.shake(140, 0.005);
      }
      return s.t >= c.dur + 0.35;
    },
    // 六片岩甲绕身，攒得越多越亮（形状沿用土专精「磐心」）
    draw(P, A, s) {
      const p = A.gs.player, t = s.t, c = A.act;
      if (s.done) return;
      const h = cl(t * 6), power = cl((s.saved * c.back) / c.backMax), hit = cl(1 - (t - (s.shake ?? -9)) / 0.25);
      P.save().translate(p.x, p.y);
      P.glow(0, 6, 82 + 26 * power, '#ff9a24', (0.35 + 0.45 * power) * h);
      for (let j = 0; j < 6; j++) {
        P.save().rotate(t * 0.8 + (j * TAU) / 6).translate(60 + 26 * (1 - h) + 5 * hit, 0).scale(0.82, 0.82);
        P.add().glow(0, 0, 40, '#ff9511', (0.4 + 0.5 * power + 0.3 * hit) * h);
        P.normal().poly([[-13, -25], [2, -35], [16, 0], [4, 31], [-14, 22], [-7, -2]], '#6b4231', h);
        P.poly([[2, -35], [16, 0], [-8, -5]], '#d08c45', h);
        P.line(2, -35, 16, 0, 2, '#ffdd85', h).line(16, 0, 4, 31, 1.5, '#ffb347', h);
        P.restore();
      }
      P.add().arc(0, 0, 86, -PI / 2, TAU * power, 4, '#ffd27a', h, 1, 30); // 攒了多少
      P.restore();
    },
  },
};
export const DRAW_DEPTH = DEPTH.projectile + 1.9;
