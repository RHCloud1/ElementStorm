// 敌人数值与刷怪时间表（关卡制后每关的刷怪表在 config/stages.js，这里的 SPAWN_TABLE 是默认 / 测试用）。
// behavior（可选，systems/behaviors.js）：ranged 保持距离射击 / exploder 冲过来自爆 / charger 蓄力冲刺 / blink 瞬移靠近；没有 = 追击。
// eye：发光眼睛的颜色，死亡碎屑也用这个颜色；anim：待机动画（squash 软泥伸缩 / flap 扇翅）
// elementMul（可选）：元素抗性 / 弱点倍数，例如 { fire: 0.5, water: 1.5 } = 火伤减半、水伤 ×1.5（P3 关卡新怪使用）
// tenacity（可选，ES-TOUGH-01）：韧性 0～100，每 1 点让所有控制少 1%：吸力、冻结 / 眩晕 / 浮空 / 致盲的时间、减速、击退；伤害不变。没写 = 0。
//   负责人 12-24：「给怪加上韧性机制 韧性越强抵抗控制的能力越强」。分四档：0 又轻又成群的，20 普通，40 硬壳的，60 石头和铁；
//   精英 = 自己的 +20（至少 50、最多 70），首领 70（config/bosses.js TENACITY）。40 以上的怪血条带银边，图鉴里写着数。数值 REVIEW
import { HEX } from './palette.js';

