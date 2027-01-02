// 领域传奇从没解锁到拿满，一份存档从头走到尾（T-183，ES-REALM-03.t）：没解锁的提示 → 选目标 → 借一件打 → 输了重来 → 首胜 → 第八胜保底（背包正好满，先放待领取）→ 收下、带上 → 拿到第二件、换着带 → 出战和结算写哪件起作用；
//   借的不算拿到；旧存档、别的设备同步来的存档缺几项也照样能打能领。360 宽截图。单个规则的边界在 check-realm、check-realm-drop
// 用法（CI：tools/test/ci.sh）：node check-legend-flow.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-REALM-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/realm.js, systems/runes.js, scenes/RuneScene.js, scenes/hub-panels.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv, { viewport: { width: 360, height: 640 } }), { page, A } = S, R = {};
const words = `(s) => { const out = []; const walk = (c) => { if (c.visible === false) return; if (c.text) out.push(c.text); (c.list || []).forEach(walk); }; s.children.list.forEach(walk); return out; }`;
const scene = async (key, data = {}) => { // 换到主界面或核心页
  await page.evaluate(({ key, data }) => { const sc = window.__ES.scene; for (const k of ['Hud', 'Pause', 'LevelUp', 'GameOver']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); const s = sc.getScene(key); s.fresh = false; s.events.once('create', () => { s.fresh = true; }); (sc.getScenes(true)[0] || sc.getScene('Game')).scene.start(key, data); }, { key, data }); // 本来就在这一页时 isActive 一直是真，得等它真的重建完
  await page.waitForFunction((key) => { const s = window.__ES.scene.getScene(key); return s.fresh && s.sys.isActive() && (key !== 'Menu' || (s.sideBtns && s.sideBtns.daily)); }, key, { timeout: 20000, polling: 50 }); await page.waitForTimeout(400);
};
const tap = `(b) => { b.emit('pointerdown', { x: 0, y: 0 }); b.emit('pointerup', { x: 0, y: 0 }); }`;
const state = () => page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'), { Runes } = await import('./src/systems/runes.js'), d = Save.data; return { got: [Realm.got('hourglass'), Realm.got('eternal')].join(), left: Realm.left('eternal'), clears: (d.realm || {}).clears || 0, canLend: Realm.lend, aim: Realm.aim('tide'), bag: Runes.data().list.filter((r) => r.d).map((r) => r.d).join(), wait: Runes.waiting.filter((r) => r.d).map((r) => r.d).join(), on: Runes.equipped().map((r) => r.d || r.el).join() }; });
const legends = async (shot) => { // 核心页的「领域传奇」
  await scene('Rune', { stage: 1 }); const o = await page.evaluate((words) => { const s = window.__ES.scene.getScene('Rune'); s.openLegends(); return { rows: s.sealBox.rows.map((r) => [r.k, r.n, r.on].join()), ways: s.sealBox.rows.map((r) => r.way), go: Object.keys(s.sealBox.go).join(), say: (0, eval)(words)(s).filter((x) => /^(正在起作用|得到过 \d+ 枚|还没有)$/.test(x)) }; }, words);
  if (shot) await S.shot(`legend-${shot}`, 400); return o;
};
const fight = async (won, luck, shot) => { // 打一局，真的走结算
  await S.start(['realm'], { main: 'laser', realm: 'tide' });
  const o = await page.evaluate(async ({ won, luck }) => {
    const { T } = window, { g } = T; T.still(); g.storm.choose = () => { g.storm.due = false; }; Object.assign(g.run.realm, luck); const o = { lend: g.run.realm.lend, legend: g.run.legend || null, aim: g.run.realm.aim, works: !!g.storm.legend };
    const D = g.storm; Object.assign(D.d, { main: 'fire', sub: 'fire', trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; T.go(1);
    g.run.time = 160; g.run.victory = won; g.scene.resume(); g.endRun(won); if (!won) g.settle();
    const until = performance.now() + 20000; while (!window.__ES.scene.getScene('GameOver').sys.isActive() && performance.now() < until) await new Promise((ok) => setTimeout(ok, 50)); return o;
  }, { won, luck });
  await page.waitForTimeout(300); o.say = await page.evaluate((words) => (0, eval)(words)(window.__ES.scene.getScene('GameOver')).filter((x) => /沙漏|刻印|待领取/.test(x)), words); if (shot) await S.shot(`legend-${shot}`, 500); return Object.assign(o, await state());
};
const wearing = (id) => page.evaluate(async (id) => { const { Runes } = await import('./src/systems/runes.js'), { Realm } = await import('./src/systems/realm.js'), r = Runes.data().list.find((x) => x.d === id); const before = Realm.why(r), ok = Runes.equip(r.id); return [ok, before, Realm.why(r), Runes.equipped().map((x) => x.d || x.el).join()]; }, id);
const MISS = { u: 0.99, v: 0.3, w: 0.9 };
try {
  // 1 没解锁：核心页看得到是什么、怎么开放，没有「去秘境」
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), d = Save.data; d.trials = ['realm']; d.best = {}; d.unlocked = 1; d.realm = null; d.runes = { list: [], on: [], next: 1, seen: 0 }; });
  R.locked = await legends('1-locked'); A(R.locked.go === '' && R.locked.ways.every((x) => /通过第 3 关后开放/.test(x)) && R.locked.rows.join('|') === 'hourglass,0,false|eternal,0,false', `没解锁 ${JSON.stringify(R.locked)}`);
  // 2 通过第 3 关：点「去秘境」= 设成目标、回主界面打开面板
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); for (const n of [1, 2, 3]) Save.data.best[n] = { cleared: true, time: 600, kills: 1, stars: 1 }; Save.data.unlocked = 4; });
  R.open = await legends(); await page.evaluate((tap) => (0, eval)(tap)(window.__ES.scene.getScene('Rune').sealBox.go.eternal), tap);
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.settingsLayer && m.realmGo && m.realmGo.active; }, null, { timeout: 15000, polling: 50 }); await S.shot('legend-2-aim', 500);
  R.aim = [await state(), await page.evaluate((words) => (0, eval)(words)(window.__ES.scene.getScene('Menu')).filter((x) => /借你用|必得/.test(x)).join('|'), words)]; A(R.open.go === 'hourglass,eternal' && R.aim[0].aim === 'eternal' && R.aim[0].canLend && /「永恒刻印」借你用/.test(R.aim[1]) && /最多再赢 8 次必得/.test(R.aim[1]), `选目标 ${JSON.stringify(R.aim)}`);
  // 3 借一件打输：什么都不给、保底不动、不算拿到；重来还借
  R.lost = await fight(false, MISS, '3-lost'); { const o = R.lost; A(o.lend && o.legend === 'eternal' && o.works && o.got === '0,0' && o.left === 8 && o.clears === 0 && o.bag === '' && /^永恒刻印：/.test(o.say.join('|')), `借着打输 ${JSON.stringify(o)}`); }
  R.after = await legends(); A(R.after.rows[1] === 'eternal,0,false' && R.after.say.join() === '还没有,还没有', `借的不算拿到 ${JSON.stringify(R.after)}`);
  // 4 首胜：没掉目标就少一次；借的收回去，下一局没有传奇
  R.first = await fight(true, MISS, '4-first'); { const o = R.first; A(o.lend && o.legend === 'eternal' && o.clears === 1 && o.left === 7 && o.got === '0,0' && o.bag === '' && o.say.some((x) => /「永恒刻印」没掉，再打赢 7 次内必得/.test(x)), `首胜 ${JSON.stringify(o)}`); }
  R.second = await fight(true, MISS); { const o = R.second; A(!o.lend && o.legend === null && !o.works && o.left === 6, `第二局不再借 ${JSON.stringify(o)}`); }
  for (let i = 0; i < 5; i++) { const o = (R.mid = await fight(i !== 2, MISS)); A(o.left === [5, 4, 4, 3, 2][i], `第 ${i + 3} 局 ${JSON.stringify(o)}`); }
  R.seven = await fight(true, MISS); A(R.seven.left === 1 && R.seven.got === '0,0', `第七胜 ${JSON.stringify(R.seven)}`);
  // 5 第八胜必得，背包正好满：放待领取，说清楚；没收下以前带不上，也不起作用
  await page.evaluate(async () => { const { Runes } = await import('./src/systems/runes.js'), { RUNE } = await import('./src/config/runes.js'), d = Runes.data(); while (!Runes.full) d.list.push({ id: d.next++, el: 'fire', q: 1, l: [['dmg', 1]] }); return RUNE.bag; });
  R.sure = await fight(true, MISS, '5-sure'); { const o = R.sure; A(o.got === '0,1' && o.left === 8 && o.wait === 'eternal' && o.bag === '' && o.clears === 8 && o.say.some((x) => /待领取/.test(x)), `第八胜、背包满 ${JSON.stringify(o)}`); }
  R.waiting = await legends('5-waiting'); A(R.waiting.rows[1] === 'eternal,1,false', `待领取的不算起作用 ${JSON.stringify(R.waiting)}`); const none = await fight(false, MISS); A(none.legend === null, `没收下不起作用 ${JSON.stringify(none)}`);
  R.take = await page.evaluate(async () => { const { Runes } = await import('./src/systems/runes.js'), d = Runes.data(), n0 = Runes.take(); d.list = d.list.filter((r) => r.q > 1 || r.d).concat(d.list.filter((r) => r.q === 1 && !r.d).slice(3)); return [n0, Runes.take(), Runes.waiting.length, d.list.filter((r) => r.d).length].join(); }); A(R.take === '0,1,0,1', `腾出位置再收 ${R.take}`);
  // 6 带上、出战、复盘
  R.wear = await wearing('eternal'); A(R.wear[0] && R.wear[2] === '' && R.wear[3] === 'eternal', `带上 ${JSON.stringify(R.wear)}`);
  R.used = await fight(false, MISS, '6-used'); A(!R.used.lend && R.used.legend === 'eternal' && R.used.works && R.used.say.some((x) => /^永恒刻印：/.test(x)), `出战 ${JSON.stringify(R.used)}`);
  // 7 拿到另一件：两件同是水元素，带上会换下原来那件，先说清楚；换了以后出战的是新的
  await page.evaluate(async () => { const { Realm } = await import('./src/systems/realm.js'); Realm.setAim('hourglass'); }); R.other = await fight(true, { u: 0.01, v: 0.1, w: 0.9 }); A(R.other.got === '1,1' && R.other.bag.includes('hourglass') && R.other.legend === 'eternal', `第二件 ${JSON.stringify(R.other)}`);
  R.swap = await wearing('hourglass'); A(R.swap[0] && /带上会换下「永恒刻印」/.test(R.swap[1]) && R.swap[2] === '' && R.swap[3] === 'hourglass', `换着带 ${JSON.stringify(R.swap)}`);
  R.both = await legends('7-both'); A(R.both.rows.join('|') === 'hourglass,1,true|eternal,1,false' && R.both.say.join() === '正在起作用,得到过 1 枚', `两件都有 ${JSON.stringify(R.both)}`);
  await page.evaluate(async () => { const { Runes } = await import('./src/systems/runes.js'), s = window.__ES.scene.getScene('Rune'); s.closeSeal(); s.open(Runes.data().list.find((r) => r.d === 'eternal')); }); await S.shot('legend-7-detail', 400);
  R.detail = await page.evaluate((words) => (0, eval)(words)(window.__ES.scene.getScene('Rune')).filter((x) => /领域传奇 ·|多撑/.test(x)).join('|'), words); A(/领域传奇 · 永恒刻印（带上会换下「潮汐沙漏」）/.test(R.detail) && /一次展开最多多撑 9 秒/.test(R.detail), `详细说明 ${R.detail}`);
  // 8 缺字段的存档：旧版本的、别的设备同步来的
  R.old = [];
  for (const realm of [null, {}, { aim: 'eternal' }, { aim: 'eternal', clears: 2 }, { aim: 'gone', miss: null, got: null, clears: 1, last: 0 }]) {
    await page.evaluate(async (realm) => { const { Save } = await import('./src/systems/save.js'); Save.data.realm = JSON.parse(JSON.stringify(realm)); Save.data.runes = { list: [{ id: 1, el: 'water', q: 4, l: [['dmg', 1]], d: 'later' }], on: [1, 9], next: 2, seen: 1 }; }, realm);
    const a = await legends(), o = await fight(true, { u: 0.01, v: 0.9, w: 0.9 }); R.old.push([a.rows.length, o.got, o.clears, o.legend]);
    A(a.rows.length === 2 && o.got === '0,1' && o.clears === ((realm || {}).clears || 0) + 1 && (o.lend ? ['hourglass', 'eternal'].includes(o.legend) : o.legend === null), `缺字段 ${JSON.stringify([realm, o])}`);
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
