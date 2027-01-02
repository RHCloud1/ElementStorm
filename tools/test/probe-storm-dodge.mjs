// 风暴领主的落雷躲不躲得掉（手动跑，只量不判定）：60 个固定开局，比三种走法各挨几下
//   旧机器人：每一帧重新挑最近的安全点（check-moves 以前用的）；认准一处：挑好就走到底，不安全了才换；走缺口：朝没有柱子的那一面走
// 用法：gh workflow run check.yml --ref 分支 -f only="probe-storm-dodge"
/**
 * @module M05
 * @feature ES-BOSS-MOVE.m
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/boss-moves.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {}, jobs = []; for (const hp of [1, 0.3]) for (const how of ['旧机器人', '认准一处', '走缺口']) for (let k = 0; k < 4; k++) jobs.push([hp, how, k]);
const cell = async ([hp, how, k]) => {
  const { T } = window, { g, p, Rng } = T, { MOVES } = await import('./src/config/bosses.js'), M = MOVES.stormlord, B = g.bosses; T.still(); if (T.enc) T.enc.update = () => {}; delete B.update; B.schedule = []; B.eliteT = 1e9; const log = []; let now = 0; p.takeDamage = (n, kd, from) => { log.push([+now.toFixed(2), kd]); return true; };
  const out = [];
  for (let s = 0; s < 15; s++) {
    Rng.seed(1000 + k * 15 + s); g.enemies.releaseAll(); if (B.boss) { B.boss = null; B.update(0); } for (const x of B.shots) x.life = 0; B.spawnBoss('stormlord'); const e = B.boss; e.maxHp = 1e6; e.hp = 1e6 * hp; e.x = p.x + 320; e.y = p.y; const D = B.driver; let n = 0; while (D.state !== 'act' && n++ < 1500) T.go(1 / 60); log.length = 0; n = 0; now = 0; let goal = null, turns = 0, last = null;
    const bad = (x, y) => D.marks.some((m) => D.inside(m, x, y, p.radius + 6));
    while (D.state === 'act' && n++ < 1500) {
      if (how === '走缺口') goal = bad(p.x, p.y) ? { x: p.x + Math.cos(D.open) * 90, y: p.y + Math.sin(D.open) * 90 } : null;
      else if (bad(p.x, p.y)) { if (how === '旧机器人' || !goal || bad(goal.x, goal.y)) { let best = null; for (let i = 0; i < 24; i++) for (const r of [4, 40, 90, 140, 200]) { const x = p.x + Math.cos((i / 24) * 6.283) * r, y = p.y + Math.sin((i / 24) * 6.283) * r; if (!bad(x, y) && (!best || r < best.r)) best = { x, y, r }; } goal = best; } } else goal = null;
      if (goal) { const dx = goal.x - p.x, dy = goal.y - p.y, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), m = Math.min(1, 4 / d); if (last !== null && Math.cos(a - last) < 0) turns++; last = a; p.sprite.setPosition(p.x + dx * m, p.y + dy * m); }
      for (const x of g.enemies.list) if (!x.boss && !x.dead) x.speed = 0; now += 1 / 60; T.go(1 / 60);
    }
    out.push({ s: 1000 + k * 15 + s, hit: log.filter((h) => String(h[1]).startsWith('skill')).length, at: log.map((h) => h.join(' ')).join(','), turns });
  }
  return { out, M: [M.bolt.radius, M.bolt.warn, M.pillar.r, M.pillar.radius, M.pillar.warn, M.pillar.every, M.pillar.n, M.pillar.open] };
};
const work = async (S) => { while (jobs.length) { const j = jobs.shift(); try { await S.start(['golem'], { stage: 3, main: 'flame', seed: 9 }); const r = await S.page.evaluate(cell, j); R.配置 = r.M; (R[`血 ${j[0]} ${j[1]}`] ||= []).push(...r.out); } catch (e) { errs.push(`EXCEPTION: ${j} ${String(e.message || e).slice(0, 200)}`); } } errs.push(...S.errs); await S.page.context().browser().close(); };
await Promise.all((await Promise.all([1, 2, 3, 4].map(() => sandbox(process.argv)))).map(work));
for (const k of Object.keys(R)) if (k !== '配置') { const L = R[k], h = L.filter((x) => x.hit); R[k] = { 局: L.length, 挨打的局: h.length, 例: h.slice(0, 4) }; }
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
