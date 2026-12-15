// 元素研修（Codex D16，config/study.js）：主菜单「研修」进入，花金币逐阶强化九种元素的基础伤害。界面是功能占位（交给 Codex）。
// T-015（D18 §5）：上方先列三种材料的库存和来源；每个元素一行：等级 / 当前加成 / 下一步（升级或突破，写清花费和效果）。
//   未开放的突破（非火元素的特性、还没做演出的最终突破）按钮置灰并写原因，点了不扣任何东西。
// 测试脚本：scene.rows（纯数据）、scene.buy(el)、scene.msg。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { STUDY_ELEMENTS, STUDY_MAX, studyLevel, studyBreaks, studyElBonus, studyNext, studyTraitMul, STUDY_TRAITS } from '../config/study.js';
import { MATERIALS } from '../config/endless.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';

const TOP = 352;
const ROW_H = 98;
const MAT_KEYS = ['essence', 'crystal', 'heart'];
const MAT_COLOR = { essence: '#8fd7ff', crystal: '#d4b8ff', heart: '#ff9a7a' };
const MAT_USE = { essence: 'Lv5 突破 · Lv6～10', crystal: 'Lv10 突破 · Lv11～15', heart: '最终突破' };
const cssOf = (hex) => '#' + hex.toString(16).padStart(6, '0');
const costText = (c) => [c.gold ? `${c.gold} 金` : '', ...MAT_KEYS.filter((m) => c[m]).map((m) => `${MATERIALS[m].short} ${c[m]}`)].filter(Boolean).join(' + ');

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
    this.wallet = this.add.text(cx, 122, '', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    // 材料库存 + 来源（T-015：研究院先显示三种材料与来源）
    const g = this.add.graphics();
    g.fillStyle(HEX.uiPanel, 0.95).fillRoundedRect(30, 150, GAME_WIDTH - 60, 160, 16);
    g.lineStyle(2, HEX.uiBorder, 1).strokeRoundedRect(30, 150, GAME_WIDTH - 60, 160, 16);
    this.matTexts = {};
    MAT_KEYS.forEach((m, i) => {
      const x = 30 + ((GAME_WIDTH - 60) / 3) * (i + 0.5);
      this.add.text(x, 178, MATERIALS[m].name, { fontFamily: FONT, fontSize: '22px', color: MAT_COLOR[m] }).setOrigin(0.5);
      this.matTexts[m] = this.add.text(x, 214, '', { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: '#f2f5ff' }).setOrigin(0.5);
      this.add.text(x, 248, MAT_USE[m], { fontFamily: FONT, fontSize: '17px', color: CSS.uiDim }).setOrigin(0.5);
    });
    this.sourceText = this.add.text(cx, 284, '来源：无尽挑战按坚持时长发放（5 分钟起每 5 分钟一档），不随机掉落、不能用金币换', { fontFamily: FONT, fontSize: '18px', color: '#c9d4ee' }).setOrigin(0.5);
    if (this.sourceText.width > GAME_WIDTH - 80) this.sourceText.setScale((GAME_WIDTH - 80) / this.sourceText.width);
    this.msgText = this.add.text(cx, 330, '伤害：Lv1～5 每级 +2%，Lv6～10 每级 +1%（封顶 +15%）；融合技能取两个元素的平均', { fontFamily: FONT, fontSize: '18px', color: CSS.uiDim }).setOrigin(0.5);
    if (this.msgText.width > GAME_WIDTH - 60) this.msgText.setScale((GAME_WIDTH - 60) / this.msgText.width);
    this.msg = null;
    this.layer = [];
    this.render();
  }

  // 做这个元素的下一步（升级 / 突破）；返回是否成功
  buy(el) {
    const r = Save.studyStep(el);
    Sound.play(r.ok ? 'coin' : 'pick');
    const name = (ELEMENTS[el] || MAIN_ELEMENTS[el]).name;
    this.msg = r.ok ? `${name}：${r.step.kind === 'break' ? r.step.label + '完成' : '升到 ' + r.step.label}` : `${name}：${r.reason}（没有扣除）`;
    this.render();
    return r.ok;
  }

  render() {
    for (const o of this.layer) o.destroy();
    this.layer = [];
    const mat = Save.data.materials || {};
    this.wallet.setText(`金币 ${Save.gold}　·　晶核 ${Save.cores}`);
    for (const m of MAT_KEYS) this.matTexts[m].setText(String(mat[m] || 0));
    if (this.msg) {
      this.msgText.setText(this.msg).setColor('#ffd27a').setScale(1);
      if (this.msgText.width > GAME_WIDTH - 60) this.msgText.setScale((GAME_WIDTH - 60) / this.msgText.width);
    }
    const cx = GAME_WIDTH / 2;
    this.rows = STUDY_ELEMENTS.map((el, i) => {
      const e = ELEMENTS[el] || MAIN_ELEMENTS[el];
      const lv = studyLevel(Save, el);
      const step = studyNext(Save, el);
      const bonus = studyElBonus(lv);
      const traitMul = studyTraitMul(Save, el);
      const y = TOP + i * ROW_H + ROW_H / 2;
      const bg = this.add.rectangle(cx, y, 660, ROW_H - 8, HEX.uiPanel, 0.95).setStrokeStyle(2, e.color, 0.6);
      const name = this.add.text(cx - 310, y, e.name, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: cssOf(e.color) }).setOrigin(0, 0.5);
      const trait = STUDY_TRAITS[el] && traitMul > 1 ? ` · ${STUDY_TRAITS[el].name} +${Math.round((traitMul - 1) * 100)}%` : '';
      const head = this.add.text(cx - 250, y - 16, `Lv ${lv}/${STUDY_MAX}　伤害 +${Math.round(bonus * 100)}%${trait}`, { fontFamily: FONT, fontSize: '23px', color: CSS.uiText }).setOrigin(0, 0.5);
      const subText = step.kind === 'max' ? '已全部完成' : step.enabled ? `下一步 ${step.label}：${step.effect}` : `${step.label}：${step.reason}`;
      const sub = this.add.text(cx - 250, y + 18, subText, { fontFamily: FONT, fontSize: '18px', color: step.enabled ? CSS.uiDim : '#ffb38a' }).setOrigin(0, 0.5);
      const maxSub = 330;
      if (sub.width > maxSub) sub.setScale(maxSub / sub.width);
      if (head.width > maxSub + 20) head.setScale((maxSub + 20) / head.width);
      const afford = step.enabled && (step.cost.gold || 0) <= Save.gold && MAT_KEYS.every((m) => (step.cost[m] || 0) <= (mat[m] || 0));
      const label = step.kind === 'max' ? '已满' : !step.enabled ? '未开放' : `${step.kind === 'break' ? '突破 · ' : ''}${costText(step.cost)}`;
      const btn = this.add.text(cx + 314, y, label, {
        fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: afford ? CSS.gold : CSS.uiDim, backgroundColor: step.kind === 'break' && step.enabled ? '#2a1e3a' : '#1a1630', padding: { x: 12, y: 10 },
      }).setOrigin(1, 0.5);
      if (btn.width > 220) btn.setScale(220 / btn.width);
      if (step.kind !== 'max') {
        let armed = null;
        btn.setInteractive({ useHandCursor: true });
        btn.on('pointerdown', (p) => { armed = p.downTime; });
        btn.on('pointerout', () => { armed = null; });
        btn.on('pointerup', (p) => { const ok = armed === p.downTime && !p.wasCanceled; armed = null; if (ok) this.buy(el); });
      }
      this.layer.push(bg, name, head, sub, btn);
      return { el, level: lv, breaks: studyBreaks(Save, el), bonus, traitMul, next: { kind: step.kind, label: step.label, cost: step.cost, enabled: step.enabled, reason: step.reason || null }, afford, button: btn.text };
    });
  }
}
