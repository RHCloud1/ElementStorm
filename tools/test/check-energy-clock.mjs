// T-058 体力时钟边界（Codex D20，docs/design-review-d20.md）：只测、不改规则。受控时钟（Energy.clock），回拨容错 ENERGY.rollbackCapMs 保持 1 小时。
//   记录每种情况的「补发」（比正常等待多给的点数）、余量（离下一点已攒的毫秒）、倒计时，写 energy-clock.md：
//   A 回拨 = 上限 − 1 ms → 回到原时间        B 回拨 = 上限 + 1 ms → 回到原时间（基准被拉回 → 会多给）
//   C 回拨 上限 + 6 分钟、来回三次             D B 中间重启（写盘 → 重载 → 再回到原时间）
//   E 正常等待 6 分钟 / 6 分钟 − 1 ms          F 回拨 30 分钟后正常往前走 36 分钟（只多给真实走过的部分）
// T-066 修复后改成断言：所有回拨 → 还原都不多给；正常等待、余量、倒计时不变；误设未来再改回不锁死；满额回拨扣费还原不多给；同进程用单调时钟。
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
    // 纯逻辑的几组：每组从 value 50、基准 = 上次同步 = 现在、没有欠账开始。
  //   跨进程（只给墙上时钟）：每次同步都像新开一次游戏；同一进程（另给单调时钟 monoClock）：能看出「改时间」和「真等」
  report.cases = await page.evaluate((T0) => {
    const E = window.__E, C = window.__C;
    const R = C.regenMs, CAP = C.rollbackCapMs;
    const run = (name, moves, inproc = false, value = 50) => {
      const e = E.data();
      e.value = value; e.at = T0; e.last = T0; e.gap = null;
      window.__T = T0; window.__M = 1e6;
      E._wall = null;
      E.monoClock = inproc ? () => window.__M : null;
      E.sync();
      let real = 0, spent = 0;
      const trail = [];
      for (const [kind, ms] of moves) {
        if (kind === 'set') window.__T = T0 + ms;                         // 改系统时钟（没有真实流逝）
        else if (kind === 'jump') window.__T += ms;                       // 时钟往前跳（没有真实流逝：休眠或手动）
        else if (kind === 'spend') { const full = e.value >= C.max; e.value -= ms; spent += ms; if (full) e.at = window.__T; continue; }
        else { window.__T += ms; window.__M += ms; real += ms; }         // 真实等待
        E.sync();
        trail.push({ t: window.__T - T0, value: e.value, at: e.at - T0, gap: e.gap ? { ...e.gap } : null });
      }
      const fair = Math.min(C.max, value + Math.floor(real / R)) - spent;
      const r = { name, inproc, value: e.value, fair, extra: e.value - fair, remainder: window.__T - e.at, nextIn: E.nextIn(), gap: e.gap ? { ...e.gap } : null, trail };
      E.monoClock = null; E._wall = null;
      return r;
    };
    return [
      run('A 回拨 上限−1ms → 回原时间', [['set', -(CAP - 1)], ['set', 0]]),
      run('B 回拨 上限+1ms → 回原时间', [['set', -(CAP + 1)], ['set', 0]]),
      run('C 回拨 上限+6分钟 来回三次', [['set', -(CAP + R)], ['set', 0], ['set', -(CAP + R)], ['set', 0], ['set', -(CAP + R)], ['set', 0]]),
      run('E1 正常等 6 分钟', [['wait', R]]),
      run('E2 正常等 6 分钟−1ms', [['wait', R - 1]]),
      run('F 回拨 30 分钟后真实等 36 分钟（跨进程）', [['set', -30 * 60000], ['wait', 36 * 60000]]),
      run('G 回拨 上限−1ms 后真实等 6 分钟（跨进程）', [['set', -(CAP - 1)], ['wait', R]]),
      run('H 误设半年后 → 改回 → 扣 10 → 等 6 分钟', [['set', 183 * 86400000], ['set', 86400000], ['spend', 10], ['wait', R]]),
      run('I 满额 → 回拨 30 分钟 → 扣 10 → 还原', [['set', -30 * 60000], ['spend', 10], ['set', 0]], false, C.max),
      run('J 离线正常 1 小时', [['wait', 3600000]]),
      run('K 回拨 上限+1ms → 真实等 30 分钟 → 还原（跨进程）', [['set', -(CAP + 1)], ['wait', 30 * 60000], ['set', 30 * 60000]]),
      run('P1 同进程：回拨 上限+1ms → 回原时间', [['set', -(CAP + 1)], ['set', 0]], true),
      run('P2 同进程：回拨 30 分钟 → 真实等 36 分钟 → 还原', [['set', -30 * 60000], ['wait', 36 * 60000], ['jump', 30 * 60000]], true),
      run('P3 同进程：时钟往前跳 1 小时（没有回拨，当休眠）', [['jump', 3600000]], true),
      run('P4 同进程：回拨 2 小时 → 往前拨 1 小时 → 再拨回原时间', [['set', -2 * 3600000], ['set', -3600000], ['set', 0]], true),
    ];
  }, T0);
  // D：回拨超过上限 → 写盘 → 重载 → 回到原时间
  await page.evaluate((T0) => { const E = window.__E, C = window.__C; const e = E.data(); e.value = 50; e.at = T0; e.last = T0; e.gap = null; E._wall = null; window.__T = T0; E.sync(); window.__T = T0 - (C.rollbackCapMs + 1); E.sync(); window.__S.flush(); localStorage.setItem('es.test.T', String(window.__T)); }, T0);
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
const zero = (p, msg) => A(by(p) && by(p).extra === 0, `${msg}（${JSON.stringify(by(p) && { value: by(p).value, fair: by(p).fair, gap: by(p).gap })}）`);
zero('A', 'A：上限内回拨再还原不多给');
zero('B', 'B：超过上限 1 ms 回拨再还原不多给（T-066 修复前多给 10）');
zero('C', 'C：来回三次不多给（修复前多 33）');
zero('D', 'D：中间重启也不多给（修复前多 10）');
A(by('E1') && by('E1').value === 51 && by('E2') && by('E2').value === 50 && by('E2').nextIn === 1, 'E：正常等待 6 分钟 +1，差 1 ms 不加、倒计时 1 ms');
A(by('F') && by('F').value === 51 && by('F').extra < 0, `F：跨进程上限内回拨后真实等待，回拨那段不恢复（限制，少给不多给）（${by('F') && by('F').value}）`);
A(by('G') && by('G').extra <= 0, 'G：跨进程上限内回拨，不多给');
A(by('H') && by('H').value === 100 - 10 + 1, `H：误设到半年后再改回，扣 10 后正常 6 分钟 +1、不锁死（往前改时间多给的那次无法防，见限制）（${by('H') && by('H').value}）`);
zero('I', 'I：满额回拨 → 扣费 → 还原不多给');
A(by('J') && by('J').value === 60 && by('J').extra === 0, 'J：离线正常 1 小时 +10');
A(by('K') && by('K').extra === 0 && by('K').value === 55, `K：回拨后真实等 30 分钟（+5）再还原，不重复算（${by('K') && by('K').value}）`);
zero('P1', 'P1：同进程回拨超过上限再还原不多给');
A(by('P2') && by('P2').extra === 0 && by('P2').value === 56, `P2：同进程回拨后真实等 36 分钟照常 +6、还原不多给（${by('P2') && by('P2').value}）`);
A(by('P3') && by('P3').value === 60, `P3：同进程没有回拨时往前跳按真实流逝算（可能是手机休眠，无法区分，记限制）（${by('P3') && by('P3').value}）`);
zero('P4', 'P4：同进程回拨 2 小时 → 拨回一半 → 拨回原时间不多给');
for (const c of cases) if (!/^[FG] /.test(c.name)) A((c.nextIn > 0 && c.nextIn <= regen) || c.value >= 100, `${c.name}：倒计时在 (0, 6 分钟] 之内（${c.nextIn}）`); // F / G 是上限内回拨的锁定期，倒计时会更长

