/**
 * 元素核心（ES-RUNE-01，规则和数值在 config/runes.js）：背包、装备、分解、重洗、掉落，和一局里怎么生效。
 *   - 一局开始时把带的三枚抄一份（Runes.begin），这一局就用这一份；中途回主界面换了也不影响手上这局，续局照旧
 *   - 重洗先扣碎片，新旧两条给玩家挑；没挑就关掉的话留原来的
 *   - 背包满了再掉（带着的三枚不占格）：先放进待领取，背包有空位再收，不替玩家分解（T-123；原来是把评分最低的一枚自动拆掉）
 *   - 不能分解的（guard）：带着的、锁上的、搭配里用到的（ES-LOOT-01；存着就算，和试验 loot 开没开无关，T-147）、第一次见到的专属效果。只有玩家自己打开的规则（auto，默认关）会让白 / 白绿一掉就分解
 * 存档 Save.data.runes = { list: [{ id, el, q, l: [[词缀, 档], …], lock? }], on: [id, …], next, seen, wait: [核心, …], auto: 0 关 / 1 白 / 2 白和绿, kits?: [{ name, ids }]（ES-LOOT-01） }；旧档没有 wait / auto = 空、关
 * @module M08
 * @feature ES-RUNE-01
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 三枚元素互不相同；伤害和研修、力量天赋加在一起不超过 RUNE.cap；不够碎片不扣、不变；带着的、锁上的、搭配里的不能分解；满包连得多枚一枚不丢、不重复，没打开规则就不自动分解
 * @depends config/runes.js, systems/save（shards / runes）, systems/talents（力量）, config/study.js
 * @verify tools/test/check-runes.mjs
 * @evidence pending
 * @completed pending
 */
import { RUNE, TIERS, rollRune, rollLine, rollTier, valueOf, lineMod, tierOf, LINE_KEYS, lineSteps, elOf } from '../config/runes.js';
import { equippedChar } from '../config/characters.js';
import { Regalia } from './regalia.js';
import { equippedMain } from '../config/mains.js';
import { WEAPONS } from '../config/weapons.js';
import { elementOfSkill } from '../config/fusions.js';
import { studyBonus } from '../config/study.js';
import { TALENT_LINES } from '../config/talents.js';
import { rand } from '../core/rng.js';
import { Save } from './save.js';
import { Talents } from './talents.js';
import { Trials } from './trials.js';
import { sealOf } from '../config/seals.js';

const power = () => TALENT_LINES.find((l) => l.id === 'power').per * Talents.rank('power');

