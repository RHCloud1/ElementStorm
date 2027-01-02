// HUD：暗角、经验条、等级、计时、击杀数、玩家脚下血条。只读取 GameScene 的状态，不修改。
import { REALMS, LEGENDS } from '../config/realms.js';
import { GAME_WIDTH, GAME_HEIGHT, FONT, levelColor, DEBUG_PANEL, SPEC_COLOR, ACTIVE_COLOR } from '../config/game.js';
import { SkillBar, barLayout, BAR_LAYOUT, HUD_ELEMENT_FRAME } from './SkillBar.js';
import { POTION } from '../config/upgrades.js';
import { safeInsets, safeShift, SAFE_RESERVE } from '../systems/safe-area.js';
import { Sound } from '../systems/sound.js';
import { biasText } from '../config/stages.js';
import { HEX, CSS } from '../config/palette.js';
import { formatTime } from '../core/math.js';
import { num, NUM_SCALE } from '../core/num.js';
import { ENEMIES } from '../config/enemies.js';
import { StormGauge } from './hud-storm.js';
import { SlotHold } from './slot-hold.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { INTEL } from '../config/intel.js';
import { Weekly } from '../systems/weekly.js';
import { CALAMITIES } from '../config/calamity.js';
import { Nightmare } from '../systems/nightmare.js';
import { Save } from '../systems/save.js';
import { Trials } from '../systems/trials.js';
import { shardTex } from '../systems/shard-art.js';
import { BUILDUP_ELEMENTS } from '../systems/buildup.js';
import { BUILDUP, METAL } from '../config/elements.js';
import { nextTier, matText } from '../systems/endless-rewards.js';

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
const CLEAR_R = 60;          // 旧圆形清场按钮半径（T-024B 起换成 v4 胶囊）
const CLEAR_W = 150;         // T-024B：清场胶囊 150×76（hud-v4）
const CLEAR_H = 76;
const CLEAR_PAD = 6;         // 热区比胶囊外扩一圈（T-029：按下、松开、摇杆排除共用这一个形状）
const CLEAR_X = GAME_WIDTH - 96;
const CLEAR_Y = GAME_HEIGHT - 200;
const SKILL_R = 22;
const ACT_R = 63;            // 主动专精按钮（ES-ACT-01），在清场按钮上面；T-024B：v4 圆钮直径 126
const ACT_HIT = ACT_R;
// 技能点按钮（ES-POTION-01）：贴着右边、比主角高，「强化」胶囊在它下面。负责人 12-24：原来半径 50、正好在主角旁边，挡视线
const POT_R = 32, POT_HIT = 46;     // 画的半径 / 能点到的半径
const GROW_W = 68, GROW_H = 36, GROW_DY = 74, GROW_PAD = 8;
const ACT_X = GAME_WIDTH - 96;
const ACT_Y = GAME_HEIGHT - 200 - 150;
const SKILL_Y = 128;
const OLD_SKILL_ROW = false; // 左上旧技能排（T-019 角标版）：T-024A 换成底栏 SkillBar，代码保留不显示
const PAUSE_X = 676;          // T-024B：暂停按钮在顶栏右端（hud-v4，显示 60，热区 72）
const PAUSE_Y = 40;
const PAUSE_R = 30;
const PAUSE_HIT = 40;
const DEBUG_X = 596;          // 测试技能面板按钮（暂停按钮左边）
const DEBUG_Y = 40;
const XP_X = 116;             // T-024B：经验槽 (360,94) 688×26，填充左端 116、宽 576、高 12；等级牌 (62,94)
const XP_Y = 94;
const XP_W = 576;
// 长数字压成「万」（最多一位小数），暂停页保留精确值
function shortNum(n) {
  if (n < 10000) return String(n);
  const w = n / 10000;
  return (w >= 100 ? Math.floor(w) : Math.floor(w * 10) / 10) + '万';
}
// 文字超过 maxW 时等比缩小（不换字号，避免抖动）
function fitText(t, maxW) {
  t.setScale(1);
  if (t.width > maxW) t.setScale(maxW / t.width);
}
// 连杀提示：从第几个开始显示、到哪一档变什么颜色（到档时数字弹一下）
const STREAK = [[20, '#f2f5ff'], [100, '#ffe08a'], [300, '#ffb84d'], [1000, '#ff8a5c'], [2000, '#ff6f91'], [4000, '#cf9bff']];
const HP_BAR_W = 64;
const HP_BAR_H = 7;
const ADD = Phaser.BlendModes.ADD;

