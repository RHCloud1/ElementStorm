// HUD：暗角、经验条、等级、计时、击杀数、玩家脚下血条。只读取 GameScene 的状态，不修改。
import { GAME_WIDTH, GAME_HEIGHT, RUN_DURATION, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { formatTime } from '../core/math.js';
import { ENEMIES } from '../config/enemies.js';
import { ELEMENTS } from '../config/elements.js';

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

// "土属性 · 抗 电 毒 · 弱 水"
function elementLine(def) {
  const parts = [];
  if (def.element && ELEMENTS[def.element]) parts.push(`${ELEMENTS[def.element].name}属性`);
  const m = def.elementMul || {};
  const name = (k) => (ELEMENTS[k] ? ELEMENTS[k].name : k);
  const res = Object.keys(m).filter((k) => m[k] < 1).map(name);
  const weak = Object.keys(m).filter((k) => m[k] > 1).map(name);
  if (res.length) parts.push(`抗 ${res.join(' ')}`);
  if (weak.length) parts.push(`弱 ${weak.join(' ')}`);
  return parts.join(' · ');
}

const XP_BAR_H = 10;
const HP_BAR_W = 64;
const HP_BAR_H = 7;
const ADD = Phaser.BlendModes.ADD;

export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  create() {
    this.gs = this.scene.get('Game');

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
    this.bossName = this.add.text(GAME_WIDTH / 2, 150, '', {
      fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.eyeEmber,
    }).setOrigin(0.5).setPadding(12).setShadow(0, 0, CSS.eyeEmber, 10, false, true).setVisible(false);
    this.bossBg = this.add.rectangle(GAME_WIDTH / 2, 186, bw + 6, 20, HEX.void, 0.9).setStrokeStyle(2, HEX.eyeEmber, 0.8).setVisible(false);
    this.bossFill = this.add.rectangle(60, 186, bw, 14, HEX.hp, 1).setOrigin(0, 0.5).setVisible(false);
    this.bossW = bw;
    // 元素属性 / 抗性 / 弱点（用户：不同元素的 Boss）
    this.bossInfo = this.add.text(GAME_WIDTH / 2, 222, '', {
      fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0.5).setPadding(8).setStroke(CSS.void, 5).setVisible(false);
    this.warnSub = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.32 + 70, '', {
      fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0.5).setPadding(10).setStroke(CSS.void, 6).setVisible(false);
    // Boss 冻结条（韧性：冻结效果先累计，满了才冻结）
    this.bossFrost = this.add.rectangle(60, 200, bw, 5, HEX.ice, 1).setOrigin(0, 0.5).setVisible(false);
    this.warnText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.32, 'BOSS 来袭', {
      fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: CSS.hp,
    }).setOrigin(0.5).setPadding(30).setShadow(0, 0, CSS.hp, 24, false, true).setVisible(false);
  }

  update(time, deltaMs) {
    const gs = this.gs;
    if (!gs || !gs.run || !gs.player) return;
    const run = gs.run;
    const p = gs.player;

    const k = Math.min(1, run.xp / run.xpNext);
    this.xpFill.scaleX = k;
    this.xpTip.x = GAME_WIDTH * k;
    this.levelText.setText(String(run.level));
    this.timeText.setText(formatTime(Math.min(run.time, RUN_DURATION)));
    this.killText.setText(String(run.kills));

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
    const frost = showBoss && boss.frostMax > 0 ? boss.frost / boss.frostMax : 0;
    this.bossFrost.setVisible(frost > 0);
    if (frost > 0) this.bossFrost.scaleX = Math.min(1, frost);
    const warn = bd ? bd.warnT : 0;
    this.warnText.setVisible(warn > 0);
    this.warnSub.setVisible(warn > 0);
    if (warn > 0 && this.warnFor !== bd.nextBossId) {
      // 预告：下一个 Boss 的名字和弱点
      this.warnFor = bd.nextBossId;
      const def = ENEMIES[bd.nextBossId];
      this.warnSub.setText(`${def.name} · ${elementLine(def)}`).setColor(cssOf(def.color ?? HEX.eyeEmber));
    }
    if (warn > 0) this.warnText.setAlpha(0.55 + 0.45 * Math.abs(Math.sin(time / 160))).setScale(1 + 0.04 * Math.sin(time / 120));

    if (this.lastHp !== null && p.hp < this.lastHp - 0.5) this.hurt.setAlpha(0.55);
    this.lastHp = p.hp;
    if (this.hurt.alpha > 0) this.hurt.setAlpha(Math.max(0, this.hurt.alpha - (deltaMs / 1000) * 1.8));
  }
}
