// 敌人数值与刷怪时间表。P3 会扩充更多敌人、精英和 Boss。
// eye：发光眼睛的颜色，死亡碎屑也用这个颜色；anim：待机动画（squash 软泥伸缩 / flap 扇翅）
// elementMul（可选）：元素抗性 / 弱点倍数，例如 { fire: 0.5, water: 1.5 } = 火伤减半、水伤 ×1.5（P3 关卡新怪使用）
import { HEX } from './palette.js';

export const ENEMIES = {
  slime: {
    name: '史莱姆', texture: 'slime',
    hp: 22, speed: 70, damage: 8, radius: 20, xp: 2,   // 血量加厚：不再一碰就死，控制效果看得见
    knockbackResist: 0,       // 0 = 完全吃击退，1 = 免疫
    eye: HEX.eyeAcid, anim: 'squash',
  },
  bat: {
    name: '蝙蝠', texture: 'bat',
    hp: 12, speed: 135, damage: 6, radius: 18, xp: 1,
    knockbackResist: 0,
    group: 4,                 // 成群出现
    eye: HEX.eyeBlood, anim: 'flap',
  },
};

// 刷怪时间表：time 秒以后使用这一段，rate = 每秒刷新只数（段内随时间线性增长到 rateEnd）
export const SPAWN_TABLE = [
  { time: 0,   rate: 1.0, rateEnd: 2.0, types: [['slime', 1]] },
  { time: 60,  rate: 2.0, rateEnd: 3.5, types: [['slime', 3], ['bat', 1]] },
  { time: 180, rate: 3.5, rateEnd: 5.5, types: [['slime', 2], ['bat', 2]] },
  { time: 360, rate: 5.5, rateEnd: 8.0, types: [['slime', 1], ['bat', 2]] },
  { time: 600, rate: 8.0, rateEnd: 10,  types: [['slime', 1], ['bat', 1]] },
];

// 敌人血量随时间增长的倍率
export function enemyHpMul(t) {
  return 1 + t / 150; // 5 分钟 ×3（R2.3 从 /90 放缓）
}

export const SPAWN_MARGIN = 60;   // 在屏幕外多远刷出
export const RECYCLE_FACTOR = 1.6; // 离玩家超过"刷怪圈半径 × 此值"的敌人移到玩家前方重新出现
