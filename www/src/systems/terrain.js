// 元素地块（T-090，ES-ECO-01）：地面上的水洼 / 草丛，和技能的直接元素命中互动。目前只有实验场创建（gs.terrain 为 null 时原关卡完全不变）。
/**
 * @module M05
 * @feature ES-ECO-01
 * @owner Claude（规则数值 Codex）
 * @status REVIEW
 * @contract 只有技能直接命中（combat.hit）站在地块里的地面敌人才触发；地块派生的感电 / 伤害 / 减速不走 combat.hit，不会再激活地块、不扩散；
 *           同片水洼放电有冷却；结冰期间不导电、到期还原；草丛烧尽后本轮不复燃；冲刺中的怪不吃冰面减速；不用逻辑随机
 * @depends M04/combat.hit damage, M04/status, M09/spatial-grid
 * @verify tools/test/check-terrain.mjs
 * @evidence pending
 * @completed pending
 */
import { TERRAIN } from '../config/lab.js';
import { DEPTH } from '../config/game.js';

const MAX_TILES = 12;

export class Terrain {
  constructor(gs, tiles) {
    this.gs = gs;
    this._near = [];
    this.stats = { shocks: 0, shocked: 0, freezes: 0, ignites: 0, burnHits: 0, burnDamage: 0 };
    this.onChange = null; // (tile) 状态变化时调用（演出接口，给 Codex）
    // 地块：kind water / grass；state idle / ice / burning / burnt；left 当前状态剩余秒数；cd 水洼放电剩余冷却
    this.tiles = tiles.slice(0, MAX_TILES).map((t, id) => ({ id, kind: t.kind, x: t.x, y: t.y, r: t.r, state: 'idle', left: 0, cd: 0, tick: 0 }));
    this.g = gs.add.graphics().setDepth(DEPTH.ground + 3);
    this.draw();
  }

  // 演出接口：位置、范围、状态、剩余时间（只读副本）
  view() {
    return this.tiles.map(({ id, kind, x, y, r, state, left, cd }) => ({ id, kind, x, y, r, state, left, cd }));
  }

  // 站在地上的敌人：飞行怪、浮空中的不算；按脚下中心点判断
  grounded(e) {
    return !e.dead && !e.def.flying && !(e.airborne > 0);
  }

  inside(t, x, y) {
    return (x - t.x) ** 2 + (y - t.y) ** 2 <= t.r * t.r;
  }

  each(t, fn) {
    for (const e of this.gs.grid.queryCircle(t.x, t.y, t.r, this._near).slice()) if (this.grounded(e) && this.inside(t, e.x, e.y)) fn(e);
  }

  set(t, state, left) {
    t.state = state;
    t.left = left;
    this.draw();
    if (this.onChange) this.onChange(t);
  }

  /** combat.hit 结算后调用：(x, y) 命中时敌人的位置；element / second 这次命中带的元素 */
  onHit(x, y, e, element, second) {
    if (e.def.flying) return;
    for (const t of this.tiles) {
      if (!this.inside(t, x, y)) continue;
      const has = (el) => element === el || second === el;
      if (t.kind === 'grass') {
        if (t.state === 'idle' && has('fire')) { t.tick = TERRAIN.grass.burnTick; this.stats.ignites++; this.set(t, 'burning', TERRAIN.grass.burnTime); }
        continue;
      }
      if (t.state === 'idle' && has('ice')) { this.stats.freezes++; this.set(t, 'ice', TERRAIN.water.iceTime); }
      else if (t.state === 'idle' && t.cd <= 0 && has('thunder')) this.discharge(t);
    }
  }

  // 水洼放电：同一片里的地面敌人各感电一次（只挂状态，不造成伤害）
  discharge(t) {
    t.cd = TERRAIN.water.shockGap;
    this.stats.shocks++;
    const c = this.gs.combat;
    const prev = c.hitSrc;
    c.hitSrc = '水洼（地块）';
    this.each(t, (e) => { c.status.shock(e); this.stats.shocked++; });
    c.hitSrc = prev;
    c.flash(t.x, t.y, t.r * 2, 0x9fc4ff, 0.5, 200);
    if (this.onChange) this.onChange(t);
  }

  update(dt) {
    const c = this.gs.combat;
    let burning = false;
    for (const t of this.tiles) {
      if (t.cd > 0) t.cd = Math.max(0, t.cd - dt);
      if (t.state !== 'ice' && t.state !== 'burning') continue;
      if (t.state === 'ice') {
        // 冰面减速：沿用领域减速字段（韧性打折、冲刺免疫都在原来的地方处理）；离开后 0.15 秒恢复
        this.each(t, (e) => {
          e.fieldSlow = e.fieldSlowT > 0 ? Math.max(e.fieldSlow, TERRAIN.water.iceSlow) : TERRAIN.water.iceSlow;
          e.fieldSlowT = Math.max(e.fieldSlowT, 0.15);
        });
      } else {
        burning = true;
        t.tick -= dt;
        while (t.tick <= 1e-9 && t.left > -1e-9) {
          t.tick += TERRAIN.grass.burnTick;
          const dmg = TERRAIN.grass.burnDamage * this.gs.player.stats.damageMul;
          this.each(t, (e) => {
            c.damage(e, dmg, { color: '#ffb070', small: true, fx: 'fire', src: '草丛燃烧（地块）' }); // 不带 element：不触发反应、不再点燃别的地块
            this.stats.burnHits++;
            this.stats.burnDamage += dmg;
          });
        }
      }
      t.left -= dt;
      if (t.left <= 1e-9) this.set(t, t.state === 'burning' ? 'burnt' : 'idle', 0);
    }
    if (burning) this.draw(); // 火苗闪动
  }

  // 占位画面（美术交 Codex，读 view() / onChange）
  draw() {
    const g = this.g;
    g.clear();
    for (const t of this.tiles) {
      const [fill, line, a] = t.kind === 'water'
        ? (t.state === 'ice' ? [0xbfe9ff, 0xffffff, 0.42] : [0x2f7fb8, 0x7fc8ff, 0.32])
        : t.state === 'burning' ? [0xff7a2a, 0xffc36b, 0.3 + 0.08 * Math.sin(t.left * 18)] : t.state === 'burnt' ? [0x15110f, 0x3a2f28, 0.45] : [0x3f8f3a, 0x8fd46a, 0.28];
      g.fillStyle(fill, a).fillCircle(t.x, t.y, t.r);
      g.lineStyle(3, line, 0.6).strokeCircle(t.x, t.y, t.r);
    }
  }
}
