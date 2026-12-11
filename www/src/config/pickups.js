// 地图道具：每隔一段时间在玩家附近（屏幕内）刷出一个，走过去碰到就生效，过一段时间没捡会消失。
// 目的：让玩家偶尔有目标可追（不能完全挂机），磁铁也省得一直来回捡经验。
import { HEX } from './palette.js';

export const PICKUP_SPAWN = {
  first: 25,                 // 开局多少秒后刷第一个
  interval: [35, 55],        // 之后每隔多少秒刷一个（随机）
  maxOnMap: 2,               // 地图上最多同时存在几个
  distance: [220, 420],      // 刷在离玩家多远（屏幕内）
  life: 30,                  // 多少秒没捡就消失（最后 5 秒闪烁）
  collectRadius: 46,         // 碰到判定
};

// weight：出现权重
export const PICKUPS = {
  magnet: { name: '磁铁', icon: 'item_magnet', color: HEX.xp,    weight: 3 },   // 吸收地图上所有经验
  shield: { name: '护盾', icon: 'item_shield', color: HEX.water, weight: 2, time: 6 },  // 6 秒内免疫伤害
  heal:   { name: '回复', icon: 'item_heal',   color: HEX.hp,    weight: 2, ratio: 0.35 }, // 回复 35% 生命
  chest:  { name: '宝箱', icon: 'chest',       color: HEX.gold,  weight: 0 },   // 精英/Boss 掉落：一次免费升级（不随机刷出）
  bomb:   { name: '炸弹', icon: 'item_bomb',   color: HEX.fire,  weight: 1.5, damage: 180, knockback: 420 }, // 屏幕内敌人受伤（随时间加成）+ 击退（跟着小兵血量 ×3）
};
