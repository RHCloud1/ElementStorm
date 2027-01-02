// 土打飞行怪减半（ES-AIR-01）对照：只用土开局，第 1 关（第 60 秒起有蝙蝠）和第 3 关（一开局就是蝙蝠）各打前 3 分半，全额和减半用同样的种子，比死了几局、杀了几只、挨了多少（手动跑，T-188）
// 用法：gh workflow run check.yml --ref 分支 -f only="measure-earth-air"（-b / -c / -d 是另外几份种子）
import { chromium } from 'playwright';
import { playRun } from './lib/run-bot.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/', errs = [], rows = [], PART = globalThis.AIR_PART || 0, N = 20;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const jobs = []; for (let i = 0; i < N; i++) for (const stage of [1, 3]) for (const soft of [0, 1]) jobs.push([stage, 100 + PART * N + i, soft]);
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) { const [stage, seed, soft] = jobs.shift();
  try { const r = await playRun(browser, url, { stage, seed, main: 'guard', els: [], limit: 210, trials: soft ? ['air'] : [] }); errs.push(...r.errors); const fly = r.hurt.filter((h) => /蝙蝠|雷灵|小眼魔/.test(h.who)).reduce((n, h) => n + h.hp, 0); rows.push([stage, seed, soft, r.result === '死亡' ? 1 : 0, r.time, r.kills, r.hurt.reduce((n, h) => n + h.hp, 0), fly, r.level]); } catch (e) { errs.push('EXCEPTION: ' + String(e.message || e).slice(0, 300)); } } }));
await browser.close();
const mean = (L, k) => +(L.reduce((n, r) => n + r[k], 0) / L.length).toFixed(1), table = {};
for (const stage of [1, 3]) for (const soft of [0, 1]) { const L = rows.filter((r) => r[0] === stage && r[2] === soft); table[`第 ${stage} 关 ${soft ? '减半' : '全额'}`] = `${L.length} 局，死 ${L.filter((r) => r[3]).length}，平均撑 ${mean(L, 4)} 秒，杀 ${mean(L, 5)}，挨 ${mean(L, 6)}（飞行怪 ${mean(L, 7)}），等级 ${mean(L, 8)}`; }
console.log(JSON.stringify({ errors: errs, report: { table, rows: rows.map((r) => r.join()) } }, null, 1));
