// 无尽压力分段（Codex D18 §3，config/endless.js PRESSURE）：按无尽有效秒数推进敌群。
//   - 刷怪：Spawner.spawnFrom 调 pick(typeId)，按当前段的份额把一部分普通怪换成远程 / 金属 / 突进怪
//   - 精英：独立无尽 5 分钟前不刷（bosses.eliteFrom）；15 分钟起成对、词缀轮换（bosses.elitePair）
//   - 20～30 分钟：两次首领之间插一波特殊怪群（一圈、留缺口）；30 分钟起高压波 / 喘息期循环（spawner.waveMul）
//   - 独立无尽前几个首领按早期数值校准血量（bossHpMul，BossDirector.spawnBoss 读）
// 状态都能从时间推出来（读档不用存）：阶段提醒只在跨段时弹，读档时直接定位到当前段。
// 测试脚本：gs.pressure.phase / stats；pick 只在有份额时消耗 rand()（非无尽局随机序列不变）。
/**
 * @module M12
 * @feature ES-ENDPRESS-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；数值为 D18 §3 首测值
 * @depends M12/GameScene.updateEndless, M05/BossDirector（eliteFrom / elitePair / bossHpMul）, Spawner.spawnFrom
 * @verify tools/test/check-endless-pressure.mjs
 * @evidence pending
 * @completed pending
 */
import { PRESSURE, ENDLESS } from '../config/endless.js';
import { ENEMIES, enemyHpMul, enemyDmgMul } from '../config/enemies.js';
import { rand } from '../core/rng.js';

const KINDS = ['ranged', 'metal', 'dash'];
const BEHAVIOR_KIND = { ranged: ['ranged'], dash: ['charger', 'blink'] };

export class EndlessPressure {
  constructor(gs) {
    this.gs = gs;
    this.phase = -1;          // 当前段序号（PRESSURE.phases），-1 = 还没进无尽
    this.mix = null;          // 当前段累计的份额 { ranged, metal, dash }
    this.elitePair = false;
    this.swarm = false;
    this.surge = false;
    this.nextSwarm = Infinity;
    this.rangedAlive = 0;
    this.countT = 0;
    this.stats = { mixed: { ranged: 0, metal: 0, dash: 0 }, swarms: 0, swarmSpawned: 0, pairs: 0, surgeHigh: 0, surgeLow: 0, announced: [] };
    // 各类怪：续战优先用本关自己的
    const own = (gs.stage && gs.stage.enemies) || [];
    this.types = {};
    for (const k of KINDS) {
      const mine = k === 'metal' ? [] : own.filter((id) => ENEMIES[id] && ENEMIES[id].behavior && BEHAVIOR_KIND[k].includes(ENEMIES[id].behavior.type));
      this.types[k] = gs.solo || !mine.length ? PRESSURE[k] : mine;
    }
    // 金属：已经按关卡混入金属怪的（第 2 关起）不再另加
    if (gs.spawner.metalShare > 0) this.types.metal = [];
    gs.spawner.press = this;
    gs.bosses.press = this;
    // 独立无尽：精英从「精英加入」那一段开始（续战沿用主线精英节奏）
    if (gs.solo) {
      gs.bosses.eliteFrom = PRESSURE.phases.find((p) => p.elites).at;
      gs.bosses.eliteT = 3; // 进段后很快来第一个（读档时快照里的 eliteT 覆盖这里）
    }
  }

  get endlessTime() {
    const run = this.gs.run;
    return run.endless ? run.time - (run.endlessAt || 0) : -1;
  }

  phaseAt(t) {
    let i = -1;
    PRESSURE.phases.forEach((p, k) => { if (t >= p.at) i = k; });
    return i;
  }

  // 进入第 i 段：份额 / 开关按前面各段累加（后一段写了的键覆盖前一段）
  enter(i, announce) {
    this.phase = i;
    const mix = {};
    let pair = false, swarm = false, surge = false;
    for (let k = 0; k <= i; k++) {
      const p = PRESSURE.phases[k];
      if (p.mix) Object.assign(mix, p.mix);
      if (p.elitePair !== undefined) pair = p.elitePair;
      if (p.swarm !== undefined) swarm = p.swarm;
      if (p.surge !== undefined) surge = p.surge;
    }
    for (const k of KINDS) if (!this.types[k].length) delete mix[k];
    this.mix = Object.keys(mix).length ? mix : null;
    this.elitePair = pair;
    this.swarm = swarm;
    this.surge = surge;
    this.gs.bosses.elitePair = pair;
    if (!surge) this.gs.spawner.waveMul = 1;
    // 下一波特殊怪群：首领之间（首领后 offset 秒），只排在当前时间之后
    const run = this.gs.run;
    if (swarm) {
      const base = run.endlessAt + ENDLESS.firstBoss + PRESSURE.swarm.offset;
      const from = announce ? run.endlessAt + PRESSURE.phases[i].at : run.time; // 跨段进来：段起点那一波也算；读档：排在当前之后
      const k = Math.max(0, Math.ceil((from - base) / ENDLESS.bossEvery));
      this.nextSwarm = base + k * ENDLESS.bossEvery;
    } else this.nextSwarm = Infinity;
    if (announce && i > 0) {
      const p = PRESSURE.phases[i];
      const m = Math.floor(p.at / 60);
      this.stats.announced.push(p.at);
      const hud = this.gs.scene.get('Hud');
      if (hud && hud.showDiscovery) hud.showDiscovery(`无尽 ${m}:00 · ${p.name}`);
    }
  }

