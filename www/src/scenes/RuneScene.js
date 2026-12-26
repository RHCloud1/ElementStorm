/**
 * 元素核心页（ES-RUNE-01，规则在 config/runes.js、systems/runes.js）：主界面左边进来。
 *   上面三个位置 = 带着的三枚（要不同元素）；中间写选中那一关今天先来哪类怪、怕哪几种元素；下面背包，能按元素筛，绿三角 = 比带着的同元素那枚好。
 *   点一枚开详情：每条词缀几档（◆ 越多越好）、重洗要几枚碎片、和带着的比高多少分、带上 / 卸下、分解（要再点一次确认）。
 *   三个位置满了又没有同元素的，先选换下哪一枚；重洗完新旧两条摆在一起让玩家挑，不挑就是留原来的。
 * 测试脚本：s.slots / s.cells（[{ rune, box }]）、s.filters、s.junkBtn、s.detail（{ rune, lines, main, scrap }）、s.swap、s.choice（{ old, line, keep, take }）。
 * @module M08
 * @feature ES-RUNE-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只画和转发，改存档都走 Runes；花碎片、分解都要点明确的按钮，分解点两次
 * @depends systems/runes.js, systems/rune-art.js, scenes/hub-kit
 * @verify tools/test/check-runes.mjs
 * @evidence pending
 * @completed pending
 */
import { GAME_WIDTH as W, FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { INTEL, intelFor } from '../config/intel.js';
import { RUNE, RUNE_ELEMENTS, elOf, tierOf, runeName, scoreOf, lineText, valueOf } from '../config/runes.js';
import { Save } from '../systems/save.js';
import { Energy } from '../systems/energy.js';
import { Sound } from '../systems/sound.js';
import { Runes } from '../systems/runes.js';
import { runeTex } from '../systems/rune-art.js';
import { shardTex } from '../systems/shard-art.js';
import { HUD_ELEMENT_FRAME } from './SkillBar.js';
import { buyMats } from './buy-mats.js';
import { panel } from './StormTitle.js';
import { GOLD, cssOf, fit, tapper, takeOpts, pageBackdrop, pageHeader, goldTitle, backButton, goldButton, darkButton, dialogFrame, closeText, redDot, toast, intelChip, elementRow } from './hub-kit.js';

const CX = W / 2;
const COLS = 5, ROWS = 4, PAGE = COLS * ROWS;
const GOOD = '#9fe8a8', BAD = '#ffb38a';
const text = (s, x, y, str, size, color, bold = false) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });
const byWorth = (a, b) => b.q - a.q || scoreOf(b) - scoreOf(a) || b.id - a.id;

// 三颗菱形，亮几颗 = 第几档
function pips(s, x, y, step, d = 7) {
  const g = s.add.graphics();
  for (let i = 0; i < 3; i++) {
    const cx = x + i * d * 2.5, on = i < step;
    g.fillStyle(on ? GOLD : 0x3a4466, 1).fillPoints([{ x: cx, y: y - d }, { x: cx + d, y }, { x: cx, y: y + d }, { x: cx - d, y }], true);
  }
  return g;
}

export class RuneScene extends Phaser.Scene {
  constructor() {
    super('Rune');
  }

  init(data) {
    this.stage = takeOpts(this, data).stage || Save.data.lastStage || 1; // 主界面选中的那一关：写它今天先来哪类怪
  }

  create() {
    Object.assign(this, { filter: null, page: 0, body: [], layer: null, detail: null, swap: null, choice: null, matDialog: null, still: false, toastT: null });
    this.newFrom = Runes.data().seen; // 这次进来之前没看过的，格子上点个红点
    Runes.markSeen();
    pageBackdrop(this);
    pageHeader(this);
    backButton(this, () => this.back());
    goldTitle(this, CX, 134, '元 素 核 心', 44);
    text(this, W - 24, 44, '开战前随时能换', 20, '#aebbd4').setOrigin(1, 0.5);
    this.intelRow(196);
    this.render();
  }

  // 返回：先关最上面的弹窗，再回主界面（安卓返回键也走这里）
  back() {
    if (this.matDialog) this.matDialog.close();
    else if (this.choice) this.choice.keep();
    else if (this.layer) this.close();
    else this.scene.start('Menu', { stage: this.stage });
  }

