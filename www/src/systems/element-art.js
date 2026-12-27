/**
 * @module M06
 * @feature ES-VFX-09.a
 * @owner Codex
 * @status REVIEW
 * @contract 只读基础技能现有位置、存活状态和等级。装饰不产生碰撞、不取随机数、不参与存档。
 * @depends GameScene、DEPTH、Settings.fxMul、武器显示对象及其对象池
 * @verify tools/test/check-claims.mjs，Chrome 九元素单独预览和高低特效对照
 * @evidence docs/art/element-vfx.md 第一节，本地实机截图
 * @completed pending
 */
import { DEPTH, UNDER_FOES } from '../config/game.js';
import { Settings } from './settings.js';
import { FxPorts } from './fx-ports.js';
import { FusionHues } from './fusion-hues.js';
import { FlameStreams } from './flame-stream.js';

const { cos, sin, PI, min, max } = Math;
const TAU = PI * 2;
const WHITE = 0xffffff;

function line(g, x, y, X, Y, w, color, alpha) {
  g.lineStyle(w, color, alpha).lineBetween(x, y, X, Y);
}

function arc(g, x, y, r, a, b, w, color, alpha) {
  g.lineStyle(w, color, alpha).beginPath().arc(x, y, r, a, b).strokePath();
}

function star(g, x, y, size, color, alpha, a = 0) {
  g.fillStyle(color, alpha);
  for (let i = 0; i < 4; i++, a += PI / 2) {
    const u = cos(a) * size, v = sin(a) * size;
    g.fillTriangle(x + u, y + v, x - v * .105, y + u * .105, x + v * .105, y - u * .105);
  }
}

const GALE_WIND = { band: 0x7bffdf, leaf: 0x80ff9a, tip: 0xd5ff96 };
// 融合火焰的内焰颜色（外焰仍是火色）
const SOUL = { void: 0xb04dff, ice: 0x8fdcff, poison: 0xa6ee2c };
const FIRE_WIND = { band: 0xff9a3d, leaf: 0xff6a2a, tip: 0xffe08a };

/**
 * @module M06
 * @feature ES-VFX-09.b
 * @owner Codex
 * @status REVIEW
 * @contract 仅纯冰、火、毒启用二版纹理。按层复用精灵，切换融合、死亡和低档特效时回收显示。
 * @depends BootScene 的 fx 纹理、Settings、各技能实时位置
 * @verify tools/test/check-claims.mjs，单元素循环、混合切换与主线结算对照
 * @evidence tools/art/element-textures.mjs，Chrome 预览
 * @completed pending
 */
import { TrioArt, fusedFire } from './trio-art.js';
export class ElementArt {
  constructor(scene) {
    this.trio = new TrioArt(scene);
    // 全局复用三个绘图层，跟随场景销毁。地面层不覆盖人物及敌人。
    this.floor = scene.add.graphics().setDepth(DEPTH.shadow + .5);
    // ES-VFX-23 · Codex · 后侧盘与光晕必须被黑芯遮住。
    // 负责人 12-24：黑洞外圈、旋风后半圈盖住了底下的怪 → 这一层挪到怪的下面（黑芯仍在最上面，照样遮住它）
    this.rear = scene.add.graphics().setDepth(UNDER_FOES).setBlendMode(Phaser.BlendModes.ADD);
    this.body = scene.add.graphics().setDepth(DEPTH.projectile + 1.5);
    this.rim = scene.add.graphics().setDepth(DEPTH.projectile + 2).setBlendMode(Phaser.BlendModes.ADD);
    this.floorAdd = scene.add.graphics().setDepth(DEPTH.shadow + .55).setBlendMode(Phaser.BlendModes.ADD); // Claude：试映移植的地面 ADD 层（冰阵）
    this.scene = scene;
    this.layers = new Map();
    this.patches = [];
    this.hues = new FusionHues(this); // 融合技能补第二种颜色（ES-VFX-27）
    this.ports = new FxPorts(this); // Claude：Codex 试映特效移植（systems/fx-ports.js）
    this.flames = new FlameStreams(scene); // 会弯、转向时留余火的火流（负责人 12-23，systems/flame-stream.js）
  }

