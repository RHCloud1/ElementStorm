/**
 * 元素碎片（ES-FARM-01，规则和数值在 config/farm.js）：主线打死精英和首领时掉、通关时结算，存进 Save.data.shards，用在研修 6 级以后。
 *   - 一局能不能掉、翻不翻倍在开局第一帧定好（Energy.charge 写 run.loot），进快照，续局照旧
 *   - 路上掉的先记在 run.loot.got，通关才一起入账；战败 / 放弃什么都不带走，也不算用掉今天的免费次数
 *   - 三星过的图可以直接领当天免费的那份（只有通关的底数）
 *   - 当天免费的那次、第一次通关某一关，各掉一枚元素核心（ES-RUNE-01，systems/runes.js）；直接领也给
 *   - 掉的是哪一枚开局就定死（T-177 / T-178）：每种来源用自己的一条随机（rewardStream），不碰战斗随机，互不影响；直接领没有战斗，照旧
 * @module M08
 * @feature ES-FARM-01
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 只有主线掉（独立无尽 / 通关续战 / 每日挑战 / 训练场不掉）；同一局只入账一次；同一张图一天只有一次免费
 * @depends systems/energy（免费次数 / run.loot）, systems/save（shards）, config/farm.js
 * @verify tools/test/check-farm.mjs、tools/test/check-loot-fixed.mjs
 * @evidence pending
 * @completed pending
 */
import { FARM, MAPS, dropsOf, lootMul } from '../config/farm.js';
import { intelFor } from '../config/intel.js';
import { stageAt } from '../config/stages.js';
import { DEPTH } from '../config/game.js';
import { Pool } from '../core/pool.js';
import { rewardStream } from '../core/rng.js';
import { Energy } from './energy.js';
import { Save } from './save.js';
import { Settings } from './settings.js';
import { Sound } from './sound.js';
import { shardTex } from './shard-art.js';
import { Runes } from './runes.js';
import { Hunt } from './hunt.js';

const cleared = (n) => !!(Save.best(n) && Save.best(n).cleared);

export const Farm = {
  // 打死精英 / 中途首领：返回这次掉的 [[元素, 数量]]，没有就是空的（关底首领的份在通关结算里）
  onKill(gs, e) {
    const L = gs.run.loot;
    if (!L || L.done || !L.mul || !((e.elite && !e.extra) || e.boss)) return [];
    if (e.boss && gs.bosses.bossFinal) return [];
    const k = lootMul(gs.stageN) * gs.calamity.goldMul * L.mul;
    const got = e.boss ? L.els.map((el) => [el, Math.round(FARM.boss * k)]) : [[L.els[L.turn++ % L.els.length], Math.round(FARM.elite * k)]];
    for (const [el, n] of got) L.got[el] = (L.got[el] || 0) + n;
    return got;
  },

  // 这一局结束：通关 → 底数 + 一路掉的一起入账，用掉当天免费次数。返回结算页要写的 { won, why, mul, got: { 元素: 数量 }, rune: 掉的核心（没有 = null）, scrap }
  settle(gs) {
    const run = gs.run, L = run.loot;
    if (!L || L.done) return null;
    L.done = true;
    if (!run.victory) return { won: false, why: L.why, mul: L.mul, got: { ...L.got } };
    let mul = L.mul;
    // 开局时还有免费次数，打到一半在主界面把今天的直接领了 → 这一局按一倍算
    if (L.why === 'free' && !Energy.useFree(gs.stageN, L.day)) mul = 1;
    const got = {};
    if (mul) for (const el of L.els) got[el] = Math.round(((L.got[el] || 0) + FARM.clear * lootMul(gs.stageN) * gs.calamity.goldMul * L.mul) * (mul / L.mul));
    Save.addShards(got);
    const core = L.why === 'first' || (L.why === 'free' && mul === L.mul); // 今天的已经直接领过 → 那边给过核心了
    return { won: true, why: L.why, mul, got, ...(core ? Runes.drop(gs.stageN, L.els, rewardStream(run.seed, 'core')) : { rune: null, scrap: null }), hunt: Hunt.settle(L, gs.stageN, rewardStream(run.seed, 'hunt')) };
  },

  // 第 i 张图（0～6）今天的情况。n：去打哪一关（通关过的最高一关，噩梦也算；都没通关就是开放的那一关）；take：能直接领的那一关（没有 = 0）
  map(i) {
    let n = 0, take = 0;
    for (let k = i + 1; k <= Save.unlocked; k += MAPS) {
      if (!n || cleared(k)) n = k;
      if (cleared(k) && (Save.best(k).stars || 1) >= FARM.claimStars) take = k;
    }
    const st = stageAt(n || i + 1), free = Energy.freeToday(i + 1);
    return { i, n, st, els: dropsOf(st), open: n > 0, free, take: free ? take : 0, intel: n ? intelFor(n, cleared(n), Energy.today()) : null };
  },

  maps() { return Array.from({ length: MAPS }, (_, i) => this.map(i)); },

  // 直接领能拿多少
  worth(n) {
    const got = {};
    for (const el of dropsOf(stageAt(n))) got[el] = Math.round(FARM.clear * lootMul(n) * FARM.freeMul);
    return got;
  },

  // 直接领第 i 张图今天免费的那份：{ got: { 元素: 数量 }, rune: 掉的核心 }；不能领返回 null
  claim(i) {
    const m = this.map(i);
    if (!m.take || !Energy.useFree(m.take)) return null;
    const got = this.worth(m.take);
    Save.addShards(got);
    const { rune } = Runes.drop(m.take, m.els);
    Save.flush();
    return { got, rune };
  },

  // 有没有能直接领的（主界面红点）
  ready() { return this.maps().some((m) => m.take); },
};

