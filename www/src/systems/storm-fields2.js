// 另外六种风暴的效果（V3.1 第 08 章「九种天气必须改变九种战术」）：焚世 / 洪流 / 飓境 / 地鸣 / 瘟疫 / 极昼。写法和 storm-fields.js 一样，数值 config/storm.js。
//   start(A, a)  a.fresh = 新刮的一场（续局时是 false，随机的东西由 load 换回来，不再掷一次）
//   kill(A, a, e) 风暴期间死了一只怪（storm.js 转过来）
/**
 * @module M06
 * @feature ES-STORM-06
 * @owner Claude（主要开发者，直接推 main；设计 V3.1 第 08 章）
 * @status REVIEW
 * @contract 元素职责不变：只有暗会吸，光一束只打一只、不穿透，土不挡子弹，冰以外的不减速子弹；
 *           焚世：爆燃每秒最多 booms 次、炸死的不再炸；洪流：浪从主角往外走，只往外推，水洼一浪只连一次、最多 most 只；
 *           飓境：横风绝不把怪或子弹往主角身上吹，首领和冲刺中的不动，带过去的状态算传播产物；地鸣：首领伤害减半、不晕；
 *           瘟疫：毒源最多 most 处、一只怪同时只吃一处；极昼：首领的弱点加成减半，结束立刻没了；结束后都没有残余
 * @depends M06/storm-fields, M04/combat.bared, M04/status, M05/behaviors, M05/enemy-manager
 * @verify tools/test/check-storm-six.mjs
 * @evidence pending
 * @completed pending
 */
import { TRAITS } from '../config/elements.js';
import { HEX } from '../config/palette.js';
import { rand } from '../core/rng.js';
import { Sound } from './sound.js';
import { seen, near, worth } from './storm-fields.js';

const { hypot, cos, sin, atan2, min, floor, PI } = Math;
const TAU = PI * 2;
const mod = (n, m) => ((n % m) + m) % m;

// 挂状态时记在风暴头上（战报、充能都不算给技能）
const asStorm = (A, a, fn) => {
  const cb = A.gs.combat, prev = cb.hitSrc;
  cb.hitSrc = a.src.actName;
  fn(cb.status);
  cb.hitSrc = prev;
};

// 怪扎堆的 n 处，彼此至少隔 gap：[{ x, y, v 几只 }]
const crowds = (A, n, R, gap) => {
  const top = seen(A).map((e) => ({ x: e.x, y: e.y, v: near(A, e.x, e.y, R).length })).sort((p, q) => q.v - p.v), out = [];
  for (const o of top) {
    if (out.length >= n) break;
    if (out.every((q) => hypot(q.x - o.x, q.y - o.y) >= gap)) out.push(o);
  }
  return out;
};

// 从主角看出去最该管的方向（16 个方向，weigh(e) = 这只算几分），没有怪就是面朝的方向。skip = 不要这个方向（第二道用）
const busy = (A, weigh, skip = -1) => {
  const p = A.gs.player, n = new Array(16).fill(0);
  for (const e of seen(A)) n[mod(Math.round((atan2(e.y - p.y, e.x - p.x) / TAU) * 16), 16)] += weigh(e);
  let k = -1;
  for (let i = 0; i < 16; i++) if (n[i] > 0 && i !== skip && (k < 0 || n[i] > n[k])) k = i;
  return k < 0 ? { k, a: atan2(p.facingY || 0, p.facingX || 1) } : { k, a: (k / 16) * TAU };
};

