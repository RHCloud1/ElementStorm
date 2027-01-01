// 画质不改变战斗（大纲第 14、15 章，ES-SET-01.q）：同种子、同一个机器人，高画质和「特效低 + 不震动 + 不飘数字」各打一局，
//   每 30 秒比一次时间、等级、击杀、生命、位置、随机序列、金币、场上怪数和构筑，全都要一样；打开试验「画面清爽」也一样。
// 用法（CI：tools/test/ci.sh）：node check-quality.mjs [url] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-SET-01.q
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码；有一处不同就写出是第几秒、哪一项先不同
 * @depends tools/test/lib/run-bot.js, systems/settings.js, systems/clarity.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
import { playRun } from './lib/run-bot.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/', errs = [], report = {};
const LOW = { fx: 'low', shake: false, numbers: false };
// 九种元素都要有人用到：els 定死学哪几个；试验挑会画满屏、会改打法的
const CASES = {
  plain: { stage: 4, main: 'flame', seed: 11, els: ['tornado', 'trail', 'nova'] },
  crowd: { stage: 6, main: 'chain', seed: 12, els: ['orbit', 'guard', 'voidorb'], trials: ['foes', 'land', 'golem', 'kin', 'charms'] },
  realm: { stage: 2, main: 'laser', seed: 13, realm: 'tide', legend: 'eternal', trials: ['realm'] },
  domain: { stage: 5, main: 'voidorb', seed: 14, trials: ['domain', 'regalia', 'grow', 'events'], regalia: 'fire' },
  fire: { stage: 1, main: 'flame', seed: 15, els: [], trials: ['domain', 'foes'] }, // 火领域（T-180）：低画质那张背景画布长宽各减半
  realmFire: { stage: 2, main: 'flame', seed: 16, els: [], realm: 'tide', trials: ['realm', 'domain'] },
};
const NAMES = ['时间', '等级', '击杀', '生命', '横坐标', '纵坐标', '随机序列', '金币', '场上怪数', '构筑'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const play = (c, extra) => playRun(browser, url, { limit: 120, mortal: false, record: false, thin: 30, ...c, ...extra }).catch((e) => ({ digest: [], errors: ['EXCEPTION: ' + (e.stack || e)] }));
const same = (name, a, b) => {
  if (a.digest.length < 4 || b.digest.length !== a.digest.length) { errs.push(`ASSERT: ${name} 段数 ${a.digest.length} ${b.digest.length}`); return; }
  for (let i = 0; i < a.digest.length; i++) {
    const x = a.digest[i].split('|'), y = b.digest[i].split('|'), k = x.findIndex((v, n) => v !== y[n]);
    if (k >= 0) { errs.push(`ASSERT: ${name} 第 ${x[0]} 秒起不一样：${x.map((v, n) => (v !== y[n] ? `${NAMES[n]} ${v} / ${y[n]}` : '')).filter(Boolean).join('，')}`); return; }
  }
};
const jobs = [];
for (const [name, c] of Object.entries(CASES)) jobs.push([name, 'high', c, {}], [name, 'low', c, { settings: LOW }]);
jobs.push(['plain', 'clear', CASES.plain, { trials: ['clear'] }]);
const R = {};
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) { const [name, kind, c, extra] = jobs.shift(), r = await play(c, extra); (R[name] ||= {})[kind] = r; errs.push(...r.errors); } }));
for (const [name, r] of Object.entries(R)) {
  same(`${name} 低画质`, r.high, r.low);
  if (r.clear) same(`${name} 画面清爽`, r.high, r.clear);
  if (r.low.fx !== 'low' || r.high.fx !== 'high') errs.push(`ASSERT: ${name} 画质没换上 ${r.high.fx} ${r.low.fx}`);
  if (/fire/i.test(name) && (r.high.canvas.join() !== 'fire,storm-celestial-Game' || r.low.canvas.join() !== 'fire,storm-celestial-Game-half')) errs.push(`ASSERT: ${name} 火领域的画布 ${r.high.canvas} ${r.low.canvas}`);
  report[name] = { level: r.high.level, kills: r.high.kills, build: r.high.build, last: r.high.digest.at(-1) };
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
