// 复盘页（ES-REPLAY-01）：盖在结算页上。上面是每半分钟打了多少（往上）、挨了多少（往下，红），中间四行标记，下面写选中的那一段。数据来自 systems/replay.js。
/**
 * @module M07
 * @feature ES-REPLAY-01.ui
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只显示 Replay.build() 给的数；点或拖时间线换一段，左右两个钮一段一段走；关掉以后结算页的按钮照旧
 * @depends systems/replay.js, scenes/GameOverScene.js, M04/core.num
 * @verify tools/test/check-replay.mjs
 * @evidence pending
 * @completed pending
 */
import { GAME_WIDTH, GAME_HEIGHT, FONT, levelColor } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { WEAPONS } from '../config/weapons.js';
import { elementOfSkill } from '../config/fusions.js';
import { numTotal, num } from '../core/num.js';
import { formatTime } from '../core/math.js';
import { HUD_ELEMENT_FRAME, fusionIcon } from './SkillBar.js';
import { fit, tapper, darkButton } from './hub-kit.js';

const X0 = 104, X1 = GAME_WIDTH - 40, TOP = 132, BASE = 312, LOW = 366; // 时间线左右边；输出条的顶和底；挨打条往下最多到哪
const LANES = [['learn', '学会', 0xe8eefc], ['form', '成型', 0xff5a4a], ['storm', '风暴', 0x8fe6ff], ['relic', '遗物', 0xd59bff], ['boss', '首领', 0xffa94d]], LANE_Y = 398, LANE_H = 30;
const HURT = { contact: '被撞', shot: '子弹', skill: '技能', other: '别的' };

