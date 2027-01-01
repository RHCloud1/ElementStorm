/**
 * 主界面（负责人 2026-12-24：「进游戏之后缺少一个主界面，应该有商城、角色选择、关卡选择、技能更换、无尽模式等等，现在上来就是五个关卡略显单调」）。
 * 底图就是标题那张画（法师站在断桥上），点「开始游戏」后标题收起、按钮从四边滑进来，中间留给人物：
 *   顶栏 能量 / 金币 / 晶核（点＝商城）/ 设置 / 账号；左边 任务、每日挑战、灾变、今日材料、元素核心；右边 天赋、研修、图鉴、训练场；
 *   人物脚下 当前角色（点人物也行）；下面 选中的关卡（左右翻，点卡片进全部关卡）+「出战」，有进行中的一局时换成「继续上一局」+「新的一局」；
 *   底栏五格 商城、角色、关卡、技能、无尽，每格一行当前状态；没开放的变暗并写清条件。
 * 只负责画和跳转，开局 / 弹窗 / 扣费都在 MenuScene。画好的分组放在 s.homeGroups（进场动画和测试脚本用）。
 * @module M12
 * @feature ES-HUB-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 不改存档、不扣费；没开放的入口只提示条件；翻关卡只改 s.sel
 * @depends scenes/MenuScene, scenes/hub-kit, scenes/hub-icons, scenes/StormTitle.stormAir
 * @verify tools/test/check-hub.mjs
 * @evidence pending
 * @completed pending
 */
import { GAME_WIDTH as W, GAME_HEIGHT as H, FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { stageAt, biasText, starText } from '../config/stages.js';
import { ENEMIES } from '../config/enemies.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { CHARACTERS, CHARACTER_IDS, equippedChar, isCharUnlocked } from '../config/characters.js';
import { CORES } from '../config/economy.js';
import { WEAPONS } from '../config/weapons.js';
import { REGALIA } from '../config/regalia.js';
import { MAIN_ACTIVES } from '../config/actives.js';
import { Regalia } from '../systems/regalia.js';
import { equippedMain, mainDef } from '../config/mains.js';
import { calamityOpen } from '../config/calamity.js';
import { INTEL, intelFor } from '../config/intel.js';
import { FUSION_ATLAS, FUSION_ART_FRAME } from '../config/fusion-art.js';
import { Save } from '../systems/save.js';
import { Runes } from '../systems/runes.js';
import { runeTex } from '../systems/rune-art.js';
import { Energy } from '../systems/energy.js';
import { Daily } from '../systems/daily.js';
import { Weekly } from '../systems/weekly.js';
import { Nightmare } from '../systems/nightmare.js';
import { Talents } from '../systems/talents.js';
import { Research } from '../systems/research.js';
import { Farm } from '../systems/farm.js';
import { Quests } from '../systems/quests.js';
import { shardTex } from '../systems/shard-art.js';
import { Settings } from '../systems/settings.js';
import { Cloud } from '../systems/cloud.js';
import { heroTex } from '../systems/hero-art.js';
import { safeInsets, safeShift, SAFE_RESERVE } from '../systems/safe-area.js';
import { formatTime } from '../core/math.js';
import { HUD_ELEMENT_FRAME, RES_FRAME } from './SkillBar.js';
import { landscape, panel, stormAir } from './StormTitle.js';
import { hubIcon, calendarIcon, vistaDisc } from './hub-icons.js';
import { Hall } from '../systems/hall.js';
import { Hunt } from '../systems/hunt.js';
import { GOLD, NIGHT, cssOf, readable, fit, tapper, walletBar, goldTitle, goldButton, darkButton, redDot, toast, intelChip, elementRow, calm, smoothStart } from './hub-kit.js';

const CX = W / 2;
const NAV_H = 184;
const HERO = { x: 283, y: 684 }; // 画里法师的位置
const LOCK_TIP = '通关第 1 关后开放';

const text = (s, x, y, str, size, color, bold = true) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });

