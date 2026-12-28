// 弱融合复测（T-152、T-153，手动跑，不进全套）：实验场固定步长，同一场景同一颗种子配对比。没有被动、天赋、词缀、研修、核心，角色是基础属性。
//   搭配（升级次数）：dual 两个满级技能（10）/ fused 融合（11）/ main 主角技能参与融合、按规则留在场上（11）/
//     dual+chain、fused+chain 再加一个满级电（15 / 16，用得上潮湿）/ dual+laser、fused+laser 再加一个满级光（15 / 16，和潮湿没关系）
//   场景：single 单体 2 万血 / clusters 两团 32 只 / clusters:move 边走边打 / charge 突进夹远程 / charge:move
//   每局 15 秒，记：伤害、击杀、清完、挨打（碰撞 / 子弹分开）、第一次挨打、没人管的秒数（身边 130 内有没被控住的怪）、没碰到过几只、活着的还剩几成血
//   三组各自的账：泥石流 下一浪出手时，上一浪推过的怪还在不在打得到的地方；沙尘暴 致盲和没致盲各挨多少、致盲挡掉多少次碰撞；暴风雨 潮湿盖住多少
//   泥石流多几组「~」：打开试验 mud（ES-MUD-01）的泥带，MUDS 里每个名字是一套参数，can = 正式写在 config/weapons.js 的那套
//   真空射线（light+void）同样多几组「~」：试验 gulp（ES-GULP-01），GULPS 里每个名字是一套参数
//   poison+void 只看站着不动 / 走动，毒沼有没有伤害
// 用法（balance.yml，groups=weak，ids=water+earth,wind+earth,wind+water,void+poison，seeds=12）：node fusion-weak.mjs [url] [outDir] [seeds] [pair]
/**
 * @module M10
 * @feature ES-WEAK-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读测量；同参数重跑结果相同；不改技能和参数
 * @depends systems/lab, weapons/weapon-manager.fuse retire, config/fusions PAIRS
 * @verify 本文件（同种子跑两遍对一次）
 * @evidence docs/design-v3/weak-fusions.md
 * @completed pending
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.', SEEDS = +(process.argv[4] || 12), PAIR = process.argv[5] || 'water+earth';
fs.mkdirSync(out, { recursive: true });
const errs = [], rows = [];
const MUDS = JSON.parse(process.env.MUDS || 'null') || { can: {} }, GULPS = JSON.parse(process.env.GULPS || 'null') || { can: {}, half: { keep: 0.5 }, fast: { every: 1.6 } };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 270, height: 480 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400)));
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { trial: true, stage: 1, main: 'laser', seed: 9, lab: { v: 1, scene: 'single', seed: 9, main: 'laser', char: 'wanderer', load: null } }); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.lab, null, { timeout: 60000, polling: 50 });
  return page;
};
const sim = async (page, job) => {
  await page.evaluate(async (job) => {
    const { startLab } = await import('./src/systems/lab.js'), F = await import('./src/config/fusions.js');
    window.__pair = F.PAIRS.find((p) => p.els.slice().sort().join('+') === job.pair.split('+').sort().join('+'));
    const g = window.__ES, gs = g.scene.getScene('Game');
    window.__old = gs.lab;
    g.loop.wake();
    startLab(gs, { v: 1, scene: job.scene, seed: job.seed, main: job.main, char: 'wanderer', terrain: false, load: { weapons: job.weapons.map((id) => ({ id, level: 5, formVer: 2 })), consumed: [], passives: [] } });
  }, job);
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Game'); return s.sys.isActive() && s.lab && s.lab !== window.__old; }, null, { timeout: 60000, polling: 20 });
  return page.evaluate(async (job) => {
    const { Rng } = await import('./src/core/rng.js');
    const g = window.__ES, gs = g.scene.getScene('Game'), p = gs.player, W = gs.weapons;
    g.loop.sleep();
    const { WEAPONS } = await import('./src/config/weapons.js'), M = (window.__mud0 ||= { ...WEAPONS.mudslide.mud });
    Object.assign(WEAPONS.mudslide.mud, M, job.mud || {});
    const G = (window.__gulp0 ||= { ...WEAPONS.vacuum.gulp }); Object.assign(WEAPONS.vacuum.gulp, G, job.gulp || {});
    gs.run.trials = job.mud ? ['mud'] : job.gulp ? ['gulp'] : undefined;
    const early = gs.run.time; // 接手前实时跑掉的（应该很短，写进结果）
    if (job.arm !== 'dual' && !job.arm.startsWith('dual+')) {
      const host = W.owned.get(window.__pair.host), mat = [...W.owned.values()].find((w) => w !== host && job.pairIds.includes(w.id));
      if (job.arm !== 'main') W.starter = null;
      W.fuse(host.id, mat.id, window.__pair);
      gs.resonance.refresh();
    }
    Rng.seed(job.seed * 7919 + 13); // 融合那一下可能抽过随机数：两边从同一处开始
    if (job.move) gs.inputCtl.getDirection = () => (gs.run.time < 1 ? { x: 0, y: 0 } : { x: Math.cos(gs.run.time * 0.7), y: Math.sin(gs.run.time * 0.7) });
    const inst = W.owned.get(window.__pair.result || window.__pair.host), D = 1 / 60, L = gs.enemies.list, S = { loose: 0, held: 0, alive: 0, blind: 0, wet: 0, covered: 0, hurtCovered: 0, hurtBare: 0, savedTouch: 0, react: {}, contact: 0, shot: 0, skill: 0, line: [] };
    const caught = (e) => e.frozen > 0 || e.stun > 0 || e.airborne > 0 || e.blindT > 0;
    let covered = false;
    gs.bus.on('hurt', (ev) => { S[ev.kind] = (S[ev.kind] || 0) + ev.amount; if (covered) S.hurtCovered += ev.amount; else S.hurtBare += ev.amount; });
    gs.bus.on('reaction', (ev) => { S.react[ev.id] = (S.react[ev.id] || 0) + 1; });
    // 泥石流：出下一浪的时候，回头看上一浪推过的怪
    const mud = { waves: 0, hits: 0, pushed: 0, dead: 0, far: 0, side: 0, reach: 0, again: 0 };
    if (inst && inst.id === 'mudslide' && job.arm !== 'dual') {
      let last = null;
      const launch = inst.launch;
      inst.launch = function () {
        launch.call(this);
        const w = [...(this.waves.active || [])].filter((x) => x.dist === 20).pop() || null, far = this.def.travel * this.reach + this.def.band;
        mud.waves++;
        if (last) for (const e of last) { mud.pushed++; if (e.dead) { mud.dead++; continue; } const dx = e.x - p.x, dy = e.y - p.y, r = Math.hypot(dx, dy); let a = Math.atan2(dy, dx) - (w ? w.angle : this.bestAngle()); a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); if (r > far) mud.far++; else if (a > this.def.halfAngle) mud.side++; else mud.reach++; }
        last = new Set();
        window.__lastSet = last;
      };
      const hit = inst.hit;
      const seen = new Set();
      inst.hit = function (e, ...a) { mud.hits++; if (seen.has(e)) mud.again++; seen.add(e); if (last) last.add(e); return hit.call(this, e, ...a); };
    }
    let t = performance.now(), n = 0;
    const hp0 = L.reduce((s, e) => s + e.maxHp, 0), next = (s) => S.line.push([s, L.filter((e) => !e.dead).length, Math.round(gs.lab.s.hurtSum), L.filter((e) => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 130).length, L.filter((e) => !e.dead && caught(e)).length]);
    while (gs.run.time < job.sec && gs.lab.s.clearAt === null) {
      let alive = 0, blind = 0, wet = 0, held = 0, loose = false, touch = false;
      for (const e of L) {
        if (e.dead) continue;
        alive++; const c = caught(e), d = Math.hypot(e.x - p.x, e.y - p.y);
        if (e.blindT > 0) { blind++; if (d < e.radius + p.radius && !(e.frozen > 0 || e.stun > 0 || e.airborne > 0) && !e.dashing) touch = true; }
        if (e.wet > 0) wet++;
        if (c) held++; else if (d < 130) loose = true;
      }
      covered = alive > 0 && blind / alive >= 0.5;
      S.alive += alive * D; S.blind += blind * D; S.wet += wet * D; S.held += held * D; if (loose) S.loose += D; if (covered) S.covered += D; if (touch && p.invuln <= 0) S.savedTouch += D;
      if (gs.run.time >= n) { next(n); n++; }
      t += 1000 / 60; g.scene.update(t, 1000 / 60);
    }
    const r = gs.lab.report(), left = L.filter((e) => !e.dead).map((e) => e.hp / e.maxHp).sort((a, b) => a - b), hp1 = L.filter((e) => !e.dead).reduce((s, e) => s + e.hp, 0), r2 = (x) => +x.toFixed(2);
    return {
      early: r2(early), time: r.time, live: [...W.live()].map((w) => w.id).join('+'), dealt: r.dealt, dps: r.dps, kills: r.kills, total: r.total, clearAt: r.clearAt, first: r.firstDealt,
      hurt: r.hurtSum, contact: Math.round(S.contact), shot: Math.round(S.shot + S.skill), firstHurt: r.firstHurt, untouched: r.total - r.targets, left: left.length ? r2(left[left.length >> 1]) : null, leftMin: left.length ? r2(left[0]) : null, hpGone: r2(1 - hp1 / hp0),
      loose: r2(S.loose), held: r2(S.held / Math.max(D, S.alive)), blind: r2(S.blind / Math.max(D, S.alive)), wet: r2(S.wet / Math.max(D, S.alive)), covered: r2(S.covered), hurtCovered: Math.round(S.hurtCovered), hurtBare: Math.round(S.hurtBare), savedTouch: r2(S.savedTouch),
      react: S.react, mud: mud.waves ? mud : null, patches: inst && inst.pool && inst.pool.size !== undefined ? inst.pool.size : null, line: job.seed <= 2 ? S.line : undefined,
    };
  }, job);
};
const med = (a) => { const b = a.filter((x) => x !== null && x !== undefined).sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[b.length >> 1] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : null; };
const f1 = (x) => (x === null ? '—' : String(+x.toFixed(x < 10 ? 2 : 0))), span = (a) => { const b = a.filter((x) => x !== null && x !== undefined); return b.length ? `${f1(med(b))}（${f1(Math.min(...b))}～${f1(Math.max(...b))}）` : '—'; };
let meta = null, md = '';
try {
  const pages = await Promise.all([0, 1, 2, 3].map(open));
  meta = await pages[0].evaluate(async (pair) => { const { PAIRS } = await import('./src/config/fusions.js'), { MAIN_WEAPONS } = await import('./src/config/mains.js'); const id = Object.fromEntries(MAIN_WEAPONS.map((m) => [m.el, m.id])), p = PAIRS.find((x) => !x.reserved && x.els.slice().sort().join('+') === pair.split('+').sort().join('+')); return { name: p.name, host: p.host, result: p.result || null, ids: p.els.map((e) => id[e]) }; }, PAIR);
  const poison = PAIR.includes('poison'), jobs = [];
  const ARMS = poison ? { dual: 10, fused: 11, main: 11 } : { dual: 10, fused: 11, main: 11, 'dual+chain': 15, 'fused+chain': 16, 'dual+laser': 15, 'fused+laser': 16 };
  if (PAIR === 'water+earth') for (const v of Object.keys(MUDS)) { ARMS[`fused~${v}`] = 11; if (v === 'can') { ARMS['main~can'] = 11; ARMS['fused+chain~can'] = 16; } }
  if (PAIR.split('+').sort().join('+') === 'light+void') for (const v of Object.keys(GULPS)) { ARMS[`fused~${v}`] = 11; if (v === 'can') ARMS['main~can'] = 11; }
  if (Object.keys(MUDS).length > 1 || PAIR.includes('light')) for (const a of Object.keys(ARMS)) if (a.endsWith('laser')) delete ARMS[a]; // 比参数的时候少跑几组
  const SCENES = poison ? ['single', 'single:move', 'clusters', 'clusters:move'] : ['single', 'clusters', 'clusters:move', 'charge', 'charge:move'];
  for (const s of SCENES) for (const arm of Object.keys(ARMS)) for (let seed = 1; seed <= SEEDS; seed++) {
    const [base, v] = arm.split('~'), add = base.split('+')[1];
    jobs.push({ pair: PAIR, pairIds: meta.ids, key: arm, arm: base, mud: v && PAIR === 'water+earth' ? MUDS[v] : null, gulp: v && PAIR !== 'water+earth' ? GULPS[v] : null, scene: s.split(':')[0], sceneKey: s, move: s.endsWith('move'), seed, sec: 15, main: base === 'main' ? (meta.result ? meta.host : meta.ids.find((id) => id !== meta.host)) : 'orbit', weapons: [...meta.ids, ...(add ? [add] : [])] });
  }
  jobs.push({ ...jobs[0], again: true }); // 同参数再来一遍：结果要一样
  let k = 0;
  await Promise.all(pages.map(async (page) => { while (k < jobs.length) { const j = jobs[k++]; rows.push({ scene: j.sceneKey, arm: j.key, seed: j.seed, again: j.again, ...(await sim(page, j)) }); } }));
  const twice = rows.find((r) => r.again), once = rows.find((r) => !r.again && r.scene === twice.scene && r.arm === twice.arm && r.seed === twice.seed);
  if (once.dealt !== twice.dealt || once.hurt !== twice.hurt) errs.push(`ASSERT: 同种子两遍不一样 ${once.dealt} / ${twice.dealt}，${once.hurt} / ${twice.hurt}`);
  const get = (s, a) => rows.filter((r) => !r.again && r.scene === s && r.arm === a).sort((x, y) => x.seed - y.seed);
  md = `# ${meta.name}（${PAIR}）\n\n每格 = ${SEEDS} 颗种子的中位数（最小～最大）。每局 15 秒，清完就停。\n`;
  for (const s of SCENES) {
    md += `\n## ${s}\n| 搭配（升级次数） | 伤害 | 击杀 | 清完（秒，几局清完） | 挨打 | 其中碰撞 | 第一次挨打 | 没人管的秒数 | 没碰到过 | 活着的剩几成血 | 控住占比 | 和双技能比：挨打差 | 伤害差 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
    const base = get(s, 'dual');
    for (const [a, cost] of Object.entries(ARMS)) { const R = get(s, a), c = R.map((r) => r.clearAt).filter((x) => x !== null), v = (key) => span(R.map((r) => r[key])), b = a.startsWith('fused+') ? get(s, a.split('~')[0].replace('fused', 'dual')) : base, diff = (key) => (a === 'dual' || a.startsWith('dual+') ? '—' : span(R.map((r, i) => r[key] - b[i][key]))); md += `| ${a}（${cost}） | ${v('dealt')} | ${v('kills')} / ${R[0].total} | ${span(c)}，${c.length} | ${v('hurt')} | ${v('contact')} | ${v('firstHurt')} | ${v('loose')} | ${v('untouched')} | ${v('left')} | ${v('held')} | ${diff('hurt')} | ${diff('dealt')} |\n`; }
  }
  md += `\n融合 + 一个技能的「差」是和 双技能 + 同一个技能 比。\n\n## 这一组自己的账\n| 场景 | 搭配 | 致盲占比 | 大半致盲的秒数 | 那时挨打 | 其余时间挨打 | 致盲挡掉的贴身秒数 | 潮湿占比 | 反应次数（合计） | 泥浪：推过几次 / 打死 / 推远了 / 偏到边上 / 还打得到 |\n|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const s of SCENES) for (const a of Object.keys(ARMS)) {
    const R = get(s, a), v = (key) => span(R.map((r) => r[key])), re = {}, m = { pushed: 0, dead: 0, far: 0, side: 0, reach: 0 };
    for (const r of R) { for (const [id, c] of Object.entries(r.react)) re[id] = (re[id] || 0) + c; if (r.mud) for (const key of Object.keys(m)) m[key] += r.mud[key]; }
    md += `| ${s} | ${a} | ${v('blind')} | ${v('covered')} | ${v('hurtCovered')} | ${v('hurtBare')} | ${v('savedTouch')} | ${v('wet')} | ${Object.entries(re).map(([id, c]) => `${id} ${c}`).join('、') || '—'} | ${m.pushed ? Object.values(m).join(' / ') : '—'} |\n`;
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
const key = PAIR.replace(/\W/g, '-');
fs.writeFileSync(`${out}/weak-${key}.md`, md);
fs.writeFileSync(`${out}/weak-${key}.json`, JSON.stringify({ pair: PAIR, meta, seeds: SEEDS, rows }));
console.log(md);
console.log(JSON.stringify({ n: rows.length, early: Math.max(0, ...rows.map((r) => r.early)), errors: errs }));
process.exit(errs.length ? 1 : 0);
