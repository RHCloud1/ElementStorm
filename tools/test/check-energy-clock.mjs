// T-058 体力时钟边界（Codex D20，docs/design-review-d20.md）：只测、不改规则。受控时钟（Energy.clock），回拨容错 ENERGY.rollbackCapMs 保持 1 小时。
//   记录每种情况的「补发」（比正常等待多给的点数）、余量（离下一点已攒的毫秒）、倒计时，写 energy-clock.md：
//   A 回拨 = 上限 − 1 ms → 回到原时间        B 回拨 = 上限 + 1 ms → 回到原时间（基准被拉回 → 会多给）
//   C 回拨 上限 + 6 分钟、来回三次             D B 中间重启（写盘 → 重载 → 再回到原时间）
//   E 正常等待 6 分钟 / 6 分钟 − 1 ms          F 回拨 30 分钟后正常往前走 36 分钟（只多给真实走过的部分）
// 断言的是现状（A 不多给、B 多给 floor((上限 + 1 ms) / 6 分钟) 点），这样规则改了测试会提醒；修正建议写在报告里。
// 用法（CI：tools/test/ci.sh）：node check-energy-clock.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），另写 energy-clock.md
/**
 * @module M08
 * @feature ES-ENERGY-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；只读 / 记录
 * @depends systems/energy.sync / nextIn, config/energy ENERGY.rollbackCapMs
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};
const T0 = Math.floor(Date.now() / 1000) * 1000; // 和真实时间同一量级：重载时主菜单会先按真实时钟同步一次

const bind = () => page.evaluate(async (T0) => {
  const { Energy } = await import('./src/systems/energy.js');
  const { ENERGY } = await import('./src/config/energy.js');
  const { Save } = await import('./src/systems/save.js');
  window.__E = Energy; window.__C = ENERGY; window.__S = Save;
  if (window.__T === undefined) window.__T = T0;
  Energy.clock = () => window.__T;
}, T0);

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await bind();
  // 纯逻辑的几组（同一页里跑，每组从 value 50、基准 = 现在开始）
  report.cases = await page.evaluate((T0) => {
    const E = window.__E, C = window.__C;
    const R = C.regenMs, CAP = C.rollbackCapMs;
    const run = (name, moves) => {
      const e = E.data();
      e.value = 50; e.at = T0;
      window.__T = T0;
      E.sync();
      let real = 0; // 真实经过的时间（只算向前走的部分，不算拨回再拨回）
      const trail = [];
      for (const [kind, ms] of moves) {
        if (kind === 'set') window.__T = T0 + ms;          // 改系统时钟（不是真实时间流逝）
        else { window.__T += ms; real += ms; }            // 真实等待
        E.sync();
        trail.push({ t: window.__T - T0, value: e.value, at: e.at - T0 });
      }
      const fair = 50 + Math.floor(real / R);
      return { name, value: e.value, fair, extra: e.value - fair, remainder: window.__T - e.at, nextIn: E.nextIn(), trail };
    };
    return [
      run('A 回拨 上限−1ms → 回原时间', [['set', -(CAP - 1)], ['set', 0]]),
      run('B 回拨 上限+1ms → 回原时间', [['set', -(CAP + 1)], ['set', 0]]),
      // 来回三次：每次回拨 上限 + 6 分钟（第一次补发后基准会落到原时间，回拨正好等于上限时不会再触发，所以多拨 6 分钟）
      run('C 回拨 上限+6分钟 来回三次', [['set', -(CAP + R)], ['set', 0], ['set', -(CAP + R)], ['set', 0], ['set', -(CAP + R)], ['set', 0]]),
      run('E1 正常等 6 分钟', [['wait', R]]),
      run('E2 正常等 6 分钟−1ms', [['wait', R - 1]]),
      run('F 回拨 30 分钟后真实等 36 分钟', [['set', -30 * 60000], ['wait', 36 * 60000]]),
      run('G 回拨 上限−1ms 后真实等 6 分钟', [['set', -(CAP - 1)], ['wait', R]]),
    ];
  }, T0);
  // D：回拨超过上限 → 写盘 → 重载 → 回到原时间
  await page.evaluate((T0) => { const E = window.__E, C = window.__C; const e = E.data(); e.value = 50; e.at = T0; window.__T = T0 - (C.rollbackCapMs + 1); E.sync(); window.__S.flush(); localStorage.setItem('es.test.T', String(window.__T)); }, T0);
  await page.evaluate(() => { window.__S.flush = () => {}; }); // 重载前不再写盘（保持刚才那份）
  await page.reload();
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { window.__T = +localStorage.getItem('es.test.T'); });
  await bind();
  report.restart = await page.evaluate((T0) => {
    const E = window.__E, C = window.__C;
    const e = E.data();
    const before = { value: e.value, at: e.at - T0 };
    window.__T = T0;
    E.sync();
    localStorage.removeItem('es.test.T');
    return { name: 'D B 中间重启', before, value: e.value, fair: 50, extra: e.value - 50, remainder: window.__T - e.at, nextIn: E.nextIn(), cap: C.rollbackCapMs, regen: C.regenMs };
  }, T0);
  await page.evaluate(() => { window.__E.clock = null; });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

const cases = [...(report.cases || []), ...(report.restart ? [report.restart] : [])];
const by = (p) => cases.find((c) => c.name.startsWith(p));
const cap = report.restart ? report.restart.cap : 3600000, regen = report.restart ? report.restart.regen : 360000;
const leak = Math.floor((cap + 1) / regen);
A(by('A') && by('A').extra === 0, `A：上限内回拨不多给（${JSON.stringify(by('A'))}）`);
A(by('B') && by('B').extra === leak, `B：超过上限回拨再拨回，现状多给 ${leak} 点（${by('B') && by('B').extra}）`);
const leakC = Math.floor((cap + regen) / regen) * 3;
A(by('C') && by('C').extra === leakC, `C：来回三次多给 ${leakC} 点（${by('C') && by('C').extra}）`);
A(by('D') && by('D').extra === leak, `D：中间重启同样多给 ${leak} 点（${by('D') && by('D').extra}）`);
A(by('E1') && by('E1').extra === 0 && by('E1').value === 51 && by('E2') && by('E2').value === 50 && by('E2').nextIn === 1, `E：正常等待 6 分钟 +1，差 1 ms 不加、倒计时 1 ms`);
A(by('F') && by('F').value === 51 && by('F').extra < 0, `F：回拨 30 分钟后真实等 36 分钟只 +1（回拨那段被锁住，少给不多给）（${JSON.stringify(by('F') && { value: by('F').value, fair: by('F').fair })}）`);
A(by('G') && by('G').extra <= 0, `G：上限内回拨后真实等 6 分钟（基准不动 → 这段被锁住，不多给）（${by('G') && by('G').value}）`);

let md = `# T-058 体力时钟边界（check-energy-clock.mjs，受控时钟，回拨容错 ${cap / 60000} 分钟，每 ${regen / 60000} 分钟 +1）\n\n`;
md += '| 情况 | 结束点数 | 按真实流逝应得 | 补发（多给） | 余量 ms | 倒计时 ms |\n|---|---|---|---|---|---|\n';
for (const c of cases) md += `| ${c.name} | ${c.value} | ${c.fair} | ${c.extra} | ${c.remainder} | ${c.nextIn} |\n`;
md += `\n## 结论\n\n- 上限以内（含正好差 1 ms）回拨：基准不动，回到原时间不多给；代价是回拨期间不恢复（G：回拨 59 分 59 秒后真实等 6 分钟，仍然 50）。\n`;
md += `- 超过上限 1 ms：基准拉回到回拨后的时间，再把时钟拨回去就按「回拨的那一段」补发 floor((上限 + 1 ms) / 6 分钟) = ${leak} 点；每次回拨超过上限都能重复（C：上限 + 6 分钟来回三次共多 ${leakC} 点），重启不影响（D）。\n- 上限以内回拨后真实往前走：回拨那段不恢复（F：拨回 30 分钟后真实等 36 分钟只 +1），玩家吃亏但不会被刷。\n`;
md += `- 正常等待：6 分钟整 +1，差 1 ms 不加、倒计时正好 1 ms（E）。\n\n## 修正建议（不在本次改）\n\n`;
md += '1. **记高水位**：存档多存一个「见过的最大时间」`hw`。回拨超过上限时照旧把基准拉回现在（不锁死），但之后算恢复时只认 `now − max(at, 回拨时刻起的真实流逝)`：具体做法是基准拉回时同时把 `hw` 留着，时钟回到 `hw` 之前的那段不计恢复（拨回去不补发），越过 `hw` 之后正常恢复。误设未来再改回来最多损失回拨那段，不会长期锁死，也不会多给。\n';
md += '2. **用单调时钟**（更根本）：安卓壳把 `SystemClock.elapsedRealtime()`（开机以来、不受改时间影响）和开机标识传给网页，同一次开机内按它算流逝；重启手机后再退回墙上时钟 + 上面的高水位规则。\n';
md += '3. 两种都只影响「改系统时间」的人，正常玩家不受影响；需要 Codex 决定是否值得做，以及上限保持 1 小时还是改成更短。\n';
fs.writeFileSync(`${out}/energy-clock.md`, md);
await browser.close();
console.log(JSON.stringify({ errors: errs, report: { cases } }, null, 1));