// 现有晶核 + 金币折算够不够招募下一个角色（商城格子上提示）
function canRecruit() {
  return CHARACTER_IDS.some((id) => !isCharUnlocked(id, Save)) && Save.cores + Math.floor(Save.gold / CORES.perCore) >= Save.charPrice();
}

export function drawHome(s) {
  const safe = safeInsets(s.game);
  const dt = safeShift(safe.top, SAFE_RESERVE.top), db = safeShift(safe.bottom, 24);
  s.homeY = { stage: 899 - db, action: 1026 - db };
  s.airBox = s.add.container(0, 0);
  const shade = s.add.graphics();
  shade.fillGradientStyle(0x060a1c, 0x060a1c, 0x060a1c, 0x060a1c, 0.92, 0.92, 0, 0).fillRect(0, 0, W, 240);
  shade.fillGradientStyle(NIGHT, NIGHT, NIGHT, NIGHT, 0, 0, 0.95, 0.95).fillRect(0, 760, W, H - NAV_H - db - 760);
  shade.fillStyle(NIGHT, 0.95).fillRect(0, H - NAV_H - db, W, NAV_H + db);
  const g = (s.homeGroups = {});
  for (const k of ['hero', 'top', 'logo', 'left', 'right', 'stage', 'action', 'nav']) g[k] = s.add.container(0, k === 'top' || k === 'logo' ? dt : 0);

  drawTop(s, g.top);
  g.logo.add(goldTitle(s, CX, 146, '元 素 风 暴', 62));
  const trim = s.add.graphics();
  for (const k of [-1, 1]) trim.lineStyle(1.5, 0xffd783, 0.85).lineBetween(CX + k * 128, 199, CX + k * 206, 199).fillStyle(0xffdc95).fillRect(CX + k * 128 - 3, 196, 6, 6);
  g.logo.add([trim, s.add.text(CX, 199, 'E L E M E N T   S T O R M', { fontFamily: 'serif', fontSize: '14px', color: '#ffe9bd' }).setOrigin(0.5)]);

  drawSides(s, g.left, g.right);
  drawHero(s, g.hero, db);
  drawStagePanel(s);
  drawAction(s);
  g.nav.setY(H - NAV_H - db);
  drawNav(s, g.nav);
}

function drawTop(s, box) {
  s.wallet = walletBar(s, 14, ['energy', 'gold', 'cores'], { onCores: () => s.go('Shop') });
  s.energyText = s.wallet.energyText || null;
  s.coresText = s.wallet.coresText;
  const round = (y, icon, fn) => {
    const c = s.add.container(W - 46, y);
    const disc = s.add.graphics();
    disc.fillStyle(NIGHT, 0.84).fillCircle(0, 0, 29).lineStyle(2, GOLD, 0.9).strokeCircle(0, 0, 29);
    c.add([disc, s.add.image(0, 0, hubIcon(s, icon)).setDisplaySize(40, 40)]).setSize(84, 84).setInteractive({ useHandCursor: true });
    tapper(c, fn);
    return c;
  };
  s.gearBtn = round(44, 'gear', () => s.openSettings());
  box.add([s.wallet.box, s.gearBtn]);
  // 账号（ES-CLOUD-01）：没填服务器地址的包里不出现；红点 = 登录失效了
  s.accountBtn = null;
  if (Cloud.enabled) {
    const c = (s.accountBtn = round(128, 'user', () => s.openAccount()));
    c.text = text(s, 0, 43, '', 19, '#fff3d8').setOrigin(0.5).setStroke('#0a0d20', 6);
    c.dot = redDot(s, 21, -21);
    c.add([c.text, c.dot]);
    s.refreshAccount();
    box.add(c);
  }
}

