// T-041 战败页关闭后补返能量 + T-042 时钟回拨恢复余量（Codex D19 §A，docs/design-review-d19.md）：
//   T-041
//   - 有首通记录的第一关重玩：100 → 90，死在结算页（提示 +5）直接刷新 → 主菜单 95，再刷新仍 95（只返一次）
//   - 复活立即取消待返：复活后关应用不返；复活后再死重新登记 → 刷新补返
//   - 主动放弃、普通中断（没有快照也没有登记）不返
//   - 接近上限：97 时提示 +3（注明上限）、刷新补到 100；满额时提示已满
//   - 从结算页重试：旧局返 5 一次、新局照扣 10，刷新不再多返
//   T-042（受控时钟 Energy.clock）
//   - value 50、基准 1200000：输入 1200000 / 600000 / 1200000 → 50 / 50 / 50，再到 1560000 → 51
//   - 余量保留（回拨前已攒 5 分钟，回去后 1 分钟就到点）；多次回拨不多发；回拨后向前校时按原基准补
//   - 回拨超过 rollbackCapMs：基准拉回现在（不长期锁死）；倒计时 = 基准 + 6 分钟 − 现在
//   - 真实重载：基准在未来 10 分钟 → 重载后基准不动、倒计时约 16 分钟；在未来 3 天 → 基准拉回、倒计时约 6 分钟
// 用法（CI：tools/test/ci.sh）：node check-energy-sync.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M08
 * @feature ES-ENERGY-01.s
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/energy（markDefeat / clearDefeat / settleDefeat / sync）, GameScene.endRun / revive, MenuScene.create
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive() && window.__ES.scene.getScene('Menu').cards, null, { timeout: 20000, polling: 100 });
const bind = () => page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); const { Save } = await import('./src/systems/save.js'); window.__EN = Energy; window.__S = Save; });
const val = () => page.evaluate(() => window.__EN.value);
const disk = () => page.evaluate(() => { const d = JSON.parse(localStorage.getItem('es.save')); return { value: d.energy && d.energy.value, charge: d.energy && d.energy.charge, run: !!d.run }; });
const reload = async () => { await page.reload(); await menuUp(); await bind(); return page.evaluate(() => ({ value: window.__EN.value, refund: window.__ES.scene.getScene('Menu').defeatRefund, charge: window.__EN.data().charge })); };
async function play(n) {
  const started = await page.evaluate((n) => { const m = window.__ES.scene.getScene('Menu'); const g = window.__ES.scene.getScene('Game'); if (g && g.enemies) g.enemies.__old = true; m.startStage(n, true); return !m.energyDialog; }, n);
  if (!started) return false;
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.run && g.run.energyDone && g.run.time > 0.2; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {}; });
  return true;
}
const die = async () => {
  await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 10000, polling: 100 });
  return page.evaluate(() => { const go = window.__ES.scene.getScene('GameOver'); return go.energyLine ? go.energyLine.text : null; });
};
const revive = async () => {
  await page.evaluate(() => window.__ES.scene.getScene('Game').revive());
  await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000, polling: 100 });
};
const setEnergy = (v) => page.evaluate((v) => { const e = window.__EN.data(); e.value = v; e.at = Date.now(); e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走 window.__S.flush(); }, v);

