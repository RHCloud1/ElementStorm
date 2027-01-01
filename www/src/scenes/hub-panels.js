// 主界面上的弹窗（ES-HUB-01）：设置、灾变、每日挑战、无尽挑战、今日材料（ES-FARM-01）。都放在 s.settingsLayer（同时只开一个，返回键 / 关闭 → s.closeSettings()）。
// 规则和数值全在 config 里，这里只写给玩家看、改勾选；开局走 MenuScene.startDaily / startSolo。
import { FONT, DEBUG_PANEL } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { stageAt } from '../config/stages.js';
import { WEAPONS } from '../config/weapons.js';
import { ENEMIES } from '../config/enemies.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { isMainUnlocked, mainDef } from '../config/mains.js';
import { CALAMITIES, calamityOf } from '../config/calamity.js';
import { DAILY } from '../config/daily.js';
import { FARM, HUNT, MAPS } from '../config/farm.js';
import { RUNE_ELEMENTS, elOf } from '../config/runes.js';
import { ENDLESS, FIRSTS, MATERIALS, TIER_EVERY, tierReward } from '../config/endless.js';
import { RUN_CAPS } from '../config/upgrades.js';
import { TRIALS, TRIAL_GROUPS, TRIAL_PRESETS } from '../config/trials.js';
import { Trials } from '../systems/trials.js';
import { Quizzes } from '../systems/quiz.js';
import { QUIZ, QUIZ_IDS } from '../config/quiz.js';
import { Save } from '../systems/save.js';
import { Energy } from '../systems/energy.js';
import { Realm } from '../systems/realm.js';
import { REALMS, REALM, LEGENDS } from '../config/realms.js';
import { Daily } from '../systems/daily.js';
import { Weekly, rate } from '../systems/weekly.js';
import { WEEK_TITLES } from '../config/weekly.js';
import { Nightmare } from '../systems/nightmare.js';
import { NIGHT as DEEP, NIGHT_RULES, NIGHT_TITLES } from '../config/nightmare.js';
import { Farm } from '../systems/farm.js';
import { Hunt } from '../systems/hunt.js';
import { runeCount, Runes } from '../systems/runes.js';
import { shardTex } from '../systems/shard-art.js';
import { Sound } from '../systems/sound.js';
import { formatTime } from '../core/math.js';
import { drawSettingsRow } from './SettingsRow.js';
import { RES_FRAME } from './SkillBar.js';
import { TextEntry, copyText } from './text-entry.js';
import { panel } from './StormTitle.js';
import { endlessBanner, vistaDisc, hubIcon } from './hub-icons.js';
import { GOLD, NIGHT, cssOf, fit, tapper, goldTitle, goldButton, darkButton, dialogFrame, closeText, intelChip, elementRow, toast, flyTo, rollText } from './hub-kit.js';

const text = (s, x, y, str, size, color, bold = false) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });

// 音效 / 特效强度 / 震动 / 伤害数字
export function settingsPanel(s) {
  const more = DEBUG_PANEL ? 92 : 0;
  const { layer, cx, top } = dialogFrame(s, 400 + more, '设 置');
  s.settingsRow = drawSettingsRow(s, cx, top + 180, 600);
  for (const c of Object.values(s.settingsRow)) layer.add(c);
  if (more) {
    const n = Trials.picked().length;
    s.trialsBtn = darkButton(s, cx, top + 322, 420, 62, n ? `试验玩法 · 开着 ${n} 样` : '试验玩法', { size: 26 }).setInteractive({ useHandCursor: true });
    tapper(s.trialsBtn, () => { s.closeSettings(); s.openPanel(trialsPanel); });
    layer.add(s.trialsBtn);
  }
  closeText(s, layer, cx, top + 348 + more, () => s.closeSettings());
  return layer;
}

// 试验玩法（ES-TRIAL-01，只在测试版）：点一行打开 / 关掉，下一局开局生效
export function trialsPanel(s) {
  const all = Object.entries(TRIALS).filter(([, t]) => t.ready && !t.inside), tab = s.trialTab || TRIAL_GROUPS[0][0], list = all.filter(([, t]) => t.group === tab), rowH = 86, h = 1144;
  const { layer, cx, top } = dialogFrame(s, h, '试验玩法'), on = Trials.picked();
  layer.add(text(s, cx, top + 100, '还没定下来的新玩法，默认关着。打开后从下一局开始', 21, CSS.uiDim).setOrigin(0.5));
  s.trialRows = {}; // 测试脚本读取
  s.trialTabs = {};
  s.trialSets = {};
  const now = Trials.preset(), mine = Trials.before(), sets = [...Object.entries(TRIAL_PRESETS).map(([k, p]) => [k, p.name]), ...(mine ? [['mine', `恢复我的 ${mine.length} 样`]] : [])], bw = (616 - (sets.length - 1) * 12) / sets.length; // 快捷配置（T-132）
  sets.forEach(([k, name], i) => {
    const b = darkButton(s, cx - 308 + bw / 2 + i * (bw + 12), top + 154, bw, 56, k === now ? `✓ ${name}` : name, { size: 24, color: k === now ? 0x8fe6ff : GOLD }).setInteractive({ useHandCursor: true });
    tapper(b, () => {
      if (k === now) { toast(s, '现在就是这一套'); return; }
      Sound.play('pick');
      s.redrawPanel((m) => trialSwap(m, k));
    });
    layer.add(b);
    s.trialSets[k] = b;
  });
  TRIAL_GROUPS.forEach(([id, name], i) => { // 四页
    const n = all.filter(([k, t]) => t.group === id && on.includes(k)).length, b = darkButton(s, cx - 231 + i * 154, top + 222, 146, 56, `${name}${n ? ` ${n}` : ''}`, { size: 24, color: id === tab ? GOLD : 0x7f8aa8 });
    tapper(b.setInteractive({ useHandCursor: true }), () => { s.trialTab = id; Sound.play('pick'); s.redrawPanel(trialsPanel); });
    layer.add(b);
    s.trialTabs[id] = b;
  });
  list.forEach(([id, t], i) => {
    const row = s.add.container(cx, top + 304 + i * rowH), bg = panel(s, 612, rowH - 12, 0x182240, 1, 14), name = text(s, -286, -16, '', 27, CSS.uiText, true).setOrigin(0, 0.5);
    row.add([bg, name, fit(text(s, -286, 18, t.desc, 20, CSS.uiDim).setOrigin(0, 0.5), 572)]);
    const draw = () => { const lit = Trials.picked().includes(id); name.setText(`${lit ? '☑' : '☐'} ${t.name}`).setColor(lit ? '#8fe6ff' : CSS.uiText); bg.setStrokeStyle(2, lit ? 0x8fe6ff : HEX.uiBorder, 1); };
    row.setSize(612, rowH - 14).setInteractive({ useHandCursor: true });
    tapper(row, () => { Trials.toggle(id); Sound.play('pick'); draw(); });
    draw();
    layer.add(row);
    s.trialRows[id] = row;
  });
  const full = list.every(([id]) => on.includes(id)), flip = darkButton(s, cx, top + h - 108, 320, 58, full ? '这一页全关掉' : '这一页全打开', { size: 24, color: 0x8fe6ff });
  tapper(flip.setInteractive({ useHandCursor: true }), () => { for (const [id] of list) if (Trials.picked().includes(id) === full) Trials.toggle(id); Sound.play('pick'); s.redrawPanel(trialsPanel); });
  layer.add(flip);
  s.trialFlip = flip;
  closeText(s, layer, cx, top + h - 46, () => s.closeSettings());
  return layer;
}

