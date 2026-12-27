// 元素连锁（ES-LINK-01，试验 links）：三种不同的反应前后脚、离得近才算接上；同一种反复触发不算；隔太久、太远断开；「多打中几只」和真实一致；
// 限频；给风暴充能；伤害和随机数不变；没打开时什么都没有。用法（CI：tools/test/ci.sh）：node check-links.mjs [url] [outDir]
/**
 * @module M04
 * @feature ES-LINK-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M04/ES-LINK-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-links.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const prep = () => page.evaluate(() => {
  const { T } = window, { g } = T, C = g.combat, X = C.reactions; T.still(); g.enemies.releaseAll();
  T.tick = (s) => { for (let i = 0; i < Math.round(s * 30); i++) { g.run.time += 1 / 30; g.links.update(1 / 30); } };
  // 真的触发一次反应：摆好状态，用对应元素结算；周围的怪由反应自己去找
  T.fire = { conduct: (e) => { e.wet = 5; X.resolve(e, 50, 'thunder', {}); }, melt: (e) => { e.wet = e.poison = 0; e.chill = 1; X.resolve(e, 50, 'fire', {}); }, swirl: (e) => { e.wet = e.chill = 0; e.burnTime = 2; e.burnDps = 1; X.resolve(e, 50, 'wind', {}); } };
  T.look = () => g.enemies.grid.rebuild ? g.enemies.grid.rebuild(g.enemies.list) : g.enemies.update(0.0001);
});
try {
  await S.start(['links', 'storm'], { stage: 3, main: 'flame' });
  await prep();
  R.chain = await page.evaluate(() => {
    const { T } = window, { g, Rng } = T, L = g.links, o = {}; g.storm.state = 'charge'; g.storm.charge = 0;
    const a = T.mob(-150, -120), b = T.mob(20, -160), c = T.mob(170, -90), wet = [T.mob(-200, -160), T.mob(-190, -80), T.mob(-120, -60)]; for (const e of wet) e.wet = 5; T.go(1 / 60);
    const lost = () => [a, b, c, ...wet].filter((e) => e.hp < e.maxHp).length;
    T.fire.conduct(a); o.after1 = [L.steps.length, L.lines.length, L.hits, lost()].join(); T.tick(0.3); T.fire.conduct(a); o.same = L.steps.length;
    T.fire.melt(b); o.after2 = [L.steps.length, L.lines.length, L.stats.made].join(); T.tick(0.3); T.fire.swirl(c); o.wait = !!L.wait; T.tick(0.05); o.made = L.stats.made; o.text = L.stats.last; o.charge = g.storm.charge; o.gain = g.storm.log.gains.link;
    // 限频：六秒内不再成；过了又能成
    T.fire.conduct(a); T.fire.melt(b); T.fire.swirl(c); T.tick(0.05); o.quiet = L.stats.made; T.tick(6); T.fire.conduct(a); T.fire.melt(b); T.fire.swirl(c); T.tick(0.05); o.again = L.stats.made;
    // 隔太久、离太远都断开
    T.tick(7); T.fire.conduct(a); T.tick(1.6); T.fire.melt(b); o.late = L.steps.length; T.tick(2); const far = T.mob(600, 300); T.fire.conduct(a); T.fire.melt(far); o.far = L.steps.length; T.tick(2); o.gone = L.lines.length;
    const s = JSON.stringify(Rng.state()); T.tick(7); L.react({ e: a, id: 'melt' }); L.react({ e: b, id: 'swirl' }); L.react({ e: c, id: 'toxic' }); T.tick(0.5); o.rng = s === JSON.stringify(Rng.state()); return o;
  });
  { const o = R.chain, [n1, , hits, hurt] = o.after1.split(',').map(Number); A(n1 === 1 && hits === 3 && hurt === 3 && o.same === 1 && o.after2 === '2,1,0' && o.wait && o.made === 1 && /^传导 → 融化 → 扩散　多打中 \d+ 只$/.test(o.text) && o.charge === 3 && o.gain === 3, `接上 ${JSON.stringify(o)}`);
    A(o.quiet === 1 && o.again === 2 && o.late === 1 && o.far === 1 && o.gone === 0 && o.rng, `限频、断开 ${JSON.stringify(o)}`); }
  // 画面
  await page.evaluate(() => { const { T } = window, { g } = T, L = g.links; g.enemies.releaseAll(); T.tick(8); const a = T.mob(-170, -150), b = T.mob(20, -210), c = T.mob(190, -110); T.go(1 / 60); L.react({ e: a, id: 'conduct' }); L.react({ e: b, id: 'melt' }); L.hits = 6; L.react({ e: c, id: 'swirl' }); T.tick(0.2); const s = g.children.list.filter((o) => o.type === 'Text' && /多打中 6 只/.test(o.text)).pop(); window.__edge = s ? Math.abs(s.x - T.p.x) + s.width / 2 : -1; const bn = window.__ES.scene.getScene("Hud").banner; if (bn) bn.setVisible(false); L.update = () => {}; g.scene.resume(); });
  R.edge = await page.evaluate(() => Math.round(window.__edge)); A(R.edge > 0 && R.edge <= 350, `字在屏幕里 ${R.edge}`);
  await S.shot('links', 120);

  // 打开和没打开：同样的几下，伤害、随机数一模一样
  const same = async (trials) => { await S.start(trials, { stage: 3, main: 'flame', seed: 5 }); await prep(); return page.evaluate(() => {
    const { T } = window, { g, Rng } = T; Rng.seed(11); const es = [T.mob(-150, -120), T.mob(20, -160), T.mob(170, -90), T.mob(-190, -60), T.mob(60, -90)]; es[3].wet = es[4].wet = 5; T.go(1 / 60);
    for (let i = 0; i < 4; i++) { T.fire.conduct(es[0]); T.fire.melt(es[1]); T.fire.swirl(es[2]); T.tick(0.5); } return { d: es.map((e) => Math.round((e.maxHp - e.hp) * 10)).join(), r: JSON.stringify(Rng.state()), on: g.links.on, g: !!g.links.g, made: g.links.stats.made }; }); };
  const on = await same(['links']), off = await same([]); R.same = { on, off };
  A(on.on && on.made === 1 && !off.on && !off.g && off.made === 0 && on.d === off.d && on.r === off.r, `开关只差画面 ${JSON.stringify(R.same)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
