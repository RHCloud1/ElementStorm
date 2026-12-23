// 清场阶段（负责人 12-24：所有的怪都死了再通关，不是关底首领一死就通关）。
// 关底首领被击败（run.sweep = true，systems/bosses.js）→ 不再刷普通怪、精英和新的随机事件；场上剩下的怪照常追过来，
// 被甩到屏幕外的会挪回屏幕边（spawner.recycle），全部打完 run.victory = true（GameScene 结算）。
// 这段时间主角照样会死、能复活；分裂精英裂出来的小怪也要打完。中途退出再继续：剩下的怪按种类和数量放回屏幕边，不会白捡通关。
/**
 * @module M05
 * @feature ES-SWEEP-01
 * @owner Claude（主要开发者，直接推 main；规则负责人定）
 * @status REVIEW
 * @contract 主线 / 每日挑战 / 训练场的关底首领死后才进入；场上还有怪就不通关，没有怪的那一帧通关；清场阶段不出新怪；
 *           快照存剩余怪（种类、数量、精英词缀），读档放回来；无尽没有关底首领，不受影响
 * @depends M05/BossDirector.onKill makeElite, M05/Spawner.ringPoint, M08/run-save
 * @verify tools/test/check-sweep.mjs
 * @evidence pending
 * @completed pending
 */
import { SPAWN, enemyHpMul, enemyDmgMul } from '../config/enemies.js';

export class Sweep {
  constructor(gs) {
    this.gs = gs;
    this.total = 0; // 进入清场时有多少只（HUD 进度条）
  }

  get on() {
    return !!this.gs.run.sweep;
  }

  get left() {
    return this.gs.enemies.count;
  }

  // 每帧（GameScene.step，所有伤害结算之后）：打完了就通关
  update() {
    const run = this.gs.run;
    if (!run.sweep || run.victory) return;
    const n = this.left;
    this.total = Math.max(this.total, n);
    if (n === 0) run.victory = true;
  }

  // 快照：剩下的怪 [种类, 数量]，精英单独记词缀
  saveState() {
    if (!this.on) return undefined;
    const mobs = {};
    const elites = [];
    for (const e of this.gs.enemies.list) {
      if (e.dead || e.boss) continue;
      if (e.elite) elites.push([e.typeId, e.affixes || []]);
      else mobs[e.typeId] = (mobs[e.typeId] || 0) + 1;
    }
    return { mobs, elites, total: this.total };
  }

  loadState(s) {
    if (!s || !this.on) return;
    const { spawner, enemies, bosses, run } = this.gs;
    const hp = enemyHpMul(run.time), dmg = enemyDmgMul(run.time);
    for (const [id, n] of Object.entries(s.mobs || {})) {
      for (let i = 0; i < n; i++) {
        const p = spawner.ringPoint();
        enemies.spawn(id, p.x, p.y, hp, dmg);
      }
    }
    for (const [id, affixes] of s.elites || []) bosses.makeElite(id, spawner.ringPoint(0, 0, SPAWN.elite), affixes);
    this.total = Math.max(s.total || 0, this.left);
  }
}
