// 事件物件的原画版（T-093 / T-094）：主体用 Codex 原画（tools/art/event_objects.py 裁好的运行图），动态和范围纹沿用程序版。
// 程序版（altar.js / chest.js）保留：图没加载到时回退，tools/event-art 里也能切换对照。
import { poly, clamp01, rangeRing } from './common.js';
import { AltarView } from './altar.js';
import { CursedChestView } from './chest.js';
import { Settings } from '../settings.js';

const KEYS = ['altar-base', 'altar-crystal', 'chest-lid', 'chest-body', 'chest-lock'];
export const EVENT_ART = { painted: true }; // 只给 tools/event-art 切换用

export function loadEventArt(scene) {
  for (const k of KEYS) scene.load.image('event-' + k, `assets/event/${k}.png`);
}

const ADD = () => Phaser.BlendModes.ADD;
const img = (gs, key, w) => { const o = gs.add.image(0, 0, 'event-' + key); return o.setScale(w / (o.width - 4)); }; // 图四周各留了 2 像素
const near01 = (d, r) => clamp01((250 - d) / (250 - r));

// 台面中心 = 事件坐标；晶簇底尖悬在台面上方
class PaintedAltar {
  constructor(gs, x, y, r, name) {
    this.r = r;
    this.t = 0;
    this.g = gs.add.graphics();
    this.base = img(gs, 'altar-base', 100).setOrigin(0.5, 0.19);
    this.glow = gs.add.image(0, -44, 'glow').setTint(0x8fe6ff).setBlendMode(ADD());
    this.beam = gs.add.graphics();
    this.crystal = img(gs, 'altar-crystal', 61).setOrigin(0.5, 1);
    this.lit = img(gs, 'altar-crystal', 61).setOrigin(0.5, 1).setBlendMode(ADD());
    this.box = gs.add.container(x, y, [this.g, this.base, this.glow, this.beam, this.crystal, this.lit, name]);
    this.update(0, 999);
  }

  update(dt, d) {
    this.t += dt;
    const t = this.t, near = near01(d, this.r), y = -9 + Math.sin(t * 1.8) * 3 - near * 5;
    this.g.clear();
    rangeRing(this.g, this.r, t, near, 0x3f9fd8, 0xf4fdff);
    this.g.fillStyle(0x02040c, 0.5).fillEllipse(0, 34, 112, 24);
    this.beam.clear();
    poly(this.beam, [[-20, 0], [20, 0], [8, y - 14], [-8, y - 14]], 0x8fe6ff, 0.1 + 0.16 * near);
    this.crystal.setY(y);
    // 靠近时从底尖往上依次点亮；只加一点亮度，不盖住切面
    const W = this.lit.width, H = this.lit.height, up = clamp01(near * 1.3);
    this.lit.setY(y).setCrop(0, H * (1 - up), W, H * up).setAlpha(0.32);
    this.glow.setY(y - 36).setScale(1.05 + 0.2 * near).setAlpha((Settings.fxMul > 0.5 ? 0.26 : 0.14) + 0.14 * near);
  }
}

// 箱底中心在事件坐标下方 30；箱盖叠在箱体口沿上，锁扣在链条交点
class PaintedChest {
  constructor(gs, x, y, r, name) {
    this.r = r;
    this.t = 0;
    this.g = gs.add.graphics();
    this.glow = gs.add.image(0, -16, 'glow').setTint(0xff4fae).setBlendMode(ADD());
    this.body = img(gs, 'chest-body', 93).setOrigin(0.5, 1).setY(30);
    this.leak = gs.add.image(0, -15, 'glow').setTint(0xff4fd0).setBlendMode(ADD());
    this.lid = img(gs, 'chest-lid', 96).setOrigin(0.5, 1);
    this.lock = img(gs, 'chest-lock', 32).setY(7);
    this.box = gs.add.container(x, y, [this.g, this.glow, this.body, this.leak, this.lid, this.lock, name]);
    this.update(0, 999);
  }

  update(dt, d) {
    this.t += dt;
    const t = this.t, near = near01(d, this.r);
    const leak = clamp01(0.5 + 0.25 * Math.sin(t * 2.1) + 0.1 * Math.sin(t * 5.3) + 0.3 * near);
    const shake = near > 0.35 ? near : 0;
    this.g.clear();
    rangeRing(this.g, this.r, t, near, 0xb0347e, 0xffd3ec);
    this.g.fillStyle(0x02040c, 0.55).fillEllipse(0, 28, 112, 24);
    this.lid.setY(-11 - 6 * near - leak).setAngle(2.5 * near + shake * Math.sin(t * 38) * 0.7);
    this.lock.setPosition(shake * Math.sin(t * 46) * 2, 7).setAngle(shake * Math.sin(t * 41) * 9);
    this.leak.setDisplaySize(96, 20 + 12 * near).setAlpha(0.45 * leak);
    this.glow.setScale(1.05 + 0.2 * near).setAlpha((Settings.fxMul > 0.5 ? 0.24 : 0.12) * leak + 0.12 * near);
  }
}

const DRAWN = { altar: AltarView, cursed: CursedChestView };
const PAINTED = { altar: PaintedAltar, cursed: PaintedChest };

// 这个事件用哪种画面；没有的返回 null（用原来的占位圈）。触发动画两版共用
export function eventView(gs, kind) {
  const ok = EVENT_ART.painted && KEYS.every((k) => gs.textures.exists('event-' + k));
  return (ok && PAINTED[kind]) || DRAWN[kind] || null;
}
export const eventTrigger = (kind) => (DRAWN[kind] ? DRAWN[kind].trigger : null);
