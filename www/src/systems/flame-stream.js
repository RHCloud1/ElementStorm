// 火流：让「烈焰喷射」像气体，而不是一根跟着瞄准方向转的棍子（负责人 12-23）。
//   - 一股火从手边烧到末端要 REACH 秒，所以离手越远，画的是越早以前瞄的方向：转向时手边先朝新方向喷，远处那截还在老方向上，
//     整条火弯过去再摆正；主角走动时远处那截也稍微落在后面。
//   - 火离开的地方留下一团团余火：没有新的火补充，在原地慢慢往外飘，从外往里烧尽（贴图 fire-lick：一行一种，从左到右烧尽）。
// 站着不转时和以前是同一张画：同一套序列帧、同样的位置和大小。只管画面，伤害范围和转向速度在 weapons/flame.js，没有动。
/**
 * @module M06
 * @feature ES-VFX-29
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读火焰武器的角度、长度、宽度；不碰伤害、不取逻辑随机数、不参与存档。没有 WebGL 时退回整张旋转的旧画法
 * @depends M06/element-art.jet, M03/flame, BootScene 的 fire-stream / fire-lick, Settings.fxMul
 * @verify tools/test/check-flame-turn.mjs
 * @evidence pending
 * @completed pending
 */
import { DEPTH } from '../config/game.js';
import { Pool } from '../core/pool.js';
import { fxRand } from '../core/rng.js';

const SEG = 20;         // 一条火流沿长度分几段
const ROWS = 6;         // 横向分几条（只有一条时，弯得急的地方每小块的两半对不齐，会出鱼鳞纹）
const REACH = 0.26;     // 从手边烧到末端要多久（秒）
const BEND = 1.25;      // 大于 1：靠近手的一截更跟手，越远越滞后
const CARRY = 0.45;     // 主角走动时，火有多少留在原地（0 = 整条跟着走）
const THIN = 0.72;      // 还在老方向上、没有补充的那截变淡多少
const HIST = 64;        // 记多少帧喷口的位置和方向（120 帧 / 秒时够 0.5 秒）
const LICKS = 48;       // 场上最多几团余火
const PER_RAD = 16;     // 整条火转过 1 弧度留几团余火
const KINDS = 4;        // fire-lick 的行 / 列
const STAGES = 10;

const { sin, cos, abs, min, max, floor, hypot, atan2, exp, PI } = Math;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// 冷下来，k = 0～1。火色往暗红走（只变淡的话，黄色叠在深蓝地面上会发青绿）；染过的内焰只压暗，不变色
const cool = (c, k) => {
  if (c === 0xffffff) return 0xff0000 | ((255 - 140 * k) << 8) | (255 - 153 * k);
  const m = 1 - 0.4 * k;
  return (((c >> 16) * m) << 16) | (((c >> 8 & 255) * m) << 8) | ((c & 255) * m);
};
const wrap = (d) => { while (d > PI) d -= PI * 2; while (d < -PI) d += PI * 2; return d; };
const each = (fn) => Array.from({ length: SEG + 1 }, (_, k) => fn(k / SEG));
const AGE = each((k) => REACH * k ** BEND);          // 每段是多久以前喷出来的
const SPREAD = each((k) => min(1, 1.25 * k + 0.1));  // 序列帧里有火的部分占多宽（根部窄、末端占满），只画这一块
const CUT = new Float64Array((SEG + 1) * 6), SPOT = []; // 画的时候临时用

class FlameStream {
  constructor(flames) {
    this.flames = flames;
    this.log = new Float64Array(HIST * 4); // 时间、喷口 x、喷口 y、方向（连续角，不绕回）
    this.head = -1;
    this.n = 0;
    this.dir = new Float64Array(SEG + 1);  // 每段横切面现在的方向
    this.old = new Float64Array(SEG + 1);  // 上一帧的方向
    this.bx = new Float64Array(SEG + 1);   // 每段横切面是从哪儿喷出来的
    this.by = new Float64Array(SEG + 1);
    this.ropes = {};
    this.owed = 0;                         // 攒着还没放的余火
    this.used = false;
  }

