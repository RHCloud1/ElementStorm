// 融合技能的第二种颜色（负责人 12-24：「无论怎么融合，成型后颜色还是能丰富一些，尽量有位置保留原本的颜色」）。
// 主体照旧用各自的演出；这里只在外圈 / 线条 / 核心补上缺的那种元素色。
/**
 * @module M06
 * @feature ES-VFX-27
 * @owner Claude（负责人直接点名）
 * @status REVIEW
 * @contract 只画、只读武器现有位置；不改判定、不取逻辑随机数、不进存档；低特效档减少线条数量但两种颜色都在
 * @depends M06/ElementArt, 各武器的 beams / shards / pool / waves / walls / spikes / meteors
 * @verify tools/test/fusion-gallery.mjs（截图）、tools/test/smoke.mjs、tools/test/check-perf.mjs
 * @evidence pending
 * @completed pending
 */
import { HEX } from '../config/palette.js';
import { DEPTH } from '../config/game.js';

const { cos, sin, PI, min, hypot, floor } = Math;
const TAU = PI * 2;
const GOLD = 0xffb81f, GOLD_HI = 0xffe27a;
const SEA = HEX.water, SEA_HI = 0xa8dcff;
const LEAF = HEX.wind, LEAF_HI = 0xb8ffc8;
const CLAY = 0xe09a3e, CLAY_HI = 0xffd08a;
const VENOM = 0x9be22a, VIOLET = HEX.voidEl;
const NOVA_R = 118; // wave 贴图里圆环的半径（nova.js WAVE_TEX_RADIUS）

function arc(g, x, y, r, a, b, w, color, alpha) {
  g.lineStyle(w, color, alpha).beginPath().arc(x, y, r, a, b).strokePath();
}

// 一圈转动的断弧
function dashes(g, x, y, r, n, span, spin, w, color, alpha) {
  for (let i = 0; i < n; i++) arc(g, x, y, r, spin + (i * TAU) / n, spin + (i * TAU) / n + span, w, color, alpha);
}

export class FusionHues {
  constructor(art) {
    this.art = art;
    // 实色层：发光叠加会把颜色冲成白色，第二种颜色用普通混合画
    this.ink = art.scene.add.graphics().setDepth(DEPTH.effect + 1.5);
    this.ground = art.scene.add.graphics().setDepth(DEPTH.shadow + 2);
  }

  clear() {
    this.ink.clear();
    this.ground.clear();
  }

