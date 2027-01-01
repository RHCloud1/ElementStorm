/**
 * 元素核心页（ES-RUNE-01，规则在 config/runes.js、systems/runes.js）：主界面左边进来。
 *   上面三个位置 = 带着的三枚（要不同元素）；中间写选中那一关今天先来哪类怪、怕哪几种元素；下面背包，能按元素筛，绿三角 = 比带着的同元素那枚好（只数现在用得上的词缀）。
 *   点一枚开详情：每条词缀几档（◆ 越多越好）、重洗要几枚碎片、和带着的比高多少分、带上 / 卸下、分解（要再点一次确认）。
 *   三个位置满了又没有同元素的，先选换下哪一枚；重洗完新旧两条摆在一起让玩家挑，不挑就是留原来的。
 *   背包满了以后再得到的在「待领取」里（底下中间那个按钮切过去看，T-123），腾出空位再收；详情里能上锁，锁上的不会被分解。
 *   一键分解先列出哪几档各几枚、各得多少碎片，再确认；「以后掉到就分解」默认不开。
 *   词缀现在用不上的写明原因（伤害到顶 / 主角不是它），和带着的比实际差多少；重洗之前先列能洗出什么（T-124）。
 *   「核心整理」（ES-LOOT-01 试验，弹窗在 loot-view.js）打开后多出：去哪刷、两套搭配、换之前写清会没了什么、批量分解写清够不够重洗。
 * 测试脚本：s.lootBtns（{ where, kits }）、s.lootBox（正开着的弹窗）、s.slots / s.cells（[{ rune, box }]）、s.filters、s.junkBtn、s.detail（{ rune, lines, main, scrap }）、s.swap、s.choice（{ old, line, keep, take }）、s.waitBtn、s.tidy（{ go, autos, plan }）、s.detail.lock、s.detail.diff、s.wash（{ go, rolls }）、s.choice.againBtn。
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
import { REALM, REALMS, LEGENDS, legendOf } from '../config/realms.js';
import { Realm } from '../systems/realm.js';
import { GAME_WIDTH as W, FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { INTEL, intelFor } from '../config/intel.js';
import { RUNE, RUNE_ELEMENTS, elOf, tierOf, runeName, scoreOf, lineText, valueOf, lineKind, lineNum } from '../config/runes.js';
import { Save } from '../systems/save.js';
import { Energy } from '../systems/energy.js';
import { Sound } from '../systems/sound.js';
import { Runes } from '../systems/runes.js';
import { Seals } from '../systems/seals.js';
import { SEAL, SEALS } from '../config/seals.js';
import { runeTex } from '../systems/rune-art.js';
import { shardTex } from '../systems/shard-art.js';
import { HUD_ELEMENT_FRAME } from './SkillBar.js';
import { buyMats } from './buy-mats.js';
import { panel } from './StormTitle.js';
import { lootOn, plan, planLines, afterEquip, afterScrap, scrapWord, Kits } from '../systems/loot-plan.js';
import { whereBox, kitsBox, planBox, drawLines } from './loot-view.js';
import { touchPad } from './touch-pad.js';
import { Hunt } from '../systems/hunt.js';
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

// 小锁：锁上的核心角上画一个
function lockMark(s, x, y) {
  const g = s.add.graphics();
  g.fillStyle(0x0a1226, 0.9).fillCircle(x, y, 15);
  g.lineStyle(3, GOLD, 1).beginPath().arc(x, y - 2, 5.5, Math.PI, 0).strokePath();
  g.fillStyle(GOLD, 1).fillRoundedRect(x - 8, y - 2, 16, 11, 2.5);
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
    Object.assign(this, { filter: null, page: 0, tab: 'bag', tidy: null, wash: null, sealBox: null, lootBox: null, lootBtns: null, body: [], layer: null, detail: null, swap: null, choice: null, matDialog: null, still: false, toastT: null });
    this.newFrom = Runes.data().seen; // 这次进来之前没看过的，格子上点个红点
    Runes.markSeen();
    pageBackdrop(this);
    pageHeader(this);
    backButton(this, () => this.back());
    goldTitle(this, CX, 134, '元 素 核 心', 44);
    const found = Seals.sync(); // 刻印（T-126，试验）：旧的橙色核心、领满三枚定向核心，进来时补登记
    this.sealBtn = null;
    if (Seals.open) {
      this.sealBtn = darkButton(this, W - 92, 44, 148, 52, '刻印图鉴', { size: 22 });
      this.sealBtn.setInteractive({ useHandCursor: true });
      tapper(this.sealBtn, () => this.openSeals());
      if (found.length) this.time.delayedCall(300, () => toast(this, `发现刻印：${found.map((el) => SEALS[el].name).join('、')}`));
    } else if (!Realm.on) text(this, W - 24, 44, '开战前随时能换', 20, '#aebbd4').setOrigin(1, 0.5);
    this.legendBtn = null;
    if (Realm.on) { // 领域传奇从哪来（ES-REALM-03，试验 realm）
      this.legendBtn = darkButton(this, this.sealBtn ? W - 252 : W - 92, 44, 148, 52, '领域传奇', { size: 22 }).setInteractive({ useHandCursor: true });
      tapper(this.legendBtn, () => this.openLegends());
    }
    this.intelRow(196);
    const at = this.registry.get('rune-at'); // 从「去哪刷」定位出去的，回来还在原来那一页
    this.registry.remove('rune-at');
    if (at && lootOn()) Object.assign(this, at);
    if (lootOn()) this.lootRow();
    this.render();
  }

  // 「核心整理」试验：标题两边多两个按钮
  lootRow() {
    const put = (x, label, fn) => { const b = darkButton(this, x, 134, 150, 58, label, { size: 23 }); b.setSize(150, 80).setInteractive({ useHandCursor: true }); tapper(b, fn); return b; };
    this.lootBtns = { where: put(92, '去哪刷', () => this.openWhere(this.filter || Hunt.el)), kits: put(W - 92, '搭配', () => this.openKits()) };
  }

  openWhere(el) {
    if (this.lootBox) return;
    Sound.play('pick');
    this.close();
    this.lootBox = whereBox(this, el, {
      go: (n) => {
        this.registry.set('rune-at', { filter: this.filter, page: this.page, tab: this.tab });
        this.registry.set('hub-note', `选好了第 ${n} 关，还没开战`);
        this.scene.start('Menu', { stage: n });
      },
      onClose: () => { this.lootBox = null; },
    });
  }

  openKits() {
    if (this.lootBox || this.layer) return;
    Sound.play('pick');
    this.lootBox = kitsBox(this, { change: () => this.render(), onClose: () => { this.lootBox = null; } });
  }

  // 返回：先关最上面的弹窗，再回主界面（安卓返回键也走这里）
  back() {
    if (this.matDialog) this.matDialog.close();
    else if (this.lootBox) this.lootBox.close();
    else if (this.tidy) this.closeTidy();
    else if (this.sealBox) this.closeSeal();
    else if (this.wash) this.closeWash();
    else if (this.choice) this.choice.keep();
    else if (this.layer) this.close();
    else if (this.tab === 'wait') this.showTab('bag');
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
    if (this.tab === 'wait' && !Runes.waiting.length) this.tab = 'bag';
    const wait = this.tab === 'wait', all = wait ? Runes.waiting : Runes.data().list.filter((r) => !Runes.isOn(r.id)), list = all.filter((r) => !this.filter || r.el === this.filter).sort(byWorth);
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    this.page = Math.min(this.page, pages - 1);
    this.cells = list.slice(this.page * PAGE, (this.page + 1) * PAGE).map((r, i) => this.cell(r, CX + ((i % COLS) - 2) * 134, 672 + Math.floor(i / COLS) * 124));
    if (!list.length) this.put(text(this, CX, 830, all.length ? '这个元素没有多的核心' : on.length ? '背包里没有多的核心\n每张图每天第一次通关掉一枚' : '还没有核心\n每张图每天第一次通关掉一枚，第一次打过新的关也掉一枚', 24, '#aebbd4').setAlign('center').setLineSpacing(10).setOrigin(0.5));
    this.footer(Runes.used, pages);
  }

  showTab(tab) {
    Sound.play('pick');
    this.tab = tab;
    this.page = 0;
    this.render();
  }

  put(o) { this.body.push(o); return o; }

  // 这枚现在带着刻印吗（试验没打开 = 没有）
  legendOn(r) { return !!legendOf(r); } // 领域传奇（ES-REALM-01）：试验关着也认得出来，只是写明不起作用（T-174）
  sealOn(r) { return Seals.open && !!Seals.of(r); }

  slotCard(r, x, y) {
    const SW = 214, SH = 268, c = this.put(this.add.container(x, y));
    const bg = panel(this, SW, SH, r ? 0x141d40 : 0x0c1530, 0.97, 18).setStrokeStyle(2, r ? tierOf(r).color : 0x55618a, r ? 0.95 : 0.6);
    c.add(bg);
    if (r) {
      c.add([this.add.image(-SW / 2 + 50, -SH / 2 + 50, runeTex(this, r.el, r.q)).setDisplaySize(84, 84),
        fit(text(this, -SW / 2 + 98, -SH / 2 + 36, runeName(r), 21, cssOf(tierOf(r).color), true).setOrigin(0, 0.5), 108),
        text(this, -SW / 2 + 98, -SH / 2 + 66, `${scoreOf(r)} 分`, 21, '#e8eefc', true).setOrigin(0, 0.5)]);
      if (this.legendOn(r)) { const live = Realm.on && Realm.live() === r; c.add(fit(text(this, 0, -44, LEGENDS[r.d].name + (live ? ' · 起作用' : ' · 没起作用'), 18, live ? '#9fe8ff' : '#8d9ac0', true).setOrigin(0.5), SW - 20)); }
      else if (this.sealOn(r)) c.add(fit(text(this, 0, -44, `刻印 · ${SEALS[r.el].name}`, 18, CSS.gold, true).setOrigin(0.5), SW - 20));
      Runes.lines(r).forEach((ln, i) => c.add([pips(this, -SW / 2 + 18, -18 + i * 30, ln[1], 5), fit(text(this, -SW / 2 + 54, -18 + i * 30, lineText(r.el, ln, true), 18, '#dbe4f8').setOrigin(0, 0.5), SW - 62)]));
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
      const d = Runes.lines(r).find(([k]) => k === 'dmg');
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
    const c = this.put(this.add.container(x, y)), rival = Runes.rival(r), better = rival && Runes.worth(r) > Runes.worth(rival);
    const bg = panel(this, 124, 114, 0x0f1836, 0.96, 14).setStrokeStyle(2, tierOf(r).color, 0.75);
    c.add([bg, this.add.image(0, -13, runeTex(this, r.el, r.q)).setDisplaySize(80, 80), text(this, 0, 41, `${this.legendOn(r) ? '传奇 ' : ''}${scoreOf(r)} 分`, 19, this.legendOn(r) ? '#9fe8ff' : '#e8eefc', true).setOrigin(0.5)]);
    if (better) { const g = this.add.graphics(); g.fillStyle(0x0a1226, 1).fillTriangle(34, -26, 60, -26, 47, -51).fillStyle(0x7df08c, 1).fillTriangle(38, -29, 56, -29, 47, -46); c.add(g); }
    if (r.id > this.newFrom) c.add(redDot(this, -48, -42));
    if (r.lock) c.add(lockMark(this, -44, 38));
    c.setSize(124, 114).setInteractive({ useHandCursor: true });
    tapper(c, () => this.open(r), bg, tierOf(r).color);
    return { rune: r, box: c, better: !!better };
  }

  footer(total, pages) {
    const wait = Runes.waiting.length, inWait = this.tab === 'wait', room = Math.max(0, Math.min(wait, RUNE.bag - total));
    this.junkBtn = this.put(darkButton(this, 128, 1206, 204, 72, inWait ? (room ? `收进 ${room} 枚` : '背包满了') : '批量分解', { size: 25, color: inWait && !room ? 0x7080a4 : 0x9fc3ff }));
    this.junkBtn.setInteractive({ useHandCursor: true });
    tapper(this.junkBtn, () => {
      if (!inWait) { this.openTidy(); return; }
      const n = Runes.take();
      if (!n) { toast(this, '背包满了，先分解几枚'); return; }
      Sound.play('levelup');
      this.render();
      toast(this, `收进背包 ${n} 枚`);
    });
    this.waitBtn = null;
    if (wait) {
      this.waitBtn = this.put(darkButton(this, 344, 1206, 200, 72, inWait ? '回背包' : `待领取 ${wait}`, { size: 25, sub: `背包 ${total}/${RUNE.bag}` }));
      this.waitBtn.setInteractive({ useHandCursor: true });
      tapper(this.waitBtn, () => this.showTab(inWait ? 'bag' : 'wait'));
    } else this.put(text(this, CX - 16, 1206, `${total} / ${RUNE.bag} 枚`, 21, total >= RUNE.bag ? BAD : '#aebbd4').setOrigin(0.5));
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
    const inBag = !!Runes.get(r.id), guard = Runes.guard(r);
    const on = Runes.isOn(r.id), rival = on ? null : Runes.rival(r), full = !on && !rival && Runes.equipped().length >= RUNE.slots, el = elOf(r.el);
    const diff = rival ? Runes.compare(r, rival) : [];
    const legend = this.legendOn(r), seal = !legend && Seals.open && (this.sealOn(r) || (inBag && Seals.can(r) !== 'no')); // 有刻印，或者能刻的紫色核心：多一行
    const loot = lootOn() && inBag && !on ? planLines(plan(Runes.equipped(), afterEquip(r)), { rows: false, seals: SEALS }) : []; // 会没了什么、什么条件才算
    const h = 180 + (loot.length ? drawLines(this, null, 0, 0, loot, true) + 10 : 0) + (r.l.length + (seal || legend ? 1 : 0)) * 68 + (rival ? 54 + Math.max(1, Math.ceil(diff.length / 2)) * 32 : 0) + 230;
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
    // 上锁：锁上的不会被分解（批量、自动都不会）
    const lock = darkButton(this, cx + 246, top + 108, 116, 46, r.lock ? '已锁' : '上锁', { size: 21, color: r.lock ? GOLD : 0x9fb0d8 });
    lock.setInteractive({ useHandCursor: true });
    tapper(lock, () => { Runes.lock(r.id); this.render(); this.open(r, true); });
    layer.add(lock);
    let y = top + 188;
    const sealRow = seal ? this.sealRow(r, layer, cx, y, inBag) : null;
    if (legend) { const g = LEGENDS[r.d], why = Realm.why(r), off = !!why; layer.add([panel(this, 624, 60, 0x17344a, 0.97, 12).setStrokeStyle(1.5, 0x6fd0ff, off ? 0.4 : 0.9).setPosition(cx, y), fit(text(this, L + 12, y - 12, `领域传奇 · ${g.name}${off ? `（${why}）` : ''}`, 22, '#9fe8ff', true).setOrigin(0, 0.5), 600), fit(text(this, L + 12, y + 14, g.more ? `${g.short}，${g.more}` : g.short, 18, '#dbeefa').setOrigin(0, 0.5), 590)]); }
    if (seal || legend) y += 68;
    const cost = Runes.costOf(r), can = Save.shards(r.el) >= cost;
    const lines = r.l.map((ln, i) => {
      const row = panel(this, 624, 60, 0x18213f, 0.95, 12).setStrokeStyle(1, 0x55618a, 0.5).setPosition(cx, y);
      const hid = Seals.open && r.s === i, why = hid ? '被刻印盖住，取下刻印就恢复' : Runes.real(r.el, ln).why;
      const words = [row, pips(this, L + 12, y, ln[1], 8), fit(text(this, L + 66, why ? y - 11 : y, lineText(r.el, ln), 23, why ? '#aab4cc' : '#f2f5ff').setOrigin(0, 0.5), 386)];
      if (why) words.push(fit(text(this, L + 66, y + 15, why, 18, BAD).setOrigin(0, 0.5), 386));
      if (!inBag || hid) { layer.add(words); y += 68; return null; } // 待领取的先收进背包才能洗；盖住的那条不能洗
      const b = darkButton(this, cx + 234, y, 140, 48, '重洗', { size: 20, color: can ? GOLD : 0x7080a4 });
      b.label.setX(-34);
      b.add([this.add.image(12, 0, shardTex(this, r.el)).setDisplaySize(28, 28).setAlpha(can ? 1 : 0.5), text(this, 28, 0, String(cost), 20, cssOf(can ? GOLD : 0x7080a4), true).setOrigin(0, 0.5)]);
      b.setInteractive({ useHandCursor: true });
      tapper(b, () => this.openWash(r, i));
      layer.add([...words, b]);
      y += 68;
      return b;
    });
    if (rival) {
      y += 2;
      layer.add(fit(text(this, L, y, `换下${runeName(rival)}（${scoreOf(rival)} 分），实际变化：`, 21, cssOf(tierOf(rival).color), true).setOrigin(0, 0.5), 600));
      diff.forEach((d, i) => layer.add(fit(text(this, L + 8 + (i % 2) * 306, y + 34 + Math.floor(i / 2) * 32, `${lineKind(r.el, d.key)} ${lineNum(d.key, d.a)} → ${lineNum(d.key, d.b)}`, 19, d.b > d.a ? GOOD : d.b < d.a ? BAD : '#c3cee4').setOrigin(0, 0.5), 292)));
      if (!diff.length) layer.add(text(this, L + 8, y + 34, '两枚现在都没有用得上的词缀', 19, '#c3cee4').setOrigin(0, 0.5));
      y += 34 + Math.max(1, Math.ceil(diff.length / 2)) * 32;
    }
    if (loot.length) drawLines(this, layer, cx, y + 4, loot);
    const by = top + h - 138;
    const main = goldButton(this, on ? cx : cx + 104, by, 380, 88, !inBag ? '收进背包' : on ? '卸下' : rival ? '换上这枚' : '带上', { size: 34 });
    main.setInteractive({ useHandCursor: true });
    tapper(main, () => {
      if (!inBag) {
        if (!Runes.take([r.id])) { toast(this, '背包满了，先分解几枚'); return; }
        this.done('levelup');
        return;
      }
      if (full) { this.askSwap(r); return; }
      if (on) Runes.off(r.id); else Runes.equip(r.id);
      this.done(on ? 'pick' : 'levelup');
    });
    layer.add(main);
    let scrap = null;
    if (!on) {
      const n = tierOf(r).scrap, kit = guard === 'set'; // 搭配里用着的：要先从搭配里拿掉
      scrap = darkButton(this, cx - 208, by, 208, 80, kit ? '从搭配拿掉' : guard ? '不能分解' : '分解', { size: 27, sub: kit ? `「${Kits.get(Kits.using(r.id)[0]).name}」用着它` : guard === 'lock' ? '锁着' : guard ? '受保护' : `得 ${n} 枚${el.name}碎片`, color: kit ? 0xffb38a : guard ? 0x7080a4 : 0x9fc3ff });
      scrap.setInteractive({ useHandCursor: true });
      let sure = false;
      tapper(scrap, () => {
        if (guard && !kit) return;
        if (!sure) {
          sure = true;
          Sound.play('pick');
          scrap.label.setText('再点确认').setColor(BAD);
          if (lootOn() && !kit) { const x = afterScrap({ [r.el]: n }, [r.id])[0]; fit(scrap.sub.setScale(1).setText(x.rune ? `分解后${x.ok ? '够洗一次' : `还差 ${x.lack} 枚`}` : `得 ${n} 枚碎片`), 188); }
          return;
        }
        if (kit) { Kits.release(r.id); this.render(); this.open(r, true); toast(this, '从搭配里拿掉了，核心还在'); return; }
        this.scrap([r.id]);
      });
      layer.add(scrap);
    }
    closeText(this, layer, cx, top + h - 50, () => this.close());
    let go = null;
    if (lootOn()) {
      go = text(this, cx + 210, top + h - 50, '去哪刷 ›', 24, cssOf(0x9fc3ff), true).setOrigin(0.5);
      touchPad(go, 24, 26);
      go.on('pointerup', () => this.openWhere(r.el));
      layer.add(go);
    }
    this.detail = { rune: r, lines, sealRow, main, scrap, rival, lock, diff, loot, where: go };
  }

  close() {
    this.closeSeal();
    for (const k of ['choice', 'swap', 'wash']) if (this[k]) { this[k].layer.destroy(); this[k] = null; }
    if (this.layer) this.layer.destroy();
    this.layer = this.detail = null;
  }

  // ---- 刻印（T-126，systems/seals.js）----
  // 详情里那一行：带着的写效果；紫色核心能刻 / 能取下
  sealRow(r, layer, cx, y, inBag) {
    const c = SEALS[r.el], on = !!Seals.of(r), state = Seals.can(r), L = cx - 300;
    const row = panel(this, 624, 60, on ? 0x2c2442 : 0x141b34, 0.97, 12).setStrokeStyle(1.5, on ? GOLD : 0x55618a, on ? 0.9 : 0.5).setPosition(cx, y);
    const btn = !inBag || r.q === 5 || state === 'unknown' ? null : state === 'on' ? '取下' : '刻上', w = btn ? 462 : 590;
    layer.add([row, fit(text(this, L + 12, y - 12, `刻印 · ${c.name}`, 22, on ? CSS.gold : '#c9d6ee', true).setOrigin(0, 0.5), w),
      fit(text(this, L + 12, y + 14, state === 'unknown' ? `还没发现：得到${elOf(r.el).name}的橙色核心，或领 ${SEAL.count} 枚定向核心` : c.short, 18, on ? '#efe4c8' : '#9fabc6').setOrigin(0, 0.5), w)]);
    if (!btn) return { on, state, btn: null };
    const b = darkButton(this, cx + 234, y, 140, 48, btn, { size: 20, color: GOLD });
    if (state === 'ok') {
      b.label.setX(-34);
      b.add([this.add.image(12, 0, shardTex(this, r.el)).setDisplaySize(28, 28), text(this, 28, 0, String(SEAL.cost), 20, cssOf(GOLD), true).setOrigin(0, 0.5)]);
    }
    b.setInteractive({ useHandCursor: true });
    tapper(b, () => {
      if (state === 'ok') { this.openEngrave(r); return; }
      Seals.remove(r.id);
      Sound.play('pick');
      this.render();
      this.open(r, true);
      toast(this, '取下了，盖住的词缀恢复了');
    });
    layer.add(b);
    return { on, state, btn: b };
  }

  closeSeal() {
    if (this.sealBox) this.sealBox.layer.destroy();
    this.sealBox = null;
  }

  // 刻上之前：选盖住哪一条
  openEngrave(r) {
    if (this.sealBox || this.choice || this.wash) return;
    Sound.play('pick');
    const c = SEALS[r.el], h = 330 + r.l.length * 76, { layer, cx, top } = dialogFrame(this, h, `刻上「${c.name}」`);
    layer.add([fit(text(this, cx, top + 104, c.short, 21, '#efe4c8').setOrigin(0.5), 600), text(this, cx, top + 142, '要盖住一条词缀，点选哪一条；取下刻印它就回来', 20, '#aebbd4').setOrigin(0.5)]);
    const rows = r.l.map((ln, i) => {
      const y = top + 204 + i * 76, why = Runes.real(r.el, ln).why, box = this.add.container(cx, y), bg = panel(this, 616, 66, 0x18213f, 1, 14).setStrokeStyle(1.5, 0x55618a, 0.8);
      box.add([bg, pips(this, -288, 0, ln[1], 8), fit(text(this, -234, why ? -11 : 0, lineText(r.el, ln), 23, '#f2f5ff').setOrigin(0, 0.5), 380)]);
      if (why) box.add(fit(text(this, -234, 16, `${why}，盖住它不亏`, 18, GOOD).setOrigin(0, 0.5), 380));
      box.add([this.add.image(196, 0, shardTex(this, r.el)).setDisplaySize(30, 30), text(this, 216, 0, `${SEAL.cost}`, 22, cssOf(GOLD), true).setOrigin(0, 0.5)]);
      box.setSize(616, 66).setInteractive({ useHandCursor: true });
      tapper(box, () => {
        if (!Seals.engrave(r.id, i)) { buyMats(this, r.el, { shard: SEAL.cost - Save.shards(r.el) }, () => { this.render(); this.open(r, true); }); return; }
        Sound.play('levelup');
        this.closeSeal();
        this.render();
        this.open(r, true);
        toast(this, `刻上了「${c.name}」`);
      }, bg, GOLD);
      layer.add(box);
      return box;
    });
    layer.add(text(this, cx, top + h - 94, `有 ${Save.shards(r.el)} 枚${elOf(r.el).name}碎片，取下来不退`, 19, '#aebbd4').setOrigin(0.5));
    closeText(this, layer, cx, top + h - 46, () => this.closeSeal());
    this.sealBox = { layer, rows };
  }

  // 图鉴：三个刻印各是什么、发现了没有、还差几枚定向核心
  openSeals() {
    if (this.sealBox || this.layer || this.tidy) return;
    Sound.play('pick');
    const list = Object.entries(SEALS), h = 270 + list.length * 142, { layer, cx, top } = dialogFrame(this, h, '刻印图鉴');
    layer.add(text(this, cx, top + 106, '改变主角按钮的用法，元素要和主角一样才起作用', 20, '#aebbd4').setOrigin(0.5));
    const rows = list.map(([el, c], i) => {
      const y = top + 200 + i * 142, known = Seals.known(el), bg = panel(this, 624, 128, known ? 0x231f3d : 0x141b34, 1, 16).setStrokeStyle(2, known ? GOLD : 0x55618a, 0.85).setPosition(cx, y);
      const sub = text(this, cx - 210, y + 8, c.short, 19, '#dbe4f8').setOrigin(0, 0.5).setWordWrapWidth(500, true);
      const state = known ? '已发现：同系的紫色核心能刻上' : `还没发现：得到${elOf(el).name}的橙色核心，或定向核心 ${Math.min(SEAL.count, Seals.got(el))}/${SEAL.count}`;
      layer.add([bg, this.add.image(cx - 262, y, runeTex(this, el, 5)).setDisplaySize(84, 84).setAlpha(known ? 1 : 0.4), text(this, cx - 210, y - 36, c.name, 25, known ? CSS.gold : '#c9d6ee', true).setOrigin(0, 0.5), sub, fit(text(this, cx - 210, y + 44, state, 18, known ? GOOD : '#9fabc6').setOrigin(0, 0.5), 500)]);
      return { el, known, state };
    });
    closeText(this, layer, cx, top + h - 44, () => this.closeSeal());
    this.sealBox = { layer, rows };
  }

  /**
   * 领域传奇的图鉴：每件做什么、有没有、在哪掉、最多再赢几次必得；点「去秘境」把它设成目标，回主界面打开秘境面板，不直接开战
   * @module M08
   * @feature ES-REALM-03
   * @owner Claude
   * @status REVIEW
   * @contract 只有点「去秘境」才改目标；秘境没开放时只写怎么开放，没有按钮；试验关着没有入口
   * @depends M12/ES-REALM-01, config/realms.js, MenuScene（opts.realm）
   * @verify tools/test/check-realm-drop.mjs
   * @evidence pending
   * @completed pending
   */
  openLegends() {
    if (this.sealBox || this.layer || this.tidy || this.lootBox) return;
    Sound.play('pick');
    const from = (k) => Object.keys(REALMS).find((id) => REALMS[id].pool.includes(k)), list = Object.entries(LEGENDS), open = Realm.open, live = Realm.live();
    const h = 244 + list.length * 214, { layer, cx, top } = dialogFrame(this, h, '领域传奇'), go = {};
    layer.add(text(this, cx, top + 106, '刻在核心上，改的是领域怎么用。一局只有一件起作用', 20, '#aebbd4').setOrigin(0.5));
    const rows = list.map(([k, L], i) => {
      const y = top + 236 + i * 214, n = Realm.got(k), on = !!live && live.d === k, id = from(k), bg = panel(this, 624, 200, n ? 0x1d3350 : 0x141b34, 1, 16).setStrokeStyle(2, n ? GOLD : 0x55618a, 0.85).setPosition(cx, y);
      const state = on ? '正在起作用' : n ? `得到过 ${n} 枚` : '还没有', way = open ? `${REALMS[id].name}里掉 · 设成目标后最多赢 ${Realm.left(k)} 次必得` : `${REALMS[id].name}里掉 · 通过第 ${REALM.open} 关后开放`;
      layer.add([bg, this.add.image(cx - 262, y - 42, runeTex(this, L.el, 5)).setDisplaySize(84, 84).setAlpha(n ? 1 : 0.4), text(this, cx - 210, y - 72, L.name, 27, n ? CSS.gold : '#c9d6ee', true).setOrigin(0, 0.5), text(this, cx + 296, y - 72, state, 20, on ? GOOD : '#9fabc6', true).setOrigin(1, 0.5),
        fit(text(this, cx - 210, y - 34, L.short, 21, '#dbe4f8').setOrigin(0, 0.5), 506), fit(text(this, cx - 210, y - 2, L.more ? `${L.use}（${L.more}）` : L.use, 20, '#9fe8ff').setOrigin(0, 0.5), 506), fit(text(this, cx - 290, y + 62, way, 20, '#c9d6ee').setOrigin(0, 0.5), open ? 410 : 580)]);
      if (open) {
        go[k] = darkButton(this, cx + 222, y + 60, 150, 62, '去秘境', { size: 24 }).setInteractive({ useHandCursor: true });
        tapper(go[k], () => { Realm.setAim(k); this.scene.start('Menu', { realm: id }); });
        layer.add(go[k]);
      }
      return { k, n, on, way };
    });
    closeText(this, layer, cx, top + h - 44, () => this.closeSeal());
    this.sealBox = { layer, rows, go };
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
      tapper(c, () => {
        const put = () => { Runes.equip(r.id, x.id); this.done('levelup'); };
        if (!lootOn()) { put(); return; }
        this.lootBox = planBox(this, { title: '换上之前看一眼', p: plan(Runes.equipped(), afterEquip(r, x.id)), label: '换上', go: () => { this.lootBox = null; put(); }, onClose: () => { this.lootBox = null; } });
      }, bg, tierOf(x).color);
      layer.add(c);
      return c;
    });
    closeText(this, layer, cx, top + 372, () => { this.swap.layer.destroy(); this.swap = null; });
    this.swap = { layer, btns };
  }

  scrap(ids) {
    const k = Runes.preview(ids).list.length, n = Runes.scrap(ids);
    this.done('coin');
    toast(this, `分解了 ${k} 枚，碎片 +${n}`);
  }

  // ---- 批量分解：先列清楚分解哪几枚、各得多少碎片，再确认；下面是「以后掉到就分解」（默认不开）----
  openTidy(most = 2) {
    Sound.play('pick');
    this.closeTidy();
    const plan = Runes.preview(Runes.junk().filter((r) => r.q <= most).map((r) => r.id)), auto = Runes.data().auto || 0;
    const kindsN = Object.keys(plan.got).length, LX = lootOn() && kindsN ? 20 * Math.ceil(kindsN / 5) + 26 : 0, words = LX ? afterScrap(plan.got, plan.list.map((r) => r.id)) : []; // 分解以后够不够重洗一次（ES-LOOT-01 试验）
    const { layer, cx, top } = dialogFrame(this, 620 + LX, '批量分解'), low = top + LX;
    const kinds = [1, 2].map((q) => [q, plan.list.filter((r) => r.q === q).length]).filter(([, n]) => n);
    layer.add(text(this, cx, top + 108, Kits.any() ? '只动白、绿，带着的、锁上的、搭配里的不动' : '只动白、绿，带着的和锁上的不动', 21, '#aebbd4').setOrigin(0.5));
    layer.add(text(this, cx, top + 158, kinds.length ? kinds.map(([q, n]) => `${tierOf({ q }).name}色 ${n} 枚`).join('　') : '没有能分解的', 28, '#f2f5ff', true).setOrigin(0.5));
    const got = Object.entries(plan.got), GW = 104, gx = cx - ((Math.min(got.length, 5) - 1) * GW) / 2;
    got.forEach(([el, n], i) => {
      const x = gx + (i % 5) * GW, y = top + 214 + Math.floor(i / 5) * (LX ? 66 : 46);
      if (LX) { const w = words.find((k) => k.el === el); layer.add(fit(text(this, x, y + 30, scrapWord(w), 17, w.ok ? GOOD : '#aebbd4').setOrigin(0.5), GW - 6)); }
      layer.add([this.add.image(x - 26, y, shardTex(this, el)).setDisplaySize(34, 34), text(this, x - 4, y, `+${n}`, 23, elOf(el).text || '#e8eefc', true).setOrigin(0, 0.5)]);
    });
    if (LX) layer.add(text(this, cx, low + 276, '够不够重洗：带着的那枚，没带就看背包里最好的', 18, '#aebbd4').setOrigin(0.5));
    const go = goldButton(this, cx, low + 338, 380, 82, plan.list.length ? `分解这 ${plan.list.length} 枚` : '没有能分解的', { size: 30 });
    if (plan.list.length) {
      go.setInteractive({ useHandCursor: true });
      tapper(go, () => { this.closeTidy(); this.scrap(plan.list.map((r) => r.id)); });
    } else go.setAlpha(0.45);
    layer.add([go, text(this, cx, low + 420, '以后掉到就直接分解', 21, '#c9d6ee').setOrigin(0.5)]);
    const autos = ['不自动', '白色', '白和绿'].map((label, k) => {
      const b = darkButton(this, cx + (k - 1) * 200, low + 476, 186, 58, label, { size: 23, color: auto === k ? GOLD : 0x7080a4 });
      b.setInteractive({ useHandCursor: true });
      tapper(b, () => { Runes.setAuto(k); this.still = true; this.openTidy(most); this.still = false; });
      layer.add(b);
      return b;
    });
    closeText(this, layer, cx, low + 570, () => this.closeTidy());
    this.tidy = { layer, go, autos, plan, words };
  }

  closeTidy() {
    if (this.tidy) this.tidy.layer.destroy();
    this.tidy = null;
  }

  // ---- 重洗：先扣碎片，新旧两条让玩家挑 ----
  // 重洗之前：先看能洗出哪几种、哪些洗出来也用不上、要花多少
  openWash(r, i) {
    if (this.wash || this.choice) return;
    Sound.play('pick');
    const cost = Runes.costOf(r), have = Save.shards(r.el), rolls = Runes.rolls(r, i), rows = Math.ceil(rolls.length / 2);
    const h = 330 + rows * 62, { layer, cx, top } = dialogFrame(this, h, '重洗这一条');
    layer.add(fit(text(this, cx, top + 104, `现在：${lineText(r.el, r.l[i])}`, 23, '#f2f5ff').setOrigin(0.5), 600));
    layer.add(text(this, cx, top + 140, '会洗出下面其中一种，洗完再决定要不要', 20, '#aebbd4').setOrigin(0.5));
    rolls.forEach((x, k) => {
      const x0 = cx - 306 + (k % 2) * 312, y = top + 192 + Math.floor(k / 2) * 62, n = x.steps.map((v) => lineNum(x.key, v).replace('%', ''));
      layer.add([fit(text(this, x0, y - 11, lineKind(r.el, x.key), 22, x.why ? '#8d98b6' : '#f2f5ff', true).setOrigin(0, 0.5), 296),
        fit(text(this, x0, y + 15, `${n.join(' / ')}${x.key === 'hp' ? '' : '%'}${x.why ? `　${x.why}` : ''}`, 18, x.why ? BAD : '#c3cee4').setOrigin(0, 0.5), 296)]);
    });
    const go = goldButton(this, cx, top + h - 124, 380, 80, `重洗　花 ${cost} 碎片`, { size: 29 });
    go.setInteractive({ useHandCursor: true });
    tapper(go, () => { this.closeWash(); this.reroll(r, i); });
    layer.add(go);
    if (have < cost) go.setAlpha(0.75);
    closeText(this, layer, cx, top + h - 46, () => this.closeWash());
    this.wash = { layer, go, rolls };
  }

  closeWash() {
    if (this.wash) this.wash.layer.destroy();
    this.wash = null;
  }

  reroll(r, i) {
    if (this.choice) return;
    const line = Runes.reroll(r.id, i);
    if (!line) { buyMats(this, r.el, { shard: Runes.costOf(r) - Save.shards(r.el) }, () => { this.render(); this.open(r, true); }); return; } // 碎片不够：用晶核补
    Sound.play('coin');
    const old = r.l[i];
    const { layer, cx, top } = dialogFrame(this, 540, '洗出了新的一条');
    const end = (take) => {
      if (take) Runes.keep(r.id, i, line);
      this.choice = (this.choice.layer.destroy(), null);
      this.render();
      this.open(r, true);
    };
    const row = (y, name, ln, color, label, take) => {
      const c = this.add.container(cx, y), bg = panel(this, 616, 116, take ? 0x20305a : 0x18213f, 1, 16).setStrokeStyle(2, color, 0.95);
      c.add([bg, text(this, -286, -28, name, 21, cssOf(color), true).setOrigin(0, 0.5), pips(this, -276, 16, ln[1], 8), fit(text(this, -222, 16, lineText(r.el, ln), 24, '#f2f5ff', true).setOrigin(0, 0.5), 356)]);
      const why = Runes.real(r.el, ln).why;
      if (why) c.add(fit(text(this, -222, 42, why, 17, BAD).setOrigin(0, 0.5), 356));
      const b = darkButton(this, 224, 0, 142, 72, label, { size: 25, color });
      b.setInteractive({ useHandCursor: true });
      tapper(b, () => end(take));
      layer.add([c, b.setPosition(cx + 224, y)]);
      return b;
    };
    const oldBtn = row(top + 160, '原来的', old, 0x9fb0d8, '留这条', false), newBtn = row(top + 296, '新的', line, GOLD, '用这条', true);
    layer.add(text(this, cx, top + 404, `花了 ${Runes.costOf(r)} 枚${elOf(r.el).name}碎片，还有 ${Save.shards(r.el)} 枚`, 20, '#aebbd4').setOrigin(0.5));
    // 留原来的，马上再洗一次：不用退回去再点
    const againBtn = darkButton(this, cx, top + 474, 420, 66, `都不要，再洗一次　${Runes.costOf(r)} 碎片`, { size: 23, color: 0x9fc3ff });
    againBtn.setInteractive({ useHandCursor: true });
    tapper(againBtn, () => { end(false); this.reroll(r, i); });
    layer.add(againBtn);
    this.choice = { layer, old, line, oldBtn, newBtn, againBtn, keep: () => end(false), take: () => end(true) };
  }
}
