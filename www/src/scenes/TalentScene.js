// 全局天赋界面（ES-TALENT-01）：主菜单「天赋」进入，开局前配置。六条线，每条 + / −，重置免费。外观是功能占位（交给 Codex）。
// 测试脚本：scene.rows（纯数据）、scene.tap(id, +1/-1)、scene.resetAll()。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { TALENT_LINES, TALENT_POINTS, MAX_RANK, TALENT_SETS, OWN_SETS } from '../config/talents.js';
import { Talents, Presets } from '../systems/talents.js';
import { Trials } from '../systems/trials.js';
import { GOLD, pageBackdrop, goldTitle, darkButton, tapper, toast } from './hub-kit.js';

const TOP = 300;
const ROW_H = 132;

export class TalentScene extends Phaser.Scene {
  constructor() {
    super('Talent');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    pageBackdrop(this);
    goldTitle(this, cx, 64, '天 赋', 46);
    const back = this.add.text(20, 64, '‹ 返回', { fontFamily: FONT, fontSize: '26px', color: CSS.uiText, padding: { x: 16, y: 12 } })
      .setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
    back.on('pointerup', () => this.scene.start('Menu'));
    this.points = this.add.text(cx, 150, '', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    this.add.text(cx, 196, `点数来源：每首通一关 +${TALENT_POINTS.perClear}，元素研究每升一级 +${TALENT_POINTS.perResearchLv}；重置免费，开局时生效`, {
      fontFamily: FONT, fontSize: '20px', color: CSS.uiDim, wordWrap: { width: GAME_WIDTH - 80, useAdvancedWrap: true }, align: 'center',
    }).setOrigin(0.5, 0);
    this.layer = [];
    const reset = this.add.text(cx, GAME_HEIGHT - 70, '全部重置', { fontFamily: FONT, fontSize: '28px', color: CSS.uiText, backgroundColor: '#1a1630', padding: { x: 30, y: 14 } })
      .setOrigin(0.5).setInteractive({ useHandCursor: true });
    reset.on('pointerup', () => this.resetAll());
    this.sets = Trials.picked().includes('sets');
    if (this.sets) { // 预设（ES-TALENT-02 试验）：重置挪到左边，右边两个「存成我的」
      reset.setX(132);
      this.savers = Array.from({ length: OWN_SETS }, (_, i) => {
        const b = darkButton(this, 360 + i * 206, GAME_HEIGHT - 70, 194, 60, `存成「我的 ${i + 1}」`, { size: 22 });
        tapper(b.setInteractive({ useHandCursor: true }), () => this.keep(i));
        return b;
      });
    }
    this.render();
  }

  keep(i) {
    const ok = Presets.save(i);
    Sound.play(ok ? 'pick' : 'hit');
    toast(this, ok ? `存好了，点「我的 ${i + 1}」随时换回来` : '还没加点，没有东西可以存');
    this.render();
    return ok;
  }

  wear(alloc) {
    const ok = Presets.wear(alloc);
    if (ok) Sound.play('pick');
    this.render();
    return ok;
  }

  // 五个预设：三套现成的、两套自己的；正在用的描金边
  drawSets() {
    this.setBtns = {};
    const list = [...TALENT_SETS.map((s) => [s.id, s.name, Presets.plan(s.id)]), ...Array.from({ length: OWN_SETS }, (_, i) => ['own' + i, `我的 ${i + 1}`, Presets.mine(i)])];
    list.forEach(([id, name, alloc], k) => {
      const on = Presets.same(alloc), b = darkButton(this, 92 + k * 134, 1132, 126, 60, alloc ? name : '空着', { size: 23, color: on ? GOLD : alloc ? 0x8fa3d8 : 0x4a5578 });
      if (!alloc) b.setAlpha(0.55);
      tapper(b.setInteractive({ useHandCursor: true }), () => (alloc ? this.wear(alloc) : toast(this, '还没存过：加好点以后点右下角存一套')));
      this.layer.push(b);
      this.setBtns[id] = b;
    });
  }

  tap(id, d) {
    const ok = Talents.add(id, d);
    if (ok) Sound.play('pick');
    this.render();
    return ok;
  }

  resetAll() {
    Talents.reset();
    Sound.play('pick');
    this.render();
  }

  render() {
    this.layer.forEach((o) => o.destroy());
    this.layer = [];
    this.points.setText(`可用点数 ${Talents.free()} / 共 ${Talents.earned()}`);
    this.rows = TALENT_LINES.map((l) => ({ id: l.id, name: l.name, rank: Talents.rank(l.id), desc: Talents.rank(l.id) ? l.desc(Talents.rank(l.id)) : `每级：${l.desc(1)}` }));
    this.rows.forEach((r, i) => {
      const y = TOP + i * ROW_H;
      const bg = this.add.rectangle(GAME_WIDTH / 2, y + ROW_H / 2 - 8, GAME_WIDTH - 60, ROW_H - 16, HEX.uiPanel, 0.95).setStrokeStyle(2, r.rank ? HEX.uiAccent : HEX.uiBorder, 1);
      const t = this.add.text(50, y + 10, `${r.name}　${r.rank} / ${MAX_RANK}`, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: r.rank ? CSS.uiAccent : CSS.uiText });
      const d = this.add.text(50, y + 58, r.desc, { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim });
      if (d.width > 440) d.setScale(440 / d.width);
      this.layer.push(bg, t, d);
      for (const [dx, label, step] of [[-170, '−', -1], [-82, '+', 1]]) {
        const can = step > 0 ? r.rank < MAX_RANK && Talents.free() > 0 : r.rank > 0;
        const b = this.add.text(GAME_WIDTH + dx, y + ROW_H / 2 - 8, label, { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: can ? CSS.uiText : CSS.uiDim, backgroundColor: '#1a1630', padding: { x: 22, y: 4 } })
          .setOrigin(0.5).setAlpha(can ? 1 : 0.4);
        if (can) { b.setInteractive({ useHandCursor: true }); b.on('pointerup', () => this.tap(r.id, step)); }
        this.layer.push(b);
      }
    });
    if (this.sets) this.drawSets();
  }
}
