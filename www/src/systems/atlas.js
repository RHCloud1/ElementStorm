// 图鉴详情（V3.1 第 12 章「图鉴按玩家的问题组织：点敌人看克制与最后一次死因，点元素看配方和可供练习的场景，
// 点未发现反应先给一条线索，发现后再展示倍率与状态消耗」；试验玩法 atlas）。这里只整理数据，画在 scenes/codex-atlas.js。
// 数字都从 config 里现读，不另写一份；最后一次死因存在 Save.data.fell：{ 怪: { t, stage, sec, main, kind, pct, n } }。
/**
 * @module M11
 * @feature ES-CODEX-02
 * @owner Claude（主要开发者，直接推 main；设计 Codex 第 12 章）
 * @status REVIEW
 * @contract 只读配置和图鉴；没发现的融合 / 反应 / 觉醒不写名字，只给线索；没打开试验时不记死因、图鉴和原来一样；训练场、试炼不记
 * @depends M11/codex, config/enemies elements fusions specs stages quiz, M06/player.hurtLog, M08/Save.data.fell
 * @verify tools/test/check-atlas.mjs
 * @evidence pending
 * @completed pending
 */
import { ENEMIES } from '../config/enemies.js';
import { ELEMENTS, MAIN_ELEMENTS, REACTIONS, MATERIALS } from '../config/elements.js';
import { PAIRS, elementOfSkill, pairByKey } from '../config/fusions.js';
import { skillOf } from './skill-numbers.js';
import { SPECS, AWAKEN_B } from '../config/specs.js';
import { THEMES } from '../config/stages.js';
import { TENACITY } from '../config/bosses.js';
import { REACTION_HINT } from '../config/codex.js';
import { INTEL } from '../config/intel.js';
import { QUIZ } from '../config/quiz.js';
import { WEAPONS } from '../config/weapons.js';
import { Codex } from './codex.js';
import { Save } from './save.js';
import { Trials } from './trials.js';

export const elInfo = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el, color: 0xffffff, css: '#ffffff' };
const LAST = 8; // 倒下前几秒的伤害算死因

// 每种反应谁碰谁：[带着的状态, 打上去的元素, 打完状态还在不在]；和 systems/reactions.js 对应
const ACT = {
  melt: ['火和冰碰到一起，谁先谁后都行', '烧着或冻着的状态用掉'], vaporize: ['火和水碰到一起，谁先谁后都行', '烧着或湿着的状态用掉'],
  freeze: ['冰打在湿的怪身上', '湿的状态用掉，换成冻住'], conduct: ['电打在湿的怪身上', '湿的状态留着，下一道电还能传'],
  overload: ['火和电碰到一起，谁先谁后都行', '烧着或带电的状态用掉'], toxic: ['火和毒碰到一起，谁先谁后都行', '毒一次清光，层数越多越疼'],
  shatter: ['土打在冻住的怪身上', '冰碎掉，怪能动了'], swirl: ['风打在带着状态的怪身上', '状态留着，再分给旁边的'], contagion: ['中毒的怪死掉', '毒传给旁边的怪'],
};
const DO = { // 按怪的出招写怎么对付；写的都是代码里真有的规则
  ranged: '会吐子弹：冰能把子弹挡掉，侧着走也躲得开',
  charger: '会蓄力直冲：蓄力时冻得住，冲起来就只有土能截停',
  blink: '会瞬移到你身边：带着光能提前看到落点，照到以后 2 秒不能再瞬移',
  exploder: '冲过来自爆：冻住、打晕、吹飞会让引信从头来',
  hopper: '分两路蹦着来，隔得开：电能一只接一只跳，绕到一边能把它们拖成一队',
  column: '排成三列压过来，前排的壳替后面挡：火能很快烤化，绕到侧面打也没有壳挡着',
  stove: '边走边烧热，烧满了朝前喷一扇火星：水能浇灭，往旁边走也躲得开，喷完那一下多掉血',
  needler: '先画线，再错开射三根针：冰晶能挡掉，往旁边走也躲得开',
  carrier: '走近了开舱放一窝幼虫：酸把它锈住，这一窝就放不出来；开着舱时多掉血',
  priest: '举杖把刚倒下的怪拉起来：看到牵线就打它，光照几下就断，别的技能多打一点也断',
  stalker: '三只站开了才一起合拢：从空档跑出去，或者用暗把它们拉到一堆，合围就散',
  swooper: '飞着时贴地的技能打不到：等它扑下来，风连着吹两下也会掉，冻住、打晕一样会掉',
};
const pct = (m) => `${m > 1 ? '+' : '−'}${Math.round(Math.abs(m - 1) * 100)}%`;

