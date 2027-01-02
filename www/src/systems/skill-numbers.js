// 升级卡 / 暂停页上的技能数字（负责人 12-24：看技能卡上写增加多少，完全没有感觉）：
//   不写「伤害 +5」「+33%」，写「现在打多少 → 选了以后打多少」，和战斗里飘出来的数字是同一套（已经乘上主角伤害、词缀、觉醒、共鸣、研修）；
//   再写打死一只小怪要几下（按这一关、这一刻小怪的血量算），数字才有参照。
//   一下一下打的技能写「每次伤害」，一直烧 / 一直转的写「每秒伤害」（只算打在一只怪身上的）。
// 其余变化（范围、出手快慢、数量、减伤……）都写成整数或百分比，不出现小数。
/**
 * @module M02
 * @feature ES-NUM-02.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读配置和当前倍率，不改任何数值；会心、元素克制、反应不算进去；没有小数
 * @depends config/weapons.js, M05/enemyHpMul, core/num.js, M03/WeaponBase.dmgNow
 * @verify tools/test/check-num-cards.mjs
 * @evidence pending
 * @completed pending
 */
import { WEAPONS, partCd } from '../config/weapons.js';
import { ENEMIES, enemyHpMul } from '../config/enemies.js';
import { num } from '../core/num.js';
import { PLAYER_BASE } from '../config/game.js';
import { FUSION_DMG_MUL } from '../config/fusions.js';
import { studyBonus } from '../config/study.js';
import { MULTICAST_IDS } from '../weapons/weapon-base.js';
import { Save } from './save.js';
import { Runes } from './runes.js';
import { Regalia } from './regalia.js';

// 升级卡都是没融合的技能：优先读 pure / pureLevels（和 WeaponBase.dv / stats 一样）
const dv = (d, k) => (d.pure && d.pure[k] !== undefined ? d.pure[k] : d[k]);
const levelsOf = (d) => d.pureLevels || d.levels;

// 一直在打的技能：每秒对一只怪打多少。o = 这个技能现在的间隔 / 冷却倍数 / 多出来的数量（envOf）
const PER_SEC = {
  laser: (L, o) => L.dps / o.cd, // 冷却短 = 照得勤，每下不变（ES-HASTE-01）
  vacuum: (L, o) => L.dps / o.cd,
  voidorb: (L, o) => ((L.damage + Math.min(o.foePct, o.pctCap ? L.damage * o.pctCap : Infinity)) / o.tick) * (L.near ?? o.near), // 每跳另加怪最大生命的 2%（voidorb.tickDamage）；黑球里的数，越往外越少
  trail: (L, o) => L.damage / (o.tick * partCd(o.cd, o.gain ?? 1)), // 纯毒只吃一半冷却（ES-HASTE-03）
  flame: (L, o) => L.damage / (L.tick * o.cd * o.tickMul),
  aura: (L, o) => L.damage / (L.tick * o.cd * o.tickMul),
  miasma: (L) => L.damage / L.tick,
  orbit: (L, o) => L.damage * Math.min(1 / (o.hitInterval * o.cd), ((L.count + o.extra) * L.spin) / o.cd / (Math.PI * 2)), // 几枚冰锥轮流扫过同一只怪
};

// inst 不写 = 还没学的技能（只有等级表）；cd = 再乘的冷却倍数（蓄能词缀预告用）
function envOf(id, inst, cd = 1) {
  const d = WEAPONS[id], s = inst && inst.ctx.player.stats;
  if (!inst) return { tick: dv(d, 'tick'), hitInterval: d.hitInterval, cd, gain: dv(d, 'hasteGain'), tickMul: 1, extra: 0, foePct: 0, near: dv(d, 'hurtNear') };
  const gs = inst.ctx.scene, dm = s.damageMul * (inst.affix && s !== inst._own ? inst.affix.dmg : 1);
  return {
    foePct: d.pct && gs && gs.run ? (foeHp(gs) * d.pct) / dm : 0, pctCap: inst.dv('pctCap'), // 按这一刻普通小怪的血；最后会再乘 dmgNow，先除掉伤害倍数
    gain: inst.dv('hasteGain'), near: inst.dv('hurtNear'), tick: inst.dv('tick'), hitInterval: d.hitInterval, tickMul: inst.mod('tickMul', 1), extra: s.projectileBonus + inst.mod('countAdd', 0),
    cd: cd * s.cooldownMul * (inst.affix && s !== inst._own ? inst.affix.cd : 1),
  };
}

// 伤害那一行叫什么。黑洞按离中心的距离算伤害（ES-HOLE-01），卡上写的是中间最高的数
const WHERE = { voidorb: '中间' };
export const dmgName = (id, sec) => `${WHERE[id] || ''}${sec ? '每秒伤害' : '每次伤害'}`;