const PULL = { start: 420, accel: 2600, max: 1700 };

// 掉落的画面：几枚碎片从怪身上蹦出来，停一下，自己飞到主角身上。数字在打死时已经记好，这里只管看
export class ShardDrops {
  constructor(gs) {
    this.gs = gs;
    this.air = {}; // 还在路上的数量：HUD 等飞到了才加上
    this.pool = new Pool(() => gs.add.image(0, 0, '__WHITE').setDepth(DEPTH.gem + 2), 60);
    this.pool.name = 'shards';
  }

  drop(x, y, el, n) {
    const k = Math.min(n, Settings.fxMul > 0.5 ? 6 : 3);
    for (let i = 0; i < k; i++) {
      const s = this.pool.obtain();
      if (!s) return;
      const j = (i * 0.618 + 0.3) % 1; // 散开得不整齐，但每次一样：飞到的时间（拾取声）可以复现
      const a = -Math.PI / 2 + (i - (k - 1) / 2) * 0.62 + (j - 0.5) * 0.3, d = 54 + ((j * 2.7) % 1) * 34;
      const part = Math.floor(n / k) + (i < n % k ? 1 : 0);
      Object.assign(s, { t: -i * 0.03, x0: x, y0: y, dx: Math.cos(a) * d, dy: Math.sin(a) * d * 0.7, el, n: part, speed: PULL.start });
      s.setTexture(shardTex(this.gs, el)).setDisplaySize(34, 34).setPosition(x, y).setAlpha(1);
      this.air[el] = (this.air[el] || 0) + part;
    }
  }

  update(dt) {
    const p = this.gs.player;
    this.pool.forEachActive((s) => {
      s.t += dt;
      if (s.t < 0.5) { // 蹦出来，落一下
        const u = Math.min(1, Math.max(0, s.t) / 0.34), o = 1 - (1 - u) ** 3;
        s.setPosition(s.x0 + s.dx * o, s.y0 + s.dy * o - Math.sin(u * Math.PI) * 26);
        return;
      }
      s.speed = Math.min(PULL.max, s.speed + PULL.accel * dt);
      const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy) || 1, step = s.speed * dt;
      if (d > step + 20) { s.setPosition(s.x + (dx / d) * step, s.y + (dy / d) * step); return; }
      this.air[s.el] -= s.n;
      Sound.play('gem');
      this.pool.release(s);
    });
  }

  // HUD 上的数字：已经飞到身上的
  shown(el) {
    const L = this.gs.run.loot;
    return Math.max(0, ((L && L.got[el]) || 0) - (this.air[el] || 0));
  }
}
