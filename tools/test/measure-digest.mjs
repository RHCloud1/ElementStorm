// 改美术前后打起来一不一样（手动跑，T-179）：同样的种子、同一个机器人，第 1、7 关开着新怪各打两局，把每 30 秒的战斗摘要打印出来；改动前后的分支各跑一次，两份要逐字相同
// 用法：gh workflow run check.yml --ref 分支 -f only="measure-digest"
import { chromium } from 'playwright';
import { playRun } from './lib/run-bot.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/', errs = [], report = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all([[1, 21, 'flame'], [1, 22, 'laser'], [7, 21, 'orbit'], [7, 22, 'nova']].map(async ([stage, seed, main]) => {
  try { const r = await playRun(browser, url, { stage, seed, main, limit: 240, mortal: false, thin: 30, trials: ['foes'] }); errs.push(...r.errors); report[`${stage}-${main}`] = { foes: r.stats.foes, gold: r.reward.gold, shards: r.reward.shards, hurt: r.hurt, digest: r.digest }; } catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
}));
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