  // 记下喷口这一帧的位置和方向，算出每一段火现在在哪
  flow(x, y, a, length, wide, soul = 0) {
    const { log, dir, old, bx, by } = this;
    const t = this.flames.t;
    this.used = true;
    this.length = length;
    this.wide = wide;
    let cut = this.n === 0;
    if (!cut) {
      const p = this.head * 4;
      cut = t < log[p] || t - log[p] > 0.25 || hypot(x - log[p + 1], y - log[p + 2]) > 160; // 断过火 / 换了一局 / 瞬移：重新喷
      if (!cut) a = log[p + 3] + wrap(a - log[p + 3]);
    }
    if (cut) this.n = 0;
    if (cut || t > log[this.head * 4]) {
      this.head = (this.head + 1) % HIST;
      this.n = min(HIST, this.n + 1);
    }
    log.set([t, x, y, a], this.head * 4);
    let i = this.head, next = i, left = this.n, prev = a;
    const room = 0.65 * (length / SEG) / (wide / 2); // 相邻两段最多错开多少，免得内侧折叠
    for (let k = 0; k <= SEG; k++) {
      const at = t - AGE[k];
      while (left > 1 && log[i * 4] > at) { next = i; i = (i + HIST - 1) % HIST; left--; }
      const p = i * 4, q = next * 4, span = log[q] - log[p];
      const f = span > 0 ? max(0, min(1, (at - log[p]) / span)) : 1;
      const m = room / SPREAD[k];
      const d = log[p + 3] + (log[q + 3] - log[p + 3]) * f;
      old[k] = cut ? 0 : dir[k];
      dir[k] = prev = prev + max(-m, min(m, d - prev));
      if (cut) old[k] = dir[k];
      bx[k] = x + (log[p + 1] + (log[q + 1] - log[p + 1]) * f - x) * CARRY;
      by[k] = y + (log[p + 2] + (log[q + 2] - log[p + 2]) * f - y) * CARRY;
    }
    if (!cut) this.leave(soul);
  }

  // 离手 k（0～1，按整条长度）、偏开 side 像素的一点。out = [x, y, 方向]
  at(k, side = 0, out = []) {
    const f = max(0, min(SEG, k * SEG)), i = min(SEG - 1, floor(f)), m = f - i;
    const a = this.dir[i] + (this.dir[i + 1] - this.dir[i]) * m;
    const r = k * this.length, u = cos(a), v = sin(a);
    out[0] = this.bx[i] + (this.bx[i + 1] - this.bx[i]) * m + r * u - side * v;
    out[1] = this.by[i] + (this.by[i + 1] - this.by[i]) * m + r * v + side * u;
    out[2] = a;
    return out;
  }

  // 沿着弯过来的火流铺一层序列帧。long / wide 是相对整条火流的长、宽
  lay(key, frame, depth, long = 1, wide = 1, alpha = 1, tint = 0xffffff) {
    let rope = this.ropes[key];
    if (!rope) rope = this.ropes[key] = this.flames.scene.add.rope(0, 0, key, frame, ROWS * (SEG + 2) - 1).setDepth(depth);
    rope.setVisible(true).setFrame(frame);
    const { u0, u1, v0, v1 } = rope.frame, mid = (v0 + v1) / 2, half = (v1 - v0) / 2;
    const { vertices: V, uv: U, alphas: O, colors: C } = rope;
    // 每段横切面：中心、半宽方向、变淡多少（离新方向越远、越是没有补充的老火越淡）、老火在哪一侧
    for (let k = 0; k <= SEG; k++) {
      const [x, y, a] = this.at((k / SEG) * long, 0, SPOT), h = this.wide / 2 * wide * SPREAD[k], off = this.dir[0] - a;
      const c = k * 6;
      CUT[c] = x; CUT[c + 1] = y;
      CUT[c + 2] = -h * sin(a); CUT[c + 3] = h * cos(a);
      CUT[c + 4] = smooth(abs(off) / 1.1); CUT[c + 5] = off > 0 ? -1 : 1;
    }
    let i = 0;
    const put = (k, v) => { // v：-1～1，横切面上的位置
      const c = k * 6, thin = CUT[c + 4];
      V[i * 2] = CUT[c] + CUT[c + 2] * v; V[i * 2 + 1] = CUT[c + 1] + CUT[c + 3] * v;
      U[i * 2] = u0 + (u1 - u0) * k / SEG; U[i * 2 + 1] = mid + half * SPREAD[k] * v;
      O[i] = alpha * (1 - THIN * thin) * (1 - 0.4 * thin * max(0, v * CUT[c + 5]));
      C[i++] = cool(tint, thin);
    };
    for (let j = 0; j < ROWS; j++) {
      const v = (j / ROWS) * 2 - 1, w = v + 2 / ROWS;
      if (j) { put(SEG, v); put(0, v); } // 跳到下一条（面积为零的三角形，看不见）
      for (let k = 0; k <= SEG; k++) { put(k, v); put(k, w); }
    }
    rope.dirty = false;
  }

