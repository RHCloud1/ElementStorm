// 技能数值表：主武器激光 + 五个元素技能。每一级写完整数值（不继承），方便直接调平衡；desc 是升到这一级时卡片上的说明。
// element：技能自带的元素，命中必定附带该元素特性（systems/traits.js）；融合后改为融合元素（config/fusions.js）。
// main：主武器（开局就有，不占元素技能槽）。
// 新增技能：这里加数值 + weapons/ 下写类 + 在 weapon-manager.js 的 REGISTRY 注册。

// 平衡原则（用户）：范围越小伤害越高，范围越大伤害越低；激光单体伤害最高；连锁闪电是多目标不是 AOE，伤害可以高一些。
// levels = 融合用的表（没写 pureLevels 的，纯技能也用它）；pureLevels / pure = 没融合时用的表和常数（weapon-base.js stats / dv）。
/**
 * @module M01
 * @feature ES-BAL-13
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 单元素平衡第一轮（负责人 12-24 同意）：毒沼叠在一起只算一团、冰满级 28、风 ×1.5～×2、土 ×3～×2、光和水只加 1～4 级；只动 pureLevels / pure 和觉醒加成，融合一个数都不变；中间几级只升不降
 * @depends M03/WeaponBase.stats, M03/WeaponBase.dv, M01/mains
 * @verify tools/test/check-pure-tables.mjs
 * @evidence docs/balance-single-elements.md
 * @completed 2026-12-24
 */
// 会转的射线共用（疾风射线、真空射线，负责人 12-29）
const RAY = {
  // 瞄准（负责人 12-29 第二次，数值 REVIEW）：打近的，转得少的优先。turnCost 转半圈折成多远；turn 每秒最多转几度；accel 起步（度 / 秒²）；ease 收住（秒）；hold 断开多久以内接着原来的朝向
  aim: { turnCost: 240, turn: 200, accel: 1600, ease: 0.16, hold: 0.3 },
  // 小激光：照会瞬移的怪（「照住」），主光束不用转。最多 count 道，range 以内，每 tick 秒一下，伤害 = 主光束 × mul
  seeker: { count: 2, range: 420, tick: 0.3, mul: 0.25 },
};

// 冷却缩短只吃一部分（k = 吃几成）：0.6 快 67%，吃一半 = 快 33%。变慢（诅咒、蓄能）照样全算
export const partCd = (cd, k) => (cd < 1 ? 1 / (1 + (1 / cd - 1) * k) : cd);