export const Runes = {
  live: [],       // 这一局带的核心（抄出来的）
  dmgOf: {},      // 这一局各元素实际加多少伤害（已经按上限截过）

  data() {
    const d = Save.data;
    if (!d.runes || !Array.isArray(d.runes.list)) d.runes = { list: [], on: [], next: 1, seen: 0 };
    if (!Array.isArray(d.runes.wait)) d.runes.wait = []; // 旧档
    return d.runes;
  },
  get waiting() { return this.data().wait; },
  // 占了几格：带着的不占（负责人 12-28）。卸下来时正好满了也收，会暂时超过上限，只是新的先进待领取
  get used() { return this.data().list.filter((r) => !this.isOn(r.id)).length; },
  get full() { return this.used >= RUNE.bag; },
  get(id) { return this.data().list.find((r) => r.id === id) || null; },
  equipped() { return this.data().on.map((id) => this.get(id)).filter(Boolean); },
  isOn(id) { return this.data().on.includes(id); },
  // 带着的里面和它同一种元素的那枚
  rival(r) { return this.equipped().find((x) => x.el === r.el) || null; },
  // 得到过的最好一档（1 白～5 橙；分解掉了也算，成就用）
  bestTier() { const d = this.data(); return [...d.list, ...d.wait].reduce((m, r) => Math.max(m, r.q), d.best || 0); },
  // 有没有还没看过的（主界面红点）
  fresh() { const d = this.data(); return [...d.list, ...d.wait].some((r) => r.id > d.seen); },
  // 发奖的地方顺口说一句：背包满了，有几枚在待领取；没有 = 空
  waitNote() { const n = this.waiting.length; return n ? `背包满了，${n} 枚放在待领取` : ''; },
  markSeen() { const d = this.data(); if (this.fresh()) { d.seen = d.next - 1; Save.markDirty(); } },

  // 第 n 关掉一枚：els 里随便一种元素。返回 { rune, scrap, wait }：scrap = 玩家打开的规则马上分解了，{ rune, n }；wait = 背包满了，先放在待领取
  drop(n, els, rnd = rand) {
    return this.add(rollRune(els[Math.floor(rnd() * els.length)], rollTier(n, rnd), rnd));
  },
  add(rune) {
    const d = this.data();
    rune.id = d.next++;
    d.best = Math.max(this.bestTier(), rune.q);
    let scrap = null, wait = false;
    if (d.auto && rune.q <= d.auto && !this.guard(rune)) { // 玩家自己打开的规则
      scrap = { rune, n: tierOf(rune).scrap };
      Save.addShards({ [rune.el]: scrap.n });
    } else if (this.full) { d.wait.push(rune); wait = true; } else d.list.push(rune);
    Save.markDirty();
    return { rune, scrap, wait };
  },

  // 待领取 → 背包：收得下几枚收几枚，先来的先收。返回收了几枚
  take(ids = this.waiting.map((r) => r.id)) {
    const d = this.data();
    let n = 0;
    for (const id of ids) {
      const r = d.wait.find((x) => x.id === id);
      if (!r || this.full) continue;
      d.wait = d.wait.filter((x) => x !== r);
      d.list.push(r);
      n++;
    }
    if (n) Save.markDirty();
    return n;
  },

  // 为什么不能分解：'on' 带着 / 'lock' 锁上了 / 'set' 预设里用到 / 'first' 第一次见到的专属效果；能分解 = null
  guard(r) {
    const d = this.data();
    if (this.isOn(r.id)) return 'on';
    if (r.lock) return 'lock';
    if (Array.isArray(d.kits) && d.kits.some((s) => s && Array.isArray(s.ids) && s.ids.includes(r.id))) return 'set'; // 存进搭配就护着，和试验开没开无关（T-147）
    return r.sp && !(d.known || []).includes(r.sp) ? 'first' : null;
  },
  lock(id) {
    const r = this.get(id) || this.waiting.find((x) => x.id === id);
    if (!r) return false;
    if (r.lock) delete r.lock; else r.lock = 1;
    Save.markDirty();
    return !!r.lock;
  },
  setAuto(n) { this.data().auto = n; Save.markDirty(); },

  // 带上：同一种元素的那枚换下来；没有就放空位；三个都满了要说换掉哪枚（out = 它的 id）。返回是否带上了
  equip(id, out = null) {
    const d = this.data(), r = this.get(id);
    if (!r || this.isOn(id)) return false;
    d.on = d.on.filter((x) => this.get(x));
    const same = this.rival(r), i = d.on.indexOf(same ? same.id : out);
    if (i >= 0) d.on[i] = id;
    else if (d.on.length < RUNE.slots) d.on.push(id);
    else return false;
    Save.markDirty();
    return true;
  },
  off(id) {
    const d = this.data();
    if (!this.isOn(id)) return false;
    d.on = d.on.filter((x) => x !== id);
    Save.markDirty();
    return true;
  },

  // 分解（背包里的、待领取的都行）：受保护的跳过。返回一共给了多少碎片
  scrap(ids) {
    const d = this.data(), { list, got } = this.preview(ids), gone = new Set(list.map((r) => r.id));
    d.list = d.list.filter((x) => !gone.has(x.id));
    d.wait = d.wait.filter((x) => !gone.has(x.id));
    Save.addShards(got);
    Save.markDirty();
    return Object.values(got).reduce((a, b) => a + b, 0);
  },
  // 分解之前先看：真会分解的是哪几枚、各得多少碎片
  preview(ids) {
    const d = this.data(), all = [...d.list, ...d.wait], got = {}, list = [];
    for (const id of new Set(ids)) {
      const r = all.find((x) => x.id === id);
      if (!r || this.guard(r)) continue;
      list.push(r);
      got[r.el] = (got[r.el] || 0) + tierOf(r).scrap;
    }
    return { list, got };
  },
  // 能一键分解的：背包里的白、绿，受保护的不算
  junk() { return this.data().list.filter((r) => r.q <= 2 && !this.guard(r)); },

  // ---- 真正有多少用（T-124）----
  // 现在选的主角是哪种元素
  get hero() { return elementOfSkill(WEAPONS[equippedMain(Save)]); },
  // 主动按钮是哪种元素：打开了圣器（ES-REGALIA-01 试验）就看圣器，否则就是主角那种
  get button() { return Regalia.on ? Regalia.worn(equippedChar(Save), equippedMain(Save)) : this.hero; },
  // 一条词缀写着多少、现在实际多少、为什么少了（why 空 = 全都有用）
  real(el, line) {
    const want = valueOf(el, line);
    if (line[0] === 'dmg') {
      const n = Math.round(Math.min(want / 100, this.room(el)) * 100);
      return { want, n, why: n < want ? `伤害到顶了，实际 +${n}%` : '' };
    }
    if (line[0] === 'main' && el !== this.button) return { want, n: 0, why: `现在的${Regalia.on ? '圣器' : '主角'}是${elOf(this.button).name}，用不上` };
    return { want, n: want, why: '' };
  },
  // 现在算数的词缀：被刻印盖住的那条不算（试验没打开时没有刻印，全都算）
  lines(r) { return r.s >= 0 && Trials.picked().includes('seal') ? r.l.filter((_, i) => i !== r.s) : r.l; },
  // 只数有用的词缀，加起来几档（背包里的绿三角按这个比，不按总分）
  worth(r) { return this.lines(r).reduce((n, ln) => n + (this.real(r.el, ln).n ? ln[1] : 0), 0); },
  // 把 old 换成 r，每样实际从多少变成多少；两边都是 0 的不列
  compare(r, old) {
    const at = (x, key) => { const ln = this.lines(x).find(([k]) => k === key); return ln ? this.real(x.el, ln).n : 0; };
    return LINE_KEYS.map((key) => ({ key, a: at(old, key), b: at(r, key) })).filter((x) => x.a || x.b);
  },
  // 重洗第 i 条能洗出什么：和别的几条不重复；why = 洗出来现在也用不上
  rolls(r, i) {
    const have = r.l.filter((_, k) => k !== i).map(([k]) => k);
    return LINE_KEYS.filter((k) => !have.includes(k)).map((key) => {
      const last = lineSteps(r.el, key, r.q), x = this.real(r.el, [key, 1]);
      return { key, steps: last, why: x.n ? '' : key === 'dmg' ? '到顶了' : Regalia.on ? '圣器不是它' : '主角不是它' };
    });
  },

  costOf(r) { return tierOf(r).reroll; },
  // 重洗第 i 条：扣碎片，返回新的那一条（要不要由 keep 决定）；碎片不够返回 null、不扣
  reroll(id, i, rnd = rand) {
    const r = this.get(id);
    if (!r || !r.l[i] || !Save.spendShards(r.el, this.costOf(r))) return null;
    const line = rollLine(r.q, r.l.filter((_, k) => k !== i).map(([k]) => k), rnd, r.l[i]);
    Save.flush();
    return line;
  },
  keep(id, i, line) {
    const r = this.get(id);
    if (!r || !r.l[i]) return;
    r.l[i] = line;
    Save.flush();
  },

  // ---- 一局里 ----
  // 某个元素还能再加多少伤害（到 RUNE.cap 为止）
  room(el) { return Math.max(0, RUNE.cap - studyBonus(Save, [el]) - power()); },
  sum(el, key) {
    const r = this.live.find((x) => x.el === el), line = r && r.l.find(([k]) => k === key);
    return line ? valueOf(el, line) / 100 : 0;
  },
  // seals：这一局打开了刻印（T-126）：被盖住的词缀不带进来，带着刻印的记一笔；续局读回来的已经是处理过的
  begin(list, seals = false) {
    this.live = (list || []).map((r) => ({ el: r.el, q: r.q, l: r.l.filter((_, i) => !(seals && r.s === i)).map((x) => [...x]), ...(seals && (r.seal || sealOf(r)) ? { seal: 1 } : {}) }));
    this.dmgOf = {};
    for (const r of this.live) this.dmgOf[r.el] = Math.min(this.sum(r.el, 'dmg'), this.room(r.el));
    return this.live;
  },
  // 技能伤害加成：融合技能取两个元素的平均，和研修一样
  dmg(els) { return this.live.length ? els.reduce((n, el) => n + (this.dmgOf[el] || 0), 0) / els.length : 0; },
  trait(el) { return this.sum(el, 'trait'); },
  sealed(el) { return this.live.some((r) => r.el === el && r.seal); },
  card(el) { return 1 + this.sum(el, 'card'); },
  main(el) { return 1 - this.sum(el, 'main'); },
  // 学会了的元素：基础属性修正
  mods(els) {
    return this.live.filter((r) => els.includes(r.el)).flatMap((r) => r.l.map((x) => lineMod(r.el, x)).filter(Boolean));
  },
};

// 结算页 / 领取提示：[紫 1、蓝 2]
export function runeCount(list) {
  return TIERS.map((t, i) => [t.name, list.filter((r) => r.q === i + 1).length]).filter(([, n]) => n).reverse().map(([n, k]) => `${n} ${k}`).join('、');
}
