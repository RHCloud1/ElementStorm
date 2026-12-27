// 元素风暴（V3.1 第 08 章，T-109～115 试验，默认关：config/trials.js storm）。全部是第一版试验值（REVIEW）。
//   第一次融合或觉醒后开始充能；充满时共鸣最高的元素（够 tier 点）在附近生成风眼，走进去，整片战场按这种元素的规则过一阵。
//   风眼留 eyeLife 秒，没进去就等 gap 秒换个地方再出，重新排一次名；风暴进行时不充能，结束从 0 开始。
export const STORM = {
  ver: 1,          // 快照版本：以后改了规则，旧快照只认能认的部分
  need: 100,       // 充满
  window: 10,      // 每几秒结一次账
  // 充能：base 这 10 秒打出过有效伤害；react 每种不同的反应（10 秒里同一种只算一次）；own 领先元素占有效伤害的比例 × 它；
  //       elite 打死精英 / 首领；terminal 融合或觉醒；altar 祭坛、cursed 诅咒宝箱（拿了才算）
  gain: { base: 2, react: 2, own: 4, elite: 5, terminal: 10, altar: 5, cursed: 15, trial: 10, merchant: 5 },
  tier: 4,         // 几点共鸣才出得来
  react: { from: 5, mul: 1.2 }, // 5 点起：这种元素打出的增伤反应再加两成
  long: 6,         // 6 点起风暴更久
  dur: [10, 14],
  strong: [7, 8],  // 7 点机制更强，8 点完整形态（各风暴 lv 0 / 1 / 2）
  first: 1,        // 第一次融合 / 觉醒送的共鸣点（觉醒投自己，融合选一边）
  dist: 300,       // 风眼离主角多远
  side: 235,       // 左右最多偏这么多：竖屏窄，再远就被屏幕边切掉（那个方向的风眼会近一点）
  eyeR: 62,        // 走进多近算踩到
  eyeLife: 20,
  gap: 10,
};

// 新的共鸣阶梯（只在打开试验的局里）：一点一阶到 8 阶；伤害加成还是最多 6 阶那么多，7、8 阶给风暴
export const STORM_STEPS = [1, 2, 3, 4, 5, 6, 7, 8];

// 同分时的固定次序（主角元素永远先）
export const STORM_ORDER = ['thunder', 'ice', 'void', 'fire', 'water', 'wind', 'earth', 'poison', 'light'];

// 各元素的风暴：name 名字 / tip 出风眼时说一句 / src 伤害算在哪个技能的元素头上 / 其余是效果的数（systems/storm-fields.js、storm-fields2.js）。三个一档 = lv 0 / 1 / 2
export const STORMS = {
  thunder: {
    name: '天罚', tip: '专劈精英和潮湿的怪', src: 'chain',
    every: 0.55, n: [3, 4, 5], damage: 95, R: 78, link: 300, linkW: 26, linkDamage: 34,
  },
  ice: {
    name: '绝寒', tip: '怪转弯慢、子弹慢', src: 'orbit',
    turn: [2.2, 1.8, 1.4], shot: [0.6, 0.6, 0.5], every: 0.9, warn: 0.35, len: 560, w: 46, damage: 80, lines: [1, 1, 2],
  },
  void: {
    name: '永夜', tip: '黑日收小怪，绕着外圈打', src: 'voidorb',
    away: 270, R: [400, 430, 460], pull: [200, 220, 240], tick: 0.4, damage: 12, near: 1.5, far: 0.6, follow: 70, collapse: 150, per: 0.04, most: 25,
  },
  // 下面六种的效果在 systems/storm-fields2.js（设计表：第 08 章「九种天气必须改变九种战术」）
  fire: {
    name: '焚世', tip: '流火一道一道轮着烧，烧死的会炸开', src: 'flame',
    lanes: 5, w: 150, lit: [2, 2, 3], every: 2, warn: 0.5, tick: 0.4, damage: 26, burn: 12, burnT: 2, boom: 70, boomR: 88, booms: 3,
  },
  water: {
    name: '洪流', tip: '水洼连成一片，浪一到一起挨打', src: 'nova',
    pools: [3, 4, 5], R: 105, wet: 3, every: 3.4, lead: 0.9, speed: 620, damage: 90, push: 260, share: 0.5, most: 24,
  },
  wind: {
    name: '飓境', tip: '横风往一边吹，怪和子弹都会偏', src: 'tornado',
    drift: [80, 95, 110], shot: 70, tick: 0.5, damage: 14, carry: 0.9, carries: [5, 7, 9], reach: 190, keep: 2.5,
  },
  earth: {
    name: '地鸣', tip: '岩脊一段段震过去，冲锋会被截住', src: 'guard',
    every: 1.6, warn: 0.35, ridges: [1, 1, 2], seg: [5, 6, 6], step: 88, gap: 0.11, R: 68, damage: 85, boss: 0.5, stun: 0.45,
  },
  poison: {
    name: '瘟疫', tip: '怪死在哪，哪里就留毒，把后面的引过来踩', src: 'trail',
    seeds: 2, most: [7, 9, 11], R: 84, life: 5, apart: 95, tick: 0.5, damage: 16, dps: 6, keep: 3, stacks: 5,
  },
  light: {
    name: '极昼', tip: '三束光盯住最难打的，趁机一起打更疼', src: 'laser',
    n: 3, tick: 0.25, damage: 24, ramp: 2.5, rampT: 3, hop: 0.35, bare: [0.15, 0.2, 0.25], boss: 0.5,
  },
};
