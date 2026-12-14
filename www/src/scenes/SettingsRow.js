// 设置按钮行（ES-SET-01）：特效强度（高 / 中 / 低）、震动、伤害数字。暂停菜单和主菜单的设置面板共用。
// 外观是功能占位（Codex 负责交互体验，可以整体换掉）；点击逻辑只调 Settings。
import { FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Settings } from '../systems/settings.js';
import { Sound } from '../systems/sound.js';

const ITEMS = [
  { key: 'fx', label: () => `特效 ${Settings.fxName}`, tap: () => Settings.cycleFx() },
  { key: 'shake', label: () => `震动 ${Settings.shake ? '开' : '关'}`, tap: () => Settings.toggle('shake') },
  { key: 'numbers', label: () => `伤害数字 ${Settings.numbers ? '开' : '关'}`, tap: () => Settings.toggle('numbers') },
];

// 在 (cx, y) 居中画一行；返回 { key → container }（测试脚本可以点）
export function drawSettingsRow(scene, cx, y, width = 660) {
  const gap = 12;
  const w = (width - gap * (ITEMS.length - 1)) / ITEMS.length;
  const out = {};
  ITEMS.forEach((it, i) => {
    const x = cx - width / 2 + w / 2 + i * (w + gap);
    const c = scene.add.container(x, y);
    const bg = scene.add.rectangle(0, 0, w, 72, HEX.uiPanel, 0.95).setStrokeStyle(2, HEX.uiBorder, 1);
    const t = scene.add.text(0, 0, it.label(), { fontFamily: FONT, fontSize: '25px', color: CSS.uiText }).setOrigin(0.5);
    c.add([bg, t]).setSize(w, 72).setInteractive({ useHandCursor: true });
    let armed = false;
    c.on('pointerdown', () => { armed = true; c.setScale(0.97); });
    c.on('pointerout', () => { armed = false; c.setScale(1); });
    c.on('pointerup', () => {
      c.setScale(1);
      if (!armed) return;
      armed = false;
      it.tap();
      t.setText(it.label());
      Sound.play('pick');
    });
    c.tapSetting = () => { it.tap(); t.setText(it.label()); };
    out[it.key] = c;
  });
  return out;
}
