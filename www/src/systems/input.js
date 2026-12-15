// 输入：浮动虚拟摇杆（手指按下的位置出现摇杆）+ 键盘 WASD/方向键（电脑调试用）。
// getDirection() 返回 {x, y}，长度 0~1（摇杆推得越远越快）。
import { JOYSTICK, DEPTH } from '../config/game.js';

export class InputController {
  constructor(scene) {
    this.scene = scene;
    this.dir = { x: 0, y: 0 };
    this.pointerId = null;
    this.originX = 0;
    this.originY = 0;
    this.stickX = 0; // 摇杆偏移，已限制在半径内
    this.stickY = 0;

    // T-024B：v4 摇杆皮（外 164、内 64，低对比蓝灰半透明）；只换外观，起点 / 死区 / 速度照旧。没加载到皮就用原来的圆
    const skin = scene.textures.exists('hud4-stick-base') && scene.textures.exists('hud4-stick-cap');
    this.base = (skin ? scene.add.image(0, 0, 'hud4-stick-base').setDisplaySize(164, 164)
      : scene.add.circle(0, 0, JOYSTICK.radius, 0xffffff, 0.08).setStrokeStyle(3, 0xffffff, 0.25))
      .setScrollFactor(0).setDepth(DEPTH.joystick).setVisible(false);
    this.knob = (skin ? scene.add.image(0, 0, 'hud4-stick-cap').setDisplaySize(64, 64)
      : scene.add.circle(0, 0, JOYSTICK.knobRadius, 0xffffff, 0.35))
      .setScrollFactor(0).setDepth(DEPTH.joystick + 1).setVisible(false);

    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    scene.input.on('gameout', () => this.reset());

    this.keys = scene.input.keyboard
      ? scene.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT')
      : null;
  }

  onDown(pointer) {
    if (this.pointerId !== null) return;
    if (this.blocker && this.blocker(pointer.x, pointer.y)) return; // 点在 HUD 按钮上（清场等）
    this.pointerId = pointer.id;
    this.originX = pointer.x;
    this.originY = pointer.y;
    this.stickX = 0;
    this.stickY = 0;
    this.base.setPosition(pointer.x, pointer.y).setVisible(true);
    this.knob.setPosition(pointer.x, pointer.y).setVisible(true);
  }

  onMove(pointer) {
    if (pointer.id !== this.pointerId) return;
    let dx = pointer.x - this.originX;
    let dy = pointer.y - this.originY;
    const len = Math.hypot(dx, dy);
    const max = JOYSTICK.radius;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    this.stickX = dx;
    this.stickY = dy;
    this.knob.setPosition(this.originX + dx, this.originY + dy);
  }

  onUp(pointer) {
    if (pointer.id !== this.pointerId) return;
    this.reset();
  }

  // 场景暂停/恢复后调用，防止手指已经松开但摇杆还卡着
  reset() {
    this.pointerId = null;
    this.stickX = 0;
    this.stickY = 0;
    this.base.setVisible(false);
    this.knob.setVisible(false);
  }

  getDirection() {
    const d = this.dir;
    d.x = 0;
    d.y = 0;

    const k = this.keys;
    if (k) {
      if (k.A.isDown || k.LEFT.isDown) d.x -= 1;
      if (k.D.isDown || k.RIGHT.isDown) d.x += 1;
      if (k.W.isDown || k.UP.isDown) d.y -= 1;
      if (k.S.isDown || k.DOWN.isDown) d.y += 1;
      if (d.x !== 0 || d.y !== 0) {
        const len = Math.hypot(d.x, d.y);
        d.x /= len;
        d.y /= len;
        return d;
      }
    }

    // 松开事件可能被上层 HUD 按钮吃掉（手指拖到清场 / 暂停上松开）：每帧确认这根手指还按着，没按着就复位
    if (this.pointerId !== null) {
      const ptr = this.scene.input.manager.pointers.find((q) => q.id === this.pointerId);
      if (!ptr || !ptr.isDown) this.reset();
    }
    if (this.pointerId !== null) {
      const len = Math.hypot(this.stickX, this.stickY);
      if (len > JOYSTICK.deadZone) {
        // 推到半径的 60% 即满速，手机上更省力
        const strength = Math.min(1, len / (JOYSTICK.radius * 0.6));
        d.x = (this.stickX / len) * strength;
        d.y = (this.stickY / len) * strength;
      }
    }
    return d;
  }

  destroy() {
    this.scene.input.off('pointerdown', this.onDown, this);
    this.scene.input.off('pointermove', this.onMove, this);
    this.scene.input.off('pointerup', this.onUp, this);
    this.scene.input.off('pointerupoutside', this.onUp, this);
  }
}
