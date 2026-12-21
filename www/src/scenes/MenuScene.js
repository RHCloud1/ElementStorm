import { showStormTitle, landscape } from './StormTitle.js';
// 主菜单 + 选关（P3.2，用户：做成本地存档，每次进去可以接着上次的玩；做点关卡）。
// 上方：标题、持有金币；有进行中的一局时显示"继续"大按钮（读 Save.run，进游戏后 run-save.js 恢复）。
// 下方：关卡卡片（每页 5 关；7 个主题，第 8 关起"噩梦"循环），显示元素环境、出没的怪、最好成绩；未解锁的变暗。
// 标题下面一行"主武器"：显示当前装备的主武器，点进 WeaponSelect 更换（用户：主武器选了以后永久生效，推关解锁新的）。
// 点关卡 → 直接用装备的主武器开局。有进行中的一局时先确认放弃。startStage(n) / continueRun() 也给测试脚本调用。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { Sound } from '../systems/sound.js';
import { HEX, CSS } from '../config/palette.js';
import { stageAt, biasText, starText } from '../config/stages.js';
import { ENEMIES } from '../config/enemies.js';
import { ELEMENTS } from '../config/elements.js';
import { Save } from '../systems/save.js';
import { MAIN_WEAPONS, equippedMain, isMainUnlocked, mainDef } from '../config/mains.js';
import { WEAPONS } from '../config/weapons.js';
import { MAIN_ELEMENTS } from '../config/elements.js';
import { formatTime } from '../core/math.js';
import { drawSettingsRow } from './SettingsRow.js';
import { CHARACTERS, CHARACTER_IDS, isCharUnlocked, equippedChar } from '../config/characters.js';
import { specDef } from '../config/specs.js';
import { settleOrphan } from '../systems/endless-rewards.js';
import { RES_FRAME } from './SkillBar.js';
import { Energy } from '../systems/energy.js';
import { ENERGY } from '../config/energy.js';
import { CALAMITIES, calamityOf, calamityOpen } from '../config/calamity.js';
import { DAILY } from '../config/daily.js';
import { Daily } from '../systems/daily.js';