  // 每种纹理只创建可见峰值所需的显示对象。分层固定，避免逐帧触发深度排序。
  // layer：同一贴图要放在不同深度时用不同的层名（fx-pen 的光晕按深度分层）
  image(key, x, y, depth, additive = false, layerName = key) {
    let layer = this.layers.get(layerName);
    if (!layer) {
      layer = { sprites: [], used: 0 };
      this.layers.set(layerName, layer);
    }
    const i = layer.used++;
    if (!layer.sprites[i]) {
      const sprite = this.scene.add.image(x, y, key).setDepth(depth);
      if (additive) sprite.setBlendMode(Phaser.BlendModes.ADD);
      layer.sprites.push(sprite);
    }
    return layer.sprites[i].setVisible(true).setPosition(x, y);
  }

  update(game) {
    this.floor.clear();
    this.rear.clear();
    this.body.clear();
    this.rim.clear();
    this.floorAdd.clear();
    this.hues.clear();
    const p = game.player;
    for (const layer of this.layers.values()) layer.used = 0;
    this.t = game.run.time;
    const winds = [], rocks = [], snow = [], acid = [], beams = [];
    let abyss, jet, marsh;
    const storms = [];
    this.spot = this.spot || [];
    this.q = Settings.fxMul;
    this.flames.begin(this.t, this.q);
    if (game.combat) this.hues.edgeArcs(game.combat);
    for (const w of game.weapons.live()) {
      if (p.alive && w.gale) w.gale.pool.forEachActive(s => this.wind(s)); // 风融合保留的纯旋风：普通旋风的画法
      // Claude 12-15：暗冰「极寒奇点」、水毒「蚀潮」按首批融合试映绘制（systems/fx-ports.js）
      if (p.alive && w.fusion && w.mod('frostHole', false)) { this.ports.darkIce(w, game); continue; }
      if (p.alive && w.fusion && w.mod('tide', false)) { this.ports.tide(w); continue; }
      // 火焰旋风（负责人 12-23）：和普通旋风同一套螺带画法，换成火色；地火照旧。旋风融合不叠绿线（负责人 12-24：绿色和很多颜色混在一起不好看）
      if (p.alive && w.fusion && w.id === 'tornado' && w.mod('trailFire', 0)) { w.pool.forEachActive(s => this.wind(s, FIRE_WIND)); continue; }
      if (p.alive && w.id === 'nova' && w.fused === 'void') {
        abyss = w;
        w.pool.forEachActive(v => v.setAlpha(0));
        if (w.ebbG) w.ebbG.setVisible(false);
        continue;
      }
      if (p.alive && w.id === 'trail' && w.fused === 'void') {
        marsh = w;
        w.pool.forEachActive(f => { f.alpha = f.base.alpha = f.core.alpha = 0; });
        continue;
      }
      const duo = w.triad ? null : w.fused; // 三元素终极技是从双元素升上去的，不套双元素的新画面（T-131）
      if (p.alive && w.id === 'tornado' && (duo === 'void' || duo === 'thunder')) {
        w.pool.forEachActive(s => {
          s.body.alpha *= .16; s.body2.alpha *= .16;
          s.base.setTint(w.fused === 'void' ? 0xa34aff : 0x999aff);
          storms.push(s);
        });
        continue;
      }
      if (p.alive && (w.fused === 'ice' || w.fused === 'void') && w.id === 'flame') {
        jet = w;
        this.jet(w, p, w.angle, 0);
        continue;
      }
      if (p.alive && w.fused && w.id === 'flame') {
        this.jet(w, p, w.angle, 0, SOUL[w.fused]);
        if (w.mod('twinCone', false)) this.jet(w, p, w.angle + PI, 11, SOUL[w.fused]);
        continue;
      }
      if (p.alive && w.id === 'guard' && w.fused === 'poison') {
        w.spikes.forEachActive(s => { s.alpha = 0; acid.push(s); });
        continue;
      }
      if (p.alive && w.id === 'laser' && w.fused === 'wind') {
        for (const b of w.beams) if (b.outer.visible) {
          b.bloom.alpha = Math.min(.21, b.bloom.alpha);
          b.outer.alpha = .82;
          beams.push(b);
        }
      }
      if (p.alive && w.id === 'tornado' && duo === 'ice') {
        w.pool.forEachActive(s => {
          s.body.alpha *= .28; s.body2.alpha *= .28;
          snow.push(s);
        });
      }
      if (p.alive && w.id === 'guard' && w.fused === 'void') {
        w.spikes.forEachActive(s => { s.alpha = 0; rocks.push(s); });
        continue;
      }
      if (p.alive && w.id === 'tornado' && w.fused === 'poison') {
        w.pool.forEachActive(s => {
          s.body.alpha *= .36; s.body2.alpha *= .36;
          winds.push(s);
        });
      }
      if (p.alive && w.fusion) this.hues.draw(w, game);
      if (!p.alive || w.fused || w.fusion) continue; // 融合保留独立演出，不用基础色盖掉配色。
      this.detail = this.q > .8 && w.level >= 3;
      switch (w.id) {
        case 'laser': this.sun(w); break;
        case 'flame':
          this.jet(w, p, w.angle, 0);
          if (w.mod('twinCone', false)) this.jet(w, p, w.angle + PI, 11);
          break;
        // Claude 12-15：冰 / 水 / 暗换成试映第六版和首批融合试映的画法（systems/fx-ports.js）；原 ice / wave / eclipse 保留不调用
        case 'orbit': this.ports.ice(w, p); break;
        case 'nova': this.ports.water(w, game); break;
        case 'voidorb': this.ports.dark(w); break;
        case 'tornado': w.pool.forEachActive(s => this.wind(s)); this.ports.windSpec(w); this.ports.side(w); break;
        case 'guard': this.earth(w); this.ports.earthSpec(w, p); break;
        case 'trail': this.poison(w); this.ports.poisonSpec(w, game); break;
      }
    }
    this.trio.draw(winds, this.q, rocks, abyss, jet, snow, acid, beams, storms, marsh);
    this.flames.end();
    if (p.alive && game.actives?.galeT > 0) this.ports.gale(game.actives, p);
    if (p.alive && game.storm) game.storm.draw(this.ports); // 元素风暴（ES-STORM-01）
    if (p.alive && game.actives?.fx) game.actives.draw(this.ports); // 主角按钮（ES-MAIN-01）
    for (const { sprites, used } of this.layers.values()) {
      for (let i = used; i < sprites.length && sprites[i].visible; i++) sprites[i].setVisible(false);
    }
  }

