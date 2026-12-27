// 升级界面（T-081，Codex hud-v7 试作 01，docs/art/hud-v7/README.md）：覆盖在暂停的游戏上。
// 启动参数：{ choices, level, onPick(choice), draft?, stored?, title?, subtitle? }（事件 / 遗物不带 draft：没有底栏，标题和说明用传进来的）
// stored > 0：用存着的技能点选（ES-POTION-01），顶上写还剩几点，「跳过」换成「先存着」
//
// 一屏：「第 N 级」+ 金色标题 → 技能摘要（轻点展开）→ 普通卡纵排，轻点一次生效 → 提示 / 撤销 → 底栏「更多 / 换一批 / 跳过」。
// 底部面板（同一个，逐层返回，返回不扣次数、不重抽）：融合 / 专精 / 觉醒方向 → 详情 → 确认；更多 → 选卡 → 下次保留 / 本局排除；
// 技能摘要；长说明详情。只有确认才调用 onPick（界面不改构筑，写入都在 M02 UpgradeSystem）。
// 触控：所有控件都要同一根手指在同一个控件上按下、抬起才算；滑出、移动过远、第二根手指、换层都作废；打开 / 换层后 ACCEPT_DELAY 内不接受。
// 设计稿按 360 × 640 逻辑尺寸，画布 720 × 1280（×2）。测试读 this.layout（卡面）/ this.sheet（面板）/ this.hits（控件位置）。
import { GAME_WIDTH, GAME_HEIGHT, FONT, LEVEL_COLORS } from '../config/game.js';
import { Sound } from '../systems/sound.js';
import { ROUTE_NAMES } from '../config/mains.js';
import { DRAFT_TOOLS, PASSIVES } from '../config/upgrades.js';
import { WEAPONS } from '../config/weapons.js';
import { HUD_ELEMENT_FRAME, PASSIVE_ICON, fusionIcon } from './SkillBar.js';
import { safeInsets, safeShift, SAFE_RESERVE } from '../systems/safe-area.js';
import { Rng } from '../core/rng.js';
import { ownedFrame, choiceFrame } from '../config/skill-frame.js';
import { upgradeNumbers, damageLines, baseDamage, dmgName, nowNumber, mergeDesc } from '../systems/skill-numbers.js';
import { GROW_MAX } from '../config/growth.js';
import { SKILL_AFFIXES } from '../config/affixes.js';
import { num } from '../core/num.js';
import { Book } from '../systems/book.js';
import { fusedFire } from '../systems/trio-art.js';

const W = GAME_WIDTH;
const H = GAME_HEIGHT;
const PAD = 30;                   // 左右 15
const CARD_W = W - PAD * 2;
const CARD_H = 228;               // 卡高 114
const SOLO_H = 292;               // 只有一项时 146
const CARD_GAP = 22;              // 间距 11
const CARD_R = 28;                // 圆角 14
const ICON = 138;                 // 图标 69
const TEXT_X = 180;               // 文字左边（卡片内，从左边缘算）
const TEXT_W = CARD_W - TEXT_X - 24;
const LINE_H = 39;                // 说明 13 · 行高 1.5
const TITLE_H = 46;
const BAR_H = 104;                // 技能摘要 52
const FOOT_H = 86;
const FOOT_GAP = 16;
const NOTICE_H = 68;
const SHEET_PAD = 32;
const SHEET_W = W - SHEET_PAD * 2;
const ROW_H = 112;
const ACCEPT_DELAY = 300;         // 打开 / 换层后这段时间内不接受点击（松开摇杆、连续升级不穿透）
const MOVE_CANCEL = 24;           // 按下后移动超过这个距离就作废（约 12 逻辑像素）
const ENTER_MS = 290;
const STAGGER_MS = 46;
const PICK_MS = 225;
const ADD = Phaser.BlendModes.ADD;

// 元素色（卡片光晕、细边、数字和标签；selection.css 的 hues）REVIEW：Codex 定稿
const HUE = { fire: 0xff9a61, ice: 0x8fddff, wind: 0x78efcd, void: 0xee98fc, light: 0xffdc8e, earth: 0xffc488, thunder: 0xc8a8ff, water: 0x77beff, poison: 0xc4eb69 };
const HUE_KIND = { passive: 0x89e5c6, pairs: 0xffcf82, heal: 0xffa3af, relic: 0xd6a8ff, upgrade: 0xffdb92, other: 0xa8d6ff };
const GOLD = '#ffdb92';

const css = (hex) => '#' + (hex >>> 0).toString(16).padStart(6, '0').slice(-6);
const rgba = (hex, a) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;
function mixHex(a, b, t) {
  const ch = (c, sh) => (c >> sh) & 255;
  const m = (sh) => Math.round(ch(a, sh) + (ch(b, sh) - ch(a, sh)) * t) << sh;
  return m(16) | m(8) | m(0);
}
const elOf = (id) => WEAPONS[id] && (WEAPONS[id].element || WEAPONS[id].mainElement);
const maxLv = (id) => (WEAPONS[id] && WEAPONS[id].levels ? WEAPONS[id].levels.length : 5);

// 圆角矩形路径（corners：'all' | 'top'）
function rr(ctx, x, y, w, h, r, corners = 'all') {
  const b = corners === 'top' ? 0 : r;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - b);
  if (b) ctx.arcTo(x + w, y + h, x + w - b, y + h, b);
  else ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + b, y + h);
  if (b) ctx.arcTo(x, y + h, x, y + h - b, b);
  else ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/**
 * 升级选卡（普通 / 单卡 / 窄选）+ 融合 / 专精 / 觉醒确认面板 + 管理（下次保留 / 本局排除）与撤销。
 * @module M07
 * @feature ES-UI-01.a, ES-FORM-01.c, ES-SELECT-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 普通卡轻点一次生效；融合 / 专精 / 觉醒必须在面板里确认，返回逐层回到原手牌、不重抽、不扣次数；
 *           只有确认才调用 onPick；撤销只回滚最近一次管理 / 屏蔽（手牌、次数、锁定、放逐名单、屏蔽配方、逻辑随机状态）；
 *           所有控件同一指针按下抬起才触发
 * @depends M02/UpgradeSystem（refresh lock banish blockPair canUse learnedUpgrade capStatus capText），M02/awakenChoice（routes）
 * @verify tools/test/check-select-ui.mjs、tools/test/check-tool-touch.mjs、tools/test/check-cards.mjs、check-forms、check-draft、check-ban、check-spec、check-build
 * @evidence pending
 * @completed pending
 */
export class LevelUpScene extends Phaser.Scene {
  constructor() {
    super('LevelUp');
  }

  get armed() { return this.pressed; } // 旧测试的诊断字段

  // 冰火、冥焰第一次用要把整张火图重新上色（157 万个像素）：趁停在选卡上先做好，别等回到战斗再顿一下（T-135）。画面不变
  warmFire() {
    for (const c of this.choices || []) {
      if (c.kind !== 'fusion' || !c.fusion || !/^fire\+(ice|void)$/.test(c.fusion.key)) continue;
      this.time.delayedCall(350, () => fusedFire(this.textures, c.fusion.key === 'fire+ice'));
    }
  }

  create(data) {
    this.choices = data.choices;
    this.onPick = data.onPick;
    this.draft = data.draft || null;
    this.stored = data.stored || 0; // 用存着的技能点选：还剩几点（ES-POTION-01）
    this.mode = null;           // 旧的锁定 / 放逐模式已去掉（T-081），留着给测试和返回键读
    this.picked = false;
    this.pressed = null;        // 按下的控件 { id, pid, x, y }
    this.jam = false;           // 第二根手指按下 → 手指全部抬起前什么都不触发
    this.note = '';
    this.undoState = null;
    this.sheet = null;
    this.sheetLayer = [];
    this.sheetIds = [];
    this.cardLayer = [];
    this.layout = [];
    this.hits = {};
    this.fusionPage = null;
    this.routeCard = null;
    this.specCard = null;
    this.detailOpen = false;
    this.backButton = null;
    this.capLabel = null;
    this.footButtons = null;
    this.undoBtn = null;
    this.cardObjs = [];
    this.views = new WeakMap(); // 选项 → 卡面文字（不往选项对象上写字段）
    const gs = this.scene.get('Game');
    this.gs = gs && gs.weapons ? gs : null;
    this.capInfo = gs && gs.upgrades && gs.upgrades.capText ? gs.upgrades.capText() : null;
    const safe = safeInsets(this.game);
    this.topDy = safeShift(safe.top, SAFE_RESERVE.top);
    this.botDy = safeShift(safe.bottom, SAFE_RESERVE.stage);
    this.openedAt = this.time.now;

    this.drawBackdrop();
    this.drawHeader(data);
    this.drawBar();
    this.footY = H - 30 - this.botDy - FOOT_H / 2;
    this.noticeY = this.draft ? this.footY - FOOT_H / 2 - NOTICE_H / 2 : H - 30 - this.botDy - NOTICE_H / 2;
    this.subtitle = this.add.text(W / 2, this.noticeY, '', { fontFamily: FONT, fontSize: '24px', color: '#bcd0e4' }).setOrigin(0.5);

    // 第二根手指 / 移动过远 / 抬起：作废按下的控件（场景级事件在控件事件之后发）
    this.inputLog = []; // 最近的触控记录（测试诊断）
    this.input.on('pointerdown', (p) => { this.log('down', p); if (this.secondFinger(p)) { this.dropPress(); this.jam = true; } });
    this.input.on('pointermove', (p) => {
      const a = this.pressed;
      if (a && a.pid === p.id && Math.hypot(p.x - a.x, p.y - a.y) > MOVE_CANCEL) { this.log('moved', p); this.dropPress(); }
    });
    this.input.on('pointerup', (p) => {
      this.log('up', p);
      if (this.pressed && this.pressed.pid === p.id) this.dropPress();
      if (!this.input.manager.pointers.some((q) => q !== p && q.isDown)) this.jam = false;
    });

    this.renderHand();
  }

