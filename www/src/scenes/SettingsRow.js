// 设置按钮（ES-SET-01）：音效、特效强度（高 / 中 / 低）、震动、伤害数字，两行两列。主界面的设置面板用（暂停菜单有自己的一份）。
// 外观是功能占位（Codex 负责交互体验，可以整体换掉）；点击逻辑只调 Settings。
import { FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Settings } from '../systems/settings.js';
import { Sound } from '../systems/sound.js';
import { panel } from './StormTitle.js';

const ITEMS = [
  { key: 'sfx', label: () => `音效 ${Sound.on ? '开' : '关'}`, tap: () => { Sound.on = !Sound.on; } },
  { key: 'fx', label: () => `特效 ${Settings.fxName}`, tap: () => Settings.cycleFx() },
  { key: 'shake', label: () => `震动 ${Settings.shake ? '开' : '关'}`, tap: () => Settings.toggle('shake') },
  { key: 'numbers', label: () => `伤害数字 ${Settings.numbers ? '开' : '关'}`, tap: () => Settings.toggle('numbers') },
];

// 以 (cx, y) 为中心画两行；返回 { key → container }（测试脚本可以点）
export function drawSettingsRow(scene, cx, y, width = 660) {
  const gap = 16, h = 78;
  const w = (width - gap) / 2;
  const out = {};
  ITEMS.forEach((it, i) => {
    const c = scene.add.container(cx + (i % 2 ? 1 : -1) * (w + gap) / 2, y + (i < 2 ? -1 : 1) * (h + gap) / 2);
    const bg = panel(scene, w, h, 0x182240, 1, 16).setStrokeStyle(2, HEX.uiBorder, 1);
    const t = scene.add.text(0, 0, it.label(), { fontFamily: FONT, fontSize: '27px', color: CSS.uiText }).setOrigin(0.5);
    c.add([bg, t]).setSize(w, h).setInteractive({ useHandCursor: true });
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