  // 选中的那一关今天先来哪一类怪：带核心之前先看一眼
  intelRow(y) {
    const n = this.stage, b = Save.best(n), id = intelFor(n, !!(b && b.cleared), Energy.today());
    const row = this.add.container(0, y), t = text(this, 0, 0, id ? `第 ${n} 关今天先来` : '带三枚不同元素的核心，开局就生效', 21, '#c9d6ee').setOrigin(0, 0.5);
    row.add(t);
    let w = t.width;
    if (id) {
      const chip = intelChip(this, w + 10, 0, id, 20), more = text(this, w + 10 + chip.w + 14, 0, '怕', 21, '#c9d6ee').setOrigin(0, 0.5);
      row.add([chip, more, ...elementRow(this, more.x + more.width + 8, 0, INTEL[id].fit, 32, 6)]);
      w = more.x + more.width + 8 + INTEL[id].fit.length * 38;
    }
    row.setX(CX - w / 2);
  }

  render() {
    for (const o of this.body) o.destroy();
    this.body = [];
    const on = Runes.equipped();
    this.slots = [0, 1, 2].map((i) => this.slotCard(on[i] || null, CX + (i - 1) * 226, 362));
    this.capLine(on, 516);
    this.filterRow(570);
    const all = Runes.data().list.filter((r) => !Runes.isOn(r.id)), list = all.filter((r) => !this.filter || r.el === this.filter).sort(byWorth);
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    this.page = Math.min(this.page, pages - 1);
    this.cells = list.slice(this.page * PAGE, (this.page + 1) * PAGE).map((r, i) => this.cell(r, CX + ((i % COLS) - 2) * 134, 672 + Math.floor(i / COLS) * 124));
    if (!list.length) this.put(text(this, CX, 830, all.length ? '这个元素没有多的核心' : on.length ? '背包里没有多的核心\n每张图每天第一次通关掉一枚' : '还没有核心\n每张图每天第一次通关掉一枚，第一次打过新的关也掉一枚', 24, '#aebbd4').setAlign('center').setLineSpacing(10).setOrigin(0.5));
    this.footer(all.length + on.length, pages);
  }

  put(o) { this.body.push(o); return o; }

  slotCard(r, x, y) {
    const SW = 214, SH = 268, c = this.put(this.add.container(x, y));
    const bg = panel(this, SW, SH, r ? 0x141d40 : 0x0c1530, 0.97, 18).setStrokeStyle(2, r ? tierOf(r).color : 0x55618a, r ? 0.95 : 0.6);
    c.add(bg);
    if (r) {
      c.add([this.add.image(-SW / 2 + 50, -SH / 2 + 50, runeTex(this, r.el, r.q)).setDisplaySize(84, 84),
        fit(text(this, -SW / 2 + 98, -SH / 2 + 36, runeName(r), 21, cssOf(tierOf(r).color), true).setOrigin(0, 0.5), 108),
        text(this, -SW / 2 + 98, -SH / 2 + 66, `${scoreOf(r)} 分`, 21, '#e8eefc', true).setOrigin(0, 0.5)]);
      r.l.forEach((ln, i) => c.add([pips(this, -SW / 2 + 18, -18 + i * 30, ln[1], 5), fit(text(this, -SW / 2 + 54, -18 + i * 30, lineText(r.el, ln, true), 18, '#dbe4f8').setOrigin(0, 0.5), SW - 62)]));
    } else {
      c.add([text(this, 0, -24, '空位', 26, '#8d9ac0', true).setOrigin(0.5), text(this, 0, 16, '点下面的核心带上', 18, '#7f8bb0').setOrigin(0.5)]);
    }
    c.setSize(SW, SH);
    if (r) {
      c.setInteractive({ useHandCursor: true });
      tapper(c, () => this.open(r), bg, tierOf(r).color);
    }
    return { rune: r, box: c };
  }

