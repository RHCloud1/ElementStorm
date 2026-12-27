// 主界面和局外各页共用的零件（ES-HUB-01）：底图、返回键、钱包条、标题字、金色主按钮、弹窗底板、提示、点击手感。
import { Settings } from '../systems/settings.js';
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { ENERGY } from '../config/energy.js';
import { Save } from '../systems/save.js';
import { Energy } from '../systems/energy.js';
import { Sound } from '../systems/sound.js';
import { INTEL } from '../config/intel.js';
import { HUD_ELEMENT_FRAME, RES_FRAME } from './SkillBar.js';
import { panel } from './StormTitle.js';
import { hubIcon } from './hub-icons.js';
import { touchPad } from './touch-pad.js';

export const GOLD = 0xf0cd8a;   // 金边
export const NIGHT = 0x0a1226;  // 面板底色
const SERIF = '"STKaiti","KaiTi","Songti SC",serif';

export const cssOf = (hex) => '#' + hex.toString(16).padStart(6, '0');

// 深色底上看得清的文字色：太暗的元素色（雷紫、暗紫）往白里调，调到够亮为止；本来就亮的不动
export function readable(hex) {
  let c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  const lum = () => 0.2126 * (c[0] / 255) ** 2.2 + 0.7152 * (c[1] / 255) ** 2.2 + 0.0722 * (c[2] / 255) ** 2.2;
  for (let i = 0; i < 8 && lum() < 0.26; i++) c = c.map((v) => v + (255 - v) * 0.12);
  return cssOf((Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]));
}

export const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// 场景参数只用一次：Phaser 不带参数 start 时会沿用上一次的参数（能量弹窗、关卡页会自己又冒出来）
export function takeOpts(s, data) {
  s.sys.settings.data = {};
  return data || {};
}

// 太宽就等比缩小
export function fit(t, width) {
  if (t.width > width) t.setScale(width / t.width);
  return t;
}

// 按下缩一点、抬起触发；滑出去不算
// 低特效 / 减少动态：不做过渡
export const calm = () => Settings.fxMul < 0.4;

// 新画面第一帧要画很多字，手机上会顿一下；这一下不算进动画时间，不然动画被吃掉一大半，看着像没有。
// 只管头三帧：一直开着的话，画面慢的手机上动画会变成慢动作
export function smoothStart(s) {
  const tw = s.tweens;
  tw.setLagSmooth(50, 16);
  if (s.lagFrames > 0) { s.lagFrames = 3; return; }
  s.lagFrames = 3;
  const tick = () => { if (--s.lagFrames > 0) return; s.events.off('postupdate', tick); s.events.off('shutdown', stop); tw.setLagSmooth(500, 33); };
  const stop = () => { s.lagFrames = 0; s.events.off('postupdate', tick); };
  s.events.on('postupdate', tick);
  s.events.once('shutdown', stop);
}

// 弹窗出现：淡入 + 往上浮一点
export function popIn(s, layer) {
  if (calm()) return;
  smoothStart(s);
  layer.setAlpha(0.02).setY(20); // 不能从 0 开始：全透明的东西点不到，头一两帧会点穿到后面的页面
  s.tweens.add({ targets: layer, alpha: 1, y: 0, duration: 170, ease: 'Cubic.easeOut' });
}

// 弹窗关掉：马上不接点击，淡出后再删
export function closeOut(s, layer) {
  if (!layer || !layer.active) return;
  if (calm()) { layer.destroy(); return; }
  const off = (o) => { if (o.input) o.disableInteractive(); if (o.list) o.list.forEach(off); };
  off(layer);
  s.tweens.killTweensOf(layer);
  s.tweens.add({ targets: layer, alpha: 0, y: 12, duration: 110, ease: 'Quad.easeIn', onComplete: () => layer.destroy() });
}

// 数字滚过去：fmt(n) = 要写的整句
export function rollText(s, t, from, to, fmt = String, delay = 320) {
  if (calm() || from === to) { t.setText(fmt(to)); return; }
  t.setText(fmt(from));
  s.tweens.addCounter({ from, to, duration: 420, delay, ease: 'Cubic.easeOut', onUpdate: (w) => { if (t.active) t.setText(fmt(Math.round(w.getValue()))); }, onComplete: () => { if (t.active) t.setText(fmt(to)); } });
}

