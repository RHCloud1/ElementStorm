// 黑洞吸力的四种规则放在同一群怪上比（ES-PULL-01；负责人 12-24：「感觉可以用万有引力公式来设计 或者你再评估一下 线性的也行 看看哪个效果比较好」）：
//   old 最初：外圈里到处一样大的力；touch 上一版：身体碰到中间的黑球（极寒奇点 = 冰环）才吸；gravity 平方反比；linear 直线减弱（config/pull.js）。
//   old / touch 用当时的吸力（满级 340），gravity / linear 用现在的（满级 260）。大小都用现在的，另外量一份当时的大小（plain5-88）。
// 12-24 晚起吸住的怪不占地方（ES-HOLE-01），现在四种规则量出来都比当时高；当时的数在 docs/design-pull-tenacity.md。
// 摆法：黑洞在主角右边 330，周围 270 以内均匀放 90 只同一种怪，全都朝主角走（走路速度、韧性都是它自己的），从展开推到黑洞消失。
//   got 掉进黑球的只数；half 吸够一半用了几秒；by 按一开始离黑洞多远分（黑球～0.6 / 0.6～0.8 / 0.8～1 倍外圈），各吸进去百分之几；
//   away 一开始在外圈里、最后走掉的百分比；bite 黑洞在的时候，外圈里还会咬人的怪平均几只（没被抓住的）
// 截图 pull-sheet.png：引力 / 直线各四个时刻（史莱姆），最后一行极寒奇点。只看不断言。用法（check.yml，only=balance-pull）：node balance-pull.mjs [url] [outDir] → JSON
/**
 * @module M03
 * @feature ES-PULL-01.m
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读：不写存档、不改数值
 * @depends weapons/black-hole.k, config/pull
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
// max = 两档觉醒 + 范围满 + 巨大化；max@1.6 = 觉醒「吸力」还是以前的 ×1.6 时
const HOLES = { plain1: { lv: 1, old: 28 }, plain5: { lv: 5, old: 340 }, 'plain5-88': { lv: 5, old: 340, h: 88 }, max: { lv: 5, awaken: true, area: true, old: 544 }, 'max@1.6': { lv: 5, awaken: true, area: true, mul: 1.6 }, ice: { lv: 5, ice: true, old: 340 } };
const FOES = [['slime', '史莱姆'], ['beetle', '甲壳虫'], ['gargoyle', '石像鬼'], ['slime', '精英史莱姆', 'elite'], ['golem', '石巨人', 'boss']];
const LAWS = ['old', 'touch', 'gravity', 'linear'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], rows = {}, pics = {};

const install = async () => {
  const { pairByKey } = await import('./src/config/fusions.js');
  const { routesOf } = await import('./src/config/mains.js');
  const { ENEMIES } = await import('./src/config/enemies.js');
  const { PULL, pullAt } = await import('./src/config/pull.js');
  const game = window.__ES, DT = 1000 / 60;
  let g, p, w;
  game.loop.sleep();
  const F = (window.__bp = { t: 1e6 });
  F.tick = () => { F.t += DT; game.scene.update(F.t, DT); };
  F.shot = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); return r.canvas.toDataURL('image/jpeg', 0.8); };
  // 每次都重开一局，互不影响
  const build = (H) => {
    game.scene.stop('Hud');
    game.scene.getScene('Game').scene.restart({ stage: 1, main: 'voidorb', trial: true, seed: 20261224 });
    F.t += 1000; game.scene.update(F.t, DT); F.tick();
    game.scene.stop('Hud');
    g = game.scene.getScene('Game'); p = g.player; w = g.weapons;
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => { g.xp.pending = 0; }; g.openRelic = () => {}; g.openActiveTip = () => { g.activeTip = null; };
    g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    p.takeDamage = () => false;
    g.enemies.releaseAll();
    let v = w.owned.get('voidorb');
    v.level = H.lv;
    if (H.awaken) for (const t of routesOf('voidorb')[0].tiers) v.awakenWith(t);
    if (H.ice) { w.add('orbit'); w.owned.get('orbit').level = 5; w.fuse('voidorb', 'orbit', pairByKey('ice+void')); v = w.owned.get('voidorb'); }
    if (H.area) { v.setAffix('giant'); g.upgrades.passives.set('area', 5); }
    g.upgrades.recalcPlayer();
    return v;
  };
  F.run = (H, law, [type, , rank], pic) => {
    const v = build(H);
    PULL.law = law === 'linear' ? 'linear' : 'gravity';
    const now = v.stats.pull * v.mod('pullMul', 1);
    if (law === 'old') v.hole.k = (d) => (d <= v.hole.R ? 1 : 0);
    if (law === 'touch') v.hole.k = (d) => (d <= v.hole.R * (H.ice ? 0.6 : 0.35) + 20 ? 1 : 0);
    v.timer = 1e9;
    const X = p.x + 330, Y = p.y;
    const shared = p.stats; p.stats = v.ownStats(shared); // 巨大化算进去
    v.spawn(0, X, Y);
    p.stats = shared;
    let b = null; v.pool.forEachActive((q) => { b = q; });
    b.x = b.tx = X; b.y = b.ty = Y; b.vx = b.vy = 0;
    if (H.h) b.r = H.h / v.def.horizon;
    if (law === 'old' || law === 'touch') b.pull *= H.old / now;
    if (H.mul) b.pull = v.stats.pull * H.mul;
    const h = b.r * v.def.horizon, core = h * 0.35, foes = [];
    const n = rank === 'boss' ? 6 : 90, TURN = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const d = 270 * Math.sqrt((i + 0.5) / n), a = i * TURN + 0.7;
      const e = g.enemies.spawn(type, X + Math.cos(a) * d, Y + Math.sin(a) * d, 1);
      if (!e) break;
      e.behavior = null; e.hp = e.maxHp = 1e9;
      if (rank) { const k = rank === 'boss' ? 70 : 50; g.enemies.setTenacity(e, k); if (rank === 'elite') { e.elite = true; e.frostMax = 3; e.frostFreeze = 1; } }
      foes.push({ e, d0: Math.hypot(e.x - X, e.y - Y), t: null });
    }
    v.open(b);
    b.vx = b.vy = 0;
    const got = [], shots = [];
    let bite = 0, k = 0, time = 0;
    const cam = g.cameras.main; cam.stopFollow(); cam.centerOn(X, Y);
    for (; b.life > 0.02 && k < 600; k++) {
      F.tick(); time += 1 / 60;
      for (const f of foes) {
        const d = Math.hypot(f.e.x - b.x, f.e.y - b.y);
        if (f.t === null && d <= core) { f.t = time; got.push(time); }
        if (d <= h && !(f.e.harmlessT > 0)) bite++;
      }
      if (pic && (k === 6 || k === 60 || k === 120 || k === 185)) shots.push(F.shot());
    }
    const inside = foes.filter((f) => f.d0 <= h);
    const pc = (a, c) => { const q = foes.filter((f) => f.d0 > h * a && f.d0 <= h * c); return q.length ? Math.round((q.filter((f) => f.t !== null).length / q.length) * 100) : null; };
    const half = got.length > n * 0.05 ? +(got.sort((x, y) => x - y)[Math.ceil(inside.length / 2) - 1] ?? NaN).toFixed(2) : null;
    return { row: { h: Math.round(h), inside: inside.length, got: got.length, half: Number.isNaN(half) ? null : half, by: [pc(0.35, 0.6), pc(0.6, 0.8), pc(0.8, 1)].join('/'), away: inside.length ? Math.round((inside.filter((f) => f.t === null).length / inside.length) * 100) : null, bite: +(bite / k).toFixed(1), tenacity: foes[0].e.tenacity, speed: ENEMIES[type].speed, life: +time.toFixed(1) }, shots };
  };
  F.profile = () => [0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1].map((x) => { const o = { at: x }; for (const l of ['gravity', 'linear']) { PULL.law = l; o[l] = +pullAt(x, 0.35, 1).toFixed(2); } PULL.law = 'gravity'; return o; });
};

const jobs = [];
for (const [hn, H] of Object.entries(HOLES)) for (const law of LAWS) for (const f of FOES) {
  if (hn === 'plain5-88' && (law === 'gravity' || law === 'linear')) continue; // 当时的大小只看当时的两种规则
  if (H.mul && law !== 'gravity') continue;
  jobs.push({ hn, H, law, f, pic: f[0] === 'slime' && !f[2] && ((hn === 'plain5' && (law === 'gravity' || law === 'linear')) || (hn === 'ice' && law === 'gravity')) });
}
const worker = async () => {
  const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'voidorb', trial: true, seed: 20261224 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 30000, polling: 100 });
  await page.evaluate(install);
  if (!rows.profile) rows.profile = await page.evaluate(() => window.__bp.profile());
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    try {
      const { row, shots } = await page.evaluate((x) => window.__bp.run(x.H, x.law, x.f, x.pic), j);
      ((rows[j.hn] = rows[j.hn] || {})[j.f[1]] = rows[j.hn][j.f[1]] || {})[j.law] = row;
      if (j.pic) pics[`${j.hn === 'ice' ? '极寒奇点 ' : ''}${j.law === 'linear' ? '直线' : '引力'}`] = shots;
    } catch (e) { errs.push(`${j.hn} ${j.law} ${j.f[1]}: ${String(e.stack || e).slice(0, 300)}`); }
  }
  await page.close();
};
try {
  await Promise.all([worker(), worker(), worker()]);
  const order = ['引力', '直线', '极寒奇点 引力'].filter((k) => pics[k]);
  const sheet = await browser.newPage({ viewport: { width: 4 * 370 + 10, height: order.length * 400 + 10 } });
  await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:18px sans-serif;padding:10px">${order.map((k) => `<div style="display:flex;gap:10px;margin-bottom:10px">${pics[k].map((s, i) => `<div><div style="height:24px">${k} ${['0.1', '1', '2', '3.1'][i]} 秒</div><div style="width:360px;height:360px;overflow:hidden"><img src="${s}" style="width:360px;margin-top:-140px"></div></div>`).join('')}</div>`).join('')}</body>`);
  await sheet.waitForTimeout(400);
  await sheet.screenshot({ path: `${out}/pull-sheet.png` });
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, rows }, null, 1));
