// 收藏构筑（V3.1 第 14 章，试验 book，默认关）：
//   run     没成型没得记；记下的元素 / 融合 / 觉醒 / 主角 / 关卡对得上；一样的不重复记；满 5 套不顶掉旧的；没打开试验结算页没有按钮
//   marks   下一局：没学过的想学元素标 ★、学过的不标、别的不标；融合组 / 觉醒按目标标；关掉的目标、去掉的元素不标；没打开试验不标；同种子出的卡一模一样
//   page    图鉴「收藏」：点开、换元素、关目标、照这套提示、删掉；版本里没有的配方写明
// 截图 book-*.png
// 用法（CI：tools/test/ci.sh）：node check-book.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-BOOK-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/book, scenes/CodexScene LevelUpScene GameOverScene, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const tap = async (sel, ms = 350) => { const q = await page.evaluate(sel), k = 405 / 720; await page.mouse.click(q.x * k, q.y * k); await page.waitForTimeout(ms); };
try {
  // ---- run ----
  await S.start(['book'], { stage: 4, main: 'flame' });
  R.run = await page.evaluate(async () => {
    const { T } = window, { g, w } = T, { Book } = await import('./src/systems/book.js'), o = {};
    o.none = Book.from(g); w.owned.get('flame').level = 5; o.learn = [T.learn('wind'), T.learn('water'), T.learn('ice', 2)].join(); o.wake = T.wake('water'); o.fuse = T.fuse('fire+wind'); g.run.time = 418; g.run.victory = true;
    const b = Book.from(g); o.els = b.els.slice().sort().join(); o.goals = b.goals.map((x) => x.k + ':' + x.id).sort().join(); o.main = b.main; o.stage = b.stage; o.title = Book.title(b);
    o.add = Book.add(b); o.same = Book.add(Book.from(g)); for (let i = 0; i < 4; i++) Book.add({ ...b, main: 'x' + i }); o.full = Book.add({ ...b, main: 'y' }); o.n = Book.list.length; Book.list.length = 0; Book.add(b); return o;
  });
  { const o = R.run; A(o.none === null && o.learn === 'true,true,true' && o.wake && o.fuse && o.els === 'fire,ice,water,wind' && /^fusion:fire\+wind,wake:nova/.test(o.goals) && o.main === 'flame' && o.stage === 4 && /火焰旋风/.test(o.title) && o.add === 'ok' && o.same === 'same' && o.full === 'full' && o.n === 5, `记下来 ${JSON.stringify(o)}`); }
  // 结算页的按钮
  const over = async (trials) => {
    await S.start(trials, { stage: 4, main: 'flame' });
    await page.evaluate(() => { const { T } = window, { g } = T; T.learn('water'); T.wake('water'); g.scene.resume(); g.run.victory = true; g.endRun(true); });
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(700);
    return page.evaluate(() => { const s = window.__ES.scene.getScene('GameOver'), b = s.bookButton; return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, text: b.text } : null; });
  };
  R.noButton = await over([]);
  const b = await over(['book']); A(!R.noButton && b && b.text === '☆ 收藏这套', `结算页按钮 ${JSON.stringify([R.noButton, b])}`);
  await page.mouse.click(b.x * 405 / 720, b.y * 405 / 720); await page.waitForTimeout(300); await S.shot('book-over', 100);
  R.saved = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); return [window.__ES.scene.getScene('GameOver').bookButton.text, Save.data.builds.length].join(); });
  A(R.saved === '★ 已收藏,2', `点了就记下 ${R.saved}`);

  // ---- marks ----
  await S.start(['book'], { stage: 4, main: 'flame' });
  R.marks = await page.evaluate(async () => {
    const { T } = window, { g, u, w } = T, { Book } = await import('./src/systems/book.js'), o = {}, run = g.run, b = Book.list.find((x) => x.goals.length === 2), hit = () => u.candidates().filter((c) => Book.marks(run, c)).map((c) => (c.pairs ? 'pairs' : c.kind + ':' + c.id)).sort().join();
    o.off = hit(); Book.use(b); o.fresh = hit(); const rs = T.Rng.state(), roll = () => { T.Rng.setState(rs); return u.choices(3).map((c) => c.kind + c.id).join(); }, a1 = roll(); Book.use(b, false); o.sameCards = a1 === roll(); Book.use(b);
    T.learn('wind'); w.owned.get('flame').level = 5; T.learn('water'); o.mid = hit(); const f = b.goals.find((x) => x.k === 'fusion'), k = b.goals.find((x) => x.k === 'wake');
    Book.setGoal(b, f); o.noFuse = u.candidates().some((c) => c.kind === 'fusion' && Book.marks(run, c)); Book.setGoal(b, f); o.fuse = u.candidates().filter((c) => c.kind === 'fusion' && Book.marks(run, c)).map((c) => c.fusion.key).join(); o.wake = u.candidates().filter((c) => c.kind === 'spec' && Book.marks(run, c)).map((c) => c.spec.key).join() === k.id;
    Book.setEl(b, 'water'); o.swap = hit(); Book.setEl(b, 'water'); Book.setEl(b, 'fire'); o.main = b.els.includes('fire'); run.trials = []; o.plain = hit(); run.trials = ['book']; b.goals.push({ k: 'fusion', id: 'old+gone' }); o.gone = Book.goal(b, b.goals[2]).ok; o.still = hit(); b.goals.pop(); return o;
  });
  { const o = R.marks; A(o.sameCards && o.off === '' && o.fresh === 'weapon:nova,weapon:orbit,weapon:tornado' && /weapon:orbit/.test(o.mid) && !/nova|tornado/.test(o.mid.replace(/spec:\w+|fusion:\w+/g, '')) && !o.noFuse && o.fuse === 'fire+wind' && o.wake && o.swap !== o.mid && o.main && o.plain === '' && o.gone === false && o.still === o.mid, `标记 ${JSON.stringify(o)}`); }
  // 卡面：★ 出现在相关的卡上
  await S.start(['book'], { stage: 4, main: 'flame' });
  await page.evaluate(() => { const { T } = window, { g, u } = T; const c = u.candidates(), f = (id) => c.find((x) => x.kind === 'weapon' && x.id === id); u.choices = () => [f('orbit'), f('chain'), f('tornado')]; g.scene.resume(); g.openLevelUp = g.__level; g.openLevelUp(); });
  await S.cards(); await S.shot('book-cards', 700);
  R.cards = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').layout.map((l) => !!l.star).join());
  A(R.cards === 'true,false,true', `卡面标记 ${R.cards}`);

  // ---- page ----
  await page.evaluate(async () => { const sc = window.__ES.scene; for (const k of ['LevelUp', 'Hud']) sc.stop(k); sc.getScene('Game').scene.start('Codex', { tab: 'book' }); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Codex').sys.isActive(), null, { timeout: 15000 }); await S.shot('book-list', 400);
  await page.mouse.click(200, 160); await page.waitForTimeout(400); await S.shot('book-open', 300);
  const first = () => page.evaluate(async () => { const { Book } = await import('./src/systems/book.js'), s = window.__ES.scene.getScene('Codex'); return { n: Book.list.length, open: !!s.bookBox, on: Book.list.map((x) => !!x.on).join(), els: Book.list[0].els.length, off: Book.list[0].goals.map((x) => !!x.off).join(), rows: s.rows.length }; });
  R.page = [await first()];
  await tap(() => window.__ES.scene.getScene('Codex').bookHits.els.thunder); R.page.push(await first());
  await tap(() => window.__ES.scene.getScene('Codex').bookHits.goals[0]); R.page.push(await first()); await S.shot('book-off', 100);
  await tap(() => window.__ES.scene.getScene('Codex').bookHits.use); R.page.push(await first());
  await page.mouse.click(200, 160); await page.waitForTimeout(400); await tap(() => window.__ES.scene.getScene('Codex').bookHits.del); R.page.push(await first());
  { const [a, e, g, u, d] = R.page; A(a.n === 2 && a.open && a.rows === 2 && e.els === a.els + 1 && e.open && g.off.startsWith('true') && !u.open && u.on.startsWith('true') && (u.on.match(/true/g) || []).length === 1 && d.n === 1 && !d.open, `收藏页 ${JSON.stringify(R.page)}`); }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