// 两侧圆钮：图标 + 下面的字；locked 变暗带锁，dot 右上角红点
function sideButton(s, box, x, y, icon, label, fn, { dot = false, locked = false, color = '#fff3d8' } = {}) {
  const c = s.add.container(x, y);
  const disc = s.add.graphics();
  disc.fillStyle(0x0b1226, 0.86).fillCircle(0, -13, 41).lineStyle(3, GOLD, locked ? 0.5 : 1).strokeCircle(0, -13, 41).lineStyle(1, GOLD, 0.35).strokeCircle(0, -13, 35);
  const t = text(s, 0, 46, label, 21, locked ? '#c3cbe0' : color).setOrigin(0.5).setStroke('#0a0d20', 6);
  c.add([disc, icon.setPosition(0, -13), t]);
  if (locked) {
    icon.setAlpha(0.5);
    c.add(s.add.image(25, 14, hubIcon(s, 'lock')).setDisplaySize(32, 32));
  }
  if (dot) c.add(c.dot = redDot(s, 30, -42));
  c.setSize(112, 122).setInteractive({ useHandCursor: true });
  tapper(c, fn);
  box.add(c);
  c.text = t;
  return c;
}

function drawSides(s, left, right) {
  const img = (key, frame, d = 60) => s.add.image(0, 0, key, frame).setDisplaySize(d, d);
  s.sideBtns = {};
  // 任务（ES-QUEST-01）：每日三件 + 成就；红点 = 有能领的。左边五个钮间距 121（右边四个还是 124）
  s.sideBtns.quest = Quests.open()
    ? sideButton(s, left, 66, 188, img(hubIcon(s, 'quest')), '任务', () => s.openQuests(), { dot: Quests.ready() > 0 })
    : sideButton(s, left, 66, 188, img(hubIcon(s, 'quest')), '任务', () => toast(s, `任务 · ${LOCK_TIP}`), { locked: true });
  // 每日挑战（ES-MODE-01）、灾变（ES-DIFF-01）：第 1 关通关后开放
  const day = Daily.key(Energy.now());
  const cal = img(calendarIcon(s, Number(day.split('-')[2])), undefined, 58);
  if (Daily.open(Save)) {
    const r = Daily.record(Save, day);
    s.sideBtns.daily = sideButton(s, left, 66, 309, cal, r.cleared ? '每日 ✓' : '每日挑战', () => s.openDaily(), { dot: !r.cleared, color: r.cleared ? '#c3cbe0' : '#ffe08a' });
    s.dailyBtn = s.sideBtns.daily.text;
  } else {
    s.sideBtns.daily = sideButton(s, left, 66, 309, cal, '每日挑战', () => toast(s, `每日挑战 · ${LOCK_TIP}`), { locked: true });
  }
  const meteor = img(FUSION_ATLAS.key, FUSION_ART_FRAME['earth+fire'], 66);
  if (calamityOpen(Save)) {
    s.sideBtns.calamity = sideButton(s, left, 66, 430, meteor, '', () => s.openCalamity());
    s.calBtn = s.sideBtns.calamity.text;
    s.calLabel();
  } else {
    s.sideBtns.calamity = sideButton(s, left, 66, 430, meteor, '灾变', () => toast(s, `灾变 · ${LOCK_TIP}`), { locked: true });
  }
  // 今日材料（ES-FARM-01）：每张图每天免费一次；红点 = 有能直接领的
  const pair = s.add.container(0, 0, ['ice', 'fire'].map((el, i) => s.add.image(i * 24 - 12, i * 6 - 3, shardTex(s, el)).setDisplaySize(50, 50)));
  const farmOpen = s.soloOpen();
  s.sideBtns.farm = sideButton(s, left, 66, 551, pair, '今日材料', farmOpen ? () => s.openFarm() : () => toast(s, `今日材料 · ${LOCK_TIP}`), { dot: farmOpen && Farm.ready(), locked: !farmOpen });
  // 元素核心（ES-RUNE-01）：红点 = 有没看过的
  s.sideBtns.rune = sideButton(s, left, 66, 672, img(runeTex(s, 'fire', 4), undefined, 66), '元素核心', farmOpen ? () => s.go('Rune', { stage: s.sel }) : () => toast(s, `元素核心 · ${LOCK_TIP}`), { dot: farmOpen && Runes.fresh(), locked: !farmOpen });
  if (Hall.on()) s.sideBtns.hall = sideButton(s, right, W - 66, 176, img(vistaDisc(s, 7), undefined, 74), '圣所', () => s.go('Hall')); // 圣所展陈（ES-HALL-01 试验）
  const pts = Talents.free();
  s.sideBtns.talent = sideButton(s, right, W - 66, 300, img(hubIcon(s, 'star')), pts ? `天赋 ${pts}` : '天赋', () => s.go('Talent'), { dot: pts > 0 });
  s.sideBtns.study = sideButton(s, right, W - 66, 424, img('hud-resources', RES_FRAME.essence, 62), '研修', () => s.go('Study'));
  s.sideBtns.codex = sideButton(s, right, W - 66, 548, img(hubIcon(s, 'book')), '图鉴', () => s.go('Codex'));
  s.sideBtns.training = sideButton(s, right, W - 66, 672, img(hubIcon(s, 'target')), '训练场', () => s.startTraining()); // ES-TRAIN-01：一直开着
}

