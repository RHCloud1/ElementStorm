// 角色（设计指导 v2 §6，ES-CHAR-01）：起始元素之外的第二个选择维度——先选角色，再选起始元素；角色不锁元素。
// 每个角色：专属被动 + 特殊资源（HUD 显示）。第一批 3 个取自蓝图 6.1（机制最独立、和现有系统接得上的），外加默认的「漫游者」。
// 专精（2～3 个方向）、专属终极、挑战线 → ES-CHAR-02 及以后；付费角色的专属能力（吸血、主动闪避 D4）框架上可以挂，内购暂缓（D2）。
// 数值都是试验值（REVIEW），由负责人 / Codex 定；效果代码在 systems/character.js。desc 写给玩家看。
import { HEX } from './palette.js';

export const CHARACTERS = {
  wanderer: {
    name: '漫游者', color: 0xc8c4d8, icon: '漫',
    desc: '没有专属机制，适合熟悉各元素',
    resource: null,
  },
  thunderwalker: {
    name: '雷行者', color: HEX.thunder, icon: '雷', forSale: true, // D17：晶核招募（旧：unlock { stage: 1 }，旧档迁移时按它补成已拥有）
    robe: { hue: 218, sat: 1, light: 1.12 },                          // 袍子颜色（systems/hero-art.js），等单独原画
    brief: ['跑动攒电，满了就', '超载：出招更快，', '还自动劈雷'], // 商城卡片用的短介绍（手动分行，每行最多 9 个字）
    desc: '移动积累电能，满了进入超载：技能冷却 -25%，每 0.5 秒向附近敌人劈一道闪电，持续 5 秒。移速 +8%',
    resource: { name: '电能', max: 100 },
    perPx: 1 / 12, overload: 5, cdMul: 0.75, boltEvery: 0.5, boltRange: 320, boltDmg: 14, boltPerLevel: 0.15, speedMul: 1.08,
  },
  frostknight: {
    name: '寒霜骑士', color: HEX.ice, icon: '霜', forSale: true, // 旧：unlock { stage: 2 }
    robe: { hue: 192, sat: 0.9, light: 1.22, lift: 0.03 },
    brief: ['冻住敌人得到霜甲，', '挨打时抵掉一次，', '并震出寒潮'],
    desc: '冻住敌人时获得一层霜甲（最多 4 层），受到伤害时消耗一层完全抵挡，并震出寒潮让周围敌人叠两层寒冷。技能命中有 10% 几率叠一层寒冷。最大生命 +20',
    resource: { name: '霜甲', max: 4 },
    gap: 0.3, novaR: 170, novaChill: 2, chillChance: 0.1, hpAdd: 20,
  },
  abyssal: {
    name: '深渊使徒', color: HEX.voidEl, icon: '渊', forSale: true, // 旧：unlock { stage: 3 }
    robe: { hue: 348, sat: 0.82, light: 0.86 },
    brief: ['血越少伤害越高：', '半血 +35%，', '最高 +70%'],
    desc: '生命越低，伤害越高。半血时 +35%，最高 +70%。最大生命 −15%', // T-063（Codex D20）统一文案，公式不变
    detail: '伤害加成 = 已损失生命比例 × 70%，按 5% 一档就近取值：剩 90% 生命 +5%、剩 80% +15%、半血 +35%、接近 0 时 +70%；回血后加成跟着降', // 角色页 / 图鉴详情用
    resource: { name: '深渊' },
    perMissing: 0.7, hpMul: 0.85, step: 0.05,
  },
  // T-087（负责人 12-22 同意；docs/design-t085-magnet.md 周期方案，数值 REVIEW）：pickup 基础拾取半径（磁石 / 天赋照常乘在它上面，不影响脉冲）；
  // 每实际移动 every 像素放一次脉冲，半径 pulseR，每 5 级 +pulseStep，最多 pulseMax；一次新吸到 overAt 枚经验晶体 → 加速 overSpeed 持续 overTime 秒（不叠加）
  // 负责人 12-24：「自动吸附全图的经验，也就是一击杀就能吃到经验，无限距离；现在这个更像是个满级磁铁，而不是那个磁铁道具」→ full：
  //   经验和金币一掉出来就飞向主角，不看距离（fly：起步速度 / 加速度 / 最高速度，屏幕边上约 0.4 秒到手）；每吃满 need 枚经验晶体过载一次，过载期间不攒。
  //   full 改成 false = 上面 T-087 的脉冲方案，代码都留着
  magnetar: {
    name: '拾荒者·磁环', color: 0xa88bff, icon: '磁', forSale: true,
    full: true, fly: { start: 900, accel: 4000, max: 2400 }, need: 40,
    robe: { hue: 262, sat: 0.2, light: 1.38, lift: 0.09 },
    brief: ['打死的怪不管多远，', '经验和金币都会', '自己飞过来'],
    desc: '不用捡经验：不管多远，怪一死，经验和金币就自己飞到身上。每吃满 40 枚经验晶体，移速 +15%，持续 2 秒',
    resource: { name: '磁能' },
    pickup: 150, every: 600, pulseR: 300, pulseStep: 20, pulseMax: 450, overAt: 12, overSpeed: 1.15, overTime: 2,
  },
};

export const CHARACTER_IDS = Object.keys(CHARACTERS);

// D17：出售的角色要用晶核招募（Save.buyChar），其余（漫游者）免费；所有角色都能在训练场免费试用
export function isCharUnlocked(id, save) {
  const c = CHARACTERS[id];
  if (!c) return false;
  if (!c.forSale) return true;
  return !!(save.ownsChar && save.ownsChar(id));
}

export function charUnlockText(id, save) {
  const c = CHARACTERS[id];
  if (!c || !c.forSale) return '';
  return save ? `招募 ${save.charPrice()} 晶核` : '晶核招募';
}

// 当前选择的角色（没解锁 / 不存在时退回漫游者）
export function equippedChar(save) {
  const id = save.data.lastChar;
  return id && isCharUnlocked(id, save) ? id : 'wanderer';
}
