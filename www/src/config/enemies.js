// 敌人数值与刷怪时间表。P3 会扩充更多敌人、精英和 Boss。
// eye：发光眼睛的颜色，死亡碎屑也用这个颜色；anim：待机动画（squash 软泥伸缩 / flap 扇翅）
// elementMul（可选）：元素抗性 / 弱点倍数，例如 { fire: 0.5, water: 1.5 } = 火伤减半、水伤 ×1.5（P3 关卡新怪使用）
import { HEX } from './palette.js';

export const ENEMIES = {
  slime: {
    name: '史莱姆', texture: 'slime',
    hp: 114, speed: 70, damage: 8, radius: 20, xp: 9,   // 血量（用户：小兵血量翻三倍 38→114）
    knockbackResist: 0,       // 0 = 完全吃击退，1 = 免疫
    eye: HEX.eyeAcid, anim: 'squash',
  },
  bat: {
    name: '蝙蝠', texture: 'bat',
    hp: 60, speed: 135, damage: 6, radius: 18, xp: 6,
    knockbackResist: 0,
    group: 4,                 // 成群出现
    eye: HEX.eyeBlood, anim: 'flap',
  },
  // Boss（不在刷怪表里，由 systems/bosses.js 按时间生成）。
  // 元素 Boss（用户：土 Boss 抗电、水 Boss 抗火怕电…）：element = 属性，elementMul = 各元素伤害倍数（<1 抗性，>1 弱点），
  // color = HUD / 特效主色。控制抗性：免疫击飞 / 眩晕；冻结走冻结条（config/bosses.js TENACITY.boss）
  golem: {
    name: '石巨人', texture: 'golem', boss: true, element: 'earth', color: HEX.earth,
    hp: 2500, speed: 55, damage: 20, radius: 62, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    elementMul: { thunder: 0.5, poison: 0.6, water: 1.4 },  // 土：绝缘抗电、岩石抗毒；怕水（泥化）
    eye: HEX.eyeEmber,
  },
  tidejelly: {
    name: '潮渊水母', texture: 'tidejelly', boss: true, element: 'water', color: HEX.eyeTide,
    hp: 2300, speed: 62, damage: 18, radius: 60, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    alwaysWet: true,                                         // 身上一直潮湿 → 电系优先锁定、可触发传导
    elementMul: { fire: 0.5, water: 0.3, thunder: 1.6 },    // 水：抗火、几乎免疫水；怕电
    eye: HEX.eyeTide,
  },
  magmafiend: {
    name: '熔岩魔', texture: 'magmafiend', boss: true, element: 'fire', color: HEX.eyeMagma,
    hp: 2700, speed: 58, damage: 22, radius: 64, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    elementMul: { fire: 0.3, poison: 0.7, water: 1.5, ice: 1.4 }, // 火：几乎免疫火（含灼烧）、抗毒；怕水和冰
    eye: HEX.eyeMagma,
  },
};

// 刷怪时间表（数量比最初 ×1.3：用户要怪多一点、经验多一点）：time 秒以后使用这一段，rate = 每秒刷新只数（段内随时间线性增长到 rateEnd）
export const SPAWN_TABLE = [
  { time: 0,   rate: 1.3, rateEnd: 2.6, types: [['slime', 1]] },
  { time: 60,  rate: 2.6, rateEnd: 4.5, types: [['slime', 3], ['bat', 1]] },
  { time: 180, rate: 4.5, rateEnd: 7.2, types: [['slime', 2], ['bat', 2]] },
  { time: 360, rate: 7.2, rateEnd: 10.4, types: [['slime', 1], ['bat', 2]] },
  { time: 600, rate: 10.4, rateEnd: 13.0,  types: [['slime', 1], ['bat', 1]] },
];

// 敌人血量随时间增长的倍率
export function enemyHpMul(t) {
  // 后期加速变强（用户：后期怪的强度增加一点，不然一个技能就够了）：5 分钟 ×4.5、8 分钟 ×8、10 分钟 ×10
  return 1 + t / 120 + (t / 300) ** 2;
}

// 敌人接触伤害随时间增长的倍率（10 分钟 ×2）
export function enemyDmgMul(t) {
  return 1 + t / 600;
}

export const SPAWN_MARGIN = 60;   // 在屏幕外多远刷出
export const RECYCLE_FACTOR = 1.6; // 离玩家超过"刷怪圈半径 × 此值"的敌人移到玩家前方重新出现
