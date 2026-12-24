// 觉醒预选（原「专精预选」，Codex D16 docs/design-review-modes.md，ES-MODE-02；12-24 觉醒和专精合成一个，ES-MAIN-01）：
// 局外标记一个本局想玩的觉醒（存档 specPref = 觉醒键），局内它出现时在融合 / 觉醒选卡页置顶。只影响排序，不影响掉率；空着也能开局。
// 一个技能一行，左甲右乙。界面是功能占位（交给 Codex）。
import { GAME_WIDTH, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { SPECS, AWAKEN_B } from '../config/specs.js';
import { RUN_CAPS } from '../config/upgrades.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { pageBackdrop, takeOpts, goldTitle, readable } from './hub-kit.js';

const ROW_W = 680;
const ROW_H = 98;
const NONE_H = 72;
const GAP = 8;

export class SpecPrefScene extends Phaser.Scene {
  constructor() {
    super('SpecPref');
  }

  init(data) {
    this.from = takeOpts(this, data).from || 'Menu'; // 从哪一页进来的，返回 / 选完回哪一页
  }

  create() {
    const cx = GAME_WIDTH / 2;
    pageBackdrop(this);
    goldTitle(this, cx, 90, '觉 醒 预 选', 44);
    this.add.text(cx, 146, `预选只改变排序：选中的觉醒在选卡页排最前面，不影响出现概率。\n每个技能满级后可以觉醒一次，两种里选一种；一局最多 ${RUN_CAPS.stage.specs} 个（无尽 ${RUN_CAPS.endless.specs} 个）。`, {
      fontFamily: FONT, fontSize: '21px', color: CSS.uiDim, align: 'center', lineSpacing: 6,
    }).setOrigin(0.5);
    const back = this.add.text(20, 52, '‹ 返回', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim, padding: { x: 14, y: 10 } })
      .setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
    back.on('pointerup', () => this.scene.start(this.from));
    const top = 210, half = (ROW_W - GAP) / 2;
    this.rows = [this.cell({ key: null, name: '不预选', desc: '满级时照常出现所有可用的觉醒', color: HEX.uiBorder }, cx, top + NONE_H / 2, ROW_W, NONE_H)];
    Object.keys(SPECS).forEach((id, i) => {
      const y = top + NONE_H + GAP + i * (ROW_H + GAP) + ROW_H / 2;
      [SPECS[id], AWAKEN_B[id]].forEach((c, k) => {
        const el = ELEMENTS[c.el] || MAIN_ELEMENTS[c.el];
        this.rows.push(this.cell({ key: c.key, name: `${el.name} · ${c.name}`, desc: c.desc, color: el.color }, cx + (k ? 1 : -1) * (half + GAP) / 2, y, half, ROW_H));
      });
    });
  }

  cell(o, x, y, w, h) {
    const on = o.key === (Save.data.specPref || null);
    const box = this.add.container(x, y), left = -w / 2 + 14;
    const bg = this.add.rectangle(0, 0, w, h, on ? HEX.uiPanel2 : HEX.uiPanel, 0.96).setStrokeStyle(on ? 3 : 2, o.color, on ? 1 : 0.6);
    const name = this.add.text(left, -h / 2 + 8, o.name + (on ? '　已预选' : ''), { fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: o.key ? readable(o.color) : CSS.uiText });
    const desc = this.add.text(left, -h / 2 + 38, o.desc, { fontFamily: FONT, fontSize: '16px', color: CSS.uiDim, lineSpacing: 2, wordWrap: { width: w - 26, useAdvancedWrap: true } });
    const room = h - 44;
    if (desc.height > room) desc.setScale(room / desc.height);
    box.add([bg, name, desc]).setSize(w, h).setInteractive({ useHandCursor: true });
    box.on('pointerup', () => this.pick(o.key));
    return { key: o.key, name: o.name, box };
  }

  pick(key) {
    Save.data.specPref = key || null;
    Save.markDirty();
    Sound.play('pick');
    this.scene.start(this.from);
  }
}