/**
 * 关卡开场的怪物特性提示（设计指导 §4："升级前显示一次'水蛭常湿，适合导电'"）：从怪物配置自动生成，最多两条——
 * 一直潮湿 → 适合导电；会瞬移 → 光能照住（ES-COUNTER-01）；最明显的弱点（elementMul ≥ 1.3）→ 怕某元素。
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
    if (d && d.behavior && d.behavior.type === 'blink') tips.push(`${d.name}会瞬移，光能照住`);
  }
  let best = null;
  for (const id of st.enemies) {
    const d = ENEMIES[id];
    if (!d || !d.elementMul) continue;
    for (const [el, m] of Object.entries(d.elementMul)) if (m >= 1.3 && (!best || m > best.m)) best = { name: d.name, el, m };
  }
  if (best) tips.push(`${best.name}怕${names[best.el] || best.el}（伤害 +${Math.round((best.m - 1) * 100)}%）`);
  return tips.slice(0, 2);
}

export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  create() {
    this.gs = this.scene.get('Game');
    this.resultMode = false; // T-056：结算页开着时 HUD 藏起来、不收输入（场景实例复用，开局先复位）
    this.input.enabled = true;
    this.banner = null;
    this.savedText = null;
    this.savedN = 0;
    this.time.delayedCall(400, () => this.showWarnings());

    // 暗角：最底层，压暗屏幕四周，把视线集中到中间
    this.add.image(0, 0, 'vignette').setOrigin(0, 0).setDisplaySize(GAME_WIDTH, GAME_HEIGHT);

    // T-024B 顶栏（hud-v4）：左统计板（击杀 / 金币）、中间时钟 + 关名、右暂停；下面经验槽 + 等级牌。
    // 安全区：顶部被挡超过预留时整条顶栏（含暂停热区）下移
    this.safe = safeInsets(this.game);
    this.topDy = safeShift(this.safe.top, SAFE_RESERVE.top);
    const T = this.topDy;
    this.topBar = this.add.container(0, T);
    // 经验条上方深蓝 → 透明短渐变
    const shade = this.add.graphics();
    for (let i = 0; i < 8; i++) shade.fillStyle(0x060c1c, 0.5 * (1 - i / 8)).fillRect(0, -T + (i * (124 + T)) / 8, GAME_WIDTH, (124 + T) / 8 + 1);
    const statsBg = this.add.image(142, 40, 'hud4-stats').setDisplaySize(260, 56);
    const killIcon = this.add.image(38, 40, 'hud4-kills').setDisplaySize(36, 36);
    this.goldIcon = this.add.image(159, 40, 'hud4-coin').setDisplaySize(34, 34);
    const stat = { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#fff8eb' };
    this.killText = this.add.text(60, 40, '', stat).setOrigin(0, 0.5).setStroke(CSS.void, 2);
    this.goldText = this.add.text(180, 40, '', stat).setOrigin(0, 0.5).setStroke(CSS.void, 2);
    this.timeText = this.add.text(GAME_WIDTH / 2, 30, '', {
      fontFamily: FONT, fontSize: '42px', fontStyle: 'bold', color: '#fff8eb',
    }).setOrigin(0.5).setStroke(CSS.void, 3);
    const xpTrack = this.xpTrack = this.add.image(GAME_WIDTH / 2, XP_Y, 'hud4-xp-track').setDisplaySize(688, 26);
    this.xpFill = this.add.image(XP_X, XP_Y, 'hud4-xp-fill').setOrigin(0, 0.5).setDisplaySize(XP_W, 12);
    this.xpFillTexW = this.xpFill.frame.width;
    this.xpTip = this.add.image(XP_X, XP_Y, 'glow').setTint(0xb4fffa).setBlendMode(ADD).setScale(0.32, 0.22).setAlpha(0.95);
    this.levelText = this.add.text(55, XP_Y, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#fff8eb' })
      .setOrigin(0.5).setStroke(CSS.void, 2);
    this.topBar.add([shade, statsBg, killIcon, this.goldIcon, this.killText, this.goldText, this.timeText, xpTrack, this.xpFill, this.xpTip, this.levelText]);
    this.shownKills = -1;
    this.shownTime = '';
    // 元素共鸣阶数（ES-RES-01，功能占位，外观交给 Codex）
    this.resSig = null;
    // 图鉴新发现提示（ES-CODEX-01，功能占位）
    // 角色资源（ES-CHAR-01，功能占位）
    // 性能面板（ES-PERF-03，只在测试版、暂停菜单里打开）
    this.perfText = this.add.text(16, GAME_HEIGHT - 16, '', { fontFamily: FONT, fontSize: '17px', color: '#9fe8a8' }).setOrigin(0, 1).setStroke(CSS.void, 4).setVisible(false);
    this.perfT = 0;
    this.charText = this.add.text(24, SKILL_Y + (OLD_SKILL_ROW ? 60 : 16) + this.topDy, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffe48a' }).setStroke(CSS.void, 4);
    this.discoverText = this.add.text(GAME_WIDTH / 2, 290, '', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#d4b8ff' })
      .setOrigin(0.5, 0).setStroke(CSS.void, 5).setAlpha(0);
    this.discoverQueue = [];
    this.discoverT = 0;
    this.firstTip = null; // 首局条件教学（T-055，systems/first-tips.js）
    this.resText = this.add.text(24, SKILL_Y + (OLD_SKILL_ROW ? 34 : -10) + this.topDy, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#d4b8ff' }).setStroke(CSS.void, 4);
    // 本局掉的碎片（ES-FARM-01）：图标 + 数量，碎片飞到主角身上才加；今天免费那次后面写倍数
    this.shardRow = this.add.container(24, SKILL_Y + (OLD_SKILL_ROW ? 98 : 56) + this.topDy).setVisible(false);
    this.shardShown = '';
    // 无尽下一档（T-014）：档位时间、材料、倒计时；首次奖励没拿过时带 ★。材料图标等 Codex，先用文字；达标时短暂点亮，不暂停
    this.endlessText = this.add.text(GAME_WIDTH - 24, SKILL_Y + (OLD_SKILL_ROW ? 34 : -10) + this.topDy, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffd28a' })
      .setOrigin(1, 0).setStroke(CSS.void, 4).setVisible(false);
    this.endlessShown = '';
    this.makeStreak();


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
    // 血条上写剩多少血（和伤害数字同一套单位，ES-NUM-02）：知道自己一下打掉多少
    this.bossHpT = this.add.text(GAME_WIDTH / 2, 210, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setPadding(4).setStroke(CSS.void, 4).setVisible(false);
    this.bossHpAt = 0;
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
    this.skillBar.shiftFor = (mode) => this.bottomShift(mode);
    this.slotHold = new SlotHold(this);
    this.barMode = null;
    this.barDy = 0;
    this.shownGold = -1;

    // 一键清场按钮（右下，T-024B v4 胶囊）：就绪金边；金币不够灰边红价；冷却只显示秒数
    const cb = this.add.container(CLEAR_X, CLEAR_Y);
    this.clearGlow = this.add.image(0, 0, 'glow').setTint(HEX.gold).setBlendMode(ADD).setScale(2.0, 1.1).setAlpha(0.18);
    this.clearBg = this.add.image(0, 0, 'hud4-clear-ready').setDisplaySize(CLEAR_W, CLEAR_H);
    this.clearBgState = 'ready';
    this.clearLabel = this.add.text(0, -13, '清场', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffd98a' }).setOrigin(0.5).setStroke(CSS.void, 2);
    this.clearCoin = this.add.image(-16, 17, 'hud4-coin').setDisplaySize(22, 22);
    this.clearCostText = this.add.text(this.gs.trial ? -20 : -2, 17, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#fff8eb' }).setOrigin(0, 0.5).setStroke(CSS.void, 2);
    this.clearCdText = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#fff8eb' })
      .setOrigin(0.5).setStroke(CSS.void, 2).setVisible(false);
    const cface = this.add.container(0, 0, [this.clearGlow, this.clearBg, this.clearLabel, this.clearCoin, this.clearCostText, this.clearCdText]);
    cb.add(cface);
    this.tapButtons = [];
    // T-029：只有同一根手指在清场热区内按下、没取消、在热区内松开才扣钱（以前只看松开，拖摇杆滑过来也会成交）
    // T-024B：热区跟着胶囊轮廓（外扩 CLEAR_PAD）
    this.bindTap(cb, { w: CLEAR_W + CLEAR_PAD * 2, h: CLEAR_H + CLEAR_PAD * 2 }, () => {
      const gs = this.gs;
      if (gs && gs.clearScreen && this.gameRunning()) gs.clearScreen();
    }, cface);
    this.clearBtn = cb;
    this.makeActiveButton();
    this.makePotionButton();
    this.stormGauge = new StormGauge(this); // 风暴量表（ES-STORM-04，试验）
    this.warnText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.32, 'BOSS 来袭', {
      fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: CSS.hp,
    }).setOrigin(0.5).setPadding(30).setShadow(0, 0, CSS.hp, 24, false, true).setVisible(false);

    // 暂停按钮（右上，金币下面）：继续 / 保存并退出 / 放弃本局
    const pb = this.add.container(PAUSE_X, PAUSE_Y + this.topDy);
    pb.add(this.add.image(0, 0, 'hud4-pause').setDisplaySize(PAUSE_R * 2, PAUSE_R * 2));
    this.bindTap(pb, PAUSE_HIT, () => this.openPause());
    this.pauseBtn = pb;
    // 测试用技能面板按钮
    if (DEBUG_PANEL || this.gs.training) {
      const db = this.add.container(DEBUG_X, DEBUG_Y + this.topDy);
      const dbg = this.add.circle(0, 0, 24, HEX.uiPanel2, 0.85).setStrokeStyle(2, HEX.gold, 0.9);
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
    // T-036：HUD 在上层，手指在按钮上松开时 Game 收不到 pointerup → 这里把结束事件转给摇杆（只认摇杆自己的那根手指）
    const release = (p) => {
      this.disarmTaps(p);
      const ctl = this.gs && this.gs.inputCtl;
      if (ctl && ctl.pointerId === p.id) ctl.onUp(p);
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.events.on('pause', disarmAll);
    this.events.on('sleep', disarmAll);
    this.events.once('shutdown', () => {
      this.game.events.off('blur', disarmAll);
      this.game.events.off('hidden', disarmAll);
      // 场景实例重开时复用，scene.events 上的监听不会自动清（T-054 测出每次重开 +2）
      this.events.off('pause', disarmAll);
      this.events.off('sleep', disarmAll);
    });

    this.makeStageInfo();
  }

  // 关卡名（计时下面一行小字）+ 开局横幅：关卡名、元素环境、本关新怪（用户：部分地图部分元素比较强势）
  makeStageInfo() {
    const st = this.gs && this.gs.stage;
    if (!st) return;
    if (this.gs.training) { this.makeTraining(); return; }
    const names = {};
    for (const k in ELEMENTS) names[k] = ELEMENTS[k].name;
    for (const k in MAIN_ELEMENTS) names[k] = MAIN_ELEMENTS[k].name;
    // T-024B：关名在时钟下面 (360,65)
    this.stageName = this.add.text(GAME_WIDTH / 2, 65 + this.topDy, st.quiz ? `试炼 · ${st.quiz}` : st.realm ? `秘境 · ${st.title}` : st.solo ? '无尽挑战' : st.daily ? `${Weekly.label(st.daily)} · 第 ${st.n} 关` : `第 ${st.n} 关 · ${st.title}`, {
      fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#b7c4dd',
    }).setOrigin(0.5).setStroke(CSS.void, 2);
    fitText(this.stageName, 260);
    if (this.gs.run.time > 3) return; // 继续上一局时不再弹横幅
    if (this.gs.quiz) { this.quizBanner(this.gs.quiz.def); return; }
    const y = GAME_HEIGHT * 0.3;
    const accent = '#' + st.accent.toString(16).padStart(6, '0');
    const banner = this.add.container(0, 0);
    const glow = this.add.image(GAME_WIDTH / 2, y, 'glow').setTint(st.accent).setBlendMode(ADD).setScale(5, 1.6).setAlpha(0.18);
    const t1 = this.add.text(GAME_WIDTH / 2, y - 40, st.realm ? '秘境' : st.solo ? '无尽挑战 · 坚持越久奖励越多' : st.daily ? `${Weekly.label(st.daily)} · 第 ${st.n} 关` : `第 ${st.n} 关`, { fontFamily: FONT, fontSize: '30px', color: CSS.uiDim }).setOrigin(0.5);
    const t2 = this.add.text(GAME_WIDTH / 2, y + 12, st.title, {
      fontFamily: FONT, fontSize: '58px', fontStyle: 'bold', color: accent,
    }).setOrigin(0.5).setPadding(24).setShadow(0, 0, accent, 18, false, true);
    const t3 = this.add.text(GAME_WIDTH / 2, y + 78, `元素环境：${biasText(st.elementBias, names)}`, {
      fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0.5).setStroke(CSS.void, 5);
    const foes = st.enemies.map((id) => ENEMIES[id]?.name).filter(Boolean).join('、');
    const tips = stageTips(st, names);
    this.stageTips = tips; // 测试脚本读取
    // 有敌情（ES-INTEL-01）：先写开局来哪一类怪、怕什么元素；没有的照旧写出没的怪
    const it = INTEL[st.intel];
    const wk = this.gs.daily && this.gs.daily.week ? this.gs.daily : null; // 每周风暴：写这一周的两条规则
    const lines = wk ? [[`${wk.rule.name}：${wk.rule.desc}`, CSS.gold, 26], [this.gs.calamity.ids.map((id) => CALAMITIES.find((c) => c.id === id)).map((c) => `${c.name}：${c.desc}`).join('　'), '#ffb08a', 24], [tips.join('　'), '#ffd166', 21]] : it
      ? [[`敌情 · ${it.name}：${it.desc}`, it.css, 26], [`怕 ${it.fit.map((el) => names[el]).join('、')}：受到的伤害 +${Math.round((it.weak - 1) * 100)}%`, CSS.uiText, 23], [tips.join('　'), '#ffd166', 21]]
      : [[`出没：${foes}`, CSS.uiDim, 23], [tips.join('　'), '#ffd166', 23]];
    const lg = st.realm && LEGENDS[this.gs.run.legend];
    if (st.realm) lines.splice(0, 2, [REALMS[st.realm].rows[3][1], CSS.gold, 25], ...(lg ? [[`${this.gs.run.realm.lend ? '借你用一局' : '带着'}「${lg.name}」`, '#9fe8ff', 24], [lg.short, '#9fe8ff', 22]] : [['这一局没带领域传奇', CSS.uiDim, 22]]));
    if (this.gs.run.oaths) lines.splice(-1, 1, [`规则：${Nightmare.names(this.gs.run.oaths)}`, '#ffb08a', 25]); // 噩梦 3 自选的两条
    this.stageLines = lines.map(([str]) => str); // 测试脚本读取
    const more = lines.map(([str, color, size], i) => this.add.text(GAME_WIDTH / 2, y + 118 + i * 38, str, {
      fontFamily: FONT, fontSize: size + 'px', fontStyle: i || it || wk ? 'bold' : 'normal', color,
    }).setOrigin(0.5).setStroke(CSS.void, 4));
    banner.add([glow, t1, t2, t3, ...more]);
    banner.setAlpha(0);
    this.banner = banner;
    this.tweens.add({ targets: banner, alpha: 1, duration: 400 });
    this.tweens.add({ targets: banner, alpha: 0, duration: 600, delay: 3600, onComplete: () => { banner.destroy(); if (this.banner === banner) this.banner = null; } });
  }

  // 试炼题（ES-QUIZ-01）：开头写题目和做法
  quizBanner(q) {
    const y = GAME_HEIGHT * 0.3, one = (dy, str, size, color, bold) => this.add.text(GAME_WIDTH / 2, y + dy, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color, align: 'center', lineSpacing: 6 }).setOrigin(0.5).setStroke(CSS.void, 5).setWordWrapWidth(620, true);
    const banner = (this.banner = this.add.container(0, 0, [one(0, q.name, 52, CSS.gold, true), one(70, q.task, 25, CSS.uiText, true), one(140, q.how, 22, '#cfe0ff')]).setAlpha(0));
    this.tweens.add({ targets: banner, alpha: 1, duration: 250 });
    this.tweens.add({ targets: banner, alpha: 0, duration: 600, delay: 5000, onComplete: () => { banner.destroy(); if (this.banner === banner) this.banner = null; } });
  }

  // 训练场（ES-TRAIN-01）：没有经验 → 经验槽和等级牌收起来，那一行改写每秒伤害；不弹关卡横幅（一进来就是技能面板）
  makeTraining() {
    const T = this.topDy;
    for (const o of [this.xpTrack, this.xpFill, this.xpTip, this.levelText]) o.setAlpha(0);
    this.stageName = this.add.text(GAME_WIDTH / 2, 65 + T, '训练场 · 主角无敌', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#b7c4dd' }).setOrigin(0.5).setStroke(CSS.void, 2);
    // 换一批敌人（ES-TRAIN-02）
    const fb = (this.foeBtn = this.add.container(GAME_WIDTH / 2 - 125, XP_Y + 66 + T)), bg = this.add.graphics();
    bg.fillStyle(HEX.uiPanel2, 0.8).fillRoundedRect(-116, -23, 232, 46, 23).lineStyle(2, HEX.gold, 0.7).strokeRoundedRect(-116, -23, 232, 46, 23);
    this.foeText = this.add.text(0, 0, '敌人：混合 ›', { fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    fb.add([bg, this.foeText]);
    this.bindTap(fb, { w: 244, h: 84 }, () => { const t = this.gs.training; t.nextFoes(); this.foeText.setText(`敌人：${t.set.name} ›`); Sound.play('pick'); }, this.foeText);
    // 土打飞行怪全额 / 减半（ES-AIR-01，试验 air）：只在这里开关，出去以后正式打也照这个算
    const ab = (this.airBtn = this.add.container(GAME_WIDTH / 2 + 125, XP_Y + 66 + T)), ag = this.add.graphics(), say = () => `土打飞行：${this.gs.combat.airSoft ? '减半' : '全额'}`;
    ag.fillStyle(HEX.uiPanel2, 0.8).fillRoundedRect(-116, -23, 232, 46, 23).lineStyle(2, HEX.gold, 0.7).strokeRoundedRect(-116, -23, 232, 46, 23);
    this.airText = this.add.text(0, 0, say(), { fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    ab.add([ag, this.airText]);
    this.bindTap(ab, { w: 244, h: 84 }, () => { this.gs.combat.airSoft = Trials.toggle('air'); this.airText.setText(say()); Sound.play('pick'); }, this.airText);
    this.dpsText = this.add.text(GAME_WIDTH / 2, XP_Y + 6 + T, '', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffd98a' }).setOrigin(0.5).setStroke(CSS.void, 4);
  }

  updateTraining(t) {
    const str = this.gs.weapons.owned.size ? `每秒伤害 ${Math.round(t.dps * NUM_SCALE)}` : '点右上角「技」选技能';
    if (str !== this.dpsText.text) this.dpsText.setText(str);
  }

  /**
   * 连杀提示（设计指导 §2 支柱「爽感」的缺口）：屏幕左边写现在连着杀了多少，断了就淡出。数字是战斗总线本来就在记的（结算页「最高连锁击杀」同一个数）。
   * @module M07
   * @feature ES-STREAK-01
   * @owner Claude（主要开发者，直接推 main；外观 Codex）
   * @status REVIEW
   * @contract 只读 gs.bus.chain，不改战斗；少于 STREAK[0] 不显示；断了 0.6 秒内淡出
   * @depends M13/events（chain）
   * @verify tools/test/check-tide.mjs
   * @evidence pending
   * @completed pending
   */
  makeStreak() {
    const label = this.add.text(0, 0, '连杀', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#d8e0f2' }).setOrigin(0, 1).setStroke(CSS.void, 4);
    this.streakNum = this.add.text(0, 24, '', { fontFamily: FONT, fontSize: '44px', fontStyle: 'bold', color: STREAK[0][1] }).setOrigin(0, 0.5).setStroke(CSS.void, 6);
    this.streak = this.add.container(24, 440 + this.topDy, [label, this.streakNum]).setAlpha(0);
    this.streakN = 0;
    this.streakTier = -1;
    this.streakPop = 0;
  }

  updateStreak(dt) {
    const n = this.gs.bus ? this.gs.bus.chain : 0;
    if (n >= STREAK[0][0]) {
      if (n !== this.streakN) {
        let tier = 0;
        while (tier + 1 < STREAK.length && n >= STREAK[tier + 1][0]) tier++;
        if (n < this.streakN) this.streakTier = -1; // 断过，重新数
        this.streakPop = tier > this.streakTier && tier > 0 ? 0.6 : Math.max(this.streakPop, 0.12);
        if (tier !== this.streakTier) this.streakNum.setColor(STREAK[tier][1]);
        this.streakTier = tier;
        this.streakN = n;
        this.streakNum.setText(String(n));
      }
      this.streak.setAlpha(1);
    } else if (this.streak.alpha > 0) this.streak.setAlpha(Math.max(0, this.streak.alpha - dt / 0.6));
    if (this.streakPop > 0) this.streakPop = Math.max(0, this.streakPop - dt * 2.4);
    this.streakNum.setScale(1 + this.streakPop);
  }

  updateShards(run) {
    const L = run.loot, on = !!(L && L.mul && !L.done);
    const sig = on ? L.els.map((el) => `${el}${this.gs.shards.shown(el)}`).join() : '';
    if (sig === this.shardShown) return;
    const grew = this.shardShown !== '' && on;
    this.shardShown = sig;
    const c = this.shardRow.setVisible(on);
    c.removeAll(true);
    if (!on) return;
    let x = 0;
    const T = (str, color) => { const t = this.add.text(x, 0, str, { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color }).setOrigin(0, 0.5).setStroke(CSS.void, 4); c.add(t); x += t.width; };
    for (const el of L.els) {
      const E = ELEMENTS[el] || MAIN_ELEMENTS[el];
      c.add(this.add.image(x + 14, 0, shardTex(this, el)).setDisplaySize(32, 32));
      x += 32;
      T(String(this.gs.shards.shown(el)), E.text || '#ffffff');
      x += 14;
    }
    if (L.mul > 1) T(`×${L.mul}`, '#ffd98a');
    if (grew) this.tweens.add({ targets: c, scale: { from: 1.14, to: 1 }, duration: 180, ease: 'Quad.easeOut' });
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
  // shape：数字 = 圆半径；{ w, h } = 横向胶囊（两端半圆，半径 h/2）
  bindTap(btn, shape, onTap, face) {
    const tap = { btn, face, armed: null };
    if (typeof shape === 'number') {
      tap.r = shape;
      tap.contains = (dx, dy) => dx * dx + dy * dy <= shape * shape;
      btn.setSize(shape * 2, shape * 2);
    } else {
      const { w, h } = shape;
      const rr = h / 2, half = w / 2 - rr;
      tap.w = w; tap.h = h;
      tap.contains = (dx, dy) => { const ex = Math.max(0, Math.abs(dx) - half); return ex * ex + dy * dy <= rr * rr; };
      btn.setSize(w, h);
    }
    // 容器热区坐标从左上角算（displayOrigin = 一半宽高）
    btn.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(0, 0, btn.width, btn.height),
      hitAreaCallback: (area, x, y) => tap.contains(x - btn.width / 2, y - btn.height / 2),
      useHandCursor: true,
    });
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
    return b.visible && tap.contains(x - b.x, y - b.y);
  }

  // 战斗在跑（没暂停、没弹选卡 / 暂停页）
  gameRunning() {
    const gs = this.gs;
    return !!gs && gs.sys.isActive() && !this.scene.isActive('Pause') && !this.scene.isActive('LevelUp');
  }

  openPause() {
    const gs = this.gs;
    if (!gs || gs.run.over || this.scene.isActive('Pause') || this.scene.isActive('LevelUp') || this.scene.isActive('Debug')) return; // 技能面板开着时本来就停着（切后台回来别再叠一层）
    this.disarmTaps();
    if (gs.scene.isActive() && gs.keepRun) gs.keepRun();
    gs.scene.pause();
    this.scene.launch('Pause');
  }

  // 读档兼容提示（run-save.js restore 填的 restoreWarnings）：屏幕上方停留几秒
  showWarnings() {
    const list = this.gs && this.gs.restoreWarnings;
    if (!list || !list.length) return;
    const t = this.add.text(GAME_WIDTH / 2, 170 + (this.topDy || 0), list.join('\n'), {
      fontFamily: FONT, fontSize: '22px', color: '#ffd166', align: 'center',
      wordWrap: { width: GAME_WIDTH - 60, useAdvancedWrap: true }, backgroundColor: '#000000cc', padding: { x: 16, y: 10 },
    }).setOrigin(0.5, 0);
    this.warningText = t;
    this.tweens.add({ targets: t, alpha: 0, duration: 800, delay: 7000, onComplete: () => t.destroy() });
  }

  // T-056：结算页打开时藏起整个战斗 HUD 并停掉它的输入（结算页自己有战报 / 复活 / 菜单入口）；复活 / 续战时恢复。
  // 开场横幅直接收掉（恢复时不重播），按住的按钮作废
  setResultMode(on) {
    if (on) {
      this.disarmTaps();
      if (this.banner) { this.tweens.killTweensOf(this.banner); this.banner.destroy(); this.banner = null; }
    }
    this.sys.setVisible(!on);
    this.input.enabled = !on;
    this.resultMode = on;
  }

  showDiscovery(text) {
    this.discoverQueue.push(text);
  }

  // T-055 一次性提示：发现提示下方一块小面板，点一下或 8 秒后收起；不暂停、不挡底栏按钮；游戏暂停时先藏起来
  showFirstTip(text, onClose) {
    this.closeFirstTip();
    const cx = GAME_WIDTH / 2, y = 352 + (this.topDy || 0);
    const t = this.add.text(cx, y, text, { fontFamily: FONT, fontSize: '23px', color: '#f2f5ff', align: 'center', lineSpacing: 6 }).setOrigin(0.5, 0);
    if (t.width > 580) t.setScale(580 / t.width); // 文案自己分两行，放不下整体缩小（不再自动折出孤字）
    const hint = this.add.text(cx, y + t.height + 8, '点一下关闭', { fontFamily: FONT, fontSize: '17px', color: CSS.uiDim }).setOrigin(0.5, 0);
    const h = t.height + hint.height + 28;
    const bg = this.add.rectangle(cx, y - 12, 620, h, HEX.uiPanel, 0.92).setOrigin(0.5, 0).setStrokeStyle(2, 0xffd166, 0.8).setInteractive();
    const c = this.add.container(0, 0, [bg, t, hint]).setDepth(40);
    bg.on('pointerup', () => this.closeFirstTip());
    this.firstTip = c;
    this.firstTipLeft = 8;
    this.firstTipDone = onClose;
  }

  closeFirstTip() {
    if (!this.firstTip) return;
    this.firstTip.destroy();
    this.firstTip = null;
    const cb = this.firstTipDone;
    this.firstTipDone = null;
    if (cb) cb();
  }

  // 无尽达标：下一档文字短暂点亮
  pulseEndless() {
    const t = this.endlessText;
    this.tweens.killTweensOf(t);
    t.setScale(1.25).setColor('#ffffff');
    this.tweens.add({ targets: t, scale: 1, duration: 900, ease: 'Cubic.easeOut', onComplete: () => t.setColor('#ffd28a') });
  }

  updateEndlessLine(run) {
    const on = !!run.endless && !this.gs.trial;
    if (this.endlessText.visible !== on) this.endlessText.setVisible(on);
    if (!on) return;
    const n = nextTier(run);
    const s = Math.ceil(n.left);
    const text = `下一档 ${n.at}:00 · ${matText(n.add)}${n.first ? ' ★' : ''} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (text !== this.endlessShown) { this.endlessShown = text; this.endlessText.setText(text); }
  }

  update(time, deltaMs) {
    const gs = this.gs;
    // 新发现提示：一条显示 2 秒，排队
    this.discoverT -= deltaMs / 1000;
    if (this.discoverT <= 0 && this.discoverQueue.length) { this.discoverText.setText(this.discoverQueue.shift()).setAlpha(1); this.discoverT = 2; }
    else if (this.discoverT <= 0.4) this.discoverText.setAlpha(Math.max(0, this.discoverT / 0.4));
    if (!gs || !gs.run || !gs.player) return;
    if (this.firstTip) { // 游戏暂停（选卡 / 暂停 / 教学）时藏起来、不计时
      const paused = gs.scene.isPaused();
      this.firstTip.setVisible(!paused);
      if (!paused && (this.firstTipLeft -= deltaMs / 1000) <= 0) this.closeFirstTip();
    }
    const run = gs.run;
    const p = gs.player;

    // 经验：按比例裁填充纹理（满级不溢出），末端高光同步，0 时隐藏
    const k = Math.max(0, Math.min(1, run.xp / run.xpNext));
    this.xpFill.setCrop(0, 0, this.xpFillTexW * k, this.xpFill.frame.height).setVisible(k > 0);
    this.xpTip.setX(XP_X + XP_W * k).setVisible(k > 0.01);
    this.levelText.setText('Lv.' + run.level);
    this.updateSaved(gs.xp);
    fitText(this.levelText, 70);
    const tt = formatTime(run.time);
    if (tt !== this.shownTime) { this.shownTime = tt; this.timeText.setText(tt); fitText(this.timeText, 168); }
    if (run.kills !== this.shownKills) { this.shownKills = run.kills; this.killText.setText(shortNum(run.kills)); fitText(this.killText, 76); }
    if (DEBUG_PANEL && gs.perf) {
      const on = !!Save.data.perfHud;
      if (this.perfText.visible !== on) this.perfText.setVisible(on);
      this.perfT -= deltaMs / 1000;
      if (on && this.perfT <= 0) { this.perfT = 0.5; this.perfText.setText(gs.perf.hudText()); }
    }
    if (gs.character) { const ct = gs.character.hudText(); if (ct !== this.charText.text) this.charText.setText(ct); }
    if (gs.resonance && this.resSig !== gs.resonance.sig) { this.resSig = gs.resonance.sig; this.resText.setText(gs.resonance.tiersText()); }
    this.updateEndlessLine(run);
    this.updateShards(run);
    this.updateStreak(deltaMs / 1000);
    if (gs.training) this.updateTraining(gs.training);

    this.updateSkills(gs.weapons);
    this.skillBar.update(gs);
    this.slotHold.update(deltaMs / 1000);
    if (this.skillBar.mode !== this.barMode) this.placeControls(this.skillBar.mode);
    this.updateEconomy(run);
    this.updateActive();
    this.updatePotions();
    this.stormGauge.update(deltaMs / 1000);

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
    const sweep = !showBoss && gs.sweep && gs.sweep.on ? gs.sweep : null; // 关底首领已击败：同一条位置改显示剩下的敌人
    for (const o of [this.bossName, this.bossBg, this.bossFill, this.bossInfo]) o.setVisible(showBoss || !!sweep);
    if (showBoss && this.shownBoss !== bd.bossIndex) {
      // 换了 Boss：名字 / 描边 / 属性行用 Boss 的元素色
      this.shownBoss = bd.bossIndex; // 用序号判断（敌人对象是池化复用的）
      const css = cssOf(boss.def.color ?? HEX.eyeEmber);
      this.bossName.setText(bd.bossName).setColor(css).setShadow(0, 0, css, 10, false, true);
      this.bossBg.setStrokeStyle(2, boss.def.color ?? HEX.eyeEmber, 0.8);
      this.bossFill.setFillStyle(HEX.hp, 1);
      this.bossInfo.setText(elementLine(boss.def));
    }
    if (showBoss) {
      this.bossFill.scaleX = Math.max(0, boss.hp / boss.maxHp);
      if (time >= this.bossHpAt) { // 最多每 0.12 秒换一次字
        this.bossHpAt = time + 120;
        const s = `${num(boss.hp)} / ${num(boss.maxHp)}`;
        if (s !== this.bossHpT.text) this.bossHpT.setText(s);
      }
    }
    if (this.bossHpT.visible !== showBoss) { this.bossHpT.setVisible(showBoss); this.bossHpAt = 0; }
    if (sweep) this.updateSweep(sweep);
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

  // 开场节奏试验（T-104）：攒着几次升级没选，经验槽右下写一句，让人知道没丢
  updateSaved(xp) {
    const n = xp.batch && !xp.due ? xp.pending : 0;
    if (n === (this.savedN || 0)) return;
    this.savedN = n;
    if (!this.savedText) this.savedText = this.add.text(GAME_WIDTH - 24, XP_Y + 24 + this.topDy, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffd98a' }).setOrigin(1, 0.5).setStroke(CSS.void, 4);
    this.savedText.setVisible(n > 0).setText(`升级 ×${n}，马上选`);
  }

  // 清场阶段（systems/sweep.js）：首领血条的位置显示「剩下的敌人」，打完通关
  updateSweep(sweep) {
    if (this.shownBoss !== 'sweep') {
      this.shownBoss = 'sweep'; // 之后再出首领（通关续战）会重新写名字
      this.shownLeft = -1;
      this.bossName.setText('首领已击败').setColor('#ffd98a').setShadow(0, 0, '#ffb14a', 10, false, true);
      this.bossBg.setStrokeStyle(2, HEX.gold, 0.8);
      this.bossFill.setFillStyle(HEX.gold, 1);
      this.showDiscovery('清掉剩下的敌人就通关');
    }
    const n = sweep.left;
    if (n === this.shownLeft) return;
    this.shownLeft = n;
    this.bossFill.scaleX = Math.max(0, Math.min(1, n / Math.max(1, sweep.total)));
    this.bossInfo.setText(`剩下的敌人 ${n}`);
  }

  // 底栏模式变化（开局 / 通关续打无尽）：清场、主动按钮挪到 hud-v2 §01 的位置，热区同一份坐标；性能文字放到底板上面
  placeControls(mode) {
    this.barMode = mode;
    this.barDy = this.bottomShift(mode);
    const L = barLayout(mode || 'stage', this.barDy);
    this.clearBtn.setPosition(L.clear.x, L.clear.y);
    this.actBtn.setPosition(L.active.x, L.active.y);
    this.potBtn.setPosition(L.potion.x, L.potion.y);
    this.growBtn.setPosition(L.potion.x, L.potion.y + GROW_DY);
    this.perfText.setY(L.plate.y - 8);
  }

  // 底部被挡超过本模式预留（主线 42 / 无尽 46）时，底板与右侧两键一起上移「超出值 + 8」
  bottomShift(mode) {
    return safeShift(this.safe ? this.safe.bottom : 0, SAFE_RESERVE[mode || 'stage']);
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
  // 主角按钮（ES-MAIN-01；12-24 以前开的局是主动专精 ES-ACT-01）：有主动时才显示；按下即施放（冷却中无效，不会连发）；冷却中显示剩余秒数
  makeActiveButton() {
    // T-024B v4：圆钮直径 126（active-<元素>，冷却 active-cd），中央九元素图集，显示 100；
    // 冷却时图标 58% 不透明，秒数在中心下方 31，剩余弧 12 点起顺时针、半径 60、线宽 5
    const c = this.add.container(ACT_X, ACT_Y).setVisible(false);
    this.actGlow = this.add.image(0, 0, 'glow').setBlendMode(ADD).setScale((ACT_R * 2.4) / 128).setAlpha(0.25);
    this.actBg = this.add.image(0, 0, 'hud4-active-ice').setDisplaySize(ACT_R * 2, ACT_R * 2);
    this.actIcon = this.add.image(0, 0, 'hud-elements', HUD_ELEMENT_FRAME.ice).setDisplaySize(100, 100);
    this.actArc = this.add.graphics();
    this.actLabel = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0.5).setVisible(false);
    this.actCd = this.add.text(0, 31, '', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: '#fff8eb' }).setOrigin(0.5).setStroke(CSS.void, 3).setVisible(false);
    const face = this.add.container(0, 0, [this.actGlow, this.actBg, this.actIcon, this.actArc, this.actLabel, this.actCd]);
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
    const color = HEX[cfg.el];
    const again = a.again; // 归寂（T-127）：黑洞开着能再按一次，按钮照就绪的样子亮着，写「坍缩」
    const cd = a.cd > 0 && !again;
    const bg = cd ? 'hud4-active-cd' : 'hud4-active-' + cfg.el;
    if (this.actBg.texture.key !== bg) this.actBg.setTexture(bg).setDisplaySize(ACT_R * 2, ACT_R * 2);
    const fr = HUD_ELEMENT_FRAME[cfg.el];
    if (this.actIcon.frame.name !== fr) this.actIcon.setFrame(fr).setDisplaySize(100, 100);
    this.actIcon.setAlpha(cd ? 0.58 : 1);
    this.actLabel.setText(cfg.short); // 文字名留给测试 / 读屏，v4 用图标
    this.actCd.setColor(cd && a.canPay ? '#ff9a8a' : '#fff8eb'); // 血契：红字 = 现在能付生命再放一次
    this.actCd.setVisible(cd || again).setText(cd ? String(Math.ceil(a.cd)) : again ? '坍缩' : '');
    // 就绪只亮一次（冷却结束那一下 + 施放闪光），平时不呼吸
    if (this.actWasCd && !cd) this.actFlash = 1;
    this.actWasCd = cd;
    this.actGlow.setTint(color).setAlpha(cd ? 0 : this.actFlash * 0.5);
    this.actFlash = Math.max(0, this.actFlash - 0.04);
    // 剩余弧：12 点起顺时针，随冷却缩短
    const g = this.actArc;
    g.clear();
    if (cd) {
      g.lineStyle(5, color, 0.9);
      g.beginPath();
      g.arc(0, 0, 60, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, a.cd / a.cdMax), false);
      g.strokePath();
    }
  }

  // 技能点按钮（ES-POTION-01，systems/potions.js）：技能都学完、开始攒点以后才出现。点一下用一点回血，不暂停（点过「先存着」、还有得学时是重新打开选择窗口）；下面「强化」用技能点换生命上限 / 减伤
  makePotionButton() {
    const c = this.add.container(BAR_LAYOUT.stage.potion.x, BAR_LAYOUT.stage.potion.y).setVisible(false);
    this.potGlow = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(HEX.hp).setScale((POT_R * 2.6) / 128).setAlpha(0);
    this.potBg = this.add.image(0, 0, 'hud4-active-cd').setDisplaySize(POT_R * 2, POT_R * 2);
    this.potIcon = this.add.image(0, -2, 'item_heal').setDisplaySize(37, 37);
    this.potArc = this.add.graphics();
    this.potDot = this.add.circle(21, 21, 15, 0x7a4d0c, 1).setStrokeStyle(2, 0xffd98a, 0.95); // 金色 = 技能点
    this.potNum = this.add.text(21, 21, '0', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#fff8eb' }).setOrigin(0.5);
    this.potLearn = this.add.text(0, -2, '学', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5).setVisible(false); // 点过「先存着」：还有得学
    const face = this.add.container(0, 0, [this.potGlow, this.potBg, this.potIcon, this.potLearn, this.potArc, this.potDot, this.potNum]);
    c.add(face);
    this.bindTap(c, POT_HIT, () => {
      const gs = this.gs;
      if (gs && gs.potions && this.gameRunning()) gs.potions.tap();
    }, face);
    this.potBtn = c;

    const g = this.add.container(c.x, c.y + GROW_DY).setVisible(false);
    const bg = this.add.graphics();
    bg.fillStyle(0x0d1526, 0.92).fillRoundedRect(-GROW_W / 2, -GROW_H / 2, GROW_W, GROW_H, GROW_H / 2);
    bg.lineStyle(2, HEX.gold, 0.85).strokeRoundedRect(-GROW_W / 2, -GROW_H / 2, GROW_W, GROW_H, GROW_H / 2);
    const t = this.add.text(0, 0, '强化', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    const gface = this.add.container(0, 0, [bg, t]);
    g.add(gface);
    this.bindTap(g, { w: GROW_W + GROW_PAD * 2, h: GROW_H + GROW_PAD }, () => {
      const gs = this.gs;
      if (gs && gs.potions && this.gameRunning()) gs.openPotions();
    }, gface);
    this.growBtn = g;
  }

  updatePotions() {
    const gs = this.gs, po = gs && gs.potions;
    const on = !!po && po.on && (po.n > 0 || po.wait > 0); // 一点都没有就不占地方
    this.potBtn.setVisible(on);
    this.growBtn.setVisible(on && po.canSpend);
    if (!on) return;
    const p = gs.player, ready = po.n > 0 && po.wait <= 0 && !p.noHeal;
    const learn = po.hold && po.n > 0;
    const rest = p.hp >= p.stats.maxHp && !learn ? 0.6 : 1; // 满血时用不上，变淡一点
    this.potIcon.setVisible(!learn);
    this.potLearn.setVisible(learn);
    this.potBtn.setAlpha(rest);
    this.growBtn.setAlpha(rest);
    this.potIcon.setAlpha(ready ? 1 : 0.4);
    this.potNum.setText(String(po.n));
    // 血少、又有得喝：亮起来提醒（按血量深浅，不闪）
    this.potGlow.setAlpha(ready ? Math.max(0, 0.6 - p.hp / p.stats.maxHp) : 0);
    const a = this.potArc.clear();
    if (po.wait > 0) a.lineStyle(4, HEX.hp, 0.9).beginPath().arc(0, 0, POT_R - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, po.wait / POTION.gap), false).strokePath();
  }

  updateEconomy(run) {
    const g = Save.gold;
    if (g !== this.shownGold) {
      this.shownGold = g;
      this.goldText.setText(shortNum(g));
      fitText(this.goldText, 74);
    }
    const gs = this.gs;
    const cost = gs.clearCost;
    const cd = run.clearCd > 0;
    const poor = !cd && g < cost && !gs.trial;
    const can = !cd && !poor;
    const state = cd ? 'cd' : poor ? 'poor' : 'ready';
    if (state !== this.clearBgState) {
      this.clearBgState = state;
      this.clearBg.setTexture(can ? 'hud4-clear-ready' : 'hud4-clear-off').setDisplaySize(CLEAR_W, CLEAR_H);
    }
    this.clearCostText.setText(gs.trial ? '免费' : String(cost)).setColor(poor ? '#ff7a7a' : '#fff8eb');
    this.clearCdText.setVisible(cd).setText(cd ? String(Math.ceil(run.clearCd)) : '');
    this.clearLabel.setVisible(!cd).setColor(can ? '#ffd98a' : '#b7c4dd');
    this.clearCostText.setVisible(!cd);
    this.clearCoin.setVisible(!cd && !gs.trial);
    this.clearGlow.setAlpha(can ? 0.14 + 0.05 * Math.sin(this.time.now / 300) : 0);
  }
}