  // ---------------- 外观（画进 canvas 贴图，同尺寸复用）----------------
  bake(key, w, h, draw) {
    if (!this.textures.exists(key)) {
      const t = this.textures.createCanvas(key, w, h);
      draw(t.getContext(), w, h);
      t.refresh();
    }
    return key;
  }

  // hue = 元素色（左侧光晕、局部强调）；frame = 等级色外框（T-099），null = 没有等级的卡，沿用元素 / 语义色细框
  cardTex(hue, h, frame = null) {
    return this.bake(`lvc-${hue.toString(16)}-${frame === null ? 'x' : frame.toString(16)}-${h}`, CARD_W, h, (ctx, w) => {
      rr(ctx, 1, 1, w - 2, h - 2, CARD_R);
      ctx.save();
      ctx.clip();
      const g = ctx.createLinearGradient(0, 0, w, h * 0.36);
      // 12-24 负责人：底色太深 → 整体提亮，并带一点等级色（没有等级的卡带元素色）
      const tint = frame === null ? hue : frame;
      // Lv1 白：混白会发亮发紫，改用中性深灰（负责人：白底太亮，要有点灰）；外框仍是白色
      const white = frame === LEVEL_COLORS[0];
      g.addColorStop(0, white ? '#474b54' : css(mixHex(0x1c2a48, tint, 0.38)));
      g.addColorStop(1, white ? '#383c46' : css(mixHex(0x22325a, tint, 0.2)));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // 左侧元素色光晕（椭圆 44% × 125%，中心 7% 50%）
      const rx = w * 0.44, ry = h * 1.25;
      ctx.save();
      ctx.translate(w * 0.07, h / 2);
      ctx.scale(rx, ry);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, rgba(hue, 0.26));
      rg.addColorStop(1, rgba(hue, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.075)';
      ctx.fillRect(0, 1, w, 2);
      ctx.shadowColor = css(hue);
      ctx.shadowBlur = 26;
      ctx.fillStyle = css(hue);
      ctx.fillRect(0, h * 0.25, 4, h * 0.5);
      ctx.restore();
      if (frame !== null) {
        ctx.save(); // 框里侧的一圈柔光（裁在卡内）
        rr(ctx, 1, 1, w - 2, h - 2, CARD_R);
        ctx.clip();
        rr(ctx, 4, 4, w - 8, h - 8, CARD_R - 3);
        ctx.shadowColor = frame === LEVEL_COLORS[0] ? '#7d828d' : css(frame);
        ctx.shadowBlur = 30;
        ctx.lineWidth = 7;
        ctx.strokeStyle = css(frame);
        ctx.stroke();
        ctx.restore();
        rr(ctx, 4, 4, w - 8, h - 8, CARD_R - 3);
        ctx.lineWidth = 7;
        ctx.strokeStyle = css(frame);
      } else {
        rr(ctx, 1, 1, w - 2, h - 2, CARD_R);
        ctx.lineWidth = 2;
        ctx.strokeStyle = css(mixHex(hue, 0x22314c, 0.5));
      }
      ctx.stroke();
    });
  }

  // 按下 / 选中时叠在外框里侧的亮边：不改框色，等级仍看得出
  edgeTex(w, h) {
    return this.bake(`lve-${w}-${h}`, w, h, (ctx) => {
      rr(ctx, 8, 8, w - 16, h - 16, CARD_R - 7);
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.stroke();
    });
  }

