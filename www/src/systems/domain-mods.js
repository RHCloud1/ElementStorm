// M03 · Codex · ES-DOMAIN-C · 本地试玩参数。主领域的一次真实命中携带一种副性质。
// 只消费同帧的 modHits，不监听通用命中事件。副伤走 damage，不经过 hit / 元素反应 / 再次采样。
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';

export const MODS = {
  light:   { name: '折光', desc: '将命中的光折向附近最强的敌人' },
  void:    { name: '蚀影', desc: '撕开暗痕，敌人已损失的生命越多，追加伤害越高' },
  fire:    { name: '余烬', desc: '火星溅射点燃周围，已燃目标再爆一次' },
  water:   { name: '溅潮', desc: '溅起水花浸湿一片，已湿目标再受冲击' },
  wind:    { name: '送风', desc: '将命中处的一种状态卷向外围，附带风刃' },
  earth:   { name: '断震', desc: '命中点震地，打断突进并短暂震晕' },
  ice:     { name: '凝霜', desc: '碎冰散开减速，已寒冷的目标受额外碎冰伤害' },
  thunder: { name: '跳电', desc: '向邻敌跳电两次，孤立目标承受回击' },
  poison:  { name: '毒蚀', desc: '毒液溅开叠加腐蚀，层数越高越易受伤' },
};

const { min, max, hypot } = Math;
const palette = el => ELEMENTS[el] || MAIN_ELEMENTS[el];
const alive = e => e && !e.dead && e.active !== false;
const score = e => (e.boss ? 1e9 : e.elite ? 1e8 : 0) + e.hp;
const dist = (x, y) => hypot(x.x-y.x, x.y-y.y);

// 最多每 0.62 秒触发一轮，地震额外留出脱控窗口。只取当帧存活目标，避免持有池中旧编号。
export function modTick(gs, a, dt, secondary) {
  const hits = a.modHits;
  if (!hits?.length) return;
  const time = a.s.t;
  if (!MODS[secondary] || time < (a.modReady || 0)) { hits.length = 0; return; }
  let anchor;
  for (const e of hits) {
    if (!alive(e)) continue;
    if (!anchor || score(e) > score(anchor)) anchor = e;
  }
  hits.length = 0;
  if (!anchor) return;

  const cb = gs.combat, st = cb.status;
  const { color, text } = palette(secondary);
  const { x, y } = anchor;
  const scale = a.src.lock;
  const near = (from, r) => gs.enemies.grid.queryCircle(from.x, from.y, r, a.modBuf || (a.modBuf = []))
    .filter(e => alive(e) && e !== from && dist(e, from) <= r)
    .sort((p,q) => dist(p,from)-dist(q,from));
  // 无技能特性、无暴击、无递归。保持主领域的统计来源，抗性按副元素计算。
  const harm = (e, n) => {
    if (!alive(e)) return;
    cb.damage(e, n * scale, { small: true, fx: secondary, noReact: true, color: text, weapon: a.src });
  };
  const flash = (e, size = 64) => cb.flash(e.x,e.y,size,color,.81,235);
  const cluster = (r, count) => [anchor, ...near(anchor,r).slice(0,count-1)];
  const carry = (to,kind,per,time,layers=1) => st.carryTo(to,{kind,per,time,layers,src:a.src.actName});

  a.modReady = time + (secondary === 'earth' ? 1.25 : .62);
  a.modCount = (a.modCount || 0) + 1;
  const prev = cb.hitSrc;
  cb.hitSrc = a.src.actName;
  try {
    switch (secondary) {
      case 'light': {
        // 不从屏顶再落一束光，折点取实际命中位置；单目标回聚。
        const aim = near(anchor,300).reduce((best,e) => score(e) > score(best) ? e : best, anchor);
        cb.streak(x, y-65, x, y, color);
        if (aim !== anchor) cb.streak(x, y, aim.x, aim.y, color);
        else cb.streak(x-43, y-32, x+43, y+32, color);
        flash(aim,110);
        harm(aim, aim.elite || aim.boss ? 43 : 35);
        break;
      }
      case 'void': {
        // 处决的额外伤害按损血比例封顶，完全不改变位置。
        for (const e of cluster(116,3)) {
          const f = max(0,min(1,1-e.hp/max(e.maxHp,1)));
          cb.streak(e.x-32,e.y+23,e.x+32,e.y-23,0xad5aff);
          cb.flash(e.x,e.y,95,0xc270ff,.73,260);
          harm(e, 9+f*24);
        }
        break;
      }
      case 'thunder': {
        const chain = [anchor];
        for (let i=0; i<2; i++) {
          const from=chain[i], next=near(from,185).find(e=>!chain.includes(e));
          if (!next) break;
          cb.bolt(from.x,from.y,next.x,next.y,color,0xffffff,.94,'arc');
          chain.push(next);
        }
        if (chain.length===1) cb.bolt(x-44,y-67,x,y,color,0xffffff,.88,'arc');
        for (const e of chain) {
          if (!alive(e)) continue;
          st.shock(e,.9);
          flash(e);
          harm(e,chain.length===1?26:18);
        }
        break;
      }
      case 'wind': {
        const kind=st.nativeKinds(anchor,[])[0], targets=near(anchor,220).slice(0,3);
        const per=kind==='burn'?anchor.burnPer:anchor.poisonPer;
        for (const e of targets) {
          if (!alive(e)) continue;
          cb.spreadFx.emit(anchor,e,color);
          if (kind) carry(e,kind,per,1.85);
          harm(e,16);
        }
        cb.burst(x,y,color,6,'spark');
        flash(anchor,96);
        harm(anchor,targets.length ? 10 : 23);
        break;
      }
      case 'earth': {
        cb.shockwave(x,y,111,color);
        cb.burst(x,y,color,10,'shard',{speed:180,gravityY:170});
        for (const e of cluster(111,5)) {
          if (!alive(e)) continue;
          if (!e.boss && !e.def.flying) {
            if (e.def.behavior) gs.behaviors.interrupt(e);
            st.stun(e,.28);
          }
          harm(e,e.def.flying ? 8 : 20);
        }
        break;
      }
      case 'fire':
      case 'ice':
      case 'water':
      case 'poison': {
        const radius = secondary==='water'?158:113;
        const targets=cluster(radius,secondary==='water'?6:4);
        if (secondary==='water') cb.shockwave(x,y,radius,color);
        cb.burst(x,y,color,10,secondary==='ice'?'shard':'ember',{speed:215});
        for (const e of targets) {
          if (!alive(e)) continue;
          if (e !== anchor) cb.spreadFx.emit(anchor,e,color,secondary==='poison');
          flash(e);
          if (secondary==='water') {
            const wet=e.wet>0;
            carry(e,'wet',0,2.6);
            harm(e,wet?15:7);
          } else if (secondary==='ice') {
            const cold=e.windChillT>0||e.chill>0||e.frozen>0;
            if (!e.boss && !e.dashing) carry(e,'chill',0,1.25);
            harm(e,cold?21:11);
          } else if (secondary==='fire') {
            const hot=e.burnTime>0;
            carry(e,'burn',7*scale,2);
            if (hot) cb.burst(e.x,e.y,color,4,'spark');
            harm(e,hot?16:7);
          } else {
            carry(e,'poison',3*scale,2.6);
            harm(e,6);
          }
        }
        break;
      }
    }
  } finally { cb.hitSrc=prev; }
}
