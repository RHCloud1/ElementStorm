// 元素研修（Codex D16，config/study.js）：主菜单「研修」进入，花金币逐阶强化九种元素的基础伤害。界面是功能占位（交给 Codex）。
// 测试脚本：scene.rows（纯数据）、scene.buy(el)。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { STUDY, STUDY_ELEMENTS, studyTier } from '../config/study.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';

const TOP = 230;
const ROW_H = 96;
const cssOf = (hex) => '#' + hex.toString(16).padStart(6, '0');

export class StudyScene extends Phaser.Scene {
  constructor() {
    super('Study');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 1).setOrigin(0, 0);
    this.add.text(cx, 64, '元 素 研 修', { fontFamily: FONT, fontSize: '46px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5);
    const back = this.add.text(20, 64, '‹ 返回', { fontFamily: FONT, fontSize: '26px', color: CSS.uiText, padding: { x: 16, y: 12 } })
      .setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
    back.on('pointerup', () => this.scene.start('Menu'));
    this.gold = this.add.text(cx, 140, '', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    this.add.text(cx, 182, `每阶该元素技能基础伤害 +${STUDY.perTier * 100}%，最高 ${STUDY.maxTier} 阶；融合技能取两个元素的平均。金币也用于清场和复活`, {
      fontFamily: FONT, fontSize: '19px', color: CSS.uiDim, wordWrap: { width: GAME_WIDTH - 60, useAdvancedWrap: true }, align: 'center',
    }).setOrigin(0.5, 0);
    this.layer = [];
    this.render();
  }

  buy(el) {
    const ok = Save.buyStudy(el, STUDY.costs, STUDY.maxTier);
    Sound.play(ok ? 'coin' : 'pick');
    this.render();
    return ok;
  }

  render() {
    for (const o of this.layer) o.destroy();
    this.layer = [];
    this.gold.setText(`金币 ${Save.gold}`);
    const cx = GAME_WIDTH / 2;
    this.rows = STUDY_ELEMENTS.map((el, i) => {
      const e = ELEMENTS[el] || MAIN_ELEMENTS[el];
      const tier = studyTier(Save, el);
      const cost = tier < STUDY.maxTier ? STUDY.costs[tier] : null;
      const y = TOP + i * ROW_H + ROW_H / 2;
      const bg = this.add.rectangle(cx, y, 660, ROW_H - 8, HEX.uiPanel, 0.95).setStrokeStyle(2, e.color, 0.6);
      const name = this.add.text(cx - 310, y, e.name, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: cssOf(e.color) }).setOrigin(0, 0.5);
      const pips = this.add.text(cx - 240, y, '◆'.repeat(tier) + '◇'.repeat(STUDY.maxTier - tier) + `　+${Math.round(tier * STUDY.perTier * 100)}%`, { fontFamily: FONT, fontSize: '24px', color: CSS.uiText }).setOrigin(0, 0.5);
      const can = cost !== null && Save.gold >= cost;
      const btn = this.add.text(cx + 310, y, cost === null ? '已满' : `${cost} 金币`, {
        fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: can ? CSS.gold : CSS.uiDim, backgroundColor: '#1a1630', padding: { x: 16, y: 10 },
      }).setOrigin(1, 0.5);
      if (cost !== null) btn.setInteractive({ useHandCursor: true }).on('pointerup', () => this.buy(el));
      this.layer.push(bg, name, pips, btn);
      return { el, tier, cost };
    });
  }
}