  jet(w, p, a, offset, soul = 0) {
    const u = cos(a), v = sin(a);
    const x = p.x + 14 * u, y = p.y - 8 + 14 * v;
    const length = w.length;
    const frame = (Math.floor(w.time * 32) + offset) % 24;
    // 火流以喷口为原点，沿瞄准方向展开，残火落在扇区内部。转向时会弯、会留余火（systems/flame-stream.js）
    const wide = length * 2 * sin(w.half), flow = this.flames.able ? this.flames.of(w, offset ? 1 : 0) : null;
    const special = !w.previewLegacy && (w.fused === 'ice' || w.fused === 'void');
    const sheet = special ? fusedFire(this.scene.textures, w.fused === 'ice') : 'fire-stream';
    if (flow) {
      flow.flow(x, y, a, length, wide, soul);
      flow.lay(sheet, frame, DEPTH.shadow + .8);
    } else {
      this.image(sheet, x, y, DEPTH.shadow + .8)
        .setFrame(frame).setOrigin(0, .5).setRotation(a).setDisplaySize(length, wide);
    }
    // 根部一团暖光，把喷口和地面接起来
    this.image('glow', x + 16 * u, y + 16 * v, DEPTH.shadow + .75, true, 'fire-root').setTint(special ? (w.fused === 'ice' ? 0x49cbff : 0xab40ff) : 0xff7a26).setAlpha(.5).setScale(.62);
    if (soul) {
      const key = this.flames.grey('fire-stream', 'soul-stream'), f = (frame + 9) % 24;
      if (flow) flow.lay(key, f, DEPTH.shadow + .85, .74, .625, .92, soul);
      else {
        this.image(key, x, y, DEPTH.shadow + .85, false, key)
          .setFrame(f).setOrigin(0, .5).setRotation(a).setTint(soul).setAlpha(.92).setDisplaySize(length * .74, wide * .625);
      }
    }
    if (this.q < .5) return;
    const n = this.detail ? 22 : 10;
    for (let i = 0; i < n; i++) {
      const f = (w.time * (1.63 + i % 4 * .24) + i * .618) % 1;
      const s = w.half * (.91 * sin(i * 9.1 + offset) + .08 * sin(i + w.time * 6)), k = .37 + f * .63, r = length * k;
      const [X, Y, d] = flow ? flow.at(k * cos(s), r * sin(s), this.spot) : [x + r * cos(a + s), y + r * sin(a + s), a];
      const b = d + s;
      const heat = sin(PI * f);
      line(this.rim, X, Y, X + 9 * cos(b), Y + 9 * sin(b), 1.4 + heat, soul && i % 2 ? soul : 0xff9625, heat * .88);
    }
  }

