// 首局条件教学（T-055，Codex D19 §C）：一次性文字提示，只在第一次碰到对应情况时出现，点一下关掉（8 秒后自己收起）。
//   slots    在场技能满了 → 两个满级技能融合可腾出一格
//   elements 累计元素满了 → 融合腾格也不会再出新元素（起始技能另算）
//   main     开局几秒后还没按过主角按钮 → 告诉玩家右下角有个按钮（ES-MAIN-01，12-24）
//   spec     第一次出现觉醒卡 → 觉醒和融合共用卡位、一局有上限（选卡页关掉、游戏继续后才提示，不盖住卡）
//   blink    第一次有怪瞬移到身边（雷灵 / 暗影）→ 带着光能提前看到落点、能照住它（ES-COUNTER-01）
//   endless  第一次进无尽（独立 / 通关续战）→ 研修材料按坚持时长发放、结束时入账（开场横幅之后）
// 规则：一次一条（排队）；游戏暂停（选卡 / 暂停 / 主动教学）时不出、已出的先藏起来；主动专精教学待播放时让它先；不暂停战斗、不强制合成。
// T-057（Codex D20）：开场横幅、发现提示、结算页还在时也等；显示前再核一次容量（不成立就丢掉、不记已看）；
//   在场满和累计满同时成立时只提示累计满（融合腾格也出不了新元素，不引导无效融合）；文案按 Codex 给的两行。
// 状态存 Save.data.seenTips（和主动教学 seenActiveTips 并列）；出现即记已看（跳过 / 续局 / 重开都不再出）。训练场不出、不记。
// 测试脚本：gs.firstTips.queue / cur / want(key)；HudScene.firstTip（容器）/ closeFirstTip()。
/**
 * @module M07
 * @feature ES-TIPS-01
 * @owner Claude（主要开发者，直接推 main；文案 Codex 复核）
 * @status REVIEW
 * @contract 见文件头
 * @depends GameScene.update / openLevelUp, HudScene.showFirstTip, UpgradeSystem.capStatus
 * @verify tools/test/check-first-tips.mjs
 * @evidence pending
 * @completed pending
 */
import { REGALIA } from '../config/regalia.js';
import { Save } from './save.js';
import { TIER_EVERY } from '../config/endless.js';

const MAIN_DELAY = 6;      // 开局几秒后提示主角按钮：等第一批怪走近，按下去才看得出用处
const ENDLESS_DELAY = 4.5; // 开场横幅约 4 秒，之后再提示

export const FIRST_TIPS = {
  main: (gs) => (gs.run.regalia ? `圣器「${REGALIA[gs.run.regalia].name}」给的主动按钮「${gs.actives.main.name}」\n右下角亮着就能按，起始技能越升级它越强` : `主角技能自带主动按钮「${gs.actives.main.name}」\n右下角亮着就能按，越升级越强`),
  slots: () => '技能栏已满\n按配方融合满级技能，腾出一格',
  elements: (gs) => `这一局的新元素学满了\n${gs.upgrades.capMore().todo}`,
  spec: (gs) => `满级技能可以融合，也可以觉醒\n本局最多觉醒 ${gs.upgrades.capStatus().specs[1]} 个，选定后不可换`,
  endless: () => `无尽每 ${TIER_EVERY} 分钟获得材料\n本局结束时入账`,
  blink: (gs) => `${gs.behaviors.blinkName}会瞬移到你身边\n带着光能先看到落点，还能照住它`,
};

// 显示前再核一次：容量类提示要条件还成立（累计满优先于在场满）
function stillTrue(gs, key) {
  if (key === 'slots') return gs.upgrades.capStatus().blocked === 'slots' && gs.upgrades.capMore().frees; // 腾不出格子就不教
  if (key === 'elements') return gs.upgrades.capStatus().blocked === 'elements';
  if (key === 'main') return !!gs.actives.main && !gs.actives.stats.uses; // 已经自己按过了就不用说
  return true;
}

export class FirstTips {
  constructor(gs) {
    this.gs = gs;
    this.queue = [];
    this.cur = null;
    this.checkT = 0;
    this.enabled = !gs.trial;
  }

  seen(key) {
    return !!(Save.data.seenTips && Save.data.seenTips[key]);
  }

  // 碰到了某个情况：没看过就排队
  want(key) {
    if (!this.enabled || this.seen(key) || this.cur === key || this.queue.includes(key)) return;
    this.queue.push(key);
  }

  // GameScene.update 每帧调（游戏暂停时不会调到）
  update(dt) {
    if (!this.enabled) return;
    const gs = this.gs;
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 0.5;
      const st = gs.upgrades.capStatus();
      if (gs.actives.main && gs.run.time >= MAIN_DELAY && !gs.actives.stats.uses) this.want('main');
      if (st.blocked === 'elements') this.want('elements');
      else if (st.blocked === 'slots') this.want('slots');
      if (gs.run.endless && gs.run.time - (gs.run.endlessAt || 0) >= ENDLESS_DELAY) this.want('endless');
      if (gs.behaviors && gs.behaviors.blinkName) this.want('blink');
    }
    if (this.cur || !this.queue.length || gs.activeTip || !gs.player.alive || gs.run.over) return; // 主动专精教学先播；死亡那一帧不出
    const hud = gs.scene.get('Hud');
    if (!hud || !hud.showFirstTip || hud.resultMode || hud.banner || hud.discoverT > 0 || hud.discoverQueue.length) return; // 横幅 / 发现提示 / 结算页让位
    let key = null;
    while (this.queue.length && !key) { const k = this.queue.shift(); if (stillTrue(gs, k)) key = k; } // 不成立的丢掉，不记已看
    if (!key) return;
    const seen = Save.data.seenTips || (Save.data.seenTips = {});
    seen[key] = 1;
    Save.markDirty();
    this.cur = key;
    this.shown = (this.shown || 0) + 1; // 测试读取
    hud.showFirstTip(FIRST_TIPS[key](gs), () => { this.cur = null; });
  }
}
