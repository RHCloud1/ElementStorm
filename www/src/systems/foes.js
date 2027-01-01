// 九系猎场：跳露虫（蹦着走折线）、角锤犀（锁线直冲，被土截停就卡角）、剪翼鳐（高飞 → 俯冲 → 落地）；
//   第二批 霜绒（三列，前排的壳替后面挡）、炭炉兽（蓄热喷火星，水浇灭）、棘针射手（画线、错开射三针）；
//   第三批 运兵虫（开舱放幼虫，锈住就卡）、缝魂祭司（牵线拉起倒下的怪，光能断）、围猎石傀（三面合围，拉到一堆就散）。数在 config/foes.js 和 enemies.js。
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
import { FOES, SKY, RIDGE, STUCK_MUL, SHELL, DOUSE, HATCH_MUL } from '../config/foes.js';
import { ENEMIES, enemyHpMul, enemyDmgMul, SPAWN } from '../config/enemies.js';
import { DEPTH, GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { rand } from '../core/rng.js';
import { Trials } from './trials.js';

const HALF_W = GAME_WIDTH / 2 + 16, HALF_H = GAME_HEIGHT / 2 + 16;

const NEEDLE = 0xffb3a6; // 棘针射手瞄准线的芯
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
  e.shotN = 0;     // 棘针射手这一轮射到第几根；运兵虫放了几回；祭司拉起过几只
  e.free = false;  // 放出来的、拉起来的：不给经验、金币、碎片、充能
  e.team = null;   // 围猎石傀：一起来的三只共用一份
  e.hp0 = 0;       // 祭司举杖时还有多少血
  e.litN = 0;      // 祭司这一次举杖被光照了几下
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

  // 运兵虫：0 走近 → 1 开舱 → 放一窝 → 3 合舱；锈着的时候开不了 → 4 卡住
  carrier(B, e, b, dt, dx, dy, d, cc, mv) {
    if (e.bState !== 0) mv.s = 0;
    if (cc) return;
    e.bT -= dt;
    if (e.bT > 0) return;
    if (e.bState === 0) {
      if (d > b.range || e.shotN >= b.rounds || B.hush > 0) return;
      e.bState = 1;
      e.bT = b.open;
    } else if (e.bState === 1) {
      e.shotN++;
      const stuck = e.rustT > 0;
      e.bState = stuck ? 4 : 3;
      e.bT = stuck ? b.jam : b.shut;
      if (B.onBrood) B.onBrood(e, b, stuck);
    } else { e.bState = 0; e.bT = b.every * (0.85 + rand() * 0.3); }
  },

  // 缝魂祭司：0 躲远点走 → 1 举杖牵线（落点在 bX、bY）→ 拉起来 / 断线 → 3 歇着
  priest(B, e, b, dt, dx, dy, d, cc, mv) {
    if (e.bState === 0) {
      if (d > b.keep + 40) mv.s = 1;
      else if (d < b.keep - 40) mv.s = -0.9;
      else { mv.x = (-dy / d) * e.bSide; mv.y = (dx / d) * e.bSide; mv.s = 0.5; }
      if (cc || B.hush > 0 || e.shotN >= b.most) return;
      e.bT -= dt;
      const body = e.bT <= 0 && B.onBody ? B.onBody(e, b) : null; // 近处有刚倒下的才举杖
      if (!body) return;
      e.bState = 1;
      e.bT = b.cast;
      e.bX = body.x;
      e.bY = body.y;
      e.corpse = body.type; // 别叫 body：那是 Phaser 精灵自己的
      e.spotT = 0.1;
      e.hp0 = e.hp;
      e.litN = 0;
      return;
    }
    mv.s = 0;
    if (e.bState === 1) {
      e.spotT = 0.1; // 光束优先照它
      B._tele.push(e);
      if (e.litN >= b.lit || e.hp0 - e.hp >= e.maxHp * b.crack) { e.bState = 3; e.bT = b.rest; e.spotT = 0; B.onSewn(e, b, false); return; }
    }
    if (cc) return;
    e.bT -= dt;
    if (e.bT > 0) return;
    if (e.bState === 1) { e.shotN++; e.spotT = 0; B.onSewn(e, b, true); e.bState = 3; e.bT = b.rest * 0.6; } else { e.bState = 0; e.bT = b.every * (0.85 + rand() * 0.3); }
  },

  // 围猎石傀：三只共用 team（st 0 各走各的方向围过来 → 1 站开了，停住示意 → 2 一起合拢 → 3 歇着）。一只都不落单地算
  stalker(B, e, b, dt, dx, dy, d, cc, mv) {
    const team = e.team;
    if (!team) return; // 单独放出来的：就是追
    const live = team.list.filter(([x, no]) => !x.dead && x.serial === no).map(([x]) => x);
    if (e.pin) team.held = true; // 被黑洞抓着：pin 每只走完就清，所以各自记到队伍上
    if (live[0] === e) hunt(B, team, live, b, dt);
    if (live.length < 2) return;
    const st = team.st;
    if (st === 1) { mv.s = 0; B._tele.push(e); return; }
    if (st === 2) { mv.s = b.rush; return; }
    if (st === 3) { mv.s = 0.35; return; }
    const tx = B.player.x + Math.cos(e.bX) * b.ring - e.x, ty = B.player.y + Math.sin(e.bX) * b.ring - e.y, r = Math.hypot(tx, ty) || 1; // 往自己那一边走
    mv.x = tx / r;
    mv.y = ty / r;
    mv.s = r < 24 ? 0.2 : 1.7;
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

// 石傀站没站开：离主角都不远，从主角看过去彼此隔得开，也没有挨在一起
function spread(B, live, b) {
  const p = B.player;
  for (let i = 0; i < live.length; i++) {
    const x = live[i];
    if ((x.x - p.x) ** 2 + (x.y - p.y) ** 2 > b.near ** 2) return false;
    for (let j = 0; j < i; j++) {
      const y = live[j], a = Math.atan2(x.y - p.y, x.x - p.x) - Math.atan2(y.y - p.y, y.x - p.x);
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < (b.apart * Math.PI) / 180 || (x.x - y.x) ** 2 + (x.y - y.y) ** 2 < b.clump ** 2) return false;
    }
  }
  return true;
}

function hunt(B, team, live, b, dt) {
  const p = B.player;
  if (live.length < 2) { team.st = 0; return; }
  team.t -= dt;
  const { held } = team, heap = live.some((x, i) => live.some((y, j) => j < i && (x.x - y.x) ** 2 + (x.y - y.y) ** 2 < b.clump ** 2));
  team.held = false;
  // 示意时被抓住、被拉到一堆，合拢的路上被抓住：都散了（合拢到主角身边本来就会挨着，那时挨着不算）
  if ((team.st === 1 && (held || heap)) || (team.st === 2 && held)) {
    team.st = 3; team.t = b.rest; team.lost = true;
    B.stats.scattered = (B.stats.scattered || 0) + 1;
    B.combat.showReaction(live[0], { name: '合围散了', css: '#e0a8ff' });
    return;
  }
  if (team.st === 1) {
    if (team.t <= 0) { team.st = 2; team.t = b.close; B.stats.closes = (B.stats.closes || 0) + 1; }
  } else if (team.st === 2) {
    if (team.t <= 0) { team.st = 3; team.t = b.rest; }
  } else if (team.st === 3) {
    if (team.t <= 0) { // 歇完重新分方向：离谁近就去哪边
      team.st = 0; team.t = 0; team.lost = false;
      const a = Math.atan2(live[0].y - p.y, live[0].x - p.x), order = live.slice(1).sort((x, y) => turn(x, p, a) - turn(y, p, a));
      [live[0], ...order].forEach((x, i) => { x.bX = a + (i * Math.PI * 2) / live.length; });
    }
  } else if (!(B.hush > 0) && !held && spread(B, live, b)) { team.st = 1; team.t = b.ready; }
}
const turn = (x, p, a) => { const k = Math.atan2(x.y - p.y, x.x - p.x) - a; return (k + Math.PI * 4) % (Math.PI * 2); };

// 炭炉兽要喷的那一扇、棘针射手要射的线（behaviors.update 画预警时调用）
export function drawAim(g, e, b) {
  const a = Math.atan2(e.bY, e.bX);
  if (b.type === 'stove') {
    const k = 1 - Math.max(0, e.bT) / b.windup, half = b.spread / 2 + 0.06, r = 300;
    g.fillStyle(HEX.fire, 0.03 + 0.06 * k).slice(e.x, e.y, r, a - half, a + half).fillPath(); // 里面很淡，不挡怪和子弹；靠外面一圈亮边认范围（T-172）
    g.lineStyle(3, HEX.fireCore, 0.45 + 0.45 * k).slice(e.x, e.y, r, a - half, a + half).strokePath();
    g.lineStyle(2, HEX.fireCore, 0.3 + 0.4 * k).beginPath().arc(e.x, e.y, r * k, a - half, a + half).strokePath();
    return;
  }
  if (b.type === 'priest') { // 牵线，和要站起来的地方
    const k = 1 - Math.max(0, e.bT) / b.cast, mx = (e.x + e.bX) / 2, my = (e.y + e.bY) / 2 - 24;
    const m = e.sizeMul * (e.texScale || 1), lx = e.x + 20 * e.facing * m, ly = e.y - 46 * m, beat = 1 + 0.2 * Math.sin(k * 30); // 杖头的灯：举杖时一直亮着，越近完成越亮（T-172）
    g.fillStyle(HEX.voidRim, 0.16 + 0.2 * k).fillCircle(lx, ly, (15 + 9 * k) * beat).fillStyle(HEX.voidRim, 0.55 + 0.35 * k).fillCircle(lx, ly, 8).fillStyle(0xffffff, 0.95).fillCircle(lx, ly, 3.6);
    for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + 0.785, c = Math.cos(t), s = Math.sin(t); g.lineStyle(2, 0xffffff, 0.4 + 0.4 * k).lineBetween(lx + c * 10, ly + s * 10, lx + c * (14 + 10 * k), ly + s * (14 + 10 * k)); }
    g.lineStyle(3, HEX.voidEl, 0.4 + 0.5 * k).beginPath().moveTo(lx, ly).lineTo(mx, my).lineTo(e.bX, e.bY).strokePath();
    g.fillStyle(HEX.voidEl, 0.15 + 0.25 * k).fillCircle(e.bX, e.bY, 20).lineStyle(2, HEX.voidRim, 0.5 + 0.4 * k).strokeCircle(e.bX, e.bY, 20 + 22 * (1 - k));
    return;
  }
  if (b.type === 'stalker') { // 从哪边压过来：三道宽带，中间的空档就是出路
    const p = e.team, t = 1 - Math.max(0, p.t) / b.ready, r = Math.hypot(p.px - e.x, p.py - e.y) || 1, x = (p.px - e.x) / r, y = (p.py - e.y) / r;
    g.lineStyle(e.radius * 1.5, HEX.hp, 0.1 + 0.16 * t).lineBetween(e.x, e.y, e.x + x * r, e.y + y * r);
    g.lineStyle(2, HEX.hp, 0.5 + 0.4 * t).lineBetween(e.x, e.y, e.x + x * r * t, e.y + y * r * t);
    return;
  }
  const k = e.bState === 1 ? 1 - Math.max(0, e.bT) / b.windup : 1;
  for (let i = e.shotN; i < b.needles.length; i++) {
    const t = a + b.needles[i], x = Math.cos(t), y = Math.sin(t);
    const x0 = e.x + x * e.radius, y0 = e.y + y * e.radius, x1 = e.x + x * (90 + 330 * k), y1 = e.y + y * (90 + 330 * k);
    g.lineStyle(5, HEX.hp, 0.14 + 0.2 * k).lineBetween(x0, y0, x1, y1).lineStyle(2, NEEDLE, 0.5 + 0.45 * k).lineBetween(x0, y0, x1, y1); // 红的宽边加一条浅色的芯，暗地面上也看得见（T-172）
  }
  const f = e.bState === 1 ? 1 - Math.min(1, (b.windup - e.bT) / 0.22) : Math.max(0, e.bT / b.gap) * 0.7; // 起手闪一下，每射一根再小闪一下
  if (f > 0) { const x = e.x + e.bX * e.radius, y = e.y + e.bY * e.radius; g.fillStyle(HEX.hp, 0.35 * f).fillCircle(x, y, 10 + 12 * (1 - f)).fillStyle(0xffffff, 0.95 * f).fillCircle(x, y, 5 * f + 1); }
}