// 等级表里的基础伤害（不乘伤害加成）
export function baseDamage(id, level, inst) {
  const d = WEAPONS[id], T = d && levelsOf(d), L = T && T[level - 1];
  if (!L) return null;
  const f = PER_SEC[id];
  const v = f ? f(L, envOf(id, inst)) : L.damage;
  return v > 0 ? { v, sec: !!f } : null;
}

// 这一刻一只普通小怪有多少血：这一关几种小怪里血量居中的那种
export function foeHp(gs) {
  const list = ((gs && gs.stage && gs.stage.enemies) || ['slime']).map((id) => ENEMIES[id] && ENEMIES[id].hp).filter(Boolean).sort((a, b) => a - b);
  return (list[(list.length - 1) >> 1] || ENEMIES.slime.hp) * enemyHpMul(gs && gs.run ? gs.run.time : 0);
}

const killText = (hp, v, sec) => (sec ? `${Math.max(1, Math.round(hp / v))} 秒` : `${Math.ceil(hp / v - 1e-9)} 下`);
const pct = (a, b) => Math.round((b / a - 1) * 100);

// 前后两个伤害值 → 最多两行：每下 / 每秒伤害、打死小怪要多久（没变就不写）
export function damageLines(gs, a, b, sec, name = '', id = '') {
  const out = [];
  if (!(a > 0) || !(b > 0)) return out;
  if (num(a) !== num(b)) out.push(`${name}${dmgName(id, sec)} ${num(a)} → ${num(b)} ${b < a ? '▼' : '▲'}${Math.abs(pct(a, b))}%`);
  const hp = foeHp(gs), k0 = killText(hp, a, sec), k1 = killText(hp, b, sec);
  if (k0 !== k1) out.push(`打死小怪 ${k0} → ${k1}`);
  return out;
}

// 其余变化：标签 + 写法（n 个数，p 百分比变化，f 出手快慢，r 比例值前后）
const REST = [
  ['count', '数量', 'n'], ['chains', '闪电', 'n'], ['targets', '弹跳', 'n'], ['pierce', '穿透', 'n'], ['spikes', '地刺', 'n'], ['lines', '裂缝', 'n'],
  ['cooldown', '出手快', 'f'], ['pulse', '出手快', 'f'], ['interval', '出手快', 'f'],
  ['radius', '范围', 'p'], ['orbit', '范围', 'p'], ['range', '射程', 'p'], ['length', '射程', 'p'],
  ['duration', '持续', 'p'], ['life', '持续', 'p'], ['pull', '吸力', 'p'], ['knockback', '击退', 'p'], ['push', '推力', 'p'],
  ['slow', '减速', 'r'], ['dr', '碰撞减伤', 'r'],
];
const WAVES = { guard: '震地', nova: '水波' };

export function restList(id, from, to) {
  const T = levelsOf(WEAPONS[id]), a = T[from - 1], b = T[to - 1], out = [], sec = !!PER_SEC[id];
  if (a.waves !== b.waves) out.push(`${WAVES[id] || '段数'} ${a.waves} → ${b.waves}`);
  for (const [k, label, how] of REST) {
    if (typeof a[k] !== 'number' || typeof b[k] !== 'number' || a[k] === b[k]) continue;
    if (how === 'n') out.push(`${label} ${a[k]} → ${b[k]}`);
    else if (how === 'r') out.push(`${label} ${Math.round(a[k] * 100)}% → ${Math.round(b[k] * 100)}%`);
    else if (how === 'f') { const n = pct(b[k], a[k]); if (n > 0 && !sec) out.push(`${label} ${n}%`); }
    else if (a[k] > 0) { const n = pct(a[k], b[k]); if (n) out.push(`${label} ${n > 0 ? '+' : '−'}${Math.abs(n)}%`); }
  }
  return out;
}

// 满级说明里只留新能力，数值变化上面已经写了（「水波 +1，伤害 +5」→ 不重复）
const NUMERIC = /^(单体)?(伤害|射程|范围|水波|冰锥|弹跳|裂缝|陨石|龙卷风|碰撞伤害|冷却|结算|吸力|持续|毒沼|火焰|环绕半径)[^：]*$/;
export function newAbility(desc) {
  return String(desc || '').split('；').map((s) => s.split('，').filter((x) => x && !NUMERIC.test(x.trim())).join('，')).filter(Boolean).join('；');
}

// 「所有伤害 +10%」「所有伤害 +20%」→「所有伤害 +10% → +20%」，一项一行；句子对不上的整句并排
export function mergeDesc(a, b) {
  const A = String(a).split('，'), B = String(b).split('，'), re = /^(\D*?)([+−-]?\d.*)$/;
  if (A.length !== B.length) return `${a} → ${b}`;
  return A.map((x, i) => {
    const m = re.exec(x), n = re.exec(B[i]);
    return x === B[i] ? x : m && n && m[1] === n[1] ? `${m[1]}${m[2]} → ${n[2]}` : `${x} → ${B[i]}`;
  }).join('\n');
}

