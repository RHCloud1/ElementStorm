/**
 * 刻印图鉴和工坊（T-126，规则和数值在 config/seals.js）：哪几个已经发现、刻上、取下。战斗效果在 main-actives.js / chain.js。
 * 存档 Save.data.runes.known = [元素, …]（发现过的），核心上 r.s = 盖住第几条；旧档没有 = 没发现，第一次看的时候按已有的橙色核心补上。
 * @module M08
 * @feature ES-SEAL-01
 * @owner Claude（设计 Codex 第 12 章）
 * @status REVIEW
 * @contract 没打开试验 = 不登记、不生效、被盖住的词缀照常算；登记几次都一样；刻上扣一次碎片、取下不退；不改、不删核心原来的词缀
 * @depends systems/runes.js, systems/hunt.js（第三枚定向核心）, M08/trials
 * @verify tools/test/check-seals.mjs
 * @evidence pending
 * @completed pending
 */
import { SEAL, SEALS, sealOf } from '../config/seals.js';
import { Save } from './save.js';
import { Runes } from './runes.js';
import { Hunt } from './hunt.js';
import { Trials } from './trials.js';

export const Seals = {
  get open() { return Trials.picked().includes('seal'); },
  // 定向核心领到几枚（普通、噩梦分开数，取多的）
  got(el) { return Math.max(Hunt.got(el, false), Hunt.got(el, true)); },
  // 该登记的登记上：手里有这一系的橙色核心，或者领过三枚定向核心。返回这次新登记的
  sync() {
    if (!this.open) return [];
    const d = Runes.data(), known = d.known || [];
    const add = Object.keys(SEALS).filter((el) => !known.includes(el) && ([...d.list, ...d.wait].some((r) => r.el === el && r.q === 5) || this.got(el) >= SEAL.count));
    if (add.length) { d.known = [...known, ...add]; Save.markDirty(); }
    return add;
  },
  known(el) { return (Runes.data().known || []).includes(el); },
  // 能不能刻：'ok' / 为什么不能
  can(r) {
    if (!SEALS[r.el] || r.q !== 4) return 'no';
    return r.s >= 0 ? 'on' : this.known(r.el) ? 'ok' : 'unknown';
  },
  engrave(id, i) {
    const r = Runes.get(id);
    if (!this.open || !r || this.can(r) !== 'ok' || !r.l[i] || !Save.spendShards(r.el, SEAL.cost)) return false;
    r.s = i;
    Save.flush();
    return true;
  },
  remove(id) {
    const r = Runes.get(id);
    if (!r || !(r.s >= 0)) return false;
    delete r.s;
    Save.flush();
    return true;
  },
  of: sealOf,
};
