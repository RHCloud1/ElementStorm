// 元素护体（负责人 2026-12-25：「挂机其实没关系 但是不能一个元素就挂机 最好是几个元素一起能挂机」）。
// 站定 WARD.still 秒后，身上的元素绕着主角转起来护住他：少受伤、慢慢回血；一走动就散。
//   层数看身上有几种不同的元素（resonance.kinds）：第 WARD.from 种起一种一层，WARD.max 种封顶。一两种元素没有，所以单个元素照样挂不住。
//   只管站着的时候：做成一直生效的话，正常走位也会变得太简单（机器人第 4 关 189 局死 48 → 6，实测，docs/design-main-element.md 第七节）。
//   关底首领打得比它回的快得多，照样要躲。
// 外观：一种元素一颗小光点，绕脚下转，颜色是那种元素的；不画圈、不挡怪。
/**
 * @module M03
 * @feature ES-WARD-01
 * @owner Claude（主要开发者，直接推 main；数值 REVIEW）
 * @status REVIEW
 * @contract 站定才有、走动立刻没有；一两种元素没有任何加成；融合用掉的元素照算；12-25 以前按老规则开的局没有；断愈时不回血
 * @depends config/resonance WARD, M03/ResonanceSystem.kinds, entities/player.ward, M07/HudScene.showDiscovery, PauseScene
 * @verify tools/test/check-ward.mjs、balance-afk.mjs、balance-intel.mjs（@afk=0.75）
 * @evidence docs/design-main-element.md 第七节
 * @completed pending
 */
import { WARD, wardTier } from '../config/resonance.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';
import { num } from '../core/num.js';

const RX = 58, RY = 26, FEET = 24; // 光点绕脚下转的椭圆

export class Ward {
  constructor(gs) {
    this.gs = gs;
    this.tier = 0;    // 现在几层（站不站着都算）
    this.still = 0;   // 站了几秒
    this.kinds = 0;
    this.show = 0;    // 光点的浓淡 0～1
    this.t = 0;
    this.dots = [];
  }

  get on() { return this.tier > 0 && this.still >= WARD.still; }

  // 例如 "受到的伤害 -32%，每秒回 64 点生命"（写实际点数，不写带小数的百分比）
  text(n = this.tier) {
    return `受到的伤害 -${Math.round(WARD.dr * n * 100)}%，每秒回 ${num(this.gs.player.stats.maxHp * WARD.regen * n)} 点生命`;
  }

  update(dt, dir) {
    const gs = this.gs, kinds = gs.resonance.kinds;
    if (kinds !== this.kinds) {
      const fresh = !this.kinds, n = gs.run.rules < 2 ? 0 : wardTier(kinds); // fresh：刚开局 / 刚读档，不提示
      if (n && !this.tier && !fresh && gs.onDiscover) gs.onDiscover('元素护体：站着不动时少受伤、慢慢回血'); // 一局只说一次，加层不再弹（层数看暂停页）；弹多了会把首次提示往后挤
      this.kinds = kinds;
      this.tier = n;
    }
    this.still = dir.x || dir.y ? 0 : this.still + dt;
    const on = this.on;
    gs.player.ward = on ? { dr: WARD.dr * this.tier, regen: WARD.regen * this.tier } : null;
    this.draw(dt, on && gs.player.alive);
  }

  draw(dt, on) {
    this.show = Math.max(0, Math.min(1, this.show + (on ? dt : -dt) * 4));
    if (!this.show && !this.dots.length) return;
    const gs = this.gs, els = gs.resonance.els, p = gs.player;
    this.t += dt;
    for (let i = 0; i < Math.max(els.length, this.dots.length); i++) {
      let d = this.dots[i];
      if (!d) d = this.dots[i] = gs.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD);
      const el = els[i] && (ELEMENTS[els[i]] || MAIN_ELEMENTS[els[i]]);
      d.setVisible(!!el && this.show > 0);
      if (!el || !this.show) continue;
      const a = this.t * 1.6 + (i / els.length) * Math.PI * 2;
      d.setTint(els[i] === 'void' ? el.core : el.color).setPosition(p.x + Math.cos(a) * RX, p.y + FEET + Math.sin(a) * RY)
        .setDepth(Math.sin(a) > 0 ? DEPTH.player + 1 : DEPTH.player - 1).setScale(44 / 128).setAlpha(this.show);
    }
  }
}
