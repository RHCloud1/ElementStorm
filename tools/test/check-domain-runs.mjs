// 主线元素领域的整局（T-156，试验 domain）：机器人从头打，不报错、领域真的放得出来、同种子两遍一样；每 30 秒真画几张，量一步的耗时
//   从 check-domain 拆出来的（2027-01-01）：领域的满屏画每步都重画时，五局一起要四十多分钟，把整组拖过了 60 分钟；这里隔 10 步画一次（run-bot 的 thin）
// 用法（CI：tools/test/ci.sh）：node check-domain-runs.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-DOMAIN-02.t3
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/campaign-domain.js, config/trials.js, tools/test/lib/run-bot.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
import { playRun } from './lib/run-bot.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/', R = {}, errors = [];
const A = (ok, what) => { if (!ok) errors.push(what); };
try {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const runs = await Promise.all([['开', ['domain'], 1], ['开二', ['domain'], 1], ['关', [], 1], ['第 4 关', ['domain'], 4], ['加泥石流', ['domain', 'mud', 'events', 'gulp'], 2]].map(async ([n, trials, stage]) => [n, await playRun(browser, url, { stage, main: 'flame', seed: 5, trials, limit: 260, grow: stage > 1 ? 8 : 0, render: true, thin: 10, mortal: false })]));
  await browser.close();
  R.runs = Object.fromEntries(runs.map(([n, r]) => [n, { sec: r.time, level: r.level, starts: r.stats.storm && r.stats.storm.starts.map((x) => `${x.t}${x.el}`), logic: r.logicMs, errors: r.errors.slice(0, 2) }]));
  for (const [n, r] of runs) A(r.errors.length === 0 && (n === '关' || (r.stats.storm && r.stats.storm.starts.length >= (n.startsWith('开') ? 1 : 2))), `${n} ${JSON.stringify(R.runs[n])}`);
  A(runs[0][1].digest.join('\n') === runs[1][1].digest.join('\n'), '同种子两遍不一样');
} catch (e) { errors.push('EXCEPTION: ' + (e.stack || e)); }
console.log(JSON.stringify({ errors, report: R }, null, 1));
