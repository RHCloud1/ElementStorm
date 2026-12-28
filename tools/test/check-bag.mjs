// 满背包换装与旧档（ES-LOOT-05，T-150）：一枚一枚、一片一片地对账。
//   每一步之后：每个编号只在一个地方（背包 / 待领取 / 已分解），没有多、没有少、没有重号；词缀和档没变；碎片增减 = 分解掉的那几枚；带着的都在背包里
//   steps  60 格满 + 带三枚 → 三枚都卸下（63/60）→ 新掉的进待领取 → 两套互换 → 缺一件 → 上锁 → 批量分解 → 重开 → 从账号恢复
//   road   T-147：试验开关全关、只开推荐的、只开核心整理，三种都拆不掉搭配里的
//   fuzz   固定种子乱点 1500 步（掉、带、卸、换、存搭配、换搭配、分解、锁、领、重洗、重开、恢复），步步对账
// 用法（CI：tools/test/ci.sh）：node check-bag.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-LOOT-05
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；只用测试浏览器自己的存档
 * @depends systems/runes, systems/loot-plan Kits, systems/save, systems/cloud.replace
 * @verify 本文件
 * @evidence docs/design-v3/bag-check.md
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 270, height: 480 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };

const boot = async (book = null) => {
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000, polling: 100 });
  await page.evaluate(async (book) => {
    const f = (n) => import(`./src/systems/${n}.js`), { Rng } = await import('./src/core/rng.js'), C = await import('./src/config/runes.js');
    const B = (window.B = { Save: (await f('save')).Save, Runes: (await f('runes')).Runes, Kits: (await f('loot-plan')).Kits, Cloud: (await f('cloud')).Cloud, Rng, C });
    // 账本：在游戏外面另记一份。all = 每个编号原来的样子；gone = 应该没了的；shards = 应该有多少碎片
    B.book = book || { all: {}, gone: [], shards: {} };
    B.reset = () => { const d = B.Save.data; d['runes'] = { list: [], on: [], next: 1, seen: 0 }; d.shards = {}; d.trials = []; B.book = { all: {}, gone: [], shards: {} }; B.Save.flush(); };
    B.drop = (el, q) => { const r = B.C.rollRune(el, q, B.rnd), o = B.Runes.add(r); B.book.all[r.id] = JSON.stringify([r.el, r.q, r.l]); if (o.scrap) { B.book.gone.push(r.id); B.pay(r.el, o.scrap.n); } return r.id; };
    B.pay = (el, n) => { B.book.shards[el] = (B.book.shards[el] || 0) + n; };
    B.scrap = (ids) => { const { list } = B.Runes.preview(ids); for (const r of list) { B.book.gone.push(r.id); B.pay(r.el, B.C.tierOf(r).scrap); } const n = B.Runes.scrap(ids); return { gone: list.map((r) => r.id), n }; };
    // 对账：有错就返回一句话
    B.audit = () => {
      const d = B.Runes.data(), bag = d.list.map((r) => r.id), wait = d.wait.map((r) => r.id), here = [...bag, ...wait], want = Object.keys(B.book.all).map(Number).filter((id) => !B.book.gone.includes(id));
      if (new Set(here).size !== here.length) return `重号 ${here}`;
      const lost = want.filter((id) => !here.includes(id)), extra = here.filter((id) => !want.includes(id));
      if (lost.length || extra.length) return `少了 ${lost}，多了 ${extra}`;
      for (const r of [...d.list, ...d.wait]) if (JSON.stringify([r.el, r.q, r.l]) !== B.book.all[r.id]) return `${r.id} 变样了`;
      if (d.on.some((id) => !bag.includes(id)) || new Set(d.on).size !== d.on.length || d.on.length > 3) return `带着的不对 ${d.on}`;
      if (new Set(d.on.map((id) => B.Runes.get(id).el)).size !== d.on.length) return '带了两枚同元素';
      if (here.some((id) => id >= d.next)) return '下一个编号会重';
      for (const el of B.C.RUNE_ELEMENTS) if (B.Save.shards(el) !== (B.book.shards[el] || 0)) return `${el} 碎片 ${B.Save.shards(el)}，应是 ${B.book.shards[el] || 0}`;
      return '';
    };
    B.state = () => { const d = B.Runes.data(); return { list: d.list.length, used: B.Runes.used, wait: d.wait.length, on: d.on.slice(), full: B.Runes.full, audit: B.audit() }; };
    let a = 150; B.rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    B.seed = (n) => { a = n; };
  }, book);
};
const reopen = async () => { const book = await page.evaluate(() => { window.B.Save.flush(); return window.B.book; }); await page.reload({ timeout: 90000 }); await boot(book); };
const step = async (name, fn, arg) => { const r = await page.evaluate(([src, arg]) => { const out = (0, eval)(`(${src})`)(arg); return { out, ...window.B.state() }; }, [fn.toString(), arg ?? null]); (R.steps ||= []).push({ name, ...r }); A(!r.audit, `${name}：${r.audit}`); return r; };

