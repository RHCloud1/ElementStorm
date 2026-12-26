/**
 * 画面清爽（T-105，V3.1；试验玩法 clear，默认关）：后期满屏特效时先看得清自己和大数字。只改怎么画，不碰伤害、命中、逻辑随机。
 *   主角：在自己的技能特效上面再盖一层本体和深色轮廓（敌方子弹、预警仍在更上面）。
 *   贴身的光斑：离主角 NEAR 以内的友方闪光调暗，越近越暗。
 *   飘字：同一只怪短时间内的暴击合成一个（还带感叹号）；新出的字和别的字叠在一起就往上错开。
 * @module M06
 * @feature ES-CLEAR-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 关着的时候一个对象都不建；开着也不改结算（同种子的结算指纹一样）
 * @depends systems/trials.js（clear）, entities/player.js（sprite）, systems/combat.js（flash / showNumber / showReaction）
 * @verify tools/test/check-perf.mjs（clear）
 * @evidence pending
 * @completed pending
 */
import { DEPTH } from '../config/game.js';

const NEAR = 120;      // 离主角这么近的光斑开始调暗
const DIM = 0.35;      // 正好在主角身上时剩多少
const GAP_X = 74, GAP_Y = 30; // 两个字的中心近过这个数算叠在一起
const TRIES = 4;       // 最多往上错几格

export class Clarity {
  constructor(scene, player) {
    this.player = player;
    const of = player.sprite;
    this.rim = scene.add.image(0, 0, of.texture.key).setDepth(DEPTH.effect + 0.4).setTintFill(0x05030d).setAlpha(0.6);
    this.body = scene.add.image(0, 0, of.texture.key).setDepth(DEPTH.effect + 0.5);
    this.moved = 0;  // 错开过几次（测试脚本读取）
    this.dimmed = 0;
  }

  update() {
    const s = this.player.sprite, on = this.player.alive && s.visible;
    for (const o of [this.rim, this.body]) {
      o.setVisible(on);
      if (!on) continue;
      if (o.texture !== s.texture || o.frame !== s.frame) o.setTexture(s.texture.key, s.frame.name);
      o.setPosition(s.x, s.y).setRotation(s.rotation).setFlipX(s.flipX).setOrigin(s.originX, s.originY);
    }
    if (!on) return;
    this.rim.setScale(s.scaleX * 1.09, s.scaleY * 1.07).setAlpha(0.6 * s.alpha);
    this.body.setScale(s.scaleX, s.scaleY).setAlpha(0.72 * s.alpha);
  }

  // 友方光斑的透明度乘多少
  dim(x, y) {
    const d = Math.hypot(x - this.player.x, y - this.player.y);
    if (d >= NEAR) return 1;
    this.dimmed++;
    return DIM + (1 - DIM) * (d / NEAR);
  }

  // 给一个新出的字找个不叠的高度；pools = 现在飘着的字
  place(t, pools) {
    const hit = (y) => {
      let bad = false;
      for (const p of pools) p.forEachActive((o) => { if (o !== t && o.life > 0.15 && Math.abs(o.x - t.x) < GAP_X && Math.abs(o.y - y) < GAP_Y) bad = true; });
      return bad;
    };
    let y = t.y;
    for (let i = 0; i < TRIES && hit(y); i++) y -= GAP_Y;
    if (y !== t.y) { t.setY(y); this.moved++; }
  }
}