// 换快捷配置以前先看差别（T-132）：会打开哪几样、关掉哪几样，自己调过的那套会不会留着
function trialSwap(s, key) {
  const back = key === 'mine', p = back ? { name: '我的配置', desc: '换快捷配置以前自己调的那一套', ids: Trials.before() || [] } : TRIAL_PRESETS[key];
  const d = Trials.diff(p.ids), names = (ids) => ids.map((id) => TRIALS[id].name).join('、') || '没有', { layer, cx, top } = dialogFrame(s, 760, `换成「${p.name}」`);
  const block = (y, head, color, str) => {
    const t = text(s, cx - 290, y + 40, str, 23, CSS.uiText).setWordWrapWidth(580, true).setLineSpacing(8);
    layer.add([text(s, cx - 290, y, head, 25, color, true), t]);
    return y + 40 + t.height + 26;
  };
  layer.add(text(s, cx, top + 104, p.desc, 22, CSS.uiDim).setOrigin(0.5));
  let y = block(top + 146, `会打开 ${d.add.length} 样`, '#8fe6ff', names(d.add));
  y = block(y, `会关掉 ${d.drop.length} 样`, '#ffb38a', names(d.drop));
  layer.add(text(s, cx, top + 602, back || Trials.preset() ? '下一局开始生效，正在打的一局不变' : '下一局开始生效；现在这套先存着，随时能恢复', 21, CSS.uiDim).setOrigin(0.5));
  const go = (label, x, color, fn) => { const b = darkButton(s, x, top + 676, 260, 76, label, { size: 28, color }).setInteractive({ useHandCursor: true }); tapper(b, fn); layer.add(b); return b; };
  s.trialYes = go('换过去', cx - 144, 0x8fe6ff, () => { if (back) Trials.restore(); else Trials.use(key); Sound.play('pick'); s.redrawPanel(trialsPanel); });
  s.trialNo = go('先不换', cx + 144, GOLD, () => { Sound.play('pick'); s.redrawPanel(trialsPanel); });
  s.trialDiff = d; // 测试脚本读取
  return layer;
}

// 训练场入口（T-129 试验打开时）：随便练，或者做三道试炼题
export function quizPanel(s, pick = s.quizPick || QUIZ_IDS[0]) {
  const h = 1010, { layer, cx, top } = dialogFrame(s, h, '训 练 场'), info = (id) => MAIN_ELEMENTS[id] || ELEMENTS[id], q = QUIZ[pick];
  s.quizPick = pick;
  const free = goldButton(s, cx, top + 146, 420, 76, '自由练习', { size: 32 });
  free.setInteractive({ useHandCursor: true });
  tapper(free, () => { s.closeSettings(); s.startTraining(true); });
  layer.add([free, text(s, cx, top + 212, `九道试炼：过了 ${QUIZ_IDS.filter((id) => Quizzes.best(id)).length} 道。不耗能量，没有奖励`, 21, CSS.uiDim).setOrigin(0.5)]);
  s.quizRows = {}; // 测试脚本读取
  QUIZ_IDS.forEach((id, i) => {
    const best = Quizzes.best(id), el = info(id), on = id === pick, c = s.add.container(cx + (i % 3 - 1) * 208, top + 296 + Math.floor(i / 3) * 126);
    c.add([panel(s, 198, 114, on ? 0x24345e : 0x182240, 1, 16).setStrokeStyle(on ? 4 : 2, el.color, on ? 1 : 0.55), text(s, 0, -32, el.name, 24, el.text || CSS.uiText, true).setOrigin(0.5),
      fit(text(s, 0, 2, QUIZ[id].name, 24, CSS.uiText, true).setOrigin(0.5), 184), text(s, 0, 35, best ? `✓ 最快 ${best} 秒` : '还没过', 19, best ? CSS.gold : CSS.uiDim, !!best).setOrigin(0.5)]);
    c.setSize(198, 114).setInteractive({ useHandCursor: true });
    tapper(c, () => { if (id === s.quizPick) return; Sound.play('pick'); s.redrawPanel((m) => quizPanel(m, id)); });
    layer.add(c);
    s.quizRows[id] = c;
  });
  layer.add([panel(s, 620, 150, 0x131c38, 1, 16).setStrokeStyle(2, info(pick).color, 0.7).setPosition(cx, top + 706),
    text(s, cx - 290, top + 652, `${info(pick).name} · ${q.name}　限时 ${q.time} 秒`, 24, info(pick).text || CSS.uiText, true).setOrigin(0, 0.5),
    text(s, cx - 290, top + 678, q.task, 24, '#dbe4f8').setOrigin(0, 0).setLineSpacing(6).setWordWrapWidth(580, true)]);
  s.quizGo = goldButton(s, cx, top + 850, 380, 80, '开始这一题', { size: 32 });
  s.quizGo.setInteractive({ useHandCursor: true });
  tapper(s.quizGo, () => { s.closeSettings(); s.startQuiz(pick); });
  layer.add(s.quizGo);
  closeText(s, layer, cx, top + h - 46, () => s.closeSettings());
  return layer;
}