let md = `# T-058 / T-066 体力时钟边界（check-energy-clock.mjs，受控时钟，异常判定线 ${cap / 60000} 分钟，每 ${regen / 60000} 分钟 +1）\n\n`;
md += '「跨进程」= 每次同步都像重新打开游戏（只有墙上时间）；「同进程」= 游戏开着时改时间（另有单调时钟对照）。\n\n';
md += '| 情况 | 结束点数 | 按真实流逝应得 | 多给 | 余量 ms | 倒计时 ms | 未还原的回拨欠账 |\n|---|---|---|---|---|---|---|\n';
for (const c of cases) md += `| ${c.name} | ${c.value} | ${c.fair} | ${c.extra} | ${c.remainder} | ${c.nextIn} | ${c.gap ? `${Math.round(c.gap.owed / 60000)} 分钟` : '—'} |\n`;
md += `\n## 规则（T-066 之后）\n\n- 回拨超过 ${cap / 60000} 分钟（或满额时任何回拨）：基准跟着往回挪（余量保留、不锁），回拨量记成欠账；时钟拨回去越过回拨前的时间时，基准往前挪 min(欠账, 这次跳过的时间)，所以拨回去不多给，期间真实等待照常算（K、H）。\n`;
md += '- 上限以内的回拨（跨进程）：保持 T-042 的做法，基准不动，回拨那段不恢复（F、G 少给，不多给）。\n';
md += '- 游戏开着时：用单调时钟对比，墙上时间少走超过 2 秒就记欠账并挪基准（不锁）；多走只在有欠账时抵扣（P1、P2、P4）。\n';
md += '- **限制**：没有欠账时时钟往前跳（P3）无法区分手机休眠和手动改快，照常算；离线 / 重启期间又改时间时，按 min(欠账, 离上次打开的时间) 抵，最多损失这一段真实等待。\n';
fs.writeFileSync(`${out}/energy-clock.md`, md);
await browser.close();
console.log(JSON.stringify({ errors: errs, report: { cases } }, null, 1));
