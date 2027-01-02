// 黑洞（公共类）：一个会吸怪的圆。普通暗、极寒奇点（冰暗）、虚空龙卷都用它；以后做黑洞样子的技能也用它，别再各写一份。
// 负责人 12-24：「被引力捕获之后 小怪失去碰撞体积 现在明显感觉吸到的怪都被卡在外面进不去了」「那种把怪慢慢吸的动不了的感觉还是要有」
//   「黑洞的伤害我觉得也可以按离黑洞中心的距离改动」「做成一个类的 后续这种黑洞形态的技能其实都可以继承」。
//
//   外圈 R 以内吸得到，中间是黑球（R × core）。吸力和伤害用同一条曲线（config/pull.js）：黑球里最强，越往外越弱。
//   1. 拉：往正中间拉，一边绕着转；× 韧性。拉不动的只是走得歪一点、慢一点，身子照旧，照样咬人、照样走得出去。
//   2. 抓住：吸力比它走路快 = 抓住了。走不动、不咬人、推不走，绕着黑球一圈圈慢慢往里沉（sink），黑洞飘到哪跟到哪；
//      身子不占地方（别的怪能从它身上过去），所以装得下多少只不看黑洞多大。
//   3. 掉进黑球：停在黑球里自己的位置（每只离中心不一样远，不会全叠成一个点）。
//   4. 黑洞没了：身子在一秒里慢慢长回来，一堆怪自己散开，不会一下子弹开（systems/enemy-manager.js、config/pull.js BODY）。
//   5. 伤害：hurtK(e) = 黑球里 near 倍、外圈边上 far 倍。按怪的身体离中心最近的地方算，首领个子大，贴着黑球就吃满。
//
// 接到一个技能上：
//   constructor：this.hole = new BlackHole(this, { core: 0.35, swirl: 1.3, sink: 0.5, spin: 0.8, near: 1.5, far: 0.6 });
//   每帧：       this.hole.at(x, y, 外圈半径).suck(dt, 黑球里的吸力);
//   打伤害：     this.hit(e, dmg * this.hole.hurtK(e), ...);      往中间猛拽一把：this.hole.gather(e, 几成);
// 有一条规则不一样，就 class XxxHole extends BlackHole，只覆盖那一个方法（例：voidorb.js 的 VoidHole 只改了 force）。
/**
 * @module M03
 * @feature ES-HOLE-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只挪怪、记「抓住 / 身子多大 / 走不动」，不扣血；首领抓不住；浮空和冲刺中的怪不管；伤害倍数只由距离决定
 * @depends M01/config.pull, M05/enemy-manager（room / roomTo / pin / covered）、setTenacity
 * @verify tools/test/check-hole.mjs
 * @evidence pending
 * @completed pending
 */
import { pullAt } from '../config/pull.js';

const SEAT = 0.66; // 掉进黑球的怪最远停在黑球半径的几成处；再往里也不绕着转了

export class BlackHole {
  constructor(skill, set = {}) {
    this.skill = skill;   // 放出它的技能（WeaponBase）
    this.x = 0;
    this.y = 0;
    this.R = 0;           // 外圈半径（这一刻，展开和收起时会变小）
    this.full = 0;        // 外圈半径（完全展开时）
    this.vx = 0;          // 黑洞自己飘的速度，抓住的怪跟着走
    this.vy = 0;
    this.core = 0.35;     // 黑球半径 ÷ 外圈半径
    this.swirl = 0;       // 没抓住的绕着转多快（× 这里的吸力）：外面慢、里面快
    this.sink = 1;        // 抓住的往里沉多快（× 这里的吸力）：小于 1 = 慢慢沉，看得见它被一点点拖进去
    this.spin = 0;        // 抓住的绕着转多快（× 这里的吸力）
    this.boss = false;    // 首领拉不拉得动（拉得动也抓不住）
    this.lock = false;    // 掉进黑球的完全锁住，击退也推不动
    this.cover = false;   // 画面上黑球盖住掉进去的怪 → 小怪的血条不画
    this.near = 1;        // 伤害倍数：黑球里
    this.far = 1;         // 伤害倍数：外圈边上
    this.calm = 0.2;      // 抓住的怪不咬人（秒，每帧续）
    Object.assign(this, set);
    this._near = [];
  }

