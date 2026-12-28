// 后期性能与暂停恢复（T-154，手动跑，不进全套）：现在这一版，软件渲染（没有显卡）。只能看哪一块最费、会不会越开越多，不代表手机。
//   场景（怪都打不死、一直在动）：quiet 60 只 + 两个技能 / fuse 150 只 + 三组融合 + 两个觉醒 / storm 再加一场元素风暴 / full 260 只 + 融合 + 风暴 + 64 发敌方子弹（满额）
//   每个场景分开记：first 换上配装后头 4 秒（第一次画、第一次传图）和 steady 之后 SEG 秒
//     帧间隔中位数 / P95 / 最大、超过 50 毫秒的占比；一帧里算逻辑几毫秒、画几毫秒；各系统各几毫秒（从高到低）
//   连开十二局，每局都走 full：清完垃圾后的贴图、对象、监听、内存
//   暂停：在 storm 里暂停 3 秒再继续、切后台 3 秒再回来，各三次：局内时间、风暴剩余、技能冷却停没停；回来第一帧走了多少
// 用法（balance.yml，groups=perf ids=late）：node perf-late.mjs [url] [outDir] [每段秒数=5]
/**
 * @module M09
 * @feature ES-PERF-08
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 记录，不改战斗和数值；软件渲染单列，不当手机的数
 * @depends GameScene.step, systems/storm, systems/trio-art, scenes/PauseScene
 * @verify 本文件
 * @evidence docs/design-v3/perf-late.md
 * @completed pending
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.', SEG = +(process.argv[4] || 5);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
const R = { seg: SEG, scenes: [], restarts: [], pause: [], errors: [] };
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => R.errors.push(String(e.stack || e)));
const PAIRS = ['fire+ice', 'thunder+void', 'water+wind'];
const begin = async () => {
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; Save.data.trials = ['storm', 'land', 'clear', 'links', 'grow']; const sc = window.__ES.scene, g = sc.getScene('Game'); g.__old = g.run; for (const k of ['Hud', 'Pause', 'LevelUp', 'ActiveTip']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); (sc.isActive('Game') || sc.isPaused('Game') ? g : sc.getScenes(true)[0]).scene.start('Game', { stage: 1, main: 'flame', seed: 4242 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run !== g.__old && g.weapons && g.run.time > 0.05; }, null, { timeout: 90000, polling: 50 });
  await page.evaluate(async () => {
    const g = window.__ES.scene.getScene('Game'), p = g.player, { pairByKey } = await import('./src/config/fusions.js'), { STORM } = await import('./src/config/storm.js');
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.bosses.schedule = null; g.openLevelUp = () => {}; g.openRelic = () => {}; g.pickups.update = () => {}; if (g.encounters) g.encounters.update = () => {}; g.snapT = 1e9; p.stats.maxHp = p.hp = 1e9; p.takeDamage = () => {};
    let t = 0; g.inputCtl.getDirection = () => { t++; return { x: Math.cos(t / 40), y: Math.sin(t / 40) }; };
    const ids = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };
    window.P = {
      g, build(keys) { const w = g.weapons; for (const i of w.owned.values()) i.destroy(); w.owned.clear(); w.consumed.clear(); if (w.kept) { w.kept.destroy(); w.kept = null; } for (const key of keys) { const pair = pairByKey(key); for (const el of pair.els) if (!w.owned.has(ids[el])) { w.add(ids[el]); w.owned.get(ids[el]).level = 5; } w.fuse(pair.host, ids[pair.els.find((el) => ids[el] !== pair.host)], pair); w.consumed.clear(); } },
      crowd(n) { g.enemies.releaseAll(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 6, r = 110 + (i % 40) * 9, e = g.enemies.spawn(['slime', 'bat', 'beetle'][i % 3], p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1); if (!e) break; e.hp = e.maxHp = 1e12; e.speed = 60; e.kbResist = 1; } },
      shots() { for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, e = g.enemies.spawn('toad', p.x + Math.cos(a) * 330, p.y + Math.sin(a) * 330, 1); if (e) { e.hp = e.maxHp = 1e12; e.kbResist = 1; } }  window.TOAD = () => g.enemies.list.find((e) => e.def && e.def.behavior && e.def.behavior.speed && e.def.name && e.active !== false && /蟾/.test(e.def.name));
        // 毒蟾自己凑不满：每帧把空出来的补上，一直保持 64 发满额（子弹打不死人，血是 1e9）
        const B = g.behaviors, u = B.update; B.update = function (...x) { const e = window.TOAD(); if (e) for (let k = 0; k < 64 && B.shots.some((s) => s.life <= 0); k++) { const a = Math.random() * 6.283; B.shoot(e, { ...e.def.behavior, count: 1 }, Math.cos(a), Math.sin(a)); } return u.apply(this, x); }; },
      storm() { if (!g.storm || !g.storm.on) return false; const o = g.storm.spawnEye('thunder', STORM.tier); o.x = p.x; o.y = p.y; return true; },
      art() { const T = g.elementArt.trio, o = (window.ART = { draw: 0, up: 0, n: 0 }); if (!T) return; const d = T.draw; T.draw = function (...a) { if (T.tex && !T.tex.__w) { T.tex.__w = 1; const f = T.tex.refresh.bind(T.tex); T.tex.refresh = () => { const t = performance.now(); f(); o.up += performance.now() - t; }; } const t = performance.now(), u = o.up; d.apply(T, a); if (T.img && T.img.visible) { o.draw += performance.now() - t - (o.up - u); o.n++; } }; },
    };
    // 逐系统计时：包一层各系统的 update，嵌套的只算自己
    const T = (window.TIME = { sys: {}, step: 0, render: 0, n: 0 }), wrap = (o, k, name) => { if (!o || typeof o[k] !== 'function') return; const f = o[k]; o[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { T.sys[name] = (T.sys[name] || 0) + performance.now() - t; } }; };
    for (const k of ['player', 'enemies', 'weapons', 'combat', 'elementArt', 'storm', 'land', 'behaviors', 'xp', 'coins', 'actives', 'links', 'resonance', 'ward', 'character', 'codex']) wrap(g[k], 'update', k);
    wrap(g.enemies, 'drawBars', 'enemies.drawBars'); wrap(g, 'updateAmbient', 'ambient');
    const E = window.__ES.events, on = (ev, f) => { E.on(ev, f); g.events.once('shutdown', () => E.off(ev, f)); };
    let a = 0, b = 0; on('prestep', () => { a = performance.now(); }); on('poststep', () => { T.step += performance.now() - a; T.n++; }); on('prerender', () => { b = performance.now(); }); on('postrender', () => { T.render += performance.now() - b; });
    window.awaken = (list) => { for (const id of list) { if (!g.weapons.owned.has(id)) g.weapons.add(id); g.weapons.owned.get(id).level = 5; } };
  });
};
const build = (name) => page.evaluate(([name, pairs]) => {
  const P = window.P, n = { quiet: 60, fuse: 150, storm: 150, full: 260 }[name];
  P.build(name === 'quiet' ? [] : pairs); window.awaken(name === 'quiet' ? ['flame', 'laser'] : ['laser', 'guard']);
  P.crowd(name === 'full' ? n - 12 : n); if (name === 'full') P.shots(); // 敌人上限 260：给 12 只毒蟾留位置，不然放不进来
  if (name === 'storm' || name === 'full') P.storm(); P.art();
  return P.g.enemies.list.length;
}, [name, PAIRS]);
const span = async (ms) => {
  await page.evaluate(() => { const Q = (window.Q = { d: [], last: null }), T = window.TIME; T.sys = {}; T.step = T.render = T.n = 0; if (window.ART) window.ART.draw = window.ART.up = window.ART.n = 0; const f = (t) => { if (Q.stop) return; if (Q.last !== null) Q.d.push(t - Q.last); Q.last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await page.waitForTimeout(ms);
  return page.evaluate(() => { const Q = window.Q, T = window.TIME, g = window.P.g, A = window.ART; Q.stop = true; const d = Q.d.slice().sort((a, b) => a - b), q = (p) => (d.length ? +d[Math.min(d.length - 1, Math.floor(p * d.length))].toFixed(1) : null), n = Math.max(1, T.n), f = (x) => +(x / n).toFixed(2);
    return { frames: d.length, p50: q(0.5), p95: q(0.95), max: q(1), long: d.length ? Math.round(d.filter((x) => x > 50).length / d.length * 100) : null, step: f(T.step), render: f(T.render), art: A ? { draw: f(A.draw), up: f(A.up), n: f(A.n) } : null, top: Object.entries(T.sys).map(([k, v]) => [k, f(v)]).sort((a, b) => b[1] - a[1]).slice(0, 8), textures: Object.keys(window.__ES.textures.list).length, objects: g.children.list.length, enemies: g.enemies.list.length, shots: g.behaviors.shots.filter((x) => x.life > 0).length }; });
};
try {
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000 });
  for (const round of [1, 2]) for (const name of round === 1 ? ['quiet', 'fuse', 'storm', 'full'] : ['full', 'storm', 'fuse', 'quiet']) { // 倒着再来一遍，抵消机器忽快忽慢
    await begin(); await build(name);
    const r = { name, round, first: await span(4000), steady: await span(SEG * 1000) }; R.scenes.push(r); console.log(JSON.stringify(r));
  }
  for (const r of R.scenes) if (r.name === 'full' && r.steady.shots < 40) throw Error(`满屏敌弹那格只有 ${r.steady.shots} 发，不算数`);
  // 暂停、切后台
  const look = () => page.evaluate(() => { const g = window.P.g, o = g.storm; return { t: +g.run.time.toFixed(3), storm: o.act ? +o.act.left.toFixed(3) : null, eye: o.eye ? +o.eye.life.toFixed(3) : null, state: o.state, still: +g.ward.still.toFixed(3), cd: [...g.weapons.owned.values()].map((w) => (typeof w.timer === 'number' ? +w.timer.toFixed(3) : null)), n: g.enemies.list.length, objects: g.children.list.length }; });
  const hide = (on) => page.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await begin(); await build('storm'); await page.waitForTimeout(1500);
  if ((await look()).storm === null) throw Error('暂停那段：风暴没开起来，验不了它的时钟');
  await page.evaluate(() => { const g = window.P.g, s = g.step; window.steps = []; g.step = function (t, d) { window.steps.push(+Math.min(d / 1000, 0.05).toFixed(3)); if (window.steps.length > 400) window.steps.shift(); return s.call(this, t, d); }; });
  for (const how of ['pause', 'hide']) for (let i = 0; i < 3; i++) {
    if (how === 'pause') await page.evaluate(() => window.__ES.scene.getScene('Hud').openPause()); else await hide(true);
    await page.waitForTimeout(400);
    const a = await look(); await page.waitForTimeout(3000); const b = await look();
    if (how === 'hide') await hide(false);
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Pause'); return s?.sys.isActive() && s.cells; }, null, { timeout: 60000, polling: 50 });
    const r = await page.evaluate(() => new Promise((ok) => { const g = window.P.g, t0 = g.run.time; window.steps.length = 0; window.__ES.scene.getScene('Pause').resumeGame(); const w = () => (g.run.time > t0 ? ok({ jump: +(g.run.time - t0).toFixed(3), steps: window.steps.slice(0, 3) }) : requestAnimationFrame(w)); w(); }));
    R.pause.push({ how, i: i + 1, held: JSON.stringify(a) === JSON.stringify(b), a, b, ...r });
    await page.waitForTimeout(2500);
  }
  // 连开十二局
  let keys = null;
  for (let i = 0; i < 12; i++) {
    await begin(); await build('full'); await page.waitForTimeout(2500);
    { const now = await page.evaluate(() => Object.keys(window.__ES.textures.list)); if (keys) { const more = now.filter((k) => !keys.includes(k)), less = keys.filter((k) => !now.includes(k)); (R.tex ||= []).push({ game: i + 1, more, less }); console.log(`第 ${i + 1} 局 贴图 ${now.length} 多了 ${more.join(' ')} 少了 ${less.join(' ')}`); } keys = now; }
    R.restarts.push(await page.evaluate(() => { if (window.gc) { window.gc(); window.gc(); } const game = window.__ES, g = window.P.g, n = (e) => e.eventNames().reduce((a, k) => a + e.listenerCount(k), 0), hud = game.scene.getScene('Hud'); return { textures: Object.keys(game.textures.list).length, objects: g.children.list.length, hud: hud.children.list.length, bus: Object.values(g.bus.listeners).reduce((a, v) => a + v.length, 0), game: n(g.events), global: n(game.events), tweens: g.tweens.getTweens().length, heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) }; }));
  }
} catch (e) { R.errors.push('TEST: ' + String(e.stack || e)); }
await browser.close();
const cn = { quiet: '60 只 + 两个技能', fuse: '150 只 + 三组融合', storm: '再加元素风暴', full: '260 只 + 融合 + 风暴 + 64 发子弹' }, avg = (n, part, k) => { const l = R.scenes.filter((r) => r.name === n).map((r) => r[part][k]); return +(l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)).toFixed(1); };
const md = ['# 后期性能（软件渲染，不代表手机）', '', `每格两遍的平均，稳定段 ${SEG} 秒`, '', '| 场景 | 哪一段 | 帧间隔中位 | P95 | 最大 | 超过 50 毫秒 % | 逻辑 | 画 |', '|---|---|---|---|---|---|---|---|',
  ...Object.keys(cn).flatMap((n) => [['first', '刚换上 4 秒'], ['steady', '稳定']].map(([p, t]) => `| ${cn[n]} | ${t} | ${['p50', 'p95', 'max', 'long', 'step', 'render'].map((k) => avg(n, p, k)).join(' | ')} |`)), '', '## 稳定段各系统每帧几毫秒（第一遍）', '', ...R.scenes.filter((r) => r.round === 1).map((r) => `- ${cn[r.name]}：${r.steady.top.map(([k, v]) => `${k} ${v}`).join('、')}；新画面 ${JSON.stringify(r.steady.art)}；贴图 ${r.steady.textures}、对象 ${r.steady.objects}、子弹 ${r.steady.shots}、怪 ${r.steady.enemies}`), '',
  '## 连开十二局（第 1 局是热身）', '', '| 局 | 贴图 | 对象 | HUD 对象 | 总线监听 | 场景监听 | 全局监听 | 补间 | 内存 MB |', '|---|---|---|---|---|---|---|---|---|', ...R.restarts.map((r, i) => `| ${i + 1} | ${Object.values(r).join(' | ')} |`), '',
  '## 暂停和切后台', '', '| 方式 | 次 | 停着 3 秒里什么都没动 | 停前 → 停后 局内时间 | 回来第一帧走了 | 头三步 |', '|---|---|---|---|---|---|', ...R.pause.map((r) => `| ${r.how === 'pause' ? '暂停' : '切后台'} | ${r.i} | ${r.held ? '是' : '否'} | ${r.a.t} → ${r.b.t} | ${r.jump} | ${r.steps.join('、')} |`), ''].join('\n');
fs.writeFileSync(join(out, 'perf-late.md'), md); fs.writeFileSync(join(out, 'perf-late.json'), JSON.stringify(R, null, 1));
console.log(md);
if (R.errors.length) { console.log(JSON.stringify(R.errors)); process.exitCode = 1; }