  // 闪电外面缠的另一种颜色细弧（combat.bolt 的 edge）：0.22 秒淡出
  edgeArcs(combat) {
    const list = combat.edgeArcs;
    if (!list || !list.length) return;
    const g = this.ink;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i], k = 1 - (this.art.t - e.at) / 0.22, p = e.pts;
      if (k <= 0 || k > 1) { list.splice(i, 1); continue; }
      for (const [w, c, a] of [[5, e.color, 0.9], [1.6, 0xd8ccff, 1]]) {
        g.lineStyle(w * e.width, c, a * k).beginPath().moveTo(p[0], p[1]);
        for (let j = 2; j < p.length; j += 2) g.lineTo(p[j], p[j + 1]);
        g.strokePath();
      }
    }
  }

  draw(w, game) {
    const p = game.player;
    switch (w.id) {
      case 'laser': if (w.fused) this.goldStrands(w); break;
      case 'orbit': if (w.fused === 'water') this.tideRing(w, p); else if (w.fused === 'poison') this.venomTails(w, p); break;
      case 'trail': if (w.fused === 'void') this.soulBog(w); break;
      case 'nova': if (w.fused === 'void') this.abyssRing(w); break;
      case 'guard': if (w.fused) this.spikes(w, p); break;
      case 'mudslide': this.crest(w); break;
      case 'sandstorm': this.gusts(w); break;
      case 'storm': this.rainRing(w, p); break;
      case 'meteor': if (w.fusion) this.rockRing(w); break;
      default: break;
    }
  }

  // 光融合：两股金线缠着光束，枪口和命中点留金色（光束本身是另一种元素的颜色）
  goldStrands(w) {
    const g = this.ink, t = this.art.t;
    for (const b of w.beams) {
      if (!b.inner.visible) continue;
      const { x, y, rotation: a } = b.inner;
      const len = min(900, b.inner.displayWidth), ux = cos(a), uy = sin(a);
      const amp = min(18, 8 + b.outer.scaleY * 5);
      const n = min(this.art.q > 0.5 ? 72 : 36, Math.max(8, floor(len / 8)));
      for (let s = 0; s < 2; s++) {
        for (const [lw, color, alpha] of [[3.6, GOLD, 0.95], [1.3, GOLD_HI, 1]]) {
          g.lineStyle(lw, color, alpha).beginPath();
          for (let i = 0; i <= n; i++) {
            const d = (len * i) / n, off = amp * min(1, d / 26) * sin(d * 0.045 - t * 11 + s * PI);
            const X = x + ux * d - uy * off, Y = y + uy * d + ux * off;
            if (i) g.lineTo(X, Y); else g.moveTo(X, Y);
          }
          g.strokePath();
        }
      }
      dashes(g, b.hot.x, b.hot.y, 23, 3, 1.3, t * 5, 3, GOLD, 0.95);
    }
  }

  // 冰潮环：冰锥轨道上的蓝色水流
  tideRing(w, p) {
    const s = w.shards.find((o) => o.visible);
    if (!s) return;
    const g = this.art.floorAdd, t = this.art.t, r = hypot(s.x - p.x, s.y - p.y);
    dashes(g, p.x, p.y, r, 3, 1.75, t * 2.6, 11, SEA, 0.42);
    dashes(g, p.x, p.y, r + 5, 3, 1.4, t * 2.6 + 0.25, 2.4, SEA_HI, 0.8);
    dashes(g, p.x, p.y, r - 8, 4, 0.8, t * 3.4, 2, SEA, 0.9);
  }

  // 深渊潮汐：浪头里侧一圈紫
  abyssRing(w) {
    const g = this.art.floorAdd, t = this.art.t;
    w.pool.forEachActive((v) => {
      const r = v.scaleX * NOVA_R, k = v.alpha;
      if (r < 24) return;
      g.lineStyle(13, VIOLET, 0.34 * k).strokeCircle(v.x, v.y, r * 0.88);
      dashes(g, v.x, v.y, r * 0.88, 5, 0.7, -t * 1.8, 3, 0xd39bff, 0.85 * k);
    });
  }

  // 土融合：地刺保留（冻土是冰刺 → 补土黄；毒 / 暗是土刺 → 补毒绿 / 紫）
  spikes(w, p) {
    const g = this.ink, f = this.ground, t = this.art.t;
    const [c, hi] = w.fused === 'ice' ? [CLAY, CLAY_HI] : w.fused === 'poison' ? [0x7fd01c, 0xd2ff6a] : w.fused === 'void' ? [VIOLET, 0xd9a6ff] : [w.palette.accent, w.palette.core];
    w.spikes.forEachActive((s) => {
      if (s.t < 0) return;
      const k = s.alpha, h = s.displayHeight * 0.8;
      f.fillStyle(c, 0.5 * k).fillEllipse(s.x, s.y + 2, 38, 16);
      g.fillStyle(c, 0.85 * k).fillTriangle(s.x + 1, s.y - h, s.x + 9, s.y - 1, s.x + 2, s.y - 3); // 一侧刺面染成第二种颜色，另一侧保留原色
      g.lineStyle(1.6, hi, 0.95 * k).lineBetween(s.x + 1, s.y - h, s.x + 2, s.y - 3);
    });
    if (w.fused === 'ice') { // 冻土的冰阵常驻：阵边转一圈土黄断弧
      const r = w.mod('frostAura', 135) * p.stats.areaMul;
      dashes(f, p.x, p.y, r + 4, 8, 0.42, t * 0.35, 5, 0xc98a3d, 0.85);
      dashes(f, p.x, p.y, r - 12, 8, 0.2, -t * 0.5, 2.4, CLAY_HI, 0.85);
    }
  }

  // 泥石流：泥浪前沿翻起的蓝色水线
  crest(w) {
    const g = this.ground, t = this.art.t;
    w.waves.forEachActive((v) => {
      const B = v.blobs, k = min(1, B[0].mud.alpha / 0.9), n = 28;
      const first = Math.atan2(B[0].mud.y - v.oy, B[0].mud.x - v.ox), half = w.def.halfAngle;
      for (const [push, lw, color, alpha] of [[16, 11, SEA, 0.75], [22, 3, SEA_HI, 0.95], [6, 3, SEA, 0.6]]) {
        g.lineStyle(lw, color, alpha * k).beginPath();
        for (let i = 0; i <= n; i++) {
          const a = first + (2 * half * i) / n, r = v.dist + push + 5 * sin(i * 0.9 + t * 9) + 3 * sin(i * 2.1 - t * 6);
          const X = v.ox + cos(a) * r, Y = v.oy + sin(a) * r;
          if (i) g.lineTo(X, Y); else g.moveTo(X, Y);
        }
        g.strokePath();
      }
    });
  }

  // 沙尘暴：沙墙里穿过的绿色风线
  gusts(w) {
    const g = this.ink, t = this.art.t, step = this.art.q > 0.5 ? 1 : 2;
    w.walls.forEachActive((v) => {
      for (let i = 0; i < v.segs.length; i += step) {
        const s = v.segs[i].lit, f = (t * 1.1 + i * 0.37) % 1, k = min(1, s.alpha * 2.4) * sin(PI * f);
        if (k <= 0.02) continue;
        const o = -40 + f * 80, wide = 34 + (i % 3) * 9;
        for (const [lw, color, alpha, drop] of [[3, LEAF, 0.8, 0], [1.3, LEAF_HI, 0.8, 5]]) {
          g.lineStyle(lw, color, alpha * k).beginPath();
          for (let j = 0; j <= 12; j++) { // 平滑的风弧，末端微微卷起
            const u = j / 12, along = o + (u - 0.5) * 2 * wide, side = drop + 11 * sin(u * PI * 1.5 + i) * (i % 2 ? 1 : -1);
            const X = s.x + v.ux * along - v.uy * side, Y = s.y + v.uy * along + v.ux * side;
            if (j) g.lineTo(X, Y); else g.moveTo(X, Y);
          }
          g.strokePath();
        }
      }
    });
  }

  // 雷霆风暴：闪电圈里侧的蓝色水环
  rainRing(w, p) {
    const g = this.art.floorAdd, t = this.art.t, R = w.stats.radius * p.stats.areaMul;
    dashes(g, p.x, p.y, R * 0.86, 4, 1.15, -t * 1.1, 10, SEA, 0.36);
    dashes(g, p.x, p.y, R * 0.86 + 5, 4, 0.9, -t * 1.1 + 0.15, 2.2, SEA_HI, 0.7);
    dashes(g, p.x, p.y, R * 0.55, 3, 0.9, t * 1.4, 4, SEA, 0.4);
  }

  // 陨火：落点圈里的土黄裂纹
  rockRing(w) {
    const g = this.ground;
    for (const m of w.meteors) {
      if (!m.warn.visible) continue;
      const k = m.warn.alpha;
      g.lineStyle(4, 0xc98a3d, 0.9 * k).strokeCircle(m.x, m.y, m.r * 0.8);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + m.x, b = a + 0.22;
        g.lineStyle(3, CLAY, 0.9 * k).beginPath().moveTo(m.x + cos(a) * m.r * 0.25, m.y + sin(a) * m.r * 0.25)
          .lineTo(m.x + cos(b) * m.r * 0.5, m.y + sin(b) * m.r * 0.5).lineTo(m.x + cos(a) * m.r * 0.78, m.y + sin(a) * m.r * 0.78).strokePath();
      }
    }
  }

  // 毒冰棱：冰锥本身是冰蓝，身后各拖一段毒绿
  venomTails(w, p) {
    const g = this.ground;
    for (const s of w.shards) {
      if (!s.visible) continue;
      const a = Math.atan2(s.y - p.y, s.x - p.x), r = hypot(s.x - p.x, s.y - p.y);
      arc(g, p.x, p.y, r, a - 0.62, a - 0.06, 13, 0x5f9c16, 0.5);
      arc(g, p.x, p.y, r, a - 0.5, a - 0.06, 6, VENOM, 0.85);
      g.fillStyle(0xd2ff6a, 0.9).fillCircle(p.x + cos(a - 0.7) * r, p.y + sin(a - 0.7) * r, 2.6);
    }
  }

  // 蚀魂毒沼：毒沼中央翻着紫色的漩纹
  soulBog(w) {
    const g = this.ground, t = this.art.t;
    let i = 0;
    w.pool.forEachActive((f) => {
      const k = min(1, f.life / 0.6, (f.maxLife - f.life) / 0.2);
      if (i++ % 2 || k <= 0) return; // 毒斑很密，隔一个画一个
      for (const q of [0.4, 0.3, 0.2, 0.1]) g.fillStyle(VIOLET, 0.1 * k).fillCircle(f.x, f.y, f.r * q); // 由外到内渐浓，边缘是软的
      for (let j = 0; j < 2; j++) { // 两条向内卷的漩纹
        g.lineStyle(2.4, 0xb860ff, 0.8 * k).beginPath();
        for (let n = 0; n <= 12; n++) {
          const a = t * 2 + f.seed + j * PI + n * 0.24, r = f.r * (0.62 - n * 0.04);
          if (n) g.lineTo(f.x + cos(a) * r, f.y + sin(a) * r); else g.moveTo(f.x + cos(a) * r, f.y + sin(a) * r);
        }
        g.strokePath();
      }
    });
  }
}
