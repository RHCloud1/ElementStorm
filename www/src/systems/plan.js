// 还凑不凑得齐（T-121）：按现在手上的技能、排除掉的配方、放逐的技能、剩下的格子和元素，算能不能做到「融合 F 组 + 觉醒 S 个」，做得到就给一套例子。
/**
 * @module M02
 * @feature ES-PLAN-01
 * @owner Claude
 * @status REVIEW
 * @contract 只算不改；先用手上有的，再学新的；一步步排过格子（先融合腾格、再学新的），排不下就不算能凑齐；已经超出的（融合 / 觉醒更多）= null
 * @depends M02/UpgradeSystem, M01/PAIRS SPECS
 * @verify tools/test/check-vows.mjs
 * @evidence pending
 * @completed pending
 */
import { PAIRS, elementOfSkill } from '../config/fusions.js';
import { WEAPONS } from '../config/weapons.js';
import { SPECS } from '../config/specs.js';

export function planFor(u, { fusions, specs, elements, slots }) {
  const w = u.weapons, f = fusions - u.fusionCount(), s = specs - u.specCount();
  if (f < 0 || s < 0) return null;
  const main = w.starter, own = [], fixed = []; // fixed：已经成型、只占格子的
  for (const inst of w.owned.values()) {
    if (inst.fused || inst.fusion || inst.locked || inst.spec) { if (inst.id !== main) fixed.push(inst.id); } else own.push({ id: inst.id, el: elementOfSkill(inst.def), has: true });
  }
  const news = w.availableIds().filter((id) => SPECS[id] && !w.owned.has(id) && !w.consumed.has(elementOfSkill(WEAPONS[id])) && !u.banned.has(`weapon:${id}`)).map((id) => ({ id, el: elementOfSkill(WEAPONS[id]), has: false }));
  const room = elements - u.usedSlots(), all = [...own, ...news];
  const pairOf = (a, b) => PAIRS.find((p) => !p.reserved && !u.blockedPairs.has(p.key) && p.els.includes(a.el) && p.els.includes(b.el) && (p.host === a.id || p.host === b.id));

  // 按顺序走一遍格子：两样都在手上的先融合，再学新的凑，最后学要觉醒的
  const fits = (pairs, singles) => {
    let n = fixed.length + own.filter((x) => x.id !== main).length;
    const cost = (x) => (x.has || x.id === main ? 0 : 1);
    for (const p of [...pairs].sort((x, y) => cost(x.a) + cost(x.b) - cost(y.a) - cost(y.b))) {
      n += cost(p.a) + cost(p.b);
      if (n > slots) return false;
      n -= (p.a.id !== main) + (p.b.id !== main);
      if (p.pair.result || p.pair.host !== main) n++;
    }
    for (const x of singles) n += cost(x);
    return n <= slots;
  };

  const used = new Set();
  const spent = () => [...used].filter((x) => !x.has).length;
  const pairs = [], singles = [];
  const wake = (from) => {
    if (singles.length === s) return fits(pairs, singles);
    for (let i = from; i < all.length; i++) {
      const x = all[i];
      if (used.has(x) || !SPECS[x.id] || (!x.has && spent() >= room)) continue;
      used.add(x); singles.push(x);
      if (wake(i + 1)) return true;
      used.delete(x); singles.pop();
    }
    return false;
  };
  const fuse = (from) => {
    if (pairs.length === f) return wake(0);
    for (let i = from; i < all.length; i++) {
      const a = all[i];
      if (used.has(a) || (!a.has && spent() >= room)) continue;
      used.add(a);
      for (let k = i + 1; k < all.length; k++) {
        const b = all[k];
        if (used.has(b) || (!b.has && spent() >= room)) continue;
        const pair = pairOf(a, b);
        if (!pair) continue;
        used.add(b); pairs.push({ a, b, pair });
        if (fuse(i + 1)) return true;
        used.delete(b); pairs.pop();
      }
      used.delete(a);
    }
    return false;
  };
  if (!fuse(0)) return null;
  return { fusions: pairs.map((p) => p.pair), awake: singles.map((x) => x.id) };
}