export function openReplay(s, r, onClose) {
  const box = s.add.container(0, 0).setDepth(200), w = X1 - X0, n = r.segs.length, end = Math.max(1, r.end);
  const text = (x, y, str, size, color, bold) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });
  const xAt = (t) => X0 + (Math.min(end, t) / end) * w;
  const shade = s.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.97).setOrigin(0, 0).setInteractive();
  box.add([shade, text(GAME_WIDTH / 2, 48, '复 盘', 38, CSS.gold, true).setOrigin(0.5), text(GAME_WIDTH / 2, 92, '点一下或拖动时间线，看那时候的样子', 21, CSS.uiDim).setOrigin(0.5)]);
  // 输出和挨打
  const per = r.segs.map((g) => g.total / Math.max(1, g.b - g.a)), hurt = r.segs.map((g) => g.hurt.reduce((a, [, v]) => a + v, 0)), P = Math.max(1, ...per), H = Math.max(1, ...hurt);
  const bars = s.add.graphics(), pick = s.add.graphics();
  box.add([pick, bars, text(X0 - 12, BASE - 90, '输出', 20, CSS.gold).setOrigin(1, 0.5), text(X0 - 12, BASE + 26, '挨打', 20, '#ff8a7a').setOrigin(1, 0.5)]);
  bars.lineStyle(1, HEX.uiBorder, 0.9).lineBetween(X0, BASE, X1, BASE);
  r.segs.forEach((g, i) => {
    const x = xAt(g.a) + 1, bw = Math.max(2, xAt(g.b) - xAt(g.a) - 2);
    bars.fillStyle(0xf0b850, 0.95).fillRect(x, BASE - Math.max(2, (per[i] / P) * (BASE - TOP)), bw, Math.max(2, (per[i] / P) * (BASE - TOP)));
    if (hurt[i] > 0) bars.fillStyle(0xff5a4a, 0.95).fillRect(x, BASE + 2, bw, Math.max(3, (hurt[i] / H) * (LOW - BASE - 2)));
  });
  // 标记
  const dots = s.add.graphics();
  box.add(dots);
  LANES.forEach(([id, name, color], i) => {
    const y = LANE_Y + i * LANE_H;
    dots.lineStyle(1, HEX.uiBorder, 0.35).lineBetween(X0, y, X1, y);
    box.add(text(X0 - 12, y, name, 20, `#${color.toString(16).padStart(6, '0')}`).setOrigin(1, 0.5));
    for (const m of r.marks) if (m.lane === id) dots.fillStyle(color, 1).fillCircle(xAt(m.t), y, id === 'form' || id === 'boss' ? 7 : 5);
  });
  for (const m of r.marks) if (m.lane === 'hurt') dots.fillStyle(0xff5a4a, 1).fillCircle(xAt(m.t), LOW + 6, 6);
  const axisY = LANE_Y + LANES.length * LANE_H - 4, mins = end / 60, gap = mins > 24 ? 10 : mins > 12 ? 4 : mins > 6 ? 2 : 1;
  for (let m = 0; m <= mins; m += gap) box.add(text(xAt(m * 60), axisY, String(m), 18, CSS.uiDim).setOrigin(0.5, 0));
  box.add(text(X0 - 12, axisY, '分钟', 18, CSS.uiDim).setOrigin(1, 0));

  // 选中的一段
  const body = s.add.container(0, 0);
  box.add(body);
  const view = { box, i: -1, lines: [], show, close };
  function show(i) {
    i = Math.max(0, Math.min(n - 1, i));
    if (i === view.i) return;
    view.i = i;
    const g = r.segs[i], dt = Math.max(1, g.b - g.a);
    pick.clear().fillStyle(0x8fe6ff, 0.16).fillRect(xAt(g.a), TOP - 8, Math.max(3, xAt(g.b) - xAt(g.a)), axisY - TOP + 6);
    body.removeAll(true);
    view.lines = [];
    let y = axisY + 52;
    const line = (str, size, color, bold, x = 40) => { const t = fit(text(x, y, str, size, color, bold).setOrigin(0, 0.5), GAME_WIDTH - 40 - x); body.add(t); view.lines.push(str); return t; };
    line(`${formatTime(g.a)}～${formatTime(g.b)}　等级 ${g.lv}　生命 ${g.hp}%`, 28, CSS.gold, true);
    y += 38;
    line(`打死 ${g.kills} 只　每秒伤害 ${numTotal(g.total / dt)}${g.shots ? `　拦下 ${g.shots} 发` : ''}${g.cuts ? `　截停 ${g.cuts} 次` : ''}`, 23, CSS.uiText);
    y += 34;
    line(g.hits ? `挨了 ${g.hits} 下：${g.hurt.map(([k, v]) => `${HURT[k]} ${num(v)}`).join('，')}` : '没挨打', 23, g.hits ? '#ffb7a8' : CSS.uiDim);
    // 当时的技能栏
    y += 60;
    const s0 = Math.min(62, (GAME_WIDTH - 80) / Math.max(1, g.set.length) - 10);
    g.set.forEach((k, j) => {
      const x = 40 + s0 / 2 + j * (s0 + 10), ico = k.fu ? fusionIcon(s, k.fu, k.els, s0) : [s.add.image(0, 0, 'hud-elements', HUD_ELEMENT_FRAME[elementOfSkill(WEAPONS[k.id])] ?? 0).setDisplaySize(s0, s0)];
      for (const o of ico) o.setPosition(x, y).setAlpha(k.kept ? 0.6 : 1);
      body.add([...ico, s.add.rectangle(x, y, s0, s0).setStrokeStyle(2, levelColor(k.lv || 1, !!(k.fu || k.sp)), 1), text(x + s0 / 2 - 2, y + s0 / 2, k.fu ? '融' : k.sp ? '觉' : String(k.lv), 18, '#ffffff', true).setOrigin(1, 1).setStroke('#0a0d20', 5)]);
    });
    view.set = g.set.length;
    // 谁打的
    y += s0 / 2 + 36;
    const most = g.dmg.length ? g.dmg[0][1] : 1;
    for (const [name, v] of g.dmg) {
      const share = g.total ? v / g.total : 0;
      body.add(s.add.rectangle(270, y, Math.max(3, 250 * (v / most)), 16, 0xf0b850, 0.85).setOrigin(0, 0.5));
      body.add([fit(text(40, y, name, 22, CSS.uiText).setOrigin(0, 0.5), 218), text(GAME_WIDTH - 40, y, `${Math.round(share * 100)}%　${numTotal(v)}`, 21, CSS.uiDim).setOrigin(1, 0.5)]);
      view.lines.push(`${name} ${Math.round(share * 100)}%`);
      y += 34;
    }
    if (!g.dmg.length) { line('这一段没打出伤害', 22, CSS.uiDim); y += 34; }
    y += 10;
    if (g.react.length) { line(`反应：${g.react.map(([k, v]) => `${k} ${v}`).join('　')}`, 22, '#bfe9ff'); y += 36; }
    // 这一段里发生的事
    const mine = r.marks.filter((m) => (m.t >= g.a || i === 0) && (m.t < g.b || i === n - 1));
    const room = Math.max(1, Math.floor((1150 - y) / 30));
    mine.slice(0, mine.length > room ? room - 1 : room).forEach((m) => { line(`${formatTime(m.t)}　${m.text}`, 21, '#dbe4f8'); y += 30; });
    if (mine.length > room) line(`还有 ${mine.length - room + 1} 件`, 21, CSS.uiDim);
  }
  function close() { shade.off('pointerdown').off('pointermove'); box.destroy(); s.replayView = null; if (onClose) onClose(); }
  const at = (x) => { const t = ((x - X0) / w) * end; let i = r.segs.findIndex((g) => t < g.b); if (i < 0) i = n - 1; show(i); };
  let drag = false;
  shade.on('pointerdown', (p) => { drag = p.y > TOP - 30 && p.y < axisY + 24; if (drag) at(p.x); });
  shade.on('pointermove', (p) => { if (drag && p.isDown) at(p.x); });
  shade.on('pointerup', () => { drag = false; });
  const btn = (x, bw, label, fn) => { const b = darkButton(s, x, 1212, bw, 64, label, { size: 26 }).setInteractive({ useHandCursor: true }); tapper(b, fn); box.add(b); return b; };
  view.prev = btn(130, 180, '‹ 上一段', () => show(view.i - 1));
  view.next = btn(GAME_WIDTH - 130, 180, '下一段 ›', () => show(view.i + 1));
  view.done = btn(GAME_WIDTH / 2, 200, '关闭', () => close());
  // 先停在打得最狠的那一段
  show(per.indexOf(Math.max(...per)));
  s.replayView = view;
  return view;
}
