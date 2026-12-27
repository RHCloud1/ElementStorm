// 首领和地形有没有路可走（T-136，ES-DODGE-01）：七关关底，新旧打法、满血和残血各打一段，中途复活两次。
//   主角按基础移速走，危险画出来 REACT 秒以后才反应；每 0.1 秒把往后 2.3 秒的所有走法搜一遍（7.7 像素一格），
//   一条不挨打的路都没有 = 走不掉（trap）。走得掉但机器人挨了 = 只记次数和多疼。小怪贴身不算，关里不刷小怪。
//   地形每 15 秒重新铺到首领和主角中间（正常是铺在前面），故意让它和首领的招撞在一起。
//   先拿两个假的圈试一次：半径 300、0.5 秒的一定要报走不掉，半径 100、1 秒的不能报。
//   站位跑两种（离首领 260 / 380）：同一招两种站位都走不掉才是招的问题，只有一种是站位的问题。
// 用法（CI：tools/test/ci.sh）：node check-dodge.mjs [url] [outDir]
/**
 * @module M05
 * @feature ES-DODGE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏，不改数值；固定种子（关卡 × 1000 + 7）
 * @depends M05/bosses, M05/ES-MOVES-01, M05/ES-GOLEM-01, ES-LAND-03, tools/test/lib/sandbox.js
 * @verify tools/test/check-dodge.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { cases: [] };
const begin = async (stage, trials) => {
  await S.start(trials, { stage, main: 'flame', seed: stage * 1000 + 7 });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, B = g.bosses, { Save } = await import('./src/systems/save.js');
    Save.data.gold = 1e6; T.still(); if (g.encounters) g.encounters.update = () => {}; if (g.storm) g.storm.update = () => {};
    delete B.update; B.eliteT = 1e9;
    p.stats.moveSpeed = 230; p.stats.maxHp = p.hp = 1e6;
    let C = 230 * 0.1 / 3; const DT = 0.1, N = 23, W = 69, SIDE = W * 2 + 1, STEPS = [];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (i * i + j * j <= 9) STEPS.push([i, j]);
    STEPS.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
    const seen = new Map(); let now = 0;
    // 现在画面上看得见的危险：{ id, kind, src, t0, t1 从现在起什么时候伤人, in(x, y, 几秒后) }
    const list = () => {
      const o = [], D = B.driver, circle = (id, kind, src, x, y, r, t0, t1) => o.push({ id, kind, src, t0, t1, in: (a, b) => (a - x) ** 2 + (b - y) ** 2 < r * r });
      for (const m of (D && D.marks) || []) o.push({ id: m, kind: '首领圈', src: m, t0: m.t, t1: m.t, in: (a, b) => D.inside(m, a, b, p.radius * 0.4) });
      for (const s of B.slams) if (s.t >= 0) { if (!s.key || s.t < s.last) s.key = {}; s.last = s.t; circle(s.key, s.pool ? '毒池' : '砸地', s, s.x, s.y, s.slam.radius, s.slam.warn - s.t, s.slam.warn - s.t + (s.pool ? s.slam.life : 0)); }
      for (const q of B.pools) if (q.life > 0) circle(q, '毒池', q, q.x, q.y, q.r, 0, q.life);
      for (const s of B.shots) if (s.life > 0) {
        if (!s.key || s.life > s.last) s.key = {}; s.last = s.life; const path = []; let { x, y, vx, vy } = s;
        for (let i = 0; i <= N; i++) { path.push([x, y]); const c = Math.cos((s.turn || 0) * DT), q = Math.sin((s.turn || 0) * DT); [vx, vy] = [vx * c - vy * q, vx * q + vy * c]; x += vx * DT; y += vy * DT; }
        o.push({ id: s.key, kind: '弹', src: s, t0: 0, t1: s.life, shot: true, in: (a, b, t) => { const k = Math.min(N - 1, Math.floor(t / DT)), f = t / DT - k, x = path[k][0] + (path[k + 1][0] - path[k][0]) * f, y = path[k][1] + (path[k + 1][1] - path[k][1]) * f; return (a - x) ** 2 + (b - y) ** 2 < (s.r + p.radius + 2) ** 2; } });
      }
      const lane = (id, kind, e, ux, uy, start, dash, speed) => o.push({ id, kind, src: e, t0: Math.max(0, start), t1: start + dash, in: (a, b, t) => { const cl = (q) => Math.max(0, Math.min(dash, q - start)) * speed, u = Math.max(cl(t - 0.06), Math.min(cl(t + 0.06), (a - e.x) * ux + (b - e.y) * uy)), x = e.x + ux * u, y = e.y + uy * u; return (a - x) ** 2 + (b - y) ** 2 < (e.radius + p.radius + 2) ** 2; } });
      if (D && D.state === 'aim') lane(D.laneKey || (D.laneKey = {}), '冲锋', D.e, D.ux, D.uy, D.t, 1, 560); else if (D && D.state === 'rush') lane(D.laneKey || (D.laneKey = {}), '冲锋', D.e, D.ux, D.uy, 0, D.t, 560); else if (D) D.laneKey = null;
      for (const e of g.enemies.list) if (!e.dead && e.def.behavior && e.def.behavior.type === 'charger') { const b = e.def.behavior; if (e.bState === 1) lane(e.dKey || (e.dKey = {}), '冰狼冲刺', e, e.bX, e.bY, e.bT, b.dashTime, b.dashSpeed); else if (e.bState === 2) lane(e.dKey || (e.dKey = {}), '冰狼冲刺', e, e.bX, e.bY, 0, e.bT, b.dashSpeed); else e.dKey = null; }
      if (D && D.walls) for (const w of D.walls) o.push({ id: w, kind: '触须', src: w, t0: w.k >= 1 ? 0 : D.t, t1: w.k >= 1 ? w.left : D.t + 3.6, in: (a, b) => D.gapTo(w, { x: a, y: b }) <= p.radius * 0.6 });
      if (D && D.pods) for (const q of D.pods) if (!q.lit) circle(q, '孢子', q, q.x, q.y, 48, 0, q.life);
      const G = g.terrain, k = G && G.rules.kind;
      if (k === 'vent' || k === 'pillar' || k === 'spore') for (const t of G.tiles) { if (t.state === 'warn') { circle(t.dKey || (t.dKey = {}), '地形', t, t.x, t.y, t.r, t.left, t.left); } else t.dKey = null; if (k === 'spore' && t.state === 'idle') circle(t, '孢子地', t, t.x, t.y, G.rules.near + 2, 0, 9); }
      for (const d of o) { if (!seen.has(d.id)) seen.set(d.id, { at: now, fresh: true }); d.first = seen.get(d.id); }
      return o;
    };
    // 每一步只留那一刻真会伤人的：前后各宽 0.1 秒，免得刚好落在两步中间
    const layers = (ds, safe) => Array.from({ length: N + 1 }, (_, n) => { const t = n * DT; return t < safe ? [] : ds.filter((d) => t > d.t0 - DT * 0.95 && t < d.t1 + DT * 0.95); });
    const bad = (l, x, y, t) => { for (let i = 0; i < l.length; i++) if (l[i].in(x, y, t)) return true; return false; };
    // 搜路：返回往哪走，走不掉返回 null
    const grid = Array.from({ length: N + 1 }, () => new Int8Array(SIDE * SIDE)), mark = new Uint32Array(SIDE * SIDE), ok = new Uint8Array(SIDE * SIDE); let stamp = 0;
    const plan = (ds, want, safe) => {
      let cur = [[0, 0]]; const L = layers(ds, safe);
      for (let n = 1; n <= N; n++) {
        const next = [], G = grid[n], t = n * DT, l = L[n], sh = l.filter((d) => d.shot); stamp++;
        // 先把「原地不动」的都登记上，再登记走过来的：倒推时就会早早走到、在那儿等，不会拖到最后一刻才动身
        for (const from of [0, 1]) for (const [a, b] of cur) for (let s = from; s < (from ? STEPS.length : 1); s++) { const i = a + STEPS[s][0], j = b + STEPS[s][1], k = (i + W) * SIDE + j + W; if (mark[k] === stamp) continue; if (sh.length && bad(sh, p.x + (a + i) / 2 * C, p.y + (b + j) / 2 * C, t - DT / 2)) continue; /* 子弹快，半步也查 */ mark[k] = stamp; if (bad(l, p.x + i * C, p.y + j * C, t)) continue; G[k] = s; next.push([i, j]); }
        if (!next.length) return { n };
        cur = next;
      }
      let best = null, bd = 1e18;
      for (const [i, j] of cur) { const d = (p.x + i * C - want.x) ** 2 + (p.y + j * C - want.y) ** 2 + (i * i + j * j) * C * C * 0.1; if (d < bd) { bd = d; best = [i, j]; } }
      let [i, j] = best, s = 0;
      for (let n = N; n >= 1; n--) { s = grid[n][(i + W) * SIDE + j + W]; i -= STEPS[s][0]; j -= STEPS[s][1]; }
      return { dir: { x: STEPS[s][0] / 3, y: STEPS[s][1] / 3 } };
    };
    const free = (ds, vx, vy, safe) => { const L = layers(ds, safe); for (let n = 1; n <= N; n++) for (const h of [0.5, 0]) if (bad(L[n], p.x + vx * (n - h) * DT, p.y + vy * (n - h) * DT, (n - h) * DT)) return false; return true; };
    let dir = { x: 0, y: 0 }; g.inputCtl.getDirection = () => dir;
    T.fight = (id, hp, secs, react, extra, far = 260) => {
      const began = performance.now(); g.run.revives = 0; g.run.over = false; p.alive = true; p.invuln = 0; p.slowT = 0;
      const o = { hits: {}, hurt: 0, traps: [], warn: {}, slack: {}, seen: {}, revives: 0 }; let e = null, spin = 1, trapped = 0, landT = 3, born = 0, dieAt = 9 * 60;
      seen.clear(); now = 0;
      p.takeDamage = (n, kind, from, at) => { if (p.invuln > 0 || !p.alive) return false; if (kind === 'contact' && !(at && (at.dashing || (at === e && B.driver && B.driver.state === 'rush')))) return false; const key = `${kind}:${from}`; if (now - (o['_' + key] ?? -9) > 0.5) { o.hits[key] = (o.hits[key] || 0) + 1; o.hurt += n; } o['_' + key] = now; return true; };
      g.enemies.releaseAll(); if (B.boss || B.driver) { B.boss = null; B.update(0); } // 上一段没落下的圈、没飞完的弹都收掉
      for (const s of B.slams) { s.t = -1; s.fill.setVisible(false); s.ring.setVisible(false); } for (const s of B.shots) s.life = 0; for (const q of B.pools) q.life = 0; B.later.length = 0; B.pullT = 0; B.blinkT = -1; if (g.land) g.land.clear(); if (g.behaviors) for (const s of g.behaviors.shots) s.life = 0;
      B.schedule = [{ at: 0, id, final: true }]; B.bossIndex = 0; if (id) { B.spawnBoss(id); e = B.boss; e.maxHp = 1e9; e.x = p.x + 300; e.y = p.y; }
      if (extra) extra(o);
      for (let f = 0; f < secs * 60; f++) {
        if (e) { e.hp = e.maxHp * hp; if (e.dead) break; }
        if (e && g.land && g.land.cfg && now >= landT) { landT += 15; g.land.place(); const G = g.terrain, cx = G.tiles.reduce((a, t) => a + t.x, 0) / G.tiles.length - (e.x + p.x) / 2, cy = G.tiles.reduce((a, t) => a + t.y, 0) / G.tiles.length - (e.y + p.y) / 2; for (const t of G.tiles) { t.x -= cx; t.y -= cy; } }
        const eyes = list(); // 每一帧都认一遍，画出来的时间才准
        if (e && f >= dieAt && (eyes.some((d) => !d.shot && d.t0 > 0.2) || f > dieAt + 300)) { dieAt = dieAt < 900 ? 17 * 60 : 1e9; p.alive = false; g.run.over = true; if (g.revive()) o.revives++; g.scene.pause(); born = now; } // 正画着圈的时候倒下再复活
        if (f % 6 === 0) {
          const all = eyes, ds = all.filter((d) => now - d.first.at >= react), safe = Math.max(0, p.invuln || 0);
          for (const d of all) if (d.first.fresh) { d.first.fresh = false; o.seen[d.kind] = (o.seen[d.kind] || 0) + 1; if (!d.shot && d.kind !== '孢子' && d.kind !== '孢子地' && d.t0 > 0) { // 预警多久、站在里面的话走出来要多久
            const w0 = d.t0 + now - d.first.at; o.warn[d.kind] = Math.min(o.warn[d.kind] ?? 9, +w0.toFixed(2)); if (d.in(p.x, p.y, d.t0)) { let need = 9; for (let a = 0; a < 24; a++) for (let r = 6; r < need * 230 && r < 700; r += 6) if (!d.in(p.x + Math.cos(a * 0.2618) * r, p.y + Math.sin(a * 0.2618) * r, d.t0)) { need = r / 230; break; } o.slack[d.kind] = Math.min(o.slack[d.kind] ?? 9, +(w0 - need).toFixed(2)); } } }
          const a = e ? Math.atan2(p.y - e.y, p.x - e.x) : 0, D = e ? Math.hypot(p.x - e.x, p.y - e.y) : 0, b = a + spin * 0.5, want = e ? { x: e.x + Math.cos(b) * far, y: e.y + Math.sin(b) * far } : { x: p.x, y: p.y };
          const wx = want.x - p.x, wy = want.y - p.y, L = Math.hypot(wx, wy) || 1, k = e && (D < far - 60 || D > far + 70) ? 1 : e ? 0.6 : 0, V = 230 * (p.slowT > 0 ? 1 - (p.slowMul || 0) : 1); C = V * DT / 3; // 被冰弹减速时走得慢
          if (free(ds, wx / L * V * k, wy / L * V * k, safe)) { dir = { x: wx / L * k, y: wy / L * k }; trapped = 0; }
          else { const r = plan(ds, want, safe); if (r.dir) { dir = r.dir; trapped = 0; } else { if (!trapped) { const now0 = plan(all, want, safe); o.traps.push({ t: +now.toFixed(1), left: +(r.n * DT).toFixed(1), revived: born > 0 && now - born < 4, kinds: [...new Set(ds.filter((d) => d.t0 < 2.3).map((d) => d.kind))].join('+') || '—', all: !!now0.dir }); } trapped = 1; } }
          if (Math.floor(now / 11) % 2) spin = -1; else spin = 1;
        }
        now += 1 / 60; g.snapT = 1e9; g.step(0, 1000 / 60);
      }
      for (const k of Object.keys(o)) if (k[0] === '_') delete o[k];
      o.hurt = Math.round(o.hurt); o.ms = Math.round(performance.now() - began); if (e) { g.enemies.releaseAll(); B.boss = null; }
      return o;
    };
  });
};
const REACT = 0.25, NAMES = { 1: 'golem', 2: 'tidejelly', 3: 'magmafiend', 4: 'frostwitch', 5: 'stormlord', 6: 'broodmother', 7: 'voideye' };
// 单单一招画出来的圈就走不掉 = 招的问题；几样叠在一起、只有一种站位碰上 = 站位的问题（弹幕本来就是好几颗，算叠在一起）
const alone = (kinds) => !kinds.includes('+') && kinds !== '弹' && kinds !== '—';
try {
  await begin(1, []);
  R.self = await page.evaluate((react) => { const { T } = window, B = T.g.bosses, one = (radius, warn) => T.fight(null, 1, 2, react, () => B.telegraph(T.p.x, T.p.y, { radius, warn, damage: 1 }, false)); return { big: one(300, 0.5), small: one(100, 1) }; }, REACT);
  A(R.self.big.traps.length > 0 && Object.keys(R.self.big.hits).length === 1 && R.self.small.traps.length === 0 && !Object.keys(R.self.small.hits).length, `先试假圈 ${JSON.stringify(R.self)}`);
  // 反例：石巨人那一拳改回 0.8 秒，两种站位都要报走不掉（T-136 修的就是它）
  await begin(1, ['golem']);
  R.old = await page.evaluate(async (react) => { const { GOLEM } = await import('./src/config/bosses.js'), was = GOLEM.fist.warn; GOLEM.fist.warn = 0.8; const o = [260, 380].flatMap((far) => window.T.fight('golem', 1, 14, react, null, far).traps.map((x) => x.kinds)); GOLEM.fist.warn = was; return o; }, REACT);
  A(R.old.some(alone), `反例：0.8 秒的一拳自己就走不掉 ${JSON.stringify(R.old)}`);
  for (const [stage, id] of Object.entries(NAMES)) for (const trials of [[], ['golem', 'land']]) {
    await begin(+stage, trials);
    for (const hp of [1, 0.3]) for (const far of [260, 380]) { // 两种站位：贴近打、拉开打
      const o = await page.evaluate(([id, hp, react, far]) => window.T.fight(id, hp, 25, react, null, far), [id, hp, REACT, far]), c = { stage: +stage, id, moves: trials.length ? 'new' : 'old', hp, far, ...o };
      R.cases.push(c); console.error(JSON.stringify(c));
      const pair = R.cases.filter((x) => x.id === id && x.moves === c.moves && x.hp === hp);
      A(c.traps.length <= 1 && !c.traps.some((x) => alone(x.kinds)) && !(pair.length === 2 && pair.every((x) => x.traps.length)), `第 ${stage} 关 ${id} ${c.moves} 血 ${hp}：走不掉 ${JSON.stringify(pair.map((x) => [x.far, x.traps]))}`);
      A(Object.keys(c.seen).length > 0, `第 ${stage} 关 ${id} ${c.moves} 出过招 ${JSON.stringify(c.seen)}`);
    }
  }
} catch (e) { S.errs.push('THROW ' + (e.stack || e)); }
await S.finish(R);
