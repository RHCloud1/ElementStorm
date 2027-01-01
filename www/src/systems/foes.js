// 九系猎场：跳露虫（蹦着走折线）、角锤犀（锁线直冲，被土截停就卡角）、剪翼鳐（高飞 → 俯冲 → 落地）；
//   第二批 霜绒（三列，前排的壳替后面挡）、炭炉兽（蓄热喷火星，水浇灭）、棘针射手（画线、错开射三针）。数在 config/foes.js 和 enemies.js。
/**
 * @module M05
 * @feature ES-FOE-01
 * @owner Claude（主要开发者；规则 Codex ENEMY-FAMILIES.md）
 * @status REVIEW
 * @contract 只在打开试验 foes 的主线里刷，这一批的血量从平常刷怪里扣；没有这三种怪时不听事件、不画；高飞时不撞人、不堵路、贴地的技能打不到，落地前一定画出落点；
 *           卡角、趴地时碰到不伤人；控制会让它掉下来；每只怪的状态都在生成时清零（对象池）
 * @depends config/foes.js, M05/behaviors（charger、endDash）, M05/enemy-manager（room、kbResist）, M05/spawner, M13/events hit
 * @verify tools/test/check-foes.mjs
 * @evidence pending
 * @completed pending
 */
import { FOES, SKY, RIDGE, STUCK_MUL, SHELL, DOUSE } from '../config/foes.js';
import { ENEMIES, enemyHpMul, enemyDmgMul, SPAWN } from '../config/enemies.js';
import { DEPTH, GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { rand } from '../core/rng.js';
import { Trials } from './trials.js';

const HALF_W = GAME_WIDTH / 2 + 16, HALF_H = GAME_HEIGHT / 2 + 16;

const held = (e) => e.frozen > 0 || e.stun > 0 || e.airborne > 0;
const between = ([a, b]) => a + rand() * (b - a);

// 生成时清零（behaviors.init 调用）
export function foeInit(e) {
  e.alt = 0;       // 离地多高 0～1
  e.high = false;  // 高飞：贴地的技能打不到
  e.openUp = 1;    // 卡角时受伤倍数（combat.damage）
  e.lane = 0;      // 跳露虫：走自己那一路，离主角连线多远
  e.leg = 0;
  e.windN = 0;
  e.windAt = -99;
  e.fellAt = -99;
  e.pose = null;
  e.shell = 0;     // 霜绒前排的壳还剩多少
  e.lead = null;   // 霜绒后排：替自己挡着的那只（连编号一起记，对象池会换怪）
  e.leadNo = 0;
  e.heat = 0;      // 炭炉兽烧到几成
  e.cold = 0;      // 炭炉兽被浇灭还剩几秒
  e.shotN = 0;     // 棘针射手这一轮射到第几根
  const t = e.def.behavior && e.def.behavior.type;
  if (t === 'hopper') e.bT = rand() * 0.3;
  if (t === 'swooper') { e.alt = 1; e.high = true; e.harmlessT = 0.1; e.bT = 1.2 + rand() * 1.2; }
}

export const FOE_MOVES = {
  // 蹲一下、蹦一下；三下折线后换一边
  hopper(B, e, b, dt, dx, dy, d, cc, mv) {
    if (cc) { mv.s = 0; return; }
    e.bT -= dt;
    if (e.bState === 1) {
      mv.x = e.bX;
      mv.y = e.bY;
      mv.s = b.leap;
      if (e.bT <= 0) { e.bState = 0; e.bT = b.rest * (0.85 + rand() * 0.3); }
      return;
    }
    mv.s = 0;
    if (e.bT > 0 || B.hush > 0) return;
    e.leg++;
    if (e.leg % b.legs === 0) e.bSide = -e.bSide;
    const near = Math.min(1, d / 260), off = b.bend * (e.leg % 2 ? 1 : -1) * e.bSide * Math.max(0.25, near);
    const a = Math.atan2(dy + (dx / d) * e.lane * near, dx - (dy / d) * e.lane * near) + off; // 离得远时各走各的路，贴近了再合上来
    e.bX = Math.cos(a);
    e.bY = Math.sin(a);
    e.bState = 1;
    e.bT = b.hop;
    B.stats.hops = (B.stats.hops || 0) + 1;
  },

  // 霜绒：一直往前压，但转弯慢（绕到侧面就没有壳挡着）
  column(B, e, b, dt, dx, dy, d, cc, mv) {
    const to = Math.atan2(dy, dx);
    if (e.bState === 0) { e.bState = 1; e.bX = to; }
    if (!cc) { const off = Math.atan2(Math.sin(to - e.bX), Math.cos(to - e.bX)), most = b.turn * dt; e.bX += Math.max(-most, Math.min(most, off)); }
    mv.x = Math.cos(e.bX);
    mv.y = Math.sin(e.bX);
  },

  // 炭炉兽：0 边走边烧 → 1 停住，方向定死 → 喷一扇 → 3 歇着
  stove(B, e, b, dt, dx, dy, d, cc, mv) {
    if (e.cold > 0) { e.cold -= dt; e.heat = 0; if (e.bState === 1) e.bState = 0; return; }
    if (cc) return;
    if (e.bState === 0) {
      e.heat = Math.min(1, e.heat + dt / b.heat);
      if (e.heat >= 1 && d < b.range && !(B.hush > 0)) { e.bState = 1; e.bT = b.windup; e.bX = dx / d; e.bY = dy / d; }
      return;
    }
    mv.s = 0;
    e.bT -= dt;
    if (e.bState === 1) {
      B._tele.push(e);
      if (e.bT > 0) return;
      B.shoot(e, b, e.bX, e.bY);
      B.stats.vents = (B.stats.vents || 0) + 1;
      e.heat = 0;
      e.bState = 3;
      e.bT = b.rest;
    } else if (e.bT <= 0) e.bState = 0;
  },

  // 棘针射手：0 找位置 → 1 画线，方向定死 → 2 一根一根射（一根偏左、一根偏右、最后一根正中）
  needler(B, e, b, dt, dx, dy, d, cc, mv) {
    if (e.bState === 0) {
      if (d > b.keep + 40) mv.s = 1;
      else if (d < b.keep - 40) mv.s = -0.8;
      else { mv.x = (-dy / d) * e.bSide; mv.y = (dx / d) * e.bSide; mv.s = 0.45; }
      if (cc || B.hush > 0) return;
      e.bT -= dt;
      if (e.bT <= 0 && d < b.range) { e.bState = 1; e.bT = b.windup; e.bX = dx / d; e.bY = dy / d; e.shotN = 0; }
      return;
    }
    mv.s = 0;
    B._tele.push(e);
    if (cc) return; // 冻住、震晕：停着，松开以后接着射
    e.bT -= dt;
    if (e.bT > 0) return;
    e.bState = 2;
    const a = b.needles[e.shotN++], c = Math.cos(a), s = Math.sin(a);
    B.shoot(e, b, e.bX * c - e.bY * s, e.bX * s + e.bY * c);
    e.bT = b.gap;
    if (e.shotN < b.needles.length) return;
    e.bState = 0;
    e.bT = b.every * (0.85 + rand() * 0.3);
    if (rand() < 0.4) e.bSide = -e.bSide;
  },

  // 0 在天上绕 → 1 收翅、落点画出来 → 2 扑下来 → 3 趴在地上 → 0；4 = 被风吹得掉下来
  swooper(B, e, b, dt, dx, dy, d, cc, mv) {
    if (cc) { // 冻住、震晕、卷起来：掉到地上，松开以后还要趴一会儿
      e.alt = Math.max(0, e.alt - dt / 0.18);
      if (e.bState < 3) { e.bState = 3; e.bT = b.down; }
      mv.s = 0;
      return;
    }
    e.bT -= dt;
    switch (e.bState) {
      case 1:
        mv.s = 0;
        B._tele.push(e);
        if (e.bT <= 0) { e.bState = 2; e.bT = b.glide; B.stats.swoops = (B.stats.swoops || 0) + 1; }
        break;
      case 2: {
        const tx = e.bX - e.x, ty = e.bY - e.y, r = Math.hypot(tx, ty) || 1, left = Math.max(dt, e.bT);
        mv.x = tx / r;
        mv.y = ty / r;
        mv.s = Math.min(b.fastest, r / left) / e.speed;
        e.alt = Math.min(e.alt, Math.max(0, e.bT / b.glide));
        B._tele.push(e);
        if (e.bT <= 0) { e.alt = 0; e.bState = 3; e.bT = b.down; B.dust(e, 6); }
        break;
      }
      case 3:
      case 4:
        mv.s = 0;
        e.alt = Math.max(0, e.alt - dt / 0.18);
        if (e.bT <= 0) { e.bState = 0; e.bT = b.every * (0.85 + rand() * 0.3); }
        break;
      default:
        e.alt = Math.min(1, e.alt + dt / b.rise);
        if (d > b.keep + 40) mv.s = 1;
        else if (d < b.keep - 40) mv.s = -0.8;
        else { mv.x = (-dy / d) * e.bSide; mv.y = (dx / d) * e.bSide; mv.s = 0.7; }
        if (e.bT <= 0 && e.alt >= 1 && d < b.range && !(B.hush > 0)) {
          e.bState = 1;
          e.bT = b.windup;
          e.bX = B.player.x; // 落点这时候就定死，走开就躲得掉
          e.bY = B.player.y;
        }
    }
  },
};

// 俯冲的落点（behaviors.update 画预警时调用）
export function drawLanding(g, e, b) {
  const k = e.bState === 1 ? 1 - Math.max(0, e.bT) / b.windup : 1, r = e.radius * 1.5;
  g.fillStyle(HEX.hp, 0.08 + 0.14 * k).fillCircle(e.bX, e.bY, r);
  g.lineStyle(2, HEX.hp, 0.5 + 0.4 * k).strokeCircle(e.bX, e.bY, r);
  if (k < 1) g.strokeCircle(e.bX, e.bY, r * (2.2 - 1.2 * k));
}

// 炭炉兽要喷的那一扇、棘针射手要射的线（behaviors.update 画预警时调用）
export function drawAim(g, e, b) {
  const a = Math.atan2(e.bY, e.bX);
  if (b.type === 'stove') {
    const k = 1 - Math.max(0, e.bT) / b.windup, half = b.spread / 2 + 0.06, r = 300;
    g.fillStyle(HEX.fire, 0.06 + 0.14 * k).slice(e.x, e.y, r, a - half, a + half).fillPath();
    g.lineStyle(2, HEX.fireCore, 0.35 + 0.45 * k).slice(e.x, e.y, r * k, a - half, a + half).strokePath();
    return;
  }
  const k = e.bState === 1 ? 1 - Math.max(0, e.bT) / b.windup : 1;
  for (let i = e.shotN; i < b.needles.length; i++) {
    const t = a + b.needles[i], x = Math.cos(t), y = Math.sin(t);
    g.lineStyle(2, HEX.hp, 0.25 + 0.5 * k).lineBetween(e.x + x * e.radius, e.y + y * e.radius, e.x + x * (90 + 330 * k), e.y + y * (90 + 330 * k));
  }
}

export class Foes {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'foes');
    this.t = -1;          // 下一批第几秒来（第一帧按这一局的时间算，续局接着轮）
    this.later = [];      // 晚一点到的那一路 [还差几秒, 做什么]
    this.told = new Set();
    this.ridgeT = 0;      // 地脊还要几秒
    this.stats = { groups: [], falls: 0, ridges: 0, melts: 0, cracks: 0, douses: 0 };
    this.g = null;
    gs.behaviors.onFoe = () => this.wake(); // 第一只这样的怪出来时才开始听、开始画
  }

  wake() {
    const { gs } = this;
    gs.behaviors.onFoe = null;
    this.g = gs.add.graphics().setDepth(DEPTH.shadow);
    gs.combat.bus.on('hit', (ev) => this.hit(ev));
  }

  // 风打中天上的：推得更远，连着两下就掉下来
  hit({ e, amount, weapon: w }) {
    const type = e.def.behavior && e.def.behavior.type;
    if (e.boss) return;
    if (type === 'column') { if (e.shell > 0 && e.openUp < 1) this.chip(e, amount * (w && w.hasElement && w.hasElement('fire') ? SHELL.fire : 1)); return; }
    if (type === 'stove') { if (w && w.hasElement && w.hasElement('water')) this.douse(e); return; }
    if (type !== 'swooper') return;
    const wind = w && w.hasElement && w.hasElement('wind'), base = e.elite ? Math.max(0.5, e.def.knockbackResist) : e.def.knockbackResist;
    e.kbResist = e.high && wind ? 1 - (1 - base) * SKY.push : base;
    if (!e.high || !wind) return;
    const t = this.gs.run.time;
    if (t - e.fellAt < SKY.again) return;
    e.windN = t - e.windAt > SKY.window ? 1 : e.windN + 1;
    e.windAt = t;
    if (e.windN < SKY.hits) return;
    e.windN = 0;
    e.fellAt = t;
    e.bState = 4;
    e.bT = e.def.behavior.stall;
    this.stats.falls++;
    this.gs.combat.showReaction(e, { name: '失速', css: '#9df5dc' });
  }

  // 霜绒排队：没有前面那只 = 排头，带壳
  line(e, front) {
    if (front) { e.lead = front; e.leadNo = front.serial; } else e.shell = e.maxHp * SHELL.hp;
  }

  // 霜壳掉多少；火打的、烧着的算烤化：一滩水把旁边的霜绒打湿
  chip(e, n, melt = false) {
    e.shell -= n;
    if (e.shell > 0) return;
    e.shell = 0;
    const { combat, enemies } = this.gs, hot = melt || e.burnTime > 0;
    this.stats[hot ? 'melts' : 'cracks']++;
    combat.showReaction(e, hot ? { name: '融壳', css: '#ffb48a' } : { name: '碎壳', css: '#c8ecff' });
    combat.burst(e.x, e.y, HEX.ice, 6, 'shard', { speed: 130, life: 300, scale: 0.22 });
    if (!hot) return;
    for (const o of enemies.grid.queryCircle(e.x, e.y, SHELL.near, this._near || (this._near = []))) if (!o.dead && o.def === e.def) combat.status.wet(o, SHELL.wet);
  }

  // 水浇灭炭炉兽：热气清掉，正要喷的也停；凉着的时候身子轻，后面的浪推得远
  douse(e) {
    const fresh = !(e.cold > 0);
    if (fresh && e.bState !== 3) { this.stats.douses++; this.gs.combat.showReaction(e, { name: '熄火', css: '#a8e4ff' }); this.gs.combat.burst(e.x, e.y - 8, 0xd8f0ff, 7, 'ember', { speed: 70, life: 520, scale: 1 }); }
    if (e.bState === 3) return; // 刚喷完正歇着：本来就没火，不提前放它走
    e.cold = DOUSE.cold * (e.elite ? 0.5 : 1);
    e.heat = 0;
    e.bState = 0;
  }

  // 带着土：角锤犀冲到跟前顶起一排地刺，角卡进去。两只一前一后来只拦得住一只，另一只还得躲
  ridge(e) {
    const { gs } = this, p = gs.player, dx = p.x - e.x, dy = p.y - e.y;
    if (!p.alive || dx * dx + dy * dy > RIDGE.r ** 2 || e.bX * dx + e.bY * dy <= 0) return; // 已经冲过去的不管
    const w = [...gs.weapons.owned.values()].find((x) => x.hasElement && x.hasElement('earth'));
    if (!w) return;
    this.ridgeT = RIDGE.cd;
    this.stats.ridges++;
    gs.behaviors.endDash(e, 'earth');
    if (!w.spawnSpike) return; // 别的土融合没有地刺贴图可借，只扬尘
    const d = Math.hypot(dx, dy) || 1, ux = -dx / d, uy = -dy / d, far = Math.max(20, d - e.radius);
    for (let i = -2; i <= 2; i++) w.spawnSpike(p.x + ux * far - uy * i * 17, p.y + uy * far + ux * i * 17, Math.abs(i) * 0.03);
  }

  // 平常刷一次平均多少血
  perSpawn() {
    const { seg } = this.gs.spawner.segmentAt(this.gs.run.time);
    let w = 0, hp = 0;
    for (const [id, k, squad] of seg.types) { w += k; hp += k * ENEMIES[id].hp * (squad || ENEMIES[id].group || 1) * (seg.thick || 1); }
    return hp / w;
  }

  put(type, x, y, o) {
    const { gs } = this, t = gs.run.time, e = gs.enemies.spawn(type, x, y, enemyHpMul(t), enemyDmgMul(t));
    if (e) Object.assign(e, o);
    return e;
  }

  // 一批：先定从哪边来（主角跑的方向上照样少放），再按种类排开
  send(type) {
    const { gs } = this, { spawner, player: p } = gs, F = FOES[type], pt = spawner.ringPoint(SPAWN.margin + 20), a = Math.atan2(pt.y - p.y, pt.x - p.x), side = rand() < 0.5 ? -1 : 1;
    let n = 0;
    if (type === 'flea') {
      const b2 = a + side * between(F.apart);
      for (let k = 0; k < F.wings; k++) {
        const size = F.n[0] + Math.floor(rand() * (F.n[1] - F.n[0] + 1)), go = () => {
          const from = spawner.edgePoint(k ? b2 : a, SPAWN.margin + 20), ux = (p.x - from.x), uy = (p.y - from.y), d = Math.hypot(ux, uy) || 1;
          for (let i = 0; i < size; i++) { // 两排错开，相邻约 gap
            const s = (i - (size - 1) / 2) * F.gap * 0.62, back = (i % 2) * F.gap * 0.75;
            let x = from.x - (uy / d) * s - (ux / d) * back, y = from.y + (ux / d) * s - (uy / d) * back;
            while (Math.abs(x - p.x) < HALF_W && Math.abs(y - p.y) < HALF_H) { x -= (ux / d) * 20; y -= (uy / d) * 20; } // 排在屏幕角上的往外让，不在画面里冒出来
            this.put(type, x, y, { bSide: k ? -side : side, lane: s * 0.8, bT: 0.1 * (i % 3) });
          }
        };
        n += size;
        if (k) this.later.push([F.late * k, go]); else go();
      }
    } else if (type === 'rhino') {
      n = F.n;
      const a2 = a + side * between(F.apart);
      for (let k = 0; k < F.n; k++) {
        const go = () => { const q = spawner.edgePoint(k ? a2 : a, SPAWN.margin + 20); this.put(type, q.x, q.y, { bT: 0.6 + k * F.late }); };
        if (k) this.later.push([F.late * k, go]); else go();
      }
    } else if (type === 'fluff') { // 三列四排，头朝主角；前排带壳，后面一个挨一个跟着自己前面那只
      n = F.cols * F.rows;
      const from = spawner.edgePoint(a, SPAWN.margin + 20), d = Math.hypot(p.x - from.x, p.y - from.y) || 1, ux = (p.x - from.x) / d, uy = (p.y - from.y) / d, head = [];
      for (let r = 0; r < F.rows; r++) for (let c = 0; c < F.cols; c++) {
        const s = (c - (F.cols - 1) / 2) * F.gap;
        let x = from.x - uy * s - ux * r * F.gap, y = from.y + ux * s - uy * r * F.gap;
        while (Math.abs(x - p.x) < HALF_W && Math.abs(y - p.y) < HALF_H) { x -= ux * 20; y -= uy * 20; }
        const e = this.put(type, x, y, {});
        if (!e) continue;
        this.line(e, head[c]);
        head[c] = e;
      }
    } else if (type === 'stove') {
      n = F.n;
      const a2 = a + side * between(F.apart);
      for (let k = 0; k < F.n; k++) { const q = spawner.edgePoint(k ? a2 : a, SPAWN.margin + 20); this.put(type, q.x, q.y, { heat: k * 0.4 }); }
    } else if (type === 'needler') {
      n = F.n;
      for (let k = 0; k < F.n; k++) { const q = spawner.edgePoint(a + (k - 1) * F.gap, SPAWN.margin + 20); this.put(type, q.x, q.y, { bT: 1 + k * 0.7, bSide: side }); }
    } else {
      n = F.n;
      for (let k = 0; k < F.n; k++) { const q = spawner.edgePoint(a + (k - 1) * 0.35, SPAWN.margin + 20 + (k % 2) * 60); this.put(type, q.x, q.y, { bT: 1.4 + k * 0.8, bSide: side }); }
    }
    spawner.acc -= (n * ENEMIES[type].hp) / this.perSpawn();
    this.stats.groups.push([Math.round(gs.run.time), type, n]);
    if (!this.told.has(type)) { this.told.add(type); gs.onDiscover(F.tip); }
  }

  schedule(dt) {
    const { gs } = this, { run, spawner, bosses } = gs;
    for (const q of this.later.filter((x) => (x[0] -= dt) <= 0)) { this.later.splice(this.later.indexOf(q), 1); q[1](); }
    if (this.t < 0) this.n = Math.max(0, Math.ceil((run.time - FOES.from) / FOES.every));
    this.t = FOES.from + this.n * FOES.every;
    if (run.time < this.t) return;
    const kinds = FOES.order[this.n % FOES.order.length];
    this.n++;
    const { seg } = spawner.segmentAt(run.time), boss = (bosses.boss && !bosses.boss.dead) || bosses.nextBossAt - run.time < 8;
    if (run.sweep || run.endless || boss || seg.crowd || gs.enemies.count > FOES.most) return; // 这一轮让给首领、怪潮
    for (const k of kinds) this.send(k);
  }

  // 霜绒：主角在它前面时，有壳的、和壳还在的那只身后的，都只受一半；绕到侧面、后面就没有
  guard(e, dt) {
    if (e.shell > 0 && e.burnTime > 0) this.chip(e, (e.maxHp * SHELL.hp * dt) / SHELL.burn, true);
    const p = this.gs.player, dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1, c = Math.cos(e.bX), s = Math.sin(e.bX);
    let q = e, near = true;
    for (let i = 0; i < 3 && near && !(q.shell > 0); i++) { // 一个挨一个往前找，中间断了就不算
      const f = q.lead;
      if (!f || f.dead || f.serial !== q.leadNo || (f.x - q.x) ** 2 + (f.y - q.y) ** 2 > SHELL.cover ** 2) near = false; else q = f;
    }
    e.openUp = near && q.shell > 0 && (dx * c + dy * s) / d > SHELL.front ? SHELL.guard : 1;
  }

  update(dt) {
    const { gs } = this;
    if (this.on && !gs.trial && !gs.solo) this.schedule(dt);
    if (!this.g) return;
    if (this.ridgeT > 0) this.ridgeT -= dt;
    const g = this.g, time = gs.enemies.time;
    g.clear();
    for (const e of gs.enemies.list) {
      const b = e.def.behavior;
      if (!b || !b.pose || e.dead) continue;
      if (b.type === 'swooper') {
        e.high = e.alt > 0.5;
        if (e.bState >= 3) e.harmlessT = Math.max(e.harmlessT, 0.05); // 趴着、掉下来：只有扑下来那一下咬人
        if (e.high) { e.harmlessT = Math.max(e.harmlessT, 0.05); e.roomTo = 0; } // 高飞：不撞人、不堵地上的路
      }
      if (b.horn) {
        if (e.dashing && this.ridgeT <= 0) this.ridge(e);
        e.openUp = e.bState === 4 ? STUCK_MUL : 1;
        if (e.bState === 4) e.harmlessT = Math.max(e.harmlessT, 0.05); // 角卡着：碰到也不伤人
      }
      if (b.type === 'column') this.guard(e, dt);
      if (b.type === 'stove') {
        e.openUp = e.bState === 3 ? DOUSE.openUp : 1;
        e.kbResist = e.cold > 0 ? 1 - DOUSE.push : e.elite ? Math.max(0.5, e.def.knockbackResist) : e.def.knockbackResist;
      }
      if (!e.visible || e.airborne > 0) continue; // 被卷起来：画面归 status.js
      const P = POSE[b.pose](e, b, time), m = e.sizeMul * (e.texScale || 1);
      if (held(e)) { // 冻住、震晕：姿势停住，只把抬高的放下来
        e.setOrigin(0.5, 0.5 + (b.type === 'swooper' ? (e.alt * SKY.lift) / (e.height * (e.texScale || 1)) : 0));
        continue;
      }
      e.setScale(P.x * e.facing * m, P.y * m).setRotation((P.r || 0) * e.facing).setOrigin(0.5, 0.5 + (P.up || 0) / (e.height * (e.texScale || 1)));
      if (e.shell > 0) { // 霜壳：身前一道弧，越薄越淡
        const k = e.shell / (e.maxHp * SHELL.hp), r = e.radius * 1.25;
        g.lineStyle(5, HEX.ice, 0.25 + 0.55 * k).beginPath().arc(e.x, e.y, r, e.bX - 1, e.bX + 1).strokePath();
      }
      if (b.type === 'stove' && e.heat > 0.05) { // 肚子底下的火光：暗红 → 亮黄
        const k = e.heat, R = e.radius;
        g.fillStyle(k > 0.7 ? HEX.fireCore : HEX.fire, 0.12 + 0.3 * k).fillEllipse(e.x, e.y + R * 0.7, R * (1.6 + k), R * (0.7 + 0.4 * k));
      }
      if (P.up > 1) { // 影子留在地上
        const k = 1 - 0.3 * (P.up / SKY.lift);
        const y = e.y + e.radius * 0.9, w = e.radius * 2.2 * k, h = e.radius * 0.8 * k;
        g.fillStyle(0x000000, 0.6 * k).fillEllipse(e.x, y, w, h);
        if (e.high) g.lineStyle(1.5, e.def.eye, 0.4).strokeEllipse(e.x, y, w, h); // 地面暗，光靠黑影看不出来
      }
    }
  }
}

