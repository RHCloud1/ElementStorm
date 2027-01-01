// 领域和新怪同屏有多重（T-166，手动跑，只量不判定；无头浏览器软件渲染，只能互相比，不是真机帧率）：
//   同一个脚本、同样预热、同样 120 只怪，各跑三轮：什么都没开 / 只有领域 / 领域加三种新怪。记一步逻辑和一帧画面的 95%、场上活动对象，和收场 4 秒以后还剩多少
// 用法：node perf-domain-foes.mjs [url] [outDir]（check.yml only=perf-domain-foes）；分支上没有新怪时第三组跳过
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page } = S, R = {};
const ELS = ['fire', 'thunder', 'poison', 'void', 'light'];
const run = (kind, el) => page.evaluate(([kind, el]) => {
  const { T } = window, { g, p } = T, D = g.storm, game = window.__ES, r = game.renderer, gl = r.gl, px = new Uint8Array(4), L = [], W = [];
  const objs = () => { let n = 0; const walk = (l) => { for (const o of l) { if (o.active && o.visible) n++; if (o.list) walk(o.list); } }; walk(g.children.list); return [n, g.children.list.length, g.tweens.getTweens().length]; };
  // 走整个场景（战斗、粒子、动画、界面一起），不只推战斗：不然特效只生不灭，越量越慢
  const step = () => { window.__t = (window.__t || performance.now()) + 1000 / 60; g.snapT = 1e9; game.scene.update(window.__t, 1000 / 60); }, walk = (s) => { for (let i = 0; i < s * 60; i++) step(); };
  if (g.sys.isPaused()) { game.loop.stop(); g.sys.resume(); }
  g.enemies.releaseAll(); p.invuln = 1e9; if (D.act) D.finish(); walk(4); const before = objs();
  const foes = kind === 'foes' ? ['flea', 'rhino', 'skate'] : null;
  for (let i = 0; i < 120; i++) { const a = i * 2.399, d = 90 + (i * 37) % 480, e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { type: foes && i % 4 === 0 ? foes[(i / 4) % 3] : 'slime' }); if (e.def.behavior) e.speed = e.def.speed; }
  if (kind !== 'none') { Object.assign(D.d, { main: el, sub: el === 'fire' ? 'ice' : 'fire', trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; }
  walk(1);
  let most = 0;
  for (let i = 0; i < 300; i++) {
    let t = performance.now(); step(); L.push(performance.now() - t);
    if (i % 10) continue;
    most = Math.max(most, objs()[0]);
    t = performance.now(); r.preRender(); game.scene.render(r); r.postRender(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); W.push(performance.now() - t);
  }
  const on = !!D.act; if (D.act) D.finish(); D.d.mode = 1; g.enemies.releaseAll(); walk(4);
  const q = (v, k) => +v.sort((a, b) => a - b)[Math.floor(v.length * k)].toFixed(1);
  return { on, logic: q(L, 0.95), draw: q(W, 0.95), most, before, after: objs() };
}, [kind, el]);
try {
  await S.start(['domain', 'foes'], { stage: 3, main: 'flame' });
  const has = await page.evaluate(() => !!window.T.g.foes);
  await run('none', 'fire'); // 预热：不记
  for (let k = 0; k < 3; k++) for (const kind of has ? ['none', 'domain', 'foes'] : ['none', 'domain']) for (const el of kind === 'none' ? ['fire'] : ELS) {
    const o = await run(kind, el); if (kind !== 'none' && !o.on) S.errs.push(`${kind} ${el} 没放出来`);
    (R[kind === 'none' ? 'none' : `${kind} ${el}`] ||= []).push([o.logic, o.draw, o.most, o.before.join('/'), o.after.join('/')].join(' | '));
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
