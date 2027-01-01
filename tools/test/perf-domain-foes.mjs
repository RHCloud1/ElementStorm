// 领域和新怪同屏有多重（T-166，手动跑，只量不判定；无头浏览器软件渲染，只能互相比，不是真机帧率）：
//   同一个脚本、同样预热、同样 120 只怪，各跑两轮：什么都没开 / 只有领域 / 领域加三种新怪。记一步逻辑和一帧画面的 95%、场上活动对象，和收场 4 秒以后还剩多少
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
  // 最慢那一帧是谁画的：每个看得见的对象占多大一块（按屏幕裁掉外面），粒子按还活着的颗数算；同一张图合在一起，列前 8 个（单位 = 几个满屏）
  const who = () => { const v = g.cameras.main.worldView, sum = new Map(), put = (k, x, y, w, h, n = 1) => { const a = Math.max(0, Math.min(x + w / 2, v.right) - Math.max(x - w / 2, v.left)) * Math.max(0, Math.min(y + h / 2, v.bottom) - Math.max(y - h / 2, v.top)) / (v.width * v.height); const o = sum.get(k) || [0, 0]; o[0] += a * n; o[1] += n; sum.set(k, o); };
    for (const o of g.children.list) { if (!o.active || !o.visible || o.alpha === 0) continue; if (o.type === 'ParticleEmitter') { const al = o.alive || []; for (const q of al) put('粒子 ' + o.texture.key, q.worldPosition ? q.worldPosition.x : q.x + o.x, q.worldPosition ? q.worldPosition.y : q.y + o.y, o.texture.get(0).width * q.scaleX, o.texture.get(0).height * q.scaleY); } else if (o.type === 'Graphics') { const k = `画笔 层${o.depth}`, m = sum.get(k) || [0, 0]; m[1] += o.commandBuffer.length; sum.set(k, m); } else put(`${o.type} ${o.texture ? o.texture.key : ''}`, o.x, o.y, o.displayWidth || 0, o.displayHeight || 0); }
    return [...sum].sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1]).slice(0, 8).concat([...sum].filter(([k]) => k.startsWith('画笔')).sort((a, b) => b[1][1] - a[1][1]).slice(0, 4)).map(([k, x]) => `${k} ${x[0].toFixed(1)}屏 ${x[1]}`); };
  let most = 0, worst = 0, top = null;
  for (let i = 0; i < 300; i++) {
    let t = performance.now(); step(); L.push(performance.now() - t);
    if (i % 10) continue;
    most = Math.max(most, objs()[0]);
    r.preRender(); game.scene.render(r); r.postRender(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // 领域的画布每步都重画：先把前几步积压的清掉，不然一帧里算进十次
    t = performance.now(); step(); r.preRender(); game.scene.render(r); r.postRender(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); W.push(performance.now() - t); if (W[W.length - 1] > worst) { worst = W[W.length - 1]; top = who(); }
  }
  const on = !!D.act; if (D.act) D.finish(); D.d.mode = 1; g.enemies.releaseAll(); walk(4);
  const q = (v, k) => +v.sort((a, b) => a - b)[Math.floor(v.length * k)].toFixed(1);
  return { on, logic: q(L, 0.95), draw: q(W, 0.95), most, before, after: objs(), top };
}, [kind, el]);
try {
  const rounds = 2;
  await S.start(['domain', 'foes'], { stage: 3, main: 'flame' });
  const has = await page.evaluate(() => !!window.T.g.foes);
  await run('none', 'fire'); // 预热：不记
  for (let k = 0; k < rounds; k++) for (const kind of has ? ['none', 'domain', 'foes'] : ['none', 'domain']) for (const el of kind === 'none' ? ['fire'] : ELS) {
    const o = await run(kind, el); if (kind !== 'none' && !o.on) S.errs.push(`${kind} ${el} 没放出来`);
    if (k === 0) (R.top ||= {})[kind === 'none' ? 'none' : `${kind} ${el}`] = o.top;
    (R[kind === 'none' ? 'none' : `${kind} ${el}`] ||= []).push([o.logic, o.draw, o.most, o.before.join('/'), o.after.join('/')].join(' | '));
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
