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
const HEAL = 0x7dff9a, HEAL_SHOW = 0.4, BREAK_T = 0.4; // 再生的提示：颜色、停手多久才开始画（连着挨打时不闪）、打断的碎环画多久

export class EliteAffixes {
  constructor(ctx) {
    this.ctx = ctx; // { scene, enemies, combat, run, stageN }
    this.list = [];  // 带词缀的精英
    this.labels = new Pool(() => ctx.scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffffff', stroke: '#0a0814', strokeThickness: 4,
    }).setOrigin(0.5, 1).setDepth(DEPTH.damageText - 1), 16);
    this.labels.name = 'eliteLabels';
    this.stats = { rolled: {}, splits: 0, regen: 0, frenzy: 0 };
    this.healFx = ctx.scene.add.graphics().setDepth(DEPTH.enemy + 2);
    this.breaks = []; // 刚打断的：{ x, y, r, t }
    this.healT = 0;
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
    e.healing = false;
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
      if (e.hp < e.affixPrevHp - 1e-6) {
        e.affixHurtT = 0;
        if (e.healing) this.breaks.push({ x: e.x, y: e.y, r: e.radius + 12, t: 0 });
      } else e.affixHurtT += dt;
      e.healing = false;
      if (e.affixes.includes('regen')) {
        const d = ELITE_AFFIXES.regen;
        if (e.affixHurtT >= d.delay && e.hp < e.maxHp) {
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * d.pct * dt);
          this.stats.regen += dt;
          e.healing = true;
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
    this.drawHeal(dt);
    // 头顶名字跟着走
    this.labels.forEachActive((t) => {
      const e = t.owner;
      // 死了 / 被回收（releaseAll 不标 dead）/ 对象被复用 → 收回标签
      if (!e || e.dead || !e.active || e.serial !== t.serial) { t.owner = null; this.labels.release(t); return; }
      t.setPosition(e.x, e.y - e.radius - 18).setVisible(e.visible !== false);
    });
  }

  /**
   * 再生精英的三个样子：准备（脚下一圈绿环慢慢画满）、正在回（整圈发亮，小十字往上冒）、被打断（环碎开）。
   * @module M05
   * @feature ES-REGEN-01
   * @owner Claude（设计 Codex 第 11 章「回复准备和打断有不同标志」；外观 Codex）
   * @status REVIEW
   * @contract 只画，不改回多少血、多久开始回；满血和一直挨打时不画；healing 只表示这一帧在回
   * @depends config/affixes.js regen
   * @verify tools/test/check-regen-sign.mjs
   * @evidence pending
   * @completed pending
   */
  drawHeal(dt) {
    const g = this.healFx.clear(), d = ELITE_AFFIXES.regen, top = -Math.PI / 2;
    this.healT += dt;
    this.sign = { ready: 0, heal: 0, broken: 0 }; // 测试读
    for (const e of this.list) {
      if (!e.affixes.includes('regen') || e.visible === false || e.hp >= e.maxHp || e.affixHurtT < HEAL_SHOW) continue;
      const r = e.radius + 12;
      if (!e.healing) {
        const k = Math.min(1, (e.affixHurtT - HEAL_SHOW) / (d.delay - HEAL_SHOW));
        g.lineStyle(3, HEAL, 0.2).strokeCircle(e.x, e.y, r);
        g.lineStyle(4, HEAL, 0.75).beginPath().arc(e.x, e.y, r, top, top + Math.PI * 2 * k).strokePath();
        this.sign.ready++;
        continue;
      }
      g.lineStyle(9, HEAL, 0.18).strokeCircle(e.x, e.y, r);
      g.lineStyle(4, HEAL, 0.8 + 0.2 * Math.sin(this.healT * 7)).strokeCircle(e.x, e.y, r);
      for (let i = 0; i < 3; i++) { // 往上冒的小十字
        const u = (this.healT * 0.9 + i / 3) % 1, x = e.x + (i - 1) * e.radius * 0.7, y = e.y - e.radius * 0.2 - u * 46, a = Math.sin(u * Math.PI);
        g.fillStyle(0xe8ffee, a).fillRect(x - 7, y - 2, 14, 4).fillRect(x - 2, y - 7, 4, 14);
      }
      this.sign.heal++;
    }
    for (let i = this.breaks.length - 1; i >= 0; i--) {
      const b = this.breaks[i], k = (b.t += dt) / BREAK_T;
      if (k >= 1) { this.breaks.splice(i, 1); continue; }
      for (let j = 0; j < 5; j++) { // 五段碎环往外散
        const a = top + (j * Math.PI * 2) / 5 + 0.3, out = 26 * k;
        g.lineStyle(5 * (1 - k) + 1, k < 0.3 ? 0xffffff : HEAL, 1 - k).beginPath().arc(b.x + Math.cos(a) * out, b.y + Math.sin(a) * out, b.r, a - 0.34, a + 0.34).strokePath();
      }
      this.sign.broken++;
    }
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
