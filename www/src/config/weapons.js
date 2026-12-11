// 武器数值表（基础攻击）。每一级写完整数值（不继承），方便直接调平衡；desc 是升到这一级时卡片上的"强化效果"。
// 武器本身不带元素：命中时由元素核心几率附带元素，或融合后 100% 附带（见 systems/traits.js、config/fusions.js）。
// 新增武器：这里加数值 + weapons/ 下写类 + 在 weapon-manager.js 的 REGISTRY 注册。

export const WEAPONS = {
  // 单体高伤：锁定最近的敌人发射持续光束（每 tick 秒结算一次）
  laser: {
    name: '激光', icon: '光',
    desc: '锁定最近的敌人发射高伤害光束',
    range: 650,
    tick: 0.1,               // 光束伤害结算间隔
    procCoef: 0.35,          // 高频命中，降低元素触发几率
    levels: [
      { damage: 9,  cooldown: 1.6, duration: 0.5, width: 1.0, beams: 1, desc: '锁定最近的敌人发射高伤害光束' },
      { damage: 12, cooldown: 1.5, duration: 0.5, width: 1.0, beams: 1, desc: '伤害 +33%，冷却缩短' },
      { damage: 14, cooldown: 1.5, duration: 0.7, width: 1.3, beams: 1, desc: '光束变粗，照射时间延长' },
      { damage: 18, cooldown: 1.3, duration: 0.7, width: 1.3, beams: 1, desc: '伤害 +30%，冷却缩短' },
      { damage: 22, cooldown: 1.2, duration: 0.8, width: 1.5, beams: 2, desc: '同时锁定 2 个目标' },
    ],
  },

  // 单体/多目标：向最近的多个敌人发射飞刃
  missile: {
    name: '飞刃', icon: '刃',
    desc: '向最近的敌人发射秘法飞刃',
    range: 700,
    projectileSpeed: 620,
    projectileLife: 1.4,
    knockback: 90,
    levels: [
      { damage: 14, cooldown: 1.0, count: 1, pierce: 0, desc: '向最近的敌人发射秘法飞刃' },
      { damage: 18, cooldown: 0.95, count: 1, pierce: 0, desc: '伤害 +4，冷却缩短' },
      { damage: 18, cooldown: 0.9, count: 2, pierce: 0, desc: '飞刃 +1' },
      { damage: 22, cooldown: 0.85, count: 2, pierce: 2, desc: '飞刃可穿透 2 个敌人' },
      { damage: 26, cooldown: 0.8, count: 3, pierce: 2, desc: '飞刃 +1，伤害 +4' },
    ],
  },

  // 范围 + 控制：放出游走的龙卷风，卷到的敌人被击飞（浮空不能行动，落地受伤）
  tornado: {
    name: '旋风', icon: '旋',
    desc: '放出游走的龙卷风，卷到的敌人被击飞',
    speed: 120,              // 移动速度（比玩家慢）
    leash: 450,              // 离玩家超过这个距离就往回飘
    hitInterval: 0.6,        // 同一个敌人被旋风再次命中的间隔
    airTime: 0.8,            // 击飞浮空时间
    landMul: 0.5,            // 落地伤害 = 命中伤害 × 0.5
    levels: [
      { damage: 10, cooldown: 3.0, count: 1, radius: 40, life: 3.0, pull: 0,  desc: '放出游走的龙卷风，卷到的敌人被击飞' },
      { damage: 13, cooldown: 2.8, count: 1, radius: 40, life: 3.0, pull: 0,  desc: '伤害 +3，冷却缩短' },
      { damage: 14, cooldown: 2.8, count: 2, radius: 42, life: 3.0, pull: 0,  desc: '龙卷风 +1' },
      { damage: 17, cooldown: 2.6, count: 2, radius: 52, life: 3.6, pull: 0,  desc: '龙卷风变大，持续更久' },
      { damage: 20, cooldown: 2.4, count: 3, radius: 54, life: 3.6, pull: 90, desc: '龙卷风 +1，并把周围敌人吸过来' },
    ],
  },

  // 范围：以自身为中心扩散冲击波，击退
  nova: {
    name: '新星', icon: '星',
    desc: '以自身为中心扩散冲击波，击退敌人',
    expandTime: 0.55,        // 冲击波从 0 扩到最大半径的时间
    waveGap: 0.3,            // 多道波之间的间隔
    levels: [
      { damage: 10, cooldown: 3.0, radius: 200, waves: 1, knockback: 220, desc: '以自身为中心扩散冲击波，击退敌人' },
      { damage: 13, cooldown: 2.8, radius: 220, waves: 1, knockback: 240, desc: '伤害 +3，范围扩大' },
      { damage: 15, cooldown: 2.6, radius: 240, waves: 2, knockback: 250, desc: '冲击波 +1' },
      { damage: 19, cooldown: 2.4, radius: 270, waves: 2, knockback: 270, desc: '伤害 +4，范围扩大，冷却缩短' },
      { damage: 24, cooldown: 2.2, radius: 300, waves: 3, knockback: 300, desc: '冲击波 +1，击退更强' },
    ],
  },

  // 范围持续：自身周围的力场，每 tick 秒对范围内所有敌人造成伤害
  aura: {
    name: '领域', icon: '域',
    desc: '自身周围展开力场，持续伤害范围内的敌人',
    procCoef: 0.5,           // 持续命中，降低元素触发几率
    levels: [
      { damage: 6,  tick: 0.5, radius: 110, slow: 0,    desc: '自身周围展开力场，持续伤害范围内的敌人' },
      { damage: 8,  tick: 0.5, radius: 120, slow: 0,    desc: '伤害 +2，范围扩大' },
      { damage: 9,  tick: 0.5, radius: 135, slow: 0.2,  desc: '力场内的敌人减速 20%' },
      { damage: 12, tick: 0.5, radius: 150, slow: 0.2,  desc: '伤害 +3，范围扩大' },
      { damage: 15, tick: 0.4, radius: 170, slow: 0.25, desc: '结算更快，范围扩大，减速 25%' },
    ],
  },

  // 近身防御：棱晶环绕自身旋转，接触伤害（没有冷却）
  orbit: {
    name: '星环', icon: '环',
    desc: '棱晶环绕自身旋转，接触造成伤害',
    hitInterval: 0.5,        // 同一个敌人被棱晶再次命中的间隔
    shardRadius: 18,         // 棱晶的命中半径（按 1 倍贴图）
    levels: [
      { damage: 9,  count: 2, orbit: 90,  spin: 2.6, desc: '2 枚棱晶环绕自身，接触造成伤害' },
      { damage: 11, count: 3, orbit: 90,  spin: 2.6, desc: '棱晶 +1，伤害 +2' },
      { damage: 13, count: 3, orbit: 105, spin: 2.9, desc: '伤害 +2，环绕半径扩大、转得更快' },
      { damage: 16, count: 4, orbit: 105, spin: 2.9, desc: '棱晶 +1，伤害 +3' },
      { damage: 19, count: 5, orbit: 120, spin: 3.2, desc: '棱晶 +1，环绕半径扩大' },
    ],
  },
};
