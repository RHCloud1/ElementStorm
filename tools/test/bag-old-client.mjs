// 新旧版本来回换存档（T-150，不进全套，要联网取旧代码）：用真的旧版代码跑模拟出来的存档，看哪里护不住。
//   新版做出「63/60 超额 + 两套搭配 + 待领取」→ 旧版（v0.1.20、v0.1.19）打开：一枚不少？搭配字段还在？→ 旧版一键分解 → 拿回新版：剩什么
// 用法：gh workflow run check.yml -f only="bag-old-client"；node bag-old-client.mjs [url] [outDir]
/**
 * @module M08
 * @feature ES-LOOT-05.o
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只报告；存档是脚本造的，不碰玩家的
 * @depends systems/runes, systems/loot-plan Kits, git 标签 v0.1.19 v0.1.20
 * @verify 本文件
 * @evidence docs/design-v3/bag-check.md
 * @completed pending
 */
import { chromium } from 'playwright';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const errs = [], R = {}, dir = fs.mkdtempSync(`${os.tmpdir()}/es-old-`), servers = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// 换版本 = 换一个网址（存档按网址分开），把存档原文搬过去，和手机上装别的版本再同步下来是一回事
async function run(at, save, fn) {
  const ctx = await browser.newContext({ viewport: { width: 270, height: 480 } }), page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${at}：${e.stack || e}`));
  if (save) await page.addInitScript((s) => { if (!sessionStorage.put) { sessionStorage.put = 1; localStorage.setItem('es.save', s); } }, save);
  await page.goto(at, { timeout: 90000 });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000, polling: 100 });
  const out = await page.evaluate(async (src) => {
    const { Save } = await import('./src/systems/save.js'), { Runes } = await import('./src/systems/runes.js'), C = await import('./src/config/runes.js');
    const r = await (0, eval)(`(${src})`)({ Save, Runes, C }); Save.flush();
    const d = Save.data.runes, ids = (l) => l.map((x) => x.id);
    return { out: r, list: ids(d.list), wait: ids(d.wait || []), on: d.on, kits: d.kits || null, next: d.next, save: localStorage.getItem('es.save') };
  }, fn.toString());
  await ctx.close();
  return out;
}
const brief = ({ save, list, wait, ...x }) => ({ ...x, bag: list.length, wait: wait.length });
try {
  const made = await run(url, null, async ({ Save, Runes, C }) => {
    const { Kits } = await import('./src/systems/loot-plan.js'), add = (el, q) => Runes.add({ el, q, l: [['dmg', 1], ['hp', 1], ['speed', 1], ['xp', 1]].slice(0, q) }).rune.id;
    const k = ['fire', 'ice', 'thunder', 'wind', 'earth', 'void'].map((el, i) => add(el, i < 3 ? 2 : 4)); // 第一套是绿的：旧版「一键分解白绿」会碰到
    for (const id of k.slice(0, 3)) Runes.equip(id); Kits.save(0); for (const id of k.slice(3)) Runes.equip(id, Runes.data().on.find((x) => k.indexOf(x) < 3)); Kits.save(1);
    while (!Runes.full) add('water', 1); add('light', 3); add('light', 4); for (const id of Runes.data().on.slice()) Runes.off(id);
    return { k, junk: Runes.junk().filter((r) => k.includes(r.id)).length };
  });
  R.made = brief(made);
  for (const [i, v] of ['v0.1.20', 'v0.1.19'].entries()) {
    execSync(`cd "$(git rev-parse --show-toplevel)" && git fetch -q --depth=1 origin refs/tags/${v}:refs/tags/${v} && mkdir -p ${dir}/${v} && git archive ${v} www | tar -x -C ${dir}/${v}`, { shell: '/bin/bash', stdio: ['ignore', 'ignore', 'inherit'] });
    const port = 8091 + i; servers.push(spawn('python3', [new URL('serve.py', import.meta.url).pathname, String(port), `${dir}/${v}/www`], { stdio: 'ignore' }));
    await new Promise((ok) => setTimeout(ok, 1500));
    const at = `http://127.0.0.1:${port}/`, o = (R[v] = {});
    const open = await run(at, made.save, () => null);
    o.open = { ...brief(open), same: JSON.stringify([open.list, open.wait, open.kits]) === JSON.stringify([made.list, made.wait, made.kits]) };
    const k = made.out.k, back = await run(url, open.save, ({ Runes }) => ({ guard: Runes.data().list.filter((r) => Runes.guard(r) === 'set').length })); o.back = brief(back);
    const drop = await run(at, made.save, ({ Runes }) => { const r = Runes.add({ el: 'fire', q: 3, l: [['dmg', 1]] }); return { id: r.rune.id, wait: r.wait }; }); o.drop = { ...brief(drop), dup: new Set([...drop.list, ...drop.wait]).size !== drop.list.length + drop.wait.length };
    const junk = await run(at, made.save, ({ Runes }) => ({ got: Runes.scrap((Runes.junk ? Runes.junk() : Runes.data().list.filter((r) => r.q <= 2)).map((r) => r.id)) })); o.junk = { ...brief(junk), kitLost: k.filter((id) => !junk.list.includes(id)).length };
    const locked = await run(url, made.save, ({ Runes }) => { for (const r of Runes.data().list) if (Runes.guard(r) === 'set') Runes.lock(r.id); });
    const safe = await run(at, locked.save, ({ Runes }) => ({ got: Runes.scrap(Runes.data().list.map((r) => r.id)) })); o.lockedFirst = { ...brief(safe), kitLost: k.filter((id) => !safe.list.includes(id)).length };
    const home = await run(url, junk.save, async () => { const { Kits } = await import('./src/systems/loot-plan.js'); return [0, 1].map((i) => { const l = Kits.look(i); return l && { have: l.have.length, missing: l.missing.length }; }); }); o.home = brief(home);
    if (!o.open.same || o.drop.dup) errs.push(`ASSERT: ${v} 打开新版存档就变样了 ${JSON.stringify(o)}`);
    if (v === 'v0.1.20' && o.lockedFirst.kitLost) errs.push(`ASSERT: ${v} 连锁着的也拆了`); // v0.1.19 还没有上锁，只报告
  }
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
for (const s of servers) s.kill();
await browser.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
process.exit(errs.length ? 1 : 0);
