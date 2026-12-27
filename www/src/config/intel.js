// 敌情：每张图开局来哪一类怪，开战前就告诉玩家（负责人 2026-12-24：「如果是那种数量多血量少的怪为主，那么开局就应该选 aoe 技能发育，
// 如果怪少血厚，就可以选光暗发育，给玩家更多选择体验」；「开局带突进的怪不能大量刷，不然难度太高」）。数值全是试验值（REVIEW）。
//   - 开局 OPEN 秒换成这一类怪，之后回到这张图自己的刷怪表；中段再来一波相反的（WAVE），逼着补另一类技能。
//   - 会突进的怪（冲刺 / 瞬移贴脸 / 冲过来自爆）：任何模式开局 DASH.from 秒都不出；OPEN 秒内场上最多 DASH.max 只、
//     每 DASH.gap 秒最多来一只，精英也不用它们（spawner.js draw）。
//   - 每秒刷出来的总血量和原来的刷怪表一样（× tough 微调），只是换成很多只薄的或几只厚的；经验也补成一样多，所以选错只是慢一点。
//   - 敌情那几段出来的怪「怕」适合的那几种元素：受到的伤害 ×weak（怪自己的抗性不低于 1 再乘，水蛭平时抗水、虫潮里也怕水）。
//     只靠怪的搭配，选对选错的差别小到看不出来（实测），所以写成一条明确的规则；小怪吃得到，精英和首领不吃。
//   - 重甲、突袭从第 WARM 秒才上，之前还是这张图平常的小怪（也吃「怕」）：一级技能打不动厚怪、也拦不住四面来的快怪，
//     一开场就上的话，选错元素一级都升不了，暗、水起步二三十秒就被围死（实测，见 docs/design-loot-loop.md）。
//   - 没通关过的关用固定的一类（FIRST，第 1 关保持原样）；通关以后按日期轮换，同一天同一张图大家一样。
//   - 只给主线：独立无尽、每日挑战、训练场都不用。
/**
 * @module M05
 * @feature ES-INTEL-01
 * @owner Claude（主要开发者，直接推 main；怪种 / 数值 Codex）
 * @status REVIEW
 * @contract 纯函数，不碰存档和随机数；总血量、总经验和原刷怪表一致；开局会突进的怪不超过 DASH 的上限
 * @depends config/stages.js（刷怪表）, config/enemies.js, M05/spawner（squad / dash / xpMul）
 * @verify tools/test/check-intel.mjs、balance-intel.mjs（各起始元素对三类敌情）
 * @evidence pending
 * @completed pending
 */
import { ENEMIES } from './enemies.js';
import { THEMES } from './stages.js';

// fit：这一类怪怕的元素；weak：怕的元素伤害倍数；counter：中段那一波换成哪一类；tough：总血量再乘多少（经验不跟着变）；
// thick：单只血量再乘多少（只数按比例减少，个头按 THICK_SIZE 放大）；spread：一队拉开、隔多远一只（不写 = 抱团）；warm：第几秒才上（不写 = 一开场）；
// crowd：开局场上最多几只（不写 = CROWD）；calm：掺多少平常的慢怪（1 = 和这一类一样多）；xp：经验再乘多少（场上怪少，不补的话升级慢）——负责人 12-24：「开局完全没防守能力 少刷这种难处理的怪 本质是爽游」
const WARM = 20, WEAK = 1.5;
export const INTEL = {
  swarm: { name: '虫潮', color: 0x9fe870, css: '#b4f08a', desc: '一团一团涌过来，血少数量多', fit: ['fire', 'water', 'thunder', 'poison'], weak: WEAK, counter: 'armor', tough: 1 },
  armor: { name: '重甲', color: 0xffc46b, css: '#ffcf85', desc: '三只一队，血厚走得慢，韧性高', fit: ['light', 'void'], weak: WEAK, counter: 'swarm', tough: 0.8, thick: 1.6, spread: 70, warm: WARM }, // 隔 70：一级黑洞（外圈 100）罩得住两三只；隔 130 时只罩一只，暗反而最慢（实测）
  rush: { name: '突袭', color: 0xff8f7a, css: '#ffa593', desc: '快怪掺着慢的从四面来，突进的一次一只', fit: ['ice', 'earth', 'wind'], weak: WEAK, counter: 'armor', tough: 0.55, warm: WARM, crowd: 40, calm: 1, xp: 1.4 },
};
export const INTEL_IDS = Object.keys(INTEL);

export const CROWD = 80;                         // 开局 OPEN 秒：场上已经有这么多只就先不来（打得动的人碰不到，打不动的人不会被淹没）
export const THICK_SIZE = 1.18;                  // 加厚的怪画大一点
export const OPEN = 90;                          // 开局多少秒是这一类怪
export const WAVE = { at: 0.55, gap: 60, last: 35 }; // 中段那一波：关底时间的 55%，离前一个首领至少 gap 秒，持续多少秒
export const DASH = { from: 30, max: 1, gap: 12 };   // 会突进的怪：开局前 from 秒不出，之后场上最多 max 只、每 gap 秒最多来一只

