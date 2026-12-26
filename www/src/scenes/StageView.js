// 全部关卡（ES-HUB-01）：主界面底栏「关卡」或关卡卡片进来。一页 7 张 = 七个世界，第二页起是「噩梦」循环；点已解锁的卡片直接开战。
// 每张写元素环境、今天的敌情、出没的怪、关底、星级和这次开战要多少能量；没解锁的压暗、写解锁条件。灾变只作用于主线，所以开关也放在这页右上。
// 测试脚本：s.cards（容器，带 energyCost）、s.page / s.maxPage / s.drawPage()。
import { GAME_WIDTH as W, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { stageAt, biasText, starText } from '../config/stages.js';
import { ENEMIES } from '../config/enemies.js';
import { intelFor } from '../config/intel.js';
import { ENERGY } from '../config/energy.js';
import { calamityOpen } from '../config/calamity.js';
import { Save } from '../systems/save.js';
import { Energy } from '../systems/energy.js';
import { formatTime } from '../core/math.js';
import { landscape, panel } from './StormTitle.js';
import { hubIcon } from './hub-icons.js';
import { cssOf, readable, fit, tapper, pageHeader, backButton, walletBar, goldTitle, darkButton, intelChip, calm } from './hub-kit.js';

const CARD_W = 660;
const CARD_H = 128;
const GAP = 10;
const TOP = 184;
export const PER_PAGE = 7;

export function drawStages(s) {
  pageHeader(s);
  backButton(s, () => s.openView('home'));
  s.wallet = walletBar(s, 118, ['energy', 'gold', 'cores'], { onCores: () => s.go('Shop') });
  s.energyText = s.wallet.energyText || null;
  s.coresText = s.wallet.coresText;
  goldTitle(s, W / 2, 138, '选 择 关 卡', 40);
  if (calamityOpen(Save)) {
    const b = darkButton(s, W - 92, 138, 124, 50, ' ', { size: 23, color: 0xff9a6b });
    b.setInteractive({ useHandCursor: true });
    tapper(b, () => s.openCalamity());
    s.calBtn = b.label;
    s.calLabel();
  }
  const unlocked = Save.unlocked;
  s.maxPage = Math.floor((unlocked - 1) / PER_PAGE);
  s.page = Math.min(s.maxPage, Math.floor((s.sel - 1) / PER_PAGE));
  s.drawPage();
}

export function drawStagePage(s) {
  for (const c of s.cards) c.destroy();
  s.cards = [];
  for (let k = 0; k < PER_PAGE; k++) {
    const n = s.page * PER_PAGE + k + 1;
    s.cards.push(stageCard(s, W / 2, TOP + k * (CARD_H + GAP) + CARD_H / 2, stageAt(n), n <= Save.unlocked, k));
  }
  const y = TOP + PER_PAGE * (CARD_H + GAP) + 44;
  if (s.maxPage > 0) {
    // 翻页（通关第 7 关后出现第二页）
    s.cards.push(s.add.text(W / 2, y, `${s.page + 1} / ${s.maxPage + 1}`, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5));
    for (const d of [-1, 1]) {
      if (d < 0 ? s.page <= 0 : s.page >= s.maxPage) continue;
      const b = darkButton(s, W / 2 + d * 150, y, 150, 58, d < 0 ? '‹ 上一页' : '下一页 ›', { size: 24 });
      b.setInteractive({ useHandCursor: true });
      tapper(b, () => { s.page += d; s.pageDir = d; s.drawPage(); });
      s.cards.push(b);
    }
  } else {
    const trim = s.add.graphics();
    for (const k of [-1, 1]) trim.lineStyle(1.5, 0xe5c188, 0.62).lineBetween(W / 2 + k * 40, y, W / 2 + k * 216, y);
    for (const [dx, r] of [[-26, 5], [0, 10], [26, 5]]) trim.fillStyle(0xefcd91, 1).fillTriangle(W / 2 + dx - r, y, W / 2 + dx, y - r, W / 2 + dx + r, y).fillTriangle(W / 2 + dx - r, y, W / 2 + dx, y + r, W / 2 + dx + r, y);
    s.cards.push(trim);
  }
}

function stageCard(s, x, y, st, open, i) {
  const left = -CARD_W / 2;
  const accent = st.accent;
  const c = s.add.container(x, y);
  const best = Save.best(st.n);
  const bg = panel(s, CARD_W, CARD_H, 0x091426, 0.99).setStrokeStyle(2, open ? accent : HEX.uiBorder, open ? 0.9 : 0.5);
  const stripe = s.add.rectangle(left + 2, 0, 4, CARD_H - 42, open ? accent : HEX.uiBorder, 1);
  const vista = landscape(s, (st.n - 1) % 7).setAlpha(open ? 1 : 0.6);
  const plate = panel(s, 48, 40, 0x091426, 0.88, 10).setPosition(left + 32, -36).setStrokeStyle(1, accent, 0.7);
  const num = s.add.text(left + 32, -36, String(st.n).padStart(2, '0'), {
    fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: open ? readable(accent) : CSS.uiDim,
  }).setOrigin(0.5).setPadding(16);
  if (open) num.setShadow(0, 0, cssOf(accent), 12, false, true);
  const title = s.add.text(left + 187, open ? -38 : -18, st.title, {
    fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: open ? CSS.uiText : '#e2e6f5',
  }).setOrigin(0, 0.5);
  const parts = [bg, vista, stripe, plate, num, title];
  if (open) {
    parts.push(s.add.text(left + 187, 2, `元素环境：${biasText(st.elementBias, s.names)}`, {
      fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: readable(accent),
    }).setOrigin(0, 0.5));
    const foes = st.enemies.map((id) => ENEMIES[id]?.name).filter(Boolean).join('、');
    // 今天开局来哪一类怪（ES-INTEL-01），放在这一行最前面
    const intel = intelFor(st.n, !!(best && best.cleared), Energy.today());
    const chip = intel ? intelChip(s, left + 187, 36, intel) : null;
    if (chip) parts.push(chip);
    parts.push(s.add.text(left + 187 + (chip ? chip.w + 10 : 0), 36, `出没：${foes}　关底：${ENEMIES[st.bosses[st.bosses.length - 1].id].name}`, {
      fontFamily: FONT, fontSize: '20px', color: '#bbc8dd',
    }).setOrigin(0, 0.5));
    const tag = best && best.cleared ? starText(best.stars || 1) : best ? `最好 ${formatTime(best.time)}` : ''; // 3 星评价（ES-STAR-01）
    let right = CARD_W / 2 - 20;
    if (tag) {
      const tt = s.add.text(right, -38, tag, {
        fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: best.cleared ? CSS.gold : CSS.uiDim,
      }).setOrigin(1, 0.5);
      parts.push(tt);
      right -= tt.width + 16;
    }
    // 主线能量（T-013）：这次开战扣多少，放在标题行星级左边
    if (ENERGY.enabled) {
      const cost = s.costOf(st.n);
      parts.push(s.add.text(right, -38, cost.short, { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: cost.color }).setOrigin(1, 0.5));
      c.energyCost = cost.cost; // 测试读取
    }
  } else {
    parts.push(s.add.text(left + 187, 20, `通关第 ${st.n - 1} 关解锁`, { fontFamily: FONT, fontSize: '22px', color: '#aebbd4' }).setOrigin(0, 0.5));
    parts.push(s.add.image(CARD_W / 2 - 42, 0, hubIcon(s, 'lock')).setDisplaySize(44, 44).setAlpha(0.8));
  }
  // 太长的行等比缩到右边界以内；标题让开右边的能量和星级
  for (const obj of parts) {
    if (obj.type !== 'Text' || obj.originX !== 0) continue;
    const end = obj === title ? Math.min(310, ...parts.filter((t) => t.type === 'Text' && t.originX === 1).map((t) => t.x - t.width - 12)) : 315;
    fit(obj, end - obj.x);
  }
  c.add(parts).setSize(CARD_W, CARD_H);
  if (open) {
    c.setInteractive({ useHandCursor: true });
    tapper(c, () => s.startStage(st.n), bg, accent);
  }
  const end = open ? 1 : 0.92;
  if (calm()) return c.setAlpha(end);
  // 翻页从那一边滑进来，第一次进来只浮现
  c.setAlpha(0).setX(x + s.pageDir * 90);
  s.tweens.add({ targets: c, alpha: end, x, duration: 220, delay: i * 18, ease: 'Cubic.easeOut' });
  return c;
}