  // 每帧（GameScene.updateEndless）
  update(dt) {
    const t = this.endlessTime;
    if (t < 0) return;
    const i = this.phaseAt(t);
    if (this.phase < 0) this.enter(i, false);          // 开局 / 读档 / 刚进续战：直接定位，不弹提醒
    else if (i > this.phase) for (let k = this.phase + 1; k <= i; k++) this.enter(k, true);
    // 同屏远程怪计数（每 0.5 秒数一次）
    this.countT -= dt;
    if (this.countT <= 0 && this.mix && this.mix.ranged) {
      this.countT = 0.5;
      const set = this.types.ranged;
      let n = 0;
      this.gs.enemies.pool.forEachActive((e) => { if (!e.dead && set.includes(e.typeId)) n++; });
      this.rangedAlive = n;
    }
    if (this.swarm && this.gs.run.time >= this.nextSwarm) {
      this.spawnSwarm();
      while (this.nextSwarm <= this.gs.run.time) this.nextSwarm += ENDLESS.bossEvery; // 一次只来一波，不补发
    }
    if (this.surge) {
      const S = PRESSURE.surge;
      const high = (t - PRESSURE.phases[this.phase].at) % S.period < S.high;
      const mul = high ? S.highMul : S.lowMul;
      if (this.gs.spawner.waveMul !== mul) {
        this.gs.spawner.waveMul = mul;
        if (high) this.stats.surgeHigh++; else this.stats.surgeLow++;
        const hud = this.gs.scene.get('Hud');
        if (hud && hud.showDiscovery) hud.showDiscovery(high ? '高压波来袭' : '喘息期');
      }
    }
  }

  // Spawner.spawnFrom：按份额替换普通刷怪
  pick(typeId) {
    const mix = this.mix;
    if (!mix) return typeId;
    let r = rand();
    for (const k of KINDS) {
      const share = mix[k];
      if (!share) continue;
      if (r < share) {
        if (k === 'ranged' && this.rangedAlive >= PRESSURE.rangedAlive) return typeId; // 远程到上限：刷普通怪
        const list = this.types[k];
        const id = list[Math.floor(rand() * list.length)];
        this.stats.mixed[k]++;
        if (k === 'ranged') this.rangedAlive++;
        return id;
      }
      r -= share;
    }
    return typeId;
  }

  // 特殊怪群：玩家周围一圈，留 gap 个位置的缺口（缺口方向随机）
  spawnSwarm() {
    const gs = this.gs;
    const S = PRESSURE.swarm;
    const sp = gs.spawner;
    const { seg } = sp.segmentAt(gs.run.time);
    const type = sp.pickType(seg);
    const r = sp.ringRadius * S.radius;
    const skip = Math.floor(rand() * S.count);
    const hpMul = enemyHpMul(gs.run.time), dmgMul = enemyDmgMul(gs.run.time);
    let n = 0;
    for (let i = 0; i < S.count; i++) {
      if ((i - skip + S.count) % S.count < S.gap) continue;
      if (gs.enemies.count >= gs.enemies.pool.max) break;
      const a = (i / S.count) * Math.PI * 2;
      if (gs.enemies.spawn(type, gs.player.x + Math.cos(a) * r, gs.player.y + Math.sin(a) * r, hpMul, dmgMul)) n++;
    }
    this.stats.swarms++;
    this.stats.swarmSpawned += n;
    const hud = gs.scene.get('Hud');
    if (hud && hud.showDiscovery) hud.showDiscovery(`特殊怪群：${ENEMIES[type].name}包围`);
  }

  // BossDirector.spawnBoss：独立无尽前几个首领的血量倍数
  bossHpMul(index) {
    if (!this.gs.solo) return 1;
    const L = PRESSURE.soloBossHp;
    return index < L.length ? L[index] : 1;
  }
}
