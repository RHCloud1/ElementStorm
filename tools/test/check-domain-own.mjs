// 主线领域补测（T-164 / T-165）：首关第一次提前的条件；领域不触发自己、不给自己充能（九系 × 纯系 / 逆转 / 再临 / 展开中读档）；四种毒的伤害从哪来。
// 用法（CI：tools/test/ci.sh）：node check-domain-own.mjs [url] [outDir]
/**
 * @module M06
 * @feature ES-DOMAIN-02.t2
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M06/ES-DOMAIN-02, tools/test/lib/sandbox.js
 * @verify tools/test/check-domain-own.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const ELS = ['fire', 'water', 'wind', 'thunder', 'ice', 'poison', 'void', 'light', 'earth'];
const errs = [], R = {};
const prep = (page) => page.evaluate(() => {
  const { T } = window, { g } = T;
  T.S = g.storm; T.still(); g.player.stats.critChance = 0; T.S.choose = () => { T.S.settings = false; };
  T.set = (main, sub = null, trait = null, mode = 2) => { if (T.S.act) T.S.finish(); T.S.echoWait = 0; Object.assign(T.S.d, { main, sub, trait, mode, known: [...new Set([main, sub].filter(Boolean))] }); T.S.times = [1e9, 1e9, 1e9]; T.S.due = false; T.S.charge = 0; T.S.cast = false; };
  T.ring = (n = 14, r = 150, hp = 1e6) => { g.enemies.releaseAll(); return Array.from({ length: n }, (_, i) => T.mob(Math.cos(i * 6.283 / n) * r, Math.sin(i * 6.283 / n) * r, { hp })); };
  // 盯住「主规则的待结算伤害」是被哪一类伤害喂大的：技能直接命中 / 领域本体命中（只有初踩毒潭允许）/ 领域追加 / 跳伤
  T.watch = () => {
    const c = { skill: 0, seed: 0, extra: 0, dot: 0, charge: 0, n: {}, eff: {}, seeds: new Map() }; let last = null, before = 0;
    // 这个监听比主规则的先登记、先执行：所以一笔伤害喂没喂进去，要到下一笔来的时候看；中间结算清空过就是 0，不算
    const look = () => { const rule = T.S.act && T.S.act.primaryRule; let sum = 0; if (rule) for (const r of rule.rows.values()) sum += r.power; if (last && sum > before + 1e-6) { c[last.k]++; if (last.k === 'seed') c.seeds.set(last.id, (c.seeds.get(last.id) || 0) + 1); } before = sum; };
    const off = g.combat.bus.on('damage', ({ e, direct, eff, src }) => {
      const own = String(src || '').startsWith('风暴 · '), k = direct ? (own ? 'seed' : 'skill') : own ? 'extra' : 'dot';
      c.n[k] = (c.n[k] || 0) + 1; c.eff[k] = (c.eff[k] || 0) + eff;
      look(); last = { k, id: T.S.log.starts.length + '/' + e.serial };
      if (T.S.act && T.S.charge > 0) c.charge = Math.max(c.charge, T.S.charge);
    });
    return () => { look(); off(); const top = Math.max(0, ...c.seeds.values()); return { skill: c.skill, seed: c.seed, extra: c.extra, dot: c.dot, charge: c.charge, top, n: c.n, eff: Object.fromEntries(Object.entries(c.eff).map(([k, v]) => [k, Math.round(v)])) }; };
  };
});
// ---- 一页：首关第一次（T-164） ----
const debut = async () => {
  const S = await sandbox(process.argv), { page, A } = S, o = (R.debut = {});
  const open = async (stage, cleared) => { await page.evaluate(async (cleared) => { const { Save } = await import('./src/systems/save.js'); Save.data.unlocked = 9; Save.data.best = cleared ? { 1: { cleared: true, time: 600, kills: 1, stars: 1 } } : {}; }, cleared); await S.start(['domain'], { stage, main: 'laser' }); await prep(page); };
  const rate = (r, mode = 0) => page.evaluate(({ r, mode }) => { const { T } = window, on = T.S.d.debut; T.set('light', null, null, mode); T.S.d.debut = on; if (r) T.ring(3, r); else T.g.enemies.releaseAll(); T.go(0.3); const c = T.S.charge; T.go(2); return +((T.S.charge - c) / 2).toFixed(2); }, { r, mode });
  const fire = (n, r, mode = 0) => page.evaluate(({ n, r, mode }) => { const { T } = window, on = T.S.d.debut; T.set('light', null, null, mode); T.S.d.debut = on; if (n) T.ring(n, r); else T.g.enemies.releaseAll(); T.S.high = T.S.fullT = 0; T.S.charge = 100; let t = 0; while (!T.S.act && t < 5) { T.go(0.1); t += 0.1; } const open = !!T.S.act, left = T.S.d.debut; if (T.S.act) T.S.finish(); T.S.d.debut = on; return { open, t: +t.toFixed(1), left, p: +T.S.pressure.toFixed(2) }; }, { n, r, mode });
  try {
    await open(1, false);
    o.on = await page.evaluate(() => window.T.S.d.debut); o.near = await rate(250); o.empty = await rate(0); o.seen = await rate(560); o.few = await fire(4, 190); o.none = await fire(0, 0); o.manual = await fire(4, 190, 1);
    o.late = await page.evaluate(() => { const { T } = window; T.set('light', null, null, 0); T.S.d.debut = true; T.ring(2, 180); T.S.high = T.S.fullT = 0; T.S.charge = 100; let t = 0; while (!T.S.act && t < 15) { T.go(0.1); t += 0.1; } const r = T.S.act ? +t.toFixed(1) : -1; if (T.S.act) T.S.finish(); T.S.d.debut = true; return r; }); // 身边只有一两只：满了 8 秒以后才放
    o.saved = await page.evaluate(() => window.T.snap().storm.domain.debut);
    await open(1, true); o.again = await page.evaluate(() => window.T.S.d.debut); o.againFew = await fire(4, 190); o.againNear = await rate(250);
    await open(4, false); o.four = await page.evaluate(() => window.T.S.d.debut);
    A(o.on === true && o.saved === true && o.near >= 2.05 && o.near <= 2.3 && o.empty < 1.2 && o.seen >= 2.05 && o.late > 8 && o.late < 10.5 && o.few.open && o.few.t < 1.5 && o.few.left === false && !o.none.open && !o.manual.open, `首关第一次 ${JSON.stringify(o)}`);
    A(o.again === false && o.four === false && !o.againFew.open && o.againNear < 1.6, `不是第一次就照旧 ${JSON.stringify(o)}`);
  } catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
  errs.push(...S.errs); await page.context().browser().close();
};
// ---- 两页：九系自触发 ----
const own = async (els) => {
  const S = await sandbox(process.argv), { page, A } = S;
  try {
    await S.start(['domain'], { stage: 1, main: 'laser' }); await prep(page);
    const r = await page.evaluate((els) => {
      const { T } = window, { S: D, g } = T, w = [...g.weapons.owned.values()][0], out = {};
      for (const el of els) for (const [name, sub, trait, secs] of [['纯', el, null, 8], ['再临', el, 'echo', 18], ['逆转', els[(els.indexOf(el) + 1) % els.length], 'echo', 13], ['读档', el, 'long', 8]]) {
        T.set(el, sub, trait, 2); const ring = T.ring(16, 160), stop = T.watch(); D.charge = 100; T.go(0.05);
        for (let t = 0; t < secs; t += 0.25) { if (name === '读档' && t === 3) { const s = JSON.parse(JSON.stringify(D.saveState())); D.finish(); D.loadState(s); } for (const e of ring.slice(0, 4)) w.hit(e, 40, T.p.x, T.p.y, 0, { small: true }); T.go(0.25); }
        out[`${el} ${name}`] = stop(); if (D.act) D.finish(); D.echoWait = 0;
      }
      return out;
    }, els);
    Object.assign((R.own = R.own || {}), r);
    for (const [k, v] of Object.entries(r)) {
      const pool = /poison/.test(k) || (/逆转/.test(k) && els[(els.indexOf(k.split(' ')[0]) + 1) % els.length] === 'poison');
      A(v.skill > 0 && v.extra === 0 && v.dot === 0 && v.charge === 0 && (pool ? v.top <= (/读档/.test(k) ? 2 : 1) : v.seed === 0), `自触发 ${k} ${JSON.stringify(v)}`);
    }
  } catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
  errs.push(...S.errs); await page.context().browser().close();
};
// ---- 一页：四种毒的来源，残留不充能 ----
const poison = async () => {
  const S = await sandbox(process.argv), { page, A } = S, o = (R.poison = {});
  try {
    for (const kind of ['普通毒', '融合毒', '领域毒', '领域毒加技能']) {
      await S.start(['domain'], { stage: 1, main: kind === '融合毒' ? 'laser' : 'trail' });
      if (kind === '融合毒') await page.evaluate(() => { const { T } = window; T.learn('light'); T.learn('poison'); T.fused = T.fuse('light+poison') || T.fuse('poison+light'); });
      const keep = kind !== '领域毒'; await page.evaluate((keep) => { if (keep) window.T.still = () => {}; }, keep); await prep(page);
      o[kind] = await page.evaluate((kind) => {
        const { T } = window, { S: D, g } = T; if (/领域/.test(kind)) T.set('poison', 'poison', null, 2); else { T.set('poison', null, null, 1); }
        const ring = T.ring(16, 120), stop = T.watch(); if (/领域/.test(kind)) D.charge = 100;
        const rows = () => [...g.combat.ledger.src].map(([k, v]) => [k, v.eff]); const before = new Map(rows());
        const walk = (secs) => { for (let i = 0; i < secs * 20; i++) { const a = g.run.time * 1.4; T.p.sprite.x += Math.cos(a) * 9; T.p.sprite.y += Math.sin(a) * 9; T.go(0.05); } }; // 绕圈走：毒沼要走动才铺
        walk(12); const during = stop(), stop2 = T.watch(); if (D.act) D.finish(); D.d.mode = 1; T.still(); for (const w of g.weapons.owned.values()) w.update = () => {};
        T.go(4); const after = stop2(); return { fused: T.fused, during: { n: during.n, eff: during.eff, seed: during.seed, extra: during.extra }, after: { n: after.n, eff: after.eff }, by: Object.fromEntries(rows().map(([k, v]) => [k, Math.round(v - (before.get(k) || 0))]).filter(([, v]) => v > 0)), left: ring.filter((e) => e.poison > 0).length };
      }, kind);
    }
    // 收场后残留的毒打死怪：不给下一次充能；技能打死的照给
    o.feed = await page.evaluate(() => {
      const { T } = window, { S: D, g } = T, q = {}; T.set('poison', 'poison', null, 2); T.ring(16, 120); D.charge = 100; T.go(3); const name = D.act.src.actName; D.finish(); D.d.mode = 1;
      for (const [k, src] of [['own', name], ['skill', '毒沼路径']]) { const ring = T.ring(6, 400); D.sample(); D.charge = 10; const k0 = g.run.kills; for (const e of ring) g.combat.damage(e, 1e9, { src }); D.sample(); q[k] = [g.run.kills - k0, +D.charge.toFixed(3)]; } return q;
    });
    A(o.feed.own[0] === 6 && o.feed.own[1] === 10 && o.feed.skill[0] === 6 && o.feed.skill[1] > 10, `残留不充能 ${JSON.stringify(o.feed)}`);
    A(o['融合毒'].fused && o['普通毒'].during.n.skill > 0 && o['领域毒加技能'].during.n.skill > 0 && Object.values(o).every((x) => !x.during || x.during.extra === 0), `四种毒 ${JSON.stringify(o)}`);
  } catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
  errs.push(...S.errs); await page.context().browser().close();
};
await Promise.all([debut(), own(ELS.slice(0, 5)), own(ELS.slice(5)), poison()]);
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
