// 噩梦第三层的自选规则（V3.1 第 13 章，数在 config/nightmare.js）：开局挑两条，这一局照着来；通关记下带过哪几条，换称号。
/**
 * @module M12
 * @feature ES-NIGHT-03
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 13 章）
 * @status REVIEW
 * @contract 只在主线噩梦 3 起、打开了试验 night 时有；一局定下两条不变，续局照旧；冲突的两条不会同时出现；
 *           没有规则时随机数、存档、首领时间都和原来一样；奖励只有称号
 * @depends config/nightmare.js, M08/trials, M05/bosses（schedule、heir、telegraph）, M03/player（healMul、bleed）, M12/hub-panels nightPanel
 * @verify tools/test/check-nightmare.mjs
 * @evidence pending
 * @completed pending
 */
import { NIGHT, NIGHT_RULES, NIGHT_TITLES, DRIFT, DRY, BURST, RUSH, HEIR_CLASH } from '../config/nightmare.js';
import { affixCount } from '../config/affixes.js';
import { THEMES } from '../config/stages.js';
import { DEPTH } from '../config/game.js';
import { randRange } from '../core/math.js';
import { rand } from '../core/rng.js';
import { Save } from './save.js';
import { Trials } from './trials.js';

const ruleOf = (id) => NIGHT_RULES.find((r) => r.id === id);

export const Nightmare = {
  data() { return Save.data.night || (Save.data.night = { picks: [], won: {}, clears: 0, worn: false }); },
  deep: (n) => n > THEMES.length * NIGHT.loop,
  // 从主界面开这一关要不要先挑
  asks(n) { return this.deep(n) && Trials.picked().includes('night'); },
  clash: (a, b) => ruleOf(a).no === b || ruleOf(b).no === a,
  // 留下能用的两条：不认识的、和灾变重复的、互相冲突的去掉，不够就按表补上
  clean(ids, noHeal = false) {
    const out = [];
    for (const id of [...(ids || []), ...NIGHT_RULES.map((r) => r.id)]) {
      const r = ruleOf(id);
      if (r && out.length < NIGHT.picks && !out.includes(id) && !(noHeal && r.noHeal) && !out.some((o) => this.clash(o, id))) out.push(id);
    }
    return out;
  },
  /** 点了一条：已经选了就去掉；满了挤掉最早的；冲突的那条自动去掉 */
  toggle(ids, id) {
    if (ids.includes(id)) return ids.filter((x) => x !== id);
    return [...ids.filter((x) => !this.clash(x, id)), id].slice(-NIGHT.picks);
  },
  // 开局定下来：续局用开局时的
  begin(n, resume, noHeal) {
    if (resume) return (resume.run && resume.run.oaths) || null;
    return this.asks(n) ? this.clean(this.data().picks, noHeal) : null;
  },
  // 首领早到：时间表整体提前，关卡时长跟着变
  stage(stage, oaths) {
    if (!oaths || !oaths.includes('rush')) return stage;
    const bosses = stage.bosses.map((b) => ({ ...b, at: Math.round(b.at * RUSH) }));
    return { ...stage, bosses, duration: bosses[bosses.length - 1].at };
  },
  names: (ids) => (ids || []).map((id) => ruleOf(id)).filter(Boolean).map((r) => r.name).join('、'),

  // 通关：记下带过哪几条。返回新拿到的称号（没有 = null）
  win(oaths) {
    if (!oaths) return null;
    const d = this.data(), old = this.titleOf();
    d.clears++;
    for (const id of oaths) d.won[id] = (d.won[id] || 0) + 1;
    Save.markDirty();
    return this.titleOf() === old ? null : this.titleOf();
  },
  titleOf() { const d = Save.data.night; return !d || !d.clears ? null : NIGHT_TITLES[NIGHT_RULES.every((r) => d.won[r.id]) ? 1 : 0]; },
  title() { const d = Save.data.night; return d && d.worn && Trials.picked().includes('night') ? this.titleOf() : null; },
  // 一次只戴一个：戴上这个，每周风暴的摘下
  wear(on) {
    const d = this.data();
    d.worn = !!on && !!this.titleOf();
    if (d.worn && Save.data.weekly) Save.data.weekly.worn = false;
    Save.markDirty();
    return d.worn;
  },
};

