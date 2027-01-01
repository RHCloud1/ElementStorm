// 实验场面板（T-089，只在测试版）：从「技」面板右上角进入。选场景、种子、地块开关，按当前配装或清空重开，复制 / 载入配置。
// 配装在「技」面板里选；这里只管场景和重开。外观是功能占位（交给 Codex）。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { LAB_SCENES, LAB_SCENE_IDS, LAB_SEED } from '../config/lab.js';
import { labConfig, encodeLab, decodeLab, startLab } from '../systems/lab.js';
import { snapshot } from '../systems/run-save.js';
import { Save } from '../systems/save.js';
import { newSeed } from '../core/rng.js';

export class LabScene extends Phaser.Scene {
  constructor() {
    super('Lab');
  }

  create() {
    this.gs = this.scene.get('Game');
    const old = this.gs.labCfg;
    this.sel = { scene: old ? old.scene : 'single', seed: old ? old.seed : LAB_SEED, terrain: old ? old.terrain !== false : true };
    this.msg = '';
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.96).setOrigin(0).setInteractive();
    this.layer = this.add.container(0, 0);
    this.draw();
  }

  draw() {
    const L = this.layer;
    L.removeAll(true);
    const cx = GAME_WIDTH / 2;
    const text = (y, s, size, color, bold) => { const t = this.add.text(cx, y, s, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color, align: 'center' }).setOrigin(0.5); if (t.width > 680) t.setScale(680 / t.width); L.add(t); return t; };
    text(56, '测试 · 实验场', 34, CSS.uiAccent, true);
    text(96, this.gs.lab ? '不扣能量、不发奖励、不影响进度和存档' : '进入时会先保存当前这一局，之后可以在主菜单继续', 20, CSS.uiDim);
    let y = 170;
    const row = LAB_SCENE_IDS.filter((id) => LAB_SCENES[id].row);
    for (const id of LAB_SCENE_IDS) {
      const d = LAB_SCENES[id];
      if (d.row) continue;
      this.btn(cx, y, 640, 74, d.name, this.sel.scene === id, () => { this.sel.scene = id; }, d.desc);
      y += 86;
    }
    row.forEach((id, i) => this.btn(cx + ((i % 3) - 1) * 216, y + Math.floor(i / 3) * 80, 208, 74, LAB_SCENES[id].name, this.sel.scene === id, () => { this.sel.scene = id; }, LAB_SCENES[id].desc)); // 新怪一排三场
    y += Math.ceil(row.length / 3) * 80 + 6;
    y += 6;
    this.btn(cx - 163, y, 314, 60, `种子 ${this.sel.seed}`, false, () => { this.sel.seed = LAB_SEED; this.msg = '已恢复默认种子'; });
    this.btn(cx + 163, y, 314, 60, '换一个种子', false, () => { this.sel.seed = newSeed(); });
    y += 74;
    this.btn(cx, y, 640, 60, `元素地块：${this.sel.terrain ? '开' : '关'}${LAB_SCENES[this.sel.scene].tiles ? '' : '（这个场景没有）'}`, this.sel.terrain, () => { this.sel.terrain = !this.sel.terrain; });
    y += 96;
    this.btn(cx, y, 640, 76, '开始 / 重开（保留当前配装）', true, () => this.start(true));
    y += 90;
    this.btn(cx, y, 640, 62, '清空配装重开（只留起始技能 Lv1）', false, () => this.start(false));
    y += 78;
    this.btn(cx - 163, y, 314, 60, '复制种子和配置', false, () => { this.copy(); });
    this.btn(cx + 163, y, 314, 60, '从剪贴板载入', false, () => { this.paste(); });
    y += 84;
    this.btn(cx - 163, y, 314, 60, '选技能', false, () => this.scene.start('Debug'));
    this.btn(cx + 163, y, 314, 60, this.gs.lab ? '退出实验场' : '返回游戏', false, () => (this.gs.lab ? this.quit() : this.close()));
    if (this.msg) text(y + 62, this.msg, 21, CSS.gold);
  }

  btn(x, y, w, h, label, on, fn, sub) {
    const c = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, w, h, on ? HEX.uiPanel2 : HEX.uiPanel, 0.96).setStrokeStyle(on ? 3 : 2, on ? HEX.uiAccent : HEX.uiBorder, 1);
    const t = this.add.text(0, sub ? -13 : 0, label, { fontFamily: FONT, fontSize: '25px', fontStyle: 'bold', color: on ? CSS.uiAccent : CSS.uiText }).setOrigin(0.5);
    if (t.width > w - 24) t.setScale((w - 24) / t.width);
    c.add([bg, t]);
    if (sub) c.add(this.add.text(0, 18, sub, { fontFamily: FONT, fontSize: '18px', color: CSS.uiDim }).setOrigin(0.5));
    let armed = null; // 同一根手指按下、抬起才算
    c.setSize(w, h).setInteractive({ useHandCursor: true });
    c.on('pointerdown', (p) => { armed = p.id; });
    c.on('pointerout', () => { armed = null; });
    c.on('pointerup', (p) => { const ok = armed === p.id && !p.wasCanceled; armed = null; if (!ok) return; fn(); if (this.sys.isActive()) this.draw(); });
    this.layer.add(c);
  }

  config(keep = true) {
    return labConfig(this.gs, { ...this.sel, keep });
  }

  start(keep, cfg = this.config(keep)) {
    const gs = this.gs;
    if (!gs.trial && !gs.run.over) Save.setRun(snapshot(gs), true); // 正式局：和「保存并退出」一样先存好，之后主菜单能继续
    startLab(gs, cfg);
    this.scene.stop();
  }

  // 回到这一局
  close() {
    this.scene.stop();
    this.gs.scene.resume();
  }

  quit() {
    this.gs.scene.stop('Hud');
    this.gs.scene.start('Menu');
    this.scene.stop();
  }

  say(s) {
    this.msg = s;
    if (this.sys.isActive()) this.draw();
  }

  copy() {
    const s = encodeLab(this.config(true));
    const fallback = () => {
      const a = document.createElement('textarea');
      a.value = s;
      a.style.cssText = 'position:fixed;left:-999px;top:0';
      document.body.appendChild(a);
      a.select();
      const ok = document.execCommand('copy');
      a.remove();
      this.say(ok ? '已复制' : '复制失败：这个环境不允许访问剪贴板');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(() => this.say('已复制种子和配置'), fallback);
    else fallback();
    return s;
  }

  paste() {
    const load = (t) => {
      const c = decodeLab(t);
      if (!c) { this.say('没认出实验场配置'); return; }
      this.start(true, c);
    };
    if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(load, () => load(window.prompt('粘贴实验场配置') || ''));
    else load(window.prompt('粘贴实验场配置') || '');
  }
}
