// 主场景：只负责创建各系统，并在每帧按固定顺序调用它们。具体逻辑都在 systems/ 等模块里。
import { GAME_WIDTH, GAME_HEIGHT, DEPTH, LIMITS, SPATIAL_CELL, RUN_DURATION } from '../config/game.js';
import { SpatialGrid } from '../core/spatial-grid.js';
import { Player } from '../entities/player.js';
import { InputController } from '../systems/input.js';
import { EnemyManager } from '../systems/enemy-manager.js';
import { Spawner } from '../systems/spawner.js';
import { Combat } from '../systems/combat.js';
import { WeaponManager } from '../weapons/weapon-manager.js';
import { XpSystem } from '../systems/xp.js';
import { UpgradeSystem } from '../systems/upgrades.js';
import { PickupSystem } from '../systems/pickups.js';
import { BossDirector } from '../systems/bosses.js';
import { CoinSystem } from '../systems/coins.js';
import { Save } from '../systems/save.js';
import { GOLD, CLEAR, REVIVE } from '../config/economy.js';
import { HEX } from '../config/palette.js';

const GAME_OVER_DELAY = 700; // 死亡后多久弹出结算（毫秒）

export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  // data.main：开局选择的主武器 id（laser / voidorb），由 WeaponSelectScene 传入
  init(data) {
    this.mainWeapon = (data && data.main) || 'laser';
  }

  create() {
    this.settled = false; // 结算奖励是否已发（scene.restart 复用同一个实例，要重置）
    // 局内状态（HUD、结算界面读取这里）
    this.run = {
      time: 0,
      kills: 0,
      level: 1,
      xp: 0,
      xpNext: 1,
      over: false,
      gold: 0,          // 本局捡到的金币（coins.js 写入）
      revives: 0,       // 本局已复活次数
      clears: 0,        // 本局一键清场次数（价格逐次上涨）
      clearCd: 0,       // 清场冷却
      bossKills: 0,
    };

    // 无限地面：固定在屏幕上，纹理偏移跟随玩家
    this.ground = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'ground')
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.ground);
    // 暗雾层：尺寸和地面不同（384 vs 512），叠加后打破平铺的重复感
    this.fog = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'fog')
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.ground + 1);

    this.player = new Player(this, 0, 0);
    this.inputCtl = new InputController(this);
    this.grid = new SpatialGrid(SPATIAL_CELL);
    this.enemies = new EnemyManager(this, this.player, this.grid);
    this.spawner = new Spawner(this, this.enemies, this.player);
    this.combat = new Combat(this, this.enemies, this.run, this.player);
    this.weapons = new WeaponManager({
      scene: this, player: this.player, enemies: this.enemies, grid: this.grid, combat: this.combat,
    });
    this.weapons.add(this.mainWeapon); // 开局选的主武器；P4 再按所选角色加一个起始元素技能
    this.player.setPalette(this.weapons.owned.get(this.mainWeapon).palette);
    this.xp = new XpSystem(this, this.player, this.run);
    this.upgrades = new UpgradeSystem(this.player, this.weapons);
    this.combat.onKill((e) => this.xp.drop(e.x, e.y, e.xpValue));
    this.pickups = new PickupSystem(this, this.player, this.combat, this.xp, this.run);
    this.bosses = new BossDirector({
      scene: this, enemies: this.enemies, spawner: this.spawner, combat: this.combat,
      player: this.player, run: this.run, xp: this.xp, pickups: this.pickups,
    });
    this.combat.onKill((e) => this.bosses.onKill(e)); // 精英/Boss 掉落
    // 金币掉落：普通怪小概率 1 枚，精英一把，Boss 一大把
    this.coins = new CoinSystem(this, this.player, this.run);
    this.combat.onKill((e) => {
      if (e.boss) { this.run.bossKills++; this.coins.drop(e.x, e.y, GOLD.bossValue, GOLD.bossCoins); }
      else if (e.elite) this.coins.drop(e.x, e.y, GOLD.eliteValue, GOLD.eliteCoins);
      else if (Math.random() < GOLD.dropChance) this.coins.drop(e.x, e.y, 1, 1);
    });
    // HUD 上的按钮区域不触发摇杆
    this.inputCtl.blocker = (x, y) => {
      const hud = this.scene.get('Hud');
      return !!(hud && hud.hitButton && hud.hitButton(x, y));
    };

    this.cameras.main.startFollow(this.player.sprite, false, 1, 1);

    // 场景的 events 在重开后仍然保留，所以监听要在 shutdown 时移除
    const onResume = () => this.inputCtl.reset();
    this.events.on('resume', onResume);
    this.events.once('shutdown', () => {
      this.events.off('resume', onResume);
      this.inputCtl.destroy();
    });

    this.scene.launch('Hud');
  }

  update(time, deltaMs) {
    const dt = Math.min(deltaMs / 1000, LIMITS.maxDt);
    const run = this.run;
    if (run.over) return;

    run.time += dt;

    const dir = this.inputCtl.getDirection();
    this.player.update(dt, dir);

    this.spawner.update(dt, run.time);
    this.enemies.update(dt);
    this.weapons.update(dt);
    this.combat.update(dt);
    this.xp.update(dt);
    this.pickups.update(dt);
    this.bosses.update(dt);
    this.coins.update(dt);
    if (run.clearCd > 0) run.clearCd -= dt;
    this.enemies.drawBars(); // 血条放在所有伤害结算之后画

    // 镜头紧跟玩家，所以地面偏移直接按玩家坐标算（比读 camera.scrollX 少一帧延迟）
    this.ground.tilePositionX = this.player.x - GAME_WIDTH / 2;
    this.ground.tilePositionY = this.player.y - GAME_HEIGHT / 2;
    this.fog.tilePositionX = this.ground.tilePositionX;
    this.fog.tilePositionY = this.ground.tilePositionY;

    if (!this.player.alive) {
      this.endRun(false);
      return;
    }
    if (run.time >= RUN_DURATION) {
      this.endRun(true); // P3 改为击败最终 Boss 才胜利
      return;
    }
    if (this.xp.pending > 0) this.openLevelUp();
  }

  openLevelUp() {
    const choices = this.upgrades.choices(3);
    this.scene.pause();
    this.scene.launch('LevelUp', {
      choices,
      level: this.run.level - this.xp.pending + 1,
      onPick: (choice) => {
        this.upgrades.apply(choice);
        this.xp.pending--;
        this.scene.stop('LevelUp');
        this.scene.resume(); // 还有待选升级时，下一帧会再次打开
      },
    });
  }

  // 一键清场的当前价格
  get clearCost() {
    return Math.round(CLEAR.cost * CLEAR.costGrow ** this.run.clears);
  }

  // 一键清场（花金币）：屏幕内非 Boss 敌人全部消灭，Boss 受最大生命 bossPct 伤害。返回是否成功
  clearScreen() {
    const run = this.run;
    if (run.over || run.clearCd > 0 || !this.player.alive) return false;
    if (!Save.spendGold(this.clearCost)) return false;
    run.clears++;
    run.clearCd = CLEAR.cooldown;
    this.blast(Infinity, true);
    return true;
  }

  // 清屏冲击波：radius 内（Infinity = 屏幕内）非 Boss 敌人消灭，Boss 受伤
  blast(radius, bossHit) {
    const p = this.player;
    const view = this.cameras.main.worldView;
    for (const e of [...this.enemies.list]) {
      if (e.dead) continue;
      const inside = radius === Infinity ? view.contains(e.x, e.y) : (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < radius * radius;
      if (!inside) continue;
      if (e.boss) {
        if (bossHit) this.combat.damage(e, e.maxHp * CLEAR.bossPct, { color: '#ffd166' });
        continue;
      }
      e.lastElement = 'light';
      this.combat.kill(e);
    }
    const r = radius === Infinity ? 760 : radius;
    this.combat.flash(p.x, p.y, r * 2.2, HEX.gold, 0.9, 500);
    this.combat.shockwave(p.x, p.y, r, HEX.gold);
    this.combat.shockwave(p.x, p.y, r * 0.6, 0xffffff);
    this.cameras.main.shake(260, 0.01);
  }

  get reviveCost() {
    return REVIVE.costs[this.run.revives] ?? null; // null = 本局复活次数用完
  }

  // 复活（花金币）：满血 + 清屏冲击波 + 无敌，继续这一局
  revive() {
    const cost = this.reviveCost;
    if (cost === null || !Save.spendGold(cost)) return false;
    const run = this.run;
    const p = this.player;
    run.revives++;
    run.over = false;
    p.alive = true;
    p.hp = p.stats.maxHp;
    p.invuln = REVIVE.invuln;
    p.sprite.clearTint().setAlpha(1);
    this.scene.stop('GameOver');
    this.scene.resume();
    this.blast(REVIVE.clearRadius, false);
    return true;
  }

  endRun(victory) {
    const run = this.run;
    run.over = true;
    if (!victory) this.player.sprite.setTint(0x666666).setAlpha(0.6);
    this.time.delayedCall(victory ? 0 : GAME_OVER_DELAY, () => {
      this.scene.pause();
      this.scene.launch('GameOver', {
        victory,
        time: run.time,
        kills: run.kills,
        level: run.level,
        gold: run.gold,
        reviveCost: victory ? null : this.reviveCost,
        wallet: Save.gold,
        onRevive: () => this.revive(),
        onRestart: () => this.restartRun(),
        onChangeWeapon: () => this.changeWeapon(),
      });
    });
  }

  // 结算奖励（真正结束这一局时才发，复活继续的不发）：存活时间 + 胜利
  settle() {
    if (this.settled) return;
    this.settled = true;
    const run = this.run;
    const reward = Math.floor(run.time / 60) * GOLD.perMinute + (run.time >= RUN_DURATION ? GOLD.victory : 0);
    Save.addGold(reward);
    Save.flush();
  }

  restartRun() {
    this.settle();
    this.scene.stop('GameOver');
    this.scene.stop('Hud');
    this.scene.restart({ main: this.mainWeapon });
  }

  // 结算后回到主武器选择
  changeWeapon() {
    this.settle();
    this.scene.stop('GameOver');
    this.scene.stop('Hud');
    this.scene.start('WeaponSelect');
  }
}
