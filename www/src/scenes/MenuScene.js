// 主界面 + 关卡列表（key Menu）。默认进主界面（HomeView：能量 / 金币 / 晶核、出战、商城 / 角色 / 关卡 / 技能 / 无尽…）；
// 带 { view: 'stages' } 进关卡列表（StageView：七个世界一页，第 8 关起「噩梦」循环）。弹窗在 hub-panels.js，这里只管开局、扣能量和确认。
// 开局入口都在这儿：startStage(n)（主线，先查能量）、startSolo()（独立无尽）、startDaily()（每日挑战）、continueRun()（读 Save.run 接着打），
// 有进行中的一局时先确认放弃；这几个也给测试脚本直接调用。
import { FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { ENERGY } from '../config/energy.js';
import { calamityOf } from '../config/calamity.js';
import { equippedMain } from '../config/mains.js';
import { Save } from '../systems/save.js';
import { Energy } from '../systems/energy.js';
import { Daily } from '../systems/daily.js';
import { Settings } from '../systems/settings.js';
import { Sound } from '../systems/sound.js';
import { settleOrphan } from '../systems/endless-rewards.js';
import { showStormTitle, panel } from './StormTitle.js';
import { drawHome, drawStagePanel, drawAction, enterHome } from './HomeView.js';
import { drawStages, drawStagePage } from './StageView.js';
import { settingsPanel, calamityPanel, dailyPanel, endlessPanel, confirmPanel } from './hub-panels.js';
import { cssOf, mmss, takeOpts, tapper, pageBackdrop, dialogFrame } from './hub-kit.js';

const today = () => { const d = new Date(Energy.now()); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  init(data) {
    this.opts = takeOpts(this, data);
  }

  create() {
    const { view, energyShort } = this.opts;
    this.view = view === 'stages' ? 'stages' : 'home';
    // 场景重开会复用实例：上一次的弹窗 / 按钮引用全部清掉
    this.settingsLayer = this.energyDialog = this.confirmLayer = this.settingsRow = null;
    this.calBtn = this.dailyBtn = this.homeGroups = this.stageBox = this.actionBox = this.toastT = null;
    this.picked = false;
    this.cards = [];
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
      if (!this.registry.get('storm-entered') && !energyShort) {
        this.registry.set('storm-entered', true);
        showStormTitle(this, (fast) => enterHome(this, fast ? 'fast' : 'title'));
      } else {
        enterHome(this, calm ? 'fast' : 'back');
      }
    }
    // 结算页「再来一局 / 下一关」能量不够时回到这里弹说明（T-013）
    if (energyShort) this.showEnergyShort(energyShort);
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
    this.sel = n;
    Sound.play('pick');
    drawStagePanel(this);
    drawAction(this);
  }

  // 这一关开战要多少能量：{ cost, enough, label, color }
  costOf(n) {
    const cost = Energy.costFor(n), enough = cost <= Energy.value;
    const b1 = n === 1 && Save.best(1); // 第 1 关通关前不限次数
    const free = n > 1 ? '首战免费' : b1 && !b1.cleared ? '免费重试' : '免费';
    return { cost, enough, label: cost > 0 ? `能量 ${cost}` : free, color: cost > 0 ? (enough ? '#8fe6ff' : '#ff9a8a') : '#9fe8a8' };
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

  // 能量不够开这一关：说明还差多少、多久恢复；默认给「免费挑战无尽」（已开放时）
  // T-049：弹窗开着时每秒（和切回前台时）按当前时间刷新能量、倒计时；够了出现「继续挑战」，要玩家自己点。一个弹窗只认一次操作
  showEnergyShort(n) {
    if (this.energyDialog) return;
    const s = Save.data.energyStats || (Save.data.energyStats = {});
    s.exhausted = (s.exhausted || 0) + 1;
    s.lastExhaustDay = today();
    Save.markDirty();
    const { layer, cx, cy } = dialogFrame(this, 470, '元素能量不足', { w: 640, color: 0x5cc8ff, titleColor: '#8fe6ff' });
    this.energyDialog = layer;
    const t2 = this.add.text(cx, cy - 86, '', { fontFamily: FONT, fontSize: '24px', color: CSS.uiText, align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    // 还差多少一眼看得出的进度条；够了就换成「继续挑战」
    const bar = this.add.graphics();
    const barText = this.add.text(cx, cy + 32, '', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setStroke('#0a1226', 5);
    layer.add([t2, bar, barText]);
    let done = false;
    const once = (fn) => () => { if (done) return; done = true; fn(); };
    const mk = (x, y, w, label, color, fn) => {
      const b = this.add.container(x, y);
      const bg = panel(this, w, 84, 0x182240, 1, 20).setStrokeStyle(2, color, 1);
      b.add([bg, this.add.text(0, 0, label, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: cssOf(color) }).setOrigin(0.5)]).setSize(w, 84).setInteractive({ useHandCursor: true });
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
      t2.setText(`第 ${n} 关需要 ${cost} 点，现在 ${v}/${ENERGY.max}\n${ready ? '能量够了，点「继续挑战」开战' : `每 ${per} 分钟恢复 1 点，约 ${mmss(wait)} 后可以开战`}\n独立无尽、训练场和没打过的新关卡不耗能量`);
      bar.clear().setVisible(!ready).fillStyle(0x0a1226, 1).fillRoundedRect(cx - 230, cy + 15, 460, 34, 17).fillStyle(0x2f8fd8, 1);
      if (v > 0) bar.fillRoundedRect(cx - 227, cy + 18, Math.max(28, 454 * Math.min(1, v / Math.max(1, cost))), 28, 14);
      bar.lineStyle(2, 0x5cc8ff, 0.9).strokeRoundedRect(cx - 230, cy + 15, 460, 34, 17);
      barText.setText(`${v} / ${cost}`).setVisible(!ready);
      if (ready !== go.visible) {
        go.setVisible(ready);
        if (ready) go.setInteractive({ useHandCursor: true }); else go.disableInteractive();
      }
      this.energyShortInfo = { n, cost, value: v, wait: Math.round(wait / 1000), ready }; // 测试读取
    };
    const timer = this.time.addEvent({ delay: 1000, loop: true, callback: refresh });
    const close = () => {
      if (this.energyDialog !== layer) return;
      timer.remove();
      this.game.events.off('visible', refresh);
      this.energyTimers = (this.energyTimers || 1) - 1; // 测试读取：开着的弹窗计时器数
      layer.destroy();
      this.energyDialog = null;
      this.energyGoBtn = null;
    };
    this.energyTimers = (this.energyTimers || 0) + 1;
    this.game.events.on('visible', refresh); // 切回前台立刻刷新
    this.events.once('shutdown', close);
    const go = this.energyGoBtn = mk(cx, cy + 32, 420, `继续挑战第 ${n} 关`, HEX.gold, once(() => { s.resumed = (s.resumed || 0) + 1; Save.markDirty(); close(); this.startStage(n); }));
    go.setVisible(false).disableInteractive();
    const solo = this.soloOpen();
    this.energyCancel = once(() => { s.cancel = (s.cancel || 0) + 1; Save.markDirty(); close(); }); // 「取消」和安卓返回键
    this.energyCancelBtn = mk(solo ? cx + 145 : cx, cy + 146, 260, '取消', 0xc9d4ee, this.energyCancel);
    this.energyEndlessBtn = solo ? mk(cx - 145, cy + 146, 260, '免费挑战无尽', HEX.uiAccent, once(() => { s.toEndless = (s.toEndless || 0) + 1; Save.markDirty(); close(); this.startSolo(); })) : null;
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
    // T-013：能量不够 → 说明 + 免费挑战无尽（先查，免得放弃了进行中的一局却开不了；真正扣款在开局第一帧，取消选关不扣）
    if (!Energy.canStart(n)) {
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

  // 设置 / 灾变 / 每日 / 无尽：同时只开一个
  openPanel(draw) {
    if (this.settingsLayer) return;
    Sound.play('pick');
    this.settingsLayer = draw(this);
  }

  openSettings() { this.openPanel(settingsPanel); }

  openCalamity() { this.openPanel(calamityPanel); }

  openDaily() { this.openPanel(dailyPanel); }

  openSolo() { this.openPanel(endlessPanel); }

  closeSettings() {
    if (!this.settingsLayer) return;
    this.settingsLayer.destroy();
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
    this.confirmLayer.destroy();
    this.confirmLayer = null;
  }
}
