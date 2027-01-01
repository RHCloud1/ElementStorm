// M06 · ES-DOMAIN-BC · Codex 本地试验。主系改写已有技能的命中结果，纯系将同一条规则深化。
// 每一小段只记录有限的直接命中，下一次战斗更新统一兑现。领域效果不走技能命中、暴击和连锁反应。
import { seen } from './storm-fields.js';

export const PRIMARY = {
  light:   { name: '极昼', desc: '技能命中汇成光，追击圣光锁定的强敌', pure: '照得越久，汇聚的光越强' },
  water:   { name: '洪流', desc: '技能命中的余波传到远处积水中的敌人', pure: '每次余波最多传给三只' },
  fire:    { name: '焚世', desc: '技能点燃敌人，追击燃烧目标引发爆燃', pure: '爆燃还能点燃附近敌人' },
  ice:     { name: '绝寒', desc: '技能命中迸射碎冰，割伤邻近敌人', pure: '碎冰扩散更远，附带寒冷减速' },
  wind:    { name: '飓境', desc: '命中余力随风穿过敌群，追打下风目标', pure: '下风口最多卷入三只' },
  earth:   { name: '地鸣', desc: '技能命中地面敌人时激起局部震波', pure: '震波短暂击晕周围地面小怪' },
  poison:  { name: '瘟疫', desc: '初踩毒潭会传染，技能追击带毒目标也能传染', pure: '毒种一次寄生最多两只邻敌' },
  thunder: { name: '天罚', desc: '技能命中引出电弧，优先传给潮湿目标', pure: '电弧再跃迁一次' },
  void:    { name: '永夜', desc: '命中能量汇入黑日，在核心内引爆', pure: '核心内敌人越多，引爆越强' },
};
const palette = {
  light: [0xffdf88, '#fff7cb'], water: [0x5bdeff, '#afeaff'], fire: [0xff7336, '#ffad56'],
  ice: [0x9deeff, '#ddfbff'], wind: [0x79e9b2, '#abffda'], earth: [0xffb963, '#ffcc93'],
  poison: [0xafff40, '#ceff9f'], thunder: [0xad79ff, '#dfccff'], void: [0xc062ff, '#f8baff'],
};
const distance = (x, y) => Math.hypot(x.x-y.x, x.y-y.y);
const alive = e => e && !e.dead && e.hp > 0;
const subscribers = new WeakMap();

export function primaryEnd(a) {
  if (!a?.primaryRule) return;
  a.primaryRule.off();
  a.primaryRule.rows.clear();
  a.primaryRule = null;
}

function subscribe(gs, a) {
  const bus = gs.combat.bus;
  const previous = subscribers.get(bus);
  if (previous) primaryEnd(previous);
  subscribers.set(bus, a);
  const rows = new Map();
  const seeded = new WeakMap();
  const off = bus.on('damage', ({ e, direct, eff, src }) => {
    if (!direct || !(eff > 0) || !src) return;
    const seed = a.el === 'poison' && src === a.src.actName;
    if (seed) {
      if (seeded.get(e) === e.serial) return;
      seeded.set(e,e.serial);
    } else if (src === a.src.actName || src.startsWith('风暴 · ')) return;
    // 快照保留命中时位置，即使目标阵亡或对象池复用也不会串到新怪。
    let r = rows.get(e.serial);
    if (!r) {
      if (rows.size >= 24) return;
      r = { e, id: e.serial, x: e.x, y: e.y, power: 0, burn: e.burnTime > 0, poison: seed || e.poison > 0, air: !!e.def.flying };
      rows.set(e.serial, r);
    }
    r.power += eff;
  });
  return { rows, wait: .16, off: () => { off(); subscribers.delete(bus); } };
}

