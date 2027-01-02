// 「伤害怎么来的」（ES-NUM-03）：九种技能、融合、觉醒、词缀，带上天赋 / 被动 / 研修，每一步乘出来的最后一个数 = 暂停页写的数 = 真打一下扣的血；弹窗放得下、关得掉
// 用法（CI：tools/test/ci.sh）：node check-how-number.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-NUM-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M02/ES-NUM-03, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { 步: {} };
const MAINS = ['laser', 'voidorb', 'nova', 'flame', 'trail', 'chain', 'orbit', 'guard', 'tornado'];
const check = (how) => page.evaluate(async (how) => {
  const { howNumber, nowNumber } = await import('./src/systems/skill-numbers.js'), { Save } = await import('./src/systems/save.js'), { T } = window, { g, p, w, u } = T; T.still();
  Save.data.study = { fire: 6, wind: 4, ice: 5, thunder: 3, light: 8 }; for (const i of w.owned.values()) i._studyAt = undefined; w.mainInst._studyAt = undefined;
  u.passives.set('power', 3); u.recalcPlayer(); w.mainInst.level = 5;
  let inst = w.mainInst; if (how === 'fuse') { T.learn('wind'); T.fuse('fire+wind'); inst = [...w.owned.values()].find((x) => x.fusion) || w.mainInst; } if (how === 'wake') u.apply(u.candidates().find((c) => c.kind === 'spec' && c.id === inst.id)); if (how === 'affix') { u.apply(u.candidates().find((c) => c.kind === 'affix' && c.id === inst.id) || {}); if (!inst.affix) inst.setAffix('charge'); }
  const h = howNumber(g, inst), n = nowNumber(g, inst); if (!h) return { id: inst.id, none: true, now: !!n };
  // 真打一下：把「每次 / 每秒」换回一下，比的是倍数那一段
  p.stats.critChance = 0; g.combat.elementBias = null; const e = T.mob(300, 0), hp = e.hp, raw = 10; inst.hit(e, raw * p.stats.damageMul * (inst.affix && inst.ctx.player.stats === p.stats ? inst.affix.dmg : inst.affix ? inst.affix.dmg : 1), 0, 0, 0, { noTrait: true, noReact: true });
  return { id: inst.id, rows: h.rows.map((r) => `${r.name}｜${r.how}｜${Math.round(r.v * 10)}`), 末: h.rows[h.rows.length - 1].v, now: n.v, 倍: h.v / h.rows[0].v, 真倍: (hp - e.hp) / raw };
}, how);
const same = (a, b, k = 0.002) => Math.abs(a / b - 1) < k;
try {
  for (const [main, how] of [...MAINS.map((m) => [m, '']), ['flame', 'fuse'], ['flame', 'wake'], ['orbit', 'affix']]) {
    await S.start([], { stage: 1, main, seed: 4 }); const r = await check(how), k = `${main} ${how}`; R.步[k] = r;
    A(!r.none, `${k} 没有数`); if (r.none) continue;
    A(same(r.末, r.now), `${k} 最后的数和暂停页的对不上 ${r.末} ${r.now}`); A(same(r.倍, r.真倍, 0.01), `${k} 倍数和真打的对不上 ${r.倍} ${r.真倍}`);
    A(r.rows.some((x) => /主角加成.*被动 \+30%/.test(x)) && !r.rows.some((x) => /^其他/.test(x)), `${k} 少列了一步 ${JSON.stringify(r.rows)}`);
    if (how === 'fuse') A(r.rows.some((x) => /^局外养成.*研修/.test(x)), `融合没写研修 ${JSON.stringify(r.rows)}`);
    if (how === 'wake') A(r.rows.some((x) => /^觉醒/.test(x)), `没写觉醒 ${JSON.stringify(r.rows)}`);
    if (how === 'affix') A(r.rows.some((x) => /^技能词缀/.test(x)), `没写词缀 ${JSON.stringify(r.rows)}`);
  }
  // 弹窗
  await S.start([], { stage: 1, main: 'flame', seed: 4 }); await check('wake');
  await page.evaluate(() => { const sc = window.__ES.scene; const h = sc.getScene('Hud'); h.openPause(); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Pause'); return s.sys.isActive() && s.howBtn; }, null, { timeout: 20000, polling: 100 }); await S.shot('how-pause', 300);
  R.窗 = await page.evaluate(() => { const s = window.__ES.scene.getScene('Pause'), b = s.howBtn.getBounds(), hit = s.tabObjs.skills.filter((o) => o !== s.howBtn && o.visible && o.text && /占比|击杀|%|尚未/.test(o.text) && window.Phaser.Geom.Intersects.RectangleToRectangle(b, o.getBounds())).map((o) => o.text); s.howBtn.tapNow(); const L = s.howLayer.list.filter((o) => o.text); return { 压住: hit, n: s.howInfo.rows.length, out: L.filter((o) => { const q = o.getBounds(); return q.left < 34 || q.right > 686 || q.top < 20 || q.bottom > 1260; }).map((o) => o.text) }; });
  await S.shot('how-number', 300); A(!R.窗.压住.length && !R.窗.out.length, `放不下 ${JSON.stringify(R.窗)}`);
  R.返回 = await page.evaluate(() => { const s = window.__ES.scene.getScene('Pause'), a = window.__esBack(), open = !!s.howLayer, still = s.sys.isActive(); s.howBtn.tapNow(); s.howClose.tapNow(); return { a, open, still, shut: !s.howLayer }; });
  A(R.返回.a && !R.返回.open && R.返回.still && R.返回.shut, `返回 / 关闭不对 ${JSON.stringify(R.返回)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
