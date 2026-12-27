// 图鉴 + 元素研究界面（ES-CODEX-01 / ES-LAB-01）：主菜单「图鉴」进入。分页列表，外观是功能占位（交给 Codex）。
// 标签：反应 / 融合 / 形态 / 怪物 / 遗物 / 研究。未发现的条目名字显示「？？？」，只给元素提示。
// 测试脚本：scene.showTab(id)、scene.rows（当前页的纯数据）、scene.page / scene.pages。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { CODEX_CATS } from '../config/codex.js';
import { Codex } from '../systems/codex.js';
import { Research } from '../systems/research.js';
import { Trials } from '../systems/trials.js';
import { RESEARCH_ELEMENTS } from '../config/research.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { pageBackdrop, goldTitle } from './hub-kit.js';

const PER_PAGE = 10;
const ROW_H = 92;
const TOP = 250;
const k = (n) => (n >= 100000 ? `${Math.round(n / 10000)}万` : String(Math.round(n))); // 不写小数（ES-NUM-02）

export class CodexScene extends Phaser.Scene {
  constructor() {
    super('Codex');
  }

  create(data) {
    const cx = GAME_WIDTH / 2;
    pageBackdrop(this);
    goldTitle(this, cx, 64, '图 鉴', 46);
    this.btn(60, 64, '‹ 返回', () => this.scene.start('Menu'), 'left');
    const tabs = [...CODEX_CATS, { id: 'research', name: '研究' }];
    const w = (GAME_WIDTH - 40) / tabs.length;
    this.tabTexts = {};
    tabs.forEach((t, i) => {
      const x = 20 + w / 2 + i * w;
      const b = this.add.text(x, 160, t.name, { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim, padding: { x: 14, y: 10 } })
        .setOrigin(0.5).setInteractive({ useHandCursor: true });
      b.on('pointerup', () => { Sound.play('pick'); this.showTab(t.id); });
      this.tabTexts[t.id] = b;
    });
    this.progress = this.add.text(cx, 210, '', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0.5);
    this.layer = [];
    this.pager = this.add.text(cx, GAME_HEIGHT - 60, '', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim }).setOrigin(0.5);
    this.btn(140, GAME_HEIGHT - 60, '‹ 上一页', () => this.turn(-1));
    this.btn(GAME_WIDTH - 140, GAME_HEIGHT - 60, '下一页 ›', () => this.turn(1));
    this.showTab((data && data.tab) || 'reactions');
  }

  btn(x, y, text, fn, align) {
    const b = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '26px', color: CSS.uiText, padding: { x: 16, y: 12 } })
      .setOrigin(align === 'left' ? 0 : 0.5, 0.5).setInteractive({ useHandCursor: true });
    if (align === 'left') b.setX(20);
    b.on('pointerup', fn);
    return b;
  }

  rowsOf(tab) {
    if (tab !== 'research') {
      return Codex.entries(tab).map((e) => ({
        title: e.found ? e.name : '？？？', hint: e.hint, sub: e.found ? e.sub : null, found: e.found,
        mark: tab === 'routes' ? e.sub : null,
      }));
    }
    return RESEARCH_ELEMENTS.map((el) => {
      const lv = Research.level(el);
      const nx = Research.nextOf(el);
      const un = Research.unlocksOf(el);
      const pending = un.find((u) => !u.done);
      if (Trials.picked().includes('study')) { // 研究奖励（T-128，试验）
        const word = { got: '✓', ready: '✓', locked: '', todo: '（还没做）' }, by = {};
        for (const g of Research.gifts(el)) (by[g.lv] = by[g.lv] || []).push(g.text + word[g.state]);
        return { title: `${(ELEMENTS[el] || MAIN_ELEMENTS[el]).name} · 研究 Lv${lv}`, found: true, hint: nx ? `经验 ${k(Research.xp(el))} / ${k(nx.at)}` : `经验 ${k(Research.xp(el))}（满级）`,
          sub: Object.entries(by).map(([n, list]) => `Lv${n} ${list.join('、')}`).join('　') };
      }
      const done = un.filter((u) => u.done).map((u) => u.text);
      return {
        title: `${(ELEMENTS[el] || MAIN_ELEMENTS[el]).name} · 研究 Lv${lv}`, found: true,
        hint: nx ? `经验 ${k(Research.xp(el))} / ${k(nx.at)}` : `经验 ${k(Research.xp(el))}（满级）`,
        sub: [done.length ? `已解锁：${done.join('、')}` : '', pending ? `Lv${pending.lv} 解锁：${pending.text}` : ''].filter(Boolean).join('　') || null,
      };
    });
  }

  showTab(tab) {
    this.tab = tab;
    this.page = 0;
    for (const [id, t] of Object.entries(this.tabTexts)) t.setColor(id === tab ? CSS.uiAccent : CSS.uiDim).setFontStyle(id === tab ? 'bold' : 'normal');
    this.all = this.rowsOf(tab);
    if (tab === 'research') this.progress.setText(`研究等级合计 ${Research.totalLevels()} · 每局按元素造成的有效伤害积累经验`);
    else {
      const p = Codex.progress(tab);
      this.progress.setText(`已发现 ${p.found} / ${p.total}`);
    }
    this.render();
  }

  turn(d) {
    const pages = Math.max(1, Math.ceil(this.all.length / PER_PAGE));
    this.page = (this.page + d + pages) % pages;
    Sound.play('pick');
    this.render();
  }

  render() {
    this.layer.forEach((o) => o.destroy());
    this.layer = [];
    this.pages = Math.max(1, Math.ceil(this.all.length / PER_PAGE));
    this.rows = this.all.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE);
    this.rows.forEach((r, i) => {
      const y = TOP + i * ROW_H;
      const bg = this.add.rectangle(GAME_WIDTH / 2, y + ROW_H / 2 - 6, GAME_WIDTH - 60, ROW_H - 12, r.found ? HEX.uiPanel2 : HEX.uiPanel, r.found ? 0.95 : 0.6)
        .setStrokeStyle(2, r.found ? HEX.uiBorder : HEX.uiPanel, 1);
      const t = this.add.text(50, y + 8, r.title, { fontFamily: FONT, fontSize: '27px', fontStyle: 'bold', color: r.found ? CSS.uiText : CSS.uiDim });
      const h = this.add.text(GAME_WIDTH - 50, y + 12, r.hint || '', { fontFamily: FONT, fontSize: '21px', color: CSS.uiDim }).setOrigin(1, 0);
      const subText = r.mark || r.sub;
      const s = this.add.text(50, y + 46, subText || '', { fontFamily: FONT, fontSize: '20px', color: r.found ? '#d4b8ff' : CSS.uiDim });
      if (s.width > GAME_WIDTH - 100) s.setScale((GAME_WIDTH - 100) / s.width);
      if (h.width > 300) h.setScale(300 / h.width);
      this.layer.push(bg, t, h, s);
    });
    this.pager.setText(`${this.page + 1} / ${this.pages}`);
  }
}
