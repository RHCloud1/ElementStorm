// 全局常量与基础数值。逻辑代码里不要写死数字，统一放这里或其他 config 文件。

export const GAME_WIDTH = 720;
export const GAME_HEIGHT = 1280;

export const COLORS = {
  background: 0x0d0f1a,
  ground: 0x1b2a1f,
  groundDot: 0x23382a,
  text: '#ffffff',
  textDim: '#8a90b0',
  hp: 0xff4d5e,
  xp: 0x4fc3ff,
  panel: 0x161a2e,
  panelBorder: 0x3a4170,
};

// 绘制层级
export const DEPTH = {
  ground: 0,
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
  pickupRadius: 110,     // 经验球开始被吸过来的距离
  regen: 0,              // 每秒回血
  damageMul: 1,
  cooldownMul: 1,
  areaMul: 1,
  projectileBonus: 0,
  invulnTime: 0.5,       // 受伤后无敌秒数
};

export const LIMITS = {
  maxEnemies: 260,       // 同屏敌人上限
  maxProjectiles: 120,
  maxGems: 400,
  maxDamageTexts: 40,
  weaponSlots: 4,
  passiveSlots: 4,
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
  return Math.floor(6 + (level - 1) * 5 + Math.pow(level - 1, 1.7));
}

export const RUN_DURATION = 15 * 60; // 一局时长（秒）