export const Atlas = {
  on: () => Trials.picked().includes('atlas'),

  // 一种怪：怕什么、抗什么、怎么对付、在哪几张图、上次怎么倒在它手里
  enemy(id) {
    const d = ENEMIES[id];
    if (!d || !Codex.has('enemies', id)) return null;
    const mul = { ...((MATERIALS[d.material] || {}).mul || {}), ...(d.elementMul || {}) };
    const rows = Object.entries(mul).map(([el, m]) => ({ el, m, text: `${elInfo(el).name} ${pct(m)}` }));
    const how = [];
    if (d.behavior && DO[d.behavior.type]) how.push(DO[d.behavior.type]);
    if (d.behavior && d.behavior.stuck) how.push('冲起来时被土打中，角会卡在地里，这一会儿多掉血');
    if (d.alwaysWet) how.push('身上一直是湿的：电会传一片，冰能直接冻住');
    if (d.group) how.push(`一来就是一群：打一片的技能好用`);
    const ten = d.boss ? TENACITY.boss.tenacity : d.tenacity || 0;
    if (ten >= 40) how.push(`韧性 ${ten}：吸、冻、推都打折扣，靠伤害`);
    if (!how.length) how.push('没有特别的本事，别被围住就行');
    return {
      id, name: d.name, boss: !!d.boss, good: rows.filter((r) => r.m > 1).sort((a, b) => b.m - a.m), bad: rows.filter((r) => r.m < 1).sort((a, b) => a.m - b.m), how,
      maps: THEMES.filter((t) => t.enemies.includes(id) || t.bosses.some((b) => b.type === id || b.id === id)).map((t) => t.name), fell: this.fell(id),
    };
  },
  fell(id) {
    const f = (Save.data.fell || {})[id];
    if (!f) return null;
    const how = { contact: '被撞倒', shot: '被子弹打倒', boom: '被炸倒', skill: '被技能打倒' }[f.kind] || '倒下';
    return { ...f, text: `第 ${f.stage} 关 ${Math.floor(f.sec / 60)}:${String(f.sec % 60).padStart(2, '0')}，${how}`, more: `最后 ${LAST} 秒掉的血它占 ${f.pct}% · 主角带的是${elInfo(f.main).name} · 一共倒在它手里 ${f.n} 次` };
  },

  // 一局倒下时记一笔：最后几秒里哪种怪打得最多
  note(gs) {
    if (gs.trial || !Trials.on(gs.run, 'atlas')) return null;
    const end = gs.run.time, by = {};
    let sum = 0;
    for (const h of gs.player.hurtLog) {
      if (end - h.t > LAST) continue;
      sum += h.n;
      const boom = /自爆$/.test(h.from || ''), name = (h.from || '').replace(/自爆$/, ''), id = Object.keys(ENEMIES).find((k) => ENEMIES[k].name === name);
      if (!id) continue;
      const b = by[id] || (by[id] = { n: 0, kinds: {} }), k = boom ? 'boom' : h.kind;
      b.n += h.n;
      b.kinds[k] = (b.kinds[k] || 0) + h.n;
    }
    const top = Object.entries(by).sort((a, b) => b[1].n - a[1].n)[0];
    if (!top) return null;
    const [id, b] = top, all = Save.data.fell || (Save.data.fell = {}), was = all[id];
    all[id] = { t: Date.now(), stage: gs.stageN, sec: Math.floor(end), main: elementOfSkill(WEAPONS[gs.mainWeapon]), kind: Object.entries(b.kinds).sort((x, y) => y[1] - x[1])[0][0], pct: Math.round((b.n / sum) * 100), n: ((was && was.n) || 0) + 1 };
    Save.markDirty();
    return id;
  },

  // 一种元素：和另外八种各合成什么、有哪些反应、两种觉醒、适合哪类敌情、有没有试炼题
  element(el) {
    const skill = Object.keys(SPECS).find((id) => elementOfSkill(WEAPONS[id]) === el);
    return {
      el, skill, name: elInfo(el).name,
      recipes: PAIRS.filter((p) => !p.reserved && p.els.includes(el)).map((p) => { const found = Codex.has('fusions', p.key); return { key: p.key, with: p.els.find((x) => x !== el), found, name: found ? p.name : '？？？' }; }),
      wakes: [SPECS[skill], AWAKEN_B[skill]].map((c) => { const found = Codex.has('routes', c.key) || (!!c.from && Codex.has('routes', c.from)); return { key: c.key, found, name: found ? c.name : '？？？' }; }),
      reactions: Object.keys(REACTIONS).filter((id) => (REACTION_HINT[id] || '').includes(elInfo(el).name)).map((id) => ({ id, found: Codex.has('reactions', id), name: Codex.has('reactions', id) ? REACTIONS[id].name : '？？？', hint: REACTION_HINT[id] })),
      intel: Object.values(INTEL).filter((i) => i.fit.includes(el)).map((i) => i.name),
      quiz: Object.keys(QUIZ).find((id) => QUIZ[id].main === skill) || null,
    };
  },

  /**
   * 一种融合：合成过的写说明，还能借去训练场（大纲第 12 章「首次完成一组融合……允许在训练场借用完整配置」）。没合成过 = null
   * @module M11
   * @feature ES-CODEX-03
   * @owner Claude（设计 Codex 第 12 章）
   * @status REVIEW
   * @contract 只读；没合成过的点不开；借去训练场不给奖励、不记图鉴
   * @depends config/fusions.js, M12/training.wear
   * @verify tools/test/check-try-fusion.mjs
   * @evidence pending
   * @completed pending
   */
  fusion(key) {
    const p = pairByKey(key);
    if (!p || p.reserved || !Codex.has('fusions', key)) return null;
    return { key, name: p.name, els: p.els.slice(), desc: Trials.desc({ trials: Trials.picked() }, p), main: skillOf(p.els[0]) };
  },

  // 一种反应：没发现只给线索；发现了写倍率和用掉什么
  reaction(id) {
    const r = REACTIONS[id], [how, cost] = ACT[id];
    if (!Codex.has('reactions', id)) return { id, found: false, name: '？？？', lines: [`线索：${REACTION_HINT[id]}`, '在一局里碰出来一次就会记下来'] };
    const out = [how];
    if (id === 'melt' || id === 'vaporize' || id === 'shatter') out.push(`这一下伤害 ×${r.mul}`);
    if (id === 'freeze') out.push(`冻住 ${r.time} 秒`);
    if (id === 'conduct') out.push(`这一下伤害 ×${r.mul}，再电到附近最多 ${r.max} 只湿的怪，各吃 ${Math.round(r.spread * r.mul * 100)}%`);
    if (id === 'overload') out.push(`炸开一圈，旁边的怪各吃这一下的 ${Math.round(r.mul * 100)}%`);
    if (id === 'toxic') out.push(`炸开一圈，旁边的怪各吃 ${Math.round(r.mul * 100)}%，每层毒再加 ${Math.round(r.perStack * 100)}%`);
    if (id === 'swirl') out.push(`最多分给旁边 ${r.max} 只，各再吃这一下的 ${Math.round(r.mul * 100)}%`);
    out.push(cost);
    return { id, found: true, name: r.name, css: r.css, lines: out };
  },
};
