// 设置（设计指导 v2 §16 / ES-SET-01）：特效强度、屏幕震动、伤害数字。存在 Save.data.settings，改了自动写盘。
//   特效强度 fx：high 1 / mid 0.6 / low 0.3 → 所有粒子发射数量按这个倍数缩（小数部分按概率取整，用表现随机，不影响结算）。
//   震动 shake：关掉后所有镜头震动不生效。
//   伤害数字 numbers：关掉后不飘伤害数字（反应名、抵抗 / 弱点提示照常）。
// 生效点只有两处补丁 + 一处判断，新代码不用管：
//   ParticleEmitter.emitParticle（emitParticleAt / explode 都走它）、Camera.shake → installSettingsHooks()（main.js 启动时装一次）；
//   伤害数字 → combat.showNumber 开头判断 Settings.numbers。
// 音效开关仍是 Sound.on（存在 Save.data.sfx，旧字段不动）。
// 以后要按特效强度缩别的东西（闪光透明度、击杀特效层数）：读 Settings.fxMul。
/**
 * @module M07
 * @feature ES-SET-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 三项设置存档、立即生效；特效强度只改粒子数量不改结算；旧存档没有 settings 时按默认（高 / 开 / 开）
 * @depends M08/Save（ES-SAVE-02 迁移补默认值）, core/rng.fxRand
 * @verify tools/test/check-core.mjs（settings）
 * @evidence pending
 * @completed pending
 */
import { Save } from './save.js';
import { fxRand } from '../core/rng.js';

export const FX_LEVELS = [
  { id: 'high', name: '高', mul: 1 },
  { id: 'mid', name: '中', mul: 0.6 },
  { id: 'low', name: '低', mul: 0.3 },
];
export const SETTINGS_DEFAULT = { fx: 'high', shake: true, numbers: true };

function data() {
  const d = Save.data;
  if (!d.settings) d.settings = { ...SETTINGS_DEFAULT };
  return d.settings;
}

export const Settings = {
  get fx() { return FX_LEVELS.find((l) => l.id === data().fx) ? data().fx : 'high'; },
  get fxName() { return FX_LEVELS.find((l) => l.id === this.fx).name; },
  get fxMul() { return FX_LEVELS.find((l) => l.id === this.fx).mul; },
  get shake() { return data().shake !== false; },
  get numbers() { return data().numbers !== false; },

  setFx(id) {
    if (!FX_LEVELS.some((l) => l.id === id)) return;
    data().fx = id;
    Save.markDirty();
  },
  // 高 → 中 → 低 → 高
  cycleFx() {
    const i = FX_LEVELS.findIndex((l) => l.id === this.fx);
    this.setFx(FX_LEVELS[(i + 1) % FX_LEVELS.length].id);
    return this.fx;
  },
  toggle(key) {
    if (key !== 'shake' && key !== 'numbers') return;
    data()[key] = !this[key];
    Save.markDirty();
    return this[key];
  },
};

let installed = false;
export function installSettingsHooks() {
  if (installed || typeof Phaser === 'undefined') return;
  installed = true;
  const Emitter = Phaser.GameObjects.Particles.ParticleEmitter;
  const emit = Emitter.prototype.emitParticle;
  Emitter.prototype.emitParticle = function (count, x, y) {
    const mul = Settings.fxMul;
    if (mul < 1 && count !== undefined) {
      const n = count * mul;
      count = Math.floor(n);
      if (fxRand() < n - count) count++;
      if (count <= 0) return undefined;
    }
    return emit.call(this, count, x, y);
  };
  const Camera = Phaser.Cameras.Scene2D.Camera;
  const shake = Camera.prototype.shake;
  Camera.prototype.shake = function (...args) {
    if (!Settings.shake) return this;
    return shake.apply(this, args);
  };
}
