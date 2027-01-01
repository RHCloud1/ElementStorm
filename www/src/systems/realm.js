// 秘境（规则和数值在 config/realms.js）：开局条件、目标和进度、打赢发什么（Realm）；战斗里两边的队伍、精英、首领退潮（RealmRun）。
// 领域传奇的效果在 campaign-domain.js：开局把这一局用哪条写进 run.legend（进快照），战斗里只看它。
/**
 * @module M12
 * @feature ES-REALM-01
 * @owner Claude（设计 Codex 第 12 章）
 * @status REVIEW
 * @contract 试验没打开 = 没有入口、核心上的领域传奇不起作用、不写存档；不耗能量、不写主线成绩、不能复活；这一局掉什么（连品质、词缀、档位）开局就定下（进快照），续局、怎么打都不会变；
 *           一局只发一次（按局号记着）；打输不扣进度；想要的那一件第 sure 次打赢必得；一局只有一条领域传奇起作用
 * @depends config/realms.js, systems/runes.js（add）, systems/campaign-domain.js（legend）, M05/bosses, systems/jelly.js（state rest）, M12/GameScene
 * @verify tools/test/check-realm.mjs, tools/test/check-realm-drop.mjs
 * @evidence pending
 * @completed pending
 */
import { REALM, REALMS, LEGENDS, legendOf } from '../config/realms.js';
import { enemyHpMul, enemyDmgMul, SPAWN } from '../config/enemies.js';
import { dropsOf } from '../config/farm.js';
import { rollRune, rollTier } from '../config/runes.js';
import { stageAt } from '../config/stages.js';
import { rand, streamOf } from '../core/rng.js';
import { Runes } from './runes.js';
import { Save } from './save.js';
import { Trials } from './trials.js';

// 核心的品质、词缀、档位用哪条随机：只由开局存下的 u / v / w 算出来（T-169）。打的过程、续局几次都改不了；旧快照里也有这三个数，一样算得出
const dropRand = (R) => streamOf([R.u, R.v, R.w].reduce((h, x) => Math.imul(h ^ (h >>> 15) ^ Math.floor(x * 4294967296), 0x9e3779b1), 0x51ed270b));

export const Realm = {
  get on() { return Trials.picked().includes('realm'); },
  get open() { return !!Save.best(REALM.open)?.cleared; },
  data() {
    const d = Save.data;
    if (!d.realm || typeof d.realm !== 'object') d.realm = {};
    const r = d.realm; // 旧档、别的设备同步来的档可能缺几项：缺什么补什么，有的不动（T-183）
    for (const k of ['miss', 'got']) if (!r[k] || typeof r[k] !== 'object') r[k] = {};
    r.aim ??= null; r.clears ||= 0; r.last ||= 0;
    return r;
  },
  // 想要哪一件；没选过 = 这张图的第一件
  aim(id) { const a = Save.data.realm && Save.data.realm.aim; return REALMS[id].pool.includes(a) ? a : REALMS[id].pool[0]; },
  setAim(k) { this.data().aim = k; Save.markDirty(); },
  got(k) { return ((Save.data.realm && Save.data.realm.got) || {})[k] || 0; },
  // 最多再打赢几次必得
  left(k) { return REALM.sure - (((Save.data.realm && Save.data.realm.miss) || {})[k] || 0); },
  // 还没打赢过：借一件目标传奇，只在这一局用
  get lend() { return !(Save.data.realm && Save.data.realm.clears); },

  // 这一局的关卡：地面、环境用那一关的，怪和首领换成固定的一套
  stage(id) {
    const d = REALMS[id], s = stageAt(d.stage);
    return { ...s, realm: id, title: d.name, hpMul: d.hpMul, dmgMul: d.dmgMul, xpMul: d.xpMul, spawnMul: 1, spawn: d.calm, bosses: [{ at: d.duration, id: d.boss, final: true }], duration: d.duration };
  },
  // 这一局开哪些试验：领域、首领新打法一定开；只改构筑的照玩家选的；别的一律不带，大家打的是同一套
  trials() { return ['realm', 'domain', 'golem', ...Trials.picked().filter((k) => ['regalia', 'seal', 'grow', 'mud', 'clear', 'chain'].includes(k))]; },

  // 开局：目标、运气先定下
  begin(id) { return { id, aim: this.aim(id), u: rand(), v: rand(), w: rand(), lend: this.lend }; },
  // 这一局哪条领域传奇起作用：借的先算，再看带着的（按位置第一枚）
  legend(run) {
    if (!Trials.on(run, 'realm')) return undefined;
    if (run.realm && run.realm.lend) return run.realm.aim;
    return legendOf(this.live() || {}) || undefined;
  },
  // 带着的几枚里哪一枚的传奇起作用：按位置第一枚
  live() { return Runes.equipped().find(legendOf) || null; },
  // 核心页写在传奇名字后面的话：空 = 正在起作用，或者带上就起作用
  why(r) {
    if (!this.on) return '要打开试验「秘境」才起作用';
    const live = this.live(), rival = Runes.isOn(r.id) ? null : Runes.rival(r);
    if (!live || live === r) return '';
    if (live === rival) return `带上会换下「${LEGENDS[live.d].name}」`;
    return `一局只有一件起作用，现在是「${LEGENDS[live.d].name}」`;
  },

  // 打赢了：{ rune, scrap, wait, legend 掉的哪件, aim, left }；发过了返回 null
  settle(run) {
    const R = run.realm, d = this.data();
    if (!R || d.last === run.id) return null;
    const rnd = dropRand(R), def = REALMS[R.id], sure = this.left(R.aim) <= 1, hit = sure || R.u < REALM.odds;
    const k = !hit ? null : sure ? R.aim : def.pool[Math.floor(R.v * def.pool.length)];
    d.last = run.id;
    d.clears = (d.clears || 0) + 1;
    d.miss[R.aim] = k === R.aim ? 0 : (d.miss[R.aim] || 0) + 1;
    let got;
    if (k) {
      const r = rollRune(LEGENDS[k].el, R.w < REALM.orange ? 5 : 4, rnd);
      r.d = k;
      r.lock = 1; // 掉下来先锁上，免得顺手分解掉
      d.got[k] = this.got(k) + 1;
      got = Runes.add(r);
    } else { const els = dropsOf(stageAt(def.stage)); got = Runes.add(rollRune(els[Math.floor(R.v * els.length)], rollTier(REALM.core, rnd), rnd)); }
    return { ...got, legend: k, aim: R.aim, left: this.left(R.aim) };
  },
};