  buttonTex(style, w, h) {
    return this.bake(`lvb-${style}-${w}-${h}`, w, h, (ctx) => {
      rr(ctx, 1, 1, w - 2, h - 2, 22);
      if (style === 'gold') {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#ffeab8');
        g.addColorStop(1, '#ecb968');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = '#ffe3a1';
      } else {
        ctx.fillStyle = '#18243b';
        ctx.fill();
        ctx.strokeStyle = '#394962';
      }
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  boxTex(w, h, frame = null) {
    return this.bake(`lvr-${w}-${h}-${frame === null ? 'x' : frame.toString(16)}`, w, h, (ctx) => {
      rr(ctx, 1, 1, w - 2, h - 2, 20);
      ctx.fillStyle = 'rgba(7,14,28,0.6)';
      ctx.fill();
      ctx.lineWidth = frame === null ? 2 : 4;
      ctx.strokeStyle = frame === null ? 'rgba(113,143,163,0.24)' : css(frame);
      ctx.stroke();
    });
  }

  drawerTex(h) {
    return this.bake(`lvd-${h}`, W, h, (ctx) => {
      rr(ctx, 0, 1, W, h + 40, 44, 'top');
      const g = ctx.createLinearGradient(0, 0, W * 0.45, h);
      g.addColorStop(0, '#1c2e49');
      g.addColorStop(0.68, '#0e1629');
      g.addColorStop(1, '#0e1629');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#7990b3';
      ctx.stroke();
    });
  }

  drawBackdrop() {
    const key = this.bake('lv-backdrop', W / 4, H / 4, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(8,15,27,0.96)');
      g.addColorStop(0.6, 'rgba(8,16,29,0.94)');
      g.addColorStop(1, 'rgba(8,14,27,0.975)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, 0);
      ctx.scale(w * 0.52, h * 0.52);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, 'rgba(49,66,96,0.48)');
      rg.addColorStop(1, 'rgba(49,66,96,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(-1, 0, 2, 1);
      ctx.restore();
    });
    const bd = this.add.image(0, 0, key).setOrigin(0).setDisplaySize(W, H).setAlpha(0);
    this.tweens.add({ targets: bd, alpha: 1, duration: 160 });
  }

  // 顶部：小字「第 N 级」（两侧金线）+ 金色标题；事件 / 遗物：标题 + 说明
  drawHeader(data) {
    const top = 44 + this.topDy;
    const crown = data.title ? null : data.stored ? `技能点 ${data.stored} 点` : `第 ${data.level} 级`;
    let y = top + 18;
    if (crown) {
      const t = this.add.text(W / 2, y, crown, { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: GOLD }).setOrigin(0.5);
      t.setLetterSpacing && t.setLetterSpacing(4);
      const line = this.bake('lv-crown-line', 124, 2, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, 'rgba(211,173,106,0)');
        g.addColorStop(1, 'rgba(211,173,106,1)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
      this.add.image(W / 2 - t.width / 2 - 20, y, line).setOrigin(1, 0.5);
      this.add.image(W / 2 + t.width / 2 + 20, y, line).setOrigin(1, 0.5).setFlipX(true).setX(W / 2 + t.width / 2 + 20 + 124);
      y += 62;
    } else y += 44;
    this.title = this.add.text(W / 2, y, data.title || '选择一项强化', {
      fontFamily: FONT, fontSize: '52px', fontStyle: 'bold', color: '#ffedc6',
    }).setOrigin(0.5).setPadding(24).setShadow(0, 0, 'rgba(255,175,84,0.47)', 22, false, true);
    if (this.title.width > W - 40) this.title.setScale((W - 40) / this.title.width);
    y += 46;
    const sub = data.subtitle || data.more; // more：攒着几次一起选（T-104 试验）
    if (sub) {
      const s = this.add.text(W / 2, y + 8, sub, { fontFamily: FONT, fontSize: '24px', color: '#c2d1e8', align: 'center' }).setOrigin(0.5, 0);
      if (s.width > W - 40) s.setScale((W - 40) / s.width);
      y += 52;
    }
    this.barTop = y + 4;
  }

  // 技能摘要（52 高）：起始在左，分隔线后列副技能，角标等级 / 融 / 精；右侧副技能占用。轻点展开（openLoad）
  drawBar() {
    const gs = this.gs;
    const y0 = this.barTop;
    this.barBottom = y0;
    if (!gs) return;
    const cy = y0 + BAR_H / 2;
    const g = this.add.graphics();
    g.fillStyle(0x0a1321, 0.47).fillRect(PAD, y0, CARD_W, BAR_H);
    g.lineStyle(2, 0xa3caed, 0.13).lineBetween(PAD, y0, PAD + CARD_W, y0).lineBetween(PAD, y0 + BAR_H, PAD + CARD_W, y0 + BAR_H);
    const w = gs.weapons;
    const main = w.mainInst;
    const others = [...w.owned.values()].filter((i) => i !== main);
    if (main) this.skillIcon(main, PAD + 52, cy, 64);
    g.lineStyle(2, 0x99bcdf, 0.29).lineBetween(PAD + 104, cy - 24, PAD + 104, cy + 24);
    const two = others.length > 5; // 无尽八格分两行
    const s = two ? 44 : 64, step = two ? 54 : 84, perRow = two ? Math.ceil(others.length / 2) : others.length;
    others.forEach((inst, i) => {
      const row = two ? Math.floor(i / perRow) : 0, col = two ? i % perRow : i;
      this.skillIcon(inst, PAD + 104 + 24 + s / 2 + col * step, two ? cy - 25 + row * 50 : cy, s);
    });
    const st = gs.upgrades.capStatus();
    const arrow = this.add.text(PAD + CARD_W - 18, cy, '›', { fontFamily: FONT, fontSize: '30px', color: '#cad7ed' }).setOrigin(1, 0.5);
    const num = this.add.text(arrow.x - arrow.width - 14, cy, st.slots.join('/'), { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: GOLD }).setOrigin(1, 0.5);
    this.add.text(num.x - num.width - 8, cy, '副技能', { fontFamily: FONT, fontSize: '24px', color: '#cad7ed' }).setOrigin(1, 0.5);
    const hit = this.add.zone(PAD + CARD_W / 2, cy, CARD_W, BAR_H);
    this.bindTap(hit, 'load', () => this.openLoad());
    this.hits.load = { x: hit.x, y: cy, w: CARD_W, h: BAR_H, enabled: true };
    this.barHit = this.hits.load;
    this.barBottom = y0 + BAR_H;
  }

  // 摘要 / 面板里的小图标：元素图（融合用融合图）+ 右下角标（等级 / 融 / 精）
  skillIcon(inst, x, y, s, list) {
    const out = [];
    if (inst.fusion) out.push(...fusionIcon(this, inst.fusion.key, inst.fusion.els, s));
    else out.push(this.add.image(0, 0, 'hud-elements', HUD_ELEMENT_FRAME[elOf(inst.id)] ?? 0).setDisplaySize(s, s));
    for (const o of out) o.setPosition(x, y);
    const badge = inst.fusion ? '融' : inst.spec ? '觉' : String(inst.level);
    const ring = ownedFrame(inst); // 等级色圆角框（T-099）
    out.push(this.add.image(x, y, this.ringTex(Math.round(s), ring)));
    const r = Math.max(11, s * 0.2);
    const bx = x + s * 0.36, by = y + s * 0.36;
    out.push(this.add.circle(bx, by, r, 0x091224, 1).setStrokeStyle(2, ring, 1));
    out.push(this.add.text(bx, by, badge, { fontFamily: FONT, fontSize: Math.round(r * 1.3) + 'px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5));
    if (list) list.push(...out);
    return out;
  }

  ringTex(s, frame) {
    return this.bake(`lvq-${s}-${frame.toString(16)}`, s, s, (ctx) => {
      rr(ctx, 2, 2, s - 4, s - 4, s * 0.2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = css(frame);
      ctx.stroke();
    });
  }

  // ---------------- 触控：同一指针在同一控件按下、抬起 ----------------
  bindTap(obj, id, fn, feedback) {
    obj.setInteractive({ useHandCursor: true });
    obj.on('pointerdown', (p) => {
      this.log('down', p, id);
      if (this.secondFinger(p)) { this.dropPress(); this.jam = true; return; }
      if (this.pressed && this.pressed.pid !== p.id) return; // 触控按着时的鼠标兼容事件：不理
      if (this.jam || this.picked || this.time.now - this.openedAt < ACCEPT_DELAY) return;
      this.pressed = { id, pid: p.id, touch: !!p.wasTouch, x: p.x, y: p.y, feedback };
      if (feedback) feedback(true);
    });
    obj.on('pointerout', (p) => { if (this.pressed && this.pressed.id === id && this.pressed.pid === p.id) { this.log('out', p, id); this.dropPress(); } });
    obj.on('pointerup', (p) => {
      this.log('up', p, id);
      const a = this.pressed;
      if (!a || a.id !== id || a.pid !== p.id) return;
      this.dropPress();
      if (p.wasCanceled || this.picked || this.jam || this.time.now - this.openedAt < ACCEPT_DELAY) return; // touchcancel 也发 pointerup
      fn();
    });
  }

  // 另一根触控手指在已有按下时落下（鼠标兼容事件不算：触屏点一下浏览器可能补发鼠标事件）
  secondFinger(p) {
    const a = this.pressed;
    return !!(a && a.pid !== p.id && a.touch && p.wasTouch);
  }

  log(type, p, id) {
    this.inputLog.push(`${Math.round(this.time.now - this.openedAt)} ${type} ${id || ''} p${p.id}${p.wasTouch ? 't' : 'm'}${p.wasCanceled ? 'c' : ''} ${Math.round(p.x)},${Math.round(p.y)}`);
    if (this.inputLog.length > 24) this.inputLog.shift();
  }

  dropPress() {
    const a = this.pressed;
    this.pressed = null;
    if (a && a.feedback) a.feedback(false);
  }

  // 换层：清掉按下的控件、重新计防误触时间
  freshLayer() {
    this.pressed = null;
    this.openedAt = this.time.now;
  }

  // ---------------- 卡面文字 ----------------
  hueOf(c) {
    if (c.pairs) return HUE_KIND.pairs;
    if (c.kind === 'passive' || c.kind === 'heal' || c.kind === 'relic' || c.kind === 'upgrade') return HUE_KIND[c.kind];
    if (c.kind === 'grow') return HUE[c.el] ?? HUE_KIND.other;
    const id = c.kind === 'affix' && this.gs ? (this.gs.weapons.owned.get(c.id) || {}).id || c.id : c.id;
    const el = ['awaken', 'weapon', 'spec', 'affix', 'route'].includes(c.kind) ? elOf(id) : null;
    if (el && HUE[el] !== undefined) return HUE[el];
    return typeof c.color === 'number' ? mixHex(c.color, 0xffffff, 0.35) : HUE_KIND.other;
  }

  hostName(c) {
    const inst = this.gs && this.gs.weapons.owned.get(c.id);
    return inst ? this.gs.upgrades.skillName(inst) : (WEAPONS[c.id] || {}).name || c.id;
  }

  matName(c) {
    return (WEAPONS[c.material] || {}).name || c.material || '';
  }

  pairName(p) {
    return p.kind === 'spec' ? p.spec.name : p.kind === 'triad' ? p.triad.name : p.fusion ? p.fusion.name : p.name;
  }

  // 分组 / 单个融合专精卡上的「去向」：融合 › / 专精 › / 三元素 ›
  pairGo(p) {
    return p.kind === 'spec' ? '觉醒 ›' : p.kind === 'triad' ? '三元素 ›' : '融合 ›';
  }

  /**
   * T-081 卡面：标签 + 最多两项关键变化（增强值着色）+ 提示。不改选项本身（onPick 仍拿原对象）。
   *   普通升级「Lv.3 → 4」：每次 / 每秒伤害前后、打死小怪几下前后、其余变化；满级「Lv.4 → 满级」：伤害前后 + 新能力；新技能「新技能 · 占 1 格」；
   *   被动「新被动」/「被动 Lv.1 → 2」+「不占技能格」；融合 / 专精组「查看 ›」，只写种数和代价方向，不预设结果。
   * 返回 { name, tag, stats: ['每次伤害 190 → 240 ▲26%'], desc, tail（排在说明后面的数字行）, rest（其余变化，一项一句）, full（详情全文）, hint }
   */
  viewOf(c) {
    if (this.views.has(c)) return this.views.get(c);
    const v = { name: c.name, tag: null, stats: [], desc: c.desc, hint: c.hint || null };
    const pinned = this.draft && this.draft.lockKey && this.draft.lockKey === this.draft.constructor.keyOf(c);
    if (c.pairs && c.pairs.length > 1) {
      const fus = c.pairs.filter((p) => p.kind !== 'spec').length, sp = c.pairs.length - fus;
      v.name = fus && sp ? '融合或觉醒' : fus ? '元素融合' : '元素觉醒';
      v.tag = '查看 ›';
      v.desc = [fus ? `融合 ${fus} 种 · 两个合成一个` : '', sp ? `觉醒 ${sp} 种 · 强化单个技能` : ''].filter(Boolean).join('\n');
      v.hint = null;
    } else if (c.pairs || c.kind === 'fusion' || c.kind === 'spec' || c.kind === 'triad') {
      const p = c.pairs ? c.pairs[0] : c;
      v.name = p.kind === 'spec' ? `${this.hostName(p)} · ${p.spec.name}` : this.pairName(p);
      v.tag = this.pairGo(p);
      v.desc = p.desc;
      v.hint = p.kind === 'spec' ? '觉醒 · 占 1 个名额，不再参与融合' : `${this.hostName(p)} + ${this.matName(p)}${p.frees === 0 ? '' : ' · 腾出 1 格'}`;
    } else if (c.kind === 'weapon' && !c.isNew) {
      const full = c.level >= maxLv(c.id);
      const n = upgradeNumbers(this.gs, c.id, c.level); // 现在打多少 → 选了以后打多少（ES-NUM-02）
      v.tag = full ? `Lv.${c.level - 1} → 满级` : `Lv.${c.level - 1} → ${c.level}`;
      v.stats = full ? n.stats.slice(0, 1) : n.stats; // 满级先写新能力，再写打死小怪几下
      v.tail = full ? n.stats.slice(1) : [];
      v.rest = n.rest;
      v.desc = n.ability || (n.stats.length || n.rest.length ? null : c.desc);
      v.full = [...n.stats, n.ability, n.rest.join('，')].filter(Boolean).join('\n');
    } else if (c.kind === 'weapon') {
      v.tag = '新技能 · 占 1 格';
      const b = baseDamage(c.id, 1), p = this.gs && this.gs.player;
      if (b) v.hint = [`${dmgName(c.id, b.sec)} ${num(b.v * (p ? p.stats.damageMul : 1))}`, v.hint].filter(Boolean).join(' · ');
    } else if (c.kind === 'passive') {
      v.tag = c.isNew ? '新被动' : `被动 Lv.${c.level - 1} → ${c.level}`;
      if (!c.isNew && PASSIVES[c.id]) v.desc = mergeDesc(PASSIVES[c.id].levelDesc(c.level - 1), c.desc);
      if (c.id === 'power') v.stats = this.mainLine({ dmg: this.gs ? 1 + 0.1 / this.gs.player.stats.damageMul : 1 }); // 加的是百分比：拿起始技能举例，看得见差多少
      v.hint = '不占技能格';
    } else if (c.kind === 'awaken') {
      v.tag = c.routes && c.routes.length > 1 ? '选方向 ›' : `觉醒 ${c.tier}`;
      if (c.routes && c.routes.length > 1) v.hint = '选择一种形态 · 本局锁定';
      else if (c.awaken && c.awaken.dmgMul > 1) v.stats = this.mainLine({ dmg: c.awaken.dmgMul }, c.id);
    } else {
      v.tag = c.tag || { affix: '词缀', grow: `成长 ${c.level}/${GROW_MAX}`, heal: '回复', relic: '遗物', event: '事件', upgrade: '升级' }[c.kind] || null;
      const a = c.kind === 'affix' ? SKILL_AFFIXES[c.affix] : null;
      if (a && a.damageMul) v.stats = this.mainLine({ dmg: a.damageMul, cd: a.cooldownMul }, c.id);
    }
    if (pinned) v.tag = '已保留';
    this.views.set(c, v);
    return v;
  }

  // 只按倍数变的卡（元素之力、觉醒、词缀）：拿这个技能（id 不写 = 起始技能，前面写上名字）现在的伤害算前后。k = { dmg, cd }
  mainLine(k, id) {
    const gs = this.gs, w = gs && gs.weapons, inst = w && (id ? w.owned.get(id) : w.mainInst);
    const a = inst && nowNumber(gs, inst), b = inst && nowNumber(gs, inst, k);
    return a && b ? damageLines(gs, a.v, b.v, a.sec, id ? '' : inst.def.name, inst.id).slice(0, 1) : [];
  }

  // 中文按字换行（Phaser 自带的换行按空格切词）；数字 / 英文 / 符号串保持在一起
  wrapLines(probe, text, width) {
    const ctx = probe.context;
    probe.style.syncFont(probe.canvas, ctx);
    const Wd = (s) => ctx.measureText(s).width;
    const lines = [];
    for (const para of String(text).split('\n')) {
      let cur = '';
      for (const t of para.match(/[A-Za-z0-9.+\-×%/~]+|\s+|[\s\S]/g) || []) {
        if (Wd(cur + t) <= width || (cur && /^[，。、；：）」』！？…%]$/.test(t))) { // 标点不放行首（允许略超一点）
          cur += t;
          continue;
        }
        if (cur.trim()) lines.push(cur.trimEnd());
        cur = /^\s+$/.test(t) ? '' : t;
        while (Wd(cur) > width) { // 单个串比一行还长：硬切
          let k = cur.length - 1;
          while (k > 1 && Wd(cur.slice(0, k)) > width) k--;
          lines.push(cur.slice(0, k));
          cur = cur.slice(k);
        }
      }
      lines.push(cur.trimEnd());
    }
    return lines;
  }

  // 一行截到 width 以内（截了补「…」）
  fitLine(probe, s, width, force = false) {
    const ctx = probe.context;
    probe.style.syncFont(probe.canvas, ctx);
    if (!force && ctx.measureText(s).width <= width) return s;
    let t = s;
    while (t.length > 1 && ctx.measureText(t + '…').width > width) t = t.slice(0, -1);
    return t + '…';
  }

  // 卡片文字排版：maxLines 行（说明 + 提示），放不下 → 截断 + 「详情 ›」
  measure(c, h) {
    const v = this.viewOf(c);
    const maxLines = Math.max(1, Math.floor((h - 100) / LINE_H));
    const probe = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '26px' }).setVisible(false);
    const lines = v.stats.map((s) => ({ text: s, stat: true }));
    if (v.desc) for (const l of this.wrapLines(probe, v.desc, TEXT_W - 26)) lines.push({ text: l }); // 留一个标点的余量（标点不放行首）
    probe.setFontSize(24);
    let hint = v.hint ? this.wrapLines(probe, v.hint, TEXT_W - 24) : [];
    let overflow = hint.length > 1;
    hint = hint.slice(0, 1);
    const room = maxLines - hint.length;
    probe.setFontSize(26);
    const chipW = 104;
    let cut = !v.rest; // 普通升级卡：放不下的整项不写（进详情），不切在半个数字上
    if (v.rest) {
      const wide = (s) => { probe.style.syncFont(probe.canvas, probe.context); return probe.context.measureText(s).width; };
      const tail = v.tail || [];
      for (const s of tail) { if (lines.length < room) lines.push({ text: s, stat: true }); else overflow = true; }
      const items = v.rest.slice();
      if (items.length && lines.length < room) {
        if (overflow || wide(items.join('，')) > TEXT_W) {
          overflow = true;
          while (items.length > 1 && wide(items.join('，')) > TEXT_W - chipW - 12) items.pop();
        }
        lines.push({ text: items.join('，') });
      } else if (items.length) overflow = true;
    }
    if (lines.length > room) {
      overflow = cut = true;
      lines.length = Math.max(0, room);
      if (lines.length) { const L = lines[lines.length - 1]; L.text = this.fitLine(probe, L.text, TEXT_W, true); }
    }
    if (overflow) {
      if (hint.length) { probe.setFontSize(24); hint[0] = this.fitLine(probe, hint[0], TEXT_W - chipW - 12, true); }
      else if (lines.length) { const L = lines[lines.length - 1]; L.text = this.fitLine(probe, L.text.replace(/…$/, ''), TEXT_W - chipW - 12, cut); }
    }
    probe.destroy();
    return { lines, hint: hint[0] || null, overflow, view: v };
  }

  // ---------------- 主界面（手牌）----------------
  clearHand() {
    for (const o of this.cardLayer) o.destroy();
    this.cardLayer = [];
    this.layout = [];
    for (const k of Object.keys(this.hits)) if (k !== 'load') delete this.hits[k];
  }

  renderHand() {
    this.warmFire(); // 重抽、排除、撤销以后才出现的融合卡也算
    this.closeSheet();
    this.clearHand();
    this.freshLayer();
    this.cardObjs = [];
    this.views = new WeakMap(); // 锁定状态可能变了
    const list = this.choices;
    const n = list.length;
    const solo = n === 1;
    const top = this.barBottom + 26;
    const bottom = this.noticeY - NOTICE_H / 2 - 6;
    let h = solo ? SOLO_H : CARD_H;
    let gap = CARD_GAP;
    if (!solo && n * h + (n - 1) * gap > bottom - top) {
      gap = 14;
      h = Math.max(176, Math.floor((bottom - top - (n - 1) * gap) / n));
    }
    const total = n * h + (n - 1) * gap;
    let y = solo && this.draft ? this.noticeY - 236 - h : top + Math.max(0, (bottom - top - total) / 2);
    if (solo && !this.draft) y = top + Math.max(0, (bottom - top - h) / 2);
    list.forEach((c, i) => {
      this.makeCard(c, i, y + h / 2, h);
      y += h + gap;
    });
    if (solo && this.draft) this.subtitle.setY(this.noticeY - 236 + 52);
    else this.subtitle.setY(this.noticeY);
    if (this.draft) this.drawFooter(solo);
    this.showNotice();
  }

  // 提示行：管理 / 屏蔽后的结果 + 撤销；没有时写受限原因 / 只有一项
  showNotice() {
    const st = this.capInfo && this.capInfo.st;
    const def = this.choices.length === 1 && this.draft ? '只有一项可选，轻点卡片即可获得'
      : !this.draft ? ''
        : st && st.blocked ? this.capInfo.short : '';
    this.subtitle.setText(this.note || def);
    if (this.subtitle.width > W - 180) this.subtitle.setScale((W - 180) / this.subtitle.width);
    else this.subtitle.setScale(1);
    if (this.undoBtn) { this.undoBtn.destroy(); this.undoBtn = null; }
    delete this.hits.undo;
    if (!this.undoState) { this.subtitle.setX(W / 2); return; }
    const t = this.add.text(0, this.subtitle.y, '撤销', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: GOLD, padding: { x: 18, y: 16 } }).setOrigin(0.5);
    const tw = this.subtitle.displayWidth, uw = t.width;
    const x0 = W / 2 - (tw + 8 + uw) / 2;
    this.subtitle.setX(x0 + tw / 2);
    t.setX(x0 + tw + 8 + uw / 2);
    this.bindTap(t, 'undo', () => this.undo(), (on) => t.setAlpha(on ? 0.6 : 1));
    this.undoBtn = t;
    this.cardLayer.push(t);
    this.hits.undo = { x: t.x, y: t.y, w: t.width, h: t.height, enabled: true };
  }

  // 底栏：更多（左）/ 换一批（中，金色，剩余次数）/ 跳过（右，弱化，有奖励写金额）；单卡只留跳过
  drawFooter(solo) {
    const d = this.draft;
    const unit = (CARD_W - FOOT_GAP * 2) / 3.55;
    const paid = (d.run && d.run.skipPaid) || 0;
    const reward = d.run && !d.run.trial && paid < (DRAFT_TOOLS.skipPaidMax ?? Infinity);
    const can = this.choices.some((c) => d.canUse('lock', c) || d.canUse('banish', c));
    const skip = this.stored ? '先存着' : reward ? `跳过 +${DRAFT_TOOLS.skipGold}金` : '跳过';
    const defs = solo
      ? [{ key: 'skip', label: skip, style: 'quiet', w: unit * 1.55, x: W / 2, on: true }]
      : [
        { key: 'more', label: '更多', style: 'dark', w: unit, x: PAD + unit / 2, on: can },
        { key: 'roll', label: `换一批　${d.tools.refresh}`, style: 'gold', w: unit * 1.55, x: PAD + unit + FOOT_GAP + unit * 0.775, on: d.tools.refresh > 0 },
        { key: 'skip', label: skip, style: 'quiet', w: unit, x: PAD + CARD_W - unit / 2, on: true },
      ];
    this.footButtons = {};
    for (const b of defs) {
      const c = this.button(b.x, this.footY, Math.round(b.w), FOOT_H, b.label, b.style, b.on, b.key, () => this.tool(b.key));
      this.cardLayer.push(c);
      this.footButtons[b.key] = this.hits[b.key];
    }
  }

  // 按钮（容器）：dark / gold / quiet；不可用时半透明、不接受点击
  button(x, y, w, h, label, style, on, id, fn) {
    const c = this.add.container(x, y);
    if (style !== 'quiet') c.add(this.add.image(0, 0, this.buttonTex(style, w, h)));
    const t = this.add.text(0, 0, label, {
      fontFamily: FONT, fontSize: '28px', fontStyle: style === 'quiet' ? 'normal' : 'bold',
      color: style === 'gold' ? '#33220c' : style === 'quiet' ? '#b6c5db' : '#d6e4f9',
    }).setOrigin(0.5);
    if (t.width > w - 20) t.setScale((w - 20) / t.width);
    c.add(t).setSize(w, h).setAlpha(on ? 1 : 0.45);
    if (on) this.bindTap(c, id, fn, (p) => c.setScale(p ? 0.978 : 1));
    this.hits[id] = { x, y, w, h, enabled: !!on, label };
    return c;
  }

  // 卡面图标：技能 / 觉醒 / 专精用元素图，融合（含分组）用融合图，被动用被动图标；其他是元素色字
  cardIcon(c, x, y, size, out) {
    const d = size * 0.92;
    const p = c.pairs ? (c.pairs.find((q) => q.kind === 'fusion') || c.pairs[0]) : c;
    const put = (objs, kind) => { for (const o of objs) { o.setPosition(x + (o.x || 0), y + (o.y || 0)); out.push(o); } return kind; };
    if (p.fusion && (p.kind === 'fusion' || p.pairs)) return put(fusionIcon(this, p.fusion.key, p.fusion.els, d), 'fusion');
    if (p.kind === 'triad' && this.gs) {
      const host = this.gs.weapons.owned.get(p.id);
      if (host && host.fusion) return put(fusionIcon(this, host.fusion.key, host.fusion.els, d), 'fusion');
    }
    if (c.kind === 'passive' && PASSIVE_ICON[c.id] && this.textures.exists('hud-passive-' + PASSIVE_ICON[c.id])) {
      return put([this.add.image(0, 0, 'hud-passive-' + PASSIVE_ICON[c.id]).setDisplaySize(d, d)], 'passive');
    }
    const host = c.kind === 'affix' && this.gs ? this.gs.weapons.owned.get(c.id) : null;
    if (host && host.fusion) return put(fusionIcon(this, host.fusion.key, host.fusion.els, d), 'fusion');
    const el = c.kind === 'grow' ? c.el : ['weapon', 'spec', 'awaken', 'affix', 'route'].includes(p.kind) ? elOf(host ? host.id : p.id) : null;
    if (el && HUD_ELEMENT_FRAME[el] !== undefined && this.textures.exists('hud-elements')) {
      return put([this.add.image(0, 0, 'hud-elements', HUD_ELEMENT_FRAME[el]).setDisplaySize(d, d)], 'skill');
    }
    const hue = this.hueOf(c);
    put([
      this.add.circle(0, 0, size * 0.36, 0x060b15, 1).setStrokeStyle(3, hue, 1),
      this.add.text(0, 0, c.icon || '✦', { fontFamily: FONT, fontSize: Math.round(size * 0.3) + 'px', fontStyle: 'bold', color: css(hue) }).setOrigin(0.5).setPadding(10).setShadow(0, 0, css(hue), 12, false, true),
    ], 'glyph');
    return 'glyph';
  }

  // 收藏的那一套里有这张（不改概率，只做标记）
  starred(c) { return !!(this.gs && this.gs.run && Book.marks(this.gs.run, c)); }

  makeCard(c, i, y, h) {
    const cx = W / 2;
    const hue = this.hueOf(c);
    const m = this.measure(c, h);
    const v = m.view;
    const left = -CARD_W / 2;
    const card = this.add.container(cx, y);
    const frame = choiceFrame(c);
    const items = [this.add.image(0, 0, this.cardTex(hue, h, frame))];
    const icons = [];
    const iconKind = this.cardIcon(c, left + 20 + ICON / 2, 0, ICON, icons);
    items.push(...icons);
    // 标签（右上）
    let tag = null, tagBox = null;
    const rows = m.lines.length + (m.hint ? 1 : 0);
    const blockH = TITLE_H + 12 + rows * LINE_H;
    const titleY = -blockH / 2 + TITLE_H / 2;
    const right = CARD_W / 2 - 24;
    if (v.tag) {
      tag = this.add.text(right - 10, titleY, v.tag, { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: v.tag === '已保留' ? '#ffdb92' : frame === null ? css(hue) : '#0a1222' }).setOrigin(1, 0.5);
      tagBox = this.add.graphics();
      const solid = frame !== null && v.tag !== '已保留'; // 有等级的卡：标签是等级色实心块、深色字
      tagBox.fillStyle(solid ? frame : 0x060b15, solid ? 1 : 0.4).fillRoundedRect(right - tag.width - 20, titleY - 18, tag.width + 20, 36, 10);
      if (!solid) tagBox.lineStyle(2, hue, 0.3).strokeRoundedRect(right - tag.width - 20, titleY - 18, tag.width + 20, 36, 10);
      items.push(tagBox, tag);
    }
    const title = this.add.text(left + TEXT_X, titleY, v.name, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0, 0.5);
    const titleMax = (tag ? right - tag.width - 20 - 12 : right) - (left + TEXT_X);
    if (title.width > titleMax) title.setScale(titleMax / title.width);
    items.push(title);
    // 说明（增强值着色）+ 提示
    let ly = -blockH / 2 + TITLE_H + 12;
    const descObjs = [];
    for (const L of m.lines) {
      const k = L.stat ? L.text.lastIndexOf('→ ') : -1;
      const a = this.add.text(left + TEXT_X, ly, k >= 0 ? L.text.slice(0, k + 2) : L.text, { fontFamily: FONT, fontSize: '26px', color: '#eaf0fb' });
      descObjs.push(a);
      if (k >= 0) descObjs.push(this.add.text(a.x + a.width, ly, L.text.slice(k + 2), { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: css(hue) }));
      ly += LINE_H;
    }
    items.push(...descObjs);
    let hint = null;
    if (m.hint) {
      hint = this.add.text(left + TEXT_X, ly + 2, m.hint, { fontFamily: FONT, fontSize: '24px', color: '#d0dbec' });
      items.push(hint);
    }
    const star = this.starred(c); // 收藏构筑（ES-BOOK-01 试验）：图标左上角一颗 ★
    if (star) items.push(this.add.text(left + 14, -h / 2 + 10, '★', { fontFamily: FONT, fontSize: '34px', color: GOLD }).setShadow(0, 0, '#000000', 6, true, true));
    const flash = this.add.image(0, 0, this.cardTex(hue, h, frame)).setBlendMode(ADD).setAlpha(0);
    const edge = this.add.image(0, 0, this.edgeTex(CARD_W, h)).setAlpha(0);
    items.push(flash, edge);
    card.add(items);
    card.setSize(CARD_W, h);
    this.bindTap(card, 'card' + i, () => this.tapCard(c, i), (on) => { card.setScale(on ? 0.98 : 1); edge.setAlpha(on ? 0.6 : 0); });
    this.cardLayer.push(card);
    card.flash = flash;
    card.edge = edge;
    this.cardObjs[i] = card;
    this.hits['card' + i] = { x: cx, y, w: CARD_W, h, enabled: true };
    // 「详情 ›」：独立控件（不选卡），只在文字放不下时出现
    let chip = null;
    if (m.overflow) {
      const cy = y + ly + 2 - (m.hint ? 0 : LINE_H) + 16;
      chip = this.add.text(cx + right, cy, '详情 ›', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: GOLD, backgroundColor: '#0a1321', padding: { x: 12, y: 6 } }).setOrigin(1, 0.5);
      this.bindTap(chip, 'chip' + i, () => this.openDetail(c), (on) => chip.setAlpha(on ? 0.6 : 1));
      this.cardLayer.push(chip);
      this.hits['chip' + i] = { x: chip.x - chip.width / 2, y: cy, w: chip.width, h: chip.height, enabled: true };
    }
    // 布局数据（世界坐标，按最终位置）：测试脚本检查文字有没有越界 / 重叠
    const abs = (o, ox, oy) => (o ? { x: cx + o.x - o.width * o.scaleX * ox, y: y + o.y - o.height * o.scaleY * oy, w: o.width * o.scaleX, h: o.height * o.scaleY } : null);
    const union = (os) => {
      if (!os.length) return { x: cx + left + TEXT_X, y: y + ly, w: 0, h: 0 };
      const bs = os.map((o) => abs(o, 0, 0));
      const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
      return { x: x0, y: y0, w: Math.max(...bs.map((b) => b.x + b.w)) - x0, h: Math.max(...bs.map((b) => b.y + b.h)) - y0 };
    };
    this.layout.push({
      name: v.name, kind: c.kind, frame, star, tagText: tag ? tag.text : null, descText: m.lines.map((L) => L.text).join('\n'), hintText: m.hint, icon: iconKind,
      card: { x: cx - CARD_W / 2, y: y - h / 2, w: CARD_W, h },
      title: abs(title, 0, 0.5), tag: tag && abs(tag, 1, 0.5), desc: union(descObjs), lines: descObjs.map((o) => abs(o, 0, 0)), hint: abs(hint, 0, 0),
      chip: chip && { x: chip.x - chip.width, y: chip.y - chip.height / 2, w: chip.width, h: chip.height },
    });
    // 进场：上移淡入 290 ms，逐卡错开 46 ms
    const objs = chip ? [card, chip] : [card];
    for (const o of objs) {
      const y1 = o.y;
      o.setAlpha(0).setY(y1 + 32);
      this.tweens.add({ targets: o, alpha: 1, y: y1, duration: ENTER_MS, delay: i * STAGGER_MS, ease: 'Cubic.easeOut' });
    }
  }

  // 点了一张卡：融合 / 专精组 → 方向清单（只有一种直达详情）；觉醒二选一 → 方向清单；融合 / 专精单卡 → 详情确认；其他一击生效
  tapCard(c, i) {
    if (c.pairs) {
      if (c.pairs.length === 1) this.inspect(c.pairs[0], null);
      else this.openFusions(c, 0);
      return;
    }
    if (c.routes && c.routes.length > 1) { this.openRoutes(c); return; }
    if (c.kind === 'fusion' || c.kind === 'spec' || c.kind === 'triad') { this.inspect(c, null); return; }
    this.finish(c, this.cardObjs[i]);
  }

  // 程序调用（测试 / 旧接口）：和点卡一样，但普通卡直接确认
  choose(c) {
    if (c.pairs || (c.routes && c.routes.length > 1) || c.kind === 'fusion' || c.kind === 'spec' || c.kind === 'triad') this.tapCard(c, this.choices.indexOf(c));
    else this.confirm(c);
  }

  // 选中：卡片亮起 225 ms 后返回战斗
  finish(c, card) {
    if (this.picked) return;
    this.picked = true;
    this.pressed = null;
    Sound.play('pick');
    if (card && card.flash) {
      card.edge.setAlpha(1);
      this.tweens.add({ targets: card.flash, alpha: 0.35, duration: PICK_MS });
      this.tweens.add({ targets: card, scale: 1.035, duration: PICK_MS });
    }
    this.time.delayedCall(PICK_MS, () => this.onPick(c));
  }

  confirm(c) {
    if (this.picked) return;
    this.picked = true;
    Sound.play('pick');
    this.onPick(c);
  }

  // ---------------- 底栏工具 ----------------
  tool(key) {
    if (this.picked || !this.draft) return;
    const d = this.draft;
    if (key === 'skip') { this.finish({ kind: 'skip', id: 'skip', name: '跳过' }, null); return; }
    if (key === 'more') { this.openMore(); return; }
    if (key === 'roll' || key === 'refresh') {
      const list = d.refresh();
      if (!list) return;
      Sound.play('pick');
      this.choices = list;
      this.undoState = null; // 换一批结束撤销窗口
      this.note = '已换一批';
      this.renderHand();
    }
  }

  // 管理（下次保留 / 本局排除）：只对一张卡，带次数，成功后可撤销；不合法时提示原因、不扣次数
  manage(c, action) {
    const d = this.draft;
    if (!d || this.picked) return false;
    const name = this.viewOf(c).name;
    if (action === 'lock') {
      if (!d.canUse('lock', c)) { this.note = '这张卡不能保留（只能保留技能 / 被动 / 词缀）'; this.renderHand(); return false; }
      this.remember();
      d.lock(c);
      this.note = `已保留「${name}」，下次升级仍会出现`;
    } else {
      if (!d.canUse('banish', c)) { this.note = d.learnedUpgrade(c) ? '已学技能的升级不能排除' : '这张卡不能排除（只能排除技能 / 被动 / 词缀）'; this.renderHand(); return false; }
      this.remember();
      const list = d.banish(c, this.choices);
      if (!list) { this.undoState = null; return false; }
      this.choices = list;
      this.note = `本局已排除「${name}」，已补一张`;
    }
    Sound.play('pick');
    this.renderHand();
    return true;
  }

  // ---- 本局屏蔽融合配方（ES-DRAFT-03）：只在融合详情里，立即补位，可撤销 ----
  banPair(c) {
    const d = this.draft;
    if (!d || this.picked || !c.fusion) return;
    this.remember();
    const list = d.blockPair(c.fusion, this.choices);
    if (!list) { this.undoState = null; return; }
    Sound.play('pick');
    this.choices = list;
    this.note = `本局已屏蔽「${c.fusion.name}」配方`;
    this.renderHand();
  }

  // 撤销点：手牌、次数、锁定、放逐名单、屏蔽配方、逻辑随机状态（补卡用过随机数）。新的管理操作 / 换一批 / 选定后失效
  remember() {
    const d = this.draft;
    this.undoState = {
      hand: this.choices.slice(), tools: { ...d.tools }, banned: new Set(d.banned), blocked: new Set(d.blockedPairs),
      lockKey: d.lockKey, lockShown: d.lockShown, rng: Rng.state(),
    };
  }

  undo() {
    const u = this.undoState;
    if (!u || this.picked) return;
    const d = this.draft;
    this.choices = u.hand;
    Object.assign(d.tools, u.tools);
    d.banned = u.banned;
    d.blockedPairs = u.blocked;
    d.lockKey = u.lockKey;
    d.lockShown = u.lockShown;
    Rng.setState(u.rng);
    this.undoState = null;
    this.note = '已撤销';
    Sound.play('pick');
    this.renderHand();
  }

  undoBan() { this.undo(); } // 旧名字

  // ---------------- 底部面板 ----------------
  closeSheet() {
    for (const o of this.sheetLayer) o.destroy();
    this.sheetLayer = [];
    for (const k of this.sheetIds) delete this.hits[k];
    this.sheetIds = [];
    this.sheet = null;
    this.backButton = null;
    this.detailOpen = false;
    this.capLabel = this.capLabel && this.capLabel.active ? this.capLabel : null;
  }

  // 返回一层（安卓返回键也走这里）；没有面板时不做事
  back() {
    if (this.picked || !this.sheet) return false;
    this.sheet.back();
    return true;
  }

  // 回到手牌（旧名字：形态 / 融合页的返回）：手牌没变，只收起面板
  closeRoutes() {
    this.fusionPage = null;
    this.routeCard = null;
    this.specCard = null;
    this.closeSheet();
    this.freshLayer();
  }

  /**
   * 画一个底部面板。o = { kind, title, desc, rows: [{ name, sub, go, icon(c), fn }], grid, body: { icon, text }, after: [文字],
   *   minors: [{ id, label, fn }], ok: { label, fn }, back: fn, backLabel }
   */
  drawSheet(o) {
    this.closeSheet();
    this.freshLayer();
    const L = this.sheetLayer;
    const ids = this.sheetIds;
    const reg = (id, b) => { this.hits[id] = b; ids.push(id); };
    L.push(this.add.rectangle(0, 0, W, H, 0x020611, 0.75).setOrigin(0).setInteractive()); // 挡住下面的卡和底栏
    const objs = [];
    const plan = []; // 先量高度再定位：[(top) => 放置]
    let y = 40;
    const text = (s, size, color, bold, width) => {
      const t = this.add.text(SHEET_PAD, 0, '', { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color, lineSpacing: 8 });
      t.setText(width ? this.wrapLines(t, s, width).join('\n') : s);
      t.raw = s; // 换行前的原文（测试读）
      objs.push(t);
      return t;
    };
    const head = text(o.title, 38, '#ffe3ad', true);
    if (head.width > SHEET_W) head.setScale(SHEET_W / head.width);
    plan.push([head, y]);
    y += 54;
    if (o.desc) {
      const t = text(o.desc, 26, '#c2d1e8', false, SHEET_W);
      plan.push([t, y]);
      y += t.height + 18;
    }
    const rowObjs = [];
    (o.rows || []).forEach((r, k) => {
      const rh = o.grid ? 92 : ROW_H;
      const rw = o.grid ? (SHEET_W - 16) / 2 : SHEET_W;
      const col = o.grid ? k % 2 : 0;
      if (o.grid && col === 1) y -= rh + 14;
      const c = this.add.container(SHEET_PAD + col * (rw + 16) + rw / 2, 0);
      const frame = r.inst ? ownedFrame(r.inst) : r.card ? choiceFrame(r.card) : null;
      c.add(this.add.image(0, 0, this.boxTex(Math.round(rw), rh, frame)));
      const icons = [];
      const isz = o.grid ? 60 : 78;
      if (r.inst) this.skillIcon(r.inst, -rw / 2 + 18 + isz / 2, 0, isz, icons);
      else if (r.card) this.cardIcon(r.card, -rw / 2 + 18 + isz / 2, 0, isz, icons);
      c.add(icons);
      const tx = -rw / 2 + 18 + isz + 16;
      const go = r.go ? this.add.text(rw / 2 - 18, 0, r.go, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: GOLD }).setOrigin(1, 0.5) : null;
      const maxW = (go ? go.x - go.width - 12 : rw / 2 - 18) - tx;
      const nm = this.add.text(tx, r.sub ? -18 : 0, r.name, { fontFamily: FONT, fontSize: o.grid ? '24px' : '28px', fontStyle: 'bold', color: '#f4f6ff' }).setOrigin(0, 0.5);
      if (nm.width > maxW) nm.setScale(maxW / nm.width);
      c.add(nm);
      let sub = null;
      if (r.sub) {
        sub = this.add.text(tx, 20, '', { fontFamily: FONT, fontSize: o.grid ? '21px' : '24px', color: '#bbcde5' }).setOrigin(0, 0.5);
        sub.setText(this.fitLine(sub, r.sub, maxW));
        c.add(sub);
      }
      if (go) c.add(go);
      c.setSize(rw, rh);
      const id = 'row' + k;
      if (r.fn) this.bindTap(c, id, r.fn, (on) => c.setScale(on ? 0.985 : 1));
      const ry = y + rh / 2;
      const ro = { name: r.name, sub: r.sub || null, go: r.go || null, subText: sub ? sub.text : null, frame, box: { x: c.x - rw / 2, y: 0, w: rw, h: rh } };
      plan.push([c, ry, (top) => { ro.box.y = top + ry - rh / 2; reg(id, { x: c.x, y: top + ry, w: rw, h: rh, enabled: !!r.fn, name: r.name }); }]);
      rowObjs.push(ro);
      objs.push(c);
      y += rh + 14;
    });
    if (o.body) {
      const bw = SHEET_W;
      const tx = -bw / 2 + 18 + 78 + 18;
      const t = this.add.text(tx, 0, '', { fontFamily: FONT, fontSize: '27px', fontStyle: 'bold', color: '#f4f6ff', lineSpacing: 8 }).setOrigin(0, 0.5);
      t.setText(this.wrapLines(t, o.body.text, bw / 2 - 18 - tx).join('\n'));
      const bh = Math.max(116, Math.round(t.height + 40));
      const c = this.add.container(W / 2, 0);
      const icons = [];
      if (o.body.card) this.cardIcon(o.body.card, -bw / 2 + 18 + 39, 0, 78, icons);
      c.add([this.add.image(0, 0, this.boxTex(bw, bh, o.body.card ? choiceFrame(o.body.card) : null)), ...icons, t]);
      plan.push([c, y + bh / 2]);
      objs.push(c);
      y += bh + 16;
    }
    for (const s of o.after || []) {
      if (!s) continue;
      const t = text(s, 25, '#c2d1e8', false, SHEET_W);
      plan.push([t, y]);
      y += t.height + 12;
    }
    for (const m of o.minors || []) {
      const t = this.add.text(W / 2, 0, m.label, { fontFamily: FONT, fontSize: '24px', color: '#aabbd3', padding: { x: 24, y: 20 } }).setOrigin(0.5);
      this.bindTap(t, m.id, m.fn, (on) => t.setAlpha(on ? 0.6 : 1));
      const my = y + 36;
      plan.push([t, my, (top) => reg(m.id, { x: W / 2, y: top + my, w: t.width, h: t.height, enabled: true, label: m.label })]);
      objs.push(t);
      y += 72;
    }
    y += 16;
    const fy = y + FOOT_H / 2;
    const unit = (SHEET_W - FOOT_GAP) / 2.55;
    const btns = o.ok
      ? [{ id: 'back', label: o.backLabel || '返回', style: 'dark', w: unit, x: SHEET_PAD + unit / 2, fn: o.back },
        { id: 'ok', label: o.ok.label, style: 'gold', w: unit * 1.55, x: SHEET_PAD + unit + FOOT_GAP + unit * 0.775, fn: o.ok.fn }]
      : [{ id: 'back', label: o.backLabel || '返回', style: 'dark', w: SHEET_W, x: W / 2, fn: o.back }];
    const made = {};
    for (const b of btns) {
      const c = this.button(b.x, 0, Math.round(b.w), FOOT_H, b.label, b.style, true, b.id, b.fn);
      ids.push(b.id);
      made[b.id] = c;
      plan.push([c, fy, (top) => { this.hits[b.id].y = top + fy; }]);
      objs.push(c);
    }
    y += FOOT_H + 34 + this.botDy;
    const top = Math.max(this.topDy + 40, H - y);
    const drawer = this.add.image(0, top, this.drawerTex(H - top)).setOrigin(0);
    L.push(drawer);
    for (const [obj, at, after] of plan) {
      obj.setY(top + at);
      if (after) after(top);
    }
    for (const obj of objs) { L.push(obj); obj.setDepth(1); }
    // 进场：上滑淡入 200 ms
    for (const obj of [drawer, ...objs]) {
      const y1 = obj.y;
      obj.setY(y1 + 48).setAlpha(0);
      this.tweens.add({ targets: obj, y: y1, alpha: 1, duration: 200, ease: 'Cubic.easeOut' });
    }
    this.backButton = made.back;
    this.sheet = { kind: o.kind, title: o.title, desc: o.desc || '', rows: rowObjs, body: o.body ? o.body.text : null, after: (o.after || []).filter(Boolean), ok: o.ok ? o.ok.label : null,
      minors: (o.minors || []).map((m) => m.label), top, back: o.back };
    return this.sheet;
  }

  // 融合 / 专精方向清单（每页至多四项）。返回 → 手牌
  openFusions(group, page = 0) {
    if (this.picked) return;
    const pairs = group.pairs;
    if (pairs.length === 1) { this.inspect(pairs[0], null); return; }
    const pages = Math.ceil(pairs.length / 4);
    page = ((page % pages) + pages) % pages;
    this.fusionPage = page;
    this.routeCard = null;
    this.specCard = null;
    this.group = group;
    const fus = pairs.some((p) => p.kind !== 'spec'), sp = pairs.some((p) => p.kind === 'spec');
    const rows = pairs.slice(page * 4, page * 4 + 4).map((p) => ({
      card: p, name: (this.starred(p) ? '★ ' : '') + this.pairName(p), go: this.pairGo(p),
      sub: p.kind === 'spec' ? p.spec.line || `${this.hostName(p)} · ${p.spec.active ? '主动释放' : '自动生效'}` : `${this.hostName(p)} + ${this.matName(p)}`,
      fn: () => this.inspect(p, () => this.openFusions(group, page)),
    }));
    this.drawSheet({
      kind: 'list', title: '选择强化方向',
      desc: fus && sp ? '融合把两个技能合成一个，觉醒让单个技能更强。' : fus ? '两项满级技能合成一个更强的。' : '觉醒让单个技能更强，每个技能一次，之后不再参与融合。',
      rows,
      minors: pages > 1 ? [{ id: 'next', label: `下一页　${page + 1} / ${pages}`, fn: () => this.openFusions(group, page + 1) }] : [],
      back: () => this.closeRoutes(),
    });
  }

  // 觉醒方向（两个形态）。返回 → 手牌
  openRoutes(c) {
    if (this.picked) return;
    this.routeCard = c;
    this.fusionPage = null;
    this.specCard = null;
    const picks = c.routes.map((r) => ({
      kind: 'route', id: c.id, name: `${ROUTE_NAMES[r.dir]} · ${r.cfg.name}`, desc: r.cfg.desc, color: c.color, icon: c.icon, route: r,
      pick: { ...c, routes: undefined, route: r.id, awaken: r.cfg },
    }));
    this.drawSheet({
      kind: 'routes', title: '选择觉醒方向', desc: '本局只能选择一个方向，选定后不再改。',
      rows: picks.map((p) => ({ card: p, name: p.name, sub: p.desc, go: '觉醒 ›', fn: () => this.inspect(p, () => this.openRoutes(c)) })),
      back: () => this.closeRoutes(),
    });
  }

  // 专精确认（旧名字）：直接打开这项的详情，返回 → 手牌
  openSpec(c) {
    this.inspect(c, null);
  }

  /**
   * 详情确认：融合写两项材料、结果、腾出的格子和词缀去留；专精写是否主动、名额、失去的配方（长列表可展开）；
   * 觉醒写本次收益和二觉预告。确认一次才生效；融合另有「本局屏蔽此配方」。back = null → 返回手牌
   */
  inspect(c, back, expand = false) {
    if (this.picked) return;
    const goBack = back || (() => this.closeRoutes());
    const st = this.capInfo && this.capInfo.st;
    const o = { kind: 'inspect', back: goBack, after: [], minors: [] };
    if (c.kind === 'spec') {
      this.specCard = c;
      const sp = st ? st.specs : null;
      o.title = c.spec.name;
      o.desc = `${c.spec.active ? '主动技能，需要手动释放。' : ''}占 1 个觉醒名额${sp ? `（${sp[0]}/${sp[1]} → ${sp[0] + 1}/${sp[1]}）` : ''}，本局「${this.hostName(c)}」不再参与融合。`;
      o.body = { card: c, text: [...(c.spec.dmgMul > 1 ? this.mainLine({ dmg: c.spec.dmgMul }, c.id) : []), c.desc].join('\n') };
      const f = c.forfeits || [];
      o.after.push(f.length ? `将放弃 ${expand ? f.join('、') : f.slice(0, 5).join('、')}${!expand && f.length > 5 ? ` 等 ${f.length} 种` : ''}` : '不放弃任何融合配方。');
      if (c.capNote) o.after.push(c.capNote);
      if (f.length > 5 && !expand) o.minors.push({ id: 'expand', label: '展开全部配方', fn: () => this.inspect(c, back, true) });
      o.ok = { label: '确认觉醒', fn: () => this.finish(c, null) };
    } else if (c.kind === 'fusion' || c.kind === 'triad') {
      const slot = c.frees === 0 ? '，不占也不腾格子' : st ? `，合成后腾出 1 格（在场 ${st.slots[0]}/${st.slots[1]} → ${st.slots[0] - 1}/${st.slots[1]}）` : '';
      o.title = this.pairName(c);
      o.desc = `${this.hostName(c)} + ${this.matName(c)}${slot}。`;
      o.body = { card: c, text: c.desc };
      if (c.hint) o.after.push(c.hint);
      if (c.kind === 'fusion' && this.draft) o.minors.push({ id: 'block', label: '本局屏蔽此配方（不影响单个元素）', fn: () => this.banPair(c) });
      o.ok = { label: '确认融合', fn: () => this.finish(c, null) };
    } else if (c.kind === 'route') {
      const r = c.route;
      o.title = r.cfg.name;
      o.desc = `${ROUTE_NAMES[r.dir]} · 本局锁定这个方向。`;
      o.body = { card: c, text: [...(r.cfg.dmgMul > 1 ? this.mainLine({ dmg: r.cfg.dmgMul }, c.id) : []), r.cfg.desc].join('\n') };
      if (r.next) o.after.push(`二觉 · ${r.next.name}　${r.next.desc}`);
      o.ok = { label: '确认觉醒', fn: () => this.finish(c.pick, null) };
    } else return;
    this.drawSheet(o);
  }

  // 长说明详情：完整文字 + 选择此项
  openDetail(c) {
    if (this.picked) return;
    const v = this.viewOf(c);
    const full = v.full || [...v.stats, c.desc].filter(Boolean).join('\n');
    this.drawSheet({
      kind: 'detail', title: v.name, desc: v.tag || '', body: { card: c, text: full },
      after: [c.hint || (v.hint !== c.hint ? v.hint : null)].filter(Boolean),
      ok: { label: '选择此项', fn: () => this.finish(c, null) }, back: () => this.closeRoutes(),
    });
    this.detailOpen = true;
  }

  // 更多：先选一张卡（只列能保留 / 排除的），返回不消耗
  openMore() {
    const d = this.draft;
    if (!d || this.picked) return;
    const rows = this.choices.filter((c) => d.canUse('lock', c) || d.canUse('banish', c)).map((c) => ({
      card: c, name: this.viewOf(c).name, go: '›',
      sub: [d.canUse('lock', c) ? '下次保留' : '', d.canUse('banish', c) ? '本局排除' : ''].filter(Boolean).join(' / '),
      fn: () => this.openManage(c),
    }));
    this.drawSheet({
      kind: 'more', title: '管理本轮卡片', desc: `先选一张卡，返回不会消耗次数。下次保留剩 ${d.tools.lock} 次 · 本局排除剩 ${d.tools.banish} 次`,
      rows, back: () => this.closeRoutes(),
    });
  }

  // 一张卡的合法动作：下次保留 / 本局排除（带次数和结果）。返回 → 更多
  openManage(c) {
    const d = this.draft;
    const rows = [];
    if (d.canUse('lock', c)) rows.push({ card: c, name: '下次保留', sub: '刷新或下次升级时仍会出现', go: `剩 ${d.tools.lock}`, fn: () => this.manage(c, 'lock') });
    if (d.canUse('banish', c)) rows.push({ card: c, name: '本局排除', sub: '本局不再出现，立即补一张', go: `剩 ${d.tools.banish}`, fn: () => this.manage(c, 'banish') });
    this.drawSheet({
      kind: 'manage', title: this.viewOf(c).name, desc: '只对这张卡生效，可以撤销。', rows,
      after: [!d.canUse('banish', c) && d.learnedUpgrade(c) ? '已学技能的升级不能排除。' : null],
      back: () => this.openMore(),
    });
  }

  // 技能摘要展开：名称、起始 / 副技能、累计元素、融合与专精名额
  openLoad() {
    const gs = this.gs;
    if (!gs || this.picked) return;
    const w = gs.weapons;
    const list = [...w.live()].sort((a, b) => (b.id === w.starter) - (a.id === w.starter));
    const rows = list.map((inst) => ({
      inst, name: gs.upgrades.skillName(inst),
      sub: inst.id === w.starter ? `主角技能${inst.spec ? ' · 觉醒 ' + inst.spec.name : inst.fusion ? ' · 融合' : ''}` : inst.spec ? `觉醒 · ${inst.spec.name}` : inst.fusion ? '融合' : inst.level >= w.maxLevel(inst.id) ? '满级' : `Lv.${inst.level}`,
    }));
    const cap = this.capInfo;
    this.drawSheet({
      kind: 'load', title: '当前技能', desc: '主角技能不占副技能格。', rows, grid: true,
      after: cap ? [`${cap.line}\n${cap.why}\n${cap.next}`] : [], back: () => this.closeRoutes(),
    });
    this.capLabel = this.sheetLayer.find((o) => o.type === 'Text' && cap && o.raw === `${cap.line}\n${cap.why}\n${cap.next}`) || null;
  }
}
