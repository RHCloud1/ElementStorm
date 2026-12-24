// 技能点（负责人 12-24：技能全学完以后升级卡只剩药水，后期一直升级一直弹窗，玩着玩着就卡住 → 改成攒起来自己用，还能换一点坦度；
// 同日改：「应该是存成技能点 而不是直接是血包 只要是还有技能学 就应该直接弹出技能选择框」——通关后打无尽，名额变多，存着的要弹出来选）
//   存：能学的都学完了，升级就不再弹窗，每升一级存 1 点（升级自带的 20% 回血照旧）
//   学：存着点数时又有得学了（进无尽名额变多、出了词缀 / 融合……）→ 选择窗口自动弹出来，一点选一次，选到没得学为止，剩下的继续存着；
//       窗口里点「先存着」就不扣、也不再弹；想学时点按钮重新打开（按钮上写「学」），或者等下次升级真的学了东西再弹
//   回血：没得学时点按钮，一点回 30% 最大生命，不暂停；两次至少隔 gap 秒，满血时不用（防误点浪费）
//   强化：也能换基础属性（生命上限 / 减伤），本局有效、各有上限；存满 cap 点以后再升级自动换成属性，不浪费
// 数值在 config/upgrades.js POTION（REVIEW）
/**
 * @module M02
 * @feature ES-POTION-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只在「没有别的卡可选」时存点，有得选照常弹窗；存着的点一有得学就弹窗，用掉的点数 = 选了几次；不改升级自带的回血；
 *           灾变「断愈」时不能回血、能换属性；换来的属性有上限；快照存点数和换过的次数，旧快照没有 = 0
 * @depends M02/upgrades.onlyPotions、recalcPlayer potionMods，M08/run-save，M09/HudScene 技能点按钮
 * @verify tools/test/check-potion.mjs
 * @evidence pending
 * @completed pending
 */
import { POTION } from '../config/upgrades.js';
import { mergeDesc } from './skill-numbers.js';
import { num } from '../core/num.js';
import { HEX } from '../config/palette.js';
import { Sound } from './sound.js';

const IDS = Object.keys(POTION.stats);

export class Potions {
  constructor(scene) {
    this.scene = scene;
    this.n = 0;               // 存着几点
    this.lv = { hp: 0, dr: 0 }; // 每种属性换过几次
    this.wait = 0;            // 还要几秒才能再回一次血
    this.used = 0;            // 本局回过几次血
    this.on = false;          // 进入攒点阶段了吗（按钮从这时起一直显示）
    this.again = false;       // 强化卡选完一张，下一帧接着开
    this.back = false;        // 现在这个选择窗口用的是存着的点
    this.hold = false;        // 玩家点了「先存着」：先不弹
    this.look = 0;            // 还要几秒再看一次有没有新的可学
  }

  update(dt) {
    if (this.wait > 0) this.wait -= dt;
    if (this.look > 0) this.look -= dt;
  }

  // 存着点数、又有得学了 → 拿一点出来开选择窗口（GameScene 每帧问；列一遍候选不便宜，所以一秒看一次）
  takeBack() {
    if (this.n <= 0 || this.hold || this.look > 0) return false;
    const { xp, upgrades } = this.scene;
    if (upgrades.onlyPotions(true)) { this.look = 1; return false; }
    this.n--;
    xp.pending++;
    this.back = true;
    return true;
  }

  // 用存着的点开的窗口里点了「先存着」：点数放回去，不算跳过（没有跳过的金币）。返回 true = 处理完了
  putBack(choice) {
    if (!this.back || choice.kind !== 'skip') return false;
    this.back = false;
    this.scene.xp.pending--;
    this.n++;
    this.hold = true;
    return true;
  }

  // 选择窗口里真的学了东西：马上再看还有没有得学
  learned(choice) {
    this.back = false;
    if (choice.kind !== 'skip') this.wake();
  }

  // 可学的东西变多了（进无尽）：马上弹
  wake() { this.hold = false; this.look = 0; }

  // 有升级要处理时先问这里：没得学了就全部存成技能点，返回 true = 不用弹窗
  collect() {
    const { xp, upgrades } = this.scene;
    if (xp.pending <= 0 || !upgrades.onlyPotions()) return false;
    if (!this.on) {
      this.on = true;
      const hud = this.scene.scene.get('Hud');
      if (hud && hud.showDiscovery) hud.showDiscovery('技能都学完了：以后升级存成技能点，点右边的按钮回血');
    }
    this.back = false;
    this.look = 1;
    while (xp.pending > 0) { xp.pending--; this.add(); }
    return true;
  }

