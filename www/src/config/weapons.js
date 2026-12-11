// 技能数值表：主武器激光 + 五个元素技能。每一级写完整数值（不继承），方便直接调平衡；desc 是升到这一级时卡片上的说明。
// element：技能自带的元素，命中必定附带该元素特性（systems/traits.js）；融合后改为融合元素（config/fusions.js）。
// main：主武器（开局就有，不占元素技能槽）。
// 新增技能：这里加数值 + weapons/ 下写类 + 在 weapon-manager.js 的 REGISTRY 注册。

export const WEAPONS = {
  // 主武器：持续照射近处最近的敌人（单体为主），目标死了立刻转向下一个；光束末端停在怪身上。
  // 纯激光不穿透、不加目标（多重施法无效）；穿透/多目标/远射程来自融合（融合带穿透时光束射到屏幕外）。
  laser: {
    name: '激光', icon: '光', element: null, main: true,
    desc: '持续照射近处的敌人，单体伤害高',
    range: 300,              // 攻击范围：怪要靠得比较近才开火
    tick: 0.2,               // 伤害结算间隔（咏唱加速会缩短）
    beamHalfWidth: 12,       // 穿透判定（仅融合）：敌人离光束中线多近算被射中（× 光束粗细）
    pierceReach: 900,        // 融合带穿透时光束长度（射出屏幕）
    levels: [
      { dps: 50,  width: 1.0,  pierce: 0, desc: '持续照射近处的敌人，单体伤害高' },
      { dps: 65,  width: 1.1,  pierce: 0, desc: '伤害 +30%' },
      { dps: 80,  width: 1.25, pierce: 0, desc: '伤害 +23%，光束变粗' },
      { dps: 100, width: 1.35, pierce: 0, desc: '伤害 +25%' },
      { dps: 130, width: 1.6,  pierce: 0, desc: '伤害 +30%，光束更粗更亮' },
    ],
  },

  // 火 · 燃烧路径：走过的地方留下火焰，踩进去的敌人持续受伤并叠灼烧；站着不动不会留下新火焰（鼓励走位）
  trail: {
    name: '燃烧路径', icon: '火', element: 'fire',
    desc: '走过的地方留下火焰，踩到的敌人持续灼烧',
    step: 26,                // 每移动多少像素留下一团火
    tick: 0.5,               // 每团火的伤害结算间隔
    levels: [
      { damage: 7,  radius: 28, duration: 2.0, desc: '走过的地方留下火焰，踩到的敌人持续灼烧' },
      { damage: 9,  radius: 32, duration: 2.4, desc: '伤害 +2，火焰更宽、持续更久' },
      { damage: 11, radius: 36, duration: 2.8, desc: '伤害 +2，火焰更宽、持续更久' },
      { damage: 14, radius: 42, duration: 3.3, desc: '伤害 +3，火焰更宽、持续更久' },
      { damage: 18, radius: 50, duration: 4.0, desc: '伤害 +4，火焰大幅加宽、持续 4 秒' },
    ],
  },

  // 火 · 烈焰领域（R3 起不在升级选项里，代码保留，留作角色特殊能力）
  aura: {
    name: '烈焰领域', icon: '火', element: 'fire', hidden: true,
    desc: '自身周围燃起火焰领域，持续伤害并叠加灼烧',
    levels: [
      { damage: 8,  tick: 0.5, radius: 120, slow: 0,    desc: '自身周围燃起火焰领域，持续伤害并叠加灼烧' },
      { damage: 11, tick: 0.5, radius: 130, slow: 0,    desc: '伤害 +3，范围扩大' },
      { damage: 13, tick: 0.5, radius: 145, slow: 0.15, desc: '领域内敌人减速 15%' },
      { damage: 17, tick: 0.45, radius: 160, slow: 0.15, desc: '伤害 +4，结算更快，范围扩大' },
      { damage: 22, tick: 0.4, radius: 180, slow: 0.2,  desc: '伤害 +5，范围扩大，减速 20%' },
    ],
  },

  // 水 · 潮汐环：以自身为中心扩散水波，击退并潮湿
  nova: {
    name: '潮汐环', icon: '水', element: 'water',
    desc: '以自身为中心扩散水波，击退并使敌人潮湿',
    expandTime: 0.55,        // 水波从 0 扩到最大半径的时间
    waveGap: 0.3,            // 多道水波之间的间隔
    levels: [
      { damage: 16, cooldown: 2.6, radius: 210, waves: 1, knockback: 200, desc: '以自身为中心扩散水波，击退并潮湿' },
      { damage: 20, cooldown: 2.4, radius: 230, waves: 1, knockback: 210, desc: '伤害 +4，范围扩大' },
      { damage: 24, cooldown: 2.2, radius: 250, waves: 2, knockback: 220, desc: '水波 +1' },
      { damage: 30, cooldown: 2.0, radius: 280, waves: 2, knockback: 240, desc: '伤害 +6，范围扩大，冷却缩短' },
      { damage: 38, cooldown: 1.8, radius: 310, waves: 3, knockback: 260, desc: '水波 +1，伤害 +8' },
    ],
  },

  // 风 · 旋风：朝最近的敌人方向直线推进的龙卷风（多个时扇形散开），卷到的敌人被击飞，并被龙卷风带着远离主角
  tornado: {
    name: '旋风', icon: '风', element: 'wind',
    desc: '向敌人推出龙卷风，卷到的敌人被击飞并被带远',
    speed: 210,              // 推进速度
    spread: 0.5,             // 多个龙卷风之间的夹角（弧度）
    sway: 14,                // 前进时左右轻微摆动的幅度（像素）
    carry: 0.85,             // 卷在里面的敌人跟着龙卷风移动的比例（把怪带离主角）
    maxPerCast: 3,           // 每次最多放出几个（含多重施法、融合加成）
    maxAlive: 4,             // 场上最多同时存在几个（避免后期满屏龙卷风）
    bonusCap: 1,             // 多重施法对旋风最多 +1
    hitInterval: 0.5,        // 同一个敌人被旋风再次命中的间隔
    airTime: 0.8,            // 击飞浮空时间
    landMul: 0.6,            // 落地伤害 = 命中伤害 × 0.6
    levels: [
      { damage: 14, cooldown: 2.4, count: 1, radius: 44, life: 2.0, pull: 0,  desc: '向敌人推出龙卷风，卷到的敌人被击飞并被带远' },
      { damage: 18, cooldown: 2.2, count: 1, radius: 44, life: 2.0, pull: 0,  desc: '伤害 +4，冷却缩短' },
      { damage: 20, cooldown: 2.2, count: 2, radius: 46, life: 2.1, pull: 0,  desc: '龙卷风 +1（扇形推出）' },
      { damage: 25, cooldown: 2.0, count: 2, radius: 56, life: 2.4, pull: 0,  desc: '龙卷风变大，推得更远' },
      { damage: 34, cooldown: 1.8, count: 2, radius: 60, life: 2.6, pull: 120, desc: '伤害 +9，并把两侧的敌人吸进来一起带走' },
    ],
  },

  // 电 · 连锁闪电：击中最近的敌人并在敌人之间弹跳，每跳伤害衰减，命中感电
  chain: {
    name: '连锁闪电', icon: '电', element: 'thunder',
    desc: '闪电击中最近的敌人并在敌人之间弹跳',
    range: 420,              // 第一个目标的索敌距离（比激光远，是闪电的优势；屏幕半宽 360）
    bounceRange: 190,        // 每次弹跳的最大距离
    falloff: 0.88,           // 每弹跳一次伤害 ×0.88
    levels: [
      { damage: 20, cooldown: 1.6, targets: 3, chains: 1, desc: '闪电击中最近的敌人并弹跳 3 个目标' },
      { damage: 25, cooldown: 1.3, targets: 4, chains: 1, desc: '伤害 +5，弹跳 +1' },
      { damage: 28, cooldown: 1.2, targets: 5, chains: 1, desc: '弹跳 +1，冷却缩短' },
      { damage: 34, cooldown: 1.1, targets: 6, chains: 1, desc: '伤害 +6，弹跳 +1' },
      { damage: 42, cooldown: 1.0, targets: 7, chains: 2, desc: '同时释放 2 道闪电，弹跳 +1' },
    ],
  },

  // 冰 · 霜棱环：冰锥环绕自身旋转（没有冷却），接触伤害并叠寒冷
  orbit: {
    name: '霜棱环', icon: '冰', element: 'ice',
    desc: '冰锥环绕自身旋转，接触伤害并叠加寒冷，叠满冻结',
    hitInterval: 0.45,       // 同一个敌人被冰锥再次命中的间隔
    maxFreeze: 0.5,          // 满级后被冰锥打中的冻结秒数
    shardRadius: 18,         // 冰锥的命中半径（按 1 倍贴图）
    levels: [
      { damage: 12, count: 2, orbit: 95,  spin: 2.8, desc: '2 枚冰锥环绕自身，寒冷减速，叠 3 层冻结' },
      { damage: 15, count: 3, orbit: 95,  spin: 2.8, desc: '冰锥 +1，伤害 +3' },
      { damage: 18, count: 3, orbit: 110, spin: 3.1, desc: '伤害 +3，环绕半径扩大、转得更快' },
      { damage: 22, count: 4, orbit: 110, spin: 3.1, desc: '冰锥 +1，伤害 +4' },
      { damage: 27, count: 5, orbit: 125, spin: 3.4, desc: '冰锥 +1，被冰锥打中会短暂冻结' },
    ],
  },
};
