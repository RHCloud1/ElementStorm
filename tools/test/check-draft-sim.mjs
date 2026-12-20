// 负责人 12-17 / 12-20：起始之外第一个学的元素没满级，之后（尤其融合以后）再也刷不出来，其他技能全满了也不出。
// 模拟整局选卡：真实 choices() → 按"像玩家"的随机策略选（觉醒 / 融合 / 专精组也会点开选一项）→ apply；隔几次存档续局一次。
// 每次升级检查：手上没满级、没被放逐的技能，候选里必须有它的升级卡；并统计每个技能连续多少次没出现在三张卡里。
// 用法（CI：check.yml only=check-draft-sim）：node check-draft-sim.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = { runs: [] };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  // 开很多局：能量不够会弹窗，测试里放开
  await page.evaluate(async () => {
    const { Energy } = await import('./src/systems/energy.js');
    Energy.canStart = () => true;
  });
  const mains = ['laser', 'flame', 'voidorb', 'chain', 'orbit', 'tornado', 'nova', 'trail', 'guard'];
  // 选卡策略：random = 随机（觉醒 / 融合组大概率点）；want-first = 第一个元素一出现就选（负责人会选它）；
  // skip-milestones = 第一个元素一出现就选，觉醒 / 融合 / 专精卡一直不点（这两格一直占着）
  const policies = (process.env.POLICY || 'random,want-first,skip-milestones').split(',');
  const perPolicy = Number(process.env.RUNS || 18);
  for (let run = 0; run < policies.length * perPolicy; run++) {
    const main = mains[run % mains.length];
    const policy = policies[Math.floor(run / perPolicy)];
    await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); if (!sm.isActive('Menu')) sm.start('Menu'); });
    await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.waitForTimeout(100);
    const ok = await page.evaluate((main) => { try { window.__ES.scene.getScene('Menu').startStage(1, true, main); return true; } catch (e) { return String(e); } }, main);
    if (ok !== true) { R.runs.push({ main, policy, skip: ok }); continue; }
    try {
      await page.waitForFunction((main) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.weapons.starter === main && g.weapons.owned.size === 1 && g.run && g.run.time < 1; }, main, { timeout: 20000, polling: 100 });
    } catch (e) { R.runs.push({ main, policy, skip: 'no start' }); continue; }
    R.runs.push(await page.evaluate(async ({ run, main, policy }) => {
      const { snapshot, restore } = await import('./src/systems/run-save.js');
      const gs = window.__ES.scene.getScene('Game');
      gs.spawner.update = () => {};
      let seed = 12345 + run * 7919;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      const out = { main, policy, steps: 0, missing: [], gaps: {}, first: null, firstMaxAt: null, othersMaxAt: null, firstSeenAfter: 0, log: [] };
      const gap = {};
      const order = [];
      for (let step = 0; step < 120; step++) {
        const u = gs.upgrades, w = gs.weapons;
        // 不变量：手上没满级、没放逐的普通技能，候选里一定有它的升级卡
        const cands = u.candidates();
        for (const [key, inst] of w.owned) {
          if (key !== inst.id || inst.id === w.starter || inst.locked || inst.fused) continue;
          if (inst.level >= w.maxLevel(inst.id) || u.banned.has('weapon:' + inst.id)) continue;
          if (!cands.some((c) => c.kind === 'weapon' && c.id === inst.id)) {
            if (out.missing.length < 5) out.missing.push({ step, id: inst.id, level: inst.level, owned: [...w.owned].map(([k, i]) => `${k}=${i.id}${i.level}${i.fused ? '+' + i.fused : ''}${i.locked ? 'L' : ''}${i.spec ? 'S' : ''}`), consumed: [...w.consumed], banned: [...u.banned], log: out.log.slice(-12) });
          }
        }
        const picked = u.choices(3);
        // 连续没出现的次数（只算没满级的已学技能）
        for (const [key, inst] of w.owned) {
          if (key !== inst.id || inst.id === w.starter || inst.locked || inst.fused || inst.level >= w.maxLevel(inst.id)) { gap[inst.id] = 0; continue; }
          if (picked.some((c) => c.kind === 'weapon' && c.id === inst.id)) gap[inst.id] = 0;
          else { gap[inst.id] = (gap[inst.id] || 0) + 1; out.gaps[inst.id] = Math.max(out.gaps[inst.id] || 0, gap[inst.id]); }
        }
        // 第一个元素：什么时候满级；其他元素都满（或融合 / 专精）之后它还出现了几次
        const fi = out.first && w.owned.get(out.first);
        const othersDone = [...w.owned].every(([k, i]) => k !== i.id || i.id === w.starter || i.id === out.first || i.locked || i.fused || i.level >= w.maxLevel(i.id));
        if (fi && fi.level < w.maxLevel(fi.id) && othersDone && w.owned.size > 2) {
          if (out.othersMaxAt === null) out.othersMaxAt = step;
          if (picked.some((x) => x.kind === 'weapon' && x.id === out.first)) out.firstSeenAfter++;
        }
        const pick = (list) => list[Math.floor(rnd() * list.length)];
        const norm = picked.filter((x) => x.kind !== 'awaken' && x.kind !== 'fusion' && x.kind !== 'spec');
        const up = norm.filter((x) => x.kind === 'weapon');
        const aw = picked.find((x) => x.kind === 'awaken');
        const grp = picked.find((x) => x.kind === 'fusion' || x.kind === 'spec');
        const mine = out.first && picked.find((x) => x.kind === 'weapon' && x.id === out.first);
        let c = null;
        if (mine && policy !== 'random') c = mine;
        else if (aw && policy !== 'skip-milestones' && rnd() < 0.7) c = aw.routes ? { ...aw, route: pick(aw.routes).id } : aw;
        else if (grp && policy !== 'skip-milestones' && rnd() < 0.6) c = pick(grp.pairs || [grp]);
        else if (up.length && rnd() < 0.6) c = pick(up);
        else if (norm.length) c = pick(norm);
        if (!c) c = picked.find((x) => x.kind === 'heal') || picked[0];
        const r = u.apply(c);
        if (c.kind === 'weapon' && c.isNew) { order.push(c.id); if (!out.first) out.first = c.id; }
        out.log.push(`${step}:${c.kind}:${c.id}${c.material ? '+' + c.material : ''}${c.level ? ' L' + c.level : ''}${r === false ? ' (x)' : ''}`);
        out.steps++;
        if (out.first && out.firstMaxAt === null && w.levelOf(out.first) >= w.maxLevel(out.first)) out.firstMaxAt = step;
        // 隔 7 次存档续局一次（玩家经常退出再继续）
        if (step % 7 === 6) { const snap = JSON.parse(JSON.stringify(snapshot(gs))); restore(gs, snap); }
      }
      const w = gs.weapons;
      out.final = [...w.owned].map(([k, i]) => `${k}=${i.id}${i.level}${i.fused ? '+' + i.fused : ''}${i.locked ? 'L' : ''}${i.spec ? 'S' : ''}`);
      out.order = order;
      out.log = out.missing.length ? out.log : undefined;
      return out;
    }, { run, main, policy }));
  }
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
for (const r of R.runs) {
  if (r.skip) continue;
  A(!r.missing.length, `${r.main}：已学没满级的技能不在候选里 ${JSON.stringify(r.missing)}`);
  const worst = Math.max(0, ...Object.values(r.gaps));
  A(worst <= 6, `${r.main}：有技能连续 ${worst} 次没出现 ${JSON.stringify({ gaps: r.gaps, first: r.first, final: r.final })}`);
}
R.summary = R.runs.map((r) => r.skip ? `${r.policy} ${r.main} skip ${r.skip}` : `${r.policy} ${r.main} first=${r.first} firstMaxAt=${r.firstMaxAt} othersMaxAt=${r.othersMaxAt} seenAfter=${r.firstSeenAfter} gaps=${JSON.stringify(r.gaps)} final=${r.final.join(' ')}`);
// 每种策略：第一个元素最长连续没出现、没满级就结束的局数
R.byPolicy = {};
for (const r of R.runs) {
  if (r.skip) continue;
  const b = R.byPolicy[r.policy] || (R.byPolicy[r.policy] = { runs: 0, firstWorstGap: 0, firstNeverMaxed: 0, othersWorstGap: 0 });
  b.runs++;
  b.firstWorstGap = Math.max(b.firstWorstGap, r.gaps[r.first] || 0);
  for (const [id, g] of Object.entries(r.gaps)) if (id !== r.first) b.othersWorstGap = Math.max(b.othersWorstGap, g);
  if (r.firstMaxAt === null) b.firstNeverMaxed++;
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
