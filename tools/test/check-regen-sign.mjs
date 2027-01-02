// 再生精英的提示（ES-REGEN-01）：满血不画；停手一会儿画准备环；2 秒后换成回血的样子；这时挨打环碎开、不再回；连着挨打什么都不画；没有再生的不画；回血快慢和原来一样；倒下、清场后不留东西
// 用法（CI：tools/test/ci.sh）：node check-regen-sign.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-REGEN-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-REGEN-01, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv, { viewport: { width: 720, height: 1280 } }), { page, A } = S, R = {};
const run = (f) => page.evaluate(f);
try {
  await S.start([], { stage: 1, main: 'flame' });
  await page.waitForTimeout(4500); // 等开局的关卡标题消失，截图才看得清
  Object.assign(R, await run(() => {
    const { g } = T, X = g.bosses.affixes, say = () => ({ ...X.sign });
    T.still();
    const mk = (x, ids) => { const e = T.mob(x, -170, { type: 'beetle', hp: 10000 }); e.elite = true; X.apply(e, ids); return e; };
    const a = (window.__a = mk(-110, ['regen'])), b = (window.__b = mk(110, ['armored'])), o = {};
    T.go(3); o.满血 = say();
    a.hp -= 5000; b.hp -= 5000; T.go(1.2); o.准备 = say(); o.没动 = Math.round(a.hp); return o;
  }));
  await S.shot('regen-ready', 300);
  Object.assign(R, await run(() => {
    const X = T.g.bosses.affixes, a = window.__a, b = window.__b, say = () => ({ ...X.sign }), o = {};
    T.go(1); o.回血 = say(); const h = a.hp; T.go(2); o.每秒 = Math.round((a.hp - h) / 2); o.对照 = Math.round(b.hp - (b.maxHp - 5000)); return o;
  }));
  await S.shot('regen-heal', 300);
  Object.assign(R, await run(() => { const X = T.g.bosses.affixes, a = window.__a; a.hp -= 100; T.go(0.12); return { 打断: { ...X.sign }, 打断后: Math.round(a.hp) }; }));
  await S.shot('regen-break', 300);
  Object.assign(R, await run(() => {
    const X = T.g.bosses.affixes, a = window.__a, say = () => ({ ...X.sign }), o = {}, h = a.hp;
    T.go(0.5); o.碎完 = say(); let seen = 0; for (let i = 0; i < 12; i++) { a.hp -= 1; T.go(0.3); seen += X.sign.ready + X.sign.heal + X.sign.broken; } o.连着打 = seen; o.没回 = Math.round(h - a.hp);
    T.go(3); o.又回 = say(); T.g.enemies.releaseAll(); T.go(0.1); o.清场 = say(); return o;
  }));
  const is = (s, r, h, b) => s.ready === r && s.heal === h && s.broken === b;
  A(is(R.满血, 0, 0, 0), `满血也画了 ${JSON.stringify(R.满血)}`);
  A(is(R.准备, 1, 0, 0) && R.没动 === 5000, `准备环不对，或提前回血 ${JSON.stringify([R.准备, R.没动])}`);
  A(is(R.回血, 0, 1, 0) && Math.abs(R.每秒 - 300) <= 3, `回血的样子不对，或快慢变了 ${JSON.stringify([R.回血, R.每秒])}`);
  A(is(R.打断, 0, 0, 1) && is(R.碎完, 1, 0, 0), `打断的样子不对 ${JSON.stringify([R.打断, R.碎完])}`);
  A(R.连着打 === 0 && R.没回 === 12, `连着挨打还在画或回血 ${R.连着打} ${R.没回}`);
  A(is(R.又回, 0, 1, 0) && is(R.清场, 0, 0, 0), `停手后没再回，或清场留了东西 ${JSON.stringify([R.又回, R.清场])}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
