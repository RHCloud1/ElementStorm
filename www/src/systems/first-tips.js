// 首局条件教学（T-055，Codex D19 §C）：一次性文字提示，只在第一次碰到对应情况时出现，点一下关掉（8 秒后自己收起）。
//   slots    在场技能满了 → 两个满级技能融合可腾出一格
//   elements 累计元素满了 → 融合腾格也不会再出新元素（起始技能另算）
//   spec     第一次出现专精卡 → 专精和融合共用卡位、一局有上限（选卡页关掉、游戏继续后才提示，不盖住卡）
//   endless  第一次进无尽（独立 / 通关续战）→ 研修材料按坚持时长发放、结束时入账（开场横幅之后）
// 规则：一次一条（排队）；游戏暂停（选卡 / 暂停 / 主动教学）时不出、已出的先藏起来；主动专精教学待播放时让它先；不暂停战斗、不强制合成。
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
import { Save } from './save.js';
import { MATERIALS, TIER_EVERY, firstTierMinute } from '../config/endless.js';

const ENDLESS_DELAY = 4.5; // 开场横幅约 4 秒，之后再提示

export const FIRST_TIPS = {
  slots: () => '在场技能满了：两个满级技能可以融合，腾出一格再学新元素',
  elements: () => '累计元素满了：之后融合腾出格子也不会再出新元素（起始技能另算）',
  spec: (gs) => `专精卡和融合卡共用卡位；一局最多 ${gs.upgrades.capStatus().specs[1]} 个专精，选了不能换`,
  endless: () => `无尽挑战：坚持满 ${TIER_EVERY} 分钟起每 ${TIER_EVERY} 分钟发研修材料（${Object.keys(MATERIALS).map((m) => `${MATERIALS[m].short} ${firstTierMinute(m)} 分钟起`).join('、')}），结束时入账`,
};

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
      if (st.blocked === 'slots') this.want('slots');
      else if (st.blocked === 'elements') this.want('elements');
      if (gs.run.endless && gs.run.time - (gs.run.endlessAt || 0) >= ENDLESS_DELAY) this.want('endless');
    }
    if (this.cur || !this.queue.length || gs.activeTip) return; // 主动专精教学先播
    const hud = gs.scene.get('Hud');
    if (!hud || !hud.showFirstTip) return;
    const key = this.queue.shift();
    const seen = Save.data.seenTips || (Save.data.seenTips = {});
    seen[key] = 1;
    Save.markDirty();
    this.cur = key;
    this.shown = (this.shown || 0) + 1; // 测试读取
    hud.showFirstTip(FIRST_TIPS[key](gs), () => { this.cur = null; });
  }
}
