// 遗物这一局起了多大作用（ES-RELIC-03）：十五件都有话、没有小数；没用上的说没用上；能当场触发的真触发一次，次数 / 秒数 / 只数对得上；弹窗放得下、返回先关它
// 用法（CI：tools/test/ci.sh）：node check-relic-report.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M12
 * @feature ES-RELIC-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M12/ES-RELIC-03, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  await S.start(['charms', 'vows'], { stage: 3, main: 'flame', seed: 2 });
  R.开始 = await page.evaluate(async () => {
    const { RELICS } = await import('./src/config/relics.js'), { relicReport } = await import('./src/systems/relic-report.js'), { g } = window.T, o = {}; window.__rep = (id) => relicReport(g).find((x) => x.id === id).did;
    for (const id of Object.keys(RELICS)) { g.relics.owned.length = 0; g.relics.caps = null; o[id] = g.relics.add(id) ? window.__rep(id) : '没加上'; } return o;
  });
  for (const [id, t] of Object.entries(R.开始)) A(t && t !== '没加上' && !/undefined|NaN|\d\.\d/.test(t), `${id} 的话不对：${t}`);
  A(Object.keys(R.开始).length >= 15 && /还没/.test(R.开始.coat) && /只有坏处/.test(R.开始.parasite) && /没有用上/.test(R.开始.runner), `没用上的没说 ${JSON.stringify(R.开始)}`);
  await S.start(['charms', 'vows'], { stage: 3, main: 'flame', seed: 2 });
  R.真触发 = await page.evaluate(() => {
    const { T } = window, { g, p, w } = T, r = g.relics, o = {}; if (T.enc) T.enc.update = () => {}; T.still(); g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    r.add('still'); T.go(5); o.站 = [window.__rep('still'), r.stats.still.sec, r.stats.still.triggers]; r.owned.length = 0;
    r.add('coat'); for (let i = 0; i < 8; i++) T.mob(60 + i * 12, 0); g.snapT = 1e9; g.step(0, 16); r.acts.charged = 1; T.go(0.1); o.衣 = [window.__rep('coat'), g.enemies.list.filter((e) => e.stun > 0).length]; g.enemies.releaseAll(); r.owned.length = 0;
    T.learn('wind'); r.add('perpetual'); const t = [...w.owned.values()].find((x) => x.id === 'tornado'), one = (left) => { t.timer = left; const was = t.timer; r.perpetualAt = -9; r.time += 1; for (const x of w.owned.values()) if (x !== t) x.canHaste = () => false; g.combat.bus.emit('reaction', {}); return was - t.timer; };
    let cut = 0; for (let i = 0; i < 10; i++) cut += one(2); cut += one(0.1); o.永动 = [window.__rep('perpetual'), +r.stats.perpetual.sec.toFixed(3), +cut.toFixed(3)]; r.owned.length = 0;
    r.add('crown'); const s = g.upgrades.capStatus(); o.冠 = [window.__rep('crown'), g.upgrades.caps().elements - g.upgrades.usedSlots(), s.elements[0]];
    g.resumeSnap = {}; r.owned.length = 0; r.stats = {}; r.add('coat'); r.stats.coat.triggers = 2; r.stats.coat.mobs = 30; o.续 = window.__rep('coat'); r.stats.coat.triggers = 0; o.续没用 = window.__rep('coat'); g.resumeSnap = null; return o;
  });
  { const o = R.真触发; A(Math.abs(o.站[1] - 5) < 0.6 && o.站[2] === 1 && /站着吃到加成 [45] 秒，现在 \+15%/.test(o.站[0]), `静止之眼 ${JSON.stringify(o.站)}`); A(o.衣[1] === 8 && o.衣[0] === '放了 1 次，一共麻住 8 只', `静电外衣 ${JSON.stringify(o.衣)}`);
    A(o.永动[1] === o.永动[2] && Math.abs(o.永动[1] - 3.1) < 0.01 && o.永动[0] === '技能冷却一共缩短了 3 秒', `永动核心 ${JSON.stringify(o.永动)}`); A(new RegExp(`空 ${o.冠[1]} 个名额，伤害 \\+${o.冠[1] * 8}%`).test(o.冠[0]), `孤独王冠 ${JSON.stringify(o.冠)}`);
    A(o.续 === '继续以后，放了 2 次，一共麻住 30 只' && /^还没放过/.test(o.续没用), `续局 ${o.续} ${o.续没用}`); }
  // 弹窗：三件说明最长的
  await page.evaluate(() => { const r = window.T.g.relics; r.owned.length = 0; for (const id of ['perpetual', 'prism', 'parasite']) r.add(id); window.__ES.scene.getScene('Hud').openPause(); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Pause'); return s.sys.isActive() && s.relicBtn; }, null, { timeout: 20000, polling: 100 });
  R.窗 = await page.evaluate(() => { const s = window.__ES.scene.getScene('Pause'); s.relicBtn.tapNow(); const L = s.howLayer.list.filter((o) => o.text), B = L.map((o) => o.getBounds()), over = []; B.forEach((a, i) => B.forEach((b, j) => { if (j > i && a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2) over.push([L[i].text, L[j].text]); })); return { n: s.relicInfo.length, over, out: L.filter((o, i) => B[i].left < 34 || B[i].right > 686).map((o) => o.text) }; });
  await S.shot('relic-report', 300); A(R.窗.n === 3 && !R.窗.over.length && !R.窗.out.length, `弹窗放不下 ${JSON.stringify(R.窗)}`);
  R.返回 = await page.evaluate(() => { const s = window.__ES.scene.getScene('Pause'); window.__esBack(); return [!!s.howLayer, s.sys.isActive()].join(); }); A(R.返回 === 'false,true', `返回不对 ${R.返回}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