export class Foes {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'foes');
    this.t = -1;          // 下一批第几秒来（第一帧按这一局的时间算，续局接着轮）
    this.later = [];      // 晚一点到的那一路 [还差几秒, 做什么]
    this.told = new Set();
    this.ridgeT = 0;      // 地脊还要几秒
    this.stats = { groups: [], falls: 0, ridges: 0, melts: 0, cracks: 0, douses: 0, broods: 0, jams: 0, raised: 0, cut: 0 };
    this.bodies = [];     // 刚倒下的怪 { x, y, type, t }，缝魂祭司用
    this.g = null;
    gs.behaviors.onFoe = () => this.wake(); // 第一只这样的怪出来时才开始听、开始画
  }

  wake() {
    const { gs } = this;
    gs.behaviors.onFoe = null;
    this.g = gs.add.graphics().setDepth(DEPTH.shadow);
    gs.combat.bus.on('hit', (ev) => this.hit(ev));
    gs.combat.onKill((e) => { if (e.boss || e.elite || e.free || e.typeId === 'priest') return; if (this.bodies.length >= 16) this.bodies.shift(); this.bodies.push({ x: e.x, y: e.y, type: e.typeId, t: gs.run.time }); });
    Object.assign(gs.behaviors, { onBrood: (...a) => this.brood(...a), onBody: (...a) => this.body(...a), onSewn: (...a) => this.sewn(...a) });
  }

  // 风打中天上的：推得更远，连着两下就掉下来
  hit({ e, amount, weapon: w }) {
    const type = e.def.behavior && e.def.behavior.type;
    if (e.boss) return;
    if (type === 'column') { if (e.shell > 0 && e.openUp < 1) this.chip(e, amount * (w && w.hasElement && w.hasElement('fire') ? SHELL.fire : 1)); return; }
    if (type === 'stove') { if (w && w.hasElement && w.hasElement('water')) this.douse(e); return; }
    if (type === 'priest') { if (e.bState === 1 && w && w.hasElement && w.hasElement('light')) e.litN++; return; }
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

  // 放出来、拉起来的怪：不给好处
  raise(type, x, y) {
    const e = this.put(type, x, y, { free: true, xpValue: 0 });
    if (e) e.harmlessT = 0.4;
    return e;
  }

  // 运兵虫开舱：朝主角那边放一窝；锈住了就放不出来
  brood(e, b, stuck) {
    const { combat, player: p } = this.gs;
    if (stuck) { this.stats.jams++; combat.showReaction(e, { name: '卡舱', css: '#b8f06a' }); return; }
    this.stats.broods++;
    const a = Math.atan2(p.y - e.y, p.x - e.x);
    for (let i = 0; i < b.brood; i++) { const t = a + (i - (b.brood - 1) / 2) * 0.55; this.raise('larva', e.x + Math.cos(t) * (e.radius + 12), e.y + Math.sin(t) * (e.radius + 12)); }
  }

  // 祭司近处最近倒下的一只；太靠近主角的不拉（免得贴脸站起来）
  body(e, b) {
    const { run, player: p } = this.gs;
    this.bodies = this.bodies.filter((q) => run.time - q.t < b.fresh);
    let best = -1, far = b.reach ** 2;
    this.bodies.forEach((q, i) => { const r = (q.x - e.x) ** 2 + (q.y - e.y) ** 2; if (r < far && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 > 130 ** 2) { far = r; best = i; } });
    return best < 0 ? null : this.bodies.splice(best, 1)[0];
  }

  sewn(e, b, ok) {
    const { combat } = this.gs;
    if (!ok) { this.stats.cut++; combat.showReaction(e, { name: '断线', css: '#ffe89a' }); combat.burst(e.bX, e.bY, HEX.voidRim, 8, 'spark', { speed: 160, life: 300, scale: 0.6 }); return; }
    this.stats.raised++;
    const o = this.raise(e.corpse, e.bX, e.bY);
    if (o) { o.hp = o.maxHp * b.hp; combat.burst(o.x, o.y, HEX.voidEl, 8, 'ember', { speed: 90, life: 420, scale: 0.9 }); }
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
    } else if (type === 'carrier' || type === 'priest') {
      n = F.n;
      const a2 = F.apart ? a + side * between(F.apart) : a;
      for (let k = 0; k < F.n; k++) { const q = spawner.edgePoint(k ? a2 : a, SPAWN.margin + 20); this.put(type, q.x, q.y, { bT: 1 + k * 1.5, bSide: side }); }
    } else if (type === 'stalker') { // 三面来，一只一个方向
      n = F.n;
      const team = { st: 0, t: 0, list: [], px: p.x, py: p.y, lost: false };
      for (let k = 0; k < F.n; k++) { const t = a + (k * Math.PI * 2) / F.n, q = spawner.edgePoint(t, SPAWN.margin + 20), e = this.put(type, q.x, q.y, { bX: t, team }); if (e) team.list.push([e, e.serial]); }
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
    const kinds = FOES.order[(this.n + (gs.stageN - 1) * FOES.shift) % FOES.order.length]; // 一关只够来六七批：每关从不同的地方轮起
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
      if (b.type === 'carrier') e.openUp = e.bState === 1 || e.bState === 3 || e.bState === 4 ? HATCH_MUL : 1;
      if (b.type === 'stalker') { e.openUp = e.team && e.team.lost ? b.lost : 1; if (e.team && e.team.st === 0) { e.team.px = gs.player.x; e.team.py = gs.player.y; } }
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
  carrier(e, b, t) {
    if (e.bState === 1) return { x: 1.05 + 0.02 * Math.sin(t * 30), y: 1.12 };
    if (e.bState === 3) return { x: 1.1, y: 0.92 };
    if (e.bState === 4) return { x: 1.04, y: 1, r: 0.06 * Math.sin(t * 34) };           // 舱门卡着直抖
    return { x: 1, y: 1 + 0.03 * Math.sin(t * 7 + e.phase), r: 0.02 * Math.sin(t * 7 + e.phase) };
  },
  priest(e, b, t) {
    if (e.bState === 1) return { x: 0.94, y: 1.12 + 0.02 * Math.sin(t * 18), up: 8 };     // 举杖，人往上提
    if (e.bState === 3) return { x: 1.06, y: 0.9, r: 0.12 };                            // 杖头往后坠
    return { x: 1, y: 1, up: 4 + 3 * Math.sin(t * 3 + e.phase) };
  },
  stalker(e, b, t) {
    const st = e.team ? e.team.st : 0;
    if (st === 1) return { x: 1.1, y: 0.9 + 0.02 * Math.sin(t * 26) };                   // 压低身子
    if (st === 2) return { x: 1.08, y: 0.96, r: 0.1 };
    if (st === 3) return { x: 1.02, y: 0.94 + 0.03 * Math.sin(t * 9) };
    return { x: 1, y: 1 + 0.03 * Math.sin(t * 8 + e.phase), r: 0.04 * Math.sin(t * 8 + e.phase) };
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