  sun(w) {
    const g = this.rim, t = this.t;
    for (const b of w.beams) {
      if (!b.inner.visible || !b.target) continue;
      const {x, y, rotation: a} = b.inner;
      const X = b.hot.x, Y = b.hot.y;
      const len = Math.hypot(X - x, Y - y);
      const focus = w.stats.ramp ? min(1, (b.focusT || 0) * w.def.rampRate * w.mod('rampRateMul', 1) /
        max(1, w.def.rampMax * w.mod('rampMaxMul', 1) - 1)) : 0;
      star(g, X, Y, 39 + focus * 15 + sin(15 * t) * 4, 0xffdc78, .94, .14);
      if (len < 53 || this.q < .5) continue;
      const d = min(55, len * .48);
      const lx = x + d * cos(a), ly = y + d * sin(a);
      g.lineStyle(2.4, 0xffc255, .95).strokeCircle(lx, ly, 18);
      g.lineStyle(1.4, 0xffed9c, .85).strokeCircle(lx, ly, 22);
      for (let j = 0; j < 4; j++) {
        const u = t * 1.7 + j * PI / 2;
        const r = 32 - focus * 8;
        star(g, lx + r * cos(u), ly + r * sin(u), 9, 0xffcc58, 1, u);
        if (this.detail) {
          const f = (t * 1.9 + j / 4) % 1;
          g.fillStyle(0xffd468, .95).fillCircle(lx + (X-lx)*f - 7*sin(a), ly + (Y-ly)*f + 7*cos(a), 2);
        }
      }
    }
  }

  eclipse(s) {
    const {x, y} = s, g = this.rim, t = this.t;
    const r = s.flying ? 17 : s.halo.displayWidth / 2.6;
    const disk = (cx, cy, a, b, color, width, alpha) => {
      g.lineStyle(width, color, alpha).beginPath();
      for (let i = 0; i <= 26; i++) {
        const u = a + (b - a) * i / 26;
        const X = cx + r * (.9 * cos(u) + .11 * sin(u));
        const Y = cy + r * (-.38 * cos(u) + .26 * sin(u));
        if (!i) g.moveTo(X, Y); else g.lineTo(X, Y);
      }
      g.strokePath();
    };
    const fade = s.flying ? .9 : min(1, s.life * 4);
    if (!s.flying) {
      this.body.fillStyle(0x0c0316,.96*fade).fillCircle(x,y,r*.355);
      this.body.lineStyle(2.5,0xff60c7,fade).strokeCircle(x,y,r*.355);
    }
    disk(x, y, -.4, PI + .35, 0xfc429d, r * .16, .5 * fade);
    disk(x, y, -.4, PI + .35, 0xff939b, max(2,r * .05), fade);
    if (s.flying || this.q < .5) return;
    disk(x, y, PI+.35, TAU-.4, 0xca72ff, 2.5, .48 * fade);
    const n = this.detail ? 16 : 7;
    for (let i = 0; i < n; i++) {
      const f = (t * .67 + i * .618) % 1, a = i * 2.4 - 4 * f * f;
      const d = r * (1 - .65 * f);
      const X = x + d * cos(a), Y = y + d * sin(a);
      star(g, X, Y, 2 + i % 5, 0xe680ff, sin(PI*f)*fade, a);
    }
  }