// 第 i 队是第几秒、哪一波的
function schedule(def) {
  const out = [];
  for (const w of def.packs) for (let t = w.from, i = 0; t <= w.to; t += w.every, i++) out.push({ t, type: w.types[i % w.types.length], n: Math.round(w.n[0] + (w.n[1] - w.n[0]) * (t - w.from) / (w.to - w.from)), say: i ? null : w.say });
  return out.sort((a, b) => a.t - b.t);
}

export class RealmRun {
  constructor(gs, id) {
    this.gs = gs;
    this.def = REALMS[id];
    this.list = schedule(this.def);
    this.k = this.list.filter((p) => p.t < gs.run.time).length;              // 续局：已经来过的不再来
    this.e = this.def.elites.filter(([t]) => t < gs.run.time).length;
    this.stats = { packs: 0, elites: 0, ebbs: 0 };
    gs.bosses.bossHp = this.def.bossHp || 1;
    gs.bosses.eliteFrom = Infinity; // 精英按表来，不随机刷
  }

  // 从左边（-1）或右边（1）屏幕外面来的一个点，沿着边错开
  side(s, off = 0) {
    const q = this.gs.spawner.edgePoint(s > 0 ? 0 : Math.PI, SPAWN.margin);
    return { x: q.x, y: q.y + off };
  }

  update() {
    const { gs, def } = this, t = gs.run.time;
    if (!gs.run.sweep) {
      while (this.k < this.list.length && this.list[this.k].t <= t) this.pack(this.list[this.k], this.k++ % 2 ? -1 : 1);
      while (this.e < def.elites.length && def.elites[this.e][0] <= t) { const [, s, type] = def.elites[this.e++]; if (gs.bosses.makeElite(type, this.side(s))) this.stats.elites++; }
    }
    this.ebb();
  }

  pack(p, s) {
    const { enemies, run } = this.gs, hp = enemyHpMul(run.time), dmg = enemyDmgMul(run.time);
    if (p.say) this.gs.onDiscover(p.say);
    for (let i = 0; i < p.n; i++) { const q = this.side(s, (i - (p.n - 1) / 2) * 46); enemies.spawn(p.type, q.x + s * (i % 3) * 34, q.y, hp, dmg); }
    this.stats.packs++;
  }

  // 首领出完一套停下来 = 退潮：多停一会儿，多受伤
  ebb() {
    const { boss, driver } = this.gs.bosses, { ebb } = this.def, low = !!(boss && !boss.dead && driver && driver.state === 'rest');
    if (boss) boss.openUp = low ? ebb.mul : 1;
    if (low && !this.low) {
      driver.t += ebb.more;
      if (!this.stats.ebbs++) this.gs.onDiscover('退潮了：现在打它多掉 50% 的血');
    }
    this.low = low;
  }
}