  // 伤害词缀到顶了要说清楚，不能让人以为白带
  capLine(on, y) {
    const cut = on.map((r) => {
      const d = r.l.find(([k]) => k === 'dmg');
      return d && { el: r.el, want: valueOf(r.el, d), real: Math.round(Math.min(valueOf(r.el, d) / 100, Runes.room(r.el)) * 100) };
    }).filter((x) => x && x.real < x.want);
    this.capInfo = cut;
    const most = Math.round(RUNE.cap * 100);
    this.put(fit(text(this, CX, y, cut.length ? `伤害到顶了：研修、力量天赋、核心加起来最多 +${most}%，${cut.map((x) => `${elOf(x.el).name}核心实际 +${x.real}%`).join('，')}` : '菱形亮得越多越好 · 三枚要不同元素', 19, cut.length ? BAD : '#aebbd4').setOrigin(0.5), W - 50));
  }

  filterRow(y) {
    this.filters = [null, ...RUNE_ELEMENTS].map((el, i) => {
      const c = this.put(this.add.container(44 + i * 70.2, y)), on = this.filter === el;
      const disc = this.add.graphics();
      disc.fillStyle(on ? 0x2a3566 : 0x0c1530, 0.95).fillCircle(0, 0, 30).lineStyle(on ? 3 : 1.5, on ? GOLD : 0x55618a, on ? 1 : 0.7).strokeCircle(0, 0, 30);
      c.add([disc, el ? this.add.image(0, 0, 'hud-elements', HUD_ELEMENT_FRAME[el]).setDisplaySize(44, 44).setAlpha(on ? 1 : 0.8) : text(this, 0, 0, '全部', 20, on ? CSS.gold : '#c9d6ee', true).setOrigin(0.5)]);
      c.setSize(66, 66).setInteractive({ useHandCursor: true });
      tapper(c, () => { Sound.play('pick'); this.filter = el; this.page = 0; this.render(); });
      return { el, box: c };
    });
  }

  cell(r, x, y) {
    const c = this.put(this.add.container(x, y)), rival = Runes.rival(r), better = rival && scoreOf(r) > scoreOf(rival);
    const bg = panel(this, 124, 114, 0x0f1836, 0.96, 14).setStrokeStyle(2, tierOf(r).color, 0.75);
    c.add([bg, this.add.image(0, -13, runeTex(this, r.el, r.q)).setDisplaySize(80, 80), text(this, 0, 41, `${scoreOf(r)} 分`, 19, '#e8eefc', true).setOrigin(0.5)]);
    if (better) { const g = this.add.graphics(); g.fillStyle(0x0a1226, 1).fillTriangle(34, -26, 60, -26, 47, -51).fillStyle(0x7df08c, 1).fillTriangle(38, -29, 56, -29, 47, -46); c.add(g); }
    if (r.id > this.newFrom) c.add(redDot(this, -48, -42));
    c.setSize(124, 114).setInteractive({ useHandCursor: true });
    tapper(c, () => this.open(r), bg, tierOf(r).color);
    return { rune: r, box: c, better: !!better };
  }

  footer(total, pages) {
    const junk = Runes.junk();
    this.junkBtn = this.put(darkButton(this, 164, 1206, 268, 72, junk.length ? `分解 ${junk.length} 枚白、绿` : '没有白、绿可分解', { size: 25, color: junk.length ? 0x9fc3ff : 0x7080a4 }));
    if (junk.length) {
      this.junkBtn.setInteractive({ useHandCursor: true });
      let sure = false; // 分解要点两次
      tapper(this.junkBtn, () => {
        if (!sure) { sure = true; Sound.play('pick'); this.junkBtn.label.setText('再点一次确认').setColor(BAD); return; }
        this.scrap(junk.map((r) => r.id));
      });
    }
    this.put(text(this, CX + 16, 1206, `${total} / ${RUNE.bag} 枚`, 21, total >= RUNE.bag ? BAD : '#aebbd4').setOrigin(0.5));
    this.pager = [];
    if (pages < 2) return;
    this.put(text(this, W - 134, 1206, `${this.page + 1} / ${pages}`, 24, CSS.uiText, true).setOrigin(0.5));
    for (const [dx, d, label] of [[-212, -1, '‹'], [-58, 1, '›']]) {
      const ok = this.page + d >= 0 && this.page + d < pages, b = this.put(darkButton(this, W + dx, 1206, 68, 68, label, { size: 38, color: ok ? GOLD : 0x55618a }));
      if (ok) { b.setInteractive({ useHandCursor: true }); tapper(b, () => { Sound.play('pick'); this.page += d; this.render(); }); }
      this.pager.push(b);
    }
  }