  wave(s) {
    const r = s.scaleX * 118;
    if (s.cone || r < 18) return;
    const g = this.rim, k = s.alpha, t = this.t;
    const n = this.q > .8 ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n + t * .29 + sin(s.maxR + r * .012) * .23;
      arc(g, s.x, s.y, r, a, a + 4.8/n, 3.5, 0x61e9ff, k * .92);
      arc(g, s.x, s.y, r - 7, a + .1, a + 3.1/n, 7, 0x13bbbb, k * .54);
      if (this.q < .5) continue;
      // 浪尖从波前翻折，成组泡沫留在后面。
      const X = s.x + r*cos(a), Y = s.y + r*sin(a);
      const h = min(15, r*.13) * (.68 + .3*sin(t*14+i));
      const u = cos(a)*h, v = sin(a)*h;
      g.fillStyle(0x9effff,k*.82).fillTriangle(X-v*2,Y+u*2,X-u,Y-v,X+u+v,Y+v-u);
      line(g,X+u+v,Y+v-u,X+.6*u+2*v,Y+.6*v-2*u,2.5,0xbfffff,k);
      for (let j = 0; j < (this.detail ? 6 : 3); j++) {
        const u = a + .035 * j;
        const h = sin(i * 8 + j * 2 + t * 13);
        const d = r + (j % 2 ? 8 : -4) * (1 + .65*h);
        g.fillStyle(0xbafaff, k*.88).fillCircle(s.x + d*cos(u), s.y + d*sin(u), 2.6 + h);
      }
    }
  }

  ice(w, p) {
    const r = w.stats.orbit * w.area * w.mod('orbitMul', 1);
    const flash = w.novaImg?.visible ? w.novaImg.alpha : 0;
    const t = this.t, x = p.x, y = p.y;
    const span = r * (1.96 + .09 * flash);
    const opacity = .51 + .052 * w.level + .05 * sin(t * 3);
    this.image('frost-lace', x, y, DEPTH.shadow + .6, true)
      .setDisplaySize(span, span).setRotation(t * .16)
      .setAlpha(min(1, opacity + flash * .32) * (this.q < .5 ? .6 : 1));
    if (this.q >= .5 && w.level >= 3) {
      this.image('frost-script', x, y, DEPTH.shadow + .7, true)
        .setDisplaySize(span, span).setRotation(-t * .21).setAlpha(.83 + flash * .15);
    }
    for (const shard of w.shards) {
      if (!shard.visible) continue;
      const a = Math.atan2(shard.y - y, shard.x - x);
      for (let j = 0; j < (this.detail ? 4 : 1); j++) {
        const b = a - .13 * j;
        arc(this.rim, x, y, r, b - .13, b, 3.2 - j * .6, 0x54baff, .68 - .15 * j);
      }
      if (this.q < .5) continue;
      const f = (t * 1.8 + a / TAU + 1) % 1;
      const d = r * (1 + .10 * sin(a * 7));
      star(this.rim, x + d * cos(a - f * .65), y + d * sin(a - f * .65),
        3 + 4 * sin(PI * f), 0xc2faff, sin(PI * f), t);
    }
  }

  // 风线绕一圈：后半圈画在怪的下面（rear），前半圈细一些、淡一些画在怪的上面，怪看着在风里而不是被盖住（负责人 12-24）。
  // s.dim：旋风多的时候整体调淡（Tornado.crowdDim）
  wind(s, c = GALE_WIND) {
    const t = this.t;
    const r = s.body.scaleY * 55, h = r * 2.18;
    const k = min(1,(s.maxLife-s.life)*4,s.life/.35) * (s.dim ?? 1);
    const count = this.q > .5 ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const f = (t * .83 + i/count) % 1, d = r * (.18 + f*.82);
      const x = s.body.x + r * .12*sin(t*5+f*6), y = s.body.y - f*h;
      const a = t*8 + i*2.4, alpha = sin(PI*f)*k;
      let g = null;
      for (let j=0;j<=19;j++) {
        const u = a+j*.23, side = sin(u) > 0 ? this.rim : this.rear;
        const X=x+d*cos(u),Y=y+d*(.21*sin(u)-.34*cos(u)) - j*.8;
        if (side === g) { g.lineTo(X,Y); continue; }
        if (g) g.lineTo(X,Y).strokePath();
        g = side;
        g.lineStyle(g === this.rim ? 3 : 4.5,c.band,g === this.rim ? alpha*.6 : alpha).beginPath().moveTo(X,Y);
      }
      g.strokePath();
      if (this.q > .5) {
        const X=x+d*cos(a),Y=y+d*(.21*sin(a)-.34*cos(a));
        const u=cos(a+1)*10,v=sin(a+1)*10;
        g = sin(a) > 0 ? this.rim : this.rear;
        g.fillStyle(c.leaf,alpha).fillTriangle(X-u,Y-v,X+u,Y+v,X-v*.44,Y+u*.44);
        g.fillStyle(c.tip,alpha).fillTriangle(X-u,Y-v,X+u,Y+v,X+v*.28,Y-u*.28);
      }
    }
  }

  earth(w) {
    for (const s of w.stones) if (s.visible) {
      line(this.rim,s.x-7,s.y+3,s.x+2,s.y-6,2.4,0xffb646,.88);
      line(this.rim,s.x+2,s.y-6,s.x+7,s.y-4,1.6,0xffdd8c,.85);
    }
    const half = 12 * w.def.spikeScale; // 刺底半宽，跟着岩刺大小走
    w.spikes.forEachActive(s => {
      if (s.t < 0) return;
      const x = s.x, y = s.y, k = s.alpha;
      const h = s.displayHeight*.83, lean = (s.flipX ? -1 : 1)*h*.21;
      this.body.fillStyle(0x723c23,k).fillTriangle(x-half,y,x+lean,y-h,x+1,y-3);
      this.body.fillStyle(0xd88738,k).fillTriangle(x+half,y,x+lean,y-h,x+1,y-3);
      line(this.rim,x+lean,y-h,x+1,y-3,1.7,0xffcd65,k);
      if (this.q > .5) {
        line(this.floor,x-16,y+3,x,y-1,2.6,0xffa833,k);
        line(this.floor,x-16,y+3,x-23,y-5,1.5,0xff7831,k);
        const f = s.t/.5, dx = (s.flipX ? -1 : 1)*(10+f*22);
        const Y = y-4*f*(1-f)*(20+s.base*21);
        this.body.fillStyle(0xdf8b37,k).fillTriangle(x+dx-4,Y,x+dx+1,Y-6,x+dx+5,Y+4);
        line(this.rim,x+dx-4,Y,x+dx+1,Y-6,1.7,0xffe195,k);
      }
    });
  }

  poison(w) {
    // 每团独立变形、收缩。没有连线，改变走向和原地折返也不会出现矩形接缝。
    const t = this.t, ground = DEPTH.shadow + .5;
    const patches = this.patches;
    patches.length = 0;
    w.pool.forEachActive(s => patches.push(s));
    patches.sort((a, b) => a.life - b.life);
    for (let i = 0; i < patches.length; i++) {
      const s = patches[i], next = patches[i + 1];
      const age = s.maxLife - s.life;
      const k = min(1, s.life / .8, age / .16);
      const a = s.seed * 17, u = cos(a), v = sin(a);
      const r = s.r * (.86 + .16 * sin(a * 5) + .06 * sin(t * 3 + a)) * (.55 + .45 * k);
      const x = s.x + u * r * .23, y = s.y + v * r * .23;
      // 两团重叠处留一抹顺着流向的浓液，宽度随涡流变化，不描边。
      if (next && this.q >= .5) {
        const dx = next.x - s.x, dy = next.y - s.y, d = Math.hypot(dx, dy);
        if (d > 2 && d < (s.r + next.r) * .8) {
          this.image('venom-splash', s.x + dx * .5, s.y + dy * .5, ground)
            .setFrame(Math.floor(s.seed * 34) % 8).setRotation(Math.atan2(dy, dx) + .16 * u)
            .setDisplaySize(d * 3.1, r * (.83 + .27 * v))
            .setAlpha(.68 * k * min(1, (next.maxLife - next.life) / .16));
        }
      }
      this.image('venom-splash', x, y, ground)
        .setFrame(Math.floor(s.seed * 23) % 8).setRotation(a + .09 * sin(age * 3))
        .setDisplaySize(r * 2.1, r * (1.45 + .32 * v)).setAlpha(.86 * k);
      if (this.q < .5) continue;
      // 冒泡与薄雾有独立相位。气泡在顶端破裂，雾沿漂移方向散开。
      const f = (age * (.86 + .27 * u) + s.seed) % 1;
      const X = x + r * .34 * v + 4 * sin(f * 5), Y = y - f * 26;
      const size = (.43 + .26 * u) * r * (.42 + .65 * f);
      if (this.detail && v > -.34) {
        this.image('venom-mist', x + u * f * 17, y - 12 - 38 * f, ground + .1)
          .setDisplaySize(r * 1.8, r * (1.3 + f)).setRotation(a + f)
          .setAlpha(.51 * k * sin(PI * f));
      }
      this.image('venom-pearl', X, Y, ground + .2)
        .setDisplaySize(size, size).setAlpha(k * min(1, (1 - f) * 7));
      if (f > .86 && this.detail) {
        const d = (f - .86) * 75;
        for (let i = 0; i < 3; i++) {
          const b = a + i * TAU / 3;
          this.floor.fillStyle(0xe1ff46, k).fillCircle(X + d*cos(b), Y + d*sin(b), 1.6);
        }
      }
    }
    patches.length = 0;
  }
}
