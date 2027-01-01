// 主界面 + 关卡列表（key Menu）。默认进主界面（HomeView：能量 / 金币 / 晶核、出战、商城 / 角色 / 关卡 / 技能 / 无尽…）；
// 带 { view: 'stages' } 进关卡列表（StageView：七个世界一页，第 8 关起「噩梦」循环）。弹窗在 hub-panels.js，这里只管开局、扣能量和确认。
// 开局入口都在这儿：startStage(n)（主线，先查能量）、startSolo()（独立无尽）、startDaily()（每日挑战）、startTraining()（训练场）、continueRun()（读 Save.run 接着打），
// 有进行中的一局时先确认放弃；这几个也给测试脚本直接调用。
import { FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { ENERGY } from '../config/energy.js';
import { calamityOf } from '../config/calamity.js';
import { dropsOf } from '../config/farm.js';
import { stageAt } from '../config/stages.js';
import { REGALIA } from '../config/regalia.js';
import { Regalia } from '../systems/regalia.js';
import { equippedMain } from '../config/mains.js';
import { Save } from '../systems/save.js';
import { Energy } from '../systems/energy.js';
import { Daily } from '../systems/daily.js';
import { Realm } from '../systems/realm.js';
import { Weekly } from '../systems/weekly.js';
import { Nightmare } from '../systems/nightmare.js';
import { Farm } from '../systems/farm.js';
import { Runes } from '../systems/runes.js';
import { Research } from '../systems/research.js';
import { Trials } from '../systems/trials.js';
import { Quests } from '../systems/quests.js';
import { Settings } from '../systems/settings.js';
import { Sound } from '../systems/sound.js';
import { Cloud } from '../systems/cloud.js';
import { AccountPanel } from './account-panel.js';
import { settleOrphan } from '../systems/endless-rewards.js';
import { showStormTitle, panel } from './StormTitle.js';
import { drawHome, drawStagePanel, drawAction, enterHome } from './HomeView.js';
import { drawStages, drawStagePage } from './StageView.js';
import { questPanel } from './quest-panel.js';
import { settingsPanel, calamityPanel, dailyPanel, weeklyPanel, nightPanel, endlessPanel, farmPanel, confirmPanel, quizPanel, realmPanel } from './hub-panels.js';
import { cssOf, mmss, takeOpts, tapper, pageBackdrop, dialogFrame, closeOut, redDot, toast } from './hub-kit.js';

const today = () => { const d = new Date(Energy.now()); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  init(data) {
    this.opts = takeOpts(this, data);
  }

  create() {
    const { view, energyShort, night } = this.opts;
    this.view = view === 'stages' ? 'stages' : 'home';
    // 场景重开会复用实例：上一次的弹窗 / 按钮引用全部清掉
    this.settingsLayer = this.energyDialog = this.confirmLayer = this.settingsRow = null;
    this.calBtn = this.dailyBtn = this.homeGroups = this.stageBox = this.actionBox = this.toastT = this.newRegalia = null;
    this.picked = this.still = this.nightOk = false;
    this.cards = [];
    this.pageDir = 0;
    // T-014：上一局无尽死在结算页时关了应用（快照已清）→ 待领的定时金币 / 材料在这里入账（快照还在 = 还能继续，不动）
    this.orphanEndless = settleOrphan();
    // T-041：上一局扣过能量、死在结算页时关了应用（已没法复活）→ 补返一次
    this.defeatRefund = Energy.settleDefeat();
    this.names = {};
    for (const k in ELEMENTS) this.names[k] = ELEMENTS[k].name;
    for (const k in MAIN_ELEMENTS) this.names[k] = MAIN_ELEMENTS[k].name; // 光 / 暗（深渊的元素环境）
    this.sel = this.opts.stage || this.defaultStage(); // 主界面选中的关卡
    this.noteRevisit();
    const backdrop = pageBackdrop(this);
    if (this.view === 'stages') {
      drawStages(this);
    } else {
      backdrop.setAlpha(1);
      drawHome(this);
      const calm = Settings.fxMul < 0.4;
      if (!this.registry.get('storm-entered') && !energyShort && !night) {
        this.registry.set('storm-entered', true);
        showStormTitle(this, (fast) => { enterHome(this, fast ? 'fast' : 'title'); this.arrive(); });
      } else {
        enterHome(this, calm ? 'fast' : 'back');
        this.arrive(!!energyShort || !!night || !!this.opts.realm);
      }
    }
    // 结算页「再来一局 / 下一关」能量不够时回到这里弹说明（T-013）
    if (energyShort) this.showEnergyShort(energyShort);
    else if (this.opts.realm && Realm.on && Realm.open) this.openRealm(this.opts.realm); // 核心页「领域传奇」里点了去秘境（ES-REALM-03）
    else if (night) this.startStage(night); // 结算页「下一关」第一次进噩梦 3：先挑规则
  }

  // 到了主界面（标题收起以后）：账号的提醒、打开游戏后的第一次同步都从这里开始；quiet = 已经有别的弹窗，这次不弹
  arrive(quiet = false) {
    this.showNote();
    const gifts = Research.claim(); // 研究奖励（T-128，试验）：等级早就到了的补发一次
    if (gifts.length) toast(this, `研究奖励：${gifts.slice(0, 2).map((g) => g.text).join('、')}${gifts.length > 2 ? ` 等 ${gifts.length} 项` : ''}（图鉴 · 研究）`);
    const relics = this.newRegalia || []; // 圣器（ES-REGALIA-01 试验）：画主界面时刚补发的
    this.newRegalia = null;
    if (relics.length && !gifts.length) toast(this, relics.length > 2 ? `圣器到了 ${relics.length} 件，出战按钮上面可以换` : `得到圣器：${relics.map((el) => REGALIA[el].name).join('、')}`);
    if (!quiet) AccountPanel.arrive();
    Cloud.arrive();
  }

  // 充值到账（main.js）
  onCores() {
    if (this.wallet) this.wallet.refresh();
  }

  // 登录、同步的结果，存档刚换成账号里的（main.js 留的话）：到主界面说一声
  showNote() {
    const note = this.registry.get('hub-note');
    if (!note) return;
    this.registry.remove('hub-note');
    toast(this, note);
  }

  // 登录状态变了：按钮上的字和红点跟着变
  refreshAccount() {
    const b = this.accountBtn;
    if (!b || !b.active) return;
    b.text.setText(Cloud.signedIn ? '账号' : '登录');
    b.dot.setVisible(Cloud.expired);
  }

  openAccount() {
    if (this.settingsLayer || this.picked) return;
    Sound.play('pick');
    AccountPanel.open();
  }

  // 主界面默认选中哪一关：上次打的那关；已经通关、下一关解锁了还没过 → 下一关
  defaultStage() {
    const top = Save.unlocked;
    const n = Math.min(Save.data.lastStage || 1, top);
    const done = (k) => !!(Save.best(k) && Save.best(k).cleared);
    return done(n) && n < top && !done(n + 1) ? n + 1 : n;
  }

  // 左右翻关卡（能翻到下一个没解锁的）
  selectStage(n) {
    if (this.view !== 'home' || n < 1 || n > Save.unlocked + 1) return;
    const dir = Math.sign(n - this.sel);
    this.sel = n;
    Sound.play('pick');
    drawStagePanel(this, dir);
    drawAction(this);
  }

  // 这一关开战的条件（Energy.deal）：{ why, cost, enough, label 出战按钮上的整句, short 卡片上的短句, color }
  costOf(n) {
    const { why, cost, mul } = Energy.deal(n), b1 = Save.best(1);
    const loot = `${dropsOf(stageAt(n)).map((el) => this.names[el]).join('')}碎片`;
    const [label, short, color] = n === 1 && !(b1 && b1.cleared) ? ['免费', '免费', '#9fe8a8'] // 第一次玩：先不提碎片
      : why === 'free' ? [`今日免费 · ${loot} ×${mul}`, '今日免费', '#9fe8a8']
        : why === 'none' ? ['能量不足 · 不掉碎片', '能量不足', '#ff9a8a']
          : cost ? [`能量 ${cost} · ${loot}`, `能量 ${cost}`, '#8fe6ff'] : [`免费 · ${loot}`, '免费', '#9fe8a8'];
    return { why, cost, enough: why !== 'none', label, short, color };
  }

  // 主界面 ↔ 全部关卡
  openView(view) {
    this.go('Menu', { view, stage: this.sel });
  }

  // 去别的页面（连点只认一次）
  go(key, data) {
    if (this.picked) return;
    this.picked = true;
    Sound.play('pick');
    this.scene.start(key, data);
  }

  // 安卓返回键：先关最上面的弹窗，再从关卡列表退回主界面；返回 false = 交给外壳（切到后台）
  back() {
    if (this.confirmLayer) { this.closeConfirm(); return true; }
    if (this.energyDialog) { this.energyCancel(); return true; }
    if (this.settingsLayer) { this.closeSettings(); return true; }
    if (this.view === 'stages') { this.openView('home'); return true; }
    return false;
  }

  drawPage() {
    if (this.view === 'stages') drawStagePage(this);
  }

  tapper(c, fn, bg, color) {
    tapper(c, fn, bg, color);
  }

  // T-013 首测观察：耗尽后第二天又打开游戏记一次回访
  noteRevisit() {
    const s = Save.data.energyStats || (Save.data.energyStats = {});
    const d = today();
    if (s.lastExhaustDay && s.lastExhaustDay !== d && s.lastRevisitDay !== d) { s.revisits = (s.revisits || 0) + 1; s.lastRevisitDay = d; Save.markDirty(); }
  }

  // 能量不够开这一关（负责人 12-24：能量用完还能继续打，只是不掉碎片）：说明还差多少、多久恢复；「照样开战」今天选过一次就不再问；
  // 也可以去无尽（已开放时）。T-049：弹窗开着时每秒（和切回前台时）按当前时间刷新；够了「照样开战」换成「继续挑战」。一个弹窗只认一次操作
  showEnergyShort(n) {
    if (this.energyDialog) return;
    const s = Save.data.energyStats || (Save.data.energyStats = {});
    s.exhausted = (s.exhausted || 0) + 1;
    s.lastExhaustDay = today();
    Save.markDirty();
    const { layer, cx, cy } = dialogFrame(this, 580, '元素能量不足', { w: 640, color: 0x5cc8ff, titleColor: '#8fe6ff' });
    this.energyDialog = layer;
    const t2 = this.add.text(cx, cy - 134, '', { fontFamily: FONT, fontSize: '24px', color: CSS.uiText, align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    // 还差多少一眼看得出的进度条
    const bar = this.add.graphics();
    const barText = this.add.text(cx, cy - 26, '', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setStroke('#0a1226', 5);
    layer.add([t2, bar, barText]);
    let done = false;
    const once = (fn) => () => { if (done) return; done = true; fn(); };
    const mk = (x, y, w, label, color, fn, sub = '') => {
      const b = this.add.container(x, y);
      const bg = panel(this, w, 84, 0x182240, 1, 20).setStrokeStyle(2, color, 1);
      b.add([bg, this.add.text(0, sub ? -13 : 0, label, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: cssOf(color) }).setOrigin(0.5)]);
      if (sub) b.add(this.add.text(0, 21, sub, { fontFamily: FONT, fontSize: '19px', color: '#c9d4ee' }).setOrigin(0.5));
      b.setSize(w, 84).setInteractive({ useHandCursor: true });
      this.tapper(b, fn, bg, color);
      layer.add(b);
      return b;
    };
    const refresh = () => {
      if (this.energyDialog !== layer) return;
      const cost = Energy.costFor(n);
      const v = Energy.value;
      const wait = Energy.timeFor(cost);
      const ready = v >= cost;
      const per = Math.round(ENERGY.regenMs / 60000);
      t2.setText(`第 ${n} 关要 ${cost} 点能量才掉碎片，现在 ${v}/${ENERGY.max}\n${ready ? '能量够了，点「继续挑战」开战' : `每 ${per} 分钟恢复 1 点，约 ${mmss(wait)} 后够一次`}\n每张图每天第一次通关、没通关过的关都不用能量`);
      const k = Math.min(1, v / Math.max(1, cost));
      bar.clear().fillStyle(0x0a1226, 1).fillRoundedRect(cx - 230, cy - 43, 460, 34, 17).fillStyle(ready ? 0x3fa86a : 0x2f8fd8, 1);
      if (v > 0) bar.fillRoundedRect(cx - 227, cy - 40, Math.max(28, 454 * k), 28, 14);
      bar.lineStyle(2, ready ? 0x7fe0a0 : 0x5cc8ff, 0.9).strokeRoundedRect(cx - 230, cy - 43, 460, 34, 17);
      barText.setText(`${v} / ${cost}`);
      for (const [b, on] of [[go, ready], [force, !ready]]) {
        if (on === b.visible) continue;
        b.setVisible(on);
        if (on) b.setInteractive({ useHandCursor: true }); else b.disableInteractive();
      }
      this.energyShortInfo = { n, cost, value: v, wait: Math.round(wait / 1000), ready }; // 测试读取
    };
    const timer = this.time.addEvent({ delay: 1000, loop: true, callback: refresh });
    const close = () => {
      if (this.energyDialog !== layer) return;
      timer.remove();
      this.game.events.off('visible', refresh);
      this.energyTimers = (this.energyTimers || 1) - 1; // 测试读取：开着的弹窗计时器数
      closeOut(this, layer);
      this.energyDialog = null;
      this.energyGoBtn = this.energyForceBtn = null;
    };
    this.energyTimers = (this.energyTimers || 0) + 1;
    this.game.events.on('visible', refresh); // 切回前台立刻刷新
    this.events.once('shutdown', close);
    const go = this.energyGoBtn = mk(cx, cy + 58, 420, `继续挑战第 ${n} 关`, HEX.gold, once(() => { s.resumed = (s.resumed || 0) + 1; Save.markDirty(); close(); this.startStage(n); }));
    go.setVisible(false).disableInteractive();
    const force = this.energyForceBtn = mk(cx, cy + 58, 420, '照样开战', HEX.gold, once(() => { s.forced = (s.forced || 0) + 1; Energy.skipAsk(); close(); this.startStage(n); }), '这一局不掉碎片，今天不再问');
    const solo = this.soloOpen();
    this.energyCancel = once(() => { s.cancel = (s.cancel || 0) + 1; Save.markDirty(); close(); }); // 「取消」和安卓返回键
    this.energyCancelBtn = mk(solo ? cx + 145 : cx, cy + 176, 260, '取消', 0xc9d4ee, this.energyCancel);
    this.energyEndlessBtn = solo ? mk(cx - 145, cy + 176, 260, '免费挑战无尽', HEX.uiAccent, once(() => { s.toEndless = (s.toEndless || 0) + 1; Save.markDirty(); close(); this.startSolo(); })) : null;
    refresh();
  }

  continueRun() {
    const snap = Save.run;
    if (!snap || this.picked) return;
    Sound.play('pick');
    this.picked = true;
    this.scene.start('Game', { resume: snap });
  }

  // 独立无尽（D18 / T-012）：第 1 关首通后永久开放（旧档按已通关直接开放），不耗能量
  soloOpen() {
    return !!(Save.best(1) && Save.best(1).cleared);
  }

  // 开独立无尽：用装备的起始元素和角色，从第一关基础倍率、Lv1 开始；有进行中的一局时先确认放弃
  startSolo(force = false) {
    if (this.picked || !this.soloOpen()) return false;
    if (Save.run && !force) {
      this.confirm('开始无尽挑战会放弃进行中的一局\n确定吗？', () => { Save.setRun(null, true); this.startSolo(true); });
      return false;
    }
    if (force && Save.run) Save.setRun(null, true);
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { stage: 1, main: equippedMain(Save), endless: 'solo' });
    return true;
  }

  // 选关 → 用装备的主武器直接开局。有进行中的一局时先确认放弃。main：测试用，指定主武器（跳过解锁检查）
  startStage(n, force = false, main = null) {
    if (this.picked) return;
    // T-013：能量不够 → 先说明这一局不掉碎片（今天选过「照样开战」就不再问；真正扣款在开局第一帧，取消选关不扣）
    if (!Energy.canStart(n) && !Energy.noAsk) {
      this.showEnergyShort(n);
      return;
    }
    if (Save.run && !force) {
      this.confirm(`开始新的一局会放弃进行中的一局\n（第 ${Save.run.stage} 关），确定吗？`, () => {
        Save.setRun(null, true);
        this.startStage(n, true, main);
      });
      return;
    }
    if (!main && !this.nightOk && Nightmare.asks(n)) { this.nightFor = n; this.openPanel(nightPanel); return; } // 噩梦 3 起先挑两条规则（ES-NIGHT-03，试验）；挑完再进来
    if (force && Save.run) Save.setRun(null, true);
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { stage: n, main: main || equippedMain(Save) });
  }

  // 开每日挑战：有进行中的一局时先确认放弃；配置全按今天的日期键（GameScene 里用 Daily.of 展开）
  startDaily(force = false) {
    if (this.picked || !Daily.open(Save)) return false;
    if (Save.run && !force) {
      this.confirm('开始每日挑战会放弃进行中的一局\n确定吗？', () => { Save.setRun(null, true); this.startDaily(true); });
      return false;
    }
    if (force && Save.run) Save.setRun(null, true);
    const d = Daily.of(Daily.key(Energy.now()));
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { stage: d.stage, main: d.main, daily: d.key });
    return true;
  }

  // 每周风暴（ES-WEEK-01，试验）：和每日挑战走同一条路，键是这一周的
  startWeekly(force = false) {
    if (this.picked || !Daily.open(Save)) return false;
    if (Save.run && !force) {
      this.confirm('开始每周风暴会放弃进行中的一局\n确定吗？', () => { Save.setRun(null, true); this.startWeekly(true); });
      return false;
    }
    if (force && Save.run) Save.setRun(null, true);
    const w = Weekly.of(Weekly.key(Energy.now()));
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { stage: w.stage, main: w.main, daily: w.key });
    return true;
  }

  // 秘境（ES-REALM-01，试验）：不耗能量；有一局没打完的先问
  startRealm(id, force = false) {
    if (this.picked || !Realm.on || !Realm.open) return false;
    if (Save.run && !force) {
      this.confirm('进入秘境会放弃进行中的一局\n确定吗？', () => { Save.setRun(null, true); this.startRealm(id, true); });
      return false;
    }
    if (force && Save.run) Save.setRun(null, true);
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { main: equippedMain(Save), realm: id });
    return true;
  }

  // 训练场（ES-TRAIN-01）：不耗能量、不写存档，进行中的一局照样留着，所以不用确认。场地 = 主界面选中的那一关
  startTraining(free = false) {
    if (this.picked) return false;
    if (!free && Trials.picked().includes('quiz')) { this.openPanel((s) => quizPanel(s)); return false; } // 九道试炼（T-129 试验）：先选练什么
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { stage: Math.min(this.sel, Save.unlocked), main: equippedMain(Save), training: true });
    return true;
  }

  // 试炼题（ES-QUIZ-01）：和训练场一样不耗能量、不动进行中的一局
  startQuiz(id) {
    if (this.picked) return false;
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { quiz: id });
    return true;
  }

  // 设置 / 灾变 / 每日 / 无尽：同时只开一个
  openPanel(draw) {
    if (this.settingsLayer) return;
    Sound.play('pick');
    this.settingsLayer = draw(this);
  }

  // 领完奖原地重画：不关、不闪
  redrawPanel(draw) {
    const old = this.settingsLayer;
    this.still = true;
    this.settingsLayer = draw(this);
    this.still = false;
    if (old) old.destroy();
  }

  openSettings() { this.openPanel(settingsPanel); }

  openCalamity() { this.openPanel(calamityPanel); }

  openDaily() { this.openPanel(dailyPanel); }

  openRealm(id) { this.openPanel((s) => realmPanel(s, id)); }

  openWeekly() { this.openPanel(weeklyPanel); }

  openSolo() { this.openPanel(endlessPanel); }

  openFarm() { this.openPanel(farmPanel); }

  openQuests() { this.openPanel(questPanel); }

  // 任务领过奖：钱包、红点跟着变（可能还多了一枚核心）
  questClaimed() {
    if (this.view !== 'home') return;
    this.wallet.refresh();
    const { dot } = this.sideBtns.quest;
    if (dot) dot.setVisible(Quests.ready() > 0);
    this.runeDot();
  }

  runeDot() {
    if (!this.sideBtns.rune.dot && Runes.fresh()) this.sideBtns.rune.add((this.sideBtns.rune.dot = redDot(this, 30, -42)));
  }

  // 今日材料领过以后：红点和出战按钮上的花费跟着变
  farmClaimed() {
    if (this.view !== 'home') return;
    const { dot } = this.sideBtns.farm;
    if (dot) dot.setVisible(Farm.ready());
    this.runeDot(); // 领到了新的元素核心
    drawAction(this);
  }

  closeSettings() {
    if (!this.settingsLayer) return;
    closeOut(this, this.settingsLayer);
    this.settingsLayer = null;
    this.settingsRow = null;
  }

  calLabel() {
    if (!this.calBtn) return;
    const c = calamityOf(Save.data.calamity);
    this.calBtn.setText(c.pts ? `灾变 ${c.pts}` : '灾变').setColor(c.pts ? '#ffb08a' : '#fff3d8');
  }

  confirm(text, onYes) {
    if (this.confirmLayer) return;
    this.confirmLayer = confirmPanel(this, text, () => { this.closeConfirm(); onYes(); }, () => this.closeConfirm());
  }

  closeConfirm() {
    if (!this.confirmLayer) return;
    closeOut(this, this.confirmLayer);
    this.confirmLayer = null;
  }
}