// 灾变勾选（ES-DIFF-01）：点条目切换，存进 Save.data.calamity，下一局主线开局时生效
export function calamityPanel(s) {
  const rowH = 92;
  const h = 250 + CALAMITIES.length * rowH;
  const { layer, cx, top } = dialogFrame(s, h, '灾 变', { color: 0xff9a6b, titleColor: '#ffb08a' });
  const sum = text(s, cx, top + 104, '', 21, CSS.uiDim).setAlign('center').setLineSpacing(4).setOrigin(0.5);
  layer.add(sum);
  const sel = new Set(calamityOf(Save.data.calamity).ids);
  const rows = CALAMITIES.map((c, i) => {
    const y = top + 188 + i * rowH;
    const row = s.add.container(cx, y);
    const bg = panel(s, 612, rowH - 12, 0x182240, 1, 14);
    const name = text(s, -286, -14, '', 28, CSS.uiText, true).setOrigin(0, 0.5);
    row.add([bg, name, text(s, -286, 20, c.desc, 20, CSS.uiDim).setOrigin(0, 0.5), text(s, 286, 0, `+${c.pts} 点`, 24, '#ff9a6b', true).setOrigin(1, 0.5)]);
    row.setSize(612, rowH - 12).setInteractive({ useHandCursor: true });
    tapper(row, () => {
      if (sel.has(c.id)) sel.delete(c.id); else sel.add(c.id);
      Save.data.calamity = CALAMITIES.filter((x) => sel.has(x.id)).map((x) => x.id);
      Save.markDirty();
      Sound.play('pick');
      draw();
    });
    layer.add(row);
    return { c, bg, name };
  });
  const draw = () => {
    for (const r of rows) {
      const on = sel.has(r.c.id);
      r.name.setText(`${on ? '☑' : '☐'} ${r.c.name}`).setColor(on ? '#ffd0b8' : CSS.uiText);
      r.bg.setStrokeStyle(2, on ? 0xff9a6b : HEX.uiBorder, 1);
    }
    const cal = calamityOf([...sel]);
    sum.setText(cal.pts ? `难度 ${cal.pts} 点 · 主线结算金币和碎片 +${Math.round((cal.goldMul - 1) * 100)}%\n只作用于主线关卡，下一局开局时生效` : '勾选负面条件，主线结算金币按难度点加成\n只作用于主线关卡，下一局开局时生效');
    s.calLabel();
  };
  draw();
  closeText(s, layer, cx, top + h - 46, () => s.closeSettings());
  return layer;
}

// 每日挑战（ES-MODE-01）：今天的关卡 / 起始元素 / 灾变 / 奖励 / 今日最佳 + 开始
export function dailyPanel(s) {
  const week = Weekly.on() ? 84 : 0, realm = Realm.on ? 84 : 0, h = 700 + week + realm; // 多出来的一行：每周风暴入口（试验 week）
  const key = Daily.key(Energy.now());
  const d = Daily.of(key);
  const r = Daily.record(Save, key);
  const st = stageAt(d.stage);
  const m = mainDef(d.main);
  const el = m && (MAIN_ELEMENTS[m.el] || ELEMENTS[m.el]);
  const cal = calamityOf(d.calamity);
  const [, mo, da] = key.split('-').map(Number);
  const { layer, cx, top } = dialogFrame(s, h, `每日挑战 · ${mo}月${da}日`);
  const rows = [
    ['关卡', `第 ${d.stage} 关 · ${st.title}`],
    ['起始元素', `${el ? el.name : ''} · ${WEAPONS[d.main].name}${m && !isMainUnlocked(m, Save) ? '（未解锁，试玩）' : ''}`],
    ['灾变', `${cal.names.join('、')}（${cal.pts} 点）`],
    ['奖励', r.claimed ? '今日已领' : `当天第一次通关 +${DAILY.reward} 金币`],
    ['今日最佳', r.best ? `${formatTime(r.best)}${r.cleared ? ' · 已通关' : ''}` : '还没挑战'],
  ];
  s.dailyRows = rows; // 测试脚本读取
  rows.forEach(([k, v], i) => {
    const y = top + 134 + i * 62;
    if (i % 2 === 0) layer.add(panel(s, 612, 58, 0x182240, 0.9, 12).setStrokeStyle(1, HEX.uiBorder, 0.4).setPosition(cx, y));
    layer.add([text(s, cx - 286, y, k, 24, CSS.uiDim).setOrigin(0, 0.5), fit(text(s, cx + 286, y, v, 26, CSS.uiText, true).setOrigin(1, 0.5), 440)]);
  });
  layer.add(text(s, cx, top + 472, '今天所有人的关卡、起始元素、灾变和随机种子都一样\n不耗能量 · 不能复活 · 不记主线进度', 21, CSS.uiDim).setAlign('center').setLineSpacing(6).setOrigin(0.5));
  const go = goldButton(s, cx, top + 570, 380, 88, '开始挑战', { size: 36 });
  go.setInteractive({ useHandCursor: true });
  tapper(go, () => { s.closeSettings(); s.startDaily(); });
  layer.add(go);
  if (week) {
    s.weekBtn = darkButton(s, cx, top + 664, 380, 62, '每周风暴 ›', { size: 27 }).setInteractive({ useHandCursor: true });
    tapper(s.weekBtn, () => { s.closeSettings(); s.openWeekly(); });
    layer.add(s.weekBtn);
  }
  s.realmBtn = null;
  if (realm) { // 秘境（ES-REALM-01，试验）
    s.realmBtn = darkButton(s, cx, top + 664 + week, 380, 62, Realm.open ? '秘境 · 潮汐神殿 ›' : `秘境：通关第 ${REALM.open} 关后开放`, { size: Realm.open ? 27 : 22 }).setInteractive({ useHandCursor: true });
    if (!Realm.open) s.realmBtn.setAlpha(0.5);
    tapper(s.realmBtn, () => { if (!Realm.open) return; s.closeSettings(); s.openRealm(); });
    layer.add(s.realmBtn);
  }
  closeText(s, layer, cx, top + h - 42, () => s.closeSettings());
  return layer;
}

