// 主动技能说明（主角按钮 ES-MAIN-01：从暂停页点开看；12-24 以前开的局：主动专精教学 ES-ACT-01，Codex 第四轮评审：首次学会时暂停并播放可跳过短片，提供重看）。
// 启动参数：{ cfg（config/actives.js MAIN_ACTIVES 或 config/specs.js ACTIVE_SPECS 一项）, onClose }。
// 「短片」先做成功能占位：一段循环的示意动画（主角 + 小怪，风把怪往外推 / 寒潮把怪冻住）+ 文字说明，正式演出交给 Codex。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';

const ADD = Phaser.BlendModes.ADD;
const DEMO_Y = 560;
// 示意动画里小怪怎么动：推开 / 停住 / 聚成一团 / 其余 = 挨打变淡
const MOVE = { gale: 'push', armor: 'push', wave: 'push', bulwark: 'push', frost: 'stop', storm: 'stop', abyss: 'pull' };

export class ActiveTipScene extends Phaser.Scene {
  constructor() {
    super('ActiveTip');
  }

  create(data) {
    const cfg = data.cfg;
    this.cfg = cfg;
    this.onClose = data.onClose;
    this.closed = false;
    this.openedAt = this.time.now;
    const cx = GAME_WIDTH / 2;
    const color = HEX[cfg.el];
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.94).setOrigin(0, 0).setInteractive();
    this.add.text(cx, 220, '主动技能', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0.5);
    this.add.text(cx, 290, cfg.name, { fontFamily: FONT, fontSize: '56px', fontStyle: 'bold', color: '#' + color.toString(16).padStart(6, '0') })
      .setOrigin(0.5).setPadding(24).setShadow(0, 0, '#' + color.toString(16).padStart(6, '0'), 18, false, true);

    // 示意动画：中间主角，周围一圈小怪
    this.demo = { t: 0, color };
    this.hero = this.add.circle(cx, DEMO_Y, 18, 0xffffff, 1);
    this.ring = this.add.image(cx, DEMO_Y, 'ring').setBlendMode(ADD).setTint(color).setAlpha(0);
    this.mobs = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      return { a, o: this.add.circle(0, 0, 11, 0xd06070, 1) };
    });
    this.add.text(cx, 790, cfg.tip.replace(/ /g, '\u00a0'), { // 不间断空格：不然数字后面的空格会提前折行，剩半行空着
      fontFamily: FONT, fontSize: '27px', color: CSS.uiText, lineSpacing: 10,
      wordWrap: { width: GAME_WIDTH - 120, useAdvancedWrap: true },
    }).setOrigin(0.5, 0);

    const ok = this.add.text(cx, GAME_HEIGHT - 170, '知道了', {
      fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiAccent, backgroundColor: '#1a1f33', padding: { x: 60, y: 18 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    ok.on('pointerup', () => this.close());
    const skip = this.add.text(GAME_WIDTH - 30, 60, '跳过 ›', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim, padding: { x: 16, y: 10 } })
      .setOrigin(1, 0).setInteractive({ useHandCursor: true });
    skip.on('pointerup', () => this.close());
  }

  close() {
    if (this.closed || this.time.now - this.openedAt < 250) return;
    this.closed = true;
    Sound.play('pick');
    if (this.onClose) this.onClose();
  }

  // 2.4 秒一个循环：怪往里走 → 施放 → 风：被推出去 / 冰：冻住变蓝 → 复位
  update(_, delta) {
    const d = this.demo;
    d.t = (d.t + delta / 1000) % 2.4;
    const t = d.t;
    const cx = GAME_WIDTH / 2;
    const cast = t >= 1.0;
    const k = cast ? Math.min(1, (t - 1.0) / 0.35) : 0;
    const move = MOVE[this.cfg.active];
    for (const m of this.mobs) {
      let r = 190 - Math.min(1, t / 1.0) * 90; // 走近
      let col = 0xd06070, x = Math.cos(m.a), y = Math.sin(m.a) * 0.75, fade = 1;
      if (cast && move === 'push') r = 100 + k * 120;
      else if (cast && move === 'stop') { r = 100; col = this.cfg.active === 'frost' ? 0x9fdcff : 0xc79aff; }
      else if (cast && move === 'pull') { r = 100; x = x * (1 - k * 0.75) + k * 1.3; y *= 1 - k * 0.75; }
      else if (cast) { r = 100; fade = 1 - k * 0.65; }
      m.o.setPosition(cx + x * r, DEMO_Y + y * r).setFillStyle(col, fade);
    }
    if (move === 'pull') this.ring.setPosition(cx + 130, DEMO_Y);
    const ringOn = cast && t < 1.6;
    this.ring.setAlpha(ringOn ? 0.7 * (1 - (t - 1.0) / 0.6) : 0)
      .setScale(this.cfg.active === 'gale' ? (240 + k * 80) / 128 : (100 + k * 500) / 128)
      .setRotation(t * 8);
  }
}