  add() {
    if (this.n < POTION.cap) { this.n++; return; }
    // 存满了：自动换成属性，换得少的那样先加；两样都满了就直接回血
    const id = IDS.filter((k) => this.canGrow(k)).sort((a, b) => this.lv[a] - this.lv[b])[0];
    if (id) this.grow(id);
    else this.heal();
  }

  heal() {
    const p = this.scene.player, before = p.hp;
    p.heal(p.stats.maxHp * POTION.heal);
    return p.hp - before;
  }

  // 点按钮：还有得学（点过「先存着」）→ 下一帧重新打开选择窗口；没得学 → 用一点回血
  tap() {
    if (this.hold && this.n > 0 && !this.scene.upgrades.onlyPotions(true)) { this.wake(); return 0; }
    this.hold = false;
    return this.drink();
  }

  // 用一点回血。返回回了多少血（0 = 没用）
  drink() {
    const { player: p, combat, run } = this.scene;
    if (this.n <= 0 || this.wait > 0 || !p.alive || p.noHeal || run.over || p.hp >= p.stats.maxHp) return 0;
    this.n--;
    this.used++;
    this.wait = POTION.gap;
    const got = this.heal();
    Sound.play('levelup');
    combat.flash(p.x, p.y, 90, HEX.hp, 0.5, 260);
    combat.showNumber(p.x, p.y - 46, got, '#7dffa0');
    return got;
  }

  canGrow(id) { return this.lv[id] < POTION.stats[id].max; }

  grow(id) {
    if (!this.canGrow(id)) return false;
    this.lv[id]++;
    this.scene.upgrades.recalcPlayer();
    return true;
  }

  // 用 1 个技能点换一次属性
  spend(id) {
    if (this.n <= 0 || !this.grow(id)) return false;
    this.n--;
    return true;
  }

  get canSpend() { return this.n > 0 && IDS.some((k) => this.canGrow(k)); }

  // 强化卡：两样属性各一张（加满的不出）+「先留着」
  cards() {
    const out = IDS.filter((k) => this.canGrow(k)).map((k) => {
      const s = POTION.stats[k], n = this.lv[k], hp = this.scene.player.stats.maxHp;
      const at = (m) => { const t = { maxHp: 1, takenMul: 1 }; s.apply(t, m); return t.maxHp; };
      // 生命写换之前和换之后的数，减伤写百分比前后（ES-NUM-02）
      const line = k === 'hp' ? `最大生命 ${num(hp)} → ${num((hp * at(n + 1)) / at(n))}` : n ? mergeDesc(s.text(n), s.text(n + 1)) : s.text(1);
      return { kind: 'event', tag: '强化', id: `potion-${k}`, stat: k, level: 0, isNew: false, name: s.name, desc: `${line}\n已换 ${n} / ${s.max} 次`, color: s.color, icon: s.icon };
    });
    out.push({ kind: 'event', tag: '返回', id: 'leave', level: 0, isNew: false, name: '先留着', desc: '技能点留着回血；有新技能可学时会弹出来选', color: HEX.uiDim, icon: '走' });
    return out;
  }

  // 加到主角属性上（upgrades.recalcPlayer）
  mods() {
    return IDS.filter((k) => this.lv[k] > 0).map((k) => (s) => POTION.stats[k].apply(s, this.lv[k]));
  }

  // 战报里的一行
  summary() {
    if (!this.on) return null;
    const grown = IDS.filter((k) => this.lv[k] > 0).map((k) => `${POTION.stats[k].name} ${POTION.stats[k].text(this.lv[k])}`);
    return [`回血 ${this.used} 次`, this.n ? `剩 ${this.n} 点` : '', ...grown].filter(Boolean).join('，');
  }

  saveState() { return this.on ? { n: this.n, lv: { ...this.lv }, used: this.used, hold: this.hold || undefined } : undefined; }

  loadState(s) {
    if (!s) return;
    this.on = true;
    this.n = Math.min(POTION.cap, s.n || 0);
    this.hold = !!s.hold;
    this.used = s.used || 0;
    for (const k of IDS) this.lv[k] = Math.min(POTION.stats[k].max, (s.lv && s.lv[k]) || 0);
  }
}