const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const today = () => { const d = new Date(Energy.now()); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

const ADD = Phaser.BlendModes.ADD;
const CARD_W = 660;
const CARD_H = 128;
const GAP = 10;
const PER_PAGE = 5; // 一页放得下 5 张卡片（主题 12-13 起有 7 个，第二页 = 第 6～10 关）

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create(data) {
    this.settingsLayer = null; // 场景重开会复用实例
    this.energyDialog = null;
    // T-014：上一局无尽死在结算页时关了应用（快照已清）→ 待领的定时金币 / 材料在这里入账（快照还在 = 还能继续，不动）
    this.orphanEndless = settleOrphan();
    // T-041：上一局扣过能量、死在结算页时关了应用（已没法复活）→ 补返一次
    this.defeatRefund = Energy.settleDefeat();
    const cx = GAME_WIDTH / 2;
    this.names = {};
    for (const k in ELEMENTS) this.names[k] = ELEMENTS[k].name;
    for (const k in MAIN_ELEMENTS) this.names[k] = MAIN_ELEMENTS[k].name; // 光 / 暗（深渊的元素环境）
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 1).setOrigin(0, 0);
    this.add.image(cx, GAME_HEIGHT / 2, 'vignette').setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setAlpha(0.9);
    this.add.image(cx,640,'storm-title').setDisplaySize(720,1280).setAlpha(.21);
    this.add.rectangle(cx,49,720,98,0x070e20,.8);
    this.add.rectangle(cx,98,660,1,0xf6d593,.55);
    this.add.text(cx,142,'风 暴 远 征',{
      fontFamily:'"KaiTi",serif',fontSize:'51px',fontStyle:'bold',color:'#ffe2a3',
    }).setOrigin(.5).setShadow(0,3,'#080d20',8,true,true);
    this.add.text(cx,182,'E X P E D I T I O N',{fontFamily:'serif',fontSize:'15px',color:'#eac384'}).setOrigin(.5);
    // 金币
    const gold = this.add.text(GAME_WIDTH - 28, 31, String(Save.gold), {
      fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.gold,
    }).setOrigin(1, 0.5).setStroke(CSS.void, 5);
    this.add.image(GAME_WIDTH - 28 - gold.width - 20, 31, 'coin').setScale(1);
    // 风暴晶核（D17）：蓝紫色，和金币分开显示；图标 Codex resources-01（T-047 / T-050 交接）
    this.coresText = this.add.text(GAME_WIDTH - 28, 71, String(Save.cores), {
      fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#b9a4ff',
    }).setOrigin(1, 0.5).setStroke(CSS.void, 5);
    if (this.textures.exists('hud-resources')) this.coresIcon = this.add.image(GAME_WIDTH - 28 - this.coresText.width - 20, 71, 'hud-resources', RES_FRAME.cores).setDisplaySize(32, 32);

    // 音效开关（左上）
    const sfx = this.add.text(28, 52, `音效 ${Sound.on ? '开' : '关'}`, { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim })
      .setOrigin(0, 0.5).setPadding(10).setInteractive({ useHandCursor: true });
    sfx.on('pointerup', () => { Sound.on = !Sound.on; sfx.setText(`音效 ${Sound.on ? '开' : '关'}`); Sound.play('pick'); });
    // 设置（ES-SET-01）：特效强度 / 震动 / 伤害数字
    const st = this.add.text(sfx.x + sfx.width + 12, 52, '设置', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim })
      .setOrigin(0, 0.5).setPadding(10).setInteractive({ useHandCursor: true });
    st.on('pointerup', () => { Sound.play('pick'); this.openSettings(); });
    // 图鉴 / 研究（ES-CODEX-01 / ES-LAB-01）、天赋（ES-TALENT-01）
    const cb = this.add.text(st.x + st.width + 12, 52, '图鉴', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim })
      .setOrigin(0, 0.5).setPadding(10).setInteractive({ useHandCursor: true });
    cb.on('pointerup', () => { Sound.play('pick'); this.scene.start('Codex'); });
    const tb = this.add.text(cb.x + cb.width + 12, 52, '天赋', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim })
      .setOrigin(0, 0.5).setPadding(10).setInteractive({ useHandCursor: true });
    tb.on('pointerup', () => { Sound.play('pick'); this.scene.start('Talent'); });
    // 元素研修（D16）：花金币强化元素基础伤害
    const sb = this.add.text(tb.x + tb.width + 12, 52, '研修', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim })
      .setOrigin(0, 0.5).setPadding(10).setInteractive({ useHandCursor: true });
    sb.on('pointerup', () => { Sound.play('pick'); this.scene.start('Study'); });
    // 灾变（ES-DIFF-01）：第 1 关通关后开放，勾选负面条件换主线金币加成；放第二行左边（顶栏右边是金币，放不下）
    if (calamityOpen(Save)) {
      this.calBtn = this.add.text(28, 118, '', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim })
        .setOrigin(0, 0.5).setPadding(10).setInteractive({ useHandCursor: true });
      this.calBtn.on('pointerup', () => { Sound.play('pick'); this.openCalamity(); });
      this.calLabel();
    }
    // 每日挑战（ES-MODE-01）：同样第 1 关通关后开放，放灾变下面（右边是标题）
    if (Daily.open(Save)) {
      const r = Daily.record(Save, Daily.key(Energy.now()));
      this.dailyBtn = this.add.text(28, 163, r.cleared ? '每日 ✓' : '每日挑战', { fontFamily: FONT, fontSize: '24px', color: r.cleared ? CSS.uiDim : CSS.gold })
        .setOrigin(0, 0.5).setPadding(10).setInteractive({ useHandCursor: true });
      this.dailyBtn.on('pointerup', () => { Sound.play('pick'); this.openDaily(); });
    }

    this.makeMainRow(cx, 236);
    this.makeCharRow(cx, 304); // 角色（ES-CHAR-01）
    let top = 344;
    const snap = Save.run;
    if (snap) {
      this.makeContinue(cx, top + 56, snap);
      top += 128;
    }
    // 标题靠左，右边放独立无尽入口（T-012），两者不重叠
    const pick = this.add.text(cx - CARD_W / 2 + 8, top + 16, '选 择 关 卡', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5);
    // 主线元素能量（T-013）：放在「选择关卡」右边，数值 + 下一点倒计时（满了不显示），每秒刷新
    if (ENERGY.enabled) {
      this.energyText = this.add.text(pick.x + pick.width + 24, top + 17, '', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#8fe6ff' }).setOrigin(0, 0.5);
      const tick = () => { const v = Energy.value; const t = Energy.nextIn(); this.energyText.setText(`能量 ${v}/${ENERGY.max}${t > 0 ? ` · ${mmss(t)}` : ''}`); this.energyText.setScale(Math.min(1, (435 - this.energyText.x) / this.energyText.width)); };
      tick();
      this.time.addEvent({ delay: 1000, loop: true, callback: tick });
      this.noteRevisit();
    }
    this.makeSoloEntry(cx + CARD_W / 2, top + 16);
    this.listTop = top + 46;
    this.cards = [];
    if (!snap) {
      const trim = this.add.graphics().lineStyle(1.5,0xe5c188,.62);
      trim.lineBetween(144,1192,320,1192).lineBetween(400,1192,576,1192);
      for (const x of [334,360,386]) this.add.rectangle(x,1192,x===360?14:6,x===360?14:6,0xefcd91).setAngle(45);
    }
    const unlocked = Save.unlocked;
    this.maxPage = Math.floor((unlocked - 1) / PER_PAGE);
    this.page = Math.min(this.maxPage, Math.floor((Math.min(Save.data.lastStage || 1, unlocked) - 1) / PER_PAGE));
    this.drawPage();
    this.picked = false;
    // 结算页「再来一局 / 下一关」能量不够时回到这里弹说明（T-013）
    if (data && data.energyShort) this.showEnergyShort(data.energyShort);
    if (!this.registry.get('storm-entered') && !data?.energyShort) {
      this.registry.set('storm-entered',true);
      showStormTitle(this);
    }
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
    const cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2;
    const layer = (this.energyDialog = this.add.container(0, 0).setDepth(100));
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.82).setOrigin(0, 0).setInteractive();
    const box = this.add.rectangle(cx, cy, 620, 480, HEX.uiPanel, 1).setStrokeStyle(2, 0x4f8fb0, 1);
    const t1 = this.add.text(cx, cy - 184, '元素能量不足', { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: '#8fe6ff' }).setOrigin(0.5);
    const t2 = this.add.text(cx, cy - 98, '', { fontFamily: FONT, fontSize: '24px', color: CSS.uiText, align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    layer.add([dim, box, t1, t2]);
    let done = false;
    const once = (fn) => () => { if (done) return; done = true; fn(); };
    const mk = (x, y, w, label, color, fn) => {
      const b = this.add.container(x, y);
      const bg = this.add.rectangle(0, 0, w, 84, HEX.uiPanel2, 1).setStrokeStyle(2, color, 1);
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
    const go = this.energyGoBtn = mk(cx, cy + 14, 420, `继续挑战第 ${n} 关`, HEX.gold, once(() => { s.resumed = (s.resumed || 0) + 1; Save.markDirty(); close(); this.startStage(n); }));
    go.setVisible(false).disableInteractive();
    const solo = this.soloOpen();
    this.energyCancelBtn = mk(solo ? cx + 145 : cx, cy + 140, 260, '取消', 0xc9d4ee, once(() => { s.cancel = (s.cancel || 0) + 1; Save.markDirty(); close(); }));
    this.energyEndlessBtn = solo ? mk(cx - 145, cy + 140, 260, '免费挑战无尽', HEX.uiAccent, once(() => { s.toEndless = (s.toEndless || 0) + 1; Save.markDirty(); close(); this.startSolo(); })) : null;
    refresh();
  }

  // 当前主武器（点击更换）；有新解锁但还没看过的主武器时显示"新"
  makeMainRow(x, y) {
    const id = equippedMain(Save);
    const def = WEAPONS[id];
    const m = mainDef(id);
    const el = ELEMENTS[m.el] || MAIN_ELEMENTS[m.el];
    const color = el.color;
    const c = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, CARD_W, 74, HEX.uiPanel, 0.95).setStrokeStyle(2, color, 0.8);
    const t1 = this.add.text(-CARD_W / 2 + 24, 0, '起始元素', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim }).setOrigin(0, 0.5);
    const t2 = this.add.text(-CARD_W / 2 + 136, 0, `${el.name} · ${def.name}`, {
      fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: cssOf(color),
    }).setOrigin(0, 0.5).setPadding(10).setShadow(0, 0, cssOf(color), 8, false, true);
    const total = MAIN_WEAPONS.length;
    const open = MAIN_WEAPONS.filter((m) => isMainUnlocked(m, Save)).length;
    const t3 = this.add.text(CARD_W / 2 - 24, 0, `更换 (${open}/${total}) ›`, { fontFamily: FONT, fontSize: '24px', color: CSS.uiAccent }).setOrigin(1, 0.5);
    c.add([bg, t1, t2, t3]).setSize(CARD_W, 74).setInteractive({ useHandCursor: true });
    this.tapper(c, () => { if (!this.picked) { this.picked = true; this.scene.start('WeaponSelect'); } });
  }

  // 当前角色（点击更换，ES-CHAR-01）
  // 角色（左半）+ 专精预选（右半，D16）
  makeCharRow(x, y) {
    const id = equippedChar(Save);
    const ch = CHARACTERS[id];
    const W = CARD_W / 2 - 6;
    const c = this.add.container(x - CARD_W / 4 - 3, y);
    const bg = this.add.rectangle(0, 0, W, 54, HEX.uiPanel, 0.95).setStrokeStyle(2, ch.color, 0.7);
    const t1 = this.add.text(-W / 2 + 18, 0, '角色', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0, 0.5);
    const t2 = this.add.text(-W / 2 + 80, 0, ch.name, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: cssOf(ch.color) }).setOrigin(0, 0.5);
    const open = CHARACTER_IDS.filter((k) => isCharUnlocked(k, Save)).length;
    const t3 = this.add.text(W / 2 - 16, 0, `${open}/${CHARACTER_IDS.length} ›`, { fontFamily: FONT, fontSize: '22px', color: CSS.uiAccent }).setOrigin(1, 0.5);
    c.add([bg, t1, t2, t3]).setSize(W, 54).setInteractive({ useHandCursor: true });
    this.tapper(c, () => { if (!this.picked) { this.picked = true; this.scene.start('CharacterSelect'); } });
    // 专精预选（D16）：只决定局内选卡页排序，空着也能开局
    const pref = specDef(Save.data.specPref);
    const s2 = this.add.container(x + CARD_W / 4 + 3, y);
    const bg2 = this.add.rectangle(0, 0, W, 54, HEX.uiPanel, 0.95).setStrokeStyle(2, pref ? HEX.uiAccent : HEX.uiBorder, 0.7);
    const u1 = this.add.text(-W / 2 + 18, 0, '专精', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0, 0.5);
    const u2 = this.add.text(-W / 2 + 80, 0, pref ? pref.name : '未预选', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: pref ? CSS.uiAccent : CSS.uiDim }).setOrigin(0, 0.5);
    const u3 = this.add.text(W / 2 - 16, 0, '›', { fontFamily: FONT, fontSize: '22px', color: CSS.uiAccent }).setOrigin(1, 0.5);
    s2.add([bg2, u1, u2, u3]).setSize(W, 54).setInteractive({ useHandCursor: true });
    this.tapper(s2, () => { if (!this.picked) { this.picked = true; this.scene.start('SpecPref'); } });
  }

  makeContinue(x, y, snap) {
    const st = stageAt(snap.stage);
    const c = this.add.container(x, y);
    const glow = this.add.image(0, 0, 'glow').setTint(HEX.gold).setBlendMode(ADD).setScale(5, 1.3).setAlpha(0.22);
    const bg = this.add.rectangle(0, 0, CARD_W, 110, HEX.uiPanel2, 1).setStrokeStyle(3, HEX.gold, 1);
    const t1 = this.add.text(-CARD_W / 2 + 32, -22, '继续上一局', {
      fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: CSS.gold,
    }).setOrigin(0, 0.5).setPadding(12).setShadow(0, 0, CSS.gold, 10, false, true);
    const where = snap.run.endlessMode === 'solo' ? '无尽挑战' : `第 ${st.n} 关 ${st.title}${snap.run.endless ? ' · 无尽' : ''}`;
    const t2 = this.add.text(-CARD_W / 2 + 32, 26, `${where} · ${formatTime(snap.run.time)} · Lv${snap.run.level}`, {
      fontFamily: FONT, fontSize: '24px', color: CSS.uiText,
    }).setOrigin(0, 0.5);
    const arrow = this.add.text(CARD_W / 2 - 36, 0, '▶', { fontFamily: FONT, fontSize: '40px', color: CSS.gold }).setOrigin(0.5);
    c.add([glow, bg, t1, t2, arrow]).setSize(CARD_W, 110).setInteractive({ useHandCursor: true });
    this.tweens.add({ targets: glow, alpha: 0.36, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tapper(c, () => this.continueRun());
  }

  drawPage() {
    for (const c of this.cards) c.destroy();
    this.cards = [];
    const cx = GAME_WIDTH / 2;
    const unlocked = Save.unlocked;
    for (let k = 0; k < PER_PAGE; k++) {
      const n = this.page * PER_PAGE + k + 1;
      const y = this.listTop + k * (CARD_H + GAP) + CARD_H / 2;
      const card = this.makeStageCard(cx, y, stageAt(n), n <= unlocked, k);
      this.cards.push(card);
    }
    // 翻页（通关第 5 关后出现第二页）
    if (this.maxPage > 0) {
      const y = this.listTop + PER_PAGE * (CARD_H + GAP) + 30;
      const pageText = this.add.text(cx, y, `${this.page + 1} / ${this.maxPage + 1}`, { fontFamily: FONT, fontSize: '26px', color: CSS.uiDim }).setOrigin(0.5);
      this.cards.push(pageText);
      if (this.page > 0) this.cards.push(this.arrowBtn(cx - 150, y, '◀', -1));
      if (this.page < this.maxPage) this.cards.push(this.arrowBtn(cx + 150, y, '▶', 1));
    }
  }

  arrowBtn(x, y, ch, d) {
    const t = this.add.text(x, y, ch, { fontFamily: FONT, fontSize: '40px', color: CSS.uiAccent }).setOrigin(0.5).setPadding(16)
      .setInteractive({ useHandCursor: true });
    t.on('pointerup', () => { this.page += d; this.drawPage(); });
    return t;
  }

  makeStageCard(x, y, st, open, i) {
    const left = -CARD_W / 2;
    const accent = st.accent;
    const c = this.add.container(x, y);
    const best = Save.best(st.n);
    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, 0x091426, 0.99).setStrokeStyle(2, open ? accent : HEX.uiBorder, open ? 0.9 : 0.5);
    const stripe = this.add.rectangle(left + 3, 0, 6, CARD_H - 2, open ? accent : HEX.uiBorder, 1);
    const vista = landscape(this,(st.n-1)%7).setAlpha(open ? 1 : .66);
    const plate = this.add.rectangle(left+32,-36,48,40,0x091426,.88).setStrokeStyle(1,accent,.7);
    const num = this.add.text(left + 32, -36, String(st.n).padStart(2,'0'), {
      fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: open ? cssOf(accent) : CSS.uiDim,
    }).setOrigin(0.5).setPadding(16);
    if (open) num.setShadow(0, 0, cssOf(accent), 12, false, true);
    const title = this.add.text(left + 187, open ? -38 : -18, st.title, {
      fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: open ? CSS.uiText : CSS.uiDim,
    }).setOrigin(0, 0.5);
    const parts = [bg, vista, stripe, plate, num, title];
    if (!open) title.setColor('#e2e6f5');
    if (open) {
      parts.push(this.add.text(left + 187, 2, `元素环境：${biasText(st.elementBias, this.names)}`, {
        fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: cssOf(accent),
      }).setOrigin(0, 0.5));
      const foes = st.enemies.map((id) => ENEMIES[id]?.name).filter(Boolean).join('、');
      parts.push(this.add.text(left + 187, 36, `出没：${foes}　关底：${ENEMIES[st.bosses[st.bosses.length - 1].id].name}`, {
        fontFamily: FONT, fontSize: '20px', color: '#bbc8dd',
      }).setOrigin(0, 0.5));
      const tag = best && best.cleared ? starText(best.stars || 1) : best ? `最好 ${formatTime(best.time)}` : ''; // 3 星评价（ES-STAR-01）
      let right = CARD_W / 2 - 20;
      if (tag) {
        const tt = this.add.text(right, -38, tag, {
          fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: best.cleared ? CSS.gold : CSS.uiDim,
        }).setOrigin(1, 0.5);
        parts.push(tt);
        right -= tt.width + 16;
      }
      // 主线能量（T-013）：这次开战扣多少，放在标题行星级左边（不和元素环境那行抢位置）
      if (ENERGY.enabled) {
        const cost = Energy.costFor(st.n);
        const enough = cost <= Energy.value;
        const label = cost > 0 ? `能量 ${cost}` : st.n === 1 && !(Save.best(1) && Save.best(1).cleared) ? '免费重试' : '首战免费';
        parts.push(this.add.text(right, -38, label, { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: cost > 0 ? (enough ? '#8fe6ff' : '#ff9a8a') : '#9fe8a8' }).setOrigin(1, 0.5));
        c.energyCost = cost; // 测试读取
      }
    } else {
      parts.push(this.add.text(left + 187, 20, `通关第 ${st.n - 1} 关解锁`, { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0, 0.5));
      parts.push(this.add.graphics().setPosition(288,0)
        .lineStyle(3,0xb3bfd9).beginPath().arc(0,-3,8,Math.PI,2*Math.PI).strokePath()
        .fillStyle(0xb3bfd9).fillRoundedRect(-12,-4,24,18,4)
        .fillStyle(0x091426).fillCircle(0,3,3).fillRect(-1,3,2,6));
    }
    const limit = (text, width) => {
      if (text.width > width) text.setScale(width/text.width);
    };
    for (const obj of parts) {
      if (obj.type !== 'Text' || obj.originX !== 0) continue;
      const end = obj === title ? Math.min(310,...parts.filter(t=>t.type==='Text' && t.originX===1).map(t=>t.x-t.width-12)) : 315;
      limit(obj,end-obj.x);
    }
    c.add(parts).setSize(CARD_W, CARD_H);
    if (open) {
      c.setInteractive({ useHandCursor: true });
      this.tapper(c, () => this.startStage(st.n), bg, accent);
    }
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: open ? 1 : 0.92, duration: 240, delay: 60 + i * 60 });
    return c;
  }

  tapper(c, fn, bg, color) {
    let armed = false;
    c.on('pointerdown', () => { armed = true; c.setScale(0.98); if (bg) bg.setStrokeStyle(3, color, 1); });
    c.on('pointerout', () => { armed = false; c.setScale(1); if (bg) bg.setStrokeStyle(2, color, 0.9); });
    c.on('pointerup', () => {
      c.setScale(1);
      if (armed) fn();
      armed = false;
    });
  }

  continueRun() {
    const snap = Save.run;
    if (!snap || this.picked) return;
    Sound.play('pick');
    this.picked = true;
    this.scene.start('Game', { resume: snap });
  }

  // 独立无尽入口（D18 / T-012）：第 1 关首通后永久开放（旧档按已通关直接开放），不耗体力；没开放时灰字说明条件
  soloOpen() {
    return !!(Save.best(1) && Save.best(1).cleared);
  }

  makeSoloEntry(right, y) {
    const open = this.soloOpen();
    const best = Save.data.soloBest || 0;
    const label = open ? `无尽挑战${best ? `（最佳 ${formatTime(best)}）` : ''} ›` : '无尽挑战 · 通关第 1 关开放';
    const t = this.add.text(right, y, label, { fontFamily: FONT, fontSize: open ? '21px' : '19px', fontStyle: open ? 'bold' : 'normal', color: open ? CSS.uiAccent : CSS.uiDim, padding: { x: 8, y: 10 } })
      .setOrigin(1, 0.5);
    if (open) t.setInteractive({ useHandCursor: true }).on('pointerup', () => this.startSolo());
    if (t.width > 248) t.setScale(248/t.width);
    this.soloEntry = { open, text: label }; // 测试脚本读取
  }

  // 开独立无尽：用装备的起始元素和角色，从第一关基础倍率、Lv1 开始；有进行中的一局时先确认放弃
  startSolo(force = false) {
    if (this.picked || !this.soloOpen()) return false;
    if (Save.run && !force) {
      this.confirm('开始无尽挑战会放弃进行中的一局，确定吗？', () => { Save.setRun(null, true); this.startSolo(true); });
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
      this.confirm(`开始新的一局会放弃进行中的一局（第 ${Save.run.stage} 关），确定吗？`, () => {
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

  // 设置面板（功能占位，外观交给 Codex）
  openSettings() {
    if (this.settingsLayer) return;
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const layer = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.85).setOrigin(0, 0).setInteractive();
    const box = this.add.rectangle(cx, cy, 680, 330, HEX.uiPanel, 1).setStrokeStyle(2, HEX.uiBorder, 1);
    const title = this.add.text(cx, cy - 115, '设置', { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5);
    layer.add([dim, box, title]);
    this.settingsRow = drawSettingsRow(this, cx, cy - 20, 620);
    for (const c of Object.values(this.settingsRow)) layer.add(c);
    const close = this.add.text(cx, cy + 95, '关闭', { fontFamily: FONT, fontSize: '30px', color: CSS.uiText }).setOrigin(0.5).setPadding(14)
      .setInteractive({ useHandCursor: true });
    close.on('pointerup', () => this.closeSettings());
    layer.add(close);
    this.settingsLayer = layer;
  }

  calLabel() {
    if (!this.calBtn) return;
    const c = calamityOf(Save.data.calamity);
    this.calBtn.setText(c.pts ? `灾变 ${c.pts}` : '灾变').setColor(c.pts ? '#ff9a6b' : CSS.uiDim);
  }

  // 灾变勾选面板（ES-DIFF-01）：点条目切换，存进 Save.data.calamity，下一局主线开局时生效
  openCalamity() {
    if (this.settingsLayer) return;
    const cx = GAME_WIDTH / 2;
    const rowH = 92;
    const h = 250 + CALAMITIES.length * rowH;
    const cy = GAME_HEIGHT / 2;
    const top = cy - h / 2;
    const layer = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.85).setOrigin(0, 0).setInteractive();
    const box = this.add.rectangle(cx, cy, 680, h, HEX.uiPanel, 1).setStrokeStyle(2, HEX.uiBorder, 1);
    const title = this.add.text(cx, top + 48, '灾 变', { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: '#ff9a6b' }).setOrigin(0.5);
    const sum = this.add.text(cx, top + 96, '', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim, align: 'center' }).setOrigin(0.5);
    layer.add([dim, box, title, sum]);
    const sel = new Set(calamityOf(Save.data.calamity).ids);
    const rows = CALAMITIES.map((c, i) => {
      const y = top + 160 + i * rowH;
      const bg = this.add.rectangle(cx, y, 620, rowH - 12, HEX.uiPanel2, 1).setStrokeStyle(2, HEX.uiBorder, 1).setInteractive({ useHandCursor: true });
      const name = this.add.text(cx - 290, y - 14, '', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5);
      const desc = this.add.text(cx - 290, y + 20, c.desc, { fontFamily: FONT, fontSize: '20px', color: CSS.uiDim }).setOrigin(0, 0.5);
      const pts = this.add.text(cx + 290, y, `+${c.pts} 点`, { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#ff9a6b' }).setOrigin(1, 0.5);
      bg.on('pointerup', () => {
        if (sel.has(c.id)) sel.delete(c.id); else sel.add(c.id);
        Save.data.calamity = CALAMITIES.filter((x) => sel.has(x.id)).map((x) => x.id);
        Save.markDirty();
        Sound.play('pick');
        draw();
      });
      layer.add([bg, name, desc, pts]);
      return { c, bg, name };
    });
    const draw = () => {
      for (const r of rows) {
        const on = sel.has(r.c.id);
        r.name.setText(`${on ? '☑' : '☐'} ${r.c.name}`).setColor(on ? '#ffd0b8' : CSS.uiText);
        r.bg.setStrokeStyle(2, on ? 0xff9a6b : HEX.uiBorder, 1);
      }
      const cal = calamityOf([...sel]);
      sum.setText(cal.pts ? `难度 ${cal.pts} 点 · 主线结算金币 +${Math.round((cal.goldMul - 1) * 100)}%\n只作用于主线关卡，下一局开局时生效` : '勾选负面条件，主线结算金币按难度点加成\n只作用于主线关卡，下一局开局时生效');
      this.calLabel();
    };
    draw();
    const close = this.add.text(cx, top + h - 50, '关闭', { fontFamily: FONT, fontSize: '30px', color: CSS.uiText }).setOrigin(0.5).setPadding(14)
      .setInteractive({ useHandCursor: true });
    close.on('pointerup', () => this.closeSettings());
    layer.add(close);
    this.settingsLayer = layer;
  }

  // 每日挑战面板（ES-MODE-01）：今天的关卡 / 起始元素 / 灾变 / 规则 / 奖励 / 今日最佳 + 开始
  openDaily() {
    if (this.settingsLayer) return;
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const h = 700;
    const top = cy - h / 2;
    const key = Daily.key(Energy.now());
    const d = Daily.of(key);
    const r = Daily.record(Save, key);
    const st = stageAt(d.stage);
    const m = mainDef(d.main);
    const el = m && (MAIN_ELEMENTS[m.el] || ELEMENTS[m.el]);
    const cal = calamityOf(d.calamity);
    const layer = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.85).setOrigin(0, 0).setInteractive();
    const box = this.add.rectangle(cx, cy, 680, h, HEX.uiPanel, 1).setStrokeStyle(2, HEX.uiBorder, 1);
    const [, mo, da] = key.split('-').map(Number);
    const title = this.add.text(cx, top + 50, `每日挑战 · ${mo}月${da}日`, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    layer.add([dim, box, title]);
    const rows = [
      ['关卡', `第 ${d.stage} 关 · ${st.title}`],
      ['起始元素', `${el ? el.name : ''} · ${WEAPONS[d.main].name}${m && !isMainUnlocked(m, Save) ? '（未解锁，试玩）' : ''}`],
      ['灾变', `${cal.names.join('、')}（${cal.pts} 点）`],
      ['奖励', r.claimed ? '今日已领' : `当天第一次通关 +${DAILY.reward} 金币`],
      ['今日最佳', r.best ? `${formatTime(r.best)}${r.cleared ? ' · 已通关' : ''}` : '还没挑战'],
    ];
    this.dailyRows = rows; // 测试脚本读取
    rows.forEach(([k, v], i) => {
      const y = top + 130 + i * 62;
      layer.add(this.add.text(cx - 290, y, k, { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim }).setOrigin(0, 0.5));
      const vt = this.add.text(cx + 290, y, v, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(1, 0.5);
      if (vt.width > 440) vt.setScale(440 / vt.width);
      layer.add(vt);
    });
    const rule = this.add.text(cx, top + 470, '今天所有人的关卡、起始元素、灾变和随机种子都一样\n不耗能量 · 不能复活 · 不记主线进度', { fontFamily: FONT, fontSize: '21px', color: CSS.uiDim, align: 'center', lineSpacing: 6 }).setOrigin(0.5);
    const go = this.add.text(cx, top + 565, '开始挑战', { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: CSS.gold, backgroundColor: '#2a2416', padding: { x: 36, y: 14 } })
      .setOrigin(0.5).setInteractive({ useHandCursor: true });
    go.on('pointerup', () => { this.closeSettings(); this.startDaily(); });
    const close = this.add.text(cx, top + h - 45, '关闭', { fontFamily: FONT, fontSize: '28px', color: CSS.uiText }).setOrigin(0.5).setPadding(12)
      .setInteractive({ useHandCursor: true });
    close.on('pointerup', () => this.closeSettings());
    layer.add([rule, go, close]);
    this.settingsLayer = layer;
  }

  // 开每日挑战：有进行中的一局时先确认放弃；配置全按今天的日期键（GameScene 里用 Daily.of 展开）
  startDaily(force = false) {
    if (this.picked || !Daily.open(Save)) return false;
    if (Save.run && !force) {
      this.confirm('开始每日挑战会放弃进行中的一局，确定吗？', () => { Save.setRun(null, true); this.startDaily(true); });
      return false;
    }
    if (force && Save.run) Save.setRun(null, true);
    const d = Daily.of(Daily.key(Energy.now()));
    this.picked = true;
    Sound.play('pick');
    this.scene.start('Game', { stage: d.stage, main: d.main, daily: d.key });
    return true;
  }

  closeSettings() {
    if (!this.settingsLayer) return;
    this.settingsLayer.destroy();
    this.settingsLayer = null;
    this.settingsRow = null;
  }

  confirm(text, onYes) {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const layer = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.8).setOrigin(0, 0).setInteractive();
    const box = this.add.rectangle(cx, cy, 600, 320, HEX.uiPanel, 1).setStrokeStyle(2, HEX.uiBorder, 1);
    const t = this.add.text(cx, cy - 60, text, {
      fontFamily: FONT, fontSize: '28px', color: CSS.uiText, align: 'center', wordWrap: { width: 520, useAdvancedWrap: true },
    }).setOrigin(0.5);
    const mk = (x, label, color, fn) => {
      const b = this.add.container(x, cy + 80);
      const bg = this.add.rectangle(0, 0, 220, 80, HEX.uiPanel2, 1).setStrokeStyle(2, color, 1);
      const l = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: cssOf(color) }).setOrigin(0.5);
      b.add([bg, l]).setSize(220, 80).setInteractive({ useHandCursor: true });
      b.on('pointerup', fn);
      return b;
    };
    const yes = mk(cx - 130, '确定', HEX.hp, () => { layer.destroy(); onYes(); });
    const no = mk(cx + 130, '取消', HEX.uiAccent, () => layer.destroy());
    layer.add([dim, box, t, yes, no]);
  }
}
