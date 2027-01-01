// 秘境掉落和结算边界（T-169 / 170）、连着选卡（T-173，试验 chain）、领域传奇的战绩和核心页说明（T-174）
// 用法（CI：tools/test/ci.sh）：node check-realm-drop.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 realm-drop-*.png
/**
 * @module M12
 * @feature ES-REALM-02.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M12/ES-REALM-01, config/realms.js, systems/campaign-domain.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 存档回到：打赢过两次、背包按给的来
const bag = (o = {}) => page.evaluate(async (o) => {
  const { Save } = await import('./src/systems/save.js');
  Save.setRun(null, true); Save.data.best = { 1: { cleared: true, time: 600, kills: 1, stars: 1 }, 2: { cleared: true, time: 600, kills: 1, stars: 1 }, 3: { cleared: true, time: 600, kills: 1, stars: 1 } }; Save.data.unlocked = 4;
  Save.data.runes = { list: o.list || [], on: o.on || [], next: 1000, seen: 999, ...(o.auto ? { auto: o.auto } : {}) };
  Save.data.realm = { aim: 'eternal', miss: {}, got: {}, clears: 2, last: 0, ...(o.realm || {}) };
}, o);
const wake = () => page.evaluate(() => { window.T.still(); window.T.g.storm.choose = () => { window.T.g.storm.due = false; }; });
const begin = async (extra = {}, trials = ['realm']) => { await S.start(trials, { main: 'laser', realm: 'tide', ...extra }); await wake(); };
// 真的走一遍结算，停在结算页；返回掉的那枚（不含编号）
const end = (won) => page.evaluate(async (won) => {
  const { T } = window, { g } = T, { Save } = await import('./src/systems/save.js'), { Energy } = await import('./src/systems/energy.js');
  T.at = 200; g.run.time = 200; g.run.victory = won; const before = [JSON.stringify(Save.data.best), Save.data.unlocked, Math.round(Energy.data().value)].join('|');
  g.scene.resume(); g.endRun(won); if (!won) g.settle();
  const until = performance.now() + 20000; while (!window.__ES.scene.getScene('GameOver').sys.isActive() && performance.now() < until) await new Promise((ok) => setTimeout(ok, 50));
  const d = Save.data, all = [...d.runes.list, ...(d.runes.wait || [])], last = all.filter((r) => r.id >= 1000).pop(), bare = last && { ...last }; if (bare) delete bare.id;
  return { rune: bare ? JSON.stringify(bare) : null, n: all.filter((r) => r.id >= 1000).length, wait: (d.runes.wait || []).length, left: 8 - (d.realm.miss.eternal || 0), miss: JSON.stringify(d.realm.miss), clears: d.realm.clears, same: before === [JSON.stringify(d.best), d.unlocked, Math.round(Energy.data().value)].join('|'), run: !!Save.run, over: window.__ES.scene.getScene('GameOver').sys.isActive() };
}, won);
try {
  // ---- T-169 掉什么开局就定死：结算前多抽几次战斗随机数，出来的都是同一枚 ----
  await bag();
  R.fixed = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'), { Rng, rand } = await import('./src/core/rng.js'), o = {};
    const one = (r, miss, burn) => { Save.data.runes = { list: [], on: [], next: 1, seen: 0 }; Save.data.realm = { aim: 'eternal', miss: miss ? { eternal: miss } : {}, got: {}, clears: 1, last: 0 }; Rng.seed(5); for (let i = 0; i < burn; i++) rand(); const k = Rng.calls, x = Realm.settle({ id: 123, realm: { id: 'tide', aim: 'eternal', lend: false, ...JSON.parse(JSON.stringify(r)) } }); return [JSON.stringify(x.rune), x.legend, Rng.calls - k].join('|'); };
    const ways = { plain: [{ u: 0.99, v: 0.2, w: 0.5 }, 0], legend: [{ u: 0.01, v: 0.2, w: 0.5 }, 0], sure: [{ u: 0.99, v: 0.2, w: 0.5 }, 7] };
    for (const [k, [r, miss]] of Object.entries(ways)) { const all = [0, 1, 2, 7, 100, 999].map((n) => one(r, miss, n)); o[k] = [new Set(all).size, all[0]]; }
    // 换一局就换一枚：品质大致照第 5 关的概率
    const { rollTier } = await import('./src/config/runes.js'), { REALM } = await import('./src/config/realms.js'), tiers = [0, 0, 0, 0, 0], want = [0, 0, 0, 0, 0], kinds = new Set(); Rng.seed(77);
    for (let i = 0; i < 3000; i++) { const x = JSON.parse(one({ u: 0.99, v: (i * 0.618034) % 1, w: (i * 0.414214) % 1 }, 0, 0).split('|')[0]); tiers[x.q - 1]++; kinds.add(x.el + x.q + JSON.stringify(x.l)); } Rng.seed(78); for (let i = 0; i < 3000; i++) want[rollTier(REALM.core, rand) - 1]++;
    o.tiers = tiers; o.want = want; o.kinds = kinds.size; return o;
  });
  { const o = R.fixed; A(['plain', 'legend', 'sure'].every((k) => o[k][0] === 1 && o[k][1].endsWith('|0')) && o.plain[1].includes('||') && o.legend[1].includes('hourglass') && o.sure[1].includes('eternal'), `掉落固定 ${JSON.stringify(o)}`); A(o.tiers.every((n, i) => Math.abs(n - o.want[i]) < 130) && o.kinds > 400, `掉落分布 ${JSON.stringify([o.tiers, o.want, o.kinds])}`); }
  // 真的快照存了读、读回来各打一段：三条路都一样
  R.snap = {};
  for (const [k, u, miss] of [['plain', 0.99, {}], ['legend', 0.01, {}], ['sure', 0.99, { eternal: 7 }]]) {
    await bag({ realm: { miss } }); await begin();
    const snap = await page.evaluate((u) => { const { T } = window; Object.assign(T.g.run.realm, { u, v: 0.9, w: 0.5 }); T.go(0.2); return T.snap(); }, u), got = [];
    for (const n of k === 'plain' ? [0, 3, 50] : [0, 50]) { await bag({ realm: { miss } }); await S.start(['realm'], { resume: snap }); await wake(); await page.evaluate(async (n) => { const { rand } = await import('./src/core/rng.js'); for (let i = 0; i < n; i++) rand(); }, n); got.push((await end(true)).rune); }
    R.snap[k] = [new Set(got).size, got[0]];
  }
  A(Object.values(R.snap).every(([n, r]) => n === 1 && r) && R.snap.legend[1].includes('eternal') && R.snap.sure[1].includes('eternal') && !R.snap.plain[1].includes('"d"'), `快照读写 ${JSON.stringify(R.snap)}`);
  // ---- T-170 结算边界 ----
  const fill = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, el: 'fire', q: 3, l: [['dmg', 1]] }));
  await bag({ list: fill, auto: 2, realm: { miss: { eternal: 7 } } }); await begin(); R.full = await end(true); await S.shot('realm-drop-full', 300);
  A(R.full.n === 1 && R.full.wait === 1 && /"lock":1/.test(R.full.rune) && R.full.left === 8 && R.full.same && !R.full.run, `背包满 ${JSON.stringify(R.full)}`);
  R.take = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Runes } = await import('./src/systems/runes.js'), id = Runes.waiting[0].id, o = { guard: Runes.guard(Runes.waiting[0]), scrap: Runes.scrap([id]), none: Runes.take() }; Save.data.runes.list.splice(0, 5); o.got = Runes.take(); o.in = !!Runes.get(id) && Runes.get(id).d; return o; });
  A(R.take.guard === 'lock' && R.take.scrap === 0 && R.take.none === 0 && R.take.got === 1 && R.take.in === 'eternal', `待领取找回 ${JSON.stringify(R.take)}`);
  // 自动分解开着：白绿的普通核心照规则拆，传奇不拆
  R.auto = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'), o = { cut: 0, kept: 0, bad: 0, legend: 0 }; Save.data.runes = { list: [], on: [], next: 1, seen: 0, auto: 2 }; for (let i = 0; i < 200; i++) { Save.data.runes.list.length = 0; const x = Realm.settle({ id: 5000 + i, realm: { id: 'tide', aim: 'eternal', u: (i * 0.618034) % 1, v: (i * 0.3) % 1, w: 0.5 } }); if (x.legend) { o.legend++; if (x.scrap) o.bad++; } else if (x.scrap) { o.cut++; if (x.rune.q > 2) o.bad++; } else { o.kept++; if (x.rune.q <= 2) o.bad++; } } return o; });
  A(R.auto.bad === 0 && R.auto.cut > 20 && R.auto.legend > 30, `自动分解 ${JSON.stringify(R.auto)}`);
  // 换目标 A→B→A：各记各的；输了不动
  R.aims = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'); Save.data.runes = { list: [], on: [], next: 1, seen: 0 }; Save.data.realm = null; let id = 9000; const out = []; for (const aim of ['hourglass', 'hourglass', 'eternal', 'hourglass']) { Realm.setAim(aim); Realm.settle({ id: ++id, realm: { ...Realm.begin('tide'), u: 0.99 } }); out.push([Realm.left('hourglass'), Realm.left('eternal')].join('/')); } return out.join(); });
  A(R.aims === '7/8,6/8,6/7,5/7', `换目标 ${R.aims}`);
  await bag({ realm: { miss: { eternal: 7 } } }); await begin(); R.lost = await end(false); await begin(); R.eighth = await end(true);
  A(R.lost.n === 0 && R.lost.left === 1 && R.lost.clears === 2 && R.lost.same && R.eighth.n === 1 && /eternal/.test(R.eighth.rune) && R.eighth.left === 8, `第七胜后失败 ${JSON.stringify([R.lost, R.eighth])}`);
  // 结算页切后台、再点几次离开、回主菜单、拿旧快照续局：都只发一次
  await bag(); await begin(); const old = await page.evaluate(() => window.T.snap()); await end(true);
  R.again = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { g } = window.T; Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; const run = !!Save.run; g.settle(); g.settle(); const raw = JSON.parse(localStorage.getItem('es.save')); return { run, n: Save.data.runes.list.length, disk: raw.runes.list.length, diskRun: !!raw.run, clears: Save.data.realm.clears, last: raw.realm.last === g.run.id }; });
  await S.start(['realm'], { resume: old }); await wake(); R.back = await end(true); await S.shot('realm-drop-again', 300);
  A(!R.again.run && R.again.n === 1 && R.again.disk === 1 && !R.again.diskRun && R.again.last && R.again.clears === 3 && R.back.n === 1 && R.back.clears === 3 && R.back.over && !R.back.run, `只发一次 ${JSON.stringify([R.again, R.back])}`);
  // 第一次打赢之前借的那件：这一局起作用，背包里没有
  await bag({ realm: { clears: 0 } }); await begin(); R.lend = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { g } = window.T; Object.assign(g.run.realm, { u: 0.99 }); return [g.run.legend, g.run.realm.lend, Save.data.runes.list.length, g.run.runes.length].join(); }); R.lent = await end(true); await begin(); R.after = await page.evaluate(() => [window.T.g.run.legend || null, window.T.g.run.realm.lend].join());
  A(R.lend === 'eternal,true,0,0' && R.lent.n === 1 && !/"d"/.test(R.lent.rune) && R.after === ',false', `借用 ${JSON.stringify([R.lend, R.lent, R.after])}`);
  // ---- T-174 战绩：沙漏多攒几次、刻印多撑几秒 ----
  const wear = (d) => bag({ list: [{ id: 1, el: 'water', q: 4, l: [['hp', 1]], d }], on: [1] });
  const tally = () => page.evaluate(() => {
    const { T } = window, { g } = T, D = g.storm, o = {}; g.realmRun.k = g.realmRun.e = 999; g.bosses.schedule = []; g.enemies.releaseAll(); D.times = [1e9, 1e9, 1e9]; D.d.mode = 1; D.d.main = D.d.sub = 'light'; D.d.trait = 'long'; D.charge = 0;
    const open = (kills) => { D.launch('light', 'light', 18, true); for (let i = 0; i < kills; i++) { const e = T.mob(300, 0); e.elite = true; g.combat.kill(e); } let n = 0; while (D.act && n++ < 3000) T.go(1 / 60); };
    open(0); open(1); T.go(3); open(5); o.tally = { ...D.tally }; for (const k in o.tally) o.tally[k] = Math.round(o.tally[k]); D.charge = 0; const more = D.tally.more; T.go(20); o.gain = +((D.tally.more - more) / D.charge).toFixed(2); D.charge = 100; const full = D.tally.more; T.go(5); o.waste = D.tally.more - full; o.text = D.legendText(); D.tally.more = 230; o.two = D.legendText(); D.tally.more = more; const s = T.snap(); o.saved = s.storm && s.storm.tally ? s.storm.tally.n : JSON.stringify(s).includes('"tally"'); o.forms = g.battleReport().forms.find((x) => /沙漏|刻印/.test(x)) || null; window.__snap = s; return o;
  });
  await wear('hourglass'); await begin(); R.hour = await tally(); await wear('eternal'); await begin(); R.etern = await tally();
  A(R.hour.tally.n === 3 && R.hour.tally.sec >= 38 && R.hour.tally.sec <= 40 && R.hour.tally.plus === 0 && Math.abs(R.hour.gain - 0.29) < 0.01 && R.hour.waste === 0 && /展开 3 次，共 39 秒，还没多攒够一次/.test(R.hour.text) && /约 2 次/.test(R.hour.two) && R.hour.forms, `沙漏战绩 ${JSON.stringify(R.hour)}`);
  A(R.etern.tally.n === 3 && R.etern.tally.plus === 12 && R.etern.tally.hit === 2 && R.etern.tally.cap === 2 && R.etern.tally.more === 0 && /多撑 12 秒，到顶后又打死 2 只精英，1 次展开没打死精英/.test(R.etern.text), `刻印战绩 ${JSON.stringify(R.etern)}`);
  await page.evaluate(() => { window.__keep = window.__snap; }); await S.start(['realm'], { resume: await page.evaluate(() => window.__keep) }); R.kept = await page.evaluate(() => window.T.g.storm.tally.n); A(R.kept === 3, `续局接着记 ${R.kept}`);
  await wake(); await end(true); await S.shot('realm-drop-recap', 500);
  R.page = await page.evaluate(() => { const s = window.__ES.scene.getScene('GameOver'); const t = s.children.list.find((c) => c.text && /^永恒刻印：/.test(c.text)); return t && [t.text, t.displayWidth <= 661, t.y > 380].join('|'); }); A(R.page && /true\|true$/.test(R.page), `结算页 ${R.page}`);
  // 核心页：两件一起带着时哪件起作用；试验关着也认得出来
  const cores = (trials) => page.evaluate(async (trials) => {
    const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'), { Runes } = await import('./src/systems/runes.js'); Save.data.trials = trials;
    Save.data.runes = { list: [{ id: 1, el: 'water', q: 5, l: [['dmg', 2], ['hp', 1]], d: 'hourglass', lock: 1 }, { id: 2, el: 'ice', q: 4, l: [['dmg', 1]], d: 'eternal' }, { id: 3, el: 'water', q: 4, l: [['dmg', 3]], d: 'eternal' }, { id: 4, el: 'fire', q: 4, l: [['dmg', 3]], d: 'eternal' }, { id: 5, el: 'fire', q: 3, l: [['dmg', 1]] }], on: [1, 2], next: 6, seen: 5 };
    const sc = window.__ES.scene; for (const k of ['Hud', 'GameOver']) sc.stop(k); const a = sc.isActive('Rune') ? sc.getScene('Rune') : sc.getScene('Game'); a.scene.start('Rune', { stage: 1 }); await new Promise((ok) => setTimeout(ok, 1200));
    const s = sc.getScene('Rune'), say = () => { const out = []; const walk = (c) => { if (c.text) out.push(c.text); (c.list || []).forEach(walk); }; s.children.list.forEach(walk); return out; }, o = { why: [1, 2, 3, 4].map((i) => Realm.why(Runes.get(i))), slots: say().filter((x) => /起作用/.test(x)), cells: say().filter((x) => /^传奇 /.test(x)).length }; s.open(Runes.get(4)); o.detail = say().find((x) => /^领域传奇 · /.test(x)); return o;
  }, trials);
  R.cores = await cores(['realm']); await S.shot('realm-drop-cores', 500); R.coresOff = await cores([]); await S.shot('realm-drop-cores-off', 500);
  { const o = R.cores, q = R.coresOff; A(o.why[0] === '' && /现在是「潮汐沙漏」/.test(o.why[1]) && /换下「潮汐沙漏」/.test(o.why[2]) && /现在是/.test(o.why[3]) && o.slots.join() === '潮汐沙漏 · 起作用,永恒刻印 · 没起作用' && o.cells === 2 && /永恒刻印（一局只有一件/.test(o.detail), `核心页 ${JSON.stringify(o)}`); A(q.why.every((x) => /打开试验/.test(x)) && q.slots.every((x) => /没起作用/.test(x)) && q.slots.length === 2 && q.cells === 2 && /要打开试验/.test(q.detail), `试验关着 ${JSON.stringify(q)}`); }
  // 领域传奇从哪来（ES-REALM-03）：没开试验没有入口；秘境没开放只写怎么开放；点「去秘境」设成目标、回主界面打开秘境面板
  const legends = (best) => page.evaluate(async (best) => {
    const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'), s = window.__ES.scene.getScene('Rune'); Save.data.best = best ? { 3: { cleared: true, time: 600, kills: 1, stars: 1 } } : {}; Save.data.realm = { aim: 'hourglass', miss: { eternal: 3 }, got: { hourglass: 2 }, clears: 3, last: 0 };
    if (!s.legendBtn) return null; s.close(); s.openLegends(); return { rows: s.sealBox.rows.map((r) => [r.k, r.n, r.on, r.way].join()), go: Object.keys(s.sealBox.go).join(), aim: Realm.aim('tide') };
  }, best);
  R.from = [await legends(true)]; await cores(['realm']); R.from.push(await legends(false)); await S.shot('realm-drop-legends-locked', 300); await cores(['realm', 'seal', 'study']); R.from.push(await legends(true)); await S.shot('realm-drop-legends', 300);
  { const [off, lock, on] = R.from; A(off === null && lock.go === '' && /通过第 3 关后开放/.test(lock.rows[0]) && on.go === 'hourglass,eternal' && /^hourglass,2,true,/.test(on.rows[0]) && /^eternal,0,false,.*最多赢 5 次必得/.test(on.rows[1]) && on.aim === 'hourglass', `传奇从哪来 ${JSON.stringify(R.from)}`); }
  await page.evaluate(() => { const b = window.__ES.scene.getScene('Rune').sealBox.go.eternal; b.emit('pointerdown', { x: 0, y: 0 }); b.emit('pointerup', { x: 0, y: 0 }); });
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.settingsLayer && m.realmGo && m.realmGo.active; }, null, { timeout: 15000, polling: 50 }); await S.shot('realm-drop-legends-go', 500);
  R.went = await page.evaluate(async () => { const { Realm } = await import('./src/systems/realm.js'); return [Realm.aim('tide'), !!window.__ES.scene.isActive('Game')].join(); }); A(R.went === 'eternal,false', `去秘境 ${R.went}`);
  // ---- T-173 连着选卡 ----
  const chain = async (trials, data) => { await S.start(trials, { main: 'laser', ...data }); await wake(); return page.evaluate(() => { const { g } = window.T; return [!!g.xp.chain, !!g.xp.batch, g.run.xpNext].join(); }); };
  await bag(); R.on = [await chain(['realm'], { realm: 'tide' }), await chain(['realm', 'chain'], { stage: 2 }), await chain(['realm', 'chain'], { realm: 'tide' })];
  A(R.on[0].startsWith('false,false') && R.on[1].startsWith('false,false') && R.on[2].startsWith('true,true') && R.on[0].split(',')[2] === R.on[2].split(',')[2], `只在秘境里 ${JSON.stringify(R.on)}`);
  R.gap = await page.evaluate(() => { const { g } = window.T, X = g.xp, o = {}; g.enemies.releaseAll(); g.run.level = 3; X.pending = 1; X.since = 0; o.early = X.due; g.run.level = 9; X.since = 6.5; o.hold = X.due; X.since = 7.1; o.open = X.due; const e = window.T.mob(60, 0); g.grid.clear && g.grid.clear(); g.enemies.update(1 / 60); o.near = X.due; X.since = 9.6; o.force = X.due; g.enemies.releaseAll(); return o; });
  A(R.gap.early && !R.gap.hold && R.gap.open && R.gap.force, `间隔 ${JSON.stringify(R.gap)}`);
  // 攒了 4 次：一层里选完，每次重新算卡；选到一半被关掉，续局接着选剩下的
  await page.evaluate(() => { const { g } = window.T; delete g.openLevelUp; g.run.level = 9; g.xp.pending = 4; g.xp.since = 99; g.openLevelUp(); });
  const see = async () => { await S.cards(); return page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'), out = []; const walk = (c) => { if (c.text) out.push(c.text); (c.list || []).forEach(walk); }; s.children.list.forEach(walk); return { more: out.find((x) => /连着选/.test(x)) || '', n: s.choices.length, ids: s.choices.map((c) => c.kind + (c.id || '')).join(), paused: window.T.g.sys.isPaused() }; }); };
  const next = () => page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); window.__seen = s.cardLayer; const c = s.choices.find((x) => x.kind === 'weapon') || s.choices[0]; s.onPick(c.pairs ? c.pairs[0] : c); });
  R.chain = []; for (let i = 0; i < 2; i++) { R.chain.push(await see()); if (!i) await S.shot('realm-drop-chain', 400); await next(); await page.waitForTimeout(400); }
  const mid = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); return [JSON.parse(JSON.stringify(Save.run)), [...window.T.g.weapons.owned.values()].map((w) => w.id + w.level).join()]; });
  R.chain.push(await see()); R.midway = [mid[0].pending, mid[1]];
  A(R.chain.map((x) => x.more.replace(/\D/g, '')).join() === '4,3,2' && R.chain.every((x) => x.n === 3 && x.paused) && R.midway[0] === 2, `连着选 ${JSON.stringify([R.chain, R.midway])}`);
  await S.start(['realm', 'chain'], { resume: mid[0] }); await wake(); R.rest = await page.evaluate(() => { const { g } = window.T; const own = [...g.weapons.owned.values()].map((w) => w.id + w.level).join(), n = g.xp.pending; delete g.openLevelUp; g.openLevelUp(); return [n, own]; });
  R.restSee = await see(); A(R.rest[0] === 2 && R.rest[1] === mid[1] && R.restSee.ids === R.chain[2].ids, `选到一半续局 ${JSON.stringify([R.rest, R.restSee, R.chain[2]])}`);
  await next(); await page.waitForTimeout(400); await see(); await next(); await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp').sys.isActive(), null, { timeout: 15000 });
  R.done = await page.evaluate(() => { const { g } = window.T; g.scene.pause(); return { left: g.xp.pending, picks: g.picks.n, pops: g.picks.pops, ms: g.picks.ms > 100 }; }); A(R.done.left === 0 && R.done.picks === 2 && R.done.pops === 1 && R.done.ms, `选完 ${JSON.stringify(R.done)}`);
  // 起始技能没满级时，连着选 30 轮里它都还会出现；放逐掉的不再来
  R.starter = await page.evaluate(() => { const { g, u } = window.T, w = g.weapons.owned.get('laser'); w.level = 2; let seen = 0; for (let i = 0; i < 30; i++) if (u.choices(3).some((c) => c.id === 'laser')) seen++; return seen; }); A(R.starter > 3, `起始技能 ${R.starter}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
