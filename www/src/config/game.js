// 全局常量与基础数值。逻辑代码里不要写死数字，统一放这里或其他 config 文件。
// 颜色统一来自 palette.js（由 tools/art/palette.py 生成）。
import { HEX, CSS } from './palette.js';

// 测试用技能面板（HUD 左上"技"按钮，scenes/DebugScene.js）：仓库里保持 true（测试网址用）；
// APK 由 android/build.sh 按版本改写：正式版 false、测试版 true（这一行的格式不要改，构建脚本靠它匹配）
export const DEBUG_PANEL = true;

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

// 技能等级底色（用户：Lv1～Lv5 白 绿 蓝 紫 橙，融合技能红色，一眼看出技能几级）——升级卡片图标和 HUD 技能栏共用
export const LEVEL_COLORS = [0xffffff, 0x2dff74, 0x35a0ff, 0xc25cff, 0xffa31a]; // 12-24 负责人：原来不够醒目，整体提亮提纯
export const FUSED_COLOR = 0xff4040;
// 技能栏角标底色（T-019）：普通满级仍是橙色 Lv5；自动专精金色「精」、主动专精青色「主」、融合红色「融」（颜色待 Codex 定）
export const SPEC_COLOR = 0xffd23d;
export const ACTIVE_COLOR = 0x45e0ff;
export function levelColor(level, fused) {
  if (fused) return FUSED_COLOR;
  return LEVEL_COLORS[Math.max(0, Math.min(LEVEL_COLORS.length - 1, level - 1))];
}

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
  hpBar: 55,
  joystick: 100,
};

// 技能的大片光雾（旋风漏斗、黑洞外圈的光晕）画在这一层：在地面特效和经验之上、怪的下面，不挡住怪（负责人 12-24）
export const UNDER_FOES = DEPTH.enemy - 2;

// 玩家基础属性（被动道具、角色、天赋在此基础上加成）
export const PLAYER_BASE = {
  radius: 24,
  maxHp: 160,            // 用户 12-12：人物血量厚一点（100 → 160）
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
  takenMul: 1,           // 受到的伤害倍数（技能点换的减伤，systems/potions.js）
  levelUpHeal: 0.2,      // 每次升级回复最大生命的比例（用户：每次升级给 20% 回血）
};

export const LIMITS = {
  maxEnemies: 260,       // 同屏敌人上限
  maxProjectiles: 120,
  maxGems: 400,
  maxDamageTexts: 40,
  // 元素技能、属性被动都不限数量：一局经验有限（约 40 级 vs 全部满级要 80+ 级），玩家自己取舍
  maxDt: 0.05,           // 单帧最大时间步长（秒），防止卡顿后瞬移
};

export const SPATIAL_CELL = 64; // 空间网格格子大小（像素）

export const JOYSTICK = {
  radius: 90,            // 摇杆底座半径
  knobRadius: 40,
  deadZone: 8,
};

// 升到 level+1 需要的经验。pace = true 用 T-104 试验的曲线
export function xpToNext(level, pace = false) {
  // 前期升级快（用户：更快学技能、升技能），后期稍陡，避免太早全满级导致腻
  const n = Math.floor(4 + (level - 1) * 3 + Math.pow(level - 1, 1.68));
  return pace ? Math.max(1, Math.round(n * paceMul(level))) : n;
}

/**
 * 开场节奏（T-104，V3.1 第 03 章「优先试保留头几次成长，再拉开中段升级曲线」「刚处理完事件时积存下一次选择，在安全空隙呈现」）。不减怪掉的经验，数值 REVIEW。
 *   少停：前 keep 级升一级选一次，照旧；之后隔 gap 秒才停下来，攒着的一次选完；到点了身边挤着怪就再等等，最多多等 wait 秒。
 *   曲线：每一级要多少经验，前 keep 级照旧，到 mid 级乘 up，再往后到 end 级乘 down 把前面多要的还回来。
 * @module M01
 * @feature ES-PACE-01
 * @owner Claude（主要开发者，直接推 main；要求 T-104）
 * @status REVIEW
 * @contract 只在打开试验的局里生效；升到 end 级一共要的经验和原来差不到 5%；每级要的经验不会比上一级少一成以上
 * @depends M05/XpSystem, M08/Trials
 * @verify tools/test/check-trials.mjs
 * @evidence pending
 * @completed pending
 */
export const PACE = { keep: 4, gap: 7, wait: 2.5, near: 130, mid: 14, end: 36, up: 1.4, down: 0.92 };
// 秘境连着选卡（T-173，试验 chain，只在秘境里生效）：上一次选完至少隔 gap 秒再弹，这段时间升的级攒到一起选；满了还挨着怪再等最多 wait 秒；别的弹窗会让 gap 从头数，但一次升级最多等 gap + wait 秒。升级要的经验不变。数值 REVIEW
export const CHAIN = { keep: 4, gap: 7, wait: 2.5, near: 130 };
function paceMul(level) {
  const { keep, mid, end, up, down } = PACE;
  if (level <= keep || level > end) return 1;
  if (level <= mid) return up;
  return up + (down - up) * Math.min(1, (level - mid) / 6);
}

export const RUN_DURATION = 15 * 60; // 一局时长（秒）
