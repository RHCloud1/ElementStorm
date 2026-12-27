// 收藏构筑（V3.1 第 14 章「带着问题再开」；试验玩法 book，默认关）：结算页把这一局的成品记下来（最多 BOOK_MAX 套），
// 图鉴「收藏」里选一套，下一局遇到相关的卡只打个 ★，不改概率、不改卡池。目标能单独关掉，想学的元素能换（例如把水换成冰）。
//   一套 = { v, at 存的时间, stage, char, main 主角技能, time, won, els 想学的元素, goals: [{ k: 'fusion' 配方 key | 'wake' 觉醒 key, id, off }], on 下一局提示 }
/**
 * @module M02
 * @feature ES-BOOK-01
 * @owner Claude（设计 Codex 第 14 章）
 * @status REVIEW
 * @contract 没打开试验 = 不记、不标；只读构筑，不改卡池和随机；同时只有一套在提示；配方 / 觉醒在这个版本里没有了 = 写明、不标；满了不自动顶掉旧的
 * @depends M08/Save.builds, M01/pairByKey specDef, M07/LevelUpScene CodexScene GameOverScene
 * @verify tools/test/check-book.mjs
 * @evidence pending
 * @completed pending
 */
import { Save } from './save.js';
import { Trials } from './trials.js';
import { pairByKey, elementOfSkill } from '../config/fusions.js';
import { specDef } from '../config/specs.js';
import { WEAPONS } from '../config/weapons.js';

export const BOOK_MAX = 5;
const pack = (b) => [b.main, [...b.els].sort().join(), b.goals.map((g) => g.k + g.id).sort().join()].join('|');

export const Book = {
  get list() { return Array.isArray(Save.data.builds) ? Save.data.builds : (Save.data.builds = []); },
  get on() { return this.list.find((b) => b.on) || null; },

  // 这一局现在的样子；一样成品都没有 = null（没什么好记的）
  from(gs) {
    const w = gs.weapons, goals = [], els = new Set(w.consumed);
    for (const inst of w.live()) {
      els.add(elementOfSkill(inst.def));
      if (inst.fusion && inst.fusion.key) { goals.push({ k: 'fusion', id: inst.fusion.key }); inst.fusion.els.forEach((el) => els.add(el)); }
      else if (inst.spec && inst.spec.key) goals.push({ k: 'wake', id: inst.spec.key });
    }
    if (!goals.length) return null;
    return { v: 1, at: Date.now(), stage: gs.stage.n, char: gs.character ? gs.character.id : null, main: gs.mainWeapon, time: Math.round(gs.run.time), won: !!gs.run.victory, els: [...els].filter(Boolean), goals };
  },

  // 记下来：'ok' / 'same' 已经有一样的 / 'full' 满了
  add(b) {
    if (this.list.some((x) => pack(x) === pack(b))) return 'same';
    if (this.list.length >= BOOK_MAX) return 'full';
    this.list.unshift({ ...b });
    Save.markDirty();
    return 'ok';
  },
  remove(b) { Save.data.builds = this.list.filter((x) => x !== b); Save.markDirty(); },
  use(b, on = true) { for (const x of this.list) x.on = on && x === b; Save.markDirty(); },
  setGoal(b, g) { g.off = !g.off; Save.markDirty(); },
  setEl(b, el) {
    if (el === this.mainEl(b)) return; // 主角元素开局就有，不用提示
    b.els = b.els.includes(el) ? b.els.filter((x) => x !== el) : [...b.els, el];
    Save.markDirty();
  },

  mainEl: (b) => (WEAPONS[b.main] ? elementOfSkill(WEAPONS[b.main]) : null),
  // 一个目标：名字、要哪些元素、这个版本还有没有、现在提不提示
  goal(b, g) {
    const d = g.k === 'fusion' ? pairByKey(g.id) : specDef(g.id), ok = !!d && !d.reserved, els = !ok ? [] : g.k === 'fusion' ? d.els : [d.el || elementOfSkill(WEAPONS[g.id.split('.')[0]])];
    return { name: ok ? d.name : g.id, els, ok, live: ok && !g.off && els.every((el) => b.els.includes(el)) };
  },
  title(b) { return b.goals.map((g) => this.goal(b, g).name).join(' + '); },

  // 升级卡 c 要不要打 ★
  marks(run, c) {
    const b = c && Trials.on(run, 'book') && this.on;
    if (!b) return false;
    if (c.pairs) return c.pairs.some((p) => this.marks(run, p));
    if (c.kind === 'weapon') return !!c.isNew && b.els.includes(elementOfSkill(WEAPONS[c.id]));
    const id = c.kind === 'fusion' ? c.fusion.key : c.kind === 'spec' ? c.spec.key : null;
    return !!id && b.goals.some((g) => g.id === id && this.goal(b, g).live);
  },
};