export const WEAPONS = {
  // 主武器：持续照射近处最近的敌人（单体为主），目标死了立刻转向下一个；光束末端停在怪身上。
  // 纯激光不穿透、不加目标（多重施法无效）；穿透/多目标/远射程来自融合（融合带穿透时光束射到屏幕边）。
  // 射程（负责人 12-24：完全满级后能直接打到屏幕外，削弱；REVIEW）：融合用的表 300～390 → 260～300，纯光 320～440 → 300～360，
  // 只照屏幕里的怪；「法术范围」满级 +25%。满级 + 范围满级：纯光 660 → 450，融合光束 760 → 487。
  // 光束粗细（负责人 12-24：基础体积偏小）：1 级 1.0 → 1.25，满级 1.6 不变
  laser: {
    name: '激光', icon: '光', element: null, main: true, mainElement: 'light',
    desc: '持续照射近处的敌人，单体伤害高',
    ...RAY,
    range: 260,              // 攻击范围：怪要靠得比较近才开火
    tick: 0.2,               // 伤害结算间隔（咏唱加速会缩短，每一下不变轻）
    beamHalfWidth: 12,       // 穿透判定（仅融合）：敌人离光束中线多近算被射中（× 光束粗细）
    rampRate: 0.5,           // 满级"专注"：对同一目标每持续照射 1 秒，伤害 +50%（换目标清零）
    rampMax: 4,              // 专注伤害上限倍数（暂定，等有精英怪后再测要不要限制）
    levels: [
      // width 只是视觉（光束越来越粗）；实际效果 = 伤害 + 射程（用户：粗细做视觉就行，效果是增伤 + 增加一定范围）
      { dps: 64,  range: 260, width: 1.25,  pierce: 0, desc: '持续照射近处的敌人，单体伤害高' },
      { dps: 85,  range: 270, width: 1.3,  pierce: 0, desc: '伤害 +30%，射程 +10' },
      { dps: 104,  range: 280, width: 1.4, pierce: 0, desc: '伤害 +23%，射程 +10' },
      { dps: 130, range: 290, width: 1.5, pierce: 0, desc: '伤害 +25%，射程 +10' },
      { dps: 169, range: 300, width: 1.6,  pierce: 0, ramp: true, desc: '专注：对同一目标持续照射伤害越来越高；射程 +10' },
    ],
    // T-083（Codex 12-21，首轮试调 REVIEW）：纯光结算 0.2 → 0.1（每秒伤害不变），射程比融合用的表长一些；融合光束仍用上面的表
    // ES-BAL-13（负责人 12-24 同意，REVIEW）：1 级打单个还不如暗 → 1 级 64 → 96，每级 +15% 到满级，满级 169 不变
    pure: { tick: 0.1 },
    pureLevels: [
      { dps: 96,  range: 300, width: 1.25,  pierce: 0, desc: '持续照射近处的敌人，单体伤害高' },
      { dps: 110, range: 315, width: 1.3,  pierce: 0, desc: '伤害 +15%，射程 +15' },
      { dps: 127, range: 330, width: 1.4, pierce: 0, desc: '伤害 +15%，射程 +15' },
      { dps: 146, range: 345, width: 1.5, pierce: 0, desc: '伤害 +15%，射程 +15' },
      { dps: 169, range: 360, width: 1.6,  pierce: 0, ramp: true, desc: '专注：对同一目标持续照射伤害越来越高；射程 +15' },
    ],
  },

  // 光暗合成技能 · 日蚀（负责人 12-29，代替真空射线；weapons/eclipse.js）。数值全部 REVIEW
  eclipse: {
    name: '日蚀', icon: '暗', element: null, mainElement: 'void', hidden: true,
    desc: '往怪堆里扔出一颗黑洞，两头各射出一道亮光，转着扫过四周',
    range: 420,              // 往多远扔
    minDist: 150,            // 离主角至少这么远，不把怪拽到脸上
    tries: 16,               // 挑最密的地方时最多比几只
    fly: 900, open: 0.3, close: 0.25, // 飞过去的速度；展开、收起各几秒
    life: 4.2, cooldown: 0.6, // 停几秒；收了以后隔多久再放
    follow: 70,              // 跟着精英 / 首领挪的速度
    hole: 58, pull: 260,     // 黑洞半径；拽的力气（和满级黑洞一样）
    tick: 0.3, core: 330,    // 黑洞里每隔几秒一下、一下多少
    arm: 290, half: 24, spin: 110, // 光从中心伸多远、半宽、每秒转几度（两道光，约 1.6 秒扫到一次）
    sweep: 380, again: 0.6,  // 扫过一下多少；同一只多久以内不重复
    levels: [{ desc: '' }, { desc: '' }, { desc: '' }, { desc: '' }, { desc: '' }],
  },

  // 光暗旧版 · 真空射线（12-29 起不再合成，代码留着；它的打法给了疾风射线）（用户：真空射线给光暗融合）：激光 + 虚空都被消耗，紫色强化光束。
  // 激光的结构（复用 Laser 类），伤害约激光满级 ×2、射程比融合光束略长（525 → 400，负责人 12-24 射程削弱）；吸怪 / 穿透 / 百分比伤害来自融合 mods；
  // 光束更粗（width 2.4，用户：线太细），外观是吸积盘：黑芯 + 白黄高光 + 外层黑紫雾（laser.js）
  vacuum: {
    name: '真空射线', icon: '暗', element: null, mainElement: 'void', hidden: true,
    desc: '紫色的真空光束：两侧的敌人被吸到光束上，穿透，附带最大生命百分比伤害',
    range: 300, tick: 0.2, beamHalfWidth: 12, rampRate: 0.5, rampMax: 4,
    // 吞光吐光（试验 gulp，默认关，数值 REVIEW）：每一下攒 keep 成，每 every 秒对整条线（半宽 half）一起吐出来，旁边的怪吃 side 成；show = 画面多久
    ...RAY,
    gulp: { every: 2.4, keep: 0.35, side: 0.6, half: 44, show: 0.45 },
    levels: [
      { dps: 340, range: 400, width: 2.4, pierce: 0, ramp: true, desc: '' }, { dps: 340, range: 400, width: 2.4, pierce: 0, ramp: true, desc: '' },
      { dps: 340, range: 400, width: 2.4, pierce: 0, ramp: true, desc: '' }, { dps: 340, range: 400, width: 2.4, pierce: 0, ramp: true, desc: '' },
      { dps: 340, range: 400, width: 2.4, pierce: 0, ramp: true, desc: '' },
    ],
  },

  // 主武器 · 暗（虚空）：向最近的敌人发射缓慢的虚空球，穿过的敌人周期受伤（附带最大生命百分比）并被吸向球心；
  // Lv5 坍缩：球消散时向内塌缩，吸住并重创周围敌人。和激光不分强弱，只是玩法不同（群体控制 + 打厚血怪）。
  voidorb: {
    name: '虚空', icon: '暗', element: null, main: true, mainElement: 'void',
    desc: '发射缓慢的虚空球，展开成黑洞：外圈里的敌人持续受伤，越靠近中间吸得越狠、伤得越重',
    range: 380,              // 索敌距离（融合用；420 → 380，负责人 12-24 射程削弱，REVIEW）
    speed: 150,              // 飞行速度（慢）
    tick: 0.3,               // 同一个敌人在球里的伤害间隔
    pct: 0.02,               // 每次额外造成目标最大生命 2% 的伤害（打厚血怪）
    // 12-14（用户：吸附范围太大，只能吸事件视界内的怪）：原来吸引范围 = 半径 × 2.8（满级 × 1.15）→ 只吸视界（旋涡外缘）以内
    // 伤害按离中心的远近算（ES-HOLE-01，weapons/black-hole.js）：黑球里 × hurtNear，往外和吸力同一条曲线变弱，外圈边上 × hurtFar。负责人 12-24：
    //   「黑洞的伤害我觉得也可以按离黑洞中心的距离改动 这样打boss又不会太弱 然后本身强度又不会太超标 不会所有的怪都受到大量伤害 反正适当提高吧 也不用提高很多」。
    //   这里是融合用的（极寒奇点总伤害基本不变）。普通暗写在 pureLevels 每一级的 near / far，越升里外差得越多。1 级里外一样：打首领本来就和光差不多，
    //   再加会抢光的长处；外圈打折的话第 7 关开局会死得多（40 局 12 → 28 局）。满级 1.4 是按「适当提高、不用很多」挑的（docs/design-pull-tenacity.md，REVIEW）
    hurtNear: 1.2, hurtFar: 0.7, // 极寒奇点装得下的怪多了、远处的伤害少了，合起来和以前差不多
    horizon: 1.3,            // 事件视界 = 半径 × 1.3（看得见的外圈大小；伤害、坍缩、吸怪都以它为准，吸力从中间的黑球往外变弱，见 config/pull.js）
    bonusCap: 1,             // 多重施法最多 +1
    holeSpeed: 0.35,         // 满级黑洞：飞行速度倍数（几乎停在敌群里）
    // pull = 黑球表面的吸力（像素 / 秒），往外按 config/pull.js 变弱。负责人 12-24：「不是吸取范围太大 是吸力太强」→ 满级 340 → 260，
    //   而且只有黑球里有这么强；1～4 级原来整圈一样只有 28 / 65 / 122 / 210（比怪走路还慢，抓不住），现在是黑球表面的数，所以写得大一些（REVIEW）
    // radius × 1.3 = 外圈半径 100 / 114 / 130 / 146 / 164；觉醒 ×1.1 = 180，和极寒奇点一样大（负责人 12-24：「普通暗元素有点小…大小同步一下」；以前 62～88）
    // 用户 12-12：暗 = 吸（黑洞）；场上只有一个（cooldown = 黑洞消失后再等多久）；升级主要加黑洞范围和吸力；
    // 满级黑洞：掉进黑球的怪完全锁住直到消失，最后坍缩。吸力受韧性影响（精英 / Boss / 重型怪吸得慢）
    levels: [
      { damage: 12, cooldown: 0.9, count: 1, radius: 77, life: 2.8, pull: 110, desc: '打出一颗虚空球，飞到敌群里展开成黑洞：持续伤害（附带最大生命 2%），越靠近中间的怪吸得越狠、伤得越重' },
      { damage: 15, cooldown: 0.8, count: 1, radius: 88, life: 3.0, pull: 140, desc: '黑洞更大，吸力增强' },
      { damage: 18, cooldown: 0.8, count: 1, radius: 100, life: 3.2, pull: 175, desc: '黑洞更大，吸力增强' },
      { damage: 22, cooldown: 0.7, count: 1, radius: 112, life: 3.4, pull: 215, desc: '黑洞更大，吸力增强，持续更久' },
      { damage: 28, cooldown: 0.7, count: 1, radius: 126, life: 3.8, pull: 260, collapse: true, blackHole: true, desc: '完全黑洞：几乎停在敌群里，掉进中间的怪完全吸住直到消失，最后坍缩重创' },
    ],
    // T-083（Codex 12-21，首轮试调 REVIEW）：纯暗结算 0.3 → 0.6、基础 ×1.25（满级 28 → 35）、投放距离 420 → 350；
    // 每跳 = 基础 + min(最大生命 × 2%，基础 × pctCap)，坍缩 = 封顶后整跳 × 3。吸力 / 持续 / 空档不变。融合仍用上面的表和原百分比
    pure: { tick: 0.6, range: 350, pctCap: 3 },
    // 负责人 12-24：吸怪范围改小后暗起步太慢，1 级加四成 15 → 21；2 级跟着 19 → 22，不然升级反而掉伤害。3 级以后不动（REVIEW）
    pureLevels: [
      { damage: 21, near: 1, far: 1, cooldown: 0.9, count: 1, radius: 77, life: 2.8, pull: 110, desc: '打出一颗虚空球，飞到敌群里展开成黑洞：持续伤害（附带最大生命 2%，有上限），越靠近中间的怪吸得越狠，升级后也伤得越重' },
      { damage: 22, near: 1.1, far: 1, cooldown: 0.8, count: 1, radius: 88, life: 3.0, pull: 140, desc: '黑洞更大，吸力增强' },
      { damage: 23, near: 1.2, far: 0.96, cooldown: 0.8, count: 1, radius: 100, life: 3.2, pull: 175, desc: '黑洞更大，吸力增强' },
      { damage: 28, near: 1.3, far: 0.8, cooldown: 0.7, count: 1, radius: 112, life: 3.4, pull: 215, desc: '黑洞更大，吸力增强，持续更久' },
      { damage: 35, near: 1.4, far: 0.7, cooldown: 0.7, count: 1, radius: 126, life: 3.8, pull: 260, collapse: true, blackHole: true, desc: '完全黑洞：几乎停在敌群里，掉进中间的怪完全吸住直到消失，最后坍缩重创' },
    ],
  },

  // 水电合成 · 雷霆风暴（只能通过融合获得）：自身周围风暴，不停向范围内随机敌人劈闪电（感电 + 潮湿），3 次内眩晕
  storm: {
    name: '雷霆风暴', icon: '电', element: 'thunder', hidden: true,
    desc: '自身周围形成风暴，范围内敌人持续潮湿，不停劈向范围内的敌人，连续被劈会眩晕',
    marks: 3,                // 被劈满几次眩晕
    markTime: 2.5,           // 印记的有效时间
    stunTime: 0.9,
    targets: 5,              // 每次最多劈几个敌人（用户：区域内最多 3 个；12-12 又说攻击目标有点少、次数少 → 5）
    edgeBand: 22,            // 雷暴圈"碰到"的判定宽度（像素）
    edgeMul: 0.6,            // 碰到雷暴圈的伤害 = damage × 0.6
    edgeGap: 0.5,            // 同一敌人碰圈的伤害间隔
    conductSpread: 0.22,     // 风暴触发的传导：电弧伤害比例（普通 0.6）、数量不限，整个风暴里潮湿的都被电到
    conductGap: 0,           // 传导没有间隔：每一道雷都会传导给风暴里所有潮湿的敌人（用户：圈里一个怪应该被电很多次）
    conductMax: 60,
    conductRadius: 470,      // 从风暴里任何一点都能覆盖整个风暴（直径 460）
    wetTick: 0.5,            // 风暴区域每隔多少秒给范围内所有敌人挂潮湿（用户：雷暴区域也能挂潮湿；潮湿可被风的扩散带出去）
    // 用户：雷暴略弱 → 伤害 20→24；改为每 0.32 秒劈 3 个（约 9.4 次/秒，原来 7.7）；加上区域潮湿，传导覆盖整个风暴、碰圈也受伤
    levels: [
      { damage: 24, interval: 0.3, radius: 230, desc: '' },
      { damage: 24, interval: 0.3, radius: 230, desc: '' },
      { damage: 24, interval: 0.3, radius: 230, desc: '' },
      { damage: 24, interval: 0.3, radius: 230, desc: '' },
      { damage: 24, interval: 0.3, radius: 230, desc: '' },
    ],
  },

  // 水土合成 · 泥石流（只能通过融合获得）：朝敌群推出扇形泥浪，伤害 + 眩晕（土）+ 潮湿（水）+ 减速，并把敌人推离自己
  mudslide: {
    name: '泥石流', icon: '土', element: 'earth', hidden: true,
    desc: '朝敌群推出扇形泥浪：伤害、眩晕、潮湿、减速，并把敌人推离自己',
    speed: 300,              // 泥浪推进速度
    travel: 420,             // 推进距离（480 → 420，负责人 12-24 射程削弱，REVIEW）
    halfAngle: 0.6,          // 扇形半角（弧度）
    band: 46,                // 泥浪前沿的厚度（命中判定）
    carry: 0.75,             // 被卷进泥浪的敌人跟着往外推的比例
    slow: 0.5, slowTime: 2,  // 泥浆减速
    // 泥带（试验 mud，默认关，数值 REVIEW）：推过的扇形留 life 秒，每 tick 秒伤一次并减速
    //   出手时把 braceR 以内的怪往外推一把、陷住 stuck 秒，脚边也溅一圈半径 ringR 的泥（留在原地，不跟着走）
    mud: { life: 3, tick: 0.5, damage: 34, slow: 0.6, braceR: 190, brace: 600, stuck: 1, ringR: 230 },
    levels: [
      // 用户：水土强度略高 → 伤害 60→52（约 -13%；以后也可以靠新怪的强度 / 机制来压）
      { damage: 52, cooldown: 3.2, desc: '' }, { damage: 52, cooldown: 3.2, desc: '' }, { damage: 52, cooldown: 3.2, desc: '' },
      { damage: 52, cooldown: 3.2, desc: '' }, { damage: 52, cooldown: 3.2, desc: '' },
    ],
  },

  // 风土合成技能 · 沙尘暴（用户：风土给沙尘暴，效果要有新意、别和已有的趋同）：
  // 不是圈、不是龙卷——从主角脚下朝两个相反方向各推出一堵横贯屏幕的沙墙（全屏），
  // 扫到的敌人受砂石伤害并【致盲】：看不见主角、朝远离主角的方向乱走、不造成碰撞伤害、受到的伤害 +15%（精英时长减半，Boss 免疫）；
  // 用户第二次：要有旋风那种把怪推开的增益 → 墙把扫到的怪往外卷走最多 carryMax 像素。
  sandstorm: {
    name: '沙尘暴', icon: '土', element: 'earth', hidden: true,
    desc: '一堵沙墙扫过整个屏幕：砂石伤害并致盲（乱走、不造成碰撞伤害、受伤 +15%）',
    speed: 520,              // 沙墙推进速度
    travel: 760,             // 每堵墙最多推进这么远（两堵相反方向，合起来扫过整个屏幕；扫出屏幕就散，见 sandstorm.js）
    carry: 0.6,              // 被卷的敌人跟随沙墙的速度比例
    carryMax: 120,           // 每次最多把一只怪卷走多远（用户 12-12：击退太远 220 → 120）
    length: 980,             // 沙墙长度（垂直于推进方向，盖住屏幕宽度）
    band: 70,                // 沙墙半厚度（命中判定）
    blind: 2.2,              // 致盲秒数
    levels: [
      { damage: 70, cooldown: 4.2, desc: '' }, { damage: 70, cooldown: 4.2, desc: '' }, { damage: 70, cooldown: 4.2, desc: '' },
      { damage: 70, cooldown: 4.2, desc: '' }, { damage: 70, cooldown: 4.2, desc: '' },
    ],
  },

  // 风水合成技能 · 暴风雨（用户 12-14）：全图下雨，所有敌人每 wetTick 秒挂一次潮湿；
  // 身边 range 范围内（离主角至少 minDist）每 interval 秒随机刮起一个龙卷风，慢慢朝随机方向游走（龙卷风的其余数值同旋风）
  tempest: {
    name: '暴风雨', icon: '风', element: 'wind', hidden: true,
    desc: '整张地图下起暴风雨，所有敌人持续潮湿；身边范围内不停随机刮起龙卷风',
    wetTick: 0.5,            // 全图挂潮湿的间隔
    range: 320,              // 龙卷风刷新范围（以主角为中心）
    minDist: 80,             // 离主角至少这么远（不刷在脸上）
    wander: 70,              // 龙卷风游走速度（旋风是 210）
    maxAlive: 5,             // 场上最多同时几个
    // 负责人 12-24（大小整体收紧）：范围成长减半后这几股偏小、伤害掉一半 → 半径 60 → 66、伤害 26 → 38（REVIEW）
    speed: 70, spread: 0, sway: 18, carry: 0.85, push: 240, maxPerCast: 1, bonusCap: 0,
    hitInterval: 0.5, airTime: 0.8, landMul: 0.4,
    levels: [
      { damage: 38, interval: 0.7, radius: 66, life: 3.4, pull: 0, push: 240, desc: '' },
      { damage: 38, interval: 0.7, radius: 66, life: 3.4, pull: 0, push: 240, desc: '' },
      { damage: 38, interval: 0.7, radius: 66, life: 3.4, pull: 0, push: 240, desc: '' },
      { damage: 38, interval: 0.7, radius: 66, life: 3.4, pull: 0, push: 240, desc: '' },
      { damage: 38, interval: 0.7, radius: 66, life: 3.4, pull: 0, push: 240, desc: '' },
    ],
  },

  // 电毒合成技能 · 毒雷网（用户：电和毒太弱，形态上可以调）：毒电针播种中毒 → 中毒的敌人之间连成电网，
  // 每次结网每条电弧两端受伤（每层中毒 +10%）、毒沿电弧蔓延；主角和最近的中毒敌人之间有系绳。怪越密网越大。
  toxnet: {
    name: '毒雷网', icon: '电', element: 'thunder', hidden: true,
    desc: '毒电针让敌人中毒，中毒的敌人之间连成电网：持续电击、毒沿电网蔓延',
    range: 400,              // 播种 / 结网范围（460 → 400，负责人 12-24 射程削弱，REVIEW）
    seedEvery: 0.7, seeds: 3, seedStacks: 3,
    pulse: 0.35,             // 结网结算间隔
    links: 2,                // 每个节点最多主动连几条
    linkDist: 190,           // 电弧最长距离
    tether: 320, tetherMul: 1.6,
    stackBonus: 0.1,         // 每层中毒，电网伤害 +10%
    levels: [
      { seedDamage: 30, linkDamage: 9, desc: '' }, { seedDamage: 30, linkDamage: 9, desc: '' }, { seedDamage: 30, linkDamage: 9, desc: '' },
      { seedDamage: 30, linkDamage: 9, desc: '' }, { seedDamage: 30, linkDamage: 9, desc: '' },
    ],
  },

  // 土电合成技能 · 雷岩柱（用户：土电融合好奇怪 → 换形态）：在敌群里升起避雷岩柱，升起时震晕周围，之后不断引雷劈周围的敌人
  rodpillar: {
    name: '雷岩柱', icon: '电', element: 'thunder', hidden: true,
    desc: '敌群中升起避雷岩柱：升起时震晕周围，之后不断引雷劈向周围的敌人',
    range: 380,              // 在多远内找敌群（420 → 380，负责人 12-24 射程削弱，REVIEW）
    every: 2.2, maxPillars: 3, life: 6.5,
    raiseRadius: 95, stun: 0.6,
    zapEvery: 0.45, zapRange: 230, zapTargets: 3,
    levels: [
      { raiseDamage: 45, zapDamage: 24, desc: '' }, { raiseDamage: 45, zapDamage: 24, desc: '' }, { raiseDamage: 45, zapDamage: 24, desc: '' },
      { raiseDamage: 45, zapDamage: 24, desc: '' }, { raiseDamage: 45, zapDamage: 24, desc: '' },
    ],
  },

  // 火 · 陨火：向屏幕内敌人最密集处砸陨石，爆炸 + 灼烧，落点留下燃烧地面（爆发 + 范围持续灼烧）
  meteor: {
    name: '陨火', icon: '火', element: 'fire', hidden: true, // 用户觉得像别的游戏的技能 → 不进选项，代码保留
    desc: '向敌群砸下陨石，爆炸并留下燃烧的地面',
    warnTime: 0.45,          // 预警圈时间
    fallTime: 0.28,          // 下落时间
    groundMul: 0.25,         // 燃烧地面每次结算伤害 = 陨石伤害 × 0.25
    groundTick: 0.5,
    maxPerCast: 4,           // 每次最多几颗（含多重施法 +1）
    levels: [
      { damage: 32, cooldown: 2.6, count: 1, radius: 80,  ground: 2.0, desc: '向敌群砸下陨石，爆炸并留下燃烧的地面' },
      { damage: 40, cooldown: 2.4, count: 1, radius: 88,  ground: 2.5, desc: '伤害 +8，燃烧地面持续更久' },
      { damage: 44, cooldown: 2.3, count: 2, radius: 92,  ground: 2.5, desc: '陨石 +1' },
      { damage: 54, cooldown: 2.1, count: 2, radius: 104, ground: 3.0, desc: '伤害 +10，爆炸范围扩大' },
      { damage: 66, cooldown: 1.9, count: 3, radius: 116, ground: 3.5, desc: '陨石 +1，燃烧地面持续 3 秒半' },
    ],
  },

  // 毒 · 毒沼路径：走过的地方留下毒沼，踩进去的敌人叠加中毒（持续伤害 + 易伤）；站着不动不产生（鼓励走位）
  // （火 → 路径 → 毒的来回见日志；最终：火 = 烈焰领域高频灼烧，毒 = 路径）
  trail: {
    name: '毒沼路径', icon: '毒', element: 'poison',
    desc: '走过的地方留下毒沼，踩到的敌人叠加中毒（持续伤害、受伤加深，死亡时传染给周围）',
    step: 26,                // 每移动多少像素留下一团毒沼
    tick: 0.5,               // 每团毒沼的结算间隔
    // 几团叠在一起怎么算：all 每团都打；one 同一只怪每次结算只吃一团。
    // 纯毒用 one（ES-BAL-13，负责人 12-24：「满级毒元素怎么伤害这么高」→ 量过、同意改，docs/balance-single-elements.md）：
    // 原来 all，满级时首领平均同时踩着 19 团。融合（蚀魂毒沼）先不动，照旧 all。训练场的技能面板里可以换着比
    stack: 'all',
    // hasteGain：冷却缩短变快的那部分吃几成（ES-HASTE-03，负责人 01-02 同意减半：满级毒拿满冷却后清小怪比第二名火快三成多）。融合先不动，照旧全吃
    pure: { stack: 'one', hasteGain: 0.5 },
    glow: 0.2,               // 发光层透明度（毒暗）
    levels: [
      { damage: 8,  radius: 38, duration: 2.5, desc: '走过的地方留下毒沼，踩到的敌人叠加中毒' },
      { damage: 10,  radius: 42, duration: 3.0, desc: '伤害 +2，毒沼更宽、持续更久' },
      { damage: 13, radius: 46, duration: 3.5, desc: '伤害 +3，毒沼更宽、持续更久' },
      { damage: 17, radius: 50, duration: 4.0, desc: '伤害 +4，毒沼更宽、持续更久' },
      { damage: 21, radius: 56, duration: 5.0, desc: '伤害 +4，毒沼大幅加宽、持续 5 秒' },
    ],
  },

  // 毒 · 瘴气（做了一版，火改成领域后两者重复 → 不进选项，代码保留）
  miasma: {
    name: '瘴气', icon: '毒', element: 'poison', hidden: true,
    desc: '自身周围弥漫毒雾，持续叠加中毒（持续伤害、受伤加深）',
    levels: [
      { damage: 6,  tick: 0.5, radius: 115, slow: 0,    desc: '自身周围弥漫毒雾，持续叠加中毒' },
      { damage: 8,  tick: 0.5, radius: 125, slow: 0,    desc: '伤害 +2，毒雾扩大' },
      { damage: 9,  tick: 0.5, radius: 140, slow: 0.15, desc: '毒雾中的敌人减速 15%' },
      { damage: 12, tick: 0.45, radius: 155, slow: 0.15, desc: '伤害 +3，结算更快，毒雾扩大' },
      { damage: 15, tick: 0.4, radius: 175, slow: 0.2,  desc: '伤害 +3，毒雾扩大，减速 20%' },
    ],
  },

  // 土 · 岩盾（防御向）：用户 2026-12-12 改版——被动减少碰撞伤害 + 定期震地；震地随等级变强，满级三段
  // （每段从身边往外扩一圈，参考"深海泰坦 E"那种三段向外的震荡，只借鉴机制）。
  guard: {
    name: '岩盾', icon: '土', element: 'earth',
    desc: '减少受到的碰撞伤害，并定期震地（眩晕 + 击退），等级越高震得越多，满级三段',
    orbit: 46,               // 环绕石块半径（只是外观，数量 = 减伤档位）
    ringSpikes: 11,          // 每段震地冒出的岩刺数量（圈变大了，9 → 11 才不显稀）
    spikeScale: 1.3,         // 岩刺大小（负责人 12-24：模型调大；只是外观）
    waveGap: 0.3,            // 多段震地每段的间隔（秒）
    // 用户 12-13：震地范围太大、击飞太远 → 半径 100～125 → 75～90、每段扩大 0.55 → 0.3（满级第三段 262 → 144）；
    // 击退 240 → 220 且按距离衰减（core/math.js knockFalloff：中心 ×1.2 → 边缘 ×0.15），一次震地每只怪只退一次
    // 负责人 12-24：圈又有点太小、满级范围加成后又不小 → 基础放大、成长减小（REVIEW）：
    // 半径 75～90 → 96～110，每段扩大 0.3 → 0.25。满级第三段 144 → 165；范围也满级 216 → 206
    // 负责人 12-24 又说绝大部分技能基础偏小 → 96～110 → 106～112（1 级 +10%；满级第三段 168，不超过 12-13 定的 170）
    waveGrow: 0.25,          // 每段比上一段半径大多少（倍）
    // 12-14（用户）：近距离击退增加、做成反比例函数：贴身的怪被推到第二环外（第二环半径 + reachPad），越远越不明显，边缘只有小眩晕
    reachPad: 14,
    levels: [
      { dr: 0.12, pulse: 4.0, waves: 1, damage: 20, radius: 106, desc: '碰撞伤害 -12%，每 4 秒震地一次（眩晕 + 击退，越近震得越远）' },
      { dr: 0.16, pulse: 3.8, waves: 1, damage: 24, radius: 108, desc: '碰撞伤害 -16%，伤害 +4' },
      { dr: 0.20, pulse: 3.6, waves: 2, damage: 27, radius: 109, desc: '震地变成两段（第二段更大），碰撞伤害 -20%' },
      { dr: 0.25, pulse: 3.4, waves: 2, damage: 31, radius: 110, desc: '碰撞伤害 -25%，伤害 +4，震得更频繁' },
      { dr: 0.30, pulse: 3.2, waves: 3, damage: 36, radius: 112, desc: '满级：震地三段一圈比一圈大，碰撞伤害 -30%' },
    ],
    // T-083（Codex 12-21，首轮试调 REVIEW）：纯土震地间隔 ×0.75（满级 3.2 → 2.4）、每击同比例下调（36 → 27），每级每秒伤害不变；
    // 三段间隔 0.3、接触减伤不变。融合仍用上面的表
    // ES-BAL-13（负责人 12-24 同意，REVIEW）：1 级几乎打不动怪（第 1 关 90 秒还是 1 级）→ 伤害 1 级 ×3、往后收到满级 ×2（15～27 → 45～54）；
    // 觉醒的伤害加成相应收小（config/mains.js），被动点满后和原来差不多，不会又肉又痛
    pureLevels: [
      { dr: 0.12, pulse: 3.0,  waves: 1, damage: 45, radius: 106, desc: '碰撞伤害 -12%，每 3 秒震地一次（眩晕 + 击退，越近震得越远）' },
      { dr: 0.16, pulse: 2.85, waves: 1, damage: 47, radius: 108, desc: '碰撞伤害 -16%，伤害 +2' },
      { dr: 0.20, pulse: 2.7,  waves: 2, damage: 49, radius: 109, desc: '震地变成两段（第二段更大），碰撞伤害 -20%' },
      { dr: 0.25, pulse: 2.55, waves: 2, damage: 51, radius: 110, desc: '碰撞伤害 -25%，伤害 +2，震得更频繁' },
      { dr: 0.30, pulse: 2.4,  waves: 3, damage: 54, radius: 112, desc: '满级：震地三段一圈比一圈大，碰撞伤害 -30%' },
    ],
  },

  // 土 · 裂地（R4 第一版，用户希望土往防御方向发展 → 改用岩盾；代码保留，不进选项）
  fissure: {
    name: '裂地', icon: '土', element: 'earth', hidden: true,
    desc: '岩刺朝敌人方向依次破土而出，刺中的敌人眩晕',
    range: 420,              // 索敌距离
    spacing: 44,             // 岩刺间距
    stepTime: 0.045,         // 相邻岩刺冒出的时间间隔
    spikeLife: 0.55,         // 每根岩刺停留时间
    fan: 0.42,               // 多条裂缝之间的夹角
    levels: [
      { damage: 24, cooldown: 2.2, spikes: 6,  lines: 1, radius: 34, desc: '岩刺朝敌人方向依次破土而出，刺中的敌人眩晕' },
      { damage: 30, cooldown: 2.0, spikes: 7,  lines: 1, radius: 36, desc: '伤害 +6，裂缝更长' },
      { damage: 33, cooldown: 2.0, spikes: 8,  lines: 2, radius: 38, desc: '裂缝 +1（扇形）' },
      { damage: 41, cooldown: 1.8, spikes: 9,  lines: 2, radius: 42, desc: '伤害 +8，岩刺更大、裂缝更长' },
      { damage: 50, cooldown: 1.6, spikes: 11, lines: 3, radius: 46, desc: '裂缝 +1，眩晕更久' },
    ],
  },

  // 火 · 烈焰领域：自身周围一圈火，高频（每 0.25 秒）伤害范围内所有敌人并叠灼烧——火 = 高频持续扣血；
  // 和水（范围挂潮湿 buff）区分开；风的扩散可以把灼烧扩散出去（用户）
  // 火 · 烈焰喷射（用户 2026-12-12：很多技能都是圈，火换个形状）→ 朝敌人最密的方向持续喷扇形火焰，高频灼烧。
  // 面积约为烈焰领域的 1/4，所以伤害约 2 倍（范围越小伤害越高）。length = 喷射距离，half = 扇形半角（弧度）
  flame: {
    name: '烈焰喷射', icon: '火', element: 'fire',
    // 负责人 12-24：射程削弱（满级 + 范围满级 393 → 328）；1 级更长更宽（190 → 205、半角 0.45 → 0.5），满级不变。REVIEW
    desc: '朝敌人最密集的方向持续喷出扇形火焰，高频灼烧',
    levels: [
      { damage: 6,  tick: 0.2,  length: 205, half: 0.5, desc: '朝敌人最密集的方向持续喷出扇形火焰，高频灼烧' },
      { damage: 8,  tick: 0.2,  length: 218, half: 0.52, desc: '伤害 +33%，喷得更远' },
      { damage: 9,  tick: 0.18, length: 232, half: 0.55, desc: '伤害 +13%，结算更快，火焰更宽' },
      { damage: 11, tick: 0.18, length: 246, half: 0.57, desc: '伤害 +22%，喷得更远、更宽' },
      { damage: 13, tick: 0.16, length: 262, half: 0.6,  desc: '伤害 +18%，结算更快，火焰大幅加长' },
    ],
  },

  // 火 · 烈焰领域（旧，hidden：被烈焰喷射替代，代码保留）
  aura: {
    name: '烈焰领域', icon: '火', element: 'fire', hidden: true,
    desc: '自身周围燃起火焰，高频持续灼烧范围内的敌人',
    levels: [
      { damage: 3,  tick: 0.25, radius: 144, slow: 0,    desc: '自身周围燃起火焰，高频持续灼烧范围内的敌人' },
      { damage: 4,  tick: 0.25, radius: 156, slow: 0,    desc: '伤害 +25%，范围扩大' },
      { damage: 4,  tick: 0.25, radius: 175, slow: 0.12, desc: '伤害 +20%，火中的敌人减速 12%' },
      { damage: 6,  tick: 0.22, radius: 194, slow: 0.12, desc: '伤害 +33%，结算更快，范围扩大' },
      { damage: 7, tick: 0.2,  radius: 219, slow: 0.18, desc: '伤害 +25%，结算更快，范围扩大' },
    ],
  },

  // 水 · 潮汐环：以自身为中心扩散水波，击退并潮湿
  nova: {
    name: '潮汐环', icon: '水', element: 'water',
    desc: '以自身为中心扩散水波，击退并使敌人潮湿',
    // 负责人 12-24：满级后打得太远（完全觉醒 + 范围满级 559，屏幕半宽只有 360）→ 半径 200～270 → 195～250，
    // 觉醒的范围加成也调小（config/mains.js）；基础体积偏小 → 1 级 195 → 210。满级 + 范围满级 405 → 312。REVIEW
    // ES-MAIN-01 规则 4（起步慢单独调一级数值）：1～4 级伤害 10/13/15/19 → 15/17/18/20，5 级不动（水满级已经偏强）。
    // 第 7 关突袭开局打死第一只怪 24 → 14 秒；第 4 关整关同种子 162 局死 64 → 47。REVIEW
    expandTime: 0.55,        // 水波从 0 扩到最大半径的时间
    waveGap: 0.3,            // 多道水波之间的间隔
    levels: [
      { damage: 15, cooldown: 2.6, radius: 210, waves: 1, knockback: 200, desc: '以自身为中心扩散水波，击退并潮湿' },
      { damage: 17, cooldown: 2.4, radius: 220, waves: 1, knockback: 210, desc: '伤害 +2，范围扩大' }, // T-028：说明和实际伤害差同步（Lv2 +2、Lv4 +2、Lv5 +4）
      { damage: 18, cooldown: 2.2, radius: 230, waves: 2, knockback: 220, desc: '水波 +1' },
      { damage: 20, cooldown: 2.0, radius: 240, waves: 2, knockback: 240, desc: '伤害 +2，范围扩大，冷却缩短' },
      { damage: 24, cooldown: 1.8, radius: 250, waves: 3, knockback: 260, desc: '水波 +1，伤害 +4' },
    ],
    // 负责人 12-24：「水不融合比较强 因为有个比较强的击退 几乎可以挂机」→ 同一只怪接连被推，一次比一次推得近：
    // 每次 × mul，最少 min，隔 rest 秒没被推就恢复。1、2 级的浪隔得久（2.4 秒以上），不受影响。只管纯水，融合照旧。REVIEW
    tire: { mul: 0.6, min: 0.15, rest: 2.3 },
    // ES-BAL-13（负责人 12-24 同意，REVIEW）：1 级太弱（第 1 关 90 秒才 2 级）→ 纯水 1 级伤害 10 → 20，满级 24 不变，
    // 中间几级跟着挪（不然升级反而变弱），其他数同上。融合照旧用上面的表
    pureLevels: [
      { damage: 20, cooldown: 2.6, radius: 210, waves: 1, knockback: 200, desc: '以自身为中心扩散水波，击退并潮湿' },
      { damage: 21, cooldown: 2.4, radius: 220, waves: 1, knockback: 210, desc: '伤害 +1，范围扩大，冷却缩短' },
      { damage: 22, cooldown: 2.2, radius: 230, waves: 2, knockback: 220, desc: '水波 +1，伤害 +1' },
      { damage: 23, cooldown: 2.0, radius: 240, waves: 2, knockback: 240, desc: '伤害 +1，范围扩大，冷却缩短' },
      { damage: 24, cooldown: 1.8, radius: 250, waves: 3, knockback: 260, desc: '水波 +1，伤害 +1' },
    ],
  },

  // 风 · 旋风：朝最近的敌人方向直线推进的龙卷风（多个时扇形散开），卷到的敌人被击飞，并被龙卷风带着远离主角
  tornado: {
    name: '旋风', icon: '风', element: 'wind',
    desc: '向敌人推出龙卷风，卷到的敌人被击飞并被吹开',
    speed: 210,              // 推进速度
    spread: 0.5,             // 多个龙卷风之间的夹角（弧度）
    sway: 14,                // 前进时左右轻微摆动的幅度（像素）
    carry: 0.85,             // 漩涡（mod carry）：卷在里面的敌人跟着移动的比例
    push: 200,               // 往周围吹开的力度（× 风的击退倍率 1.5；用户 12-12：龙卷风改成往周围推 / 击飞，不再带走 / 吸怪）
    maxPerCast: 3,           // 每次最多放出几个（含多重施法、融合加成）
    maxAlive: 4,             // 场上最多同时存在几个（避免后期满屏龙卷风）
    owe: 2,                  // 场上满了放不下的先欠着，空出位置再补，一次最多补到几个（REVIEW）
    maxTotal: 6,             // 连风暴眼分裂出来的小龙卷风一起最多几个（负责人 12-24：旋风又多又大，占满屏幕）
    galeAlive: 2,            // 融合后保留的那份普通旋风最多几个（融合旋风另算 maxAlive）
    bonusCap: 1,             // 多重施法对旋风最多 +1
    hitInterval: 0.5,        // 同一个敌人被旋风再次命中的间隔
    airTime: 0.8,            // 击飞浮空时间
    landMul: 0.4,            // 落地伤害 = 命中伤害 × 0.4（旋风以控制为主，伤害偏低）
    // T-084（Codex 12-21，试验 REVIEW）：纯风的路径。每 every 秒在前方 ahead 处、半径 look 内找目标，有限转向（每次最多 turn 弧度）；
    // 分数 = 邻近敌人数（near 内）+ 带状态的加 statusW；别的风瞄着的点 split 以内不选（分路）；附近没怪保持原方向。融合旋风仍走直线
    pure: { steer: { every: 0.4, turn: 0.6, ahead: 110, look: 240, near: 80, statusW: 1.5, split: 140, maxCand: 24 },
      // T-086（负责人 12-22 同意，REVIEW）：每股风从直接命中的敌人身上带走一种技能直接打上的状态，带 time 秒，同类刷新、过期才换；
      // 之后命中的新敌人每只挂一次：灼烧最多 burnMax 层、毒 1 层、潮湿、寒冷只减速；keep = 挂上后的最短秒数。不带感电
      carryStatus: { time: 1.5, burnMax: 2, keep: 2 } },
    levels: [
      { damage: 8,  cooldown: 2.4, count: 1, radius: 56, life: 2.0, pull: 0, push: 200, desc: '向敌人推出龙卷风，卷到的敌人被击飞并被吹开' },
      { damage: 10, cooldown: 2.2, count: 1, radius: 58, life: 2.0, pull: 0, push: 210, desc: '冷却缩短' },
      { damage: 12, cooldown: 2.2, count: 2, radius: 60, life: 2.1, pull: 0, push: 220, desc: '龙卷风 +1（扇形推出）' },
      { damage: 14, cooldown: 2.0, count: 2, radius: 66, life: 2.4, pull: 0, push: 250, desc: '龙卷风变大，吹得更远' },
      { damage: 18, cooldown: 1.8, count: 2, radius: 72, life: 2.6, pull: 0, push: 320, desc: '龙卷风更大，把周围的敌人远远吹开' },
    ],
    // ES-BAL-13（负责人 12-24 同意，REVIEW）：风是辅助、机制为主，伤害不用高，但不能越到后面越垫底 →
    // 纯风伤害 1 级 ×1.5、逐级加到满级 ×2（8～18 → 12～36），其他数同上。融合（含保留的那份旋风）照旧用上面的表
    pureLevels: [
      { damage: 12, cooldown: 2.4, count: 1, radius: 56, life: 2.0, pull: 0, push: 200, desc: '向敌人推出龙卷风，卷到的敌人被击飞并被吹开' },
      { damage: 16, cooldown: 2.2, count: 1, radius: 58, life: 2.0, pull: 0, push: 210, desc: '伤害 +4，冷却缩短' },
      { damage: 20, cooldown: 2.2, count: 2, radius: 60, life: 2.1, pull: 0, push: 220, desc: '龙卷风 +1（扇形推出），伤害 +4' },
      { damage: 26, cooldown: 2.0, count: 2, radius: 66, life: 2.4, pull: 0, push: 250, desc: '伤害 +6，龙卷风变大，吹得更远' },
      { damage: 36, cooldown: 1.8, count: 2, radius: 72, life: 2.6, pull: 0, push: 320, desc: '伤害 +10，龙卷风更大，把周围的敌人远远吹开' },
    ],
  },

  // 电 · 连锁闪电：击中最近的敌人并在敌人之间弹跳，每跳伤害衰减，命中感电
  chain: {
    name: '连锁闪电', icon: '电', element: 'thunder',
    desc: '闪电击中最近的敌人并在敌人之间弹跳',
    range: 400,              // 第一个目标的索敌距离（比激光远，是闪电的优势；屏幕半宽 360；420 → 400，负责人 12-24，REVIEW）
    bounceRange: 190,        // 每次弹跳的最大距离
    falloff: 0.88,           // 每弹跳一次伤害 ×0.88
    levels: [
      // 用户 2026-12-12：闪电攻击频率偏低 → 冷却 1.6/1.3/1.2/1.1/1.0 → 1.15/0.95/0.88/0.8/0.72（约快 40%，伤害不变）
      { damage: 23, cooldown: 1.15, targets: 3, chains: 1, desc: '闪电击中最近的敌人并弹跳 3 个目标' },
      { damage: 28, cooldown: 0.95, targets: 4, chains: 1, desc: '伤害 +5，弹跳 +1' },
      { damage: 32, cooldown: 0.88, targets: 5, chains: 1, desc: '弹跳 +1，冷却缩短' },
      { damage: 39, cooldown: 0.8, targets: 6, chains: 1, desc: '伤害 +6，弹跳 +1' },
      { damage: 48, cooldown: 0.72, targets: 7, chains: 2, desc: '同时释放 2 道闪电，弹跳 +1' },
    ],
    // T-083（Codex 12-21，首轮试调 REVIEW）：纯电首次索敌 420 → 600 → 480（负责人 12-24 射程削弱；只打屏幕内）、跳跃 190 → 220、冷却 ×0.833（满级 0.72 → 0.6）、
    // 伤害同比例下调（满级 48 → 40），每级每秒伤害不变；双链、每链 7 个、去重、0.88 衰减不变。融合仍用上面的表
    pure: { range: 480, bounceRange: 220 },
    pureLevels: [
      { damage: 19, cooldown: 0.96, targets: 3, chains: 1, desc: '闪电击中最近的敌人并弹跳 3 个目标' },
      { damage: 23, cooldown: 0.79, targets: 4, chains: 1, desc: '伤害 +4，弹跳 +1' },
      { damage: 27, cooldown: 0.73, targets: 5, chains: 1, desc: '弹跳 +1，冷却缩短' },
      { damage: 33, cooldown: 0.67, targets: 6, chains: 1, desc: '伤害 +6，弹跳 +1' },
      { damage: 40, cooldown: 0.6, targets: 7, chains: 2, desc: '同时释放 2 道闪电，弹跳 +1' },
    ],
  },

  // 冰 · 霜棱环：冰锥环绕自身旋转（没有冷却），接触伤害并叠寒冷
  orbit: {
    name: '霜棱环', icon: '冰', element: 'ice',
    desc: '冰锥环绕自身旋转，接触伤害并叠加寒冷，叠满冻结；能挡住飞来的子弹',
    hitInterval: 0.45,       // 同一个敌人被冰锥再次命中的间隔
    maxFreeze: 0.5,          // 满级后被冰锥打中的冻结秒数
    shardRadius: 18,         // 冰锥的命中半径（按 1 倍贴图）
    // 负责人 12-24：圈有点太小、满级范围加成后又不小 → 冰锥和基础半径放大、成长减小（REVIEW）：
    // 环绕半径 95～125 → 118～140，冰锥 1.15 倍 → 1.45 倍。满级 125 → 140；范围也满级 187 → 175
    // 同一天又说绝大部分技能基础偏小 → 126～142
    shardScale: 1.45,        // 冰锥大小（贴图和命中半径一起）
    levels: [
      // 用户 12-12：冰有点弱 → 伤害 +15%（16/20/23/29/35 → 18/23/26/33/40），冰锥挡飞行道具（orbit.js blockShots）
      { damage: 18, count: 2, orbit: 126, spin: 2.8, desc: '2 枚冰锥环绕自身，寒冷减速，叠 3 层冻结；冰锥能挡住飞来的子弹' },
      { damage: 23, count: 3, orbit: 126, spin: 2.8, desc: '冰锥 +1，伤害 +5' },
      { damage: 26, count: 3, orbit: 134, spin: 3.1, desc: '伤害 +3，环绕半径扩大、转得更快' },
      { damage: 33, count: 4, orbit: 134, spin: 3.1, desc: '冰锥 +1，伤害 +7' },
      { damage: 40, count: 5, orbit: 142, spin: 3.4, desc: '冰锥 +1，被冰锥打中会短暂冻结' },
    ],
    // ES-BAL-13（负责人 12-24 同意，REVIEW）：冻怪、挡子弹已经是最强的，满级清虫潮的伤害还排第二 → 纯冰满级伤害 40 → 28，
    // 1 级不变、中间几级跟着压，冻结不动。觉醒的伤害加成相应加大（config/mains.js），觉醒以后和原来一样。融合照旧用上面的表
    pureLevels: [
      { damage: 18, count: 2, orbit: 126, spin: 2.8, desc: '2 枚冰锥环绕自身，寒冷减速，叠 3 层冻结；冰锥能挡住飞来的子弹' },
      { damage: 20, count: 3, orbit: 126, spin: 2.8, desc: '冰锥 +1，伤害 +2' },
      { damage: 22, count: 3, orbit: 134, spin: 3.1, desc: '伤害 +2，环绕半径扩大、转得更快' },
      { damage: 25, count: 4, orbit: 134, spin: 3.1, desc: '冰锥 +1，伤害 +3' },
      { damage: 28, count: 5, orbit: 142, spin: 3.4, desc: '冰锥 +1，伤害 +3，被冰锥打中会短暂冻结' },
    ],
  },
};