// 领到的东西从按钮飞到放它的地方。icon = [贴图, 帧]；from / to = [x, y]
export function flyTo(s, icon, from, to, { n = 7, size = 32, delay = 0 } = {}) {
  if (calm()) return;
  for (let i = 0; i < n; i++) {
    const j = (i * 0.618 + 0.2) % 1, a = j * Math.PI * 2, r = 40 + ((j * 2.7) % 1) * 50; // 散开得不整齐，但每次一样
    const mx = from[0] + Math.cos(a) * r, my = from[1] + Math.sin(a) * r * 0.8;
    const o = s.add.image(from[0], from[1], ...icon).setDisplaySize(size, size).setDepth(125).setAlpha(0);
    const p = { t: 0 };
    s.tweens.add({
      targets: p, t: 1, delay: delay + i * 28, duration: 480, ease: 'Sine.easeInOut',
      onUpdate: () => { const t = p.t, u = 1 - t; o.setAlpha(1).setPosition(u * u * from[0] + 2 * u * t * mx + t * t * to[0], u * u * from[1] + 2 * u * t * my + t * t * to[1]); },
      onComplete: () => o.destroy(),
    });
  }
}

export function tapper(c, fn, bg, color) {
  let armed = false;
  c.on('pointerdown', () => { armed = true; c.setScale(0.98); if (bg) bg.setStrokeStyle(3, color, 1); });
  c.on('pointerout', () => { armed = false; c.setScale(1); if (bg) bg.setStrokeStyle(2, color, 0.9); });
  c.on('pointerup', () => {
    c.setScale(1);
    if (armed) fn();
    armed = false;
  });
}

// 局外各页的底图：标题那张画压暗，和主界面是同一个世界
export function pageBackdrop(s) {
  s.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 1).setOrigin(0, 0);
  return s.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'storm-title').setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setAlpha(0.21);
}

// 页头暗条 + 细金线
export function pageHeader(s) {
  s.add.rectangle(GAME_WIDTH / 2, 47, GAME_WIDTH, 94, 0x070e20, 0.8);
  s.add.rectangle(GAME_WIDTH / 2, 94, 660, 1, 0xf6d593, 0.55);
}

export function goldTitle(s, x, y, text, size) {
  const t = s.add.text(x, y, text, {
    fontFamily: SERIF, fontSize: size + 'px', fontStyle: 'bold', color: '#fff3cf', stroke: '#291631', strokeThickness: Math.max(3, Math.round(size / 20)), padding: { x: 14, y: 14 },
  }).setOrigin(0.5).setShadow(0, 3, '#0a0d28', 9, true, true);
  const g = t.context.createLinearGradient(0, 14, 0, 14 + size * 1.1);
  g.addColorStop(0, '#fffefa');
  g.addColorStop(0.56, '#fff3c8');
  g.addColorStop(1, '#ffac46');
  t.setFill(g);
  return t;
}

