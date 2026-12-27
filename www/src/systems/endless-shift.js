// 无尽轮换（V3.1 第 13 章，数在 config/endless.js SHIFT）：两次首领之间插一分钟的考题，轮着考铺场、单体、防守、走位。
// 怪的总血量和平时一样，只换搭配；提前几秒说清来什么、怕什么，过了报一声打死几只。不多给奖励（无尽的奖励照旧按时间）。
/**
 * @module M12
 * @feature ES-SHIFT-01
 * @owner Claude（主要开发者，直接推 main；设计 Codex 第 13 章）
 * @status REVIEW
 * @contract 第几考、考什么全由无尽时间推出来，不用随机数，读档接得上；每秒总血量不变；没打开试验时刷怪和原来一样；独立无尽轮着用七张图的怪，续战用本关的
 * @depends config/endless.js SHIFT, config/intel.js shiftSeg, M05/spawner.force, M12/GameScene.updateEndless
 * @verify tools/test/check-shift.mjs
 * @evidence pending
 * @completed pending
 */
import { SHIFT } from '../config/endless.js';
import { INTEL, shiftSeg } from '../config/intel.js';
import { THEMES } from '../config/stages.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { Trials } from './trials.js';

const nameOf = (el) => (ELEMENTS[el] || MAIN_ELEMENTS[el]).name;
export const shiftInfo = (kind) => (kind === 'volley' ? SHIFT.volley : INTEL[kind]);

export class EndlessShift {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'shift') && !gs.trial;
    this.n = -1;        // 正在第几考（0 起；-1 = 没在考）
    this.passed = 0;    // 顶住了几考
    this.told = -1;     // 预告过第几考
    this.kills = 0;     // 这一考开始时的击杀数
    this.countT = 0;
  }

  // 第 k 考：考什么、用哪张图的怪、无尽第几秒到第几秒
  at(k) {
    const { gs } = this, a = SHIFT.from + k * SHIFT.every;
    return { k, kind: SHIFT.order[k % SHIFT.order.length], key: gs.solo ? THEMES[k % THEMES.length].key : gs.stage.key, from: a, to: a + SHIFT.last };
  }

  say(text) { const hud = this.gs.scene.get('Hud'); if (hud && hud.showDiscovery) hud.showDiscovery(text); }

  update(dt) {
    if (!this.on) return;
    const { gs } = this, { run, spawner } = gs, t = run.time - (run.endlessAt || 0);
    const k = Math.floor((t - SHIFT.from) / SHIFT.every), now = k >= 0 && t < this.at(k).to ? k : -1;
    if (now !== this.n) {
      if (this.n >= 0) this.end();
      if (now >= 0) this.begin(this.at(now), t);
    }
    if (now < 0) {
      const next = this.at(Math.max(0, k + 1));
      if (this.told < next.k && next.from - t <= SHIFT.warn && next.from > t) {
        this.told = next.k;
        const i = shiftInfo(next.kind);
        this.say(`下一考「${i.name}」${SHIFT.test[next.kind]}：${i.desc}，怕${i.fit.map(nameOf).join('、')}`);
      }
    } else if (this.kind === 'volley' && (this.countT -= dt) <= 0) { // 吐子弹的够多了就只来挡路的
      this.countT = 0.5;
      let n = 0;
      gs.enemies.pool.forEachActive((e) => { if (!e.dead && e.def.behavior && e.def.behavior.type === 'ranged') n++; });
      spawner.force.types = n >= SHIFT.volley.ranged ? this.types.slice(0, 1) : this.types;
    }
  }

  begin(c, t) {
    const { gs } = this, z = gs.run.endlessAt || 0;
    this.n = c.k;
    this.told = Math.max(this.told, c.k);
    this.kind = c.kind;
    this.kills = gs.run.kills;
    this.whole = t - c.from < 2; // 读档落在半截里的不报击杀数
    gs.spawner.force = shiftSeg(gs.stage, c.key, c.kind, z + c.from, z + c.to, SHIFT.volley);
    this.types = gs.spawner.force.types;
  }

  end() {
    const { gs } = this;
    gs.spawner.force = null;
    this.n = -1;
    if (!gs.player.alive) return;
    this.passed++;
    this.say(`顶住了「${shiftInfo(this.kind).name}」${this.whole ? `，打死 ${gs.run.kills - this.kills} 只` : ''}`);
  }

  saveState() { return this.on ? { passed: this.passed } : undefined; }
  loadState(s) { if (this.on && s) this.passed = s.passed || 0; }
}
