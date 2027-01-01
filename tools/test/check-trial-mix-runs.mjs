// 三个试验一起开的整局（T-168）：机器人带着圣器，从头打，会被打死；不报错、领域真的展开、新怪真的来过；同种子两遍一样。结果和三个都关的同种子并排列出来，只看不判
// 用法（CI：tools/test/ci.sh）：node check-trial-mix-runs.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-TRIALMIX-01.t2
 * @owner Claude
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/regalia.js, systems/campaign-domain.js, systems/foes.js, tools/test/lib/run-bot.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
import { playRun } from './lib/run-bot.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/', R = {}, errors = [], ALL = ['regalia', 'domain', 'foes'];
const A = (ok, what) => { if (!ok) errors.push(what); };
const LIST = [['光配风', 'laser', 'wind', 1], ['光配风二', 'laser', 'wind', 1], ['电配冰', 'chain', 'ice', 1], ['暗配暗', 'voidorb', 'void', 1], ['光配风 第 4 关', 'laser', 'wind', 4], ['光 第 4 关 都关', 'laser', null, 4]];
try {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), out = [];
  for (let i = 0; i < LIST.length; i += 3) out.push(...await Promise.all(LIST.slice(i, i + 3).map(async ([name, main, regalia, stage]) => [name, regalia, await playRun(browser, url, { stage, main, regalia, seed: 11, trials: regalia ? ALL : [], limit: 240, grow: stage > 1 ? 8 : 0, render: true, thin: 10, mortal: stage > 1 })])));
  await browser.close();
  for (const [name, regalia, r] of out) {
    const opens = (r.domain && r.domain.opens) || [], o = (R[name] = { sec: r.time, result: r.result, level: r.level, kills: r.kills, opens: opens.length, foes: (r.stats.foes || []).length, worn: r.stats.regalia || '-', step: r.logicMs, draw: r.renderMs, errors: r.errors.slice(0, 2) });
    A(r.errors.length === 0 && (regalia ? o.worn === regalia && o.foes >= 1 && (r.time < 120 || o.opens >= 1) : o.worn === '-' && o.foes === 0 && o.opens === 0), `${name} ${JSON.stringify(o)}`);
  }
  A(out[0][2].digest.join('\n') === out[1][2].digest.join('\n'), '同种子两遍不一样');
} catch (e) { errors.push('EXCEPTION: ' + (e.stack || e)); }
console.log(JSON.stringify({ errors, report: R }, null, 1));
