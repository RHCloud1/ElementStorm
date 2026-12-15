// 暂停菜单（HUD 右上暂停按钮打开）：继续 / 保存并退出（下次在主菜单"继续"）/ 放弃本局（按失败结算后回主菜单）。
import { GAME_WIDTH, GAME_HEIGHT, FONT, DEBUG_PANEL } from '../config/game.js';
import { Save } from '../systems/save.js';
import { drawLoadout } from './Loadout.js';
import { Sound } from '../systems/sound.js';
import { drawSettingsRow } from './SettingsRow.js';
import { HEX, CSS } from '../config/palette.js';

const ADD = Phaser.BlendModes.ADD;

export class PauseScene extends Phaser.Scene {
  constructor() {
    super('Pause');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    const gs = this.scene.get('Game');
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.95).setOrigin(0, 0).setInteractive();
    drawLoadout(this, gs, 32, true);
    this.add.image(cx, 400, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.4, 1.2).setAlpha(0.14);
    this.add.text(cx, 400, '暂 停', {
      fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(28).setShadow(0, 0, CSS.uiAccent, 20, false, true);
    if (gs && gs.stage) {
      this.add.text(cx, 472, `${gs.stage.solo ? '无尽挑战' : `第 ${gs.stage.n} 关`} · ${gs.stage.title || gs.stage.name}`, { fontFamily: FONT, fontSize: '26px', color: CSS.uiDim }).setOrigin(0.5);
    }
    // T-020：容量说明（和选卡页同一份文字）
    const cap = gs && gs.upgrades && gs.upgrades.capText ? gs.upgrades.capText() : null;
    if (cap) {
      this.capLabel = this.add.text(cx, 494, `${cap.line}\n${cap.why}`, { fontFamily: FONT, fontSize: '20px', color: cap.st.blocked ? '#ffd27a' : CSS.uiDim, align: 'center', lineSpacing: 4 }).setOrigin(0.5, 0);
      if (this.capLabel.width > GAME_WIDTH - 40) this.capLabel.setScale((GAME_WIDTH - 40) / this.capLabel.width);
    }
    // 主动专精教学重看（ES-ACT-01）
    const act = gs && gs.actives && gs.actives.cfg;
    if (act) {
      this.add.text(cx, 568, `重看主动技能说明：${act.name} ›`, { fontFamily: FONT, fontSize: '24px', color: CSS.uiAccent, padding: { x: 20, y: 10 } })
        .setOrigin(0.5).setInteractive({ useHandCursor: true })
        .on('pointerup', () => gs.openActiveTip(act, true));
    }
    this.button(cx, 640, '继续游戏', true, () => {
      this.scene.stop();
      gs.scene.resume();
    });
    this.button(cx, 770, '保存并退出', false, () => {
      this.scene.stop();
      gs.saveAndQuit();
    });
    this.add.text(cx, 830, '下次在主菜单点"继续"接着玩', { fontFamily: FONT, fontSize: '21px', color: CSS.uiDim }).setOrigin(0.5);
    this.button(cx, 930, '放弃本局', false, () => {
      this.scene.stop();
      gs.toMenu();
    });
    // 音效开关
    const sfx = this.button(cx, 1050, `音效：${Sound.on ? '开' : '关'}`, false, () => {
      Sound.on = !Sound.on;
      sfx.list[1].setText(`音效：${Sound.on ? '开' : '关'}`);
      Sound.play('pick');
    });
    // 特效强度 / 震动 / 伤害数字（ES-SET-01）
    this.settingsRow = drawSettingsRow(this, cx, 1160);
    // 性能面板开关（ES-PERF-03，只在测试版）
    if (DEBUG_PANEL) {
      const label = () => `性能面板（测试版）：${Save.data.perfHud ? '开' : '关'}`;
      this.perfToggle = this.add.text(cx, 1236, label(), { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim, padding: { x: 20, y: 8 } })
        .setOrigin(0.5).setInteractive({ useHandCursor: true });
      this.perfToggle.on('pointerup', () => { Save.data.perfHud = !Save.data.perfHud; Save.markDirty(); this.perfToggle.setText(label()); });
    }
  }

  button(x, y, text, primary, fn) {
    const c = this.add.container(x, y);
    const color = primary ? HEX.uiAccent : HEX.uiBorder;
    const bg = this.add.rectangle(0, 0, primary ? 400 : 340, primary ? 100 : 80, primary ? HEX.uiPanel2 : HEX.uiPanel, 0.95).setStrokeStyle(primary ? 3 : 2, color, 1);
    const label = this.add.text(0, 0, text, {
      fontFamily: FONT, fontSize: primary ? '36px' : '28px', fontStyle: primary ? 'bold' : 'normal', color: primary ? CSS.uiAccent : CSS.uiText,
    }).setOrigin(0.5);
    c.add([bg, label]).setSize(primary ? 400 : 340, primary ? 100 : 80).setInteractive({ useHandCursor: true });
    let armed = false;
    c.on('pointerdown', () => { armed = true; c.setScale(0.97); });
    c.on('pointerout', () => { armed = false; c.setScale(1); });
    c.on('pointerup', () => {
      c.setScale(1);
      if (!armed) return;
      armed = false;
      fn();
    });
    return c;
  }
}