// 秘境（ES-REALM-01，试验）：打的是什么、怎么应对、想要哪一件
export function realmPanel(s, id = 'tide') {
  const d = REALMS[id], aim = Realm.aim(id), h = 1062, { layer, cx, top } = dialogFrame(s, h, `秘 境 · ${d.name}`);
  d.rows.forEach(([k, v], i) => {
    const y = top + 134 + i * 62;
    if (i % 2 === 0) layer.add(panel(s, 612, 58, 0x182240, 0.9, 12).setStrokeStyle(1, HEX.uiBorder, 0.4).setPosition(cx, y));
    layer.add([text(s, cx - 286, y, k, 24, CSS.uiDim).setOrigin(0, 0.5), fit(text(s, cx + 286, y, v, 25, CSS.uiText, true).setOrigin(1, 0.5), 470)]);
  });
  layer.add(text(s, cx, top + 394, '打赢必得一枚核心，有机会带下面的领域传奇。点一件当目标：', 21, CSS.uiDim).setOrigin(0.5));
  s.realmCards = {}; // 测试脚本读取
  d.pool.forEach((k, i) => {
    const L = LEGENDS[k], on = k === aim, n = Realm.got(k), row = s.add.container(cx, top + 486 + i * 146), bg = panel(s, 612, 132, on ? 0x1d3350 : 0x182240, 1, 16).setStrokeStyle(on ? 3 : 1.5, on ? GOLD : 0x55618a, on ? 0.95 : 0.6);
    row.add([bg, text(s, -286, -40, L.name, 28, on ? CSS.gold : CSS.uiText, true).setOrigin(0, 0.5), text(s, 286, -40, `${on ? '目标 ✓　' : ''}${n ? `有过 ${n} 枚` : '还没有'}`, 20, on ? CSS.gold : CSS.uiDim, true).setOrigin(1, 0.5),
      fit(text(s, -286, -2, L.short, 22, '#dbe4f8').setOrigin(0, 0.5), 572), fit(text(s, -286, 36, on ? `${L.use}　最多再赢 ${Realm.left(k)} 次必得` : L.use, 20, '#9fe8ff').setOrigin(0, 0.5), 572)]);
    row.setSize(612, 132).setInteractive({ useHandCursor: true });
    tapper(row, () => { if (k === Realm.aim(id)) return; Realm.setAim(k); Sound.play('pick'); s.redrawPanel((q) => realmPanel(q, id)); });
    layer.add(row);
    s.realmCards[k] = row;
  });
  layer.add(text(s, cx, top + 744, Realm.lend ? `第一次打赢之前，「${LEGENDS[aim].name}」借你用，只在秘境里算\n不耗能量 · 不能复活` : '一局只有一件领域传奇起作用，在「元素核心」里换\n不耗能量 · 不能复活', 21, CSS.uiDim).setAlign('center').setLineSpacing(6).setOrigin(0.5));
  const chain = Trials.picked().includes('chain'); // 连着选卡（T-173，试验 chain）：只在这里开关
  s.realmChain = s.add.container(cx, top + 824, [panel(s, 612, 64, 0x182240, 1, 14).setStrokeStyle(2, chain ? 0x8fe6ff : HEX.uiBorder, 1), text(s, -286, 0, `${chain ? '☑' : '☐'} 升级攒几次再一起选`, 25, chain ? '#8fe6ff' : CSS.uiText, true).setOrigin(0, 0.5), text(s, 286, 0, '少停几次，试试顺不顺手', 20, CSS.uiDim).setOrigin(1, 0.5)]);
  s.realmChain.setSize(612, 64).setInteractive({ useHandCursor: true });
  tapper(s.realmChain, () => { Trials.toggle('chain'); Sound.play('pick'); s.redrawPanel((q) => realmPanel(q, id)); });
  layer.add(s.realmChain);
  s.realmGo = goldButton(s, cx, top + 926, 380, 84, '进入秘境', { size: 36 });
  s.realmGo.setInteractive({ useHandCursor: true });
  tapper(s.realmGo, () => { s.closeSettings(); s.startRealm(id); });
  layer.add(s.realmGo);
  closeText(s, layer, cx, top + h - 42, () => s.closeSettings());
  return layer;
}

