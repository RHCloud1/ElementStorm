/**
 * 元素核心（ES-RUNE-01，规则和数值在 config/runes.js）：背包、装备、分解、重洗、掉落，和一局里怎么生效。
 *   - 一局开始时把带的三枚抄一份（Runes.begin），这一局就用这一份；中途回主界面换了也不影响手上这局，续局照旧
 *   - 重洗先扣碎片，新旧两条给玩家挑；没挑就关掉的话留原来的
 *   - 背包满了再掉：把没带着的里面评分最低的一枚（可能就是新的这枚）自动分解成碎片
 * 存档 Save.data.runes = { list: [{ id, el, q, l: [[词缀, 档], …] }], on: [id, …], next, seen }
 * @module M08
 * @feature ES-RUNE-01
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 三枚元素互不相同；伤害和研修、力量天赋加在一起不超过 RUNE.cap；不够碎片不扣、不变；带着的不能分解
 * @depends config/runes.js, systems/save（shards / runes）, systems/talents（力量）, config/study.js
 * @verify tools/test/check-runes.mjs
 * @evidence pending
 * @completed pending
 */
import { RUNE, TIERS, rollRune, rollLine, rollTier, scoreOf, valueOf, lineMod, tierOf } from '../config/runes.js';
import { studyBonus } from '../config/study.js';
import { TALENT_LINES } from '../config/talents.js';
import { rand } from '../core/rng.js';
import { Save } from './save.js';
import { Talents } from './talents.js';

const power = () => TALENT_LINES.find((l) => l.id === 'power').per * Talents.rank('power');

export const Runes = {
  live: [],       // 这一局带的核心（抄出来的）
  dmgOf: {},      // 这一局各元素实际加多少伤害（已经按上限截过）

  data() {
    const d = Save.data;
    if (!d.runes || !Array.isArray(d.runes.list)) d.runes = { list: [], on: [], next: 1, seen: 0 };
    return d.runes;
  },
  get(id) { return this.data().list.find((r) => r.id === id) || null; },
  equipped() { return this.data().on.map((id) => this.get(id)).filter(Boolean); },
  isOn(id) { return this.data().on.includes(id); },
  // 带着的里面和它同一种元素的那枚
  rival(r) { return this.equipped().find((x) => x.el === r.el) || null; },
  // 得到过的最好一档（1 白～5 橙；分解掉了也算，成就用）
  bestTier() { const d = this.data(); return d.list.reduce((m, r) => Math.max(m, r.q), d.best || 0); },
  // 有没有还没看过的（主界面红点）
  fresh() { const d = this.data(); return d.list.some((r) => r.id > d.seen); },
  markSeen() { const d = this.data(); if (this.fresh()) { d.seen = d.next - 1; Save.markDirty(); } },

  // 第 n 关掉一枚：els 里随便一种元素。返回 { rune, scrap }：scrap = 背包满了自动分解的 { rune, n }，没有就是 null
  drop(n, els, rnd = rand) {
    return this.add(rollRune(els[Math.floor(rnd() * els.length)], rollTier(n, rnd), rnd));
  },
  add(rune) {
    const d = this.data();
    rune.id = d.next++;
    d.best = Math.max(this.bestTier(), rune.q);
    d.list.push(rune);
    let scrap = null;
    if (d.list.length > RUNE.bag) {
      const worst = d.list.filter((r) => !this.isOn(r.id)).sort((a, b) => scoreOf(a) - scoreOf(b) || a.id - b.id)[0];
      scrap = { rune: worst, n: this.scrap([worst.id]) };
    }
    Save.markDirty();
    return { rune, scrap };
  },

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

  // 分解：带着的跳过。返回一共给了多少碎片
  scrap(ids) {
    const d = this.data(), got = {};
    for (const id of ids) {
      const r = this.get(id);
      if (!r || this.isOn(id)) continue;
      got[r.el] = (got[r.el] || 0) + tierOf(r).scrap;
      d.list = d.list.filter((x) => x.id !== id);
    }
    Save.addShards(got);
    Save.markDirty();
    return Object.values(got).reduce((a, b) => a + b, 0);
  },
  // 没带着的白、绿核心（一键分解）
  junk() { return this.data().list.filter((r) => r.q <= 2 && !this.isOn(r.id)); },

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
  begin(list) {
    this.live = (list || []).map((r) => ({ el: r.el, q: r.q, l: r.l.map((x) => [...x]) }));
    this.dmgOf = {};
    for (const r of this.live) this.dmgOf[r.el] = Math.min(this.sum(r.el, 'dmg'), this.room(r.el));
    return this.live;
  },
  // 技能伤害加成：融合技能取两个元素的平均，和研修一样
  dmg(els) { return this.live.length ? els.reduce((n, el) => n + (this.dmgOf[el] || 0), 0) / els.length : 0; },
  trait(el) { return this.sum(el, 'trait'); },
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
