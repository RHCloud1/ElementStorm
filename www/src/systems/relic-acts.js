// 七件元素遗物的效果（V3.1 第 10 章「遗物要改变玩家的一条习惯」，试验玩法 charms，默认关）。名字和数在 config/relics.js，持有 / 三选一在 relics.js。
//   猎王徽记  精英多一半、打精英更疼。多出来的那只记 e.extra：不掉遗物宝箱、金币堆、碎片，不给风暴充能，不算任务
//   血契      按钮冷却时付生命再放一次（systems/actives.js pay）。按钮还开着不能付（火甲不能无限续），生命不够不能付，1 秒内不能连付
//   残响      4 秒后重放一次三成的（actives.js startEcho）。不带刻印、不护身、不再引出下一次残响
//   静电外衣  连杀每 100 下麻住身边一圈；身边怪太少先攒着
//   流浪者地图 事件来得快、留得短；首领快来或在场时顺延（encounters.js）
//   逆流沙漏  升级两张选一张，每第 4 次两张都给；第二张给之前重新验一遍，不能用了就换一张能用的
//   寄生种子  主角被融合用掉后不减半，别的技能 -10%；主角是风本来就不减，不出这件
/**
 * @module M12
 * @feature ES-RELIC-02
 * @owner Claude（设计 Codex 第 10 章）
 * @status REVIEW
 * @contract 没打开试验时不出现、什么都不改；打开「研究奖励」时要这种元素研究到 3 级；边界见上；连杀数、沙漏数进快照
 * @depends M12/relics, M06/actives, M12/encounters, M05/bosses, M04/combat.eliteUp, M03/weapon-manager.keep, M02/upgrades.choiceCount
 * @verify tools/test/check-charms.mjs
 * @evidence pending
 * @completed pending
 */
import { RELICS } from '../config/relics.js';
import { HEX } from '../config/palette.js';
import { Sound } from './sound.js';
import { Trials } from './trials.js';
import { Research } from './research.js';

const same = (a, b) => a.kind === b.kind && a.id === b.id && a.affix === b.affix && a.el === b.el && (a.kind !== 'fusion' || (a.fusion && b.fusion && a.fusion.key === b.fusion.key));

export class RelicActs {
  constructor(relics) {
    this.r = relics;
    this.kills = 0;     // 静电外衣：连杀数
    this.killAt = -9;
    this.charged = 0;   // 攒着几次没放
    this.picks = 0;     // 逆流沙漏：选过几次卡
    this.spare = [];    // 等着给的第二张
  }

  get gs() { return this.r.combat.scene; }

  // 现在能不能出这一件
  open(id) {
    const { gs, r } = this, u = r.upgrades, main = r.weapons.starter;
    if (!Trials.on(u.run, RELICS[id].trial)) return false;
    if (Trials.on(u.run, 'study') && !Research.relicOpen(id)) return false;
    if (id === 'blood' || id === 'echo') return !!(gs.actives && gs.actives.main);
    if (id === 'parasite') return !!main && main !== 'tornado';
    if (id === 'nomad') return !!gs.encounters;
    if (id === 'hourglass') return u.choiceCount > RELICS.hourglass.cards; // 灾变「窄选」本来就只有两张
    return true;
  }

  // 拿到手（续局恢复时也会走这里）
  take(id, d) {
    const { gs, r } = this;
    if (id === 'hunter') { r.combat.eliteUp = 1 + d.dmg; gs.bosses.moreElites = d.every; }
    else if (id === 'nomad' && gs.encounters) { gs.encounters.nomad(d); r.stats.nomad.from = gs.encounters.count; }
    else if (id === 'hourglass') r.upgrades.choiceCount = Math.min(r.upgrades.choiceCount, d.cards);
    else if (id === 'parasite') {
      r.weapons.fullKept = true;
      if (r.weapons.kept) r.weapons.kept.keptMul = 1;
      r.weapons.ctx.others = d.others;
    } else if (id === 'coat') r.offs.push(r.bus.on('kill', () => this.onKill(d)));
  }

  // ---- 静电外衣 ----
  onKill(d) {
    this.kills = this.r.time - this.killAt > d.gap ? 1 : this.kills + 1;
    this.killAt = this.r.time;
    if (this.kills >= d.every) { this.kills -= d.every; this.charged = 1; }
  }

  update() {
    if (!this.charged) return;
    const d = RELICS.coat, { gs, r } = this, p = r.player, cb = r.combat;
    const near = gs.grid.queryCircle(p.x, p.y, d.R, this._near || (this._near = [])).filter((e) => !e.dead);
    if (near.length < d.least && !near.some((e) => e.elite)) return; // 身边没几只：先留着
    this.charged = 0;
    r.stats.coat.triggers++;
    r.stats.coat.mobs = (r.stats.coat.mobs || 0) + near.filter((e) => !e.boss).length;
    near.forEach((e, i) => {
      if (!e.boss) cb.status.stun(e, d.stun);
      if (i < 8) cb.bolt(p.x, p.y, e.x, e.y, HEX.thunder, HEX.thunderCore, 0.6, i ? undefined : 'zap');
    });
    cb.shockwave(p.x, p.y, d.R, HEX.thunder);
    Sound.play('arc');
  }

  // ---- 逆流沙漏 ----
  // 选完一张卡：每第 both 次，把没选的那张记下来
  picked(cards, choice) {
    if (!this.r.has('hourglass') || choice.kind === 'heal' || choice.kind === 'skip') return;
    const other = cards.find((c) => c !== choice && c.kind !== 'heal' && !(c.pairs && c.pairs.includes(choice)) && !same(c, choice));
    if (++this.picks < RELICS.hourglass.both) return;
    this.picks = 0;
    this.spare.push(other || null);
  }

  // 第二张：还能用就给它（换成现在的等级），不能用了就另补一张合法的
  nextSpare() {
    const old = this.spare.shift(), u = this.r.upgrades, all = u.candidates();
    this.r.stats.hourglass.triggers++;
    const now = old && all.find((c) => (old.pairs ? !!c.pairs : same(c, old)));
    return now || u.choices(1)[0] || null;
  }

  // ---- 快照：没有要记的就不写 ----
  save() {
    const o = {};
    if (this.r.has('coat')) o.coat = [this.kills, this.charged];
    if (this.r.has('hourglass')) o.glass = this.picks;
    return Object.keys(o).length ? o : undefined;
  }

  load(o) {
    if (!o) return;
    if (o.coat) { [this.kills, this.charged] = o.coat; this.killAt = this.r.time; }
    if (o.glass) this.picks = o.glass;
  }
}