// 光克制瞬移（ES-COUNTER-01；负责人 12-24：对应的机制需要有对应的克制方式，光可以提前发现那种「隐身」的怪）。
// 雷灵 / 暗影其实不是隐身，是瞬移。带着光系技能（含融合）时：提前 warn 秒在地上亮出它要落在哪；落地后 spot 秒内光束优先转过去照它；
// 被光照到后 hold 秒内不能再瞬移，选好的落点也作废。数值 REVIEW。首领的瞬移本来就有预警，不受影响
export const LIGHT_HOLD = { warn: 0.9, spot: 1.2, hold: 2 };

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
    flying: true,             // T-062 / T-070（Codex D20 / D21）：飞行怪 = 蝙蝠、雷灵、小眼魔；火焰小鬼、暗影、石像鬼按地面。只有暗研修的额外牵引读它（不吃），原始牵引 / 土 / 击退 / 碰撞 / 伤害都不读
    eye: HEX.eyeBlood, anim: 'flap',
  },
  // ---- P3 关卡新怪（用户：小怪种类加一加）----
  // 草原：甲壳虫——又慢又硬、抗击退
  beetle: {
    name: '甲壳虫', texture: 'beetle',
    hp: 330, speed: 52, damage: 12, radius: 24, xp: 22,
    tenacity: 40, knockbackResist: 0.6, eye: HEX.eyeEmber, anim: 'squash',
    elementMul: { earth: 0.7, poison: 0.8, fire: 1.25 },
  },
  // 金属（ES-ACID-01，Codex D13 评审）：铆甲爬虫——混入第 2 关起的波次（config/elements.js METAL）。怕酸、抗电（材质默认倍率），
  // 不把普通甲壳虫算成金属。贴图先借甲壳虫 + 钢灰色调（tint），铆钉 / 反光硬边的正式美术交给 Codex。
  riveter: {
    name: '铆甲爬虫', texture: 'beetle', art: 'riveter', material: 'metal', // T-034：独立贴图，不再借甲壳虫 + 钢灰 tint
    hp: 260, speed: 58, damage: 11, radius: 22, xp: 18,
    tenacity: 40, knockbackResist: 0.5, eye: HEX.eyeEmber, anim: 'squash',
    tip: '怕酸、抗电',
  },
  // 金属重装精英的底子（只作为精英出现，bosses.js spawnElite 按 METAL.eliteChance 选它）
  ironclad: {
    name: '铁甲重卫', texture: 'beetle', art: 'ironclad', material: 'metal',
    hp: 520, speed: 44, damage: 16, radius: 28, xp: 30,
    tenacity: 60, knockbackResist: 0.7, eye: HEX.eyeEmber, anim: 'squash',
    tip: '怕酸、抗电',
  },
  // 沼泽：水蛭——成群、快、一直潮湿（电系的好靶子）
  leech: {
    name: '水蛭', texture: 'leech',
    hp: 48, speed: 150, damage: 5, radius: 15, xp: 5, group: 5,
    knockbackResist: 0, alwaysWet: true, eye: HEX.eyeTide, anim: 'squash',
    elementMul: { water: 0.5, thunder: 1.3 },
  },
  // 沼泽：毒蟾——保持距离吐毒液
  toad: {
    name: '毒蟾', texture: 'toad',
    hp: 170, speed: 78, damage: 8, radius: 22, xp: 15,
    tenacity: 20, knockbackResist: 0.2, eye: HEX.eyeToxic, anim: 'squash',
    elementMul: { poison: 0.3, fire: 1.3 },
    behavior: { type: 'ranged', keep: 280, every: 2.6, speed: 230, damage: 9, radius: 12, color: HEX.poison, core: HEX.poisonCore },
  },
  // 裂谷：火焰小鬼——远程火球，抗火怕水冰
  imp: {
    name: '火焰小鬼', texture: 'imp',
    hp: 150, speed: 95, damage: 8, radius: 20, xp: 14,
    knockbackResist: 0, eye: HEX.eyeMagma, anim: 'flap',
    elementMul: { fire: 0.4, water: 1.4, ice: 1.3 },
    behavior: { type: 'ranged', keep: 300, every: 2.2, speed: 270, damage: 10, radius: 13, color: HEX.fire, core: HEX.fireCore },
  },
  // 裂谷：爆裂虫——冲到身边自爆（引信时可以打断：冻结 / 眩晕 / 击飞会让引信重来）
  exploder: {
    name: '爆裂虫', texture: 'exploder',
    hp: 95, speed: 118, damage: 6, radius: 20, xp: 10,
    knockbackResist: 0, eye: HEX.eyeMagma, anim: 'squash',
    elementMul: { fire: 0.5, water: 1.3 },
    behavior: { type: 'exploder', trigger: 75, fuse: 0.6, radius: 105, damage: 22 },
  },
  // 冰原：冰狼——停下蓄力，然后高速直线冲刺
  wolf: {
    name: '冰狼', texture: 'wolf',
    hp: 210, speed: 100, damage: 12, radius: 24, xp: 16, group: 2,
    tenacity: 20, knockbackResist: 0.2, eye: HEX.eyeFrost, anim: 'squash',
    elementMul: { ice: 0.4, fire: 1.4 },
    behavior: { type: 'charger', range: 400, every: 3.6, windup: 0.6, dashSpeed: 640, dashTime: 0.45 },
  },
  // 冰原：冰晶怪——远程三连冰锥，几乎免疫冰
  crystal: {
    name: '冰晶怪', texture: 'crystal',
    hp: 180, speed: 58, damage: 8, radius: 22, xp: 16,
    tenacity: 20, knockbackResist: 0.35, eye: HEX.eyeFrost, anim: 'squash',
    elementMul: { ice: 0.2, water: 0.7, fire: 1.5, earth: 1.3 },
    behavior: { type: 'ranged', keep: 320, every: 4.2, speed: 220, damage: 7, radius: 11, count: 2, spread: 0.35, color: HEX.ice, core: 0xffffff }, // 用户：第四关子弹太多 → 3 发 / 3 秒 → 2 发 / 4.2 秒
  },
  // 荒原：雷灵——每隔几秒瞬移到你身边
  wisp: {
    name: '雷灵', texture: 'wisp',
    hp: 120, speed: 115, damage: 9, radius: 19, xp: 13,
    knockbackResist: 0, eye: HEX.eyeStorm, anim: 'flap',
    flying: true,             // T-070（Codex D21）：按贴图算飞行（瞬移本身不算飞行）；只影响暗研修额外牵引
    elementMul: { thunder: 0.3, earth: 1.5 },
    behavior: { type: 'blink', every: 3.6, minDist: 230, near: [130, 190] },
  },
  // 荒原：石像鬼——又厚又硬、几乎不吃击退
  gargoyle: {
    name: '石像鬼', texture: 'gargoyle',
    hp: 560, speed: 66, damage: 16, radius: 30, xp: 32,
    tenacity: 60, knockbackResist: 0.8, eye: HEX.eyeVoid, anim: 'flap',
    elementMul: { earth: 0.5, poison: 0.5, thunder: 1.4 },
  },
  // ---- 12-13 新关卡的怪（用户：做一做新的关卡）----
  // 林地：毒蛛——成群、很快、脆，抗毒怕火
  spider: {
    name: '毒蛛', texture: 'spider',
    hp: 70, speed: 165, damage: 6, radius: 18, xp: 7, group: 4,
    knockbackResist: 0, eye: HEX.eyeToxic, anim: 'squash',
    elementMul: { poison: 0.3, fire: 1.4 },
  },
  // 林地：孢子菇——又慢又厚，保持距离喷三发孢子
  shroom: {
    name: '孢子菇', texture: 'shroom',
    hp: 260, speed: 45, damage: 10, radius: 24, xp: 20,
    tenacity: 40, knockbackResist: 0.4, eye: HEX.eyeToxic, anim: 'squash',
    elementMul: { poison: 0.2, fire: 1.5, wind: 1.3 },
    behavior: { type: 'ranged', keep: 300, every: 3.2, speed: 200, damage: 8, radius: 12, count: 3, spread: 0.5, color: HEX.poison, core: HEX.poisonCore },
  },
  // 深渊：暗影——隔几秒瞬移到你身边，怕光
  shade: {
    name: '暗影', texture: 'shade',
    hp: 150, speed: 120, damage: 10, radius: 20, xp: 14,
    tenacity: 20, knockbackResist: 0, eye: HEX.voidRim, anim: 'squash',
    elementMul: { void: 0.3, light: 1.6 },
    behavior: { type: 'blink', every: 4.0, minDist: 240, near: [140, 200] },
  },
  // 深渊：小眼魔——远程虚空弹，怕光和电
  eyeling: {
    name: '小眼魔', texture: 'eyeling',
    hp: 160, speed: 80, damage: 8, radius: 20, xp: 15,
    tenacity: 20, knockbackResist: 0.1, eye: HEX.voidEl, anim: 'squash',
    flying: true,             // T-070：按贴图算飞行；只影响暗研修额外牵引
    elementMul: { void: 0.3, light: 1.5, thunder: 1.2 },
    behavior: { type: 'ranged', keep: 300, every: 2.8, speed: 250, damage: 10, radius: 13, color: HEX.voidEl, core: HEX.voidRim },
  },
  // ---- 九系猎场第一批（ES-FOE-01，试验 foes 才会刷出来；动作在 systems/foes.js。数值 REVIEW，占位图）----
  // 电：跳露虫——一群小的分两路蹦着走折线，彼此隔得开，电弧一跳接一跳刚好够得着
  flea: {
    name: '跳露虫', texture: 'flea', trial: 'foes',
    hp: 36, speed: 112, damage: 5, radius: 15, xp: 3,
    knockbackResist: 0, eye: HEX.eyeTide,
    behavior: { type: 'hopper', pose: 'flea', leap: 2.5, hop: 0.3, rest: 0.26, bend: 0.75, legs: 3 },
  },
  // 土：角锤犀——刨地、锁方向、直冲；被土截停就把角卡在地里 stuck 秒。冲过头要喘 pant 秒
  rhino: {
    name: '角锤犀', texture: 'rhino', trial: 'foes',
    hp: 380, speed: 62, damage: 15, radius: 30, xp: 26,
    tenacity: 40, knockbackResist: 0.6, eye: HEX.eyeEmber,
    behavior: { type: 'charger', pose: 'rhino', horn: true, range: 430, every: 3.8, windup: 0.95, lock: 0.25, dashSpeed: 620, dashTime: 0.7, pant: 1.1, stuck: 0.9, dust: 0xb49a72 },
  },
  // 风：剪翼鳐——在天上绕，收翅、扑下来、趴一会儿再起飞；飞着时贴地的技能打不到
  skate: {
    name: '剪翼鳐', texture: 'skate', trial: 'foes',
    hp: 190, speed: 105, damage: 11, radius: 25, xp: 16,
    tenacity: 20, knockbackResist: 0, eye: HEX.eyeFrost, flying: true,
    behavior: { type: 'swooper', pose: 'skate', keep: 250, range: 400, every: 3.4, windup: 0.7, glide: 0.5, fastest: 900, down: 0.9, stall: 1.2, rise: 0.6 },
  },
  // ---- 九系猎场第二批（火、水、冰）----
  // 火：霜绒群——三列贴身压过来，转弯慢，前排的霜壳替后面挡；火能很快烤化
  fluff: {
    name: '霜绒', texture: 'fluff', trial: 'foes',
    hp: 62, speed: 92, damage: 7, radius: 17, xp: 5,
    knockbackResist: 0, eye: HEX.eyeFrost,
    behavior: { type: 'column', pose: 'fluff', turn: 0.7 },
  },
  // 水：炭炉兽——边走边烧热，烧满停一下，朝定好的方向喷一扇火星，喷完要歇；水能浇灭
  stove: {
    name: '炭炉兽', texture: 'stove', trial: 'foes',
    hp: 420, speed: 50, damage: 12, radius: 28, xp: 30,
    tenacity: 40, knockbackResist: 0.6, eye: HEX.eyeMagma,
    behavior: { type: 'stove', pose: 'stove', range: 430, heat: 3.2, windup: 0.6, rest: 1.3, count: 5, spread: 0.9, speed: 240, damage: 9, radius: 11, color: HEX.fire, core: HEX.fireCore },
  },
  // 冰：棘针射手——停在中距离，先画线，再错开射三根针；冰晶碰到就挡掉
  needler: {
    name: '棘针射手', texture: 'needler', trial: 'foes',
    hp: 170, speed: 84, damage: 8, radius: 21, xp: 15,
    tenacity: 20, knockbackResist: 0.1, eye: HEX.eyeBlood,
    behavior: { type: 'needler', pose: 'needler', keep: 310, range: 480, every: 3.6, windup: 0.75, needles: [-0.17, 0.17, 0], gap: 0.24, needle: true, speed: 330, damage: 8, radius: 8, color: HEX.hp, core: 0xffffff },
  },
  // ---- 九系猎场第三批（毒、光、暗）----
  // 毒：铆壳运兵虫——金属壳（怕酸抗电），慢慢走近，开舱放幼虫；锈住就放不出来
  carrier: {
    name: '运兵虫', texture: 'carrier', trial: 'foes', material: 'metal',
    hp: 520, speed: 48, damage: 12, radius: 29, xp: 34,
    tenacity: 40, knockbackResist: 0.6, eye: HEX.eyeToxic,
    behavior: { type: 'carrier', pose: 'carrier', range: 330, every: 4.4, open: 0.7, shut: 0.9, jam: 1.6, brood: 4, rounds: 3 },
  },
  larva: {
    name: '铆壳幼虫', texture: 'larva', trial: 'foes',
    hp: 26, speed: 128, damage: 4, radius: 11, xp: 0, // 放出来的，不给经验、金币、充能
    knockbackResist: 0, eye: HEX.eyeToxic, anim: 'squash',
  },
  // 光：缝魂祭司——躲在后面，举杖把刚倒下的一只怪拉起来；光照几下就断，别的技能要多打一点
  priest: {
    name: '缝魂祭司', texture: 'priest', trial: 'foes',
    hp: 420, speed: 76, damage: 9, radius: 22, xp: 30,
    tenacity: 20, knockbackResist: 0.2, eye: HEX.eyeVoid,
    behavior: { type: 'priest', pose: 'priest', keep: 330, every: 4, cast: 1.5, rest: 1.6, reach: 320, fresh: 6, lit: 3, crack: 0.12, hp: 0.5, most: 6 },
  },
  // 暗：围猎石傀——三只从三个方向围上来，站开了才一起合拢；被拉到一堆就散
  stalker: {
    name: '围猎石傀', texture: 'stalker', trial: 'foes',
    hp: 330, speed: 74, damage: 13, radius: 25, xp: 22,
    tenacity: 20, knockbackResist: 0.3, eye: HEX.voidRim,
    behavior: { type: 'stalker', pose: 'stalker', ring: 235, near: 340, apart: 60, clump: 120, ready: 0.9, close: 1.5, rush: 2.3, rest: 2.6, lost: 1.2 },
  },
  // Boss（不在刷怪表里，由 systems/bosses.js 按时间生成）。
  // 元素 Boss（用户：土 Boss 抗电、水 Boss 抗火怕电…）：element = 属性，elementMul = 各元素伤害倍数（<1 抗性，>1 弱点），
  // 12-14（设计指导 v2 D10，用户同意）：Boss 不能接近免疫任何元素，抗性下限 BOSS_RESIST_FLOOR = 0.5（combat.damage 里也兜底），
  // 免得纯元素流派打到这关直接失效；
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
    elementMul: { fire: 0.5, water: 0.5, thunder: 1.6 },    // 水：抗火、抗水（原 0.3，12-14 Boss 抗性下限 0.5）；怕电
    eye: HEX.eyeTide,
  },
  magmafiend: {
    name: '熔岩魔', texture: 'magmafiend', boss: true, element: 'fire', color: HEX.eyeMagma,
    hp: 2700, speed: 58, damage: 22, radius: 64, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    elementMul: { fire: 0.5, poison: 0.7, water: 1.5, ice: 1.4 }, // 火：抗火（原 0.3，下限 0.5）、抗毒；怕水和冰
    eye: HEX.eyeMagma,
  },
  // ---- 12-13 新 Boss（每关专属关底 Boss；技能见 config/bosses.js）----
  frostwitch: {
    name: '霜冠女巫', texture: 'frostwitch', boss: true, element: 'ice', color: HEX.eyeFrost,
    hp: 2600, speed: 60, damage: 20, radius: 58, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    elementMul: { ice: 0.5, water: 0.7, fire: 1.6, earth: 1.2 },  // 冰：抗冰（原 0.2，下限 0.5）、抗水；怕火
    eye: HEX.eyeFrost,
  },
  stormlord: {
    name: '雷霆君主', texture: 'stormlord', boss: true, element: 'thunder', color: HEX.eyeStorm,
    hp: 3000, speed: 64, damage: 22, radius: 64, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    elementMul: { thunder: 0.5, wind: 0.7, earth: 1.5, poison: 1.2 }, // 电：抗电（原 0.3，下限 0.5）、抗风；怕土（接地）
    eye: HEX.eyeStorm,
  },
  broodmother: {
    name: '腐沼毒母', texture: 'broodmother', boss: true, element: 'poison', color: HEX.eyeToxic,
    hp: 3200, speed: 52, damage: 22, radius: 66, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    elementMul: { poison: 0.5, earth: 0.8, fire: 1.5, wind: 1.3 },  // 毒：抗毒（原 0.2，下限 0.5）；怕火、怕风吹散
    eye: HEX.eyeToxic,
  },
  voideye: {
    name: '虚空之眼', texture: 'voideye', boss: true, element: 'void', color: HEX.voidEl,
    hp: 3600, speed: 55, damage: 24, radius: 62, xp: 0,
    knockbackResist: 0.92, knockupImmune: true, stunImmune: true,
    elementMul: { void: 0.5, thunder: 0.8, light: 1.6 },           // 暗：抗暗（原 0.25，下限 0.5）；怕光
    eye: HEX.voidEl,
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

// 当前关卡的倍率（GameScene 开局按关卡设置，config/stages.js）
export const stageMods = { hp: 1, dmg: 1, speed: 1 }; // speed：灾变「疾行」（ES-DIFF-01，GameScene 每局设）

// 敌人血量随时间增长的倍率（× 关卡倍率）
export function enemyHpMul(t) {
  // 后期加速变强（用户：后期怪的强度增加一点；12-12 再加：怪厚一点，尤其后期，后期主要是看着爽）：
  // 1 分钟 ×1.7、5 分钟 ×5.6、8 分钟 ×10、10 分钟 ×13（原来 ×1.5 / ×4.5 / ×8 / ×10）
  return (1 + t / 100 + (t / 240) ** 2) * stageMods.hp;
}

// 敌人接触伤害随时间增长的倍率（10 分钟 ×2；× 关卡倍率）
export function enemyDmgMul(t) {
  return (1 + t / 600) * stageMods.dmg;
}

// 刷怪范围（负责人 12-24：尽量减少屏幕外的怪，经常还没看到怪就已经死了）。
// 原来刷在半径 794 的圆上，左右两边离屏幕边有 434 像素，大部分时间在屏幕外走路；改成贴着屏幕边外面一圈的长方形。数值 REVIEW
export const SPAWN = {
  margin: 60,        // 普通怪：离屏幕边多远刷出（刚好整只在屏幕外）
  groupPad: 30,      // 成群的怪位置有随机散开，再往外多留一点
  elite: 90,         // 精英、首领个头大，离得更远一点
  boss: 150,
  ends: 0.5,         // 刷在上下两边的比例（竖屏上下看得远，怪从那边来能多看见一会儿；按边长平均是 0.375）
  recycle: 320,      // 被甩到屏幕边外面这么远的怪，拉回它那一侧的屏幕边（原来要离主角 1270）
  // 给走位留空间（负责人 12-24：「不能在主角逃跑的方向上大量刷怪 要给一点操作空间 要能稍微拉怪」）：
  // 主角在跑的时候，正前方左右各 lane 弧度是一条路，只留 ahead 成，其余的改从别的方向来；
  // 被甩掉的怪从身后接着追，其中 flank 成绕到斜前方两侧（shoulder 弧度，不挡正前方）——全留在身后的话，一直跑屏幕上就没怪了
  ahead: 0.15,
  lane: 0.6,
  flank: 0.3,
  flankOpen: false, // 开局 90 秒也绕不绕
  shoulder: [0.65, 1.3],
  bossRecycle: 1270, // 首领不急着挪，照旧
};
