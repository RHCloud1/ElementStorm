// HUD：暗角、经验条、等级、计时、击杀数、玩家脚下血条。只读取 GameScene 的状态，不修改。
import { GAME_WIDTH, GAME_HEIGHT, FONT, levelColor, DEBUG_PANEL, SPEC_COLOR, ACTIVE_COLOR } from '../config/game.js';
import { SkillBar, BAR_LAYOUT } from './SkillBar.js';
import { Sound } from '../systems/sound.js';
import { biasText } from '../config/stages.js';
import { HEX, CSS } from '../config/palette.js';
import { formatTime } from '../core/math.js';
import { ENEMIES } from '../config/enemies.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { Save } from '../systems/save.js';
import { BUILDUP_ELEMENTS } from '../systems/buildup.js';
import { BUILDUP, METAL } from '../config/elements.js';

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

// 融合 / 合成技能的两个元素字：主体元素 + 材料元素（合成技能取组合的两个元素）
function elName(k) {
  return (ELEMENTS[k] || MAIN_ELEMENTS[k] || { name: '' }).name;
}
function fusedChars(inst) {
  if (inst.fused) return elName(inst.def.element || inst.def.mainElement) + elName(inst.fused);
  if (inst.fusion && inst.fusion.els) return inst.fusion.els.map(elName).join('');
  return inst.def.icon;
}

// "土属性 · 抗 电 毒 · 弱 水"
function elementLine(def) {
  const parts = [];
  const el = (k) => ELEMENTS[k] || MAIN_ELEMENTS[k]; // 光 / 暗也要显示中文名（虚空之眼：抗暗、弱光）
  if (def.element && el(def.element)) parts.push(`${el(def.element).name}属性`);
  const m = def.elementMul || {};
  const name = (k) => (el(k) ? el(k).name : k);
  const res = Object.keys(m).filter((k) => m[k] < 1).map(name);
  const weak = Object.keys(m).filter((k) => m[k] > 1).map(name);
  if (res.length) parts.push(`抗 ${res.join(' ')}`);
  if (weak.length) parts.push(`弱 ${weak.join(' ')}`);
  return parts.join(' · ');
}

const XP_BAR_H = 10;
const MAX_SKILL_ICONS = 10;
const CLEAR_R = 60;          // 一键清场按钮半径
const CLEAR_HIT = CLEAR_R + 10; // T-029：清场热区（按下、松开、摇杆排除共用这一个圆）
const CLEAR_X = GAME_WIDTH - 96;
const CLEAR_Y = GAME_HEIGHT - 200;
const SKILL_R = 22;
const ACT_R = 52;            // 主动专精按钮（ES-ACT-01），在清场按钮上面
const ACT_HIT = ACT_R + 10;
const ACT_X = GAME_WIDTH - 96;
const ACT_Y = GAME_HEIGHT - 200 - 150;
const SKILL_Y = 128;
const OLD_SKILL_ROW = false; // 左上旧技能排（T-019 角标版）：T-024A 换成底栏 SkillBar，代码保留不显示
const PAUSE_X = GAME_WIDTH - 44;   // 暂停按钮（金币下面）
const PAUSE_Y = 172;
const PAUSE_R = 24;
const PAUSE_HIT = PAUSE_R + 12;
const DEBUG_X = GAME_WIDTH - 104;  // 测试技能面板按钮（暂停按钮左边）
const DEBUG_Y = 172;
const HP_BAR_W = 64;
const HP_BAR_H = 7;
const ADD = Phaser.BlendModes.ADD;

/**
 * 关卡开场的怪物特性提示（设计指导 §4："升级前显示一次'水蛭常湿，适合导电'"）：从怪物配置自动生成，最多两条——
 * 一直潮湿 → 适合导电；最明显的弱点（elementMul ≥ 1.3）→ 怕某元素。
 * @module M07
 * @feature ES-REACT-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 config/enemies.js（alwaysWet / elementMul），不写死名字；没有可说的就空着
 * @depends M05/ENEMIES
 * @verify tools/test/check-ledger.mjs（tips）
 * @evidence pending
 * @completed pending
 */