// 没通关过的关第一次遇到哪一类（按地图顺序；null = 保持原来的刷怪表）
const FIRST = [null, 'swarm', 'armor', 'rush', 'armor', 'swarm', 'rush'];

// 每张图三类敌情各出什么怪：[怪, 权重, 一队几只]。虫潮抱团来，突袭一只一只从四面来
const CAST = {
  meadow: { swarm: [['slime', 3, 6], ['bat', 1, 6]], armor: [['beetle', 1, 3]], rush: [['bat', 6, 1], ['exploder', 1, 1]] },
  marsh: { swarm: [['leech', 2, 8], ['slime', 1, 6]], armor: [['beetle', 1, 3], ['riveter', 1, 3]], rush: [['leech', 3, 1], ['bat', 3, 1], ['exploder', 1, 1]] }, // 只有水蛭的话，水起步（水蛭抗水）一分钟升不了级
  lava: { swarm: [['bat', 1, 7], ['slime', 1, 6]], armor: [['riveter', 1, 3], ['beetle', 1, 3]], rush: [['bat', 6, 1], ['exploder', 1, 1]] },
  ice: { swarm: [['slime', 2, 6], ['bat', 1, 7]], armor: [['beetle', 1, 3], ['riveter', 1, 3]], rush: [['bat', 6, 1], ['wolf', 1, 1]] },
  storm: { swarm: [['bat', 1, 7], ['slime', 1, 6]], armor: [['gargoyle', 1, 3]], rush: [['bat', 6, 1], ['wisp', 1, 1]] },
  blight: { swarm: [['spider', 2, 7], ['slime', 1, 6]], armor: [['beetle', 1, 3], ['riveter', 1, 3]], rush: [['spider', 6, 1], ['exploder', 1, 1]] },
  abyss: { swarm: [['bat', 1, 7], ['slime', 1, 6]], armor: [['gargoyle', 1, 3]], rush: [['bat', 6, 1], ['shade', 1, 1]] },
};

// 会突进 / 瞬移贴脸 / 冲过来自爆的怪
export const isDasher = (id) => ['charger', 'blink', 'exploder'].includes(ENEMIES[id]?.behavior?.type);

const dayNo = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 864e5); };

// 第 n 关今天是哪一类（day：YYYY-MM-DD）；第 1 关通关前返回 null
export function intelFor(n, cleared, day) {
  const i = (n - 1) % THEMES.length;
  return cleared ? INTEL_IDS[(dayNo(day) + i) % INTEL_IDS.length] : FIRST[i];
}

// 刷一次平均出多少血、多少经验
function perSpawn(types) {
  let w = 0, hp = 0, xp = 0;
  for (const [id, k, squad] of types) {
    const e = ENEMIES[id], n = k * (squad || e.group || 1);
    w += k;
    hp += n * e.hp;
    xp += n * e.xp;
  }
  return { hp: hp / w, xp: xp / w };
}

// 刷怪表 T 在 t 秒的那一段和速率（同 systems/spawner.js 的算法）
function at(T, t) {
  let i = 0;
  while (i + 1 < T.length && T[i + 1].time <= t) i++;
  const s = T[i], span = s.span || (T[i + 1] ? T[i + 1].time - s.time : 300);
  return { s, end: s.time + span, rate: s.rate + (s.rateEnd - s.rate) * Math.min(1, (t - s.time) / span) };
}

// 原来的刷怪表截出 [a, b) 这一段
function own(T, a, b) {
  const out = [];
  for (let t = a; t < b;) {
    const { s, end, rate } = at(T, t);
    const last = s === T[T.length - 1], stop = last ? b : Math.min(b, end);
    const full = Math.max(1, end - t); // 最后一段照旧 300 秒爬到顶
    const k = Number.isFinite(stop) ? Math.min(1, (stop - t) / full) : 1;
    out.push({ ...s, time: t, span: Number.isFinite(stop) ? stop - t : full, rate, rateEnd: rate + (s.rateEnd - rate) * k, wave: t === s.time ? s.wave : undefined });
    t = stop;
  }
  return out;
}

// [a, b) 里原表换挡的时间点也切开：两头对上了，中间也对得上
const cuts = (T, a, b) => [a, ...T.map((s) => s.time).filter((t) => t > a && t < b), b];

