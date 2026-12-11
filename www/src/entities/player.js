// 玩家：精灵 + 属性 + 受伤/无敌/回血。
// 属性 = 基础属性(PLAYER_BASE) 经过若干修正函数后的结果，见 recalc()。
import { PLAYER_BASE, DEPTH } from '../config/game.js';

export class Player {
  constructor(scene, x, y) {
    this.scene = scene;
    this.sprite = scene.add.image(x, y, 'player').setDepth(DEPTH.player);
    this.stats = { ...PLAYER_BASE };
    this.hp = this.stats.maxHp;
    this.invuln = 0;
    this.alive = true;
    this.radius = PLAYER_BASE.radius;
    this.facingX = 1;   // 最近一次移动方向（风刃等技能会用）
    this.facingY = 0;
  }

  get x() { return this.sprite.x; }
  get y() { return this.sprite.y; }

  // modifiers：[(stats) => void, ...]，按顺序修改属性
  recalc(modifiers) {
    const oldMax = this.stats.maxHp;
    const s = { ...PLAYER_BASE };
    for (const fn of modifiers) fn(s);
    this.stats = s;
    if (s.maxHp > oldMax) this.hp += s.maxHp - oldMax; // 加上限时顺便补上差值
    this.hp = Math.min(this.hp, s.maxHp);
  }

  // dir: {x, y}，长度 0~1
  update(dt, dir) {
    if (!this.alive) return;
    const speed = this.stats.moveSpeed;
    if (dir.x !== 0 || dir.y !== 0) {
      this.sprite.x += dir.x * speed * dt;
      this.sprite.y += dir.y * speed * dt;
      const len = Math.hypot(dir.x, dir.y);
      this.facingX = dir.x / len;
      this.facingY = dir.y / len;
      if (dir.x !== 0) this.sprite.setFlipX(dir.x < 0);
    }

    if (this.stats.regen > 0) this.heal(this.stats.regen * dt);

    if (this.invuln > 0) {
      this.invuln -= dt;
      // 无敌期间闪烁
      this.sprite.setAlpha(Math.floor(this.invuln * 20) % 2 === 0 ? 0.4 : 1);
      if (this.invuln <= 0) {
        this.sprite.setAlpha(1);
        this.sprite.clearTint();
      }
    }
  }

  // 返回是否真的受到了伤害
  takeDamage(amount) {
    if (!this.alive || this.invuln > 0) return false;
    this.hp -= amount;
    this.invuln = this.stats.invulnTime;
    this.sprite.setTint(0xff6666);
    this.scene.cameras.main.shake(80, 0.004);
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
    }
    return true;
  }

  heal(amount) {
    if (!this.alive) return;
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
  }

  // 复活（P4 复活币用）
  revive(invulnSeconds) {
    this.alive = true;
    this.hp = this.stats.maxHp;
    this.invuln = invulnSeconds;
  }
}