// 每周风暴（ES-WEEK-01，试验）：这一周的题、自己和好友的成绩、分享码、称号
export function weeklyPanel(s) {
  const now = Energy.now(), key = Weekly.key(now), w = Weekly.of(key), d = Weekly.record(key), h = 900;
  const m = mainDef(w.main), el = m && (MAIN_ELEMENTS[m.el] || ELEMENTS[m.el]), cal = CALAMITIES.find((c) => c.id === w.calamity[0]);
  const pal = [...d.pals].sort((a, b) => rate(b, a))[0], ahead = pal && d.best ? rate(d.best, pal) : 0;
  const { layer, cx, top } = dialogFrame(s, h, '每 周 风 暴');
  const rows = [
    ['关卡', `第 ${w.stage} 关 · ${stageAt(w.stage).title}`],
    ['起始元素', `${el ? el.name : ''} · ${WEAPONS[w.main].name}`],
    [w.rule.name, w.rule.desc],
    [cal.name, cal.desc],
    ['本周最佳', d.best ? Weekly.text(d.best) : '还没打'],
    ['好友', pal ? `${Weekly.text(pal)}${ahead ? (ahead > 0 ? '（你领先）' : '（领先你）') : d.best ? '（一样）' : ''}` : '把好友的码填进来比一比'],
  ];
  s.weekRows = rows; // 测试脚本读取
  rows.forEach(([k, v], i) => {
    const y = top + 128 + i * 60, hot = i === 2 || i === 3;
    if (i % 2 === 0) layer.add(panel(s, 612, 56, 0x182240, 0.9, 12).setStrokeStyle(1, HEX.uiBorder, 0.4).setPosition(cx, y));
    layer.add([text(s, cx - 286, y, k, 24, hot ? '#ffb08a' : CSS.uiDim, hot).setOrigin(0, 0.5), fit(text(s, cx + 286, y, v, 25, CSS.uiText, true).setOrigin(1, 0.5), 440)]);
  });
  layer.add(text(s, cx, top + 506, `先比通没通关，再比打死多少只 · 还有 ${Weekly.left(now)} 天换题\n大家一样：不带元素核心、天赋和研修，不耗能量`, 21, CSS.uiDim).setAlign('center').setLineSpacing(6).setOrigin(0.5));
  const btn = (x, label, on, fn) => { const b = darkButton(s, x, top + 588, 290, 62, label, { size: 25 }); if (!on) b.setAlpha(0.45); b.setInteractive({ useHandCursor: true }); tapper(b, fn); layer.add(b); return b; };
  s.weekCopy = btn(cx - 156, '复制我的分享码', !!d.best, () => {
    if (!d.best) { toast(s, '先打一局，有了成绩才有码', 1140); return; }
    s.weekCode = Weekly.code(key, d.best);
    copyText(s.weekCode, (ok) => { if (s.sys.isActive()) toast(s, ok ? `已复制 ${s.weekCode}` : `复制不了，抄下来：${s.weekCode}`, 1140); });
  });
  s.weekPal = btn(cx + 156, '填好友的码', true, () => TextEntry.ask({
    title: '好友的分享码', hint: 'ES-XXXX-XXXX-XXXX', ok: '比一比', go: (t) => Weekly.addPal(key, t),
    done: (r) => { if (!s.sys.isActive()) return; if (s.settingsLayer) s.redrawPanel(weeklyPanel); toast(s, r.message, 1140); },
  }));
  const title = Weekly.titleOf(), next = WEEK_TITLES.find(([n]) => n > (d.wins || 0));
  const worn = !!d.worn && !!title, line = title ? `称号「${title}」· ${worn ? '戴着 ✓ 点一下摘下' : '点一下戴上'}` : `通关一周得称号「${WEEK_TITLES[0][1]}」`;
  s.weekTitle = darkButton(s, cx, top + 668, 612, 66, line, { size: 25, sub: `已经通关 ${d.wins || 0} 周${next && title ? `，${next[0]} 周换「${next[1]}」` : ''}`, color: worn ? 0x8fe6ff : GOLD });
  if (title) { s.weekTitle.setInteractive({ useHandCursor: true }); tapper(s.weekTitle, () => { Weekly.wear(!worn); Sound.play('pick'); s.redrawPanel(weeklyPanel); if (s.view === 'home' && s.drawTitle) s.drawTitle(); }); }
  layer.add(s.weekTitle);
  const go = goldButton(s, cx, top + 766, 380, 84, '开始', { size: 36 });
  go.setInteractive({ useHandCursor: true });
  tapper(go, () => { s.closeSettings(); s.startWeekly(); });
  layer.add(go);
  closeText(s, layer, cx, top + h - 42, () => s.closeSettings());
  return layer;
}