export function primaryTick(gs, a, dt, pure) {
  const m = a.primaryRule || (a.primaryRule = subscribe(gs, a));
  m.wait -= dt;
  if (m.wait > 0 || !m.rows.size) return;
  m.wait = .42;
  const { el, s } = a, combat = gs.combat, cap = Math.max(.1, a.lock || 1);
  const [color,text] = palette[el], list = seen({ gs }, 16);
  const rows = [...m.rows.values()].sort((x,y) => y.power-x.power);
  m.rows.clear();
  const spent = new Set();
  const hit = (e, amount) => {
    if (!alive(e) || spent.has(e.serial)) return;
    spent.add(e.serial);
    combat.damage(e, amount, { fx: el, small: true, src: a.src.actName, noReact: true, color: text });
  };
  const carry = (e,kind) => {
    if (alive(e)) combat.status.carryTo(e, { kind, time: 1.65, per: 7*cap, src: a.src.actName, layers: 1 });
  };
  // 禁止触发伤害在本次结算内重复消费同一目标。脉冲最多处理四个起点。
  let count = 0;
  for (const r of rows) {
    if (count >= 4) break;
    const self = r.e.serial === r.id && alive(r.e) ? r.e : null;
    const near = (o,rad) => list.filter(e => alive(e) && e.serial !== r.id && !spent.has(e.serial) && distance(e,o)<=rad)
      .sort((u,v)=>distance(u,o)-distance(v,o));
    const dmg = Math.min(r.power*.36, 32*cap);
    if (el === 'light' || el === 'void') {
      const energy = Math.min(rows.reduce((sum,row)=>sum+row.power,0)*.32, 85*cap);
      if (el === 'light') {
        const beam = s.beams.find(b=>alive(b.e) && b.serial === b.e.serial);
        if (!beam) break;
        const from = rows.find(row=>row.id!==beam.serial);
        if (from) combat.spreadFx.emit(from,beam.e,color);
        combat.flash(beam.e.x,beam.e.y,72,color,.7,165);
        hit(beam.e,energy*(pure ? 1+Math.min(1,beam.hold/3) : 1));
      } else {
        const victims = list.filter(e=>alive(e) && distance(e,s)<s.h*.48);
        if (!victims.length || s.done) break;
        combat.spreadFx.emit(r,s,color);
        combat.shockwave(s.x,s.y,s.h*.48,color);
        const force = pure ? 1+Math.min(5,victims.length)*.13 : 1;
        for (const e of victims.slice(0,8)) hit(e,energy*.48*force);
      }
      count++;
      break;
    }
    if (el === 'fire') {
      if (!r.burn) {
        if (!self) continue;
        carry(self,'burn');
        combat.burst(r.x,r.y,color,3);
      } else {
        combat.shockwave(r.x,r.y,86,color);
        combat.flash(r.x,r.y,115,color,.58,180);
        if (self) hit(self,dmg);
        for (const e of near(r,86).slice(0,4)) {
          if (pure) carry(e,'burn');
          hit(e,dmg*.68);
        }
      }
    } else if (el === 'earth') {
      if (r.air) continue;
      const victims = near(r,110).filter(e=>!e.def.flying).slice(0,5);
      if (!victims.length && !self) continue;
      combat.shockwave(r.x,r.y,106,color);
      if (self) hit(self,dmg*.7);
      for (const e of victims) {
        if (pure && !e.boss && !e.elite) combat.status.stun(e,.24);
        hit(e,dmg*.83);
      }
    } else if (el === 'poison') {
      const targets = r.poison ? near(r,177).slice(0,pure?2:1) : [];
      if (!targets.length && !self) continue;
      if (self) carry(self,'poison');
      for (const e of targets) {
        combat.spreadFx.emit(r,e,color,true);
        carry(e,'poison');
        hit(e,dmg*.5);
      }
    } else {
      let targets = [];
      if (el === 'ice') targets = near(r,pure?175:115).slice(0,3);
      if (el === 'water') targets = list.filter(e=>alive(e) && e.serial!==r.id && !spent.has(e.serial)
        && s.pools.some(p=>distance(p,e)<=a.cfg.R)).sort((x,y)=>distance(y,r)-distance(x,r)).slice(0,pure?3:1);
      if (el === 'wind') targets = near(r,300).filter(e=>(e.x-r.x)*s.dir > 0 && Math.abs(e.y-r.y)<104).slice(0,pure?3:1);
      if (el === 'thunder') {
        const pick = (point,skip) => near(point,224).filter(e=>e!==skip).sort((x,y)=>Number(y.wet>0)-Number(x.wet>0))[0];
        const first = pick(r);
        if (first) {
          targets.push(first);
          const next = pure && pick(first,first);
          if (next) targets.push(next);
        }
      }
      if (!targets.length) continue;
      let from = r;
      for (const e of targets) {
        if (el === 'thunder') {
          combat.bolt(from.x,from.y,e.x,e.y,color,0xffeeff,.73);
          from = { x:e.x,y:e.y };
        } else combat.spreadFx.emit(r,e,color);
        if (el === 'ice' && pure) carry(e,'chill');
        hit(e,dmg);
      }
    }
    count++;
  }
  a.ruleCount = (a.ruleCount || 0) + count;
}
