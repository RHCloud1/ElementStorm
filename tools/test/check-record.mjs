// 同种子整局记录（T-108）：同样的参数打两遍逐段一样；关掉记录、量渲染帧也不改结算；换种子就不一样；要的字段都有。
// 用法（CI：tools/test/ci.sh）：node check-record.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
import { playRun } from './lib/run-bot.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const base = { stage: 1, main: 'flame', seed: 3, limit: 100, render: false };
let report = {};
try {
  const [a, off, drawn, other, pure] = await Promise.all([
    playRun(browser, url, base), playRun(browser, url, { ...base, record: false }), playRun(browser, url, { ...base, render: true, shots: [60] }),
    playRun(browser, url, { ...base, seed: 4 }), playRun(browser, url, { ...base, els: [] }),
  ]);
  const D = (r) => r.digest.join('\n');
  A(a.digest.length === 4, `每 30 秒一段 ${a.digest.length}`);
  A(D(a) === D(off), `关掉记录结算一样\n${a.digest}\n${off.digest}`);
  A(D(a) === D(drawn), `重放一样、画不画不影响\n${a.digest}\n${drawn.digest}`);
  A(D(a) !== D(other), '换种子不一样');
  A(off.pops === undefined && off.first === undefined, '关掉记录就没有记录');
  A(a.first.kill > 0 && a.first.kill < 20 && a.first.choice > 0 && a.first.lastSkill >= a.first.choice, `首杀、首末选择 ${JSON.stringify(a.first)}`);
  A(a.pops.filter((p) => p.kind === 'level').length === a.level - 1, `升级弹窗 = 升的级数 ${a.pops.length} ${a.level}`);
  A(a.logicMs.frames >= 2990 && a.logicMs.p95 > 0 && a.renderMs === null && drawn.renderMs.frames >= 12 && drawn.renderMs.p95 > 0, `逻辑帧和渲染帧分开 ${JSON.stringify([a.logicMs, drawn.renderMs])}`);
  A(drawn.shots.length === 1 && drawn.shots[0][1].length > 50000, '能截图');
  A(a.damage.length > 0 && Array.isArray(a.hurt) && a.reward.gold >= 0 && a.marks.length === 2, '伤害、受击、奖励、每分钟都有');
  A(!/[^\d ·]*\d .*\d/.test(pure.build.replace(/（.*）/, '')) && pure.pops.every((p) => p.pick !== 'new'), `纯系只有起始技能 ${pure.build}`);
  for (const r of [a, off, drawn, other, pure]) errs.push(...r.errors);
  report = { first: a.first, pops: a.pops.length, level: a.level, build: a.build, pure: pure.build, logic: a.logicMs, render: drawn.renderMs, digest: a.digest.map((d) => d.slice(0, 80)) };
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
