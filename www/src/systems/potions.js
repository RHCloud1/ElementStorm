// 血包（负责人 12-24：技能全学完以后升级卡只剩药水，后期一直升级一直弹窗，玩着玩着就卡住 → 改成攒起来自己用，还能换一点坦度）
//   存：能学的都学完了，升级就不再弹窗，每升一级存 1 个血包（升级自带的 20% 回血照旧）；以后又冒出新选择（例如技能刚满级、出了词缀）照常弹
//   喝：战斗里点按钮，一下一个，回 30% 最大生命，不暂停；两次至少隔 gap 秒，满血时不喝（防误点浪费）
//   换：血包也能换基础属性（生命上限 / 减伤），本局有效、各有上限；存满 cap 个以后再升级自动换成属性，不浪费
// 数值在 config/upgrades.js POTION（REVIEW）
/**
 * @module M02
 * @feature ES-POTION-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只在「没有别的卡可选」时存血包，有得选照常弹窗；不改升级自带的回血；灾变「断愈」时不能喝、能换属性；
 *           换来的属性有上限；快照存数量和换过的次数，旧快照没有 = 0
 * @depends M02/upgrades.onlyPotions、recalcPlayer potionMods，M08/run-save，M09/HudScene 血包按钮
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
    this.n = 0;               // 手里有几个
    this.lv = { hp: 0, dr: 0 }; // 每种属性换过几次
    this.wait = 0;            // 还要几秒才能喝下一个
    this.used = 0;            // 本局喝过几个
    this.on = false;          // 进入攒血包阶段了吗（按钮从这时起一直显示）
    this.again = false;       // 强化卡选完一张，下一帧接着开
  }

  update(dt) {
    if (this.wait > 0) this.wait -= dt;
  }

  // 有升级要处理时先问这里：只剩药水了就全部存成血包，返回 true = 不用弹窗
  collect() {
    const { xp, upgrades } = this.scene;
    if (xp.pending <= 0 || !upgrades.onlyPotions()) return false;
    if (!this.on) {
      this.on = true;
      const hud = this.scene.scene.get('Hud');
      if (hud && hud.showDiscovery) hud.showDiscovery('技能都学完了：以后升级存成血包，点右边的按钮用');
    }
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

  // 点按钮喝一个。返回回了多少血（0 = 没喝）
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

  // 用 1 个血包换一次属性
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
    out.push({ kind: 'event', tag: '返回', id: 'leave', level: 0, isNew: false, name: '先留着', desc: '血包留着回血', color: HEX.uiDim, icon: '走' });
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
    return [`喝了 ${this.used} 个`, this.n ? `剩 ${this.n} 个` : '', ...grown].filter(Boolean).join('，');
  }

  saveState() { return this.on ? { n: this.n, lv: { ...this.lv }, used: this.used } : undefined; }

  loadState(s) {
    if (!s) return;
    this.on = true;
    this.n = Math.min(POTION.cap, s.n || 0);
    this.used = s.used || 0;
    for (const k of IDS) this.lv[k] = Math.min(POTION.stats[k].max, (s.lv && s.lv[k]) || 0);
  }
}
