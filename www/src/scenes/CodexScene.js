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
import { RESEARCH_ELEMENTS, TITLES } from '../config/research.js';
import { STORMS, STORM_ALTS } from '../config/storm.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { pageBackdrop, goldTitle, dialogFrame, closeOut, closeText, goldButton, darkButton, tapper, fit, toast } from './hub-kit.js';
import { Book, BOOK_MAX } from '../systems/book.js';
import { CHARACTERS } from '../config/characters.js';
import { HUD_ELEMENT_FRAME } from './SkillBar.js';
import { Atlas } from '../systems/atlas.js';
import { openEnemy, openElement, openReaction, openFusion, borrow } from './codex-atlas.js';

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
    if (Trials.picked().includes('book') || Book.list.length) tabs.push({ id: 'book', name: '收藏' }); // 收藏构筑（ES-BOOK-01 试验）
    if (Atlas.on()) tabs.splice(5, 0, { id: 'elements', name: '元素' }); // 图鉴详情（ES-CODEX-02 试验）
    this.bookBox = null;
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
    const at = this.registry.get('codex-at'); // 从「去哪刷」定位出去的，回来还在原来那一页（ES-LOOT-01 试验）
    this.registry.remove('codex-at');
    this.whereBox = null;
    this.showTab((data && data.tab) || (at && this.tabTexts[at.tab] ? at.tab : 'reactions'));
    if (at && at.tab === this.tab && at.page) { this.page = Math.min(at.page, this.pages - 1); this.render(); }
  }

  btn(x, y, text, fn, align) {
    const b = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '26px', color: CSS.uiText, padding: { x: 16, y: 12 } })
      .setOrigin(align === 'left' ? 0 : 0.5, 0.5).setInteractive({ useHandCursor: true });
    if (align === 'left') b.setX(20);
    b.on('pointerup', fn);
    return b;
  }

  rowsOf(tab) {
    if (tab === 'book') return Book.list.map((b) => ({ title: (b.on ? '★ ' : '') + Book.title(b), hint: b.on ? '下一局提示' : '点开', found: true, sub: this.bookLine(b), fn: () => this.openBook(b) }));
    if (tab === 'elements') {
      return [...Object.keys(ELEMENTS), ...Object.keys(MAIN_ELEMENTS)].filter((el, i, a) => a.indexOf(el) === i && HUD_ELEMENT_FRAME[el] !== undefined).map((el) => { const d = Atlas.element(el), n = d.recipes.filter((r) => r.found).length; return { title: d.name, found: true, hint: `合成过 ${n} / ${d.recipes.length}`, sub: d.intel.length ? `适合：${d.intel.join('、')}` : '看配方、反应和觉醒', fn: () => openElement(this, el) }; });
    }
    if (tab !== 'research') {
      const ask = Atlas.on() ? { enemies: openEnemy, reactions: openReaction, fusions: openFusion }[tab] : null;
      return Codex.entries(tab).map((e) => ({
        fn: ask && (e.found || tab === 'reactions') ? () => ask(this, e.id) : null,
        title: e.found ? e.name : '？？？', hint: e.hint || (ask && e.found ? '点开 ›' : ''), sub: e.found ? e.sub : null, found: e.found,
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
        for (const g of Research.gifts(el)) (by[g.lv] = by[g.lv] || []).push(g.text.replace('训练场能试刻印', '试刻印').replace('会出现', '') + word[g.state]);
        return { title: `${(ELEMENTS[el] || MAIN_ELEMENTS[el]).name} · 研究 Lv${lv}`, found: true, hint: nx ? `经验 ${k(Research.xp(el))} / ${k(nx.at)}` : `经验 ${k(Research.xp(el))}（满级）`,
          sub: Object.entries(by).map(([n, list]) => `Lv${n} ${list.join('、')}`).join('　'), fn: lv >= 6 ? () => this.openStudy(el) : null };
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
    else if (tab === 'book') this.progress.setText(this.all.length ? `收藏了 ${this.all.length} / ${BOOK_MAX} 套 · 点一套看看` : '打完一局，在结算页左上角点「收藏这套」');
    else if (tab === 'elements') this.progress.setText('点一种元素看配方，也能带去训练场试');
    else {
      const p = Codex.progress(tab);
      this.progress.setText(`已发现 ${p.found} / ${p.total}`);
    }
    this.render();
  }

  bookLine(b) {
    const el = Book.mainEl(b), name = (e) => (ELEMENTS[e] || MAIN_ELEMENTS[e] || {}).name || e, ch = CHARACTERS[b.char];
    return `主角 ${name(el)}${ch ? ` · ${ch.name}` : ''} · 第 ${b.stage} 关${b.won ? '通关' : ''} ${Math.floor(b.time / 60)} 分 ${b.time % 60} 秒`;
  }

  // 研究奖励能换的两样（试验 study）：Lv6 风暴用哪一种样子、Lv9 称号戴不戴
  openStudy(el, still = false) {
    const lv = Research.level(el), info = ELEMENTS[el] || MAIN_ELEMENTS[el], H = 640, alt = !!Research.alts()[el], worn = Research.title();
    const again = () => this.openStudy(el, true), shut = () => { if (this.bookBox) { closeOut(this, this.bookBox); this.bookBox = null; } };
    if (this.bookBox) this.bookBox.destroy();
    this.still = still;
    const { layer, cx, top, w } = dialogFrame(this, H, `${info.name} · 研究 Lv${lv}`);
    this.still = false;
    this.bookBox = layer;
    this.studyHits = {};
    const say = (y, str, size, color) => { const t = this.add.text(cx, y, str, { fontFamily: FONT, fontSize: size + 'px', color, align: 'center' }).setOrigin(0.5); layer.add(fit(t, w - 60)); };
    const put = (id, x, y, bw, label, sub, on, fn) => { const c = on ? 0xf0cd8a : 0x7f8aa8, b = darkButton(this, x, y, bw, 92, label, { sub, size: 27, color: c }); tapper(b.setInteractive({ useHandCursor: true }), () => { Sound.play('pick'); fn(); again(); }, b.bg, c); layer.add(b); this.studyHits[id] = { x, y }; };
    say(top + 108, `这种风暴用哪个样子${Trials.picked().includes('storm') ? '' : '（要打开「元素风暴」）'}`, 23, CSS.uiText);
    put('base', cx, top + 176, w - 70, STORMS[el].name + (alt ? '' : ' ✓'), STORMS[el].tip, !alt, () => Research.setAlt(el, false));
    put('alt', cx, top + 280, w - 70, STORM_ALTS[el].name + (alt ? ' ✓' : ''), STORM_ALTS[el].tip, alt, () => Research.setAlt(el, true));
    say(top + 372, '称号（写在主界面角色名牌上面）', 23, CSS.uiText);
    if (lv >= 9) { const on = !!worn && worn.el === el; put('title', cx, top + 440, w - 70, TITLES[el] + (on ? ' ✓' : ''), on ? '点一下摘下' : '点一下戴上', on, () => Research.setTitle(on ? null : el)); }
    else say(top + 430, `「${TITLES[el]}」：研究到 Lv9`, 24, CSS.uiDim);
    say(top + H - 104, '下一局开局生效', 20, CSS.uiDim);
    closeText(this, layer, cx, top + H - 52, () => { shut(); this.showTab('research'); });
  }

  // 一套收藏：想学的元素能换，每个目标能单独关，选中的那套下一局打 ★
  openBook(b, still = false) {
    const all = [...Object.keys(ELEMENTS), ...Object.keys(MAIN_ELEMENTS)].filter((el, i, a) => a.indexOf(el) === i && HUD_ELEMENT_FRAME[el] !== undefined), H = 610 + b.goals.length * 78;
    const again = () => { this.showTab('book'); this.openBook(b, true); }, shut = () => { if (this.bookBox) { closeOut(this, this.bookBox); this.bookBox = null; } };
    if (this.bookBox) this.bookBox.destroy();
    this.still = still;
    const { layer, cx, top, w } = dialogFrame(this, H, null);
    this.still = false;
    this.bookBox = layer;
    const say = (y, str, size, color) => { const t = this.add.text(cx, y, str, { fontFamily: FONT, fontSize: size + 'px', color, align: 'center' }).setOrigin(0.5); layer.add(fit(t, w - 60)); return t; };
    say(top + 50, Book.title(b), 32, CSS.gold).setFontStyle('bold');
    say(top + 96, this.bookLine(b), 22, CSS.uiDim);
    say(top + 142, '想学的元素（点一下换掉或加上）', 22, CSS.uiText);
    const step = 66, x0 = cx - ((all.length - 1) * step) / 2;
    this.bookHits = { els: {}, goals: [] };
    all.forEach((el, i) => {
      const on = b.els.includes(el), main = el === Book.mainEl(b), x = x0 + i * step, y = top + 196;
      const ring = this.add.circle(x, y, 29, 0x141d38, 1).setStrokeStyle(3, main ? 0xffffff : on ? 0xf0cd8a : 0x3a4566, 1);
      const img = this.add.image(x, y, 'hud-elements', HUD_ELEMENT_FRAME[el]).setDisplaySize(44, 44).setAlpha(on ? 1 : 0.28);
      if (!main) ring.setInteractive({ useHandCursor: true }).on('pointerup', () => { Sound.play('pick'); Book.setEl(b, el); again(); });
      layer.add([ring, img]);
      this.bookHits.els[el] = { x, y };
    });
    b.goals.forEach((g, i) => {
      const d = Book.goal(b, g), y = top + 290 + i * 78, state = !d.ok ? '这个版本没有了' : g.off ? '不提示' : d.live ? '★ 提示' : '缺元素';
      const btn = darkButton(this, cx, y, w - 70, 66, `${g.k === 'fusion' ? '融合' : '觉醒'} · ${d.name}　${state}`, { size: 25, color: d.live ? 0xf0cd8a : 0x7f8aa8 });
      if (d.ok) tapper(btn.setInteractive({ useHandCursor: true }), () => { Sound.play('pick'); Book.setGoal(b, g); again(); }, btn.bg, d.live ? 0xf0cd8a : 0x7f8aa8);
      layer.add(btn);
      this.bookHits.goals.push({ x: cx, y, state });
    });
    const lend = Atlas.on(), y1 = top + H - 230;
    const use = goldButton(this, cx, y1, w - 160, 84, b.on ? '不再提示' : '下一局照这套提示', { size: 32 });
    tapper(use.setInteractive({ useHandCursor: true }), () => { Book.use(b, !b.on); shut(); this.showTab('book'); toast(this, b.on ? '下一局相关的卡会标 ★，出什么卡不变' : '不提示了'); }, use.bg, 0xf0cd8a);
    if (lend) { // 借去训练场（ES-CODEX-02 试验）
      const go = darkButton(this, cx - 130, y1 + 90, 240, 60, '借去训练场', { size: 24 });
      tapper(go.setInteractive({ useHandCursor: true }), () => borrow(this, b), go.bg, 0xf0cd8a);
      layer.add(go);
      this.bookHits.lend = go;
    }
    const del = darkButton(this, lend ? cx + 130 : cx, y1 + 90, 240, 60, '删掉这套', { size: 24, color: 0xff9a8a });
    tapper(del.setInteractive({ useHandCursor: true }), () => { Book.remove(b); shut(); this.showTab('book'); }, del.bg, 0xff9a8a);
    layer.add([use, del]);
    this.bookHits.use = { x: cx, y: y1 };
    this.bookHits.del = { x: lend ? cx + 130 : cx, y: y1 + 90 };
    closeText(this, layer, cx, top + H - 48, () => { shut(); this.showTab('book'); });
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
      if (r.fn) bg.setInteractive({ useHandCursor: true }).on('pointerup', () => { Sound.play('pick'); r.fn(); });
      if (r.fn) fit(t, GAME_WIDTH - 110 - Math.min(300, h.width));
      if (s.width > GAME_WIDTH - 100) s.setScale((GAME_WIDTH - 100) / s.width);
      if (h.width > 300) h.setScale(300 / h.width);
      this.layer.push(bg, t, h, s);
    });
    this.pager.setText(`${this.page + 1} / ${this.pages}`);
  }
}
