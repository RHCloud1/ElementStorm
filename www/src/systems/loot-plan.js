/**
 * 一枚核心从掉落到下一局（ES-LOOT-01，第三轮 T-140～T-145；试验玩法 loot，默认关）：只算账，不画。
 *   去哪刷：哪几关掉这种元素、现在打算不算数、最多再赢几场必得（where）
 *   战后只挑一枚：先看定向得到的，没有就看这一档第一次拿到的紫色以上（best）
 *   换装前看得失：从一组核心换到另一组，每样实际变多少、哪几条会失效、刻印怎么变、什么条件才算（plan）
 *   两套搭配：只记核心的编号和名字，不复制核心；少了哪枚说清楚，不自己找一枚顶上（Kits）
 *   分解以后够不够重洗一次（afterScrap）
 * 存档 Save.data.runes.kits（不叫 sets：v0.1.20 以前的代码会把 sets 当成编号列表读，退回旧版会报错）= [{ name, ids: [核心编号], els: [当时的元素和档，缺件时说得出少了什么] } | null, …]；旧档没有 = 没存过
 * @module M08
 * @feature ES-LOOT-01
 * @owner Claude（主要开发者）
 * @status REVIEW
 * @contract 看（where / best / plan / afterScrap）都不写存档；不改掉率、碎片、价格；没有综合战力分，只写每样实际的数
 * @depends systems/runes.js, systems/hunt.js, systems/farm.js, systems/energy.js, config/seals.js
 * @verify tools/test/check-loot.mjs
 * @evidence pending
 * @completed pending
 */
import { HUNT, MAPS, dropsOf } from '../config/farm.js';
import { ENERGY } from '../config/energy.js';
import { RUNE, LINE_KEYS, elOf, tierOf, oddsAt, lineKind, lineNum, valueOf } from '../config/runes.js';
import { sealOf } from '../config/seals.js';
import { stageAt } from '../config/stages.js';
import { Energy } from './energy.js';
import { Hunt, hardOf } from './hunt.js';
import { Runes } from './runes.js';
import { Regalia } from './regalia.js';
import { Save } from './save.js';
import { Seals } from './seals.js';
import { Trials } from './trials.js';

export const lootOn = () => Trials.picked().includes('loot');

// ---- 去哪刷（T-140）----
// 掉 el 的每一关：普通的，和开放了的最高一层噩梦
export function where(el) {
  const rows = [];
  for (let i = 0; i < MAPS; i++) {
    if (!dropsOf(stageAt(i + 1)).includes(el)) continue;
    rows.push(spot(el, i + 1));
    let k = 0;
    for (let n = i + 1 + MAPS; n <= Save.unlocked; n += MAPS) k = n;
    if (k) rows.push(spot(el, k));
  }
  return rows;
}
function spot(el, n) {
  const hard = hardOf(n), open = n <= Save.unlocked, st = stageAt(n), d = open ? Energy.deal(n) : null;
  const pays = !!d && d.why !== 'none'; // 打赢了掉不掉东西
  return {
    n, hard, open, pays, title: st.title, els: dropsOf(st),
    core: !!d && (d.why === 'first' || d.why === 'free'),  // 这一局必掉一枚原来的核心（两种元素里随便一种）
    wins: Hunt.on ? Hunt.wins(el, hard) : null, left: Hunt.on ? HUNT.sure - Hunt.wins(el, hard) : null,
    orange: Math.max(1, Math.round(oddsAt(n)[4])),
    note: !open ? `先通关第 ${n - 1} 关` : !pays ? `能量 ${Energy.value}/${ENERGY.cost}，打赢也不掉、不算次数` : d.why === 'first' ? '第一次通关不用能量' : d.why === 'free' ? '今天这次不用能量' : `要 ${d.cost} 点能量`,
  };
}

