/**
 * 定向刷核心（T-125，V3.1 第 12 章；试验玩法 hunt，默认关）：选一种想要的元素，去它的地图打赢算一次；
 *   头两次各有 odds 的机会额外掉一枚这种元素的核心，第 sure 次一定给；拿到以后从头数。品质照这一关本来的概率，第 sure 次那枚有保底（HUNT.floor）。
 *   次数按元素记，普通和噩梦分开；换目标、换图、过夜都不清。原来的碎片和核心照发，互不影响。
 *   算数的只有开局时能掉东西的主线实战（免费的也算）；战败、退出、直接领、训练、无尽、每日挑战、没能量的白打都不算，也不清零。
 *   开局就定下这一局刷哪种、运气是多少（run.loot.hunt，进快照）：续局、重进不会重掷。品质和词缀也跟着开局种子定死（T-177，Farm.settle 传进来的那条随机）。
 * @module M08
 * @feature ES-HUNT-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 试验没打开时不抽随机数、不写存档；一局只结一次（跟着 Farm.settle 的 done）
 * @depends config/farm.js（HUNT、dropsOf）, systems/runes.js（add / hero）, systems/trials.js（hunt）, systems/energy.js（charge）
 * @verify tools/test/check-hunt.mjs、tools/test/check-loot-fixed.mjs
 * @evidence pending
 * @completed pending
 */
import { HUNT, MAPS, dropsOf } from '../config/farm.js';
import { stageAt } from '../config/stages.js';
import { rollRune, rollTier } from '../config/runes.js';
import { rand } from '../core/rng.js';
import { Runes } from './runes.js';
import { Save } from './save.js';
import { Trials } from './trials.js';

export const hardOf = (n) => n > MAPS; // 噩梦
const keyOf = (el, hard) => (hard ? el + '+' : el);

export const Hunt = {
  get on() { return Trials.picked().includes('hunt'); },
  data() {
    const d = Save.data;
    if (!d.hunt || typeof d.hunt !== 'object') d.hunt = { el: null, wins: {}, got: {} };
    return d.hunt;
  },
  // 现在想要哪种；没选过 = 主角的元素
  get el() { return (Save.data.hunt && Save.data.hunt.el) || Runes.hero; },
  aim(el) { this.data().el = el; Save.markDirty(); },
  // 已经赢了几次没拿到（0 ～ sure − 1）
  wins(el, hard) { return ((Save.data.hunt && Save.data.hunt.wins) || {})[keyOf(el, hard)] || 0; },
  // 定向一共拿到过几枚（刻印图鉴用，T-126）
  got(el, hard) { return ((Save.data.hunt && Save.data.hunt.got) || {})[keyOf(el, hard)] || 0; },
  // 下一次的说法
  odds(el, hard) { return this.wins(el, hard) >= HUNT.sure - 1 ? 1 : HUNT.odds; },

  // 有一档「下一场必得」、可是选着的这一关算不进去：返回该去的那一关 { n, hard, el }，没有 = null（主界面一行小字，ES-HUNT-02）
  //   先看和选着的同一档难度；关卡挑同一张图的，不行就挑能打的里最靠前的
  nudge(sel) {
    if (!this.on) return null;
    const el = this.el, due = (hard) => this.odds(el, hard) >= 1, ok = (n) => n >= 1 && n <= Save.unlocked && dropsOf(stageAt(n)).includes(el);
    if (ok(sel) && due(hardOf(sel))) return null;
    for (const hard of [hardOf(sel), !hardOf(sel)]) {
      if (!due(hard)) continue;
      const map = (sel - 1) % MAPS, first = hard ? MAPS + 1 : 1, list = [first + map, ...Array.from({ length: MAPS }, (_, i) => first + i)];
      const n = list.find(ok);
      if (n) return { n, hard, el };
    }
    return null;
  },

  // 开局第一帧（Energy.charge 写好 run.loot 之后）
  begin(run) {
    const L = run.loot;
    if (!L || !L.mul || !Trials.on(run, 'hunt') || !L.els.includes(this.el)) return;
    L.hunt = { el: this.el, u: rand() };
  },

  // 打赢结算：返回 { el, rune, wait, scrap, left }，left = 再赢几次一定有；这一局没在刷返回 null
  settle(L, n, rnd = rand) {
    if (!L.hunt) return null;
    const { el, u } = L.hunt, hard = hardOf(n), key = keyOf(el, hard), d = this.data(), sure = this.odds(el, hard) >= 1, hit = u < this.odds(el, hard);
    d.wins[key] = hit ? 0 : this.wins(el, hard) + 1;
    if (!hit) { Save.markDirty(); return { el, rune: null, left: HUNT.sure - d.wins[key] }; }
    d.got[key] = this.got(el, hard) + 1;
    return { el, ...Runes.add(rollRune(el, Math.max(rollTier(n, rnd), sure ? HUNT.floor[hard ? 1 : 0] : 1), rnd)), left: HUNT.sure };
  },
};