// 姿势：只用缩放、旋转、抬高摆出来（占位图只有一张；正式分件原画等 Codex）
const POSE = {
  flea(e, b) {
    if (e.bState !== 1) { const k = 1 - Math.max(0, e.bT) / b.rest; return { x: 1 + 0.16 * k, y: 1 - 0.2 * k }; } // 越蹲越低
    const k = 1 - Math.max(0, e.bT) / b.hop;
    return { x: 0.92, y: 1.12, r: -0.35 + 0.6 * k, up: Math.sin(Math.PI * k) * 20 };
  },
  rhino(e, b, t) {
    if (e.bState === 1) return e.bT <= b.lock ? { x: 0.92, y: 0.95, r: 0.2 } : { x: 0.97, y: 1 + 0.03 * Math.sin(t * 22), r: 0.08 + 0.06 * Math.sin(t * 11) }; // 刨地，最后压低
    if (e.bState === 2) return { x: 1.12, y: 0.92, r: 0.1 };
    if (e.bState === 4) return { x: 0.94, y: 1.04, r: 0.42 + 0.03 * Math.sin(t * 30) };  // 角插在地里，后身翘着
    if (e.bState === 3) return { x: 1.02, y: 1 + 0.07 * Math.sin(t * 13) };                // 冲过头，喘气
    return { x: 1, y: 1 + 0.03 * Math.sin(t * 8 + e.phase), r: 0.03 * Math.sin(t * 8 + e.phase) };
  },
  fluff(e, b, t) { const w = Math.sin(t * 9 + e.phase); return { x: 1 + 0.06 * w, y: 1 - 0.08 * w, up: 3 * Math.abs(w) }; }, // 一颠一颠地挤着走
  stove(e, b, t) {
    if (e.bState === 1) return { x: 1.08 + 0.03 * Math.sin(t * 40), y: 1.1, r: -0.06 };    // 鼓起来发抖
    if (e.bState === 3) return { x: 1.08, y: 0.88 + 0.04 * Math.sin(t * 10) };            // 喷完瘪下去喘
    return { x: 1 + 0.05 * e.heat, y: 1 + 0.06 * e.heat + 0.03 * Math.sin(t * 6 + e.phase), r: e.cold > 0 ? 0.05 * Math.sin(t * 24) : 0 };
  },
  needler(e, b, t) {
    if (e.bState === 1) return { x: 0.9, y: 1.1, r: -0.1 * (1 - Math.max(0, e.bT) / b.windup) }; // 往后仰
    if (e.bState === 2) return { x: 1.1, y: 0.94, r: 0.12 * Math.max(0, e.bT / b.gap) };          // 每射一根往前点一下
    return { x: 1, y: 1 + 0.04 * Math.sin(t * 7 + e.phase) };
  },
  skate(e, b, t) {
    const up = e.alt * SKY.lift, big = 1 + 0.12 * e.alt;
    if (e.bState === 1) return { x: 0.68 * big, y: 1.1 * big, up };                         // 收翅
    if (e.bState === 2) return { x: 1.16 * big, y: 0.95 * big, up };                        // 张开滑下来
    if (e.bState === 4) return { x: 0.6, y: 1, r: e.alt > 0 ? (1 - e.alt) * 5 : 0.5, up };   // 翻着掉下来
    if (e.bState === 3) return { x: 1.05 + 0.04 * Math.sin(t * 9), y: 0.8, up };            // 趴着
    const w = Math.sin(t * 6 + e.phase);
    return { x: (1 - 0.2 * Math.abs(w)) * big, y: (1 + 0.05 * w) * big, up };
  },
};