// ---- 战后只看一枚（T-141）----
const held = (r) => Runes.get(r.id) || Runes.waiting.find((x) => x.id === r.id) || null;
// 这种元素、这一档（或更高）以前没有：现在手里没有第二枚
const isNew = (r) => ![...Runes.data().list, ...Runes.waiting].some((x) => x.id !== r.id && x.el === r.el && x.q >= r.q);
// won = 结算里的碎片那一项（Farm.settle 的返回）。自动分解掉的不算；没有值得看的返回 null
export function best(won) {
  if (!won || !won.won) return null;
  const aimed = won.hunt && won.hunt.rune && !won.hunt.scrap ? held(won.hunt.rune) : null;
  if (aimed) return { rune: aimed, why: 'aim', wait: !Runes.get(aimed.id) };
  const r = won.rune && !won.scrap ? held(won.rune) : null;
  return r && r.q >= 4 && isNew(r) ? { rune: r, why: 'new', wait: !Runes.get(r.id) } : null;
}

// ---- 换装前的得失（T-142）----
const LATER = ['hp', 'guard', 'speed', 'xp']; // 学会这个元素以后才算
const lineOf = (r, key) => r && Runes.lines(r).find(([k]) => k === key);
const realOf = (r, key) => { const ln = lineOf(r, key); return ln ? Runes.real(r.el, ln).n : 0; };
export function plan(from, to) {
  const has = (list, r) => list.some((x) => x.id === r.id), out = from.filter((r) => !has(to, r)), into = to.filter((r) => !has(from, r));
  const els = [...new Set([...into, ...out].map((r) => r.el))], at = (list, el) => list.find((r) => r.el === el) || null;
  const rows = els.flatMap((el) => LINE_KEYS.map((key) => ({ el, key, a: realOf(at(from, el), key), b: realOf(at(to, el), key) })).filter((x) => x.a !== x.b));
  const idle = into.flatMap((r) => Runes.lines(r).map((ln) => ({ el: r.el, key: ln[0], n: valueOf(r.el, ln), ...Runes.real(r.el, ln) })).filter((x) => x.why).map(({ el, key, want, n, why }) => ({ el, key, want, n, why })));
  const seal = (list) => (Seals.open ? list.map(sealOf).filter(Boolean) : []);
  return {
    out, into, rows, idle,
    gone: rows.filter((x) => x.a && !x.b),                      // 整条没了的
    sealOut: seal(out).filter((el) => !seal(to).includes(el)), sealIn: seal(into).filter((el) => !seal(from).includes(el)),
    later: into.filter((r) => Runes.lines(r).some(([k]) => LATER.includes(k))).map((r) => ({ el: r.el, keys: Runes.lines(r).map(([k]) => k).filter((k) => LATER.includes(k)) })),
  };
}
// 换上 r 以后身上是哪几枚：同元素的换下来；三个满了要说换掉哪枚（out）
export function afterEquip(r, out = null) {
  const on = Runes.equipped(), same = on.find((x) => x.el === r.el), i = on.findIndex((x) => x.id === (same ? same.id : out));
  if (i >= 0) return on.map((x, k) => (k === i ? r : x));
  return on.length < RUNE.slots ? [...on, r] : on;
}
// 写成几行字：[{ text, tone: 'good' | 'bad' | 'dim' | 'gold' }]。solo = 只有一种元素在变，不用每行都写元素名；rows = 要不要列数字
export function planLines(p, { rows = true, seals = {} } = {}) {
  const many = new Set([...p.into, ...p.out].map((r) => r.el)).size > 1, name = (el) => elOf(el).name, k = (x) => `${many ? `${name(x.el)} · ` : ''}${lineKind(x.el, x.key)}`;
  const list = [];
  if (rows) for (const x of p.rows) list.push({ text: !x.b ? `${k(x)} ${lineNum(x.key, x.a)} → 没了` : !x.a ? `新增 ${k(x)} ${lineNum(x.key, x.b)}` : `${k(x)} ${lineNum(x.key, x.a)} → ${lineNum(x.key, x.b)}`, tone: x.b > x.a ? 'good' : 'bad', half: true });
  else if (p.gone.length) list.push({ text: `换完就没有了：${p.gone.map(k).join('、')}`, tone: 'bad' });
  for (const x of p.idle) list.push({ text: `${k(x)}写着 ${lineNum(x.key, x.want)}，${x.why}`, tone: 'dim' });
  for (const el of p.sealOut) list.push({ text: `刻印「${seals[el] ? seals[el].name : name(el)}」会一起换下`, tone: 'bad' });
  for (const el of p.sealIn) list.push({ text: `带上刻印「${seals[el] ? seals[el].name : name(el)}」${Runes.button === el ? '' : `，要${name(el)}${Regalia.on ? '圣器' : '当主角'}才起作用`}`, tone: Runes.button === el ? 'gold' : 'dim' });
  for (const x of p.later) list.push({ text: `${x.keys.map((key) => lineKind(x.el, key)).join('、')}：这一局学会${name(x.el)}以后才算`, tone: 'dim' });
  return list;
}

