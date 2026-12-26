// 「任务」弹窗（ES-QUEST-01）：上面今天三件 + 三件都领完的那份，下面成就（一页五条，左右翻）。规则和领奖在 systems/quests.js。
// s.questRows 给测试脚本读取：[{ kind: 'task' | 'bonus' | 'ach', id, btn }]（btn = 能领时的按钮，没有就是 null）；s.questAll = 全部领取按钮；s.questTurn(±1) 翻页。
/**
 * @module M12
 * @feature ES-QUEST-01.ui
 * @owner Claude（主要开发者，直接推 main；外观 Codex）
 * @status REVIEW
 * @contract 能领的才有按钮，领完马上变已领；关掉重开还停在刚才那一页；只调 Quests 的领奖，不直接改存档
 * @depends systems/quests, scenes/hub-kit
 * @verify tools/test/check-quests.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { DAILY_QUEST } from '../config/quests.js';
import { Save } from '../systems/save.js';
import { Quests } from '../systems/quests.js';
import { runeCount } from '../systems/runes.js';
import { runeTex } from '../systems/rune-art.js';
import { Sound } from '../systems/sound.js';
import { formatTime } from '../core/math.js';
import { panel } from './StormTitle.js';
import { GOLD, fit, tapper, goldButton, darkButton, dialogFrame, closeText, toast, flyTo, rollText } from './hub-kit.js';

const PER = 5, RH = 88, H = 1170;
const text = (s, x, y, str, size, color, bold = false) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });

export function questPanel(s) {
  const { layer, cx, top } = dialogFrame(s, H, '任务');
  s.questRows = [];
  // 右上角写有多少金币：领到的往这里飞
  const purse = [cx + 206, top + 50];
  s.questPurse = text(s, purse[0] + 22, purse[1], String(Save.gold), 25, CSS.gold, true).setOrigin(0, 0.5);
  layer.add([s.add.image(...purse, 'coin').setDisplaySize(30, 30), fit(s.questPurse, 86)]);
  // 领完：原地重画（还在这一页），下面主界面的钱包和红点也跟着变。from = 点的那个按钮的位置
  const done = (gold, runes, from) => {
    if (!gold && !runes.length) return;
    s.questClaimed();
    s.redrawPanel(questPanel);
    Sound.play('coin');
    if (gold) {
      flyTo(s, ['coin'], from, purse, { n: gold > 200 ? 12 : 7 });
      rollText(s, s.questPurse, Save.gold - gold, Save.gold);
    }
    if (runes.length) flyTo(s, [runeTex(s, runes[0].el, runes[0].q)], from, [cx, top + 300], { n: 1, size: 90 });
    toast(s, [gold ? `金币 +${gold}` : '', runes.length ? `元素核心：${runeCount(runes)}` : ''].filter(Boolean).join('　'));
  };

  // 一行：名字 + 说明，下面进度条；右边奖励和 领取 / 已领
  const row = (box, y, { kind, id, name, desc = '', now, need, time = false, got, can, gold = 0, claim }) => {
    const c = s.add.container(cx, y);
    c.add(panel(s, 624, RH - 8, can ? 0x2a2a3a : 0x182240, got ? 0.6 : 0.95, 14).setStrokeStyle(1.5, can ? GOLD : HEX.uiBorder, can ? 0.9 : 0.45));
    const t = text(s, -292, -18, name, 25, got ? CSS.uiDim : CSS.uiText, true).setOrigin(0, 0.5);
    c.add(t);
    if (desc) c.add(fit(text(s, -292 + t.width + 14, -17, desc, 20, got ? CSS.uiDim : '#c9d6ee').setOrigin(0, 0.5), 330 - t.width));
    const g = s.add.graphics(), W = 186, k = Math.max(0, Math.min(1, now / need));
    g.fillStyle(0x0a1020, 1).fillRoundedRect(-292, 12, W, 14, 7);
    if (k > 0.03) g.fillStyle(now >= need ? 0x6fd6a0 : 0x5cc8ff, got ? 0.5 : 1).fillRoundedRect(-292, 12, W * k, 14, 7);
    const num = (n) => (time ? formatTime(n) : String(n));
    c.add([g, text(s, -292 + W + 12, 19, `${num(now)} / ${num(need)}`, 18, CSS.uiDim).setOrigin(0, 0.5)]);
    const dim = got ? 0.5 : 1;
    if (gold) c.add([s.add.image(98, 0, 'coin').setDisplaySize(30, 30).setAlpha(dim), text(s, 118, 0, String(gold), 25, CSS.gold, true).setOrigin(0, 0.5).setAlpha(dim)]);
    else c.add([s.add.image(98, 0, runeTex(s, 'fire', 4)).setDisplaySize(46, 46).setAlpha(dim), text(s, 124, 0, `×${DAILY_QUEST.cores}`, 25, '#c9b8ff', true).setOrigin(0, 0.5).setAlpha(dim)]);
    let btn = null;
    if (can) {
      btn = darkButton(s, 240, 0, 116, 60, '领取', { size: 26 });
      btn.setInteractive({ useHandCursor: true });
      tapper(btn, () => claim([cx + 240, y]));
      c.add(btn);
    } else c.add(text(s, 240, 0, got ? '已领 ✓' : '未完成', 22, got ? '#8fd6a8' : CSS.uiDim, got).setOrigin(0.5));
    box.add(c);
    s.questRows.push({ kind, id, btn });
  };

  const head = (y, str) => layer.add(text(s, cx - 308, y, str, 25, CSS.gold, true).setOrigin(0, 0.5));
  // ---- 今日 ----
  head(top + 106, '今日任务');
  layer.add(text(s, cx + 308, top + 106, '每天换三件', 20, CSS.uiDim).setOrigin(1, 0.5));
  const y0 = top + 130 + RH / 2, tasks = Quests.tasks(), b = Quests.bonus;
  tasks.forEach((t, i) => row(layer, y0 + i * RH, { kind: 'task', id: t.id, name: t.text, now: t.now, need: t.need, time: t.key === 'time', got: t.got, can: t.done && !t.got, gold: DAILY_QUEST.gold, claim: (at) => done(Quests.claim(t.id), [], at) }));
  row(layer, y0 + 3 * RH, { kind: 'bonus', id: 'all', name: '三件都领完', desc: '随机一枚元素核心', now: tasks.filter((t) => t.got).length, need: 3, got: b.got, can: b.done && !b.got, claim: (at) => done(0, (Quests.claimBonus() || []).map((r) => r.rune), at) });

  // ---- 成就 ----
  const list = Quests.achievements(), pages = Math.ceil(list.length / PER);
  const y1 = y0 + 3.5 * RH + 34;
  head(y1, `成就 ${list.filter((a) => a.done).length}/${list.length}`);
  s.questPage = Math.max(0, Math.min(pages - 1, s.questPage || 0));
  const box = s.add.container(0, 0);
  const pageT = text(s, cx + 236, y1, '', 21, CSS.uiText, true).setOrigin(0.5);
  layer.add([box, pageT]);
  const draw = () => {
    box.removeAll(true);
    s.questRows = s.questRows.filter((r) => r.kind !== 'ach');
    pageT.setText(`${s.questPage + 1} / ${pages}`);
    list.slice(s.questPage * PER, s.questPage * PER + PER).forEach((a, i) => row(box, y1 + 28 + RH / 2 + i * RH, { kind: 'ach', id: a.id, name: a.name, desc: a.desc, now: a.now, need: a.need, time: a.time, got: a.got, can: a.done && !a.got, gold: a.gold, claim: (at) => done(Quests.claimAch(a.id), [], at) }));
  };
  s.questTurn = (d) => { s.questPage = (s.questPage + d + pages) % pages; Sound.play('pick'); draw(); };
  for (const d of [-1, 1]) {
    const a = s.add.container(cx + 236 + d * 62, y1);
    a.add(text(s, 0, -2, d < 0 ? '‹' : '›', 40, CSS.gold, true).setOrigin(0.5)).setSize(64, 60).setInteractive({ useHandCursor: true });
    tapper(a, () => s.questTurn(d));
    layer.add(a);
  }
  draw();

  s.questAll = null;
  if (Quests.ready() > 1) {
    const all = goldButton(s, cx, top + H - 118, 340, 70, '全部领取', { size: 30 });
    all.setInteractive({ useHandCursor: true });
    tapper(all, () => { const r = Quests.claimAll(); done(r.gold, r.runes, [cx, top + H - 118]); });
    layer.add(all);
    s.questAll = all;
  }
  closeText(s, layer, cx, top + H - 44, () => s.closeSettings());
  return layer;
}
