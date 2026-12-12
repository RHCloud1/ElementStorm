// 结算界面：死亡或通关后显示本局数据。通关：下一关 / 再打一次 / 主菜单；失败：复活 / 再来一局 / 主菜单。
// 复活：花金币（每局最多 2 次，价格见 config/economy.js REVIVE），满血 + 清屏冲击波 + 无敌继续这一局。
// 启动参数：{ victory, time, kills, level, gold, stage, reward, hasNext, reviveCost, wallet, onRevive(), onRestart(), onNext(), onMenu() }
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { Sound } from '../systems/sound.js';
import { HEX, CSS } from '../config/palette.js';
import { formatTime } from '../core/math.js';

const ADD = Phaser.BlendModes.ADD;

export class GameOverScene extends Phaser.Scene {
  constructor() {
    super('GameOver');
  }

  create(data) {
    const cx = GAME_WIDTH / 2;
    Sound.play(data.victory ? 'victory' : 'defeat');
    const accent = data.victory ? HEX.uiAccent : HEX.hp;
    const accentCss = data.victory ? CSS.uiAccent : CSS.hp;

    const backdrop = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.86).setOrigin(0, 0).setAlpha(0);
    this.tweens.add({ targets: backdrop, alpha: 1, duration: 300 });

    this.add.image(cx, 380, 'glow').setTint(accent).setBlendMode(ADD).setScale(4, 1.6).setAlpha(0.16);
    this.add.text(cx, 380, data.victory ? '通 关 ！' : '你 倒 下 了', {
      fontFamily: FONT, fontSize: '66px', fontStyle: 'bold', color: accentCss,
    }).setOrigin(0.5).setPadding(30).setShadow(0, 0, accentCss, 24, false, true);
    if (data.stage) {
      this.add.text(cx, 300, `第 ${data.stage.n} 关 · ${data.stage.title}`, {
        fontFamily: FONT, fontSize: '28px', color: CSS.uiDim,
      }).setOrigin(0.5);
    }

    // 数据面板
    const panelY = 610;
    this.add.rectangle(cx, panelY, 560, 320, HEX.uiPanel, 0.92).setStrokeStyle(2, HEX.uiBorder, 1);
    const rw = data.reward;
    const stats = [
      ['存活时间', formatTime(data.time)],
      ['击杀数量', String(data.kills)],
      ['达到等级', String(data.level)],
      ['本局金币', rw && rw.clear
        ? `+${(data.gold || 0) + rw.total}（通关 ${rw.clear}${rw.first ? ' 首通×2' : ''}）`
        : `+${data.gold || 0}（持有 ${data.wallet ?? 0}）`],
    ];
    stats.forEach(([k, v], i) => {
      const y = panelY - 105 + i * 70;
      this.add.text(cx - 220, y, k, { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0, 0.5);
      this.add.text(cx + 220, y, v, {
        fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiText,
      }).setOrigin(1, 0.5);
    });

    // 通关解锁了新主武器
    if (rw && rw.unlocks && rw.unlocks.length) {
      this.add.text(cx, panelY + 190, `解锁新的起始元素：${rw.unlocks.join('、')}（主菜单更换）`, {
        fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.uiAccent,
      }).setOrigin(0.5).setPadding(10).setShadow(0, 0, CSS.uiAccent, 10, false, true);
    }
    const openedAt = this.time.now;
    // 复活按钮（金色，最显眼）：金币不够时变灰
    let y0 = 880;
    if (data.reviveCost !== null && data.reviveCost !== undefined && data.onRevive) {
      const can = (data.wallet ?? 0) >= data.reviveCost;
      const rb = this.add.container(cx, y0);
      const rg = this.add.image(0, 0, 'glow').setTint(HEX.gold).setBlendMode(ADD).setScale(3.4, 1.2).setAlpha(can ? 0.28 : 0.06);
      const rbg = this.add.rectangle(0, 0, 440, 110, HEX.uiPanel2, 1).setStrokeStyle(3, can ? HEX.gold : HEX.uiBorder, 1);
      const coin = this.add.image(-150, 0, 'coin').setScale(1.4).setAlpha(can ? 1 : 0.4);
      const rl = this.add.text(20, 0, `复活  ${data.reviveCost}`, {
        fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: can ? CSS.gold : CSS.uiDim,
      }).setOrigin(0.5).setPadding(16);
      if (can) rl.setShadow(0, 0, CSS.gold, 12, false, true);
      rb.add([rg, rbg, coin, rl]);
      if (!can) rb.add(this.add.text(0, 72, '金币不足', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0.5));
      rb.setSize(440, 110).setInteractive({ useHandCursor: can });
      let ra = false;
      rb.on('pointerdown', () => { if (can) { ra = true; rb.setScale(0.97); } });
      rb.on('pointerout', () => { ra = false; rb.setScale(1); });
      rb.on('pointerup', () => {
        rb.setScale(1);
        if (!ra || this.time.now - openedAt < 400) return;
        ra = false;
        data.onRevive();
      });
      this.reviveBtn = rb;
      y0 += 140;
    }

    // 按钮：描边胶囊 + 内发光
    const btn = this.add.container(cx, y0);
    const glow = this.add.image(0, 0, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.2, 1.1).setAlpha(0.18);
    const bg = this.add.rectangle(0, 0, 400, 104, HEX.uiPanel2, 1).setStrokeStyle(3, HEX.uiAccent, 1);
    const label = this.add.text(0, 0, data.victory && data.hasNext ? '下一关' : '再来一局', {
      fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(18).setShadow(0, 0, CSS.uiAccent, 12, false, true);
    btn.add([glow, bg, label]);
    btn.setSize(400, 104).setInteractive({ useHandCursor: true });
    this.tweens.add({ targets: glow, alpha: 0.32, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    let armed = false;
    btn.on('pointerdown', () => { armed = true; btn.setScale(0.97); });
    btn.on('pointerout', () => { armed = false; btn.setScale(1); });
    btn.on('pointerup', () => {
      btn.setScale(1);
      if (!armed || this.time.now - openedAt < 400) return;
      armed = false;
      if (data.victory && data.hasNext && data.onNext) data.onNext();
      else data.onRestart();
    });

    // 次要按钮：通关时"再打一次"，以及"主菜单"（选关、换主武器）
    let y2 = y0 + 125;
    if (data.victory && data.hasNext) {
      this.smallButton(cx, y2, '再打一次', () => data.onRestart(), openedAt);
      y2 += 96;
    }
    if (data.onMenu) this.smallButton(cx, y2, '主菜单', () => data.onMenu(), openedAt);
  }

  smallButton(x, y, text, fn, openedAt) {
    const b2 = this.add.container(x, y);
    const bg2 = this.add.rectangle(0, 0, 320, 76, HEX.uiPanel, 0.9).setStrokeStyle(2, HEX.uiBorder, 1);
    const l2 = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0.5);
    b2.add([bg2, l2]);
    b2.setSize(320, 76).setInteractive({ useHandCursor: true });
    let armed2 = false;
    b2.on('pointerover', () => bg2.setStrokeStyle(2, HEX.uiAccent, 1));
    b2.on('pointerdown', () => { armed2 = true; b2.setScale(0.97); });
    b2.on('pointerout', () => { armed2 = false; b2.setScale(1); bg2.setStrokeStyle(2, HEX.uiBorder, 1); });
    b2.on('pointerup', () => {
      b2.setScale(1);
      if (!armed2 || this.time.now - openedAt < 400) return;
      armed2 = false;
      fn();
    });
    return b2;
  }
}
