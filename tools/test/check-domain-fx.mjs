// 低特效档的领域背景画布长宽各减半（T-180，ES-PERF-03.h）：高、中两档照旧；打到一半换画质、来回切、退出续局、离开这一局，纹理不多建、不漏删，画面大小和位置不变，战斗和界面不受影响
// 用法（CI：tools/test/ci.sh）：node check-domain-fx.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-PERF-03.h
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/storm-celestial.js, systems/settings.js, systems/campaign-domain.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 开一个火领域，按顺序换画质，每换一次推几步、画一次，记下用的是哪张画布、多大、盖在哪
const run = (list) => page.evaluate(async (list) => {
  const { Settings } = await import('./src/systems/settings.js'), { Rng } = await import('./src/core/rng.js'), { T } = window, { g, p } = T, D = g.storm, game = window.__ES, out = [], t0 = g.run.time;
  if (!D.act) { T.still(); if (T.enc) T.enc.update = () => {}; p.invuln = 1e9; for (let i = 0; i < 12; i++) T.mob(Math.cos(i) * 160, Math.sin(i) * 200); Object.assign(D.d, { main: 'fire', sub: 'fire', trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; }
  const keys = () => Object.keys(game.textures.list).filter((k) => k.startsWith('storm-celestial')).sort();
  for (const fx of list) {
    Settings.setFx(fx); T.go(0.5); g.sys.events.emit('postupdate');
    const on = []; for (const [k, l] of D.art?.layers || g.elementArt.layers) if (k.startsWith('storm-celestial')) l.sprites.slice(0, l.used).forEach((s) => on.push({ k, w: Math.round(s.displayWidth), h: Math.round(s.displayHeight), dx: Math.round(s.x - g.cameras.main.worldView.centerX), dy: Math.round(s.y - g.cameras.main.worldView.centerY) }));
    const c = on[0] && game.textures.get(on[0].k).getSourceImage(), px = c ? c.getContext('2d').getImageData(0, 0, c.width, c.height).data : []; let ink = 0; for (let i = 3; i < px.length; i += 400) if (px[i] > 8) ink++;
    out.push({ fx, act: D.act && D.act.el, on, size: c && [c.width, c.height].join('x'), ink: px.length ? Math.round(ink / (px.length / 400) * 100) : 0, keys: keys() });
  }
  Settings.setFx('high'); return { out, rng: Rng.state(), hp: p.hp, t: +(g.run.time - t0).toFixed(2) };
}, list);
try {
  const start = () => S.start(['domain'], { stage: 3, main: 'flame', seed: 7 });
  await start(); const a = R.swap = await run(['high', 'mid', 'low', 'high', 'low', 'low', 'high']);
  for (const o of a.out) { const low = o.fx === 'low'; A(o.act === 'fire' && o.on.length === 1 && o.size === (low ? '380x660' : '760x1320') && o.on[0].w === 760 && o.on[0].h === 1320 && o.on[0].dx === 0 && o.on[0].dy === 0 && o.ink > 2, `${o.fx} ${JSON.stringify(o)}`); }
  A(a.out[1].keys.length === 1 && a.out.at(-1).keys.length === 2, `没切过低档只有一张，来回切也只有两张 ${JSON.stringify(a.out.map((o) => o.keys))}`);
  await start(); const b = R.high = await run(Array(7).fill('high')); A(a.rng === b.rng && a.hp === b.hp && a.t === b.t, `换画质不影响战斗 ${JSON.stringify([a.rng, b.rng, a.hp, b.hp, a.t, b.t])}`);
  await start(); await run(['high', 'low']); const snap = await page.evaluate(async () => { const { T } = window, D = T.g.storm; window.__old = window.__ES.textures.get('storm-celestial-Game'); Object.assign(D.d, { main: 'fire', sub: 'fire', trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; T.still(); for (let i = 0; i < 6; i++) T.mob(Math.cos(i) * 160, Math.sin(i) * 200); T.go(0.6); return T.snap(); });
  await S.start(['domain'], { resume: snap }); const left = await page.evaluate(() => { const t = window.__ES.textures; return [t.exists('storm-celestial-Game-half'), t.exists('storm-celestial-Game') && t.get('storm-celestial-Game') === window.__old]; }); // 续局时领域正开着，会马上建一张新的；旧的两张贴图都不能留（底下的画布引擎会回收再用，不算）
  R.back = await run(['low', 'high']); A(left.join() === 'false,false' && R.back.out[0].size === '380x660' && R.back.out[0].on.length === 1 && R.back.out[1].size === '760x1320', `离开以后删干净，续局照样能切 ${JSON.stringify([left, R.back.out])}`);
  // 低特效的火领域里站着四种重画过的怪（T-184）：都在、都在画，预警照样画出来，和高画质打出来的一样
  const four = async (fx) => { await S.start(['domain', 'foes'], { stage: 3, main: 'flame', seed: 7 }); return page.evaluate(async (fx) => {
    const { Settings } = await import('./src/systems/settings.js'), { Rng } = await import('./src/core/rng.js'), { T } = window, { g, p } = T, D = g.storm; Settings.setFx(fx); T.still(); if (T.enc) T.enc.update = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; p.invuln = 1e9; Rng.seed(5);
    const es = ['skate', 'priest', 'needler', 'stove'].map((type, i) => T.mob([-190, 190, -170, 170][i], [-260, -230, 230, 260][i], { type })); for (const e of es) e.speed = e.def.speed; /* 沙盒默认不让怪走，鳐扑下来要用速度 */ Object.assign(D.d, { main: 'fire', sub: 'fire', trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; let aim = 0;
    for (let i = 0; i < 90; i++) { T.go(1 / 30); if (es.some((e) => e.bState === 1)) aim++; } g.sys.events.emit('postupdate'); return { act: D.act && D.act.el, seen: es.map((e) => e.visible && !e.dead).join(), aim: aim > 10, end: [Rng.state(), p.hp, ...es.map((e) => [e.typeId, Math.round(e.hp), Math.round(e.x - p.x), Math.round(e.y - p.y), e.bState].join())].join('|') };
  }, fx); };
  R.four = [await four('high')]; await S.shot('domain-fx-high', 400); R.four.push(await four('low')); await S.shot('domain-fx-low', 400);
  { const [a, b] = R.four; A(a.act === 'fire' && b.act === 'fire' && a.seen === 'true,true,true,true' && b.seen === a.seen && a.aim && a.end === b.end, `四种怪同屏 ${JSON.stringify(R.four)}`); }
  await page.evaluate(async () => (await import('./src/systems/settings.js')).Settings.setFx('high'));
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
