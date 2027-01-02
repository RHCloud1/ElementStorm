// 精英词缀系统（ES-ELITE-01）：BossDirector.spawnElite 时 roll 词缀并施加；每帧处理再生 / 狂乱、更新头顶名字；
// 击杀时处理分裂。元素护盾在 combat.damage 里按 e.wardEl 减伤（和怪本身的元素抗性相乘）。随机用逻辑随机 rand()。
/**
 * @module M05
 * @feature ES-ELITE-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 精英按关卡带 1～2 个不重复词缀；效果按说明；头顶显示词缀名；分裂的小怪不再分裂、不是精英；数值为试验值
 * @depends M05/BossDirector.spawnElite onKill, M04/combat.damage（wardEl）
 * @verify tools/test/check-elite.mjs
 * @evidence pending
 * @completed pending
 */
import { Trials } from './trials.js';
import { ELITE_AFFIXES, AFFIX_IDS, affixCount, affixClash } from '../config/affixes.js';
import { ELEMENTS } from '../config/elements.js';
import { ENEMIES, enemyHpMul, enemyDmgMul } from '../config/enemies.js';
import { FONT, DEPTH } from '../config/game.js';
import { Pool } from '../core/pool.js';
import { rand } from '../core/rng.js';

const WARD_ELEMENTS = Object.keys(ELEMENTS);

export class EliteAffixes {
  constructor(ctx) {
    this.ctx = ctx; // { scene, enemies, combat, run, stageN }
    this.list = [];  // 带词缀的精英
    this.labels = new Pool(() => ctx.scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffffff', stroke: '#0a0814', strokeThickness: 4,
    }).setOrigin(0.5, 1).setDepth(DEPTH.damageText - 1), 16);
    this.labels.name = 'eliteLabels';
    this.stats = { rolled: {}, splits: 0, regen: 0, frenzy: 0 };
  }

  /**
   * 抽 n 条不重复的。打开「元素生态」时（大纲第 11 章「第一只精英只教一个词缀」）：这一局第一只只带一条；HEIR_CLASH 里的两对不同时出
   * （迅捷 + 狂乱：半血后快到 1.89 倍，蝙蝠比主角还快；坚甲 + 再生：伤害低的路线磨不死）。
   * @module M05
   * @feature ES-KIN-03
   * @owner Claude（规则 Codex 第 11 章）
   * @status REVIEW
   * @contract 没打开时抽法和随机次数跟原来一样；无尽成对精英按顺序轮换，本来就不会凑成这两对；指定了词缀的不管
   * @depends config/affixes.js, systems/trials.js（kin）
   * @verify tools/test/check-elite-pairs.mjs
   * @evidence pending
   * @completed pending
   */
  roll(n) {
    const pool = AFFIX_IDS.slice(), out = [], run = this.ctx.run, kin = !!run && Trials.on(run, 'kin');
    if (kin && !run.eliteMet) { run.eliteMet = true; n = Math.min(n, 1); }
    while (out.length < n && pool.length) {
      const id = pool.splice(Math.floor(rand() * pool.length), 1)[0];
      if (!kin || !affixClash(id, out)) out.push(id);
    }
    return out;
  }

  // 轮换（无尽成对精英，D18 §3「轮换已有词缀」）：按 AFFIX_IDS 顺序依次取，返回 n 组、每组按关卡词缀数
  rotate(n) {
    const per = affixCount(this.ctx.stageN || 1);
    const out = [];
    this.rotIdx = this.rotIdx || 0;
    for (let i = 0; i < n; i++) {
      const ids = [];
      for (let k = 0; k < per; k++) ids.push(AFFIX_IDS[this.rotIdx++ % AFFIX_IDS.length]);
      out.push(ids);
    }
    return out;
  }

  apply(e, ids = this.roll(affixCount(this.ctx.stageN || 1))) {
    e.affixes = ids;
    e.affixHurtT = 0;
    e.affixPrevHp = e.hp;
    e.frenzied = false;
    e.wardEl = null;
    for (const id of ids) {
      const d = ELITE_AFFIXES[id];
      this.stats.rolled[id] = (this.stats.rolled[id] || 0) + 1;
      if (id === 'swift') e.speed *= d.speedMul;
      else if (id === 'armored') { e.maxHp *= d.hpMul; e.hp *= d.hpMul; e.kbResist = Math.max(e.kbResist, d.kbResist); }
      else if (id === 'warded') e.wardEl = WARD_ELEMENTS[Math.floor(rand() * WARD_ELEMENTS.length)];
    }
    if (!ids.length) return;
    const names = ids.map((id) => ELITE_AFFIXES[id].name + (id === 'warded' ? `（${ELEMENTS[e.wardEl].name}）` : ''));
    e.affixName = `${names.join(' · ')} · ${e.def.name}`;
    const t = this.labels.obtain();
    if (t) {
      t.setText(e.affixName).setColor(ELITE_AFFIXES[ids[0]].css).setAlpha(1);
      t.owner = e;
      t.serial = e.serial;
    }
    this.list.push(e);
  }

  update(dt) {
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.dead || !e.active || !e.affixes) { list.splice(i, 1); continue; }
      // 再生：上次掉血后 delay 秒开始回
      if (e.hp < e.affixPrevHp - 1e-6) e.affixHurtT = 0; else e.affixHurtT += dt;
      if (e.affixes.includes('regen')) {
        const d = ELITE_AFFIXES.regen;
        if (e.affixHurtT >= d.delay && e.hp < e.maxHp) {
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * d.pct * dt);
          this.stats.regen += dt;
        }
      }
      e.affixPrevHp = e.hp;
      // 狂乱：半血以下一次性变快变痛
      if (!e.frenzied && e.affixes.includes('frenzy') && e.hp < e.maxHp * ELITE_AFFIXES.frenzy.below) {
        const d = ELITE_AFFIXES.frenzy;
        e.frenzied = true;
        e.speed *= d.speedMul;
        e.damage *= d.dmgMul;
        this.stats.frenzy++;
        this.ctx.combat.showReaction(e, { name: '狂乱', css: d.css });
      }
    }
    // 头顶名字跟着走
    this.labels.forEachActive((t) => {
      const e = t.owner;
      // 死了 / 被回收（releaseAll 不标 dead）/ 对象被复用 → 收回标签
      if (!e || e.dead || !e.active || e.serial !== t.serial) { t.owner = null; this.labels.release(t); return; }
      t.setPosition(e.x, e.y - e.radius - 18).setVisible(e.visible !== false);
    });
  }

  // 击杀：分裂
  onKill(e) {
    if (!e.affixes || !e.affixes.includes('splitter') || !ENEMIES[e.typeId]) return;
    const d = ELITE_AFFIXES.splitter;
    const { enemies, run } = this.ctx;
    for (let i = 0; i < d.count; i++) {
      const a = (i / d.count) * Math.PI * 2;
      const m = enemies.spawn(e.typeId, e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 30, enemyHpMul(run.time) * d.hpPct, enemyDmgMul(run.time));
      if (m) this.stats.splits++;
    }
  }
}
