/**
 * 「核心整理」的几个弹窗（ES-LOOT-01 试验，账都在 systems/loot-plan.js）：去哪刷、换装前看得失、两套搭配、战后只看一枚。
 * 元素核心页、图鉴、结算页共用；每个弹窗返回 { layer, … }，关掉由调用的那一页负责清引用。
 * 测试脚本：返回值里的 rows / go / take / later / slots / btns 都是能点的东西。
 * @module M08
 * @feature ES-LOOT-01.v
 * @owner Claude（主要开发者）
 * @status REVIEW
 * @contract 只画和转发；看的时候不写存档，点了明确的按钮才改；能点的不小于 80 个游戏像素高
 * @depends systems/loot-plan.js, scenes/hub-kit.js, scenes/text-entry.js
 * @verify tools/test/check-loot.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { HUNT, mapOf } from '../config/farm.js';
import { elOf, tierOf, runeName, scoreOf, lineText } from '../config/runes.js';
import { SEALS } from '../config/seals.js';
import { Hunt } from '../systems/hunt.js';
import { Runes } from '../systems/runes.js';
import { Save } from '../systems/save.js';
import { Sound } from '../systems/sound.js';
import { runeTex } from '../systems/rune-art.js';
import { where, plan, planLines, afterEquip, Kits, KITS, NAME_MAX, missingWord } from '../systems/loot-plan.js';
import { panel } from './StormTitle.js';
import { vistaDisc } from './hub-icons.js';
import { GOLD, cssOf, fit, tapper, goldButton, darkButton, dialogFrame, closeText, closeOut, elementRow, toast } from './hub-kit.js';
import { TextEntry } from './text-entry.js';

const TONE = { good: '#9fe8a8', bad: '#ffb38a', dim: '#aebbd4', gold: CSS.gold };
const text = (s, x, y, str, size, color, bold = false) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });
// 按钮画多高都行，能点的至少 80
const press = (b, fn) => { b.setSize(b.width, Math.max(80, b.height)).setInteractive({ useHandCursor: true }); tapper(b, fn); return b; };
const mid = (s, x, y, str, size, color, max = 610, bold = false) => fit(text(s, x, y, str, size, color, bold).setOrigin(0.5), max);

// 几行得失：短的两个一排，长的自己一行。返回用掉的高度
export function drawLines(s, layer, cx, y, lines, dry = false) {
  let dy = 0, col = 0;
  for (const l of lines) {
    if (!l.half && col) { dy += 32; col = 0; }
    if (!dry) layer.add(fit(text(s, cx - 292 + col * 306, y + dy, l.text, 19, TONE[l.tone]).setOrigin(0, 0.5), l.half ? 280 : 596));
    if (l.half && !col) col = 1; else { dy += 32; col = 0; }
  }
  return dy + (col ? 32 : 0);
}

// ---- 去哪刷（T-140）：点一关只是把主界面切到那一关，不开战 ----
// go(n) 由调用的页面先记住自己翻到哪儿，再回主界面；onClose 关掉以后做什么
// 原地重画时沿用同一个 box，拿着它的那一页不用换引用
export function whereBox(s, el, { go, onClose, still = false, box = {} }) {
  const list = where(el), name = elOf(el).name, on = Hunt.on, aimed = Hunt.el === el, RH = 118, h = 216 + list.length * RH + (on ? 96 : 40) + 100;
  s.still = still;
  const { layer, cx, top } = dialogFrame(s, h, `去哪刷${name}核心`, { color: elOf(el).color });
  s.still = false;
  layer.add([
    mid(s, cx, top + 106, on ? `赢一场算一次，第 ${HUNT.sure} 次必得一枚${name}核心` : '每张图每天第一次通关必掉一枚核心，两种元素里随便一种', 22, '#f2f5ff'),
    mid(s, cx, top + 142, on ? `必得那枚至少${tierOf({ q: HUNT.floor[0] }).name}色，噩梦至少${tierOf({ q: HUNT.floor[1] }).name}色，不保证橙色` : '想指定元素，要打开「定向刷核心」', 20, '#aebbd4'),
  ]);
  const rows = list.map((r, i) => {
    const y = top + 178 + RH / 2 + i * RH, box = s.add.container(cx, y), bg = panel(s, 624, RH - 12, 0x182240, r.open ? 0.95 : 0.6, 14).setStrokeStyle(2, r.open && r.pays ? GOLD : 0x55618a, 0.8);
    const title = fit(text(s, -206, -30, `第 ${r.n} 关 ${r.title}`, 24, r.open ? CSS.uiText : '#aebbd4', true).setOrigin(0, 0.5), 330);
    const more = r.left === null ? `橙色机会约 ${r.orange}%` : `赢了 ${r.wins} 次，${r.left > 1 ? `最多再赢 ${r.left} 场` : '下一场'}必得 · 橙色机会约 ${r.orange}%`;
    box.add([bg, s.add.image(-260, 0, vistaDisc(s, mapOf(r.n))).setDisplaySize(80, 80).setAlpha(r.open ? 1 : 0.45), title,
      text(s, 296, -30, r.hard ? '噩梦' : '普通', 20, r.hard ? '#ff9a8a' : '#9fc3ff', true).setOrigin(1, 0.5),
      fit(text(s, -206, 2, r.note, 20, !r.open || !r.pays ? TONE.bad : TONE.good).setOrigin(0, 0.5), 400), ...elementRow(s, 230, 2, r.els, 28, 6),
      fit(text(s, -206, 33, r.open ? more : '还没开放', 19, r.open && r.pays && r.left === 1 ? CSS.gold : '#c3cee4').setOrigin(0, 0.5), 496)]);
    box.setSize(624, RH - 12).setInteractive({ useHandCursor: true });
    tapper(box, () => { if (r.open) { Sound.play('pick'); go(r.n); } else toast(s, r.note); }, bg, GOLD);
    layer.add(box);
    return { ...r, box };
  });
  let y = top + 178 + list.length * RH + 22, aim = null;
  layer.add(mid(s, cx, y, '每日挑战、无尽、训练场和「直接领」都不算次数', 19, '#aebbd4'));
  if (on) {
    y += 58;
    if (aimed) layer.add(mid(s, cx, y, `现在刷的就是${name}核心`, 22, CSS.gold, 600, true));
    else {
      layer.add(text(s, cx - 30, y, `现在刷的是${elOf(Hunt.el).name}核心`, 21, '#c9d6ee').setOrigin(1, 0.5));
      aim = press(darkButton(s, cx + 130, y, 250, 64, `改成刷${name}`, { size: 25 }), () => { Sound.play('pick'); Hunt.aim(el); layer.destroy(); whereBox(s, el, { go, onClose, still: true, box }); });
      layer.add(aim);
    }
  }
  const close = () => { closeOut(s, box.layer); onClose(); };
  closeText(s, layer, cx, top + h - 48, close);
  return Object.assign(box, { layer, el, rows, aim, close });
}

// 一排核心小图
function row(s, layer, cx, y, list, size = 74, gap = 88) {
  list.forEach((r, i) => layer.add(s.add.image(cx + (i - (list.length - 1) / 2) * gap, y, runeTex(s, r.el, r.q)).setDisplaySize(size, size)));
}

// ---- 换之前看一眼（T-142 / T-143）：换下哪几枚、带上哪几枚、每样实际变多少 ----
export function planBox(s, { title, p, note = '', label = '换上', go, onClose }) {
  const lines = planLines(p, { seals: SEALS }), tall = lines.length ? drawLines(s, null, 0, 0, lines, true) : 32, h = 320 + (note ? 40 : 0) + tall + 180;
  const { layer, cx, top } = dialogFrame(s, h, title);
  for (const [k, words, list] of [[-1, '换下', p.out], [1, '带上', p.into]]) {
    layer.add(text(s, cx + k * 160, top + 106, list.length ? words : k < 0 ? '不用换下' : '没有新的', 21, '#aebbd4').setOrigin(0.5));
    row(s, layer, cx + k * 160, top + 166, list);
    layer.add(mid(s, cx + k * 160, top + 222, list.map(runeName).join('、'), 18, '#dbe4f8', 300));
  }
  layer.add(text(s, cx, top + 166, '›', 44, CSS.gold, true).setOrigin(0.5));
  let y = top + 266;
  if (note) { layer.add(mid(s, cx, y, note, 21, TONE.bad, 600, true)); y += 40; }
  if (lines.length) drawLines(s, layer, cx, y, lines); else layer.add(mid(s, cx, y, '实际没有变化', 20, '#aebbd4'));
  const close = () => { closeOut(s, layer); onClose(); };
  const main = press(goldButton(s, cx, top + h - 132, 380, 84, label, { size: 32 }), () => { layer.destroy(); go(); });
  layer.add(main);
  closeText(s, layer, cx, top + h - 48, close);
  return { layer, lines, main, close, p };
}

// ---- 两套搭配（T-143）----
// change()：存档变了，页面重画；onClose：关掉
export function kitsBox(s, { change, onClose, still = false, box = {} }) {
  const RH = 238, h = 150 + KITS * RH + 90;
  s.still = still;
  const { layer, cx, top } = dialogFrame(s, h, '核心搭配');
  s.still = false;
  Object.assign(box, { layer, slots: [], sub: null });
  const again = () => { layer.destroy(); change(); kitsBox(s, { change, onClose, still: true, box }); };
  layer.add(mid(s, cx, top + 102, '只记下是哪几枚；搭配里的不会被分解', 20, '#aebbd4'));
  for (let i = 0; i < KITS; i++) {
    const k = Kits.look(i), y = top + 134 + RH / 2 + i * RH, c = s.add.container(cx, y);
    c.add(panel(s, 624, RH - 14, k && k.on ? 0x1d2a4c : 0x141d38, 0.97, 16).setStrokeStyle(2, k && k.on ? GOLD : 0x55618a, 0.85));
    c.add(fit(text(s, -292, -80, k ? k.name : `搭配 ${i + 1}`, 27, k ? CSS.gold : '#aebbd4', true).setOrigin(0, 0.5), 300));
    const slot = { k, wear: null, save: null, name: null, drop: null };
    const put = (id, x, yy, w, label, color, fn, sub = '') => { slot[id] = press(darkButton(s, x, yy, w, 76, label, { size: 24, color, sub }), fn); c.add(slot[id]); };
    // 会盖掉、删掉东西的：点两次
    const twice = (id, fn) => { let sure = false; return () => { if (sure) { fn(); return; } sure = true; Sound.play('pick'); slot[id].label.setText('再点确认').setColor(TONE.bad); }; };
    const save = () => { if (!Kits.save(i)) { toast(s, '先带上至少一枚核心'); return; } Sound.play('levelup'); again(); };
    if (k) {
      const all = [...k.have, ...k.missing.map(() => null)];
      all.forEach((r, j) => {
        const x = -252 + j * 92;
        if (r) c.add(s.add.image(x, -10, runeTex(s, r.el, r.q)).setDisplaySize(82, 82));
        else { const g = s.add.graphics(); g.lineStyle(2, 0xffb38a, 0.9).strokeCircle(x, -10, 34); c.add([g, text(s, x, -10, '缺', 24, TONE.bad, true).setOrigin(0.5)]); }
      });
      const gap = k.missing.length ? `少了 ${k.missing.map(missingWord).join('、')}` : k.on ? '现在就带着这套' : `${k.have.length} 枚都在`;
      c.add(fit(text(s, -292, 62, gap, 20, k.missing.length ? TONE.bad : k.on ? TONE.good : '#c9d6ee').setOrigin(0, 0.5), 320));
      if (!k.on && k.have.length) {
        put('wear', 122, -48, 170, '换上', GOLD, () => {
          Sound.play('pick');
          const p = plan(Runes.equipped(), k.have);
          box.sub = planBox(s, {
            title: `换上「${k.name}」`, p, note: k.missing.length ? `少了 ${k.missing.map(missingWord).join('、')}，那一格会空着` : '',
            label: k.missing.length ? `只带剩下的 ${k.have.length} 枚` : '换上这套', go: () => { box.sub = null; if (Kits.wear(i)) { Sound.play('levelup'); again(); toast(s, `换上了「${k.name}」，下一局生效`); } }, onClose: () => { box.sub = null; },
          });
        });
      } else c.add(text(s, 122, -48, k.on ? '带着' : '一枚都没了', 23, k.on ? TONE.good : TONE.bad, true).setOrigin(0.5));
      put('name', 254, -48, 86, '改名', 0x9fc3ff, () => TextEntry.ask({
        title: '给这套起个名字', hint: `最多 ${NAME_MAX} 个字`, ok: '好',
        go: (t) => (Kits.clean(t) ? { ok: Kits.rename(i, t) } : { ok: false, message: '写点什么再点好' }), done: () => again(),
      }));
      put('save', 122, 46, 170, k.on ? '已经存了' : '存成现在的', k.on ? 0x7080a4 : 0x9fc3ff, k.on ? () => {} : twice('save', save), '');
      put('drop', 254, 46, 86, '删掉', 0xffb38a, twice('drop', () => { Kits.drop(i); Sound.play('pick'); again(); }));
    } else {
      c.add(text(s, -292, -10, '还没存', 22, '#aebbd4').setOrigin(0, 0.5));
      put('save', 176, 0, 240, '存成现在带的', GOLD, save);
    }
    layer.add(c);
    box.slots.push(slot);
  }
  box.close = () => { if (box.sub) { box.sub.close(); return; } closeOut(s, box.layer); onClose(); };
  closeText(s, layer, cx, top + h - 48, () => box.close());
  return box;
}

// ---- 战后只看一枚（T-141）：早就进了背包，这里关掉、退出都不会丢 ----
export function bestBox(s, b, { onClose }) {
  const r = b.rune, el = elOf(r.el), at = s.time.now, lines = Runes.lines(r), h = 420 + lines.length * 40 + 250;
  const { layer, cx, top } = dialogFrame(s, h, b.why === 'aim' ? `定向刷到了${el.name}核心` : `第一枚${tierOf(r).name}色${el.name}核心`, { color: tierOf(r).color });
  const box = { layer, best: b, sub: null }, ready = (fn) => () => { if (s.time.now - at >= 350) fn(); }; // 刚弹出来的一瞬间不认点击，免得误点
  const img = s.add.image(cx, top + 168, runeTex(s, r.el, r.q)).setDisplaySize(150, 150);
  s.tweens.add({ targets: img, scale: { from: img.scale * 1.5, to: img.scale }, duration: 420, ease: 'Back.easeOut' });
  layer.add([img, text(s, cx, top + 268, runeName(r), 32, cssOf(tierOf(r).color), true).setOrigin(0.5), mid(s, cx, top + 308, `${scoreOf(r)} 分 · ${b.wait ? '背包满了，先放在待领取' : '已经放进背包'}`, 21, b.wait ? TONE.bad : '#c9d6ee')]);
  lines.forEach((ln, i) => { const why = Runes.real(r.el, ln).why; layer.add(mid(s, cx, top + 354 + i * 40, lineText(r.el, ln) + (why ? `（${why}）` : ''), 22, why ? '#aab4cc' : '#f2f5ff')); });
  const shut = () => { closeOut(s, layer); onClose(); };
  const y = top + h - 176;
  // 收下：在待领取里就收进背包，收不下说一声；看过了，红点跟着消
  const take = () => {
    if (!Runes.get(r.id) && !Runes.take([r.id])) toast(s, '背包满了，还放在「待领取」里');
    const d = Runes.data();
    if (d.seen === r.id - 1) { d.seen = r.id; Save.markDirty(); }
    Save.flush();
    Sound.play('pick');
    shut();
  };
  const wear = (out = null) => {
    const p = plan(Runes.equipped(), afterEquip(r, out)), full = !Runes.get(r.id) && Runes.full;
    box.sub = planBox(s, {
      title: '换上之前看一眼', p, note: full ? '背包满了，先去「元素核心」腾一格才能带' : '', label: full ? '知道了' : p.out.length ? '换上' : '带上',
      go: () => {
        box.sub = null;
        if (full) return;
        if (!Runes.get(r.id)) Runes.take([r.id]);
        if (Runes.equip(r.id, out)) { Save.flush(); Sound.play('levelup'); toast(s, '带上了，下一局生效'); }
        shut();
      },
      onClose: () => { box.sub = null; },
    });
  };
  const compare = () => {
    Sound.play('pick');
    if (afterEquip(r).some((x) => x.id === r.id)) { wear(); return; }
    box.sub = swapBox(s, { pick: (x) => { box.sub = null; wear(x.id); }, onClose: () => { box.sub = null; } });
  };
  box.go = press(goldButton(s, cx, y, 400, 84, '比较后装备', { size: 32 }), ready(compare));
  box.take = press(darkButton(s, cx - 156, y + 98, 290, 72, '收下', { size: 27, color: 0x9fe8a8 }), ready(take));
  box.later = press(darkButton(s, cx + 156, y + 98, 290, 72, '稍后整理', { size: 27, color: 0x9fc3ff }), ready(() => { Sound.play('pick'); shut(); }));
  layer.add([box.go, box.take, box.later]);
  box.close = () => { if (box.sub) box.sub.close(); else shut(); };
  return box;
}

// 三个位置满了、又没有同元素的：先选换下哪一枚
export function swapBox(s, { pick, onClose }) {
  const { layer, cx, top } = dialogFrame(s, 420, '换下哪一枚？');
  const btns = Runes.equipped().map((x, i) => {
    const c = s.add.container(cx + (i - 1) * 206, top + 208), bg = panel(s, 192, 216, 0x141d40, 1, 16).setStrokeStyle(2, tierOf(x).color, 0.9);
    c.add([bg, s.add.image(0, -44, runeTex(s, x.el, x.q)).setDisplaySize(96, 96), fit(text(s, 0, 34, runeName(x), 23, cssOf(tierOf(x).color), true).setOrigin(0.5), 176), text(s, 0, 72, `${scoreOf(x)} 分`, 22, '#e8eefc', true).setOrigin(0.5)]);
    c.setSize(192, 216).setInteractive({ useHandCursor: true });
    tapper(c, () => { layer.destroy(); pick(x); }, bg, tierOf(x).color);
    layer.add(c);
    return c;
  });
  const close = () => { closeOut(s, layer); onClose(); };
  closeText(s, layer, cx, top + 372, close);
  return { layer, btns, close };
}