// 人物：点画里的法师或脚下的名牌都能换角色；不是漫游者时身后有一圈角色颜色的光
function drawHero(s, box, db) {
  const id = equippedChar(Save), ch = CHARACTERS[id];
  if (id !== 'wanderer') {
    const aura = s.add.image(HERO.x + 48, HERO.y + 6, 'glow').setTint(ch.color).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(330, 300).setAlpha(0.42);
    box.add(aura);
    s.tweens.add({ targets: aura, alpha: 0.2, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  const zone = s.add.zone(HERO.x, HERO.y, 270, 210).setInteractive({ useHandCursor: true });
  zone.on('pointerup', () => s.go('CharacterSelect'));
  const c = s.add.container(HERO.x + 58, 802 - db / 2);
  const name = text(s, 0, 0, ch.name, 24, '#fff3d8').setOrigin(0.5);
  const w = Math.max(200, name.width + 116);
  const seal = s.add.graphics();
  seal.fillStyle(0x070b18, 1).fillCircle(-w / 2 + 25, 0, 18).lineStyle(2, ch.color, 1).strokeCircle(-w / 2 + 25, 0, 18);
  c.add([panel(s, w, 50, NIGHT, 0.9, 25).setStrokeStyle(2, ch.color, 0.9), seal,
    text(s, -w / 2 + 25, 0, ch.icon, 20, cssOf(ch.color)).setOrigin(0.5), name, text(s, w / 2 - 22, 0, '›', 28, CSS.gold).setOrigin(0.5)]);
  c.setSize(w, 80).setInteractive({ useHandCursor: true });
  tapper(c, () => s.go('CharacterSelect'));
  s.heroBtn = c;
  // 名牌上面一行称号：每周风暴的（试验 week）、研究 Lv9 的（试验 study），戴了每周的先写每周的
  s.drawTitle = () => {
    if (s.heroTitle) s.heroTitle.destroy();
    s.heroTitle = null;
    const wt = Weekly.title() || Nightmare.title(), ti = wt ? { text: wt } : Research.title();
    if (ti) box.add((s.heroTitle = text(s, c.x, c.y - 44, ti.text, 22, wt ? CSS.gold : (ELEMENTS[ti.el] || MAIN_ELEMENTS[ti.el]).css).setOrigin(0.5).setStroke('#0a0d20', 6)));
  };
  s.heroTitle = null; // 换页时旧的已经跟着整页删了
  s.drawTitle();
  box.add([zone, c]);
}

// 选中的关卡：左右翻（能翻到下一个没解锁的看看长什么样），点卡片进全部关卡
// dir：往哪边翻（1 = 下一关）。旧卡往一边滑走、新卡从另一边滑进来；卡片也可以按住左右划
export function drawStagePanel(s, dir = 0) {
  const old = s.stageBox;
  if (dir && !calm()) smoothStart(s);
  if (old && dir && !calm()) {
    s.stageArrows.forEach((a) => a.destroy());
    s.stageCard.disableInteractive();
    s.tweens.killTweensOf(s.stageCard);
    s.tweens.add({ targets: s.stageCard, x: -dir * 200, alpha: 0, duration: 170, ease: 'Quad.easeIn', onComplete: () => old.destroy() });
  } else if (old) old.destroy();
  const n = s.sel, st = stageAt(n), open = n <= Save.unlocked, best = Save.best(n);
  const PW = 568, PH = 128, left = -PW / 2;
  const box = (s.stageBox = s.add.container(CX, s.homeY.stage));
  const card = s.add.container(0, 0);
  const bg = panel(s, PW, PH, 0x091426, 0.96).setStrokeStyle(2, st.accent, 0.9);
  const vista = landscape(s, (n - 1) % 7).setX(left + 131).setAlpha(open ? 1 : 0.45);
  const plate = panel(s, 48, 40, 0x091426, 0.9, 10).setStrokeStyle(1, st.accent, 0.7).setPosition(left + 34, -36);
  const stars = text(s, PW / 2 - 18, -38, open && best && best.cleared ? starText(best.stars || 1) : open ? '未通关' : '未解锁', 21, open && best && best.cleared ? CSS.gold : '#aebbd4').setOrigin(1, 0.5);
  const title = text(s, left + 182, -38, st.title, 31, CSS.uiText).setOrigin(0, 0.5);
  fit(title, PW / 2 - 30 - stars.width - (left + 182));
  const room = PW / 2 - 16 - (left + 182);
  const bias = fit(text(s, left + 182, 2, `元素环境：${biasText(st.elementBias, s.names)}`, 20, readable(st.accent)).setOrigin(0, 0.5), room);
  // 第三行：今天开局来哪一类怪、怕哪几种元素（ES-INTEL-01）；没有敌情的（第 1 关通关前）写关底
  const id = open ? intelFor(n, !!(best && best.cleared), Energy.today()) : null;
  const boss = ENEMIES[st.bosses[st.bosses.length - 1].id].name;
  const line = [];
  if (id) {
    const chip = intelChip(s, left + 182, 38, id, 20), fitAt = left + 182 + chip.w + 10;
    line.push(chip, text(s, fitAt, 38, '怕', 20, '#bbc8dd', false).setOrigin(0, 0.5), ...elementRow(s, fitAt + 25, 38, INTEL[id].fit, 28, 2));
  } else line.push(fit(text(s, left + 182, 38, open ? `关底：${boss}` : `通关第 ${n - 1} 关解锁`, 20, open ? '#bbc8dd' : '#ffc9a8', false).setOrigin(0, 0.5), room - 104));
  s.stageIntel = id; // 测试读取
  const all = text(s, PW / 2 - 18, 38, '全部关卡 ›', 18, CSS.gold).setOrigin(1, 0.5);
  card.add([bg, vista, plate, text(s, left + 34, -36, String(n).padStart(2, '0'), 23, readable(st.accent)).setOrigin(0.5), title, stars, bias, ...line, all]);
  card.setSize(PW, PH).setInteractive({ useHandCursor: true });
  tapper(card, () => s.openView('stages'), bg, st.accent);
  swipe(s, card, n);
  if (dir && !calm()) {
    card.setPosition(dir * 200, 0).setAlpha(0);
    s.tweens.add({ targets: card, x: 0, alpha: 1, duration: 220, ease: 'Cubic.easeOut' });
  }
  box.add(card);
  s.stageCard = card;
  s.stageArrows = [-1, 1].map((d) => {
    const ok = d < 0 ? n > 1 : n <= Save.unlocked;
    const a = s.add.container(d * (CX - 38), 0);
    const g = s.add.graphics();
    g.fillStyle(NIGHT, 0.9).fillCircle(0, 0, 27).lineStyle(2, GOLD, ok ? 0.9 : 0.25).strokeCircle(0, 0, 27);
    g.fillStyle(GOLD, ok ? 1 : 0.25).fillTriangle(-6 * d, -12, -6 * d, 12, 10 * d, 0);
    a.add(g).setSize(84, 128);
    if (ok) {
      a.setInteractive({ useHandCursor: true });
      tapper(a, () => s.selectStage(n + d));
    }
    box.add(a);
    return a;
  });
  s.homeGroups.stage.add(box);
}

// 按住卡片左右划：跟着手指走，划过 70 就翻，不够或没有下一张就弹回来
function swipe(s, card, n) {
  let x0 = null, moved = false;
  card.on('pointerdown', (p) => { x0 = p.x; moved = false; });
  card.on('pointermove', (p) => {
    if (x0 === null || !p.isDown) return;
    const dx = p.x - x0;
    if (!moved && Math.abs(dx) < 16) return;
    if (!moved) { moved = true; card.emit('pointerout'); s.tweens.killTweensOf(card); card.setAlpha(1); } // 开始划了：这一下不算点卡片
    const ok = dx < 0 ? n <= Save.unlocked : n > 1;
    card.x = Math.max(-150, Math.min(150, dx * (ok ? 0.8 : 0.25)));
  });
  const end = (p) => {
    if (x0 === null || !moved) { x0 = null; return; }
    const dx = p.x - x0;
    x0 = null;
    const to = n - Math.sign(dx);
    if (Math.abs(dx) > 70 && to >= 1 && to <= Save.unlocked + 1) s.selectStage(to);
    else s.tweens.add({ targets: card, x: 0, duration: 180, ease: 'Cubic.easeOut' });
  };
  card.on('pointerup', end);
  card.on('pointerout', (p) => { if (p) end(p); }); // 手指划出卡片也算松手
}

/**
 * 换了难度容易忘：别的关「下一场必得」时，关卡卡片右上方出一块两行的小字，点一下跳到那一关；不点不影响出战（T-151 的建议，负责人 12-28）
 * @module M12
 * @feature ES-HUNT-02
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只在定向刷核心（试验 hunt）打开、下一场必得、选着的关又算不进去时出现；不弹窗、不自动换关
 * @depends systems/hunt.js（nudge）
 * @verify tools/test/check-hunt.mjs（nudge）
 * @evidence pending
 * @completed pending
 */
function drawNudge(s) {
  if (s.nudgeBtn) s.nudgeBtn.destroy();
  s.nudgeBtn = null;
  const go = Hunt.nudge(s.sel);
  if (!go) return;
  const el = ELEMENTS[go.el] || MAIN_ELEMENTS[go.el], c = s.add.container(578, s.homeY.stage - 102);
  const bg = panel(s, 236, 60, NIGHT, 0.92, 16).setStrokeStyle(2, GOLD, 0.9);
  c.add([bg, fit(text(s, 0, -13, `${go.hard ? '噩梦' : '普通'}第 ${go.n} 关下一场`, 20, '#dfe6f5').setOrigin(0.5), 216), fit(text(s, 0, 13, `必得${el.name}核心 ›`, 21, CSS.gold).setOrigin(0.5), 216)]);
  c.setSize(236, 72).setInteractive({ useHandCursor: true });
  tapper(c, () => s.selectStage(go.n));
  c.go = go;
  s.nudgeBtn = c;
  s.homeGroups.action.add(c);
}

/**
 * 出战按钮左上方的「圣器」：现在带哪件、按钮是什么、多久一次；点了进圣器页（T-159）
 * @module M12
 * @feature ES-REGALIA-02
 * @owner Claude（设计 Codex 大纲第 9 章）
 * @status REVIEW
 * @contract 只在试验「圣器」打开时出现；画之前先补发，不会显示一件没有的
 * @depends systems/regalia.js, scenes/RegaliaScene
 * @verify tools/test/check-regalia.mjs
 * @evidence pending
 * @completed pending
 */
function drawRegalia(s) {
  if (s.regaliaBtn) s.regaliaBtn.destroy();
  s.regaliaBtn = null;
  if (!Regalia.on) return;
  s.newRegalia = [...(s.newRegalia || []), ...Regalia.sync()]; // 到了主界面再说（MenuScene.arrive）
  const main = equippedMain(Save), el = Regalia.worn(equippedChar(Save), main), it = REGALIA[el], a = MAIN_ACTIVES[it.skill], E = ELEMENTS[el] || MAIN_ELEMENTS[el];
  const cd = a.act.cd * Regalia.cd(el, main), c = s.add.container(124, s.homeY.stage - 102);
  const bg = panel(s, 216, 60, NIGHT, 0.92, 16).setStrokeStyle(2, GOLD, 0.9);
  c.add([bg, s.add.image(-80, 0, 'hud-elements', HUD_ELEMENT_FRAME[el]).setDisplaySize(44, 44), fit(text(s, -52, -13, it.name, 21, CSS.gold).setOrigin(0, 0.5), 150),
    fit(text(s, -52, 13, `${a.name} · ${cd < 10 ? +cd.toFixed(1) : Math.round(cd)} 秒 ›`, 19, readable(E.color)).setOrigin(0, 0.5), 150)]);
  c.setSize(216, 72).setInteractive({ useHandCursor: true });
  tapper(c, () => s.go('Regalia'));
  c.el = el;
  s.regaliaBtn = c;
  s.homeGroups.action.add(c);
}

export function drawAction(s) {
  if (s.actionBox) s.actionBox.destroy();
  const box = (s.actionBox = s.add.container(0, s.homeY.action));
  const snap = Save.run, n = s.sel, open = n <= Save.unlocked;
  const cost = s.costOf(n);
  const glow = s.add.image(snap ? 254 : CX, 0, 'glow').setTint(0xffb84d).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(620, 210).setAlpha(0.2);
  if (open || snap) {
    box.add(glow);
    s.tweens.add({ targets: glow, alpha: 0.42, duration: 1000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  s.contBtn = s.fightBtn = null;
  drawNudge(s);
  drawRegalia(s);
  if (snap) {
    const where = snap.run.endlessMode === 'solo' ? '无尽挑战' : snap.run.daily ? Weekly.label(snap.run.daily) : `第 ${snap.stage} 关${snap.run.endless ? ' · 无尽' : ''}`;
    s.contBtn = goldButton(s, 254, 0, 440, 100, '继续上一局', { size: 40, sub: `${where} · ${formatTime(snap.run.time)} · Lv${snap.run.level}` });
    s.fightBtn = darkButton(s, 592, 0, 200, 92, open ? '新的一局' : '未解锁', { sub: open ? `第 ${n} 关 · ${cost.short}` : `通关第 ${n - 1} 关解锁`, color: open ? GOLD : 0x7b86a6 });
    s.contBtn.setInteractive({ useHandCursor: true });
    tapper(s.contBtn, () => s.continueRun());
    box.add([s.contBtn, s.fightBtn]);
  } else {
    s.fightBtn = goldButton(s, CX, 0, 440, 100, open ? '出 战' : '未解锁', { size: 44, sub: open ? `第 ${n} 关 · ${cost.label}` : `通关第 ${n - 1} 关解锁`, dim: !open });
    box.add(s.fightBtn);
  }
  if (open) {
    s.fightBtn.setInteractive({ useHandCursor: true });
    tapper(s.fightBtn, () => s.startStage(n));
  }
  s.homeGroups.action.add(box);
}

function drawNav(s, box) {
  const bar = s.add.graphics();
  bar.fillGradientStyle(0x131c3a, 0x131c3a, 0x0a1024, 0x0a1024, 0.97).fillRect(0, 0, W, NAV_H + 60);
  bar.lineStyle(2, GOLD, 0.85).lineBetween(0, 0, W, 0).lineStyle(1, GOLD, 0.25).lineBetween(0, 6, W, 6);
  for (const x of [144, 288, 432, 576]) bar.lineStyle(1, GOLD, 0.16).lineBetween(x, 26, x, NAV_H - 22);
  box.add(bar);
  s.navBtns = {};
  const cell = (i, id, icon, label, state, fn, { color = '#9fb0cc', dot = false, lift = 0, locked = false } = {}) => {
    const c = s.add.container(72 + i * 144, NAV_H / 2);
    c.add([icon, text(s, 0, 28, label, lift ? 27 : 25, locked ? '#aab4cc' : '#fff3d8').setOrigin(0.5).setStroke('#0a0d20', 5), fit(text(s, 0, 58, state, 17, color, false).setOrigin(0.5), 134)]);
    if (locked) {
      icon.setAlpha(0.5);
      c.add(s.add.image(26, -18, hubIcon(s, 'lock')).setDisplaySize(34, 34));
    }
    if (dot) c.add(redDot(s, 38, -70 - lift));
    c.setSize(142, NAV_H).setInteractive({ useHandCursor: true });
    tapper(c, fn);
    c.state = state;
    box.add(c);
    s.navBtns[id] = c;
    return c;
  };
  const pic = (key, frame, w, h, y = -38) => s.add.image(0, y, key, frame).setDisplaySize(w, h);

  const buy = canRecruit();
  cell(0, 'shop', pic(hubIcon(s, 'shop'), undefined, 88, 88), '商城', buy ? '可招募新角色' : '招募 · 凝炼晶核', () => s.go('Shop'), { dot: buy, color: buy ? CSS.gold : undefined });

  const own = CHARACTER_IDS.filter((k) => isCharUnlocked(k, Save)).length;
  cell(1, 'chars', pic(heroTex(s, equippedChar(Save)), undefined, 58, 91, -40), '角色', `已有 ${own}/${CHARACTER_IDS.length}`, () => s.go('CharacterSelect'));

  const cleared = Object.values(Save.data.best || {}).filter((b) => b && b.cleared).length;
  const ring = s.add.graphics();
  ring.fillStyle(0x131c3a, 1).fillCircle(0, -48, 60).lineStyle(2, GOLD, 0.85).beginPath().arc(0, -48, 60, Math.PI + 0.13, -0.13).strokePath();
  const mid = s.add.container(0, 0, [ring, pic(vistaDisc(s, (s.sel - 1) % 7), undefined, 108, 108, -48)]);
  cell(2, 'stages', mid, '关卡', cleared ? `已通关 ${cleared} 关` : '从第 1 关开始', () => s.openView('stages'), { lift: 12 });

  const main = equippedMain(Save), el = mainDef(main).el, E = ELEMENTS[el] || MAIN_ELEMENTS[el];
  cell(3, 'skills', pic('hud-elements', HUD_ELEMENT_FRAME[el], 88, 88), '技能', `${E.name} · ${WEAPONS[main].name}`, () => s.go('WeaponSelect'), { color: readable(E.color) });

  // 独立无尽（D18 / T-012）：第 1 关首通后永久开放
  const solo = s.soloOpen(), best = Save.data.soloBest || 0;
  const whirl = s.add.container(0, 0, [pic(FUSION_ATLAS.key, FUSION_ART_FRAME['void+wind'], 96, 96, -40), pic(hubIcon(s, 'loop'), undefined, 60, 60, -20)]);
  const state = solo ? (best ? `最佳 ${formatTime(best)}` : '不耗能量') : '通关第 1 关开放';
  cell(4, 'endless', whirl, '无尽', state, () => s.openSolo(), { locked: !solo, color: solo ? '#d3b8ff' : undefined });
  s.soloEntry = { open: solo, text: solo ? `无尽挑战 ${state}` : `无尽挑战 · ${state}` }; // 测试脚本读取
}

// 进场：各组从自己那一边滑进来。how：title = 刚点了「开始游戏」；back = 从别的页面回来（快一点）；fast = 低特效 / 减少动态，只淡入
export function enterHome(s, how) {
  if (!s.homeGroups) return;
  s.stopAir = stormAir(s, (o) => { s.airBox.add(o); return o; }, Settings.fxMul < 0.4 ? 0 : 0.5);
  const from = { top: [0, -90, 0], logo: [0, -40, 60], left: [-140, 0, 120], right: [140, 0, 120], hero: [0, 30, 180], stage: [0, 70, 180], action: [0, 80, 240], nav: [0, 200, 120] };
  const k = how === 'title' ? 1 : 0.45;
  for (const [id, box] of Object.entries(s.homeGroups)) {
    const [dx, dy, delay] = from[id];
    const x = box.x, y = box.y;
    box.setAlpha(0);
    if (how !== 'fast') box.setPosition(x + dx * k, y + dy * k);
    s.tweens.add({ targets: box, x, y, alpha: 1, duration: how === 'title' ? 420 : 200, delay: how === 'title' ? delay : 0, ease: 'Cubic.easeOut' });
  }
}
