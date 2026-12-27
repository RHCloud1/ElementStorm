// 双元素新画面的开销（T-135）：同一台机器、同一颗种子、同样的怪，v0.1.20（没有新画面，从 git 标签取文件）和现在的版本各跑两遍，次序 旧新新旧，抵消机器忽快忽慢。
//   场景   base 一群怪 + 没有新画面的融合；duoA 雪旋风 + 冥焰；duoB 深渊潮汐 + 蚀魂毒沼 + 敌弹；duoC 虚空雷链 + 雷暴旋风 + 敌弹 + 元素风暴
//   画质   高、低各一遍
//   记     帧间隔中位数、P95、超过 33 毫秒的占比；新版另记每帧画新画面用了几毫秒、上传整张画布用了几毫秒、一帧画了几次
//   重开   连开五局，每局把 13 组都画一遍，贴图数量变不变
// 软件渲染（没有显卡）：只能前后对比，不代表手机；上传画布在手机上是另一回事，要真机看。
// 用法（GitHub Actions balance.yml，groups=perf ids=duo）：node perf-duo.mjs [url] [outDir] [每段秒数=5]
/**
 * @module M09
 * @feature ES-PERF-07
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 记录，不改战斗和数值
 * @depends git 标签 v0.1.20, systems/trio-art, systems/storm
 * @verify tools/test/perf-duo.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.', SEG = +(process.argv[4] || 5), OLD = 'v0.1.20';
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(join(tmpdir(), 'es-perf-'));
try { execSync(`git rev-parse -q --verify ${OLD}^{commit}`, { stdio: 'ignore' }); } catch { execSync(`git fetch -q --depth=1 origin refs/tags/${OLD}:refs/tags/${OLD}`); }
execSync(`git -C "$(git rev-parse --show-toplevel)" archive ${OLD} www | tar x -C "${dir}"`, { shell: '/bin/bash' });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const oldFiles = (route) => { const p = decodeURIComponent(new URL(route.request().url()).pathname).replace(/\/$/, '/index.html'), f = join(dir, 'www', p); return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: MIME[extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); };
const SCENES = [['base', ['fire+wind', 'light+thunder']], ['duoA', ['ice+wind', 'fire+void']], ['duoB', ['void+water', 'poison+void'], { shots: 1 }], ['duoC', ['thunder+void', 'thunder+wind'], { shots: 1, storm: 1 }]];
const NEW13 = ['ice+thunder', 'poison+wind', 'earth+void', 'thunder+void', 'void+water', 'fire+ice', 'ice+wind', 'light+wind', 'earth+poison', 'thunder+wind', 'fire+void', 'void+wind', 'poison+void'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
const R = { seg: SEG, old: OLD, runs: [], restarts: null, errors: [] };

const open = async (old) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage();
  page.on('pageerror', (e) => R.errors.push(String(e.stack || e)));
  if (old) await page.route(url + '**', oldFiles);
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });
  return page;
};
const begin = async (page, trials = []) => {
  await page.evaluate(async (trials) => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = trials; const sc = window.__ES.scene, g = sc.getScene('Game'); g.__old = g.run; for (const k of ['Hud', 'Pause', 'LevelUp', 'ActiveTip']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); (sc.isActive('Game') || sc.isPaused('Game') ? g : sc.getScenes(true)[0]).scene.start('Game', { stage: 1, main: 'flame', seed: 4242 }); }, trials);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run !== g.__old && g.weapons && g.run.time > 0.05; }, null, { timeout: 60000, polling: 50 });
  await page.evaluate(async () => {
    const g = window.__ES.scene.getScene('Game'), p = g.player, { pairByKey } = await import('./src/config/fusions.js'), { STORM } = await import('./src/config/storm.js');
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.bosses.schedule = null; g.openLevelUp = () => {}; g.openRelic = () => {}; g.pickups.update = () => {}; if (g.encounters) g.encounters.update = () => {}; g.snapT = 1e9; p.stats.maxHp = p.hp = 1e9; p.takeDamage = () => {};
    let t = 0; g.inputCtl.getDirection = () => { t++; return { x: Math.cos(t / 40), y: Math.sin(t / 40) }; };
    const ids = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };
    window.P = {
      g, build(keys) { const w = g.weapons; for (const i of w.owned.values()) i.destroy(); w.owned.clear(); w.consumed.clear(); if (w.kept) { w.kept.destroy(); w.kept = null; } for (const key of keys) { const pair = pairByKey(key); for (const el of pair.els) if (!w.owned.has(ids[el])) { w.add(ids[el]); w.owned.get(ids[el]).level = 5; } w.fuse(pair.host, ids[pair.els.find((el) => ids[el] !== pair.host)], pair); w.consumed.clear(); } },
      crowd(n) { g.enemies.releaseAll(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 6, r = 110 + (i % 40) * 9, e = g.enemies.spawn(['slime', 'bat', 'beetle'][i % 3], p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1); if (!e) break; e.hp = e.maxHp = 1e12; e.speed = 60; e.kbResist = 1; } },
      shots() { for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, e = g.enemies.spawn('toad', p.x + Math.cos(a) * 330, p.y + Math.sin(a) * 330, 1); if (e) { e.hp = e.maxHp = 1e12; e.kbResist = 1; } } },
      storm() { if (!g.storm || !g.storm.on) return false; const o = g.storm.spawnEye('thunder', STORM.tier); o.x = p.x; o.y = p.y; return true; },
      art() { const T = g.elementArt.trio, o = (window.ART = { draw: 0, up: 0, n: 0 }); if (!T) return; const d = T.draw; T.draw = function (...a) { if (T.tex && !T.tex.__w) { T.tex.__w = 1; const f = T.tex.refresh.bind(T.tex); T.tex.refresh = () => { const t = performance.now(); f(); o.up += performance.now() - t; }; } const t = performance.now(), u = o.up; d.apply(T, a); if (T.img && T.img.visible) { o.draw += performance.now() - t - (o.up - u); o.n++; } }; },
    };
  });
};
const segment = async (page) => {
  await page.waitForTimeout(1500); // 热身
  await page.evaluate(() => { const A = window.ART; if (A) A.draw = A.up = A.n = 0; const Q = (window.Q = { d: [], last: null }); const f = (t) => { if (Q.last !== null) Q.d.push(t - Q.last); Q.last = t; if (!Q.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await page.waitForTimeout(SEG * 1000);
  return page.evaluate(() => { const Q = window.Q, A = window.ART; Q.stop = true; const d = Q.d.slice().sort((a, b) => a - b), q = (p) => +d[Math.min(d.length - 1, Math.floor(p * d.length))].toFixed(1); return { frames: d.length, p50: q(0.5), p95: q(0.95), slow: +(d.filter((x) => x > 33.4).length / d.length * 100).toFixed(1), draw: A && A.n ? +(A.draw / d.length).toFixed(2) : 0, up: A && A.n ? +(A.up / d.length).toFixed(2) : 0, per: A ? +(A.n / d.length).toFixed(2) : 0, textures: Object.keys(window.__ES.textures.list).length }; });
};

for (const fx of ['high', 'low']) for (const old of [true, false, false, true]) {
  const page = await open(old);
  await page.evaluate(async (fx) => { const { Settings } = await import('./src/systems/settings.js'); Settings.setFx(fx); }, fx);
  for (const [name, keys, o = {}] of SCENES) {
    await begin(page, o.storm ? ['storm'] : []);
    await page.evaluate(([keys, o]) => { const P = window.P; P.build(keys); P.crowd(140); if (o.shots) P.shots(); if (o.storm) P.storm(); P.art(); }, [keys, o]);
    const r = { fx, ver: old ? 'old' : 'new', scene: name, ...(await segment(page)) };
    R.runs.push(r); console.log(JSON.stringify(r));
  }
  await page.context().close();
}
{ // 重开五局
  const page = await open(false); R.restarts = [];
  for (let i = 0; i < 5; i++) {
    await begin(page);
    for (const k of NEW13) { await page.evaluate((k) => { const P = window.P; P.build([k]); P.crowd(30); }, k); await page.waitForTimeout(350); }
    R.restarts.push(await page.evaluate(() => { if (window.gc) window.gc(); const g = window.P.g; return { textures: Object.keys(window.__ES.textures.list).length, objects: g.children.list.length, heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) }; }));
  }
  await page.context().close();
}
await browser.close();
const mean = (l, k) => +(l.reduce((a, x) => a + x[k], 0) / l.length).toFixed(1), rows = [];
for (const fx of ['high', 'low']) for (const [name] of SCENES) { const g = (v) => R.runs.filter((r) => r.fx === fx && r.scene === name && r.ver === v), a = g('old'), b = g('new'); rows.push(`| ${fx === 'high' ? '高' : '低'} | ${name} | ${mean(a, 'p50')} → ${mean(b, 'p50')} | ${mean(a, 'p95')} → ${mean(b, 'p95')} | ${mean(a, 'slow')}% → ${mean(b, 'slow')}% | ${mean(b, 'draw')} | ${mean(b, 'up')} | ${mean(b, 'per')} | ${mean(a, 'textures')} → ${mean(b, 'textures')} |`); }
const md = ['# 双元素新画面的开销（软件渲染，只能前后对比）', '', `v0.1.20 → 现在；每格两遍的平均，每段 ${SEG} 秒`, '', '| 画质 | 场景 | 帧间隔中位数（毫秒） | P95 | 超过 33 毫秒 | 画新画面（毫秒/帧） | 上传画布（毫秒/帧） | 一帧画几次 | 贴图数 |', '|---|---|---|---|---|---|---|---|---|', ...rows, '', `连开五局：${R.restarts.map((x) => `${x.textures} 张贴图 / ${x.objects} 个对象 / ${x.heapMB} MB`).join('；')}`, '', `报错：${R.errors.length ? R.errors.join('\n') : '无'}`].join('\n');
fs.writeFileSync(join(out, 'perf-duo.md'), md); fs.writeFileSync(join(out, 'perf-duo.json'), JSON.stringify(R, null, 1));
console.log(md);
if (R.errors.length) process.exitCode = 1;