export function backButton(s, fn, y = 44) {
  const b = s.add.text(12, y, '‹ 返回', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#d9e2f5', padding: { x: 14, y: 14 } })
    .setOrigin(0, 0.5);
  touchPad(b, 12, 12).on('pointerup', () => { Sound.play('pick'); fn(); });
  return b;
}

const CAP = { energy: [214, 0x5cc8ff], gold: [170, 0xf0c060], cores: [178, 0xa98bff] };

/**
 * 钱包条：从 left 往右排几个胶囊（energy / gold / cores）。返回 { box, energyText, goldText, coresText, refresh() }；
 * 能量胶囊下面有一行「多久后 +1」。onCores 给了的话晶核胶囊带「＋」，点了进去凝炼。
 */
export function walletBar(s, left, items, { y = 44, onCores = null } = {}) {
  const box = s.add.container(0, 0);
  const out = { box, get text() { return `金币 ${Save.gold}　晶核 ${Save.cores}`; } }; // text：测试脚本读取
  let x = left;
  for (const k of items) {
    if (k === 'energy' && !ENERGY.enabled) continue;
    const [w, color] = CAP[k];
    const c = s.add.container(x + w / 2, y);
    const icon = k === 'energy' ? s.add.image(0, 0, hubIcon(s, 'bolt')).setDisplaySize(36, 36)
      : k === 'gold' ? s.add.image(0, 0, 'coin').setDisplaySize(30, 30)
        : s.add.image(0, 0, 'hud-resources', RES_FRAME.cores).setDisplaySize(38, 38);
    const t = s.add.text(-w / 2 + 48, 0, '', {
      fontFamily: FONT, fontSize: k === 'energy' ? '21px' : '24px', fontStyle: 'bold', color: k === 'gold' ? CSS.gold : k === 'cores' ? '#c9b8ff' : '#a9ecff',
    }).setOrigin(0, 0.5);
    c.add([panel(s, w, 46, NIGHT, 0.84, 23).setStrokeStyle(1.5, color, 0.75), icon.setPosition(-w / 2 + 25, 0), t]);
    out[k + 'Text'] = t;
    if (k === 'energy') {
      out.next = s.add.text(0, 35, '', { fontFamily: FONT, fontSize: '16px', color: '#a9c4dc' }).setOrigin(0.5).setStroke('#070b1c', 4);
      c.add(out.next);
    }
    if (k === 'cores' && onCores) {
      const plus = s.add.graphics();
      plus.fillStyle(0x7a55ff, 1).fillCircle(w / 2 - 22, 0, 14).fillStyle(0xffffff, 1).fillRect(w / 2 - 29, -1.5, 14, 3).fillRect(w / 2 - 23.5, -7, 3, 14);
      c.add(plus);
      c.setSize(w, 80).setInteractive({ useHandCursor: true });
      tapper(c, onCores);
    }
    out[k + 'Room'] = w - 60 - (k === 'cores' && onCores ? 28 : 0);
    box.add(c);
    x += w + 10;
  }
  out.refresh = () => {
    if (out.energyText) {
      const left = Energy.nextIn();
      fit(out.energyText.setScale(1).setText(`能量 ${Energy.value}/${ENERGY.max}`), out.energyRoom);
      out.next.setText(left > 0 ? `${mmss(left)} 后 +1` : '');
    }
    if (out.goldText) fit(out.goldText.setScale(1).setText(String(Save.gold)), out.goldRoom);
    if (out.coresText) fit(out.coresText.setScale(1).setText(String(Save.cores)), out.coresRoom);
  };
  out.refresh();
  if (out.energyText) s.time.addEvent({ delay: 1000, loop: true, callback: out.refresh });
  return out;
}

// 金色主按钮（和标题「开始游戏」同一套画法）；dim = 灰掉不能点
export function goldButton(s, x, y, w, h, label, { sub = '', size = 42, dim = false } = {}) {
  const c = s.add.container(x, y);
  const g = s.add.graphics();
  const rings = dim ? [[0, 0x7b86a6], [3, 0x161c30], [10, 0x59637f], [12, 0x6d7896]] : [[0, 0xffdf91], [3, 0x412449], [10, 0xffcd6d], [12, 0xffe1a0]];
  for (const [k, color] of rings) g.fillStyle(color).fillRoundedRect(-w / 2 + k, -h / 2 + k, w - 2 * k, h - 2 * k, Math.max(8, h / 2 - k - 22));
  if (!dim) {
    g.fillStyle(0xfff3cf, 0.55).fillRoundedRect(-w / 2 + 16, -h / 2 + 15, w - 32, h * 0.26, 10);
    for (const k of [-1, 1]) {
      const d = k * (w / 2 - 44);
      g.fillStyle(0x99602d).fillTriangle(d - 8, 0, d, -14, d + 8, 0).fillTriangle(d - 8, 0, d, 14, d + 8, 0);
    }
  }
  const t = s.add.text(0, sub ? -13 : 0, label, { fontFamily: FONT, fontSize: size + 'px', fontStyle: 'bold', color: dim ? '#1b2136' : '#412544' }).setOrigin(0.5);
  c.add([g, fit(t, w - 130)]);
  c.label = t;
  if (sub) {
    c.sub = fit(s.add.text(0, 24, sub, { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: dim ? '#232b45' : '#7d4322' }).setOrigin(0.5), w - 110);
    c.add(c.sub);
  }
  return c.setSize(w, h);
}

// 深色次要按钮
export function darkButton(s, x, y, w, h, label, { sub = '', size = 30, color = GOLD } = {}) {
  const c = s.add.container(x, y);
  const bg = panel(s, w, h, 0x141d38, 0.96, Math.min(24, h / 2 - 4)).setStrokeStyle(2, color, 0.9);
  const t = s.add.text(0, sub ? -14 : 0, label, { fontFamily: FONT, fontSize: size + 'px', fontStyle: 'bold', color: cssOf(color) }).setOrigin(0.5);
  c.add([bg, fit(t, w - 24)]);
  c.bg = bg;
  c.label = t;
  if (sub) {
    c.sub = fit(s.add.text(0, 22, sub, { fontFamily: FONT, fontSize: '18px', color: '#b9c6de' }).setOrigin(0.5), w - 20);
    c.add(c.sub);
  }
  return c.setSize(w, h);
}

// 状态小胶囊：using 使用中（绿）/ own 可以换上（金）/ price 晶核价格（紫，old = 划掉的原价）
export function stateTag(s, x, y, w, kind, { label = '', price = 0, old = 0 } = {}) {
  const c = s.add.container(x, y);
  const [fill, line, color] = { using: [0x16302a, 0x6fd6a0, '#9fe8b8'], own: [0x2a2416, 0xf0c060, CSS.gold], price: [0x2b1f57, 0xa98bff, '#ffffff'] }[kind];
  const t = (str, size, col) => s.add.text(0, 0, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: 'bold', color: col });
  c.add(panel(s, w, 46, fill, 1, 23).setStrokeStyle(1.5, line, 0.9));
  if (kind !== 'price') return c.add(t(label || (kind === 'using' ? '使用中' : '换上'), 21, color).setOrigin(0.5));
  const num = t(String(price), 27, color).setOrigin(0, 0.5), was = old ? t(String(old), 18, '#a99cd6').setOrigin(0, 0.5) : null;
  let left = -(42 + num.width + (was ? 10 + was.width : 0)) / 2;
  c.add([s.add.image(left + 18, 0, 'hud-resources', RES_FRAME.cores).setDisplaySize(38, 38), num.setX(left += 42)]);
  if (was) {
    was.setPosition(left + num.width + 10, 2);
    c.add([was, s.add.rectangle(was.x + was.width / 2, 2, was.width + 6, 2, 0xa99cd6)]);
  }
  return c;
}