try {
  await page.goto(url, { timeout: 90000 });
  await boot();

  // ---- 一步一步 ----
  let s = await step('带三枚 + 背包正好 60', () => { const { B } = window; B.reset(); B.k = ['fire', 'ice', 'thunder', 'wind', 'earth', 'void'].map((el) => B.drop(el, 4)); for (const id of B.k.slice(0, 3)) B.Runes.equip(id); while (!B.Runes.full) B.drop('water', 1 + Math.floor(B.rnd() * 3)); return B.k; });
  const k = s.out;
  A(s.list === 63 && s.used === 60 && s.wait === 0 && s.full, `带着的不占格 ${JSON.stringify(s)}`);
  s = await step('满了再掉一枚', () => window.B.drop('light', 5)); A(s.wait === 1 && s.list === 63, `新的进待领取 ${JSON.stringify(s)}`);
  await step('存第一套', () => window.B.Kits.save(0));
  s = await step('三枚全卸下', () => window.B.k.slice(0, 3).map((id) => window.B.Runes.off(id))); A(s.list === 63 && s.used === 63 && !s.on.length && s.wait === 1, `暂时超额 63/60，一枚不少 ${JSON.stringify(s)}`);
  s = await step('超额时领取', () => window.B.Runes.take()); A(s.out === 0 && s.wait === 1, `没空位领不了、也不丢 ${JSON.stringify(s)}`);
  await step('带另外三枚、存第二套', () => { const { B } = window; for (const id of B.k.slice(3)) B.Runes.equip(id); return B.Kits.save(1); });
  for (let i = 0; i < 6; i++) { s = await step(`第 ${i + 1} 次互换`, (i) => window.B.Kits.wear(i % 2), i); A(s.on.join() === (i % 2 ? k.slice(3) : k.slice(0, 3)).join() && s.used === 60 && s.list === 63, `整套换过去 ${JSON.stringify(s)}`); }
  // 开关全关、推荐的、只开核心整理：分解全部都拆不掉搭配里的（T-147）
  R.road = [];
  for (const [name, trials] of [['全关', []], ['推荐试玩', await page.evaluate(async () => (await import('./src/config/trials.js')).TRIAL_PRESETS.pick.ids)], ['只开核心整理', ['loot']]]) R.road.push(await page.evaluate(([name, trials]) => { const { B } = window; B.Save.data.trials = trials; const all = B.Save.data.runes.list.map((r) => r.id), { list } = B.Runes.preview(B.k), junk = B.Runes.junk().some((r) => B.k.includes(r.id)); return { name, hit: list.length, junk, guard: B.k.map((id) => B.Runes.guard(B.Runes.get(id))), n: all.length }; }, [name, trials]));
  A(R.road.every((x) => !x.hit && !x.junk && x.guard.every((g) => g === 'on' || g === 'set')), `六枚都护着 ${JSON.stringify(R.road)}`);
  await step('锁一枚', () => { const { B } = window, r = B.Runes.data().list.find((x) => x.el === 'water'); B.locked = r.id; return B.Runes.lock(r.id); });
  s = await step('传进全部编号批量分解', () => { const { B } = window, d = B.Runes.data(), r = B.scrap([...d.list, ...d.wait].map((x) => x.id)); return { ...r, left: d.list.map((x) => x.id), locked: B.locked, kept: [B.locked, ...B.k].every((id) => B.Runes.get(id)) }; });
  A(s.out.kept && s.list === 7 && s.out.n > 0, `剩下的正好是六枚搭配 + 一枚锁着的 ${JSON.stringify(s)}`);
  s = await step('同一批再点一次', () => { const { B } = window, d = B.Runes.data(); return B.scrap(Object.keys(B.book.all).map(Number)); }); A(s.out.n === 0, `不会多给碎片 ${JSON.stringify(s.out)}`);
  s = await step('缺一件再换上', () => { const { B } = window; B.Kits.wear(1); const id = B.k[0]; B.Kits.list()[0].ids = B.Kits.list()[0].ids.slice(); B.book.gone.push(id); B.Save.data.runes.list = B.Save.data.runes.list.filter((r) => r.id !== id); const look = B.Kits.look(0); return { wear: B.Kits.wear(0), have: look.have.length, missing: look.missing }; });
  A(s.out.wear && s.out.have === 2 && s.out.missing.length === 1 && s.on.length === 2, `缺的不补，另外两枚照换 ${JSON.stringify(s)}`);
  // 超额状态下重开、从账号恢复
  await step('再装满、卸下来超额', () => { const { B } = window; while (!B.Runes.full) B.drop('poison', 2); B.drop('light', 3); B.drop('light', 4); for (const id of B.Runes.data().on.slice()) B.Runes.off(id); });
  const before = await page.evaluate(() => JSON.stringify(window.B.Save.data.runes));
  await reopen();
  s = await step('重开', () => null); A(s.used > 60 && (await page.evaluate(() => JSON.stringify(window.B.Save.data.runes))) === before, `重开以后原样 ${JSON.stringify(s)}`);
  // 云端那份存着现在的样子；本机又动了几下，然后选了云端：回到云端那份，一枚不多一枚不少
  s = await step('从账号恢复', () => { const { B } = window, cloud = JSON.parse(JSON.stringify(B.Save.data)), book = JSON.stringify(B.book); B.scrap(B.Save.data.runes.list.slice(-20).map((r) => r.id)); B.drop('fire', 5); B.Save.replace(cloud, ['settings', 'sfx', 'perfHud']); B.book = JSON.parse(book); return B.Kits.any(); });
  A(s.used > 60 && s.out && (await page.evaluate(() => JSON.stringify(window.B.Save.data.runes))) === before, `和云端那份一样、搭配还在 ${JSON.stringify(s)}`);
  s = await step('恢复以后再掉一枚', () => window.B.drop('ice', 2)); A(s.wait === 3, `新的编号不会和旧的重 ${JSON.stringify(s)}`);
  await reopen();

  // ---- 乱点 ----
  R.fuzz = [];
  for (const seed of [1501, 1502, 1503]) {
    await page.evaluate((seed) => { const { B } = window; B.reset(); B.seed(seed); B.log = []; }, seed);
    let bad = null, peak = 0, wait = 0; const count = {};
    for (let part = 0; part < 5 && !bad; part++) {
      const r = await page.evaluate(() => {
        const { B } = window, pick = (l) => l[Math.floor(B.rnd() * l.length)], els = B.C.RUNE_ELEMENTS, d = () => B.Runes.data(), n = {}; let peak = 0, wait = 0;
        const ops = {
          drop: () => B.drop(pick(els), 1 + Math.floor(B.rnd() * 5)), drop2: () => { for (let i = 0; i < 6; i++) B.drop(pick(els), 1 + Math.floor(B.rnd() * 5)); },
          equip: () => { const r = pick(d().list); if (r) B.Runes.equip(r.id, pick(d().on) ?? null); }, off: () => { const id = pick(d().on); if (id) B.Runes.off(id); }, offAll: () => d().on.slice().forEach((id) => B.Runes.off(id)),
          save: () => B.Kits.save(Math.floor(B.rnd() * 2)), wear: () => B.Kits.wear(Math.floor(B.rnd() * 2)), kitDrop: () => B.rnd() < 0.2 && B.Kits.drop(Math.floor(B.rnd() * 2)),
          scrap: () => { const l = [...d().list, ...d().wait].filter(() => B.rnd() < 0.15).map((r) => r.id); B.scrap(l); }, junk: () => B.rnd() < 0.3 && B.scrap(B.Runes.junk().map((r) => r.id)),
          lock: () => { const r = pick([...d().list, ...d().wait]); if (r) B.Runes.lock(r.id); }, take: () => B.Runes.take(), auto: () => B.Runes.setAuto(Math.floor(B.rnd() * 2)),
          reroll: () => { const r = pick(d().list); if (!r) return; const i = Math.floor(B.rnd() * r.l.length), cost = B.Runes.costOf(r), line = B.Runes.reroll(r.id, i, B.rnd); if (!line) return; B.book.shards[r.el] -= cost; if (B.rnd() < 0.5) { B.Runes.keep(r.id, i, line); B.book.all[r.id] = JSON.stringify([r.el, r.q, r.l]); } },
          restore: () => { if (B.rnd() < 0.3) B.Save.replace(JSON.parse(JSON.stringify(B.Save.data)), ['settings', 'sfx', 'perfHud']); },
          trials: () => { B.Save.data.trials = pick([[], ['loot'], ['loot', 'hunt', 'seal']]); },
        };
        const keys = [...Object.keys(ops), 'drop2', 'drop2'];
        for (let i = 0; i < 100; i++) {
          const k = pick(keys), safe = [...d().list, ...d().wait].filter((r) => r.lock || B.Kits.using(r.id).length || d().on.includes(r.id)).map((r) => r.id);
          ops[k](); n[k] = (n[k] || 0) + 1; B.log.push(k);
          const e = B.audit() || (safe.some((id) => !B.Runes.get(id) && !d().wait.some((r) => r.id === id)) ? '护着的被拆了' : '');
          peak = Math.max(peak, B.Runes.used); wait = Math.max(wait, d().wait.length);
          if (e) return { bad: `第 ${B.log.length} 步 ${k}：${e}；前面 ${B.log.slice(-8).join(' ')}` };
        }
        return { n, peak, wait };
      });
      bad = r.bad || null; peak = Math.max(peak, r.peak || 0); wait = Math.max(wait, r.wait || 0);
      for (const [k, v] of Object.entries(r.n || {})) count[k] = (count[k] || 0) + v;
      const log = await page.evaluate(() => window.B.log);
      await reopen();
      await page.evaluate(([log, s]) => { window.B.log = log; window.B.seed(s); }, [log, seed * 10 + part]);
      const e = await page.evaluate(() => window.B.audit()); if (!bad && e) bad = `第 ${log.length} 步后重开：${e}`;
    }
    R.fuzz.push({ seed, bad, peak, wait, count });
    A(!bad, `种子 ${seed}：${bad}`);
    A(peak > 60 && wait > 0, `种子 ${seed} 真的撑满过 ${peak} / ${wait}`);
  }
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
if (errs.length) process.exit(1);
