// 全局常量与基础数值。逻辑代码里不要写死数字，统一放这里或其他 config 文件。
// 颜色统一来自 palette.js（由 tools/art/palette.py 生成）。
import { HEX, CSS } from './palette.js';

export const GAME_WIDTH = 720;
export const GAME_HEIGHT = 1280;

export const COLORS = {
  background: HEX.void,
  text: CSS.uiText,
  textDim: CSS.uiDim,
  hp: HEX.hp,
  hpBack: HEX.hpBack,
  xp: HEX.xp,
  panel: HEX.uiPanel,
  panelBorder: HEX.uiBorder,
  accent: HEX.uiAccent,
};

export const FONT = 'system-ui, -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif';

// 氛围
export const ATMOSPHERE = {
  lightRadius: 300,      // 玩家周围柔光半径
  lightAlpha: 0.16,
  vignetteAlpha: 1,
};

// 绘制层级
export const DEPTH = {
  ground: 0,
  light: 5,
  shadow: 8,
  gem: 10,
  enemy: 20,
  player: 30,
  projectile: 40,
  effect: 50,
  damageText: 60,
  joystick: 100,
};

// 玩家基础属性（被动道具、角色、天赋在此基础上加成）
export const PLAYER_BASE = {
  radius: 24,
  maxHp: 100,
  moveSpeed: 230,        // 像素/秒
  pickupRadius: 120,     // 经验球开始被吸过来的距离（更大的范围以后由角色能力/角色升级提供）
  regen: 0,              // 每秒回血
  damageMul: 1,
  cooldownMul: 1,
  areaMul: 1,
  projectileBonus: 0,
  critChance: 0,         // 暴击率（元素技能直接命中时判定）
  critMul: 1.5,          // 暴击伤害倍数
  xpMul: 1,              // 经验获取倍数
  invulnTime: 0.5,       // 受伤后无敌秒数
};

export const LIMITS = {
  maxEnemies: 260,       // 同屏敌人上限
  maxProjectiles: 120,
  maxGems: 400,
  maxDamageTexts: 40,
  learningSlots: 3,       // 元素技能"学习格"：同时最多 3 个没升满的元素技能，升满后腾出格子才能学新的（不硬性限制总数）
                          // 属性被动不限格子，可以全部选满
  maxDt: 0.05,           // 单帧最大时间步长（秒），防止卡顿后瞬移
};

export const SPATIAL_CELL = 64; // 空间网格格子大小（像素）

export const JOYSTICK = {
  radius: 90,            // 摇杆底座半径
  knobRadius: 40,
  deadZone: 8,
};

// 升到 level+1 需要的经验
export function xpToNext(level) {
  return Math.floor(5 + (level - 1) * 3.5 + Math.pow(level - 1, 1.55)); // R2.3 前期升级更快
}

export const RUN_DURATION = 15 * 60; // 一局时长（秒）
