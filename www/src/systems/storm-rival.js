// 首领争风眼（V3.1 第 13 章「噩梦第二层」；试验玩法 night + storm 都打开、噩梦 2 起）：风眼出来时首领在场，它会先盯一会儿再走过去抢。
//   先走进去 = 风暴照旧归你；打掉它一截血或者把它定住 = 打断，它自己晃一下；被它走到 = 风眼没了，它原地砸一次大的（看得见、躲得开），
//   充能不扣，等一会儿换个地方再出。数在 config/storm.js RIVAL。
/**
 * @module M04
 * @feature ES-STORM-07
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 13 章）
 * @status REVIEW
 * @contract 一个风眼最多争一次；抢走不扣充能；被抢只多一次有预警、走得开的砸地；没打开或不是噩梦 2 时首领走法和原来一样；续局重新来
 * @depends config/storm.js RIVAL, M04/ES-STORM-01, M05/bosses.telegraph, M05/enemy-manager（e.lure）
 * @verify tools/test/check-rival.mjs
 * @evidence pending
 * @completed pending
 */
import { STORM, RIVAL } from '../config/storm.js';
import { THEMES } from '../config/stages.js';
import { Trials } from './trials.js';
import { Sound } from './sound.js';

export class Rival {
  constructor(A) {
    const { gs } = A;
    this.A = A;
    this.on = A.on && !gs.trainArg && !gs.labCfg && !gs.solo && gs.stage.n > THEMES.length * (RIVAL.loop) && Trials.on(gs.run, 'night');
    this.stats = { tries: 0, stolen: 0, broken: 0 };
    this.who = null;
  }

  // 不抢了：首领照旧追主角
  drop() {
    if (this.who && this.who.lure && !this.who.lure.golem) this.who.lure = null;
    this.who = null;
    if (this.A.eye) this.A.eye.rival = null;
  }

  // 风眼在场时每帧一次。返回 true = 刚被抢走
  update(dt, o) {
    if (!this.on) return false;
    const { A } = this, { gs } = A, b = gs.bosses.boss;
    if (!b || b.dead) { if (o.rival) this.drop(); return false; }
    if (!o.rival) {
      if (o.tried || Math.hypot(b.x - o.x, b.y - o.y) > RIVAL.far) return false;
      o.tried = true;
      o.rival = { t: RIVAL.think, hp: 0 };
      this.who = b;
      this.stats.tries++;
      A.say(`${b.def.name}盯上了风眼：抢先走进去，或者打断它`);
      Sound.play('boss');
      return false;
    }
    const r = o.rival;
    if (r.t > 0) {
      r.t -= dt;
      if (r.t <= 0) r.hp = b.hp;
      return false;
    }
    if (!b.lure) b.lure = { x: o.x, y: o.y, s: RIVAL.speed }; // 石巨人正在出招（systems/golem.js）：等它出完再走
    if (r.hp - b.hp >= b.maxHp * RIVAL.cut || b.stun > 0 || b.frozen > 0 || b.airborne > 0) {
      this.stats.broken++;
      this.drop();
      b.stun = Math.max(b.stun || 0, RIVAL.stagger);
      gs.combat.showReaction(b, { name: '打断', css: '#ffe066' });
      A.say('打断了，风眼还在');
      return false;
    }
    if (Math.hypot(b.x - o.x, b.y - o.y) > STORM.eyeR + b.radius * 0.4) return false;
    this.stats.stolen++;
    this.drop();
    gs.bosses.telegraph(b.x, b.y, RIVAL.slam, false);
    A.say('风眼被抢走了：离它远点。充能还在，过一会儿再出');
    return true;
  }
}
