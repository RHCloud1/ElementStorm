// 定向保底值多少（T-151，不进全套）：同一颗种子，把「第三次必得」的保底关掉 / 打开各跑一遍，别的都不变。
//   直接调游戏里的 Hunt.settle，抽档、抽词缀走同一串随机数；分普通 / 噩梦，分前两次碰运气 / 第三次必得
//   报：每十场有效胜利多几枚、各档占比、全部分解能多几片碎片（上限）、按那一档的重洗价能多洗几次、只拆白绿时多几片
// 用法：gh workflow run check.yml -f only="hunt-cost"；node hunt-cost.mjs [url] [outDir]
/**
 * @module M08
 * @feature ES-HUNT-01.c
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读配置和规则；临时改 HUNT.floor 只在测试页面里
 * @depends systems/hunt.settle, config/farm HUNT, config/runes
 * @verify 本文件
 * @evidence docs/design-v3/hunt-cost.md
 * @completed pending
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const browser = await chromium.launch(), page = await browser.newPage(), errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
let rows = [];
try {
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000 });
  rows = await page.evaluate(async () => {
    const { Hunt, hardOf } = await import('./src/systems/hunt.js'), { HUNT } = await import('./src/config/farm.js'), { Runes } = await import('./src/systems/runes.js'), { Save } = await import('./src/systems/save.js'), { TIERS } = await import('./src/config/runes.js');
    window.__ES.loop.stop(); Save.markDirty = () => {}; Save.flush = () => {};
    const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const real = HUNT.floor.slice(), WINS = 200000, rows = [];
    for (const n of [1, 2, 4, 7, 8, 9, 11, 14]) for (const floor of [[1, 1], real]) {
      HUNT.floor[0] = floor[0]; HUNT.floor[1] = floor[1];
      Save.data.hunt = { el: 'fire', wins: {}, got: {} }; Save.data.runes = { list: [], on: [], next: 1, seen: 0 };
      const luck = rng(1510 + n), q = { early: [0, 0, 0, 0, 0], sure: [0, 0, 0, 0, 0] };
      let k = 0;
      for (let i = 0; i < WINS; i++) {
        const sure = Hunt.odds('fire', hardOf(n)) >= 1, each = rng((n * 7919 + i) | 0); // 每一场自己一串随机数：保底改了这一枚，不会带歪后面的
        const r = Hunt.settle({ hunt: { el: 'fire', u: luck() } }, n, each);
        if (r.rune) { q[sure ? 'sure' : 'early'][r.rune.q - 1]++; k++; Runes.data().list.length = 0; Runes.data().wait.length = 0; }
      }
      rows.push({ stage: n, hard: hardOf(n), floor: floor[hardOf(n) ? 1 : 0], per10: k / WINS * 10, q });
    }
    HUNT.floor[0] = real[0]; HUNT.floor[1] = real[1];
    return { rows, tiers: TIERS.map((t) => ({ name: t.name, scrap: t.scrap, reroll: t.reroll })), WINS };
  });
  const { tiers, WINS } = rows, sum = (a) => a.reduce((x, y) => x + y, 0), shard = (q, upto = 5) => sum(q.slice(0, upto).map((c, i) => c * tiers[i].scrap)) / WINS * 10, share = (q) => q.map((c) => +(c / Math.max(1, sum(q)) * 100).toFixed(1));
  const md = ['| 关 | 每十场定向得几枚 | 其中必得 | 前两次（白绿蓝紫橙 %） | 必得·改前 | 必得·改后 | 全拆多几片/十场 | 只拆白绿时多几片/十场 | 紫橙合计枚数/十场 改前→后 |', '|---|---|---|---|---|---|---|---|---|'], res = [];
  for (let i = 0; i < rows.rows.length; i += 2) {
    const [a, b] = [rows.rows[i], rows.rows[i + 1]], all = (r) => r.q.early.map((c, k) => c + r.q.sure[k]), hi = (r) => (all(r)[3] + all(r)[4]) / WINS * 10;
    const o = { stage: a.stage, hard: a.hard, per10: +a.per10.toFixed(2), same: a.per10 === b.per10, sure10: +(sum(a.q.sure) / WINS * 10).toFixed(2), early: share(a.q.early), earlySame: a.q.early.join() === b.q.early.join(), sureBefore: share(a.q.sure), sureAfter: share(b.q.sure), allScrap: [+shard(all(a)).toFixed(1), +shard(all(b)).toFixed(1)], low: [+shard(all(a), 2).toFixed(1), +shard(all(b), 2).toFixed(1)], high: [+hi(a).toFixed(3), +hi(b).toFixed(3)] };
    res.push(o);
    md.push(`| ${o.stage}${o.hard ? '（噩梦）' : ''} | ${o.per10} | ${o.sure10} | ${o.early.join(' / ')} | ${o.sureBefore.join(' / ')} | ${o.sureAfter.join(' / ')} | ${(o.allScrap[1] - o.allScrap[0]).toFixed(1)}（${o.allScrap.join(' → ')}） | ${(o.low[1] - o.low[0]).toFixed(1)}（${o.low.join(' → ')}） | ${o.high.join(' → ')} |`);
    if (!o.same || !o.earlySame || a.q.sure[3] !== b.q.sure[3] || a.q.sure[4] !== b.q.sure[4]) errs.push(`ASSERT: 第 ${o.stage} 关：保底只该动必得那枚的白绿蓝 ${JSON.stringify(o)}`);
  }
  fs.writeFileSync(`${out}/hunt-cost.md`, md.join('\n') + '\n');
  rows = { wins: WINS, tiers, rows: res };
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ ...rows, errors: errs }, null, 1));
process.exit(errs.length ? 1 : 0);
