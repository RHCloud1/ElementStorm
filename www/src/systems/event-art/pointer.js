// 事件点的屏外指引（T-095，Claude 美术）：箭头里放晶簇 / 锁扣剪影。只画画面，指向规则沿用原来的（指向事件点）。
// 位置收在安全框里，避开顶栏、技能栏和右侧的清场 / 主动按钮；事件点刚出屏时淡入、快进屏时淡出；位置平滑移动，绕开按钮时不跳。
import { poly, line, clamp01 } from './common.js';
import { MAP_EVENTS } from '../../config/map-events.js';
import { GAME_WIDTH } from '../../config/game.js';

const BOX = { l: 48, r: GAME_WIDTH - 48, t: 196, b: 1040 };
const COLORS = { altar: [0x8fe6ff, 0xf4fdff], cursed: [0xff6fc0, 0xffd3ec] };

function icon(g, kind, x, y, c, hi) {
  if (kind === 'storm') { // 风眼：两道旋着的弧
    for (const [r, a] of [[12, 0.4], [12, 3.54], [6.5, 1.9], [6.5, 5.04]]) g.lineStyle(3.2, r > 10 ? c : hi, 1).beginPath().arc(x, y, r, a, a + 2.1).strokePath();
    return;
  }
  if (MAP_EVENTS[kind]) { // 三种地图事件（T-122）：先用简单图形占位
    if (kind === 'trial') poly(g, [[x, y - 13], [x + 10, y], [x, y + 13], [x - 10, y]], hi);
    else if (kind === 'merchant') g.fillStyle(hi, 1).fillCircle(x, y + 3, 9).fillRect(x - 5, y - 11, 10, 6);
    else g.lineStyle(3.4, hi, 1).strokeCircle(x, y, 10).lineBetween(x, y - 6, x, y + 6);
    return;
  }
  if (kind === 'altar') {
    poly(g, [[x - 9, y + 9], [x - 12, y - 1], [x - 8, y - 6], [x - 4, y], [x - 4, y + 10]], c);
    poly(g, [[x + 9, y + 9], [x + 12, y + 1], [x + 8, y - 3], [x + 4, y + 2], [x + 4, y + 10]], c);
    poly(g, [[x, y - 14], [x + 5, y - 6], [x + 4, y + 9], [x, y + 13], [x - 4, y + 9], [x - 5, y - 6]], hi);
  } else {
    g.lineStyle(3.4, hi, 1).beginPath().arc(x, y - 4, 6.5, Math.PI, 0).strokePath();
    g.fillStyle(hi, 1).fillRoundedRect(x - 10, y - 4, 20, 15, 3);
    poly(g, [[x, y - 1], [x + 3.4, y + 3.5], [x, y + 8], [x - 3.4, y + 3.5]], 0x1a1026);
  }
}

export class EventPointer {
  // g：HUD 还没起来时先用战斗场景的 Graphics
  constructor(gs, g) {
    this.gs = gs;
    this.g = g;
    this.x = null;
    this.y = 0;
    this.alpha = 0;
  }

  // 屏边暗角画在 HUD 场景里，会把战斗场景的东西压暗 → 指引画到 HUD：暗角之上、按钮之下。HUD 重开后重新建
  layer() {
    const hud = this.gs.scene.get('Hud');
    if (this.g.scene === hud && this.g.active) return this.g;
    if (!hud || !hud.sys.isActive()) return this.g;
    const shade = hud.children.list.find((o) => o.texture && o.texture.key === 'vignette');
    if (!shade) return this.g;
    if (this.g.active) this.g.clear();
    this.g = hud.add.graphics();
    hud.children.moveAbove(this.g, shade);
    return this.g;
  }

  reset() {
    if (this.g.active) this.g.clear();
    this.x = null;
    this.alpha = 0;
  }

  // 右侧按钮占着的框（清场常驻；主动键有主动时才有）
  blocks() {
    const hud = this.gs.scene.get('Hud');
    const out = [];
    if (!hud || !hud.clearBtn) return out;
    out.push([hud.clearBtn.x, hud.clearBtn.y, 82 + 34, 38 + 34]);
    if (hud.actBtn && hud.actBtn.visible) out.push([hud.actBtn.x, hud.actBtn.y, 64 + 34, 64 + 34]);
    return out;
  }

  // a：事件点；dt 用来平滑
  update(dt, a) {
    const g = this.layer();
    if (!g.active) return;
    g.clear();
    const v = this.gs.cameras.main.worldView;
    if (!(v.width > 0)) return;
    // 出屏多远（按事件点本身，留 30 的身位）：0 → 70 淡入
    const out = Math.max(v.x - a.x, a.x - v.right, v.y - a.y, a.y - v.bottom) - 10;
    const want = clamp01(out / 70);
    this.alpha += (want - this.alpha) * Math.min(1, dt * 10 + (this.x === null ? 1 : 0));
    if (want <= 0 && this.alpha < 0.02) { this.x = null; return; }
    const px = this.gs.player.x - v.x, py = this.gs.player.y - v.y;
    const dx = a.x - this.gs.player.x, dy = a.y - this.gs.player.y;
    const cx = Math.min(BOX.r - 1, Math.max(BOX.l + 1, px)), cy = Math.min(BOX.b - 1, Math.max(BOX.t + 1, py));
    const kx = dx > 0 ? (BOX.r - cx) / dx : dx < 0 ? (BOX.l - cx) / dx : 1e9;
    const ky = dy > 0 ? (BOX.b - cy) / dy : dy < 0 ? (BOX.t - cy) / dy : 1e9;
    const k = Math.min(kx, ky);
    let tx = cx + dx * k, ty = cy + dy * k;
    for (const [bx, by, hw, hh] of this.blocks()) if (Math.abs(tx - bx) < hw && Math.abs(ty - by) < hh) tx = bx - hw;
    if (this.x === null) { this.x = tx; this.y = ty; } else {
      const s = Math.min(1, dt * 12);
      this.x += (tx - this.x) * s;
      this.y += (ty - this.y) * s;
    }
    const x = this.x, y = this.y, ang = Math.atan2(a.y - (v.y + y), a.x - (v.x + x)), al = this.alpha;
    const [c, hi] = a.tint || COLORS[a.kind] || COLORS.altar; // tint：风眼跟元素走
    const at = (r, o) => [x + Math.cos(ang + o) * r, y + Math.sin(ang + o) * r];
    const tip = [at(39, 0), at(25, 0.62), at(21, 0), at(25, -0.62)];
    poly(g, tip, c, 0.95);
    line(g, tip, 1.5, hi, 0.9, true);
    g.fillStyle(0x0a1022, 0.8).fillCircle(x, y, 23);
    g.lineStyle(2.5, c, 0.9).strokeCircle(x, y, 23);
    icon(g, a.kind, x, y, c, hi);
    g.setAlpha(al);
  }
}