// 噩梦 3 起：开局挑两条规则（ES-NIGHT-03）。s.nightFor = 要打第几关；挑过的下次还选着
export function nightPanel(s) {
  const n = s.nightFor, rowH = 88, h = 400 + NIGHT_RULES.length * rowH, noHeal = calamityOf(Save.data.calamity).noHeal, d = Nightmare.data();
  const { layer, cx, top } = dialogFrame(s, h, '噩 梦 规 则', { color: 0xff7b9a, titleColor: '#ffb3c6' });
  layer.add(text(s, cx, top + 104, `第 ${n} 关 · ${stageAt(n).title}\n挑 ${DEEP.picks} 条，这一局一直生效`, 21, CSS.uiDim).setAlign('center').setLineSpacing(4).setOrigin(0.5));
  let sel = d.picks.filter((id) => NIGHT_RULES.some((r) => r.id === id && !(noHeal && r.noHeal)));
  const rows = NIGHT_RULES.map((r, i) => {
    const row = s.add.container(cx, top + 186 + i * rowH), off = noHeal && r.noHeal;
    const bg = panel(s, 612, rowH - 12, 0x182240, 1, 14), name = text(s, -286, -14, '', 27, CSS.uiText, true).setOrigin(0, 0.5), times = text(s, 286, -14, d.won[r.id] ? `带着通关 ${d.won[r.id]} 次` : '', 19, CSS.gold).setOrigin(1, 0.5);
    row.add([bg, name, times, fit(text(s, -286, 19, off ? '灾变选了「断愈」，这条没有意义' : r.desc, 20, CSS.uiDim).setOrigin(0, 0.5), 572)]);
    row.setSize(612, rowH - 12).setAlpha(off ? 0.45 : 1).setInteractive({ useHandCursor: true });
    tapper(row, () => {
      if (off) return;
      const was = sel;
      sel = Nightmare.toggle(sel, r.id);
      const hit = was.find((x) => !sel.includes(x) && x !== r.id && Nightmare.clash(x, r.id));
      if (hit) toast(s, `「${NIGHT_RULES.find((x) => x.id === hit).name}」和它不能一起选`, 1140);
      Sound.play('pick');
      draw();
    });
    layer.add(row);
    return { r, bg, name, row };
  });
  const title = Nightmare.titleOf(), left = NIGHT_RULES.filter((r) => !d.won[r.id]).length, y = top + 186 + NIGHT_RULES.length * rowH;
  const line = title ? `称号「${title}」· ${d.worn ? '戴着 ✓ 点一下摘下' : '点一下戴上'}` : `通关一次得称号「${NIGHT_TITLES[0]}」`;
  const wear = darkButton(s, cx, y, 612, 62, line, { size: 24, sub: left ? `五条都带着通关过，换「${NIGHT_TITLES[1]}」（还差 ${left} 条）` : '五条都通关过了', color: d.worn ? 0x8fe6ff : GOLD });
  if (title) { wear.setInteractive({ useHandCursor: true }); tapper(wear, () => { Nightmare.wear(!d.worn); Sound.play('pick'); d.picks = sel; s.redrawPanel(nightPanel); if (s.view === 'home' && s.drawTitle) s.drawTitle(); }); }
  layer.add(wear);
  const go = goldButton(s, cx, y + 92, 380, 80, '开始', { size: 34 });
  go.setInteractive({ useHandCursor: true });
  tapper(go, () => {
    if (sel.length < DEEP.picks) { toast(s, `还差 ${DEEP.picks - sel.length} 条`, 1140); return; }
    d.picks = sel;
    Save.markDirty();
    s.nightOk = true;
    s.closeSettings();
    s.startStage(n, true);
  });
  layer.add(go);
  const draw = () => {
    for (const { r, bg, name } of rows) {
      const on = sel.includes(r.id);
      name.setText(`${on ? '☑' : '☐'} ${r.name}`).setColor(on ? '#ffd0dc' : CSS.uiText);
      bg.setStrokeStyle(2, on ? 0xff7b9a : HEX.uiBorder, 1);
    }
    go.setAlpha(sel.length < DEEP.picks ? 0.5 : 1);
  };
  draw();
  closeText(s, layer, cx, top + h - 40, () => s.closeSettings());
  s.nightUi = { rows, go, wear, sel: () => sel }; // 测试脚本读取
  return layer;
}

/**
 * 无尽挑战（D18 / T-012）：说明 + 最佳纪录 + 坚持奖励 + 开始；第 1 关没通关时同一页写清开放条件，按钮灰掉。
 * s.soloInfo / s.soloGo 给测试脚本读取。
 */