// 敌情小标签（ES-INTEL-01）：虫潮 / 重甲 / 突袭；左边对齐 x。返回容器，w = 宽
export function intelChip(s, x, y, id, size = 19) {
  const it = INTEL[id];
  const t = s.add.text(0, 0, it.name, { fontFamily: FONT, fontSize: size + 'px', fontStyle: 'bold', color: it.css }).setOrigin(0.5);
  const w = Math.round(t.width + 20), c = s.add.container(x + w / 2, y);
  c.add([panel(s, w, size + 11, 0x151a30, 0.95, 9).setStrokeStyle(1.5, it.color, 0.85), t]);
  c.w = w;
  return c;
}

// 一排元素小图标，左边对齐 x；返回 [图标]
export function elementRow(s, x, y, els, d = 28, gap = 4) {
  return els.map((el, i) => s.add.image(x + d / 2 + i * (d + gap), y, 'hud-elements', HUD_ELEMENT_FRAME[el] ?? 0).setDisplaySize(d, d));
}

// 弹窗底板：遮罩（挡住下面的点击）+ 圆角面板 + 标题。返回 { layer, cx, cy, top, w }
export function dialogFrame(s, h, title, { w = 672, color = GOLD, titleColor = CSS.gold } = {}) {
  const cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2, top = cy - h / 2;
  const layer = s.add.container(0, 0).setDepth(100);
  layer.add([
    s.add.rectangle(0, -60, GAME_WIDTH, GAME_HEIGHT + 120, HEX.void, 0.84).setOrigin(0, 0).setInteractive(), // 上下多盖一点：弹窗浮动时不露边
    panel(s, w, h, 0x101830, 0.99, 22).setStrokeStyle(2, color, 0.9).setPosition(cx, cy),
  ]);
  if (title) layer.add(s.add.text(cx, top + 50, title, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: titleColor }).setOrigin(0.5));
  if (!s.still) popIn(s, layer); // still：原地重画（领完奖），不再浮一次
  return { layer, cx, cy, top, w };
}

export function closeText(s, layer, x, y, fn) {
  const t = s.add.text(x, y, '关闭', { fontFamily: FONT, fontSize: '30px', color: CSS.uiText, padding: { x: 40, y: 14 } }).setOrigin(0.5).setInteractive({ useHandCursor: true });
  t.on('pointerup', fn);
  layer.add(t);
  return t;
}

export function redDot(s, x, y) {
  const g = s.add.graphics();
  g.fillStyle(0x1a0c1c, 1).fillCircle(x, y, 11).fillStyle(0xff4d5e, 1).fillCircle(x, y, 8.5).fillStyle(0xffffff, 0.8).fillCircle(x - 3, y - 3, 2.4);
  return g;
}

// 一行提示，1.8 秒后消失
export function toast(s, text, y = 740) {
  if (s.toastT) s.toastT.destroy();
  const t = (s.toastT = s.add.text(GAME_WIDTH / 2, y, text, {
    fontFamily: FONT, fontSize: '25px', fontStyle: 'bold', color: '#fff3d8', backgroundColor: '#101830', padding: { x: 24, y: 14 }, align: 'center', lineSpacing: 6,
  }).setOrigin(0.5).setDepth(120));
  fit(t, 660);
  s.time.delayedCall(1800, () => { if (s.toastT === t) { t.destroy(); s.toastT = null; } });
  return t;
}
