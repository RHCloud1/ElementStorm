// 专精预选（Codex D16 docs/design-review-modes.md，ES-MODE-02）：局外标记一个本局想玩的方向（存档 specPref = 专精键），
// 局内这个专精出现时在融合 / 专精选卡页置顶。只影响排序，不影响掉率；空着也能开局；局内满级并确认后才占名额。
// 和起始元素冲突（起始技能不出专精卡）时提示。界面是功能占位（交给 Codex）。
import { GAME_WIDTH, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { SPECS, ACTIVE_SPECS } from '../config/specs.js';
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { equippedMain, routesOf } from '../config/mains.js';
import { pageBackdrop, takeOpts } from './hub-kit.js';

const ROW_W = 660;
const ROW_H = 74;
const cssOf = (hex) => '#' + hex.toString(16).padStart(6, '0');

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
    this.add.text(cx, 90, '专 精 预 选', { fontFamily: FONT, fontSize: '46px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5);
    this.add.text(cx, 146, '预选只改变排序：这个方向在选卡页排最前面，不影响出现概率、不占名额。\n闯关只能专精一项（无尽两项），局内满级并确认后才算数。', {
      fontFamily: FONT, fontSize: '21px', color: CSS.uiDim, align: 'center', lineSpacing: 6,
    }).setOrigin(0.5);
    const back = this.add.text(20, 52, '‹ 返回', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim, padding: { x: 14, y: 10 } })
      .setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
    back.on('pointerup', () => this.scene.start(this.from));
    const starter = equippedMain(Save);
    const opts = [{ key: null, name: '不预选', desc: '满级时照常出现所有可用的专精', color: HEX.uiBorder }];
    for (const [id, c] of [...Object.entries(SPECS), ...Object.entries(ACTIVE_SPECS)]) {
      const el = ELEMENTS[c.el] || MAIN_ELEMENTS[c.el];
      opts.push({ key: c.key, name: `${WEAPONS[id].name} · ${c.name}`, desc: c.desc, color: el.color, conflict: id === starter });
    }
    const cur = Save.data.specPref || null;
    this.rows = opts.map((o, i) => {
      const y = 210 + i * (ROW_H + 6) + ROW_H / 2;
      const box = this.add.container(cx, y);
      const on = o.key === cur;
      const bg = this.add.rectangle(0, 0, ROW_W, ROW_H, on ? HEX.uiPanel2 : HEX.uiPanel, 0.96).setStrokeStyle(on ? 3 : 2, o.color, on ? 1 : 0.6);
      const name = this.add.text(-ROW_W / 2 + 20, -14, o.name + (on ? '　· 已预选' : ''), { fontFamily: FONT, fontSize: '25px', fontStyle: 'bold', color: o.key ? cssOf(o.color) : CSS.uiText }).setOrigin(0, 0.5);
      // D25：冰 / 风的主动在起始技能上改由觉醒给（冰攻 / 风守），提示走觉醒
      const viaAwaken = o.conflict && routesOf(starter).some((r) => r.tiers[0].active === o.key);
      const tip = viaAwaken ? '是当前起始元素：不出专精卡，满级觉醒选这条主动路线即可获得' : o.conflict ? '是当前起始元素：起始技能不出专精卡，本局不会出现' : o.desc;
      const desc = this.add.text(-ROW_W / 2 + 20, 16, tip, { fontFamily: FONT, fontSize: '18px', color: o.conflict ? '#ffb3b3' : CSS.uiDim }).setOrigin(0, 0.5);
      if (desc.width > ROW_W - 40) desc.setScale((ROW_W - 40) / desc.width);
      box.add([bg, name, desc]).setSize(ROW_W, ROW_H).setInteractive({ useHandCursor: true });
      box.on('pointerup', () => this.pick(o.key));
      return { key: o.key, conflict: !!o.conflict };
    });
  }

  pick(key) {
    Save.data.specPref = key || null;
    Save.markDirty();
    Sound.play('pick');
    this.scene.start(this.from);
  }
}