try {
  await page.goto(url);
  await menuUp();
  await bind();
  await page.evaluate(() => { const S = window.__S; S.data.gold = 50000; S.record(1, { time: 400, kills: 10, cleared: true, stars: 1 }); S.flush(); });
  await reload();
  await setEnergy(100);

  // ---------- Codex 复现：死在结算页直接刷新 ----------
  const a = {};
  await play(1);
  a.charged = await val();
  a.line = await die();
  a.disk = await disk();
  a.r1 = await reload();
  a.r2 = await reload();
  report.repro = a;
  A(a.charged === 90, `第一关重玩扣 10（${a.charged}）`);
  A(a.line && a.line.includes('+5'), `结算页提示返 5（${a.line}）`);
  A(a.disk.charge && a.disk.charge.defeat === true && !a.disk.charge.refunded && !a.disk.run, `死亡当帧写盘：登记待返、快照清掉（${JSON.stringify(a.disk)}）`);
  A(a.r1.value === 95 && a.r1.refund === 5 && a.r1.charge.refunded, `刷新后主菜单补返到 95（${JSON.stringify(a.r1)}）`);
  A(a.r2.value === 95 && a.r2.refund === 0, `再刷新不重复返（${JSON.stringify(a.r2)}）`);

  // ---------- 复活取消待返；复活后再死重新登记 ----------
  const b = {};
  await play(1);
  b.charged = await val();
  await die();
  await revive();
  b.disk = await disk();
  b.r1 = await reload();
  await play(1);
  b.charged2 = await val();
  await die();
  await revive();
  b.line2 = await die();
  b.disk2 = await disk();
  b.r2 = await reload();
  report.revive = b;
  A(b.charged === 85, `扣到 85（${b.charged}）`);
  A(b.disk.charge && b.disk.charge.defeat === false, `复活立即取消待返（${JSON.stringify(b.disk.charge)}）`);
  A(b.r1.value === 85 && b.r1.refund === 0, `复活后关应用不返（${JSON.stringify(b.r1)}）`);
  A(b.charged2 === 75 && b.line2 && b.line2.includes('+5') && b.disk2.charge.defeat === true, `复活后再死重新登记（${JSON.stringify(b.disk2.charge)}）`);
  A(b.r2.value === 80 && b.r2.refund === 5, `刷新补返到 80（${JSON.stringify(b.r2)}）`);

  // ---------- 主动放弃、普通中断不返 ----------
  const c = {};
  await play(1);
  c.charged = await val();
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').cards = null; window.__ES.scene.getScene('Game').toMenu(); });
  await menuUp();
  c.abandon = await val();
  c.r1 = await reload();
  await play(1);
  c.charged2 = await val();
  await page.evaluate(() => window.__S.setRun(null, true)); // 没有快照、也没有战败登记
  c.r2 = await reload();
  report.noRefund = c;
  A(c.charged === 70 && c.abandon === 70 && c.r1.value === 70 && c.r1.refund === 0, `主动放弃不返（${JSON.stringify(c)}）`);
  A(c.charged2 === 60 && c.r2.value === 60 && c.r2.refund === 0, `中断（无快照、无登记）不推断战败（${JSON.stringify(c.r2)}）`);

  // ---------- 接近上限 / 满额 ----------
  const d = {};
  await setEnergy(100);
  await play(1);
  await page.evaluate(() => { const e = window.__EN.data(); e.value = 97; e.at = Date.now(); e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走 });
  d.line = await die();
  d.r1 = await reload();
  await play(1);
  await page.evaluate(() => { const e = window.__EN.data(); e.value = 100; e.at = Date.now(); e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走 });
  d.lineFull = await die();
  d.r2 = await reload();
  report.cap = d;
  A(d.line && d.line.includes('+3') && d.line.includes('上限'), `97 时提示实际可返 +3、注明上限（${d.line}）`);
  A(d.r1.value === 100 && d.r1.refund === 3, `刷新补到 100（${JSON.stringify(d.r1)}）`);
  A(d.lineFull && d.lineFull.includes('已满') && d.r2.value === 100 && d.r2.refund === 0, `满额提示已满、不返（${d.lineFull}）`);

  // ---------- 从结算页重试 ----------
  const e = {};
  await setEnergy(100);
  await play(1);
  await die();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.enemies.__old = true; g.restartRun(); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.run && g.run.energyDone && g.run.time > 0.2; }, null, { timeout: 20000, polling: 100 });
  e.after = await val();
  e.charge = await page.evaluate(() => ({ ...window.__EN.data().charge, same: window.__EN.data().charge.runId === window.__ES.scene.getScene('Game').run.id }));
  await page.evaluate(() => window.__S.flush());
  e.r1 = await reload();
  report.retry = e;
  A(e.after === 85 && e.charge.same && !e.charge.defeat && !e.charge.refunded, `重试：旧局返 5、新局扣 10 → 85（${JSON.stringify(e)}）`);
  A(e.r1.value === 85 && e.r1.refund === 0, `重试后刷新不再多返（${JSON.stringify(e.r1)}）`);

  // ---------- T-042 受控时钟 ----------
  report.clock = await page.evaluate(() => {
    const E = window.__EN;
    const R = 6 * 60 * 1000;
    let T = 0;
    E.clock = () => T;
    const e = E.data();
    const s = (ms) => { T = ms; return E.value; };
    const r = {};
    e.value = 50; e.at = 1200000; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走
    r.codex = [s(1200000), s(600000), s(1200000)];
    r.codexAt = e.at;
    r.codexNext = s(1560000);
    // 余量保留：基准 0，过了 5 分钟回拨到 100000，再回到 360000 → 到点
    e.value = 50; e.at = 0; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走
    r.rem = [s(300000), s(100000), s(359999), s(360000)];
    // 多次回拨
    e.value = 50; e.at = 1200000; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走
    r.multi = [s(900000), s(600000), s(1000000), s(1150000), s(1200000), s(1559999), s(1560000)];
    // 回拨后向前校时：按原基准补
    e.value = 50; e.at = 1200000; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走
    s(600000);
    r.fwd = s(2000000);
    r.fwdAt = e.at;
    T = 2000000; r.fwdNext = E.nextIn();
    // 倒计时一致：回拨期间 = 基准 + 6 分钟 − 现在
    e.value = 50; e.at = 1200000; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走
    T = 1000000; r.backNext = E.nextIn(); r.backFor = E.timeFor(52);
    // 超过上限：基准拉回现在
    e.value = 50; e.at = 1200000 + 2 * 3600 * 1000; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走
    r.cap = s(1200000);
    r.capAt = e.at;
    r.capNext = E.nextIn();
    E.clock = null;
    r.R = R;
    return r;
  });
  const K = report.clock;
  A(K.codex.join() === '50,50,50' && K.codexAt === 1200000, `回拨再回到原时点仍为 50、基准不动（${K.codex}，基准 ${K.codexAt}）`);
  A(K.codexNext === 51, `再过完整 6 分钟恢复 1（${K.codexNext}）`);
  A(K.rem.join() === '50,50,50,51', `回拨前的余量保留（${K.rem}）`);
  A(K.multi.join() === '50,50,50,50,50,50,51', `多次回拨不多发（${K.multi}）`);
  A(K.fwd === 52 && K.fwdAt === 1920000 && K.fwdNext === 280000, `回拨后向前校时按原基准补（${K.fwd}，基准 ${K.fwdAt}，下一点 ${K.fwdNext}）`);
  A(K.backNext === 1200000 + K.R - 1000000 && K.backFor === K.backNext + K.R, `回拨期间倒计时 = 基准 + 6 分钟 − 现在（${K.backNext}，到 52 点 ${K.backFor}）`);
  A(K.cap === 50 && K.capAt === 1200000 && K.capNext === K.R, `回拨超过上限：基准拉回现在、不长期锁死（基准 ${K.capAt}，下一点 ${K.capNext}）`);

  // ---------- T-042 真实重载 ----------
  await page.evaluate(() => { const e = window.__EN.data(); e.value = 50; e.at = Date.now() + 10 * 60 * 1000; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走 window.__EN.__at = e.at; window.__S.flush(); localStorage.setItem('es.test.at', String(e.at)); });
  const g1 = await reload();
  const g1x = await page.evaluate(() => ({ at: window.__EN.data().at, want: +localStorage.getItem('es.test.at'), next: window.__EN.nextIn(), text: window.__ES.scene.getScene('Menu').energyText && window.__ES.scene.getScene('Menu').energyText.text }));
  await page.evaluate(() => { const e = window.__EN.data(); e.value = 50; e.at = Date.now() + 3 * 86400 * 1000; e.last = e.at; e.gap = null; // T-066：同步时间跟着基准走 window.__S.flush(); });
  const g2 = await reload();
  const g2x = await page.evaluate(() => ({ now: Date.now(), at: window.__EN.data().at, next: window.__EN.nextIn() }));
  report.reload = { g1, g1x, g2, g2x };
  A(g1.value === 50 && g1x.at === g1x.want && g1x.next > 15.5 * 60000 && g1x.next <= 16 * 60000, `重载：回拨 10 分钟基准不动、倒计时约 16 分钟（${JSON.stringify(g1x)}）`);
  A(g2.value === 50 && g2x.now - g2x.at < 60000 && g2x.next > 5 * 60000 && g2x.next <= 6 * 60000, `重载：基准在 3 天后 → 拉回现在、倒计时约 6 分钟（${JSON.stringify(g2x)}）`);
  await page.evaluate(() => localStorage.removeItem('es.test.at'));
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