// ---- 两套搭配（T-143）----
export const KITS = 2;
export const NAME_MAX = 8;
const tag = (r) => ({ el: r.el, q: r.q });
export const Kits = {
  list() { const d = Runes.data(); if (!Array.isArray(d.kits)) d.kits = []; return d.kits; },
  get(i) { return this.list()[i] || null; },
  // 名字：去掉头尾空格和换行，最多 8 个字；空的不收
  clean(name) { return [...String(name || '').replace(/[\s\u0000-\u001f]+/g, ' ').trim()].slice(0, NAME_MAX).join('').trim(); },
  // 把现在带着的存进第 i 套；名字留着原来的
  save(i) {
    const on = Runes.equipped();
    if (!on.length || i < 0 || i >= KITS) return false;
    const list = this.list(), was = this.get(i);
    while (list.length < i) list.push(null);
    list[i] = { name: (was && was.name) || `搭配 ${i + 1}`, ids: on.map((r) => r.id), els: on.map(tag) };
    Save.flush();
    return true;
  },
  rename(i, name) {
    const s = this.get(i), n = this.clean(name);
    if (!s || !n) return false;
    s.name = n;
    Save.flush();
    return true;
  },
  drop(i) { if (!this.get(i)) return false; this.list()[i] = null; Save.flush(); return true; },
  // 现在还在的、已经没有的（missing = 当时的元素和档）
  look(i) {
    const s = this.get(i);
    if (!s) return null;
    const have = [], missing = [];
    s.ids.forEach((id, k) => { const r = Runes.get(id); if (r) have.push(r); else missing.push((s.els && s.els[k]) || null); });
    const on = Runes.equipped().map((r) => r.id);
    return { name: s.name, have, missing, on: !missing.length && have.length === on.length && have.every((r) => on.includes(r.id)) };
  },
  // 换成这一套：缺的不补，由界面先说清楚再叫这里
  wear(i) {
    const s = this.look(i);
    if (!s || !s.have.length) return false;
    Runes.data().on = s.have.slice(0, RUNE.slots).map((r) => r.id);
    Save.flush();
    return true;
  },
  // 存着搭配没有
  any() { return (Runes.data().kits || []).some(Boolean); },
  // 哪几套用着这枚
  using(id) { return this.list().map((s, i) => (s && s.ids.includes(id) ? i : -1)).filter((i) => i >= 0); },
  // 玩家点了确认：把这枚从所有搭配里拿掉（核心还在）
  release(id) {
    const at = this.using(id);
    for (const i of at) {
      const s = this.list()[i], k = s.ids.indexOf(id);
      s.ids.splice(k, 1);
      if (s.els) s.els.splice(k, 1);
      if (!s.ids.length) this.list()[i] = null;
    }
    if (at.length) Save.flush();
    return at.length;
  },
};

// ---- 分解以后（T-144）----
// got = { 元素: 碎片 }，gone = 要分解的编号。每种元素：分解后有几枚、要洗的是哪一枚（带着的那枚，没有就背包里档最高的）、够不够、还差几枚
export function afterScrap(got, gone = []) {
  return Object.entries(got).map(([el, n]) => {
    const rest = Runes.data().list.filter((r) => r.el === el && !gone.includes(r.id));
    const r = rest.find((x) => Runes.isOn(x.id)) || rest.sort((a, b) => b.q - a.q)[0] || null, have = Save.shards(el) + n, cost = r ? Runes.costOf(r) : 0;
    return { el, n, have, rune: r, cost, ok: !!r && have >= cost, lack: r ? Math.max(0, cost - have) : 0 };
  });
}
export const scrapWord = (x) => (!x.rune ? '没有要洗的' : x.ok ? '够洗一次' : `还差 ${x.lack}`);
export const missingWord = (m) => (m ? `${tierOf(m).name} · ${elOf(m.el).name}` : '一枚');