  // 挪到这里；full、vx、vy 不写就是「没有在变大变小、没有在飘」
  at(x, y, R, full = R, vx = 0, vy = 0) {
    this.x = x;
    this.y = y;
    this.R = R;
    this.full = full;
    this.vx = vx;
    this.vy = vy;
    return this;
  }

  // 离中心 d 处的吸力是最强时的几成
  k(d) { return pullAt(d, this.R * this.core, this.R); }

  // 吸力另外乘多少（研修、专精……），要的话子类覆盖：force(怪, 离中心多远)
  force() { return 1; }

  // 掉进黑球以后停在离中心多远：按出生编号分，均匀铺开，同一局重来也一样
  seat(e) { return e.boss ? 0 : this.full * this.core * SEAT * Math.sqrt((e.serial * 0.618034) % 1); }

  // 吸一帧。帧太长就拆成 1/60 秒一步：一步跨太大，转着圈的怪会往外漂，30 帧要多花近一成时间才吸到位（T-187）
  suck(dt, pull) {
    const n = Math.max(1, Math.round(dt * 60));
    for (let i = 0; i < n; i++) this.step(dt / n, pull);
  }

  step(dt, pull) {
    const ball = this.full * this.core;
    for (const e of this.skill.ctx.grid.queryCircle(this.x, this.y, this.R, this._near)) {
      if (e.dead || e.airborne > 0 || e.dashing || (e.boss && !this.boss)) continue;
      const dx = this.x - e.x;
      const dy = this.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const k = this.k(d);
      if (k <= 0) continue;
      const cc = e.ccMul ?? 1;
      const v = pull * k * cc * this.force(e, d);
      const walk = e.speed * (e.slowMul ?? 1);
      const held = v >= walk;
      const mine = held && !e.boss; // 抓住了；首领拉得动、抓不住
      const inside = mine && d < ball;
      // 往里拉：抓住的拉到自己的位置为止，没抓住的一直往正中间拉（飞快的怪在黑球里也要一路逆着吸力走）
      const left = Math.max(0, d - (mine ? this.seat(e) : 0));
      let go = Math.min(left, v * (mine ? this.sink : 1) * dt);
      if (inside && this.lock) go += (left - go) * Math.min(1, cc * 6 * dt) * 0.5;
      e.x += (dx / d) * go;
      e.y += (dy / d) * go;
      const turn = mine ? this.spin : this.swirl;
      if (turn > 0 && d > ball * SEAT) {
        const sw = Math.min(d * 0.5, v * turn * dt);
        e.x += (-dy / d) * sw;
        e.y += (dx / d) * sw;
      }
      if (mine) e.roomTo = 0; // 抓住的不占地方；没抓住的身子照旧
      e.covered = inside && this.cover;
      if (!held) continue;
      const kb = inside && this.lock ? 0 : 0.5;
      e.kbX *= kb;
      e.kbY *= kb;
      if (!mine) continue;
      e.harmlessT = Math.max(e.harmlessT || 0, this.calm);
      e.x += this.vx * dt;
      e.y += this.vy * dt;
      e.pin = true;
    }
  }

  // 往中间猛拽一把：走完剩下路程的几成（× 韧性，离得越远拽得越少）。拽得动返回 true
  gather(e, part) {
    const dx = this.x - e.x;
    const dy = this.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const go = Math.max(0, d - this.seat(e)) * part * (e.ccMul ?? 1) * this.k(d);
    e.x += (dx / d) * go;
    e.y += (dy / d) * go;
    return go > 0;
  }

  // 黑洞打它乘几倍：身体离中心最近的地方越靠里越疼，和吸力同一条曲线
  hurtK(e) {
    const d = Math.max(0, Math.hypot(e.x - this.x, e.y - this.y) - (e.radius || 0));
    return this.far + (this.near - this.far) * this.k(d);
  }
}