  // 火离开的地方留余火：按这一帧整条火扫过的面积算留几团，扫得多的那一段留得多
  leave(soul) {
    const { dir, old } = this;
    let sum = 0;
    for (let k = 1; k <= SEG; k++) sum += abs(dir[k] - old[k]) * k;
    if (sum < 1e-4) return;
    this.owed = min(4, this.owed + sum / (SEG * (SEG + 1) / 2) * PER_RAD * this.flames.many);
    for (; this.owed >= 1; this.owed--) {
      let pick = fxRand() * sum, k = 1;
      while (k < SEG && (pick -= abs(dir[k] - old[k]) * k) > 0) k++;
      const s = max(0.16, (k - fxRand()) / SEG);
      const back = dir[k] > old[k] ? -1 : 1; // 火往一边转，余火留在另一边
      const side = back * min(0.7, 0.95 * s + 0.03) * this.wide / 2 * (0.1 + 0.9 * fxRand());
      this.flames.lick(this.at(s, side), atan2(side, s * this.length), s, this.length, soul);
    }
  }

  hide() {
    for (const key in this.ropes) this.ropes[key].setVisible(false);
    this.n = 0;
  }

  destroy() {
    for (const key in this.ropes) this.ropes[key].destroy();
    this.ropes = {};
  }
}

export class FlameStreams {
  constructor(scene) {
    this.scene = scene;
    this.able = scene.sys.renderer.type === Phaser.WEBGL; // 画布模式画不了弯的
    this.t = 0;
    this.many = 1;
    this.map = new Map(); // 武器 → [正面, 背后]
    this.licks = new Pool(() => scene.add.image(0, 0, 'fire-lick', 0).setDepth(DEPTH.shadow + 0.78), LICKS);
    this.licks.name = 'fireLick';
  }

  begin(t, quality) {
    this.dt = max(0, min(0.1, t - this.t));
    this.t = t;
    this.many = quality < 0.5 ? 0.4 : quality < 0.8 ? 0.7 : 1;
  }

  of(weapon, back = 0) {
    let pair = this.map.get(weapon);
    if (!pair) this.map.set(weapon, (pair = []));
    return pair[back] || (pair[back] = new FlameStream(this));
  }

  // 一团余火。c = [x, y, 火流方向]，off = 偏开的角度
  lick(c, off, s, length, soul) {
    if (this.licks.size >= LICKS) return;
    const p = this.licks.obtain();
    const a = c[2] + off, v = length / REACH * (0.12 + 0.12 * fxRand());
    p.vx = v * cos(a);
    p.vy = v * sin(a);
    p.age = 0;
    p.life = 0.5 + 0.35 * fxRand();
    p.kind = floor(fxRand() * KINDS);
    p.spin = (fxRand() - 0.5) * 1.8;
    p.size = length * (0.28 + 0.24 * s) * (0.8 + 0.4 * fxRand()) / p.frame.width;
    const tinted = soul && fxRand() < 0.5;
    p.hue = tinted ? soul : 0xffffff;
    p.setTexture(tinted ? this.grey('fire-lick', 'soul-lick') : 'fire-lick', p.kind * STAGES);
    p.setPosition(c[0], c[1]).setRotation(a + (fxRand() - 0.5) * 0.9).setScale(p.size * 0.7).setAlpha(1).setFlipY(fxRand() < 0.5);
  }

  // 序列帧的灰度版，染成别的元素色用。第一次用到时在内存里转一份，不占安装包
  grey(from, to) {
    const tx = this.scene.textures;
    if (tx.exists(to)) return to;
    const src = tx.get(from).getSourceImage(), c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const q = c.getContext('2d', { willReadFrequently: true });
    q.drawImage(src, 0, 0);
    const im = q.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) d[i] = d[i + 1] = d[i + 2] = min(255, 70 + d[i + 1] * .62 + d[i + 2] * .3);
    q.putImageData(im, 0, 0);
    const { width, height } = tx.getFrame(from, 0);
    tx.addSpriteSheet(to, c, { frameWidth: width, frameHeight: height });
    return to;
  }

  // 所有武器画完之后：没在喷的收起来，余火继续烧
  end() {
    for (const [weapon, pair] of this.map) {
      let on = false;
      for (const s of pair) {
        if (!s) continue;
        if (s.used) on = true; else s.hide();
        s.used = false;
      }
      if (!on && this.scene.weapons.owned.get(weapon.id) !== weapon) { for (const s of pair) if (s) s.destroy(); this.map.delete(weapon); }
    }
    const dt = this.dt, slow = exp(-4.5 * dt);
    this.licks.forEachActive((p) => {
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) { this.licks.release(p); return; }
      p.vx *= slow; p.vy *= slow;
      p.x += p.vx * dt;
      p.y += (p.vy - 34 * k) * dt; // 越烧越往上飘
      p.rotation += p.spin * dt;
      p.setFrame(p.kind * STAGES + floor(k * STAGES))
        .setScale(p.size * (min(1, 0.7 + p.age * 5) + 0.2 * k))
        .setAlpha(0.92 - 0.5 * k)
        .setTint(cool(p.hue, min(1, 0.15 + k)));
    });
  }
}