export function endlessPanel(s) {
  const open = s.soloOpen(), best = Save.data.soloBest || 0;
  const h = 912, w = 672, BH = 216;
  const { layer, cx, top } = dialogFrame(s, h, '', { w, color: 0xb08cff });
  layer.add(s.add.image(cx, top + BH / 2 + 1, endlessBanner(s, w - 4, BH, '#101830')));
  layer.add([goldTitle(s, cx, top + 92, '无 尽 挑 战', 54), text(s, cx, top + 158, best ? `最佳纪录 ${formatTime(best)}` : '还没有纪录', 26, best ? CSS.gold : '#d8e0f2', true).setOrigin(0.5).setStroke('#0a0d20', 5)]);
  const rules = [
    '从 1 级开始一直打，没有终点，怪会越来越强',
    `主角元素之外再学 ${RUN_CAPS.endless.elements} 个、觉醒 ${RUN_CAPS.endless.specs} 个；每 ${ENDLESS.bossEvery / 60} 分钟来一个首领`,
    '用当前的角色和起始元素，不耗能量',
  ];
  rules.forEach((t, i) => layer.add([
    s.add.rectangle(cx - 296, top + 246 + i * 38, 8, 8, GOLD).setAngle(45),
    fit(text(s, cx - 278, top + 246 + i * 38, t, 23, CSS.uiText).setOrigin(0, 0.5), 570),
  ]));
  layer.add(text(s, cx - 304, top + 376, '坚持得越久，拿得越多', 25, CSS.gold, true).setOrigin(0, 0.5));
  layer.add(fit(text(s, cx + 304, top + 377, `每分钟金币 ${ENDLESS.goldBase} → ${ENDLESS.goldCap}，加一个宝箱`, 19, CSS.uiDim).setOrigin(1, 0.5), 330));
  for (let k = 1; k <= 6; k++) {
    const x = cx + ((k - 1) % 3 - 1) * 206, y = top + 452 + Math.floor((k - 1) / 3) * 108;
    const c = s.add.container(x, y);
    c.add([panel(s, 196, 98, 0x182240, 0.95, 14).setStrokeStyle(1.5, 0x5a6cb0, 0.7), text(s, 0, -29, `${k * TIER_EVERY} 分钟`, 20, '#c9d6ee', true).setOrigin(0.5)]);
    // 一格里有两样时图标小一点，按实际宽度从左往右排，整组居中
    const add = Object.entries(tierReward(k)).map(([m, n]) => [m, text(s, 0, 15, `×${n}`, 20, CSS.uiText, true).setOrigin(0, 0.5)]);
    const d = add.length > 1 ? 36 : 44, sep = 12;
    let dx = -(add.reduce((w, [, t]) => w + d + 3 + t.width, 0) + sep * (add.length - 1)) / 2;
    for (const [m, t] of add) {
      c.add([s.add.image(dx + d / 2, 14, 'hud-resources', RES_FRAME[m]).setDisplaySize(d, d), t.setX(dx + d + 3)]);
      dx += d + 3 + t.width + sep;
    }
    layer.add(c);
  }
  const names = `${MATERIALS.essence.name}、${MATERIALS.crystal.name}、${MATERIALS.heart.name}`;
  const first = Object.entries(FIRSTS).find(([at, f]) => f.cores && !(Save.data.endlessFirsts || {})[at]);
  layer.add(text(s, cx, top + 652, `${names}用来在「研修」里突破元素${first ? `\n第一次坚持到 ${first[0]} 分钟，再送 ${first[1].cores} 枚风暴晶核` : ''}`, 20, '#b9c6de').setAlign('center').setLineSpacing(6).setOrigin(0.5));
  const go = goldButton(s, cx, top + 756, 420, 96, open ? '开始无尽' : '还没开放', { size: 40, sub: open ? '' : '通关第 1 关后开放', dim: !open });
  if (open) {
    go.setInteractive({ useHandCursor: true });
    tapper(go, () => { s.closeSettings(); s.startSolo(); });
  }
  layer.add(go);
  closeText(s, layer, cx, top + h - 52, () => s.closeSettings());
  s.soloGo = go;
  s.soloInfo = { open, best, rules }; // 测试脚本读取
  return layer;
}

/**
 * 今日材料（ES-FARM-01）：七张图各掉哪两种碎片、今天开局来哪一类怪、免费次数还在不在；三星过的图直接领。
 * s.farmRows 给测试脚本读取：[{ m, go, take }]（go / take = 按钮，没有就是 null）。
 */
// 定向刷核心（T-125 试验）：想要哪种核心，下面能掉它的图描金边；写清赢了几次、第几次一定给、这些图的关底是谁
function huntRow(s, layer, cx, y, maps) {
  const btns = RUNE_ELEMENTS.map((el, i) => {
    const on = Hunt.el === el, c = s.add.container(cx + (i - 4) * 68, y), disc = s.add.graphics();
    disc.fillStyle(on ? 0x2a3566 : 0x0c1530, 0.95).fillCircle(0, 0, 29).lineStyle(on ? 3 : 1.5, on ? GOLD : 0x55618a, on ? 1 : 0.7).strokeCircle(0, 0, 29);
    c.add([disc, ...elementRow(s, -21, 0, [el], 42)]).setSize(66, 66).setInteractive({ useHandCursor: true });
    tapper(c, () => { Sound.play('pick'); Hunt.aim(el); s.redrawPanel(farmPanel); });
    layer.add(c);
    return { el, box: c };
  });
  const say = (hard) => { const n = Hunt.wins(Hunt.el, hard); return `赢了 ${n} 次，${n >= HUNT.sure - 1 ? '下一次必得' : `第 ${HUNT.sure} 次必得`}`; };
  const info = fit(text(s, cx, y + 48, `想要${elOf(Hunt.el).name}核心：金边的图${say(false)}${Save.unlocked > MAPS ? `；噩梦${say(true)}` : ''}`, 20, CSS.gold).setOrigin(0.5), 620);
  const boss = (m) => ENEMIES[m.st.bosses[m.st.bosses.length - 1].id].name;
  btns.bosses = fit(text(s, cx, y + 75, `要打赢的首领：${maps.filter((m) => m.els.includes(Hunt.el)).map((m) => `${boss(m)}（${m.st.title}）`).join('、')}`, 18, '#c9d6ee').setOrigin(0.5), 620);
  layer.add([info, btns.bosses]);
  btns.info = info;
  return btns;
}

