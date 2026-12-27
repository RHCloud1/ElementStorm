// 主线地块（T-119 草原燃草、T-120 沼泽水洼，试验玩法 land）：什么时候、在哪放一片；怎么烧、怎么导电在 systems/terrain.js。
/**
 * @module M05
 * @feature ES-LAND-01
 * @owner Claude（规则 Codex 第 11 章）
 * @status REVIEW
 * @contract 没打开 = 不建地块、不用一次逻辑随机，和原来逐帧一样；同一时间只有一片；屏幕里看得见的不挪不收；每段草一局烧一次；进快照
 * @depends config/land.js, M05/terrain, M08/trials run-save
 * @verify tools/test/check-land.mjs
 * @evidence pending
 * @completed pending
 */
import { LAND, LAND_NIGHT, LAND_AT, LAND_FAR, LAND_MOVES } from '../config/land.js';
import { THEMES } from '../config/stages.js';
import { Terrain } from './terrain.js';
import { Ground } from './land-more.js';
import { Trials } from './trials.js';

export class Land {
  constructor(gs) {
    this.gs = gs;
    const main = !gs.labCfg && !gs.trainArg && !gs.solo, night = main && gs.stage.n > THEMES.length && Trials.on(gs.run, 'night');
    const cfg = night ? LAND_NIGHT : main && Trials.on(gs.run, 'land') ? LAND[gs.stage.key] : null; // 噩梦第一层（night）：草和水混着放
    this.cfg = cfg || null;
    this.n = 0;        // 放过几处
    this.moves = 0;    // 这一处挪过几次
    this.told = false;
    this.t = 0;
    if (cfg) this.at = LAND_AT(gs.stage);
  }

  // 这一处用哪种摆法（噩梦混地形每处不一样；平时只有一种）
  get set() {
    const c = this.cfg;
    return c.mix ? c.sets[c.by[this.gs.stage.key][Math.max(0, this.n - 1) % 2]] : c;
  }

  // 放一片：从屏幕外一点点开始，沿主角正在跑的方向铺开（站着就按最近一次面朝的方向）
  place() {
    const p = this.gs.player, run = Math.hypot(p.runX, p.runY) > 0.35, x = run ? p.runX : p.facingX, y = run ? p.runY : p.facingY || 0, d = Math.hypot(x, y) || 1;
    const ux = x / d || (d === 1 ? 1 : 0), uy = y / d;
    const edge = Math.min(ux ? 360 / Math.abs(ux) : 1e9, uy ? 640 / Math.abs(uy) : 1e9) + 110;
    this.lay(this.set.tiles.map(([u, v, r, kind = this.cfg.kind]) => ({ kind, x: p.x + ux * (edge + u) - uy * v, y: p.y + uy * (edge + u) + ux * v, r })));
  }

  // 这一局到现在一共点着几段、电了几次……（换一片时把旧的加进来；录像工具读）
  sum() {
    const T = this.gs.terrain, o = { ...this.past };
    if (T) for (const [k, v] of Object.entries(T.stats)) o[k] = (o[k] || 0) + v;
    return o;
  }

  lay(tiles) {
    const gs = this.gs;
    this.clear();
    gs.terrain = this.cfg.more ? new Ground(gs, tiles, this.cfg) : new Terrain(gs, tiles, this.cfg);
  }

  clear() {
    this.past = this.sum();
    if (this.gs.terrain) { this.gs.terrain.g.destroy(); this.gs.terrain = null; }
  }

  // 有没有一块在屏幕里（多留一圈）
  seen(pad = 40) {
    const p = this.gs.player;
    return this.gs.terrain.tiles.some((t) => Math.abs(t.x - p.x) < 360 + t.r + pad && Math.abs(t.y - p.y) < 640 + t.r + pad);
  }

  update(dt) {
    if (!this.cfg || this.gs.run.endless) { if (this.cfg && this.gs.terrain && !this.seen()) this.clear(); return; }
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    const T = this.gs.terrain, due = this.n < this.at.length && this.gs.run.time >= this.at[this.n];
    if (!T) {
      if (due) { this.n++; this.moves = 0; this.place(); }
      return;
    }
    if (this.seen(0) && !this.told) { this.told = true; this.gs.onDiscover(this.set.tip); }
    if (this.seen()) return;
    const p = this.gs.player, far = Math.min(...T.tiles.map((t) => Math.hypot(t.x - p.x, t.y - p.y)));
    if (due) { this.n++; this.moves = 0; this.place(); return; }                     // 下一处的时间到了，旧的已经看不见
    if (T.tiles.every((t) => t.state === 'burnt')) { this.clear(); return; }        // 烧光又走远了：收掉
    if (far > LAND_FAR && this.moves < LAND_MOVES && (T.fresh ?? T.tiles.every((t) => t.state === 'idle'))) { this.moves++; this.place(); }
  }

  saveState() {
    if (!this.cfg) return undefined;
    const T = this.gs.terrain;
    return { n: this.n, moves: this.moves, told: this.told, tiles: T ? T.tiles.map((t) => ({ kind: this.cfg.mix ? t.kind : undefined, x: Math.round(t.x), y: Math.round(t.y), r: t.r, state: t.state, left: t.left, cd: t.cd, tick: t.tick, pass: t.pass })) : null };
  }

  loadState(s) {
    if (!this.cfg || !s) return;
    this.n = s.n || 0;
    this.moves = s.moves || 0;
    this.told = !!s.told;
    if (!s.tiles) return;
    this.lay(s.tiles.map((t) => ({ ...t, kind: t.kind || this.cfg.kind })));
    this.gs.terrain.tiles.forEach((t, i) => { const o = s.tiles[i]; t.state = o.state; t.left = o.left; t.cd = o.cd; t.tick = o.tick; t.pass = o.pass || 0; });
    this.gs.terrain.draw();
  }
}
