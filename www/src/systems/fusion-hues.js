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

const { cos, sin, PI, min, hypot, floor } = Math;
const TAU = PI * 2;
const GOLD = 0xffcf4a, GOLD_HI = 0xffeeb0;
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
  }

  draw(w, game) {
    const p = game.player;
    switch (w.id) {
      case 'laser': if (w.fused) this.goldStrands(w); break;
      case 'orbit': if (w.fused === 'water') this.tideRing(w, p); break;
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
    const g = this.art.rim, t = this.art.t;
    for (const b of w.beams) {
      if (!b.inner.visible) continue;
      const { x, y, rotation: a } = b.inner;
      const len = min(900, b.inner.displayWidth), ux = cos(a), uy = sin(a);
      const amp = min(17, 6 + b.outer.scaleY * 5);
      const n = min(this.art.q > 0.5 ? 44 : 22, Math.max(6, floor(len / 11)));
      for (let s = 0; s < 2; s++) {
        for (const [lw, color, alpha] of [[5, GOLD, 0.3], [2, GOLD_HI, 0.95]]) {
          g.lineStyle(lw, color, alpha).beginPath();
          for (let i = 0; i <= n; i++) {
            const d = (len * i) / n, off = amp * min(1, d / 26) * sin(d * 0.052 - t * 13 + s * PI);
            const X = x + ux * d - uy * off, Y = y + uy * d + ux * off;
            if (i) g.lineTo(X, Y); else g.moveTo(X, Y);
          }
          g.strokePath();
        }
      }
      dashes(g, b.hot.x, b.hot.y, 21, 3, 1.2, t * 5, 2.4, GOLD, 0.9);
      g.fillStyle(GOLD, 0.55).fillCircle(x, y, 7);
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
    const g = this.art.rim, f = this.art.floorAdd, t = this.art.t;
    const [c, hi] = w.fused === 'ice' ? [CLAY, CLAY_HI] : w.fused === 'poison' ? [VENOM, 0xe0ff9a] : w.fused === 'void' ? [VIOLET, 0xdcb0ff] : [w.palette.accent, w.palette.core];
    w.spikes.forEachActive((s) => {
      if (s.t < 0) return;
      const k = s.alpha, h = s.displayHeight * 0.8;
      f.fillStyle(c, 0.3 * k).fillEllipse(s.x, s.y, 34, 15);
      g.lineStyle(2.2, c, 0.95 * k).lineBetween(s.x - 7, s.y - 1, s.x, s.y - h).lineBetween(s.x + 7, s.y - 1, s.x, s.y - h);
      g.lineStyle(1.2, hi, 0.9 * k).lineBetween(s.x, s.y - h * 0.35, s.x, s.y - h);
    });
    if (w.fused === 'ice') { // 冻土的冰阵常驻：阵边转一圈土黄断弧
      const r = w.mod('frostAura', 135) * p.stats.areaMul;
      dashes(f, p.x, p.y, r + 4, 8, 0.36, t * 0.35, 4, CLAY, 0.6);
      dashes(f, p.x, p.y, r - 12, 8, 0.18, -t * 0.5, 2, CLAY_HI, 0.7);
    }
  }

  // 泥石流：泥浪前沿翻起的蓝色水线
  crest(w) {
    const g = this.art.rim;
    w.waves.forEachActive((v) => {
      const B = v.blobs, k = min(1, B[0].mud.alpha / 0.9);
      for (const [push, lw, color, alpha] of [[15, 9, SEA, 0.5], [20, 2.6, SEA_HI, 0.95]]) {
        g.lineStyle(lw, color, alpha * k).beginPath();
        B.forEach((b, i) => {
          const dx = b.mud.x - v.ox, dy = b.mud.y - v.oy, d = hypot(dx, dy) || 1;
          const X = b.mud.x + (dx / d) * push, Y = b.mud.y + (dy / d) * push;
          if (i) g.lineTo(X, Y); else g.moveTo(X, Y);
        });
        g.strokePath();
      }
    });
  }

  // 沙尘暴：沙墙里穿过的绿色风线
  gusts(w) {
    const g = this.art.rim, t = this.art.t, step = this.art.q > 0.5 ? 1 : 2;
    w.walls.forEachActive((v) => {
      for (let i = 0; i < v.segs.length; i += step) {
        const s = v.segs[i].lit, f = (t * 1.5 + i * 0.37) % 1, k = min(1, s.alpha * 2.2) * sin(PI * f);
        if (k <= 0.02) continue;
        const o = -46 + f * 92, x = s.x + v.ux * o, y = s.y + v.uy * o, bend = i % 2 ? 9 : -9;
        g.lineStyle(3, LEAF, 0.75 * k).beginPath().moveTo(x - v.ux * 30, y - v.uy * 30)
          .lineTo(x - v.uy * bend, y + v.ux * bend).lineTo(x + v.ux * 30, y + v.uy * 30).strokePath();
        g.lineStyle(1.2, LEAF_HI, 0.8 * k).lineBetween(x, y, x + v.ux * 30, y + v.uy * 30);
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
    const g = this.art.floorAdd;
    for (const m of w.meteors) {
      if (!m.warn.visible) continue;
      const k = m.warn.alpha;
      g.lineStyle(3, CLAY, 0.75 * k).strokeCircle(m.x, m.y, m.r * 0.8);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + m.x, b = a + 0.22;
        g.lineStyle(2.4, CLAY_HI, 0.7 * k).beginPath().moveTo(m.x + cos(a) * m.r * 0.25, m.y + sin(a) * m.r * 0.25)
          .lineTo(m.x + cos(b) * m.r * 0.5, m.y + sin(b) * m.r * 0.5).lineTo(m.x + cos(a) * m.r * 0.78, m.y + sin(a) * m.r * 0.78).strokePath();
      }
    }
  }
}