  // ---- 详情 ----
  // still：洗完、补完碎片重画同一枚，不再浮一次
  open(r, still = false) {
    Sound.play('pick');
    this.close();
    const on = Runes.isOn(r.id), rival = on ? null : Runes.rival(r), full = !on && !rival && Runes.equipped().length >= RUNE.slots, el = elOf(r.el);
    const h = 180 + r.l.length * 68 + (rival ? 54 + Math.ceil(rival.l.length / 2) * 32 : 0) + 230;
    this.still = still;
    const { layer, cx, top } = dialogFrame(this, h, '', { color: tierOf(r).color });
    this.still = false;
    this.layer = layer;
    const L = cx - 300;
    layer.add([this.add.image(L + 62, top + 84, runeTex(this, r.el, r.q)).setDisplaySize(128, 128),
      text(this, L + 140, top + 60, runeName(r), 32, cssOf(tierOf(r).color), true).setOrigin(0, 0.5),
      text(this, L + 140, top + 104, `${scoreOf(r)} 分`, 26, '#ffffff', true).setOrigin(0, 0.5)]);
    if (rival) {
      const d = scoreOf(r) - scoreOf(rival);
      layer.add(text(this, L + 250, top + 104, d > 0 ? `比带着的高 ${d} 分` : d < 0 ? `比带着的低 ${-d} 分` : '和带着的一样高', 22, d > 0 ? GOOD : d < 0 ? BAD : '#c9d6ee').setOrigin(0, 0.5));
    } else if (on) layer.add(text(this, L + 250, top + 104, '带着', 22, GOOD, true).setOrigin(0, 0.5));
    // 自己有多少碎片，放右上角
    layer.add([this.add.image(cx + 214, top + 60, shardTex(this, r.el)).setDisplaySize(38, 38), text(this, cx + 238, top + 60, String(Save.shards(r.el)), 24, el.text || '#e8eefc', true).setOrigin(0, 0.5)]);
    let y = top + 188;
    const cost = Runes.costOf(r), can = Save.shards(r.el) >= cost;
    const lines = r.l.map((ln, i) => {
      const row = panel(this, 624, 60, 0x18213f, 0.95, 12).setStrokeStyle(1, 0x55618a, 0.5).setPosition(cx, y);
      const b = darkButton(this, cx + 234, y, 140, 48, '重洗', { size: 20, color: can ? GOLD : 0x7080a4 });
      b.label.setX(-34);
      b.add([this.add.image(12, 0, shardTex(this, r.el)).setDisplaySize(28, 28).setAlpha(can ? 1 : 0.5), text(this, 28, 0, String(cost), 20, cssOf(can ? GOLD : 0x7080a4), true).setOrigin(0, 0.5)]);
      b.setInteractive({ useHandCursor: true });
      tapper(b, () => this.reroll(r, i));
      layer.add([row, pips(this, L + 12, y, ln[1], 8), fit(text(this, L + 66, y, lineText(r.el, ln), 23, '#f2f5ff').setOrigin(0, 0.5), 386), b]);
      y += 68;
      return b;
    });
    if (rival) {
      y += 2;
      layer.add(text(this, L, y, `现在带着：${runeName(rival)}　${scoreOf(rival)} 分`, 21, cssOf(tierOf(rival).color), true).setOrigin(0, 0.5));
      rival.l.forEach((ln, i) => layer.add([pips(this, L + 8 + (i % 2) * 306, y + 34 + Math.floor(i / 2) * 32, ln[1], 5), fit(text(this, L + 44 + (i % 2) * 306, y + 34 + Math.floor(i / 2) * 32, lineText(rival.el, ln, true), 19, '#c3cee4').setOrigin(0, 0.5), 250)]));
    }
    const by = top + h - 138;
    const main = goldButton(this, on ? cx : cx + 104, by, 380, 88, on ? '卸下' : rival ? '换上这枚' : '带上', { size: 34 });
    main.setInteractive({ useHandCursor: true });
    tapper(main, () => {
      if (full) { this.askSwap(r); return; }
      if (on) Runes.off(r.id); else Runes.equip(r.id);
      this.done(on ? 'pick' : 'levelup');
    });
    layer.add(main);
    let scrap = null;
    if (!on) {
      const n = tierOf(r).scrap;
      scrap = darkButton(this, cx - 208, by, 208, 80, '分解', { size: 27, sub: `得 ${n} 枚${el.name}碎片`, color: 0x9fc3ff });
      scrap.setInteractive({ useHandCursor: true });
      let sure = false;
      tapper(scrap, () => {
        if (!sure) { sure = true; Sound.play('pick'); scrap.label.setText('再点确认').setColor(BAD); return; }
        this.scrap([r.id]);
      });
      layer.add(scrap);
    }
    closeText(this, layer, cx, top + h - 50, () => this.close());
    this.detail = { rune: r, lines, main, scrap, rival };
  }