export const FIELDS2 = {
  // ---- 焚世：战场切成一道道，亮着的几道在烧，隔两秒换一批 ----
  fire: {
    start(A, a) {
      const s = a.s, c = a.cfg;
      if (a.fresh) {
        s.ang = rand() * PI;
        s.phase = 0;
        // 定火（变体）：不换地方，主角脚下那道空着。怪都往主角身边挤，脚下要是烧着，站着不动就全烧光了
        if (c.stay) s.phase = this.lane(a, A.gs.player.x, A.gs.player.y); // 这时 phase 记的是脚下那道
      }
      s.turn = c.every;
      s.hot = c.warn;   // 从这一刻起才烧（先亮给人看）
      s.next = c.warn;
      s.left = c.booms; // 还能炸几次，一秒回满
      s.queue = [];
      Sound.play('sear');
    },
    lane: (a, x, y) => floor((x * cos(a.s.ang) + y * sin(a.s.ang)) / a.cfg.w),
    lit(a, k) {
      const n = a.cfg.lit[a.lv], L = a.cfg.lanes;
      if (!a.cfg.stay) return mod(k + a.s.phase * 2, L) < n;
      const d = mod(k - a.s.phase, L); // 定火：脚下那道的左右两道烧着，八点那一档再多一道
      return d === 1 || d === L - 1 || (n > 2 && d === 2);
    },
    run(A, a, dt) {
      const s = a.s, c = a.cfg, cb = A.gs.combat;
      s.left = min(c.booms, s.left + c.booms * dt);
      if (s.t >= s.turn) { s.phase++; s.turn += c.every; s.hot = s.t + c.warn; Sound.play('whoosh'); }
      if (s.queue.length) {
        const q = s.queue;
        s.queue = [];
        s.booming = true; // 炸死的不再炸
        for (const { x, y } of q) {
          cb.explosion(x, y, c.boomR, 'fire');
          for (const o of near(A, x, y, c.boomR).slice()) if (!o.dead) a.src.hit(o, c.boom, x, y, 90, { blast: true, noReact: true });
        }
        s.booming = false;
        Sound.play('explode');
      }
      if (s.t < s.next) return;
      s.next += c.tick;
      if (s.t < s.hot) return;
      for (const e of seen(A, 40)) {
        if (e.dead || !this.lit(a, this.lane(a, e.x, e.y))) continue;
        asStorm(A, a, (st) => st.burn(e, c.burn, c.burnT));
        // 定火的火道不攒爆燃：怪一直站在里面，几秒就满，一群互相炸，伤害会到原来的四倍（balance：check-storm-six 变体）
        const cd = c.stay && e.buCd ? e.buCd.fire : -1;
        if (cd >= 0) e.buCd.fire = Math.max(cd, 1e-6);
        a.src.hit(e, c.damage, e.x, e.y, 0, { small: true });
        if (cd >= 0) e.buCd.fire = cd;
      }
    },
    kill(A, a, e) {
      const s = a.s;
      if (s.booming || !(e.burnTime > 0) || s.left < 1) return;
      s.left--;
      s.boomed = (s.boomed || 0) + 1;
      s.queue.push({ x: e.x, y: e.y });
    },
    end() {},
    save: (a) => ({ ang: a.s.ang, phase: a.s.phase }),
    load(a, s) { a.s.ang = s.ang; a.s.phase = s.phase; },
  },

  // ---- 洪流：怪堆底下积水，一道浪从主角往外推过去；浪碰到水洼，所有水洼里的怪一起挨 ----
  water: {
    start(A, a) { Object.assign(a.s, { pools: [], next: 0.2, waveAt: 0, wave: null, soak: 0 }); },
    run(A, a, dt) {
      const s = a.s, c = a.cfg, p = A.gs.player;
      if (s.t >= s.next) {
        s.next += c.every;
        s.waveAt = s.t + c.lead;
        s.pools = crowds(A, c.pools[a.lv], c.R, c.R * 1.8).map(({ x, y }) => ({ x, y, at: s.t }));
        for (let k = 0; s.pools.length < c.pools[a.lv] && k < 12; k++) { // 怪不够多：剩下的随便放在主角周围
          const w = rand() * TAU, d = 170 + rand() * 170, x = p.x + cos(w) * d, y = p.y + sin(w) * d;
          if (s.pools.every((o) => hypot(o.x - x, o.y - y) >= c.R * 1.8)) s.pools.push({ x, y, at: s.t });
        }
      }
      if (s.t >= s.soak) { // 站在水里的一直是湿的
        s.soak = s.t + 0.3;
        asStorm(A, a, (st) => { for (const o of s.pools) for (const e of near(A, o.x, o.y, c.R)) st.wet(e, c.wet); });
      }
      if (s.waveAt && s.t >= s.waveAt) {
        s.waveAt = 0;
        const o = s.pools[0], d = o ? hypot(o.x - p.x, o.y - p.y) : 0;
        s.wave = { x: p.x, y: p.y, a: d > 40 ? atan2(o.y - p.y, o.x - p.x) : busy(A, () => 1).a, d: 0, at: s.t, hit: new Set(), linked: false };
        Sound.play('whoosh');
      }
      const w = s.wave;
      if (!w) return;
      const ux = cos(w.a), uy = sin(w.a);
      w.d += c.speed * dt;
      for (const e of seen(A, 60)) {
        const on = (e.x - w.x) * ux + (e.y - w.y) * uy;
        if (on <= 0 || on > w.d || w.hit.has(e.serial)) continue; // 只扫主角前面这一半，身后的不会被推过来
        w.hit.add(e.serial);
        asStorm(A, a, (st) => st.wet(e, c.wet));
        a.src.hit(e, c.damage, e.x - ux * 50, e.y - uy * 50, c.push, {});
      }
      // 浪头推到前面的水洼才连上（身后的水洼不算碰到；脚下那一处算）
      if (!w.linked && s.pools.some((o) => { const d = (o.x - w.x) * ux + (o.y - w.y) * uy; return d > -45 && d <= w.d; })) this.link(A, a, w);
      if (w.d > 950) s.wave = null;
    },
    link(A, a, w) {
      const s = a.s, c = a.cfg, done = new Set();
      w.linked = true;
      s.linkAt = s.t;
      for (const o of s.pools) {
        for (const e of near(A, o.x, o.y, c.R).slice()) {
          if (done.size >= c.most) break;
          if (e.dead || done.has(e.serial)) continue;
          done.add(e.serial);
          a.src.hit(e, c.damage * c.share, o.x, o.y, 0, { small: true, noReact: true });
        }
        A.gs.combat.flash(o.x, o.y, c.R * 1.8, HEX.water, 0.5, 260);
      }
      s.linked = done.size;
    },
    end() {},
    save: (a, p) => ({ pools: a.s.pools.map((o) => [Math.round(o.x - p.x), Math.round(o.y - p.y)]) }),
    load(a, s, p) {
      a.s.pools = s.pools.map(([x, y]) => ({ x: p.x + x, y: p.y + y, at: 0 }));
      a.s.waveAt = a.cfg.lead;
      a.s.next = a.cfg.every;
    },
  },

  // ---- 飓境：横风一直往怪多的那一边吹，怪和敌方子弹都偏；顺风把身上的状态带给后面的怪 ----
  wind: {
    start(A, a) {
      const s = a.s, p = A.gs.player;
      if (a.fresh) {
        const n = seen(A).reduce((v, e) => v + Math.sign(e.x - p.x) * (worth(e) ? 6 : 1), 0);
        s.dir = Math.sign(n) || (rand() < 0.5 ? -1 : 1);
      }
      s.next = 0.3;
      s.carryAt = 0.6;
      s.links = []; // 刚带过去的 { x1, y1, x2, y2, at }，画面用
      s.carried = 0;
      Sound.play('whoosh');
    },
    // 顺风挪一点。朝着主角的那部分去掉：上风口的怪只会往旁边让，不会被吹到脸上
    blow(A, a, o, d) {
      const p = A.gs.player, dx = p.x - o.x, dy = p.y - o.y, L = hypot(dx, dy) || 1, to = (a.s.dir * dx) / L;
      let x = a.s.dir, y = 0;
      if (to > 0) { x -= (dx / L) * to; y -= (dy / L) * to; }
      o.x += x * d;
      o.y += y * d;
    },
    run(A, a, dt) {
      const s = a.s, c = a.cfg, gs = A.gs, k = min(1, s.t / 0.6) * min(1, a.left / 0.5);
      for (const e of seen(A, 160)) if (!e.boss && !e.dashing && !e.pin) this.blow(A, a, e, c.drift[a.lv] * k * min(1, e.ccMul ?? 1) * dt);
      for (const list of [gs.behaviors.shots, gs.bosses.shots]) for (const q of list || []) if (q.life > 0) this.blow(A, a, q, c.shot * k * dt);
      s.links = s.links.filter((l) => s.t - l.at < 0.5);
      if (s.t >= s.carryAt) { s.carryAt += c.carry; this.carry(A, a); }
      if (s.t < s.next) return;
      s.next += c.tick;
      for (const e of seen(A)) if (!e.dead) a.src.hit(e, c.damage, e.x - s.dir * 40, e.y, 0, { small: true, noReact: true });
    },
    carry(A, a) {
      const s = a.s, c = a.cfg, st = A.gs.combat.status, kinds = [];
      const has = { burn: (o) => o.burnTime > 0, poison: (o) => o.poison > 0, wet: (o) => o.wet > 0, chill: (o) => o.chill > 0 || o.frozen > 0 || o.windChillT > 0 };
      let n = 0;
      for (const e of seen(A)) {
        if (n >= c.carries[a.lv]) break;
        if (e.dead || !st.nativeKinds(e, kinds).length) continue;
        const kind = kinds[(n + s.carried) % kinds.length];
        let to = null, low = 1e9;
        for (const o of near(A, e.x + (s.dir * c.reach) / 2, e.y, c.reach / 2 + 30)) {
          const d = (o.x - e.x) * s.dir;
          if (o === e || o.dead || d <= 0 || d >= low || has[kind](o)) continue;
          low = d;
          to = o;
        }
        if (!to) continue;
        n++;
        st.carryTo(to, {
          kind, time: c.keep, layers: min(3, e.burnStacks || 1),
          per: kind === 'burn' ? e.burnPer : e.poisonPer,
          src: kind === 'burn' ? e.burnSrc : kind === 'poison' ? e.poisonSrc : a.src.actName,
        });
        s.links.push({ x1: e.x, y1: e.y, x2: to.x, y2: to.y, at: s.t, kind });
      }
      s.carried += n;
    },
    end() {},
    save: (a) => ({ dir: a.s.dir }),
    load(a, s) { a.s.dir = s.dir; },
  },

  // ---- 地鸣：岩脊从脚下一段段往外冒，先找正在冲、正在蓄力的方向 ----
  earth: {
    start(A, a) { a.s.next = 0.3; a.s.ridges = []; }, // { x, y, a, at, n 冒了几段 }
    run(A, a) {
      const s = a.s, c = a.cfg, p = A.gs.player;
      if (s.t >= s.next) {
        s.next += c.every;
        const weigh = (e) => (e.dashing || (e.bState === 1 && e.def.behavior && e.def.behavior.type === 'charger') ? 10 : worth(e) ? 5 : 1);
        for (let i = 0, skip = -1; i < c.ridges[a.lv]; i++) {
          const { k, a: w } = busy(A, weigh, skip);
          skip = k;
          s.ridges.push({ x: p.x, y: p.y, a: i && k < 0 ? w + PI : w, at: s.t, n: 0 });
        }
      }
      for (const r of s.ridges) while (r.n < c.seg[a.lv] && s.t >= r.at + c.warn + r.n * c.gap) this.rise(A, a, r, r.n++);
      s.ridges = s.ridges.filter((r) => s.t - r.at < 2.6);
    },
    rise(A, a, r, n) {
      const c = a.cfg, d = 60 + n * c.step, x = r.x + cos(r.a) * d, y = r.y + sin(r.a) * d;
      for (const e of near(A, x, y, c.R).slice()) {
        if (e.dead) continue;
        a.src.hit(e, c.damage * (e.boss ? c.boss : 1), x, y, 0, {}); // 土打中就打断蓄力 / 冲刺（combat.hit）
        if (!e.dead && !e.boss) asStorm(A, a, (st) => st.stun(e, c.stun));
      }
      if (n % 2 === 0) Sound.play('quake');
    },
    end() {},
  },

  // ---- 瘟疫：开头在怪堆里放两处毒源，之后怪死在哪就在哪留一处 ----
  poison: {
    start(A, a) {
      const c = a.cfg, s = a.s;
      s.next = 0.2;
      s.pools = a.fresh ? crowds(A, c.seeds, c.R, c.apart * 2).map(({ x, y }) => ({ x, y, life: c.life, at: 0 })) : [];
      s.spread = 0;
    },
    kill(A, a, e) {
      const s = a.s, c = a.cfg, by = s.pools.find((o) => hypot(o.x - e.x, o.y - e.y) < c.apart);
      if (by) by.life = c.life; // 边上已经有一处：续上，不叠
      else if (s.pools.length < c.most[a.lv]) { s.pools.push({ x: e.x, y: e.y, life: c.life, at: s.t }); s.spread++; }
    },
    run(A, a, dt) {
      const s = a.s, c = a.cfg;
      for (const o of s.pools) o.life -= dt;
      s.pools = s.pools.filter((o) => o.life > 0);
      if (s.t < s.next) return;
      s.next += c.tick;
      const done = new Set();
      for (const o of s.pools.slice()) for (const e of near(A, o.x, o.y, c.R).slice()) {
        if (e.dead || done.has(e.serial)) continue;
        done.add(e.serial);
        asStorm(A, a, (st) => st.poisonStack(e, c.dps, c.keep, min(c.stacks, TRAITS.poison.maxStacks)));
        a.src.hit(e, c.damage, o.x, o.y, 0, { small: true });
      }
    },
    end() {},
    save: (a, p) => ({ pools: a.s.pools.map((o) => [Math.round(o.x - p.x), Math.round(o.y - p.y), o.life]) }),
    load(a, s, p) { a.s.pools = s.pools.map(([x, y, life]) => ({ x: p.x + x, y: p.y + y, life, at: 0 })); },
  },

  // ---- 极昼：三束光各盯一只最难打的，越照越疼；被照着的弱点露出来，别的伤害也更高 ----
  light: {
    start(A, a) {
      a.s.beams = Array.from({ length: a.cfg.n }, (_, i) => ({ e: null, serial: 0, hold: 0, wait: i * 0.15, x: 0, y: 0 }));
      a.s.next = 0;
      A.gs.combat.bared = new Map();
      Sound.play('arc');
    },
    threat: (e) => (e.boss ? 1e9 : 0) + (e.elite ? 1e7 : 0) + e.hp,
    run(A, a, dt) {
      const s = a.s, c = a.cfg, bare = A.gs.combat.bared, list = seen(A), on = new Set(list);
      for (const b of s.beams) {
        if (b.e && (b.e.dead || b.e.serial !== b.serial || !on.has(b.e))) { b.e = null; b.wait = c.hop; b.hold = 0; }
        if (b.e) b.hold += dt;
      }
      bare.clear();
      for (const b of s.beams) {
        if (!b.e && (b.wait -= dt) <= 0) {
          let best = null;
          for (const e of list) if (!s.beams.some((o) => o.e === e) && (!best || this.threat(e) > this.threat(best))) best = e;
          if (best) { b.e = best; b.serial = best.serial; b.hold = 0; }
        }
        if (!b.e) continue;
        b.x = b.e.x;
        b.y = b.e.y;
        bare.set(b.serial, 1 + c.bare[a.lv] * (b.e.boss ? c.boss : 1));
      }
      if (s.t < s.next) return;
      s.next += c.tick;
      for (const b of s.beams) if (b.e && !b.e.dead) a.src.hit(b.e, c.damage * (1 + (c.ramp - 1) * min(1, b.hold / c.rampT)), b.x, b.y - 10, 0, { small: true });
    },
    end(A) { A.gs.combat.bared = null; },
  },
};
