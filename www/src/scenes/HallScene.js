// 圣所（ES-HALL-01 试验，数据在 systems/hall.js）：上面一圈七张图，修得越多越亮；下面是收集架。点一张图看还差什么、能直接去。
// 测试脚本：scene.nodes[i]、scene.shelfBtns[id]、scene.box（弹窗）、scene.go（去这张图）。
/**
 * @module M07
 * @feature ES-HALL-01.v
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只画，不写存档；没解锁的图写怎么解锁
 * @depends M11/hall, M07/hub-kit hub-icons
 * @verify tools/test/check-hall.mjs
 * @evidence pending
 * @completed pending
 */
import { GAME_WIDTH as W, FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Hall } from '../systems/hall.js';
import { vistaDisc } from './hub-icons.js';
import { panel } from './StormTitle.js';
import { GOLD, pageBackdrop, pageHeader, backButton, goldTitle, tapper, fit, dialogFrame, closeOut, closeText, goldButton } from './hub-kit.js';

const CX = W / 2, CY = 500, RX = 236, RY = 216, TAU = Math.PI * 2;

export class HallScene extends Phaser.Scene {
  constructor() { super('Hall'); }

  create() {
    this.box = null;
    pageBackdrop(this);
    pageHeader(this);
    backButton(this, () => this.scene.start('Menu'));
    goldTitle(this, CX, 134, '圣 所', 44);
    this.say(CX, 186, '你走过的地方会慢慢亮起来', 21, '#aebbd4');
    const R = Hall.regions(), at = (i) => { const a = -Math.PI / 2 + (i / R.length) * TAU; return { x: CX + Math.cos(a) * RX, y: CY + Math.sin(a) * RY }; };
    // 修好的步数越多，连到中间的线越亮
    const g = this.add.graphics();
    R.forEach((r, i) => { const p = at(i); g.lineStyle(2 + r.n * 1.5, r.n ? GOLD : 0x3a4566, r.n ? 0.25 + r.n * 0.16 : 0.5).lineBetween(CX, CY, p.x, i ? p.y : p.y + 118); });
    this.add.image(CX, CY, 'glow').setTint(0xffc46b).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(260, 260).setAlpha(0.15 + Hall.total() / 200);
    this.add.image(CX, CY, vistaDisc(this, 7)).setDisplaySize(170, 170);
    this.say(CX, CY + 104, `修复 ${Hall.total()}%`, 25, CSS.gold, true);
    this.nodes = R.map((r, i) => this.node(r, at(i)));
    this.shelf();
  }

  say(x, y, str, size, color, bold = false, ox = 0.5) {
    return this.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color }).setOrigin(ox, 0.5).setStroke('#0a0d20', bold ? 5 : 3);
  }

  node(r, p) {
    const c = this.add.container(p.x, p.y), lit = 0.3 + r.n * 0.175, ring = this.add.graphics();
    const im = this.add.image(0, 0, vistaDisc(this, r.i)).setDisplaySize(112, 112).setTint(Phaser.Display.Color.GetColor(255 * lit, 255 * lit, 255 * Math.min(1, lit + 0.08)));
    for (let k = 0; k < 4; k++) { const a = -Math.PI / 2 + k * (TAU / 4) + 0.1; ring.lineStyle(6, r.steps[k].done ? GOLD : 0x2a3350, r.steps[k].done ? 1 : 0.9).beginPath().arc(0, 0, 63, a, a + TAU / 4 - 0.2).strokePath(); }
    const name = this.say(0, 82, r.name, 21, r.n === 4 ? CSS.gold : '#e6ecfa', true), state = this.say(0, 106, r.open ? r.state : '还没解锁', 18, r.n ? '#ffd9a0' : '#8c98b8');
    c.add([im, ring, name, state]).setSize(140, 200).setInteractive({ useHandCursor: true });
    tapper(c, () => { Sound.play('pick'); this.open(r); });
    return c;
  }

  open(r) {
    if (this.box) this.box.destroy();
    const { layer, cx, top, w } = dialogFrame(this, 640, r.name, { color: r.accent }), put = (o) => { layer.add(o); return o; };
    this.box = layer;
    put(this.say(cx, top + 102, r.open ? r.state : '还没解锁', 24, '#ffd9a0'));
    // 这张图的规律；打赢过首领再多一句这里变成什么样了（ES-HALL-02）
    if (r.open) [[r.law, '#aebbd4'], [r.after, '#bfe6c4']].forEach(([t, css], k) => { if (t) put(fit(this.say(cx, top + 144 + k * 34, t, 21, css), w - 60)); });
    r.steps.forEach((s, k) => {
      const y = top + 236 + k * 58;
      put(this.say(cx - w / 2 + 60, y, `${s.done ? '✓' : '○'}　${s.name}`, 26, s.done ? CSS.gold : '#dbe4f8', s.done, 0));
      if (s.more) put(this.say(cx + w / 2 - 60, y, s.more, 21, '#aebbd4', false, 1));
    });
    if (r.open) {
      const go = goldButton(this, cx, top + 504, 380, 76, r.n < 4 ? '去这张图' : '再去看看', { size: 30 });
      tapper(go.setInteractive({ useHandCursor: true }), () => { Sound.play('pick'); this.scene.start('Menu', { stage: r.stage }); });
      this.go = put(go);
    } else { this.go = null; put(this.say(cx, top + 504, `先打过第 ${r.stage - 1} 关`, 23, '#aebbd4')); }
    closeText(this, layer, cx, top + 592, () => { closeOut(this, layer); this.box = null; });
  }

  shelf() {
    const rows = Hall.shelf(), bw = 326, bh = 78;
    this.say(CX, 842, '收集架', 27, CSS.gold, true);
    this.shelfBtns = {};
    rows.forEach((s, i) => {
      const c = this.add.container(CX + (i % 2 ? 1 : -1) * (bw / 2 + 8), 912 + Math.floor(i / 2) * (bh + 10)), k = s.total ? s.found / s.total : 0, full = k >= 1, bg = panel(this, bw, bh, 0x101a38, 0.94, 16).setStrokeStyle(2, full ? GOLD : 0x44527a, 0.9), bar = this.add.graphics();
      bar.fillStyle(0x070b18, 1).fillRoundedRect(-bw / 2 + 20, 14, bw - 40, 10, 5);
      if (k > 0) bar.fillStyle(full ? GOLD : 0x8fb4ff, 1).fillRoundedRect(-bw / 2 + 20, 14, Math.max(10, (bw - 40) * k), 10, 5);
      c.add([bg, bar, fit(this.say(-bw / 2 + 20, -13, s.name, 24, full ? CSS.gold : '#e6ecfa', true, 0), 180), this.say(bw / 2 - 20, -13, `${s.found} / ${s.total}`, 22, full ? CSS.gold : '#aebbd4', false, 1)]).setSize(bw, bh);
      if (s.tab) { c.setInteractive({ useHandCursor: true }); tapper(c, () => { Sound.play('pick'); this.scene.start('Codex', { tab: s.tab }); }, bg, full ? GOLD : 0x44527a); }
      this.shelfBtns[s.id] = c;
    });
  }
}
