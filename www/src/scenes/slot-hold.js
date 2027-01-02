// 按住底栏一格不动，上方冒出说明；松手或开始走就收（ES-HOLD-01，字在 systems/slot-tip.js）。
// 不接触摸：只看摇杆那根手指按在哪、动没动，所以从底栏起手走路和原来一模一样。
/**
 * @module M07
 * @feature ES-HOLD-01.v
 * @owner Claude（外观 Codex）
 * @status REVIEW
 * @contract 不拦触摸、不暂停、不改摇杆；战斗没在跑时不出；出现时字不再变，松手才换
 * @depends M02/ES-HOLD-01, scenes/SkillBar.layout, systems/input.js
 * @verify tools/test/check-slot-hold.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { slotTip } from '../systems/slot-tip.js';

export const HOLD = { wait: 0.35, still: 16, reach: 36, right: 538 }; // 按住几秒、手指挪多远算走路、离格子中心多近算按中、说明右边到哪（再过去是清场和主角按钮）

export class SlotHold {
  constructor(hud) {
    this.hud = hud;
    this.t = 0;
    this.at = null; // 现在显示的是哪一格
    this.box = hud.add.container(0, 0).setDepth(50).setVisible(false);
  }

  // 按在哪一格：-1 主角，0 起副技能，null 都不是
  slotAt(x, y) {
    const L = this.hud.skillBar.layout, hit = (sx, sy, r) => Math.hypot(x - sx, y - sy) <= r;
    if (hit(L.starter.x, L.starter.y, Math.max(HOLD.reach, L.starter.s / 2))) return -1;
    const i = L.slots.findIndex(([sx, sy]) => hit(sx, sy, HOLD.reach));
    return i < 0 ? null : i;
  }

  update(dt) {
    const c = this.hud.gs.inputCtl, held = !!c && c.pointerId !== null && Math.hypot(c.stickX, c.stickY) <= HOLD.still && this.hud.gameRunning();
    const at = held ? this.slotAt(c.originX, c.originY) : null;
    if (at === null) { this.t = 0; if (this.at !== null) { this.at = null; this.box.setVisible(false); } return; }
    this.t += dt;
    if (this.at === null && this.t >= HOLD.wait) this.show(at);
  }

  show(at) {
    const tip = slotTip(this.hud.gs, at), L = this.hud.skillBar.layout;
    if (!tip) return;
    this.at = at;
    this.tip = tip;
    this.box.removeAll(true);
    const sc = this.hud, W = HOLD.right - 16, rows = [[tip.title, 27, '#ffe08a'], ...tip.lines.map((s) => [s, 21, '#e6ecfa'])];
    const texts = rows.map(([s, size, color]) => { const t = sc.add.text(0, 0, s, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color }); if (t.width > W - 40) t.setScale((W - 40) / t.width); return t; });
    const w = Math.max(...texts.map((t) => t.displayWidth)) + 40, h = texts.reduce((n, t) => n + t.displayHeight + 6, 0) + 22;
    const sx = at < 0 ? L.starter.x : L.slots[at][0], x = Math.max(16, Math.min(HOLD.right - w, sx - w / 2)), y = L.plate.y - 62 - h; // 高出手指一截
    const g = sc.add.graphics();
    g.fillStyle(HEX.uiPanel2, 0.95).fillRoundedRect(x, y, w, h, 14).lineStyle(2, HEX.gold, 0.8).strokeRoundedRect(x, y, w, h, 14);
    let ty = y + 13;
    for (const t of texts) { t.setPosition(x + 20, ty); ty += t.displayHeight + 6; }
    this.area = { x, y, w, h }; // 测试读
    this.box.add([g, ...texts]).setVisible(true);
  }
}