// 每种元素的起始技能（研修页举例用）
export const skillOf = (el) => Object.keys(WEAPONS).find((id) => !WEAPONS[id].hidden && (WEAPONS[id].element || WEAPONS[id].mainElement) === el);

// 技能升级卡：{ stats: 伤害 + 打死小怪, rest: 其余变化（一项一句）, ability: 满级的新能力 }
export function upgradeNumbers(gs, id, to) {
  const inst = gs && gs.weapons && gs.weapons.owned.get(id);
  const m = inst ? inst.dmgNow : 1, a = baseDamage(id, to - 1, inst), b = baseDamage(id, to, inst), T = levelsOf(WEAPONS[id]);
  return {
    stats: a && b ? damageLines(gs, a.v * m, b.v * m, b.sec, '', id) : [],
    rest: restList(id, to - 1, to),
    ability: to >= T.length ? newAbility(T[to - 1].desc) : '',
  };
}

// 某个技能现在打多少：{ v, sec, text: '每秒伤害 640', kill: '2 秒' }；没有伤害数的（主动技能等）返回 null。
// k = { dmg, cd } 再乘上去看看（蓄能、觉醒、元素之力的预告）
export function nowNumber(gs, inst, k) {
  const L = inst && inst.stats;
  if (!L || !WEAPONS[inst.id]) return null;
  const f = PER_SEC[inst.id];
  const v = (f ? f(L, envOf(inst.id, inst, k ? k.cd || 1 : 1)) : L.damage) * inst.dmgNow * (k ? k.dmg || 1 : 1);
  if (!(v > 0)) return null;
  return { v, sec: !!f, text: `${dmgName(inst.id, !!f)} ${num(v)}`, kill: killText(foeHp(gs), v, !!f) };
}

const signed = (m) => { const n = Math.round((m - 1) * 100); return `${n < 0 ? '−' : '+'}${Math.abs(n)}%`; };

/**
 * 这个伤害是怎么来的（大纲第 15 章「统一记录一条命中从技能基础值……到实扣生命的每一步」；负责人：整体的数值系统没有概念）
 * 返回 { rows: [{ name, how, v }], v, sec }：v = 算完这一步以后的数，最后一行就是 nowNumber。同一行里是相加的，行和行之间是相乘的；没变化的不列。
 * @module M02
 * @feature ES-NUM-03
 * @owner Claude（设计 Codex 第 15 章）
 * @status REVIEW
 * @contract 只读；最后的数必须等于 nowNumber（暂停页写的那个）；会心、怕不怕这个元素、反应、易伤要看打在谁身上，不算进来，另写一句
 * @depends M02/upgrades.modGroups, M03/WeaponBase.dmgNow
 * @verify tools/test/check-how-number.mjs
 * @evidence pending
 * @completed pending
 */
export function howNumber(gs, inst) {
  const now = nowNumber(gs, inst);
  if (!now) return null;
  const s = inst.ctx.player.stats, els = inst.fusion && inst.fusion.els ? inst.fusion.els : [inst.def.element || inst.def.mainElement || 'light'];
  let v = now.v / inst.dmgNow;
  const rows = [{ name: '技能本身', how: now.sec ? `${inst.level} 级，按现在的快慢算` : `${inst.level} 级`, v }];
  const step = (name, mul, how = '') => { if (Math.abs(mul - 1) < 0.0005) return; v *= mul; rows.push({ name, how: how || signed(mul), v }); };
  // 主角的伤害加成：一处一处套上去，看各加了多少（几处加在一起，再乘一次）
  const base = { ...PLAYER_BASE }, parts = [];
  for (const [name, mods] of gs.upgrades.modGroups()) { const was = base.damageMul; for (const fn of mods) fn(base); const d = base.damageMul - was; if (Math.abs(d) >= 0.005) parts.push(`${name} ${signed(1 + d)}`); }
  step('主角加成', gs.player.stats.damageMul, parts.join('，'));
  if (inst.affix) step('技能词缀', inst.affix.dmg);
  if (inst.fused) step('融合', inst.fusion?.dmgMul ?? FUSION_DMG_MUL);
  if (inst.triad) step('三元素', inst.triad.dmgMul);
  step('觉醒', inst.awakenDmg * ((inst.spec && inst.spec.dmgMul) || 1));
  step('融合后留在场上', inst.keptMul || 1);
  step('元素共鸣', inst.resDmg || 1);
  const grow = [['研修', studyBonus(Save, els)], ['核心', Runes.dmg(els)], ['圣器', Regalia.dmg(els)]].filter(([, x]) => Math.abs(x) >= 0.0005);
  step('局外养成', inst.studyMul(), grow.map(([n, x]) => `${n} ${signed(1 + x)}`).join('，'));
  if (s.multicastDamage && MULTICAST_IDS.has(inst.id)) step('多重施法', 1 + s.multicastDamage);
  step('其他', now.v / v); // 前面没列到的（遗物寄生种子一类），保证最后的数对得上
  return { rows, v: now.v, sec: now.sec, name: dmgName(inst.id, now.sec) };
}