// 局内：规则落到这一局
export class NightRun {
  constructor(gs) {
    this.gs = gs;
    this.ids = gs.run.oaths || [];
    this.on = this.ids.length > 0;
    this.last = null;   // 上一只精英的词缀
    this.zone = null;   // 安全区 { x, y, tx, ty, rest, out }
    this.stats = { heirs: 0, bursts: 0, bled: 0 };
    if (!this.on) return;
    if (this.has('dry')) gs.player.healMul = DRY;
    if (this.has('heir')) gs.bosses.heir = (ids) => this.heir(ids);
    if (this.has('burst')) gs.combat.onKill((e) => { if (e.elite && !gs.run.sweep) { this.stats.bursts++; gs.bosses.telegraph(e.x, e.y, BURST, false); } });
    if (this.has('drift')) this.g = gs.add.graphics().setDepth(DEPTH.shadow - 1);
  }

  has(id) { return this.ids.includes(id); }

  heir(ids) {
    const A = this.gs.bosses.affixes, own = ids || A.roll(affixCount(this.gs.stageN));
    const more = (this.last || []).find((id) => !own.includes(id) && !HEIR_CLASH.some(([a, b]) => (id === a && own.includes(b)) || (id === b && own.includes(a))));
    this.last = own.slice();   // 只传它自己的，不把捡来的也往下传（不会越滚越多）
    if (!more) return own;
    this.stats.heirs++;
    return [...own, more];
  }

  update(dt) {
    if (!this.g) return;
    const { gs } = this, { run, player: p } = gs;
    if (run.sweep || run.endless) { this.g.clear(); this.zone = null; return; }
    if (run.time < DRIFT.from) return;
    if (!this.zone) { this.zone = { x: p.x, y: p.y, tx: p.x, ty: p.y, rest: DRIFT.rest, out: 0 }; gs.onDiscover('安全区出现了，跟着圈走'); }
    const z = this.zone, dx = z.tx - z.x, dy = z.ty - z.y, d = Math.hypot(dx, dy), step = DRIFT.speed * dt;
    if (d > step) { z.x += (dx / d) * step; z.y += (dy / d) * step; }
    else if ((z.rest -= dt) <= 0) {
      const a = rand() * Math.PI * 2, r = randRange(DRIFT.leg[0], DRIFT.leg[1]);
      z.tx = z.x + Math.cos(a) * r;
      z.ty = z.y + Math.sin(a) * r;
      z.rest = DRIFT.rest;
    }
    const gone = Math.hypot(p.x - z.x, p.y - z.y) > DRIFT.R;
    z.out = gone ? z.out + dt : 0;
    if (z.out > DRIFT.grace) { const n = p.stats.maxHp * DRIFT.pct * dt; this.stats.bled += n; p.bleed(n, '安全区外'); }
    this.draw(gone);
  }

  draw(gone) {
    const { g, zone: z } = this, { player: p } = this.gs, hot = z.out > DRIFT.grace, c = gone ? 0xff5a4a : 0x8fe6ff;
    g.clear().fillStyle(0x8fe6ff, 0.05).fillCircle(z.x, z.y, DRIFT.R).lineStyle(hot ? 10 : 6, c, 0.8).strokeCircle(z.x, z.y, DRIFT.R);
    // 要挪去哪儿：圈心往那边三个箭头
    const dx = z.tx - z.x, dy = z.ty - z.y, d = Math.hypot(dx, dy);
    if (d > 20) this.arrows(z.x, z.y, dx / d, dy / d, 0x8fe6ff, 0.6);
    if (gone) { const ux = z.x - p.x, uy = z.y - p.y, k = Math.hypot(ux, uy) || 1; this.arrows(p.x + (ux / k) * 90, p.y + (uy / k) * 90, ux / k, uy / k, 0xff5a4a, 0.9); }
  }

  arrows(x, y, ux, uy, c, a) {
    for (let i = 0; i < 3; i++) {
      const bx = x + ux * i * 34, by = y + uy * i * 34;
      this.g.lineStyle(7, c, a * (0.5 + i * 0.25)).beginPath().moveTo(bx - ux * 16 - uy * 18, by - uy * 16 + ux * 18).lineTo(bx, by).lineTo(bx - ux * 16 + uy * 18, by - uy * 16 - ux * 18).strokePath();
    }
  }

  saveState() {
    if (!this.on) return undefined;
    const z = this.zone, p = this.gs.player, r = Math.round;
    return { last: this.last, zone: z && { x: r(z.x - p.x), y: r(z.y - p.y), tx: r(z.tx - p.x), ty: r(z.ty - p.y), rest: +z.rest.toFixed(2), out: +z.out.toFixed(2) } };
  }

  loadState(s) {
    if (!this.on || !s) return;
    this.last = s.last || null;
    const p = this.gs.player, z = s.zone;
    if (z && this.g) this.zone = { x: p.x + z.x, y: p.y + z.y, tx: p.x + z.tx, ty: p.y + z.ty, rest: z.rest, out: z.out };
  }
}