  close() {
    for (const k of ['choice', 'swap']) if (this[k]) { this[k].layer.destroy(); this[k] = null; }
    if (this.layer) this.layer.destroy();
    this.layer = this.detail = null;
  }

  done(sound) {
    Sound.play(sound);
    this.close();
    this.render();
  }

  // 三个位置满了、又没有同元素的：选换下哪一枚
  askSwap(r) {
    Sound.play('pick');
    const { layer, cx, top } = dialogFrame(this, 420, '换下哪一枚？');
    const btns = Runes.equipped().map((x, i) => {
      const c = this.add.container(cx + (i - 1) * 206, top + 208), bg = panel(this, 192, 216, 0x141d40, 1, 16).setStrokeStyle(2, tierOf(x).color, 0.9);
      c.add([bg, this.add.image(0, -44, runeTex(this, x.el, x.q)).setDisplaySize(96, 96), fit(text(this, 0, 34, runeName(x), 23, cssOf(tierOf(x).color), true).setOrigin(0.5), 176), text(this, 0, 72, `${scoreOf(x)} 分`, 22, '#e8eefc', true).setOrigin(0.5)]);
      c.setSize(192, 216).setInteractive({ useHandCursor: true });
      tapper(c, () => { Runes.equip(r.id, x.id); this.done('levelup'); }, bg, tierOf(x).color);
      layer.add(c);
      return c;
    });
    closeText(this, layer, cx, top + 372, () => { this.swap.layer.destroy(); this.swap = null; });
    this.swap = { layer, btns };
  }

  scrap(ids) {
    const n = Runes.scrap(ids);
    this.done('coin');
    toast(this, `分解了 ${ids.length} 枚，碎片 +${n}`);
  }

  // ---- 重洗：先扣碎片，新旧两条让玩家挑 ----
  reroll(r, i) {
    if (this.choice) return;
    const line = Runes.reroll(r.id, i);
    if (!line) { buyMats(this, r.el, { shard: Runes.costOf(r) - Save.shards(r.el) }, () => { this.render(); this.open(r, true); }); return; } // 碎片不够：用晶核补
    Sound.play('coin');
    const old = r.l[i];
    const { layer, cx, top } = dialogFrame(this, 470, '洗出了新的一条');
    const end = (take) => {
      if (take) Runes.keep(r.id, i, line);
      this.choice = (this.choice.layer.destroy(), null);
      this.render();
      this.open(r, true);
    };
    const row = (y, name, ln, color, label, take) => {
      const c = this.add.container(cx, y), bg = panel(this, 616, 116, take ? 0x20305a : 0x18213f, 1, 16).setStrokeStyle(2, color, 0.95);
      c.add([bg, text(this, -286, -28, name, 21, cssOf(color), true).setOrigin(0, 0.5), pips(this, -276, 20, ln[1], 8), fit(text(this, -222, 20, lineText(r.el, ln), 24, '#f2f5ff', true).setOrigin(0, 0.5), 356)]);
      const b = darkButton(this, 224, 0, 142, 72, label, { size: 25, color });
      b.setInteractive({ useHandCursor: true });
      tapper(b, () => end(take));
      layer.add([c, b.setPosition(cx + 224, y)]);
      return b;
    };
    const oldBtn = row(top + 160, '原来的', old, 0x9fb0d8, '留这条', false), newBtn = row(top + 296, '新的', line, GOLD, '用这条', true);
    layer.add(text(this, cx, top + 404, `花了 ${Runes.costOf(r)} 枚${elOf(r.el).name}碎片，还有 ${Save.shards(r.el)} 枚`, 20, '#aebbd4').setOrigin(0.5));
    this.choice = { layer, old, line, oldBtn, newBtn, keep: () => end(false), take: () => end(true) };
  }
}