// 这一类怪的一段：每秒总血量、总经验跟原来的表一样
function cast(T, a, b, kind, types, I = INTEL[kind]) {
  const thick = I.thick || 1;
  if (I.calm) types = [...types, ['slime', types.reduce((n, [, w]) => n + w, 0) * I.calm, 1]]; // 掺平常的慢怪
  const mix = perSpawn(types);
  mix.hp *= thick;
  const flow = (t) => { const { s, rate } = at(T, t), o = perSpawn(s.types); return { hp: rate * o.hp, xp: o.xp / o.hp }; };
  const x = flow(a), y = flow(b - 0.01);
  return {
    time: a, span: b - a, rate: (x.hp * I.tough) / mix.hp, rateEnd: (y.hp * I.tough) / mix.hp, types,
    intel: kind, fears: I, thick, spread: I.spread, xpMul: +((x.xp * (I.xp || 1)) / I.tough / (mix.xp / mix.hp)).toFixed(3),
  };
}

// 无尽轮换的一考（ES-SHIFT-01）：[a, b) 秒换成这一类怪，每秒总血量和原来的表一样。key = 用哪张图的怪；volley 的怪由 V 给
export function shiftSeg(stage, key, kind, a, b, V) {
  const back = THEMES.find((t) => t.key === key).enemies.filter((id) => ENEMIES[id].behavior?.type === 'ranged');
  const types = kind === 'volley' ? [V.front.slice(), ...(back.length ? back : ['toad', 'imp']).map((id) => [id, 1, 1])] : CAST[key][kind].map((x) => x.slice());
  return { ...cast(stage.spawn, a, b, kind, types, kind === 'volley' ? V : INTEL[kind]), shift: true };
}

// 中段那一波的起止（秒）
export function waveAt(stage) {
  const mid = Math.round(stage.bosses[stage.bosses.length - 1].at * WAVE.at);
  const a = Math.max(mid, ...stage.bosses.filter((b) => b.at <= mid).map((b) => b.at + WAVE.gap));
  return [a, a + WAVE.last];
}

/**
 * 怪潮（ES-WAVE-01，设计指导 §9「缺高密度怪潮阶段」）：关底首领来之前，一大群血很少的小怪从四周涌过来，给一段放开了割的时间。
 *   关底前 before 秒开始、一共 last 秒，剩下的时间够清场和捡经验；怪用这张图「虫潮」那几种，单只血 ×thin，每秒总血量是原来的 hp 倍，
 *   所以只数多好几倍；总经验 ×xp。场上到 crowd 只就先不来。不带「怕什么元素」，谁都能割。
 *   没有会突进的怪，主角跑的方向上照样少刷（M05/spawner ringPoint）。只给主线；第 1 关第一次通关前没有（保持原样）。
 * @module M05
 * @feature ES-WAVE-01
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 只有主线有；整段在最后一个首领之前结束；没有会突进的怪；场上不超过 crowd 只
 * @depends config/stages.js（刷怪表、首领时间）, M05/spawner（crowd / thick / xpMul）
 * @verify tools/test/check-tide.mjs
 * @evidence pending
 * @completed pending
 */
export const TIDE = { before: 75, last: 30, hp: 1.4, thin: 0.45, xp: 1.4, crowd: 160, name: '怪潮', desc: '数量很多，血很少' };

// 怪潮的起止（秒）
export function tideAt(stage) {
  const a = stage.bosses[stage.bosses.length - 1].at - TIDE.before;
  return [a, a + TIDE.last];
}

export function applyTide(stage) {
  const kinds = CAST[stage.key];
  if (!kinds) return stage;
  const [a, b] = tideAt(stage), T = stage.spawn, c = cuts(T, a, b);
  const seg = c.slice(1).map((t, i) => {
    const { fears, intel, ...s } = cast(T, c[i], t, null, kinds.swarm, { tough: TIDE.hp, thick: TIDE.thin, xp: TIDE.xp });
    return { ...s, crowd: TIDE.crowd };
  });
  seg[0].wave = 'tide';
  return { ...stage, tide: [a, b], spawn: [...own(T, 0, a), ...seg, ...own(T, b, Infinity)] };
}

// 关卡 + 敌情 → 换过刷怪表的关卡（id = null 原样返回）
export function applyIntel(stage, id) {
  const kinds = CAST[stage.key];
  if (!INTEL[id] || !kinds) return stage;
  const T = stage.spawn, [w0, w1] = waveAt(stage), { counter, warm = 0 } = INTEL[id];
  const run = (a, b, kind) => { const c = cuts(T, a, b); return c.slice(1).map((t, i) => cast(T, c[i], t, kind, kinds[kind])); };
  const wave = run(w0, w1, counter);
  wave[0].wave = counter; // 进到这一段时提示一次
  const spawn = [
    ...own(T, 0, warm).map((s) => ({ ...s, fears: INTEL[id] })), // 平常的小怪，也怕
    ...run(warm, OPEN, id),
    ...own(T, OPEN, w0),
    ...wave,
    ...own(T, w1, Infinity),
  ];
  return { ...stage, intel: id, spawn };
}