export function farmPanel(s) {
  const maps = Farm.maps(), many = maps.filter((m) => m.take).length > 1;
  const HX = Hunt.on ? 112 : 0; // 定向刷核心（T-125 试验）多一行选元素、两行说明
  const RH = 104, h = 170 + HX + maps.length * RH + (many ? 200 : 120);
  const { layer, cx, top } = dialogFrame(s, h, '今日材料');
  layer.add(text(s, cx, top + 106, `每张图每天第一次通关不用能量，碎片翻 ${FARM.freeMul} 倍，还掉一枚元素核心\n碎片用在「研修」升 6 级以后，也用来重洗核心`, 20, '#c9d6ee').setAlign('center').setLineSpacing(4).setOrigin(0.5));
  const names = (el) => (ELEMENTS[el] || MAIN_ELEMENTS[el]);
  const say = (got) => {
    const a = Object.entries(got).map(([el, n]) => `${names(el).name}碎片 +${n}`), w = a.length > 5 ? 4 : 5; // 多了分两三行，别缩成蚂蚁字
    return Array.from({ length: Math.ceil(a.length / w) }, (_, i) => a.slice(i * w, i * w + w).join('　')).join('\n');
  };
  // 领完原地刷新这一页，碎片从按钮飞到这一行的数字上；下面主界面的红点和出战按钮也跟着变
  const claim = (list) => {
    const sum = {}, runes = [], done = [], had = {};
    for (const m of maps) for (const el of m.els) had[el] = Save.shards(el);
    for (const m of list) {
      const r = Farm.claim(m.i);
      if (!r) continue;
      for (const [el, n] of Object.entries(r.got)) sum[el] = (sum[el] || 0) + n;
      runes.push(r.rune);
      done.push(m);
    }
    if (!runes.length) return;
    s.farmClaimed();
    s.redrawPanel(farmPanel);
    Sound.play('coin');
    done.forEach((m, i) => m.els.forEach((el, k) => flyTo(s, [shardTex(s, el)], [cx + 240, rowY(m.i)], [cx - 196 + k * 138, rowY(m.i) + 21], { n: list.length > 1 ? 3 : 6, delay: i * 40 })));
    for (const r of s.farmRows) for (const [el, t] of r.counts) rollText(s, t, had[el], Save.shards(el), (n) => `${names(el).name}碎片 ${n}`);
    toast(s, [say(sum), `元素核心：${runeCount(runes)}`, Runes.waitNote()].filter(Boolean).join('\n'));
  };
  s.huntBtns = HX ? huntRow(s, layer, cx, top + 170, maps) : null;
  const rowY = (k) => top + 170 + HX + RH / 2 + k * RH;
  s.farmRows = maps.map((m, k) => {
    const row = s.add.container(cx, rowY(k)), counts = [];
    row.add([panel(s, 624, RH - 8, 0x182240, m.open ? 0.95 : 0.6, 14).setStrokeStyle(HX && m.els.includes(Hunt.el) ? 3 : 1.5, HX && m.els.includes(Hunt.el) ? GOLD : m.st.accent, m.open ? 0.8 : 0.3), s.add.image(-262, 0, vistaDisc(s, m.i)).setDisplaySize(76, 76).setAlpha(m.open ? 1 : 0.45)]);
    const name = fit(text(s, -212, -22, m.st.title, 25, m.open ? CSS.uiText : CSS.uiDim, true).setOrigin(0, 0.5), 190);
    row.add(name);
    if (m.intel) row.add(intelChip(s, -212 + name.displayWidth + 12, -22, m.intel, 18));
    m.els.forEach((el, i) => {
      const t = fit(text(s, -178 + i * 138, 21, `${names(el).name}碎片 ${Save.shards(el)}`, 18, m.open ? names(el).text || cssOf(names(el).color) : CSS.uiDim).setOrigin(0, 0.5), 98);
      counts.push([el, t]);
      row.add([s.add.image(-196 + i * 138, 21, shardTex(s, el)).setDisplaySize(32, 32).setAlpha(m.open ? 1 : 0.5), t]);
    });
    const btn = (x, w, label, sub, color, fn) => {
      const b = darkButton(s, x, 0, w, 70, label, { sub, size: 25, color });
      b.setInteractive({ useHandCursor: true });
      tapper(b, fn);
      row.add(b);
      return b;
    };
    const play = () => { s.closeSettings(); s.startStage(m.n); };
    let go = null, take = null;
    if (!m.open) row.add([s.add.image(270, 0, hubIcon(s, 'lock')).setDisplaySize(38, 38).setAlpha(0.8), text(s, 240, 0, `通关第 ${m.i} 关解锁`, 20, '#aebbd4').setOrigin(1, 0.5)]);
    else if (m.take) {
      take = btn(240, 124, '直接领', `各 +${Object.values(Farm.worth(m.take))[0]}`, GOLD, () => claim([m]));
      go = btn(120, 104, '去打', '更多', 0x9fe8a8, play);
    } else if (m.free) go = btn(218, 168, '去打', `今日免费 · ×${FARM.freeMul}`, 0x9fe8a8, play);
    else go = btn(218, 168, '再打', s.costOf(m.n).short, 0x8fb8e8, play);
    layer.add(row);
    return { m, go, take, counts };
  });
  const y = top + 170 + HX + maps.length * RH + 26;
  layer.add(fit(text(s, cx, y, `${'★'.repeat(FARM.claimStars)} 通关过的图每天可以直接领一份；自己去打，精英和首领还会掉，拿得更多`, 19, '#b9c6de').setOrigin(0.5), 612));
  s.farmAll = null;
  if (many) {
    const all = goldButton(s, cx, y + 66, 360, 76, '全部领取', { size: 32 });
    all.setInteractive({ useHandCursor: true });
    tapper(all, () => claim(maps.filter((m) => m.take)));
    layer.add(all);
    s.farmAll = all;
  }
  closeText(s, layer, cx, top + h - 46, () => s.closeSettings());
  return layer;
}

// 确认框（放弃进行中的一局等）
export function confirmPanel(s, str, onYes, onNo) {
  const { layer, cx, top } = dialogFrame(s, 320, '', { w: 608 });
  layer.add(s.add.text(cx, top + 108, str, {
    fontFamily: FONT, fontSize: '28px', color: CSS.uiText, align: 'center', lineSpacing: 8, wordWrap: { width: 520, useAdvancedWrap: true },
  }).setOrigin(0.5));
  const mk = (x, label, color, hex, fn) => {
    const b = s.add.container(x, top + 238);
    b.add([panel(s, 226, 82, NIGHT, 1, 20).setStrokeStyle(2, hex, 1), text(s, 0, 0, label, 30, color, true).setOrigin(0.5)]).setSize(226, 82).setInteractive({ useHandCursor: true });
    tapper(b, fn);
    layer.add(b);
    return b;
  };
  layer.yes = mk(cx - 134, '确定', '#ff8b9a', HEX.hp, onYes);
  layer.no = mk(cx + 134, '取消', CSS.gold, GOLD, onNo);
  return layer;
}