export function stageTips(st, names) {
  const tips = [];
  // 金属怪（ES-ACID-01）：开了金属混入的关卡先提示「怕酸、抗电」
  if (st.n >= METAL.fromStage && METAL.share > 0) tips.push(`${ENEMIES[METAL.unit].name}${ENEMIES[METAL.unit].tip}`);
  for (const id of st.enemies) {
    const d = ENEMIES[id];
    if (d && d.alwaysWet) tips.push(`${d.name}常湿，适合导电`);
  }
  let best = null;
  for (const id of st.enemies) {
    const d = ENEMIES[id];
    if (!d || !d.elementMul) continue;
    for (const [el, m] of Object.entries(d.elementMul)) if (m >= 1.3 && (!best || m > best.m)) best = { name: d.name, el, m };
  }
  if (best) tips.push(`${best.name}怕${names[best.el] || best.el}（×${best.m}）`);
  return tips.slice(0, 2);
}

export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  create() {
    this.gs = this.scene.get('Game');
    this.time.delayedCall(400, () => this.showWarnings());

    // 暗角：最底层，压暗屏幕四周，把视线集中到中间
    this.add.image(0, 0, 'vignette').setOrigin(0, 0).setDisplaySize(GAME_WIDTH, GAME_HEIGHT);

    // 经验条：细条 + 发光的前端
    this.add.rectangle(0, 0, GAME_WIDTH, XP_BAR_H, HEX.uiPanel, 0.9).setOrigin(0, 0);
    this.xpFill = this.add.rectangle(0, 0, GAME_WIDTH, XP_BAR_H, HEX.xp, 1).setOrigin(0, 0);
    this.xpTip = this.add.image(0, XP_BAR_H / 2, 'glow').setTint(HEX.xp).setBlendMode(ADD)
      .setScale(0.5, 0.25).setAlpha(0.9);

    const label = { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim };
    const value = { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: CSS.uiText };

    this.timeText = this.add.text(GAME_WIDTH / 2, XP_BAR_H + 18, '', {
      fontFamily: FONT, fontSize: '44px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0.5, 0).setStroke(CSS.void, 6);

    this.add.text(24, XP_BAR_H + 18, '击杀', label);
    this.killText = this.add.text(24, XP_BAR_H + 44, '', value).setStroke(CSS.void, 5);
    // 元素共鸣阶数（ES-RES-01，功能占位，外观交给 Codex）
    this.resSig = null;
    // 图鉴新发现提示（ES-CODEX-01，功能占位）
    // 角色资源（ES-CHAR-01，功能占位）
    // 性能面板（ES-PERF-03，只在测试版、暂停菜单里打开）
    this.perfText = this.add.text(16, GAME_HEIGHT - 16, '', { fontFamily: FONT, fontSize: '17px', color: '#9fe8a8' }).setOrigin(0, 1).setStroke(CSS.void, 4).setVisible(false);
    this.perfT = 0;
    this.charText = this.add.text(24, SKILL_Y + (OLD_SKILL_ROW ? 60 : 16), '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffe48a' }).setStroke(CSS.void, 4);
    this.discoverText = this.add.text(GAME_WIDTH / 2, 290, '', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#d4b8ff' })
      .setOrigin(0.5, 0).setStroke(CSS.void, 5).setAlpha(0);
    this.discoverQueue = [];
    this.discoverT = 0;
    this.resText = this.add.text(24, SKILL_Y + (OLD_SKILL_ROW ? 34 : -10), '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#d4b8ff' }).setStroke(CSS.void, 4);

    this.add.text(GAME_WIDTH - 24, XP_BAR_H + 18, '等级', label).setOrigin(1, 0);
    // 发光文字需要 padding（否则模糊阴影被裁成方块），x 相应右移
    this.levelText = this.add.text(GAME_WIDTH - 24 + 16, XP_BAR_H + 44 - 16, '', { ...value, color: CSS.uiAccent })
      .setOrigin(1, 0).setPadding(16).setShadow(0, 0, CSS.uiAccent, 10, false, true);

    // 玩家脚下血条
    this.hpBg = this.add.rectangle(0, 0, HP_BAR_W + 4, HP_BAR_H + 4, HEX.void, 0.85).setOrigin(0.5);
    this.hpBack = this.add.rectangle(0, 0, HP_BAR_W, HP_BAR_H, HEX.hpBack, 1).setOrigin(0, 0.5);
    this.hpFill = this.add.rectangle(0, 0, HP_BAR_W, HP_BAR_H, HEX.hp, 1).setOrigin(0, 0.5);

    // 受伤时屏幕边缘泛红
    this.hurt = this.add.image(0, 0, 'vignette').setOrigin(0, 0).setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setTint(HEX.hp).setBlendMode(ADD).setAlpha(0);
    this.lastHp = null;

    // Boss 血条（屏幕上方，名字 + 长条）与"BOSS 来袭"预告
    const bw = GAME_WIDTH - 120;
    this.bossName = this.add.text(GAME_WIDTH / 2, 174, '', {
      fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.eyeEmber,
    }).setOrigin(0.5).setPadding(12).setShadow(0, 0, CSS.eyeEmber, 10, false, true).setVisible(false);
    this.bossBg = this.add.rectangle(GAME_WIDTH / 2, 210, bw + 6, 20, HEX.void, 0.9).setStrokeStyle(2, HEX.eyeEmber, 0.8).setVisible(false);
    this.bossFill = this.add.rectangle(60, 210, bw, 14, HEX.hp, 1).setOrigin(0, 0.5).setVisible(false);
    this.bossW = bw;
    // 元素属性 / 抗性 / 弱点（用户：不同元素的 Boss）
    this.bossInfo = this.add.text(GAME_WIDTH / 2, 246, '', {
      fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0.5).setPadding(8).setStroke(CSS.void, 5).setVisible(false);
    this.warnSub = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.32 + 70, '', {
      fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0.5).setPadding(10).setStroke(CSS.void, 6).setVisible(false);
    // Boss 冻结条（韧性：冻结效果先累计，满了才冻结）
    this.bossFrost = this.add.rectangle(60, 224, bw, 5, HEX.ice, 1).setOrigin(0, 0.5).setVisible(false);
    // Boss 的元素累积条（属性行下面一排小条，只显示正在累积的元素；满了触发 毒发 / 易碎 / 爆燃 / 浸透 / 失衡 / 破甲）
    this.buGfx = this.add.graphics();
    this.buLabels = BUILDUP_ELEMENTS.map(() => this.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '18px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(1, 0.5).setStroke(CSS.void, 4).setVisible(false));
    // 技能栏：击杀/时间下面一排小圆图标，底色 = 等级色（白 绿 蓝 紫 橙，融合红色），右下角小字等级
    this.skillIcons = [];
    for (let i = 0; i < (OLD_SKILL_ROW ? MAX_SKILL_ICONS : 0); i++) {
      const x = 24 + SKILL_R + i * (SKILL_R * 2 + 8);
      const ring = this.add.circle(x, SKILL_Y, SKILL_R, HEX.void, 1).setVisible(false);
      const icon = this.add.text(x, SKILL_Y, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: CSS.void }).setOrigin(0.5).setVisible(false);
      const lv = this.add.text(x + SKILL_R - 2, SKILL_Y + SKILL_R - 2, '', {
        fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color: CSS.uiText,
      }).setOrigin(0.5).setStroke(CSS.void, 4).setVisible(false);
      this.skillIcons.push({ ring, icon, lv });
    }
    this.skillSig = '';
    // 战斗底栏（T-024A）：主线四格 / 无尽八格，模式变化时清场 / 主动按钮一起挪位
    this.skillBar = new SkillBar(this);
    this.barMode = null;

    // 金币（右上，技能栏同一行）
    this.goldText = this.add.text(GAME_WIDTH - 24, SKILL_Y, '', {
      fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.gold,
    }).setOrigin(1, 0.5).setStroke(CSS.void, 5);
    this.goldIcon = this.add.image(0, SKILL_Y, 'coin').setScale(0.95);
    this.shownGold = -1;

    // 一键清场按钮（右下）：花金币清掉屏幕内的怪；冷却中显示秒数，金币不够变灰
    const cb = this.add.container(CLEAR_X, CLEAR_Y);
    this.clearGlow = this.add.image(0, 0, 'glow').setTint(HEX.gold).setBlendMode(ADD).setScale((CLEAR_R * 2.6) / 128).setAlpha(0.25);
    this.clearBg = this.add.circle(0, 0, CLEAR_R, HEX.uiPanel2, 0.92).setStrokeStyle(3, HEX.gold, 1);
    this.clearLabel = this.add.text(0, -14, '清场', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    this.clearCostText = this.add.text(8, 20, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0.5);
    this.clearCoin = this.add.image(-22, 20, 'coin').setScale(0.6);
    this.clearCdText = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: CSS.uiText })
      .setOrigin(0.5).setStroke(CSS.void, 6).setVisible(false);
    const cface = this.add.container(0, 0, [this.clearGlow, this.clearBg, this.clearLabel, this.clearCoin, this.clearCostText, this.clearCdText]);
    cb.add(cface);
    this.tapButtons = [];
    // T-029：只有同一根手指在清场圈内按下、没取消、在圈内松开才扣钱（以前只看松开，拖摇杆滑过来也会成交）
    this.bindTap(cb, CLEAR_HIT, () => {
      const gs = this.gs;
      if (gs && gs.clearScreen && this.gameRunning()) gs.clearScreen();
    }, cface);
    this.clearBtn = cb;
    this.makeActiveButton();
    this.warnText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.32, 'BOSS 来袭', {
      fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: CSS.hp,
    }).setOrigin(0.5).setPadding(30).setShadow(0, 0, CSS.hp, 24, false, true).setVisible(false);

    // 暂停按钮（右上，金币下面）：继续 / 保存并退出 / 放弃本局
    const pb = this.add.container(PAUSE_X, PAUSE_Y);
    const pbg = this.add.circle(0, 0, PAUSE_R, HEX.uiPanel2, 0.85).setStrokeStyle(2, HEX.uiBorder, 1);
    const bar1 = this.add.rectangle(-6, 0, 6, 20, HEX.uiText, 0.9);
    const bar2 = this.add.rectangle(6, 0, 6, 20, HEX.uiText, 0.9);
    pb.add([pbg, bar1, bar2]);
    this.bindTap(pb, PAUSE_HIT, () => this.openPause());
    this.pauseBtn = pb;
    // 测试用技能面板按钮
    if (DEBUG_PANEL) {
      const db = this.add.container(DEBUG_X, DEBUG_Y);
      const dbg = this.add.circle(0, 0, PAUSE_R, HEX.uiPanel2, 0.85).setStrokeStyle(2, HEX.gold, 0.9);
      const dt = this.add.text(0, 0, '技', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
      db.add([dbg, dt]);
      this.bindTap(db, PAUSE_HIT, () => this.openDebug());
      this.debugBtn = db;
    }
    // 按住按钮时切后台 / 失焦 / 场景切走：资格作废
    const disarmAll = () => this.disarmTaps();
    this.game.events.on('blur', disarmAll);
    this.game.events.on('hidden', disarmAll);
    this.input.on('gameout', disarmAll);
    this.input.on('pointerup', (p) => this.disarmTaps(p));
    this.input.on('pointerupoutside', (p) => this.disarmTaps(p));
    this.events.on('pause', disarmAll);
    this.events.on('sleep', disarmAll);
    this.events.once('shutdown', () => {
      this.game.events.off('blur', disarmAll);
      this.game.events.off('hidden', disarmAll);
    });

    this.makeStageInfo();
  }

  // 关卡名（计时下面一行小字）+ 开局横幅：关卡名、元素环境、本关新怪（用户：部分地图部分元素比较强势）
  makeStageInfo() {
    const st = this.gs && this.gs.stage;
    if (!st) return;
    const names = {};
    for (const k in ELEMENTS) names[k] = ELEMENTS[k].name;
    for (const k in MAIN_ELEMENTS) names[k] = MAIN_ELEMENTS[k].name;
    this.add.text(GAME_WIDTH / 2, XP_BAR_H + 70, `第 ${st.n} 关 · ${st.title}`, {
      fontFamily: FONT, fontSize: '20px', color: CSS.uiDim,
    }).setOrigin(0.5, 0).setStroke(CSS.void, 4);
    if (this.gs.run.time > 3) return; // 继续上一局时不再弹横幅
    const y = GAME_HEIGHT * 0.3;
    const accent = '#' + st.accent.toString(16).padStart(6, '0');
    const banner = this.add.container(0, 0);
    const glow = this.add.image(GAME_WIDTH / 2, y, 'glow').setTint(st.accent).setBlendMode(ADD).setScale(5, 1.6).setAlpha(0.18);
    const t1 = this.add.text(GAME_WIDTH / 2, y - 40, st.solo ? '无尽挑战 · 坚持越久奖励越多' : `第 ${st.n} 关`, { fontFamily: FONT, fontSize: '30px', color: CSS.uiDim }).setOrigin(0.5);
    const t2 = this.add.text(GAME_WIDTH / 2, y + 12, st.title, {
      fontFamily: FONT, fontSize: '58px', fontStyle: 'bold', color: accent,
    }).setOrigin(0.5).setPadding(24).setShadow(0, 0, accent, 18, false, true);
    const t3 = this.add.text(GAME_WIDTH / 2, y + 78, `元素环境：${biasText(st.elementBias, names)}`, {
      fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0.5).setStroke(CSS.void, 5);
    const foes = st.enemies.map((id) => ENEMIES[id]?.name).filter(Boolean).join('、');
    const t4 = this.add.text(GAME_WIDTH / 2, y + 118, `出没：${foes}`, {
      fontFamily: FONT, fontSize: '23px', color: CSS.uiDim,
    }).setOrigin(0.5).setStroke(CSS.void, 4);
    const tips = stageTips(st, names);
    this.stageTips = tips; // 测试脚本读取
    const t5 = this.add.text(GAME_WIDTH / 2, y + 156, tips.join('　'), {
      fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: '#ffd166',
    }).setOrigin(0.5).setStroke(CSS.void, 4);
    banner.add([glow, t1, t2, t3, t4, t5]);
    banner.setAlpha(0);
    this.banner = banner;
    this.tweens.add({ targets: banner, alpha: 1, duration: 400 });
    this.tweens.add({ targets: banner, alpha: 0, duration: 600, delay: 3600, onComplete: () => banner.destroy() });
  }

  drawBossBuildup(boss) {
    const g = this.buGfx;
    g.clear();
    let n = 0;
    if (boss && boss.bu) {
      const W = 78;
      const x0 = GAME_WIDTH / 2 - (3 * (W + 40)) + 20;
      for (let i = 0; i < BUILDUP_ELEMENTS.length; i++) {
        const k = BUILDUP_ELEMENTS[i];
        const v = boss.bu[k] / BUILDUP.max;
        if (!(v > 0.01)) continue;
        const x = x0 + (n % 6) * (W + 40) + 26;
        const y = 276;
        const el = ELEMENTS[k];
        g.fillStyle(0x0a0a14, 0.85).fillRect(x - 1, y - 5, W + 2, 10);
        g.fillStyle(el.color, 1).fillRect(x, y - 4, W * Math.min(1, v), 8);
        const t = this.buLabels[n];
        t.setText(el.name).setColor(el.css).setPosition(x - 6, y).setVisible(true);
        n++;
      }
    }
    for (let i = n; i < this.buLabels.length; i++) this.buLabels[i].setVisible(false);
  }

  openDebug() {
    const gs = this.gs;
    if (!gs || gs.run.over || this.scene.isActive('Debug') || this.scene.isActive('LevelUp') || this.scene.isActive('Pause')) return;
    gs.scene.pause();
    this.scene.launch('Debug');
  }

  // T-029：圆形热区（和 hitButton 摇杆排除同一个圆）；同一指针、同一次按下（downTime）、没被 touchcancel、
  // 中途没滑出、在圈内松开才算一次点击。face 是按下缩小的那层（缩外层会把热区一起缩掉）
  bindTap(btn, r, onTap, face) {
    btn.setSize(r * 2, r * 2).setInteractive({
      hitArea: new Phaser.Geom.Circle(r, r, r), hitAreaCallback: Phaser.Geom.Circle.Contains, useHandCursor: true,
    });
    const tap = { btn, r, face, armed: null };
    btn.tap = tap;
    btn.on('pointerdown', (p) => {
      tap.armed = { id: p.id, at: p.downTime };
      if (face) face.setScale(0.94);
    });
    btn.on('pointerout', (p) => { if (tap.armed && tap.armed.id === p.id) this.disarm(tap); });
    btn.on('pointerup', (p) => {
      const a = tap.armed;
      const ok = !!a && a.id === p.id && a.at === p.downTime && !p.wasCanceled && this.inTap(tap, p.x, p.y);
      this.disarm(tap);
      if (ok) onTap();
    });
    this.tapButtons.push(tap);
    return tap;
  }

  disarm(tap) {
    tap.armed = null;
    if (tap.face) tap.face.setScale(1);
  }

  // p 给了只清这根手指的资格；不给全部作废
  disarmTaps(p) {
    for (const t of this.tapButtons || []) if (t.armed && (!p || t.armed.id === p.id)) this.disarm(t);
  }

  inTap(tap, x, y) {
    const b = tap.btn;
    return b.visible && (x - b.x) ** 2 + (y - b.y) ** 2 <= tap.r * tap.r;
  }

  // 战斗在跑（没暂停、没弹选卡 / 暂停页）
  gameRunning() {
    const gs = this.gs;
    return !!gs && gs.sys.isActive() && !this.scene.isActive('Pause') && !this.scene.isActive('LevelUp');
  }

  openPause() {
    const gs = this.gs;
    if (!gs || gs.run.over || this.scene.isActive('Pause') || this.scene.isActive('LevelUp')) return;
    this.disarmTaps();
    gs.scene.pause();
    this.scene.launch('Pause');
  }

  // 读档兼容提示（run-save.js restore 填的 restoreWarnings）：屏幕上方停留几秒
  showWarnings() {
    const list = this.gs && this.gs.restoreWarnings;
    if (!list || !list.length) return;
    const t = this.add.text(GAME_WIDTH / 2, XP_BAR_H + 110, list.join('\n'), {
      fontFamily: FONT, fontSize: '22px', color: '#ffd166', align: 'center',
      wordWrap: { width: GAME_WIDTH - 60, useAdvancedWrap: true }, backgroundColor: '#000000cc', padding: { x: 16, y: 10 },
    }).setOrigin(0.5, 0);
    this.warningText = t;
    this.tweens.add({ targets: t, alpha: 0, duration: 800, delay: 7000, onComplete: () => t.destroy() });
  }

  showDiscovery(text) {
    this.discoverQueue.push(text);
  }

  update(time, deltaMs) {
    const gs = this.gs;
    // 新发现提示：一条显示 2 秒，排队
    this.discoverT -= deltaMs / 1000;
    if (this.discoverT <= 0 && this.discoverQueue.length) { this.discoverText.setText(this.discoverQueue.shift()).setAlpha(1); this.discoverT = 2; }
    else if (this.discoverT <= 0.4) this.discoverText.setAlpha(Math.max(0, this.discoverT / 0.4));
    if (!gs || !gs.run || !gs.player) return;
    const run = gs.run;
    const p = gs.player;

    const k = Math.min(1, run.xp / run.xpNext);
    this.xpFill.scaleX = k;
    this.xpTip.x = GAME_WIDTH * k;
    this.levelText.setText(String(run.level));
    this.timeText.setText(formatTime(run.time));
    this.killText.setText(String(run.kills));
    if (DEBUG_PANEL && gs.perf) {
      const on = !!Save.data.perfHud;
      if (this.perfText.visible !== on) this.perfText.setVisible(on);
      this.perfT -= deltaMs / 1000;
      if (on && this.perfT <= 0) { this.perfT = 0.5; this.perfText.setText(gs.perf.hudText()); }
    }
    if (gs.character) { const ct = gs.character.hudText(); if (ct !== this.charText.text) this.charText.setText(ct); }
    if (gs.resonance && this.resSig !== gs.resonance.sig) { this.resSig = gs.resonance.sig; this.resText.setText(gs.resonance.tiersText()); }

    this.updateSkills(gs.weapons);
    this.skillBar.update(gs);
    if (this.skillBar.mode !== this.barMode) this.placeControls(this.skillBar.mode);
    this.updateEconomy(run);
    this.updateActive();

    // 镜头紧跟玩家，玩家始终在屏幕中央（读 camera.scrollX 会慢一帧导致血条抖动）
    const sx = GAME_WIDTH / 2;
    const sy = GAME_HEIGHT / 2 + p.radius + 22;
    this.hpBg.setPosition(sx, sy);
    this.hpBack.setPosition(sx - HP_BAR_W / 2, sy);
    this.hpFill.setPosition(sx - HP_BAR_W / 2, sy);
    this.hpFill.scaleX = Math.max(0, p.hp / p.stats.maxHp);

    // Boss
    const bd = gs.bosses;
    const boss = bd && bd.boss;
    const showBoss = !!(boss && !boss.dead);
    this.bossName.setVisible(showBoss);
    this.bossBg.setVisible(showBoss);
    this.bossFill.setVisible(showBoss);
    this.bossInfo.setVisible(showBoss);
    if (showBoss && this.shownBoss !== bd.bossIndex) {
      // 换了 Boss：名字 / 描边 / 属性行用 Boss 的元素色
      this.shownBoss = bd.bossIndex; // 用序号判断（敌人对象是池化复用的）
      const css = cssOf(boss.def.color ?? HEX.eyeEmber);
      this.bossName.setText(bd.bossName).setColor(css).setShadow(0, 0, css, 10, false, true);
      this.bossBg.setStrokeStyle(2, boss.def.color ?? HEX.eyeEmber, 0.8);
      this.bossInfo.setText(elementLine(boss.def));
    }
    if (showBoss) {
      this.bossFill.scaleX = Math.max(0, boss.hp / boss.maxHp);
    }
    this.drawBossBuildup(showBoss ? boss : null);
    const frost = showBoss && boss.frostMax > 0 ? boss.frost / boss.frostMax : 0;
    this.bossFrost.setVisible(frost > 0);
    if (frost > 0) this.bossFrost.scaleX = Math.min(1, frost);
    const warn = bd ? bd.warnT : 0;
    this.warnText.setVisible(warn > 0);
    this.warnSub.setVisible(warn > 0);
    if (warn > 0 && this.warnFor !== bd.nextBossId) {
      // 预告：下一个 Boss 的名字和弱点
      this.warnFor = bd.nextBossId;
      Sound.play('boss');
      const def = ENEMIES[bd.nextBossId];
      this.warnSub.setText(`${def.name} · ${elementLine(def)}`).setColor(cssOf(def.color ?? HEX.eyeEmber));
    }
    if (warn > 0) this.warnText.setAlpha(0.55 + 0.45 * Math.abs(Math.sin(time / 160))).setScale(1 + 0.04 * Math.sin(time / 120));

    if (this.lastHp !== null && p.hp < this.lastHp - 0.5) this.hurt.setAlpha(0.55);
    this.lastHp = p.hp;
    if (this.hurt.alpha > 0) this.hurt.setAlpha(Math.max(0, this.hurt.alpha - (deltaMs / 1000) * 1.8));
  }

  // 底栏模式变化（开局 / 通关续打无尽）：清场、主动按钮挪到 hud-v2 §01 的位置，热区同一份坐标；性能文字放到底板上面
  placeControls(mode) {
    this.barMode = mode;
    const L = BAR_LAYOUT[mode || 'stage'];
    this.clearBtn.setPosition(L.clear.x, L.clear.y);
    this.actBtn.setPosition(L.active.x, L.active.y);
    this.perfText.setY(L.plate.y - 8);
  }

  // 技能栏：只有技能 / 等级 / 融合变化时才重画（旧的左上技能排，OLD_SKILL_ROW 关掉时不画）
  updateSkills(w) {
    if (!w || !OLD_SKILL_ROW) return;
    let sig = '';
    // T-019：专精也进签名（Lv5 → 专精时角标立即变）
    for (const inst of w.owned.values()) sig += `${inst.id}:${inst.level}:${inst.awaken}:${inst.fused || ''}:${inst.fusion ? inst.fusion.name : ''}:${inst.spec ? inst.spec.key : ''},`;
    if (sig === this.skillSig) return;
    this.skillSig = sig;
    const list = [...w.owned.values()];
    this.skillIcons.forEach((o, i) => {
      const inst = list[i];
      const on = !!inst;
      o.ring.setVisible(on);
      o.icon.setVisible(on);
      o.lv.setVisible(on);
      if (!on) return;
      const el = inst.fused ? (ELEMENTS[inst.fused] || MAIN_ELEMENTS[inst.fused]) : inst.def.element ? ELEMENTS[inst.def.element] : MAIN_ELEMENTS[inst.def.mainElement];
      const fused = !!(inst.fused || inst.fusion); // 融合 / 合成出来的技能都算（红色）
      // T-019：普通 Lv5（橙）/ 自动专精（金「精」）/ 主动专精（青「主」）/ 融合（红「融」）/ 起始觉醒（「觉N」）分开标
      const spec = !fused && inst.spec;
      const fill = fused ? levelColor(inst.level, true) : spec ? (spec.active ? ACTIVE_COLOR : SPEC_COLOR) : levelColor(inst.level, false);
      o.ring.setFillStyle(fill, 1).setStrokeStyle(spec ? 3 : 2, el ? el.color : HEX.uiBorder, 1);
      // 图标统一用元素字（用户）：普通技能一个字；融合 / 合成显示两个元素字（如"电冰"）
      o.icon.setText(fused ? fusedChars(inst) : inst.def.icon).setFontSize(fused ? 14 : 20);
      o.lv.setText(fused ? '融' : spec ? (spec.active ? '主' : '精') : inst.awaken ? '觉' + inst.awaken : String(inst.level));
      o.kind = fused ? 'fusion' : spec ? (spec.active ? 'active' : 'spec') : inst.awaken ? 'awaken' : 'lv' + inst.level; // 测试脚本读取
    });
  }

  // 点在 HUD 按钮上（GameScene 的摇杆据此忽略这次按下）
  // T-029：和按钮自己的热区同一套圆（按钮当前位置 + 半径），换位置 / 隐藏自动跟着变
  hitButton(x, y) {
    return (this.tapButtons || []).some((t) => this.inTap(t, x, y));
  }

  // 金币数与清场按钮状态
  // 主动专精按钮（ES-ACT-01）：有主动时才显示；按下即施放（冷却中无效，不会连发）；冷却中显示剩余秒数
  makeActiveButton() {
    const c = this.add.container(ACT_X, ACT_Y).setVisible(false);
    this.actGlow = this.add.image(0, 0, 'glow').setBlendMode(ADD).setScale((ACT_R * 2.6) / 128).setAlpha(0.25);
    this.actBg = this.add.circle(0, 0, ACT_R, HEX.uiPanel2, 0.92).setStrokeStyle(3, HEX.uiBorder, 1);
    this.actArc = this.add.graphics();
    this.actLabel = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0.5);
    this.actCd = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0.5).setStroke(CSS.void, 6).setVisible(false);
    const face = this.add.container(0, 0, [this.actGlow, this.actBg, this.actArc, this.actLabel, this.actCd]);
    c.add(face);
    // 主动按下即放（ES-ACT-01 手感不变），热区和摇杆排除同一个圆；松开只复原
    this.bindTap(c, ACT_HIT, () => {}, face);
    c.on('pointerdown', () => {
      const gs = this.gs;
      if (gs && gs.actives && this.gameRunning() && gs.actives.trigger()) this.actFlash = 1;
    });
    this.actBtn = c;
    this.actFlash = 0;
  }

  updateActive() {
    const gs = this.gs;
    const a = gs && gs.actives;
    const cfg = a && a.cfg;
    this.actBtn.setVisible(!!cfg);
    if (!cfg) return;
    const color = cfg.active === 'gale' ? HEX.wind : HEX.ice;
    const css = '#' + color.toString(16).padStart(6, '0');
    const cd = a.cd > 0;
    this.actLabel.setText(cfg.short).setVisible(!cd).setColor(css);
    this.actCd.setVisible(cd).setText(cd ? String(Math.ceil(a.cd)) : '');
    this.actBg.setStrokeStyle(3, cd ? HEX.uiBorder : color, 1);
    this.actGlow.setTint(color).setAlpha(cd ? 0.04 : 0.2 + 0.08 * Math.sin(this.time.now / 300) + this.actFlash * 0.4);
    this.actFlash = Math.max(0, this.actFlash - 0.05);
    // 冷却进度弧：从满圈收到 0
    const g = this.actArc;
    g.clear();
    if (cd) {
      g.lineStyle(5, color, 0.8);
      g.beginPath();
      g.arc(0, 0, ACT_R - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (a.cd / cfg.act.cd), false);
      g.strokePath();
    }
    this.actBtn.setAlpha(cd ? 0.75 : 1);
  }

  updateEconomy(run) {
    const g = Save.gold;
    if (g !== this.shownGold) {
      this.shownGold = g;
      this.goldText.setText(String(g));
      this.goldIcon.setX(GAME_WIDTH - 24 - this.goldText.width - 18);
    }
    const gs = this.gs;
    const cost = gs.clearCost;
    const cd = run.clearCd > 0;
    const can = !cd && g >= cost;
    this.clearCostText.setText(String(cost));
    this.clearCdText.setVisible(cd).setText(cd ? String(Math.ceil(run.clearCd)) : '');
    this.clearLabel.setVisible(!cd);
    this.clearCostText.setVisible(!cd);
    this.clearCoin.setVisible(!cd);
    this.clearBg.setStrokeStyle(3, can ? HEX.gold : HEX.uiBorder, 1);
    this.clearLabel.setColor(can ? CSS.gold : CSS.uiDim);
    this.clearGlow.setAlpha(can ? 0.22 + 0.08 * Math.sin(this.time.now / 300) : 0.04);
    this.clearBtn.setAlpha(cd ? 0.75 : 1);
  }
}
