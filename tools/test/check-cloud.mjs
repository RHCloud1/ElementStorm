// 账号和云存档（ES-CLOUD-01）。服务器用页面请求拦截模拟，规则照真服务端（版本号、冲突、旧版本、登录失效）。界面全程真实点按和打字：
//   没填地址    没有入口，不发请求
//   注册        发验证码（倒计时）、填错提示、注册成功 → 本机进度传上去；画质 / 音效不上传
//   第一次提醒  没登录到主界面弹一次，之后不再弹；没填地址的包不弹
//   登录成功    面板自己收起来，主界面说一声结果，不再出现「立即同步」；手动点「立即同步」成功了也收起来，没成就留着写原因
//   登录        两份比一比留多的（通关、养成、玩了多久），画质留本机的；分不出 → 选一份，两种都试，关掉 = 不登录、两份都不动；
//               换账号登录不串进度；没拿到账号里的进度不算登录
//   什么时候传  打开游戏第一次到主界面、每 5 分钟、切回来、切到后台各一次；平时回主界面不传；点「立即同步」马上传
//   两台设备    别的设备玩过：本机没改过 → 换成云端的；改过 → 留多的，一样多留本机；分不出弹窗选，关掉就先不再弹；打到一半不打断，回主界面再换
//   退出        先传完，退完是新档
//   出错        断网、登录失效、云端来自新版本、服务器用旧备份恢复过：照常玩，本机进度不丢，恢复后补传
//   充值        账号面板、商城各一个入口：现拿一次性的票，网页版开新标签页，安卓包里直接跳（外壳交给浏览器）；没登录先登录，拿不到票不打开；
//               买的晶核由服务器在同步的回复里给，一个单号只加一次，正在打也加，回主界面再说
//   输入        打过一局之后 W A S D 还能打进输入框；点面板不会点到后面的游戏；返回键先关面板；面板不出屏
// 用法（CI：tools/test/ci.sh）：node check-cloud.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）；截图 cloud-*.png
/**
 * @module M08
 * @feature ES-CLOUD-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/cloud.js, scenes/account-panel.js, main.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const API = 'https://cloud.test';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const eq = (a, b, msg) => A(JSON.stringify(a) === JSON.stringify(b), `${msg}：得到 ${JSON.stringify(a)}，应为 ${JSON.stringify(b)}`);

// ---- 假服务器 ----
const S = { users: {}, tokens: {}, saves: {}, bought: {}, log: [], down: false, n: 0 };
const addUser = (email, password) => { S.users[email] = { id: Object.keys(S.users).length + 1, email, password }; return S.users[email]; };
const grant = (u) => { const t = `t${++S.n}`; S.tokens[t] = u.id; return { ok: true, token: t, user: { id: u.id, email: u.email } }; };
const meta = (s, data = true) => (s ? { rev: s.rev, save_version: s.data.v, device: s.device, updated_at: 1766600000, ...(data ? { data: s.data } : {}) } : { rev: 0 });
const put = (id, data, device = '别的设备', session = '') => { S.saves[id] = { rev: (S.saves[id]?.rev || 0) + 1, data: structuredClone(data), sent: JSON.stringify(data), device, session }; };
// 付过款、这份存档里还没有的晶核加进去，返回加了哪几笔（服务端 app/saves.py add_bought）
const addBought = (id, data) => {
  const fresh = Object.fromEntries(Object.entries(S.bought[id] || {}).filter(([no]) => !(data.topups || {})[no]));
  if (Object.keys(fresh).length) Object.assign(data, { cores: (data.cores || 0) + Object.values(fresh).reduce((a, n) => a + n, 0), topups: { ...data.topups, ...fresh } });
  return fresh;
};
function answer(method, path, body, token) {
  const bad = (status, error, message, extra = {}) => [status, { ok: false, error, message, ...extra }];
  if (path === '/v1/profile') return bad(404, 'http_404', '请求失败，请稍后再试'); // 现在的服务器还没有昵称接口：整套流程要和以前一样（有的那种在 check-profile）
  if (path === '/v1/code') return [200, { ok: true, cooldown: 60, expires_in: 600 }];
  if (path === '/v1/register') {
    if (body.code !== '123456') return bad(400, 'bad_code', '验证码不对或已过期');
    return [200, grant(addUser(body.email, body.password))];
  }
  if (path === '/v1/login') {
    const u = S.users[body.email];
    return u && u.password === body.password ? [200, grant(u)] : bad(400, 'bad_login', '邮箱或密码不对');
  }
  if (path === '/v1/login-code') return S.users[body.email] && body.code === '123456' ? [200, grant(S.users[body.email])] : bad(400, 'bad_code', '验证码不对或已过期');
  const id = S.tokens[token];
  if (!id) return bad(401, 'signed_out', '登录已失效，请重新登录');
  if (path === '/v1/ticket') return [200, { ok: true, ticket: `${id}.k${++S.n}` }];
  if (path === '/v1/logout') { delete S.tokens[token]; return [200, { ok: true }]; }
  const old = S.saves[id];
  if (old) addBought(id, old.data);
  if (method === 'GET') return [200, { ok: true, save: meta(old) }];
  const sent = JSON.stringify(body.data), granted = addBought(id, body.data);
  if (old && old.sent === sent) return [200, { ok: true, save: meta(old, false), granted }];
  if (old && body.data.v < old.data.v) return bad(409, 'older_game', '云端存档来自更新的版本，请先更新游戏');
  if (body.base_rev !== (old?.rev || 0) && !(old && old.session === token)) return bad(409, 'conflict', '云端存档在别的设备上更新过', { save: meta(old) });
  put(id, body.data, body.device, token);
  S.saves[id].sent = sent;
  return [200, { ok: true, save: meta(S.saves[id], false), granted }];
}
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT' };

// ---- 一台设备 ----
// 两个页面一起软件渲染会把 CI 机器占满（第二个页面 30 秒都打不开）：只让正在用的那台画，其他的停掉主循环
const devices = [];
async function focus(d) {
  for (const x of devices) await x.page.evaluate((on) => { const l = window.__ES?.loop; if (l) { if (on) l.wake(); else l.sleep(); } }, x === d);
}
async function device(name, { cloud = true, save = null, shot = false, app = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  // 安卓包里的地址：文件还是从测试服务器拿
  if (app) await ctx.route('https://appassets.local/**', async (r) => { const q = new URL(r.request().url()); await r.fulfill({ response: await ctx.request.get(new URL(q.pathname.slice(1) + q.search, url).href) }); });
  if (cloud) await ctx.route('**/src/config/cloud.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export const CLOUD_URL = '${API}';` }));
  await ctx.route(`${API}/**`, async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (path === '/topup') return r.fulfill({ contentType: 'text/html', body: '<title>topup</title>' });
    if (S.down) return r.abort('internetdisconnected');
    if (S.noSave && new URL(q.url()).pathname === '/v1/save') return r.abort('connectionreset');
    const body = q.postData() ? JSON.parse(q.postData()) : null;
    const [status, data] = answer(q.method(), path, body, (q.headers().authorization || '').slice(7));
    S.log.push({ name, m: q.method(), path, status, body, error: data.error });
    return r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(data) });
  });
  if (save) await ctx.addInitScript((s) => { if (!localStorage.getItem('es.save')) localStorage.setItem('es.save', JSON.stringify(s)); }, save);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e.stack || e}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${name} console: ${m.text()}`); });
  const d = { ctx, page, name, shot };
  d.boot = async () => {
    await page.goto(app ? 'https://appassets.local/' : url, { timeout: 60000 });
    await page.waitForFunction(() => window.__ES && window.__ES.scene.isActive('Menu'), null, { timeout: 30000, polling: 50 });
    await page.evaluate(async () => {
      const { Save } = await import('./src/systems/save.js');
      const { Cloud } = await import('./src/systems/cloud.js');
      const { AccountPanel } = await import('./src/scenes/account-panel.js');
      Object.assign(window, { __S: Save, __C: Cloud, __P: AccountPanel });
      window.__ES.registry.set('storm-entered', true); // 跳过标题
      const m = window.__ES.scene.getScene('Menu');
      await new Promise((ok) => { m.events.once('create', ok); m.scene.restart(); }); // 重开排在下一帧，不等的话后面看到的还是旧界面
    });
    await d.home();
    d.hinted = await page.evaluate(() => window.__P.isOpen && /没登录时，进度只存在这台手机上/.test(document.querySelector('#es-account').textContent));
    if (d.hinted) { if (d.shot) await d.fits('hint'); await d.go('先玩再说'); }
    await d.idle();
  };
  d.idle = () => page.evaluate(() => window.__C.queue.then(() => 0)); // 到主界面时的上传跑完
  d.home = async () => { await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.view === 'home' && m.homeGroups && Object.values(m.homeGroups).every((g) => g.alpha === 1) && m.homeGroups.left.x === 0; }, null, { timeout: 30000, polling: 50 }); }; // 进场动画停了才点得准
  d.state = () => page.evaluate(() => ({
    gold: window.__S.data.gold, unlocked: window.__S.data.unlocked, fx: window.__S.data.settings.fx, sfx: window.__S.data.sfx, run: !!window.__S.data.run,
    disk: JSON.parse(localStorage.getItem('es.save') || '{}').gold, signedIn: window.__C.signedIn, expired: window.__C.expired, problem: window.__C.problem, rev: window.__C.st.rev || 0,
    scenes: window.__ES.scene.getScenes(false).filter((s) => s.sys.settings.status >= 5 && s.sys.settings.status < 8).map((s) => s.sys.settings.key),
    button: window.__ES.scene.getScene('Menu').accountBtn?.text?.text ?? null, panel: window.__P.isOpen,
  }));
  d.gold = (n) => page.evaluate((n) => { window.__S.data.gold = n; window.__S.flush(); }, n);
  d.now = () => page.evaluate(() => window.__C.now().then((r) => (r ? { ok: r.ok, error: r.error, kept: r.kept } : null)));
  // 回一次主界面。fresh = 当作刚打开游戏
  d.back = async ({ fresh = false } = {}) => {
    await page.evaluate(async (fresh) => {
      const c = window.__C, m = window.__ES.scene.getScene('Menu');
      if (fresh) c.opened = false;
      await new Promise((ok) => { m.events.once('create', ok); m.scene.restart(); });
    }, fresh);
    await d.home();
    await d.idle();
  };
  // 切到后台 / 切回来（离上次传过了一会儿）
  d.hide = (hidden) => page.evaluate(async (hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    if (!hidden) window.__C.triedAt = 0;
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    await window.__C.queue;
  }, hidden);
  d.auto = () => page.evaluate(() => Promise.resolve(window.__C.auto()).then((r) => (r ? { ok: r.ok, error: r.error, kept: r.kept } : null)));
  d.set = (more) => page.evaluate((more) => { Object.assign(window.__S.data, more); window.__S.flush(); }, more);
  d.shows = (text) => page.evaluate((t) => (document.querySelector('#es-account')?.textContent || '').includes(t), text);
  d.press = async (p) => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
    await page.waitForTimeout(90);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  d.tapAccount = async () => {
    const p = await page.evaluate(() => { const b = window.__ES.scene.getScene('Menu').accountBtn, t = b.getWorldTransformMatrix(), r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (t.tx * r.width) / 720, y: r.top + (t.ty * r.height) / 1280 }; });
    await d.press(p);
    await page.waitForSelector('#es-account', { timeout: 5000 });
  };
  // 去商城点「去充值」
  d.shopPay = async () => {
    await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Shop'); });
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Shop'); return s.sys.isActive() && s.payBtn && s.payBtn.active; }, null, { timeout: 10000, polling: 50 });
    await page.waitForTimeout(900); // 刚进页面的点按不算
    if (d.shot) await page.screenshot({ path: `${out}/cloud-shop.png` });
    const p = await page.evaluate(() => { const t = window.__ES.scene.getScene('Shop').payBtn.getWorldTransformMatrix(), r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (t.tx * r.width) / 720, y: r.top + (t.ty * r.height) / 1280 }; });
    await d.press(p);
  };
  d.toMenu = async () => { await page.evaluate(() => { window.__ES.scene.getScene('Shop').scene.start('Menu'); }); await d.home(); };
  d.go = (label) => page.click(`#es-account button:text-is("${label}")`);
  d.type = async (name, value) => { await page.click(`#es-account [name=${name}]`); await page.fill(`#es-account [name=${name}]`, ''); await page.keyboard.type(value); };
  d.msg = async (re) => { try { await page.waitForFunction((s) => new RegExp(s).test(document.querySelector('#es-account')?.textContent || ''), re, { timeout: 8000, polling: 50 }); return true; } catch (e) { errs.push(`${name}：面板上没出现「${re}」，现在是「${await page.evaluate(() => document.querySelector('#es-account')?.textContent)}」`); return false; } };
  // 办成了：面板自己收起来，主界面说了这句话（那句话只留 1.8 秒，两样一起等）
  d.done = async (re) => { try { await page.waitForFunction((s) => !window.__P.isOpen && new RegExp(s).test(window.__ES.scene.getScene('Menu').toastT?.text || ''), re, { timeout: 8000, polling: 50 }); return true; } catch (e) { errs.push(`${name}：面板没收起来或主界面没说「${re}」，面板「${await page.evaluate(() => document.querySelector('#es-account')?.textContent)}」，主界面「${await page.evaluate(() => window.__ES.scene.getScene('Menu').toastT?.text)}」`); return false; } };
  d.fits = async (what) => {
    const r = await page.evaluate(() => { const f = document.querySelector('#es-account form').getBoundingClientRect(); return { l: f.left, r: innerWidth - f.right, t: f.top, b: innerHeight - f.bottom, wide: [...document.querySelectorAll('#es-account button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent) }; });
    A(r.l >= 0 && r.r >= 0 && r.t >= 0 && r.b >= 0 && !r.wide.length, `${what}：面板出屏或按钮文字放不下 ${JSON.stringify(r)}`);
    await page.screenshot({ path: `${out}/cloud-${what}.png` });
  };
  await focus(null);
  await d.boot();
  devices.push(d);
  d.close = async () => { devices.splice(devices.indexOf(d), 1); await ctx.close(); };
  return d;
}
const puts = (name) => S.log.filter((x) => x.name === name && x.m === 'PUT').length;
const seed = (gold, extra = {}) => ({ v: 4, gold, unlocked: 3, best: { 1: { time: 300, kills: 900, cleared: true, stars: 2 }, 2: { time: 300, kills: 900, cleared: true, stars: 1 } }, ...extra });

try {
  // 没填地址：和以前一样
  const plain = await device('plain', { cloud: false });
  const p0 = await plain.state();
  A(p0.button === null, '没填服务器地址时不该有账号按钮');
  await plain.gold(77);
  A(!plain.hinted, '没填地址时不提醒登录');
  await plain.back({ fresh: true });
  await plain.hide(true);
  await plain.hide(false);
  A(!S.log.length, '没填地址时不该发请求');
  await plain.page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Shop'); }); // 不能把 start 的返回值传出来：那是整个游戏
  await plain.page.waitForFunction(() => window.__ES.scene.getScene('Shop').cards?.length, null, { timeout: 10000, polling: 50 });
  A(await plain.page.evaluate(() => !window.__ES.scene.getScene('Shop').payBtn), '没填地址时商城没有充值');
  await plain.close();

  // 注册：本机进度传上去
  const a = await device('a', { shot: true, save: seed(1111, { settings: { fx: 'low', shake: true, numbers: true }, sfx: false }) });
  A(a.hinted, '第一次到主界面没登录：提醒一次');
  await a.back();
  A(!(await a.state()).panel, '提醒只弹一次');
  A((await a.state()).button === '登录', '没登录时按钮写「登录」');
  await a.page.screenshot({ path: `${out}/cloud-home.png` });
  await a.tapAccount();
  await a.fits('login');
  const gap = () => a.page.evaluate(() => { const f = document.querySelector('#es-account form').getBoundingClientRect(); return { top: Math.round(f.top), bottom: Math.round(innerHeight - f.bottom) }; });
  // 等面板停稳再量（CI 上画面慢，滑动要不止 0.2 秒）
  const settled = (on) => a.page.waitForFunction((v) => { const r = document.querySelector('#es-account'); return r.classList.contains('typing') === v && !r.querySelector('form').getAnimations().length; }, on, { timeout: 8000, polling: 50 }).catch(() => {});
  const g0 = await gap();
  A(Math.abs(g0.top - g0.bottom) <= 2 && g0.top > 60, `登录面板在正中间 ${JSON.stringify(g0)}`);
  A(!/余额/.test(await a.page.evaluate(() => document.querySelector('#es-account').textContent)), '面板不提余额');
  await a.page.click('#es-account [name=email]');
  await settled(true);
  const g1 = await gap();
  A(g1.top < 50, `打字时移到上面，不被键盘挡住 ${JSON.stringify(g1)}`);
  await a.page.evaluate(() => document.activeElement.blur());
  await settled(false);
  eq(await gap(), g0, '打完字回到中间');
  await a.go('注册账号');
  await a.go('发送验证码');
  await a.msg('请填写正确的邮箱');
  await a.type('email', 'wasd@example.com');
  await a.go('发送验证码');
  await a.msg('验证码已发到邮箱');
  await a.msg('秒后重发');
  await a.type('code', '000000');
  await a.type('password', 'short');
  await a.go('注册并登录');
  await a.msg('密码至少 8 位');
  await a.type('password', 'password1');
  await a.go('注册并登录');
  await a.msg('验证码不对');
  await a.fits('register');
  await a.type('code', '123456');
  await a.go('注册并登录');
  await a.done('进度已存到账号里');
  await a.page.screenshot({ path: `${out}/cloud-signed-in.png` });
  await a.tapAccount();
  await a.msg('上次同步');
  await a.fits('me');
  A(await a.shows('1 元 = 10 晶核') && !(await a.shows('余额')), '充值只写给多少晶核');
  const id = S.users['wasd@example.com'].id;
  eq([S.saves[id].rev, S.saves[id].data.gold, S.saves[id].data.unlocked], [1, 1111, 3], '注册后本机进度传上去');
  A(!('settings' in S.saves[id].data) && !('sfx' in S.saves[id].data), '画质 / 音效不上传');
  A(!S.log.some((x) => x.path !== '/v1/register' && x.body && JSON.stringify(x.body).includes('password1')), '密码只在注册时发');
  A(!(await a.page.evaluate(() => JSON.stringify(localStorage))).includes('password1'), '密码不存本机');
  A(await a.page.evaluate(() => window.__esBack()), '返回键由面板处理');
  let st = await a.state();
  eq([st.panel, st.button, st.signedIn], [false, '账号', true], '返回键关掉面板，按钮变成「账号」');
  eq([st.scenes, await a.page.evaluate(() => !!window.__ES.scene.getScene('Menu').settingsLayer)], [['Menu'], false], '点面板不能点到后面的游戏');

  // 什么时候传：平时回主界面不传；打开游戏第一次到主界面、定时、切到后台、切回来才传
  const n0 = puts('a');
  await a.gold(1500);
  await a.back();
  eq([puts('a') - n0, S.saves[id].data.gold], [0, 1111], '平时回主界面不传');
  await a.back({ fresh: true });
  eq([puts('a') - n0, S.saves[id].data.gold], [1, 1500], '刚打开游戏到主界面就传');
  await a.gold(1501);
  await a.page.evaluate(() => { window.__C.triedAt = Date.now() - 290000; });
  await a.page.waitForFunction(() => !window.__C.dirty, null, { timeout: 35000, polling: 200 }).catch(() => {});
  eq([puts('a') - n0, S.saves[id].data.gold], [2, 1501], '玩的时候满 5 分钟自己传');
  await a.page.waitForTimeout(100);
  eq(puts('a') - n0, 2, '没到 5 分钟不传');
  await a.gold(1502);
  await a.hide(true);
  eq([puts('a') - n0, S.saves[id].data.gold], [3, 1502], '切到后台（退出）时传');
  await a.hide(false);
  await a.hide(true);
  eq(puts('a') - n0, 4, '切回来对一次；切走时没有没传的就不发');
  await a.hide(false);
  const n1 = puts('a');
  await a.gold(1501);
  await a.tapAccount();
  await a.go('立即同步');
  await a.page.waitForFunction(() => !window.__C.dirty, null, { timeout: 8000, polling: 50 });
  eq([puts('a') - n1, S.saves[id].data.gold], [1, 1501], '立即同步');
  await a.done('进度已同步');
  await a.tapAccount();
  A(await a.shows('每 5 分钟存一次'), '账号页写清多久存一次');
  S.down = true; // 没传上去：不关，写原因
  await a.gold(1502);
  await a.go('立即同步');
  await a.msg('连不上服务器');
  A((await a.state()).panel, '没同步成：面板留着');
  S.down = false;
  await a.go('立即同步');
  await a.done('进度已同步');
  eq(S.saves[id].data.gold, 1502, '再点一次就传上去');
  await a.gold(1501);
  eq(await a.now(), { ok: true }, '改回 1501');

  // 充值：两个入口都开新标签页，票每次现拿
  const topups = async (act, what) => {
    const [tab] = await Promise.all([a.ctx.waitForEvent('page', { timeout: 20000 }), act()]);
    await tab.waitForURL(/topup/, { timeout: 10000 });
    const at = tab.url();
    A(new RegExp(`^${API}/topup#${id}\\.k\\d+$`).test(at), `${what}：打开的地址 ${at}`);
    A(await tab.evaluate(() => !window.opener), `${what}：充值页碰不到游戏页`);
    await tab.close();
    await a.page.bringToFront(); // 游戏页被挤到后台时画面是停的
    return at;
  };
  await a.tapAccount();
  const t1 = await topups(() => a.page.click('#es-account [data-do=topup]'), '账号面板充值');
  await a.done('正在用浏览器打开充值页面');
  const t2 = await topups(() => a.shopPay(), '商城充值');
  A(t1 !== t2, '每次现拿一张新票');
  A(!(await a.state()).panel, '登录了不弹登录');
  // 到账：买的晶核由服务器在同步的回复里给，一个单号只加一次；两边一样多，不算有没传的
  const cores = () => a.page.evaluate(() => [window.__S.cores, window.__ES.scene.getScene('Shop').wallet.coresText.text]);
  const [c0] = await cores();
  S.bought[id] = { T1: 300, T2: 66 };
  await a.hide(true);
  await a.hide(false);
  A(/晶核 \+366/.test(await a.page.evaluate(() => window.__ES.scene.getScene('Shop').toastT?.text || '')), '到账说一声');
  eq([await cores(), S.saves[id].data.cores, S.saves[id].data.topups, await a.page.evaluate(() => window.__C.dirty)], [[c0 + 366, String(c0 + 366)], c0 + 366, { T1: 300, T2: 66 }, false], '到账：钱包变了，和账号里一样多');
  await a.auto();
  await a.gold(1501.5);
  await a.auto();
  await a.gold(1501);
  eq([(await cores())[0], S.saves[id].data.cores], [c0 + 366, c0 + 366], '同一笔不重复给');
  A(await a.page.evaluate(() => window.__C.paying), '开过充值网页：勤一点查');
  // 招募：晶核不够时可以充值
  const buy = await a.page.evaluate(() => { const s = window.__ES.scene.getScene('Shop'); window.__S.data.cores = 0; window.__S.data.gold = 0; s.openBuy('abyssal'); return s.panel.layer.filter((o) => o.label).map((o) => o.label.text); });
  A(buy[0] === '充值 3 元补晶核', `晶核、金币都不够：第一个按钮是充值，得到 ${buy.join(' / ')}`);
  await a.page.waitForTimeout(300);
  await a.page.screenshot({ path: `${out}/cloud-buy.png` });
  await a.page.evaluate(() => { window.__ES.scene.getScene('Shop').closeBuy(); window.__S.data.gold = 1501; });
  await a.now();
  await a.toMenu();
  S.down = true; // 拿不到票：说明原因，不打开没票的地址
  await a.tapAccount();
  await a.page.click('#es-account [data-do=topup]');
  await a.msg('连不上服务器');
  S.down = false;
  eq(a.ctx.pages().length, 1, '没拿到票就不留空白页');
  await a.go('关闭');

  // 别的设备登录：两份一样多，用账号里的；自己的画质不变；换掉的留一份
  const b = await device('b', { save: seed(42, { unlocked: 2, settings: { fx: 'mid', shake: true, numbers: true } }) });
  await b.shopPay();
  await b.msg('登录后才能充值');
  eq(b.ctx.pages().length, 1, '没登录：先登录，不打开充值页');
  await b.go('关闭');
  await b.toMenu();
  await b.tapAccount();
  A(await b.shows('留打得多的那份'), '登录前写清留哪份');
  await b.type('email', 'wasd@example.com');
  await b.type('password', 'password2');
  await b.go('登录');
  await b.msg('邮箱或密码不对');
  await b.type('password', 'password1');
  S.noSave = true;
  await b.go('登录');
  await b.msg('连不上服务器');
  st = await b.state();
  eq([st.signedIn, st.gold, S.saves[id].data.gold], [false, 42, 1501], '没拿到账号里的进度：不算登录，两边都没动');
  S.noSave = false;
  await b.go('登录');
  await b.done('已换成账号里的进度');
  await b.home();
  st = await b.state();
  eq([st.gold, st.disk, st.unlocked, st.fx], [1501, 1501, 3, 'mid'], '登录后换成账号里的进度，画质留本机的');
  eq(await b.page.evaluate(() => JSON.parse(localStorage.getItem('es.save.local')).gold), 42, '换掉的本机进度留一份');

  // 两台都登录着。a 停在主界面、没有没传的，b 玩了一会儿 → a 换成 b 的
  await b.set({ gold: 2000, played: 100 });
  eq(await b.now(), { ok: true }, 'b 上传');
  await focus(a);
  await a.now();
  await a.home();
  eq([(await a.state()).gold, S.saves[id].data.gold], [2000, 2000], '本机没改过：换成另一台设备上的，不盖掉');
  await b.set({ gold: 2050, played: 150 });
  await focus(b);
  await b.now();
  await focus(a);
  await a.hide(true);
  await a.hide(false);
  await a.home();
  eq((await a.state()).gold, 2050, '切回来时自动换成新的');
  // b 又玩过，a 正打到一半：不打断、不换；a 玩得少，回主界面再换成 b 的
  await focus(b);
  await b.set({ gold: 2100, played: 5000 });
  await b.now();
  await focus(a);
  await a.page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true));
  await a.page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && g.run.time > 1; }, null, { timeout: 30000, polling: 100 });
  await a.page.evaluate(() => { window.__S.data.gold = 1600; window.__ES.scene.getScene('Hud').openPause(); });
  A(await a.page.evaluate(() => Number.isInteger(window.__S.data.played) && window.__S.data.played >= 151), '玩了多久记进存档，整秒');
  await a.page.waitForFunction(() => window.__ES.scene.isActive('Pause'), null, { timeout: 5000 });
  eq((await a.page.evaluate(() => window.__C.signIn('login', { email: 'wasd@example.com', password: 'password1' }))).error, 'busy', '打到一半不换存档');
  eq((await a.auto()).error, 'later', '打到一半：先放着');
  S.bought[id].T9 = 50;
  st = await a.state();
  eq([st.gold, st.scenes.includes('Game'), st.panel, S.saves[id].data.gold], [1600, true, false, 2100], '不打断、不换，也不盖掉另一台的');
  await a.page.evaluate(() => { const sm = window.__ES.scene; window.__S.setRun(null, true); for (const k of ['Pause', 'Hud', 'Game']) sm.stop(k); sm.start('Menu'); });
  await a.page.waitForFunction(() => window.__S.data.gold === 2100, null, { timeout: 15000, polling: 100 }).catch(() => {});
  await a.home();
  await a.idle();
  st = await a.state();
  eq([st.gold, st.run, S.saves[id].data.gold], [2100, false, 2100], '回主界面换成玩得多的那份');
  // a 玩得多：留 a 的，b 的被换掉；b 重开时没有没传的 → 换成 a 的
  await focus(b);
  await b.set({ gold: 2110 });
  await b.now();
  await focus(a);
  await a.set({ gold: 1700, played: 6000 });
  eq(await a.now(), { ok: true }, 'a 上传');
  eq([(await a.state()).gold, S.saves[id].data.gold], [1700, 1700], '两边都改过：留玩得多的');
  await focus(b);
  await b.boot();
  await b.home();
  eq([(await b.state()).gold, S.saves[id].data.gold], [1700, 1700], 'b 重开：换成 a 的，不盖回去');
  // 一样多：留本机的
  await b.set({ gold: 1710 });
  await b.now();
  await focus(a);
  await a.gold(1720);
  eq([await a.now(), S.saves[id].data.gold], [{ ok: true }, 1720], '一样多：留本机的');
  // 有多有少：自己触发的弹出来问；先不选就不再自己弹，点「立即同步」再问
  await focus(b);
  await b.set({ gold: 1730, study: { fire: 5 }, played: 6000 });
  await b.now();
  await focus(a);
  await a.set({ gold: 1740, played: 7000 });
  eq((await a.auto()).error, 'choose', '分不出：问玩家');
  await a.msg('另一台设备也玩过');
  await a.fits('choice-sync');
  await a.go('以后再选');
  st = await a.state();
  eq([st.signedIn, st.gold, S.saves[id].data.gold, st.panel], [true, 1740, 1730, false], '先不选：还登录着，两份都不动');
  await a.auto();
  A(!(await a.state()).panel, '不再自己弹');
  await a.tapAccount();
  await a.msg('点「立即同步」选一份');
  await a.go('退出登录');
  await a.msg('另一台设备上有不一样的进度');
  await a.go('立即同步');
  await a.msg('另一台设备也玩过');
  await a.page.click('#es-account [data-pick=local]');
  await a.go('就留这份');
  await a.done('留的是这台设备上的进度');
  eq([(await a.state()).gold, S.saves[id].data.gold], [1740, 1740], '选了本机的：账号里换成本机的');
  await focus(b);
  await b.set({ gold: 1750, study: { fire: 9 } });
  await b.now().then((x) => eq(x.error, 'choose', 'b 也分不出'));
  await b.page.evaluate(() => window.__P.open('choice'));
  await b.page.click('#es-account [data-pick=cloud]');
  await b.go('就留这份');
  await b.done('已换成账号里的进度');
  await b.home();
  eq([(await b.state()).gold, S.saves[id].data.gold], [1740, 1740], '选了账号里的：本机换掉');
  await focus(a);
  // 正在打的时候晶核到账：加上，回主界面再说
  const c1 = await a.page.evaluate(() => window.__S.cores);
  S.bought[id].T10 = 20;
  await a.page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true));
  await a.page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && g.run.time > 0.5; }, null, { timeout: 30000, polling: 100 });
  eq(await a.auto(), { ok: true }, '正在打的时候也传');
  eq(await a.page.evaluate(() => window.__S.cores), c1 + 20, '正在打也能到账');
  await a.page.evaluate(() => { const sm = window.__ES.scene; window.__S.setRun(null, true); for (const k of ['Pause', 'Hud', 'Game']) sm.stop(k); sm.start('Menu'); });
  await a.done('晶核 \\+20');
  await a.home();

  // 打过一局之后还能打 W A S D 和空格
  await a.tapAccount();
  await a.go('立即同步');
  await a.done('进度已同步');
  await a.page.evaluate(() => { window.__C.st.token = null; window.__C.keep(); });
  await a.tapAccount();
  await a.msg('登录已失效');
  await a.type('password', 'wasd WASD');
  eq(await a.page.inputValue('#es-account [name=password]'), 'wasd WASD', '打过一局后键盘能正常输入');
  eq(await a.page.inputValue('#es-account [name=email]'), 'wasd@example.com', '重新登录时邮箱已填好');

  // 登录失效期间接着玩，重新登录后补传
  await a.gold(2100);
  A((await a.state()).expired, '失效状态');
  eq(await a.now(), null, '失效时不上传');
  await a.type('password', 'password1');
  await a.go('登录');
  await a.done('进度已存到账号里');
  eq([S.saves[id].data.gold, (await a.state()).gold], [2100, 2100], '重新登录后补传，本机进度没丢');

  // 服务器那边把登录作废（改过密码）
  delete S.tokens[await a.page.evaluate(() => window.__C.st.token)];
  await a.gold(2200);
  eq((await a.now()).error, 'signed_out', '登录被作废');
  st = await a.state();
  eq([st.expired, st.gold, st.button], [true, 2200, '登录'], '登录作废后进度还在，按钮变回「登录」');
  await a.page.evaluate(() => window.__C.signIn('login', { email: 'wasd@example.com', password: 'password1' }));
  eq(S.saves[id].data.gold, 2200, '再登录后补传');

  // 断网：照常存本机，重开还在，连上后补传；断网时不让退出登录
  S.down = true;
  await a.gold(2300);
  await a.auto();
  A(/连不上/.test((await a.state()).problem), '断网：传不上去');
  await a.tapAccount();
  await a.go('退出登录');
  await a.msg('进度还没传上去');
  await a.fits('offline');
  await a.boot();
  st = await a.state();
  eq([st.signedIn, st.gold], [true, 2300], '断网重开：还是登录状态，进度在');
  S.down = false;
  await a.hide(true);
  eq(S.saves[id].data.gold, 2300, '连上后切到后台时补传，不弹选择');
  await a.hide(false);

  // 服务器用旧备份恢复过：本机更新，补传
  S.saves[id] = { rev: 1, data: seed(5), device: 'x' };
  await a.gold(3000);
  eq(await a.now(), { ok: true }, '云端版本变低时补传');
  eq([S.saves[id].rev, S.saves[id].data.gold], [2, 3000], '云端补齐');

  // 云端来自更新的游戏版本：不换、不盖，提示更新
  put(id, { ...S.saves[id].data, v: 99, gold: 9999 });
  await a.gold(3100);
  eq((await a.now()).error, 'older_game', '云端来自更新的版本');
  await a.auto();
  A(/请先更新游戏/.test((await a.state()).problem), '自己触发的也不盖');
  eq([(await a.state()).gold, S.saves[id].data.gold], [3100, 9999], '两边都没动');
  await a.tapAccount();
  await a.msg('请先更新游戏');
  await a.close();

  // 账号里的进度来自更新的游戏：登录不上，本机不动
  await focus(b);
  await b.page.evaluate(() => { window.__C.st = {}; localStorage.removeItem('es.cloud'); });
  eq((await b.page.evaluate(() => window.__C.signIn('login', { email: 'wasd@example.com', password: 'password1' }))).error, 'older_game', '旧版游戏登录有新版进度的账号');
  eq([(await b.state()).signedIn, (await b.state()).gold], [false, 1740], '没登录上，本机不动');

  // 退出：先传完，退完是新档；换另一个空账号登录，不串进度
  S.saves[id] = { rev: S.saves[id].rev + 1, data: seed(4000, { played: 9000 }), device: 'x' };
  S.bought = {};
  await b.page.evaluate(() => window.__C.signIn('login', { email: 'wasd@example.com', password: 'password1' }));
  await b.home();
  await b.gold(4100);
  await b.page.evaluate(() => { if (!window.__P.isOpen) window.__P.open(); });
  await b.go('退出登录');
  await b.msg('忘记密码');
  await b.home();
  st = await b.state();
  eq([S.saves[id].data.gold, st.gold !== 4100, st.unlocked, st.signedIn, st.button], [4100, true, 1, false, '登录'], '退出：先传完，本机变成新档');
  const two = addUser('two@example.com', 'password2');
  await b.page.evaluate(() => window.__C.signIn('login', { email: 'wasd@example.com', password: 'password1' }));
  eq((await b.state()).gold, 4100, '再登录第一个账号');
  await b.page.evaluate(() => { window.__C.st.token = null; window.__C.keep(); }); // 登录失效，没退出就换账号
  await b.page.evaluate(() => window.__C.signIn('login', { email: 'two@example.com', password: 'password2' }));
  await b.home();
  st = await b.state();
  A(st.gold !== 4100 && S.saves[two.id].data.gold !== 4100, `换账号不能带走上一个账号的进度（本机 ${st.gold}，云端 ${S.saves[two.id].data.gold}）`);
  eq([S.saves[id].data.gold, S.saves[two.id].data.unlocked], [4100, 1], '第一个账号的云端没动，第二个账号是新档');
  await b.page.evaluate(() => { if (window.__P.isOpen) window.__P.close(); });
  await b.page.evaluate(() => window.__C.signOut());
  await b.home();

  // 比多少的规则
  const cmp = await b.page.evaluate(async () => {
    const { compareSaves: f } = await import('./src/systems/cloud.js');
    const s = (cleared, study, played, extra) => ({ best: Object.fromEntries(Array.from({ length: cleared }, (_, i) => [i + 1, { cleared: true }])), study: { fire: study }, played, ...extra });
    return {
      more: f(s(3, 5, 900), s(2, 5, 900)), less: f(s(0, 0, 300), s(5, 20, 9000)), same: f(s(2, 1, 60), s(2, 1, 60)), mixed: f(s(3, 1, 60), s(2, 9, 60)),
      time: f(s(2, 1, 60), s(2, 1, 61)), noTime: f(s(3, 1, 5), s(2, 1, undefined)), breaks: f(s(1, 5, 1, { studyBreak: { fire: 1 } }), s(1, 5, 1)), chars: f(s(1, 5, 1), s(1, 5, 1, { characters: ['x'] })), gold: f(s(1, 1, 1, { gold: 9 }), s(1, 1, 1, { gold: 9999 })),
    };
  });
  eq(cmp, { more: 1, less: -1, same: 0, mixed: null, time: -1, noTime: 1, breaks: 1, chars: -1, gold: 0 }, '比多少的规则');

  // 没登录打了很久，再登录一个打得少的账号：留本机的，传上去
  const won = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { time: 300, kills: 900, cleared: true, stars: 2 }]));
  const local = (data) => b.page.evaluate((data) => { window.__S.replace(data, ['settings', 'sfx', 'perfHud']); window.__C.onChange(); }, data);
  const login = async () => { await b.tapAccount(); await b.type('email', 'wasd@example.com'); await b.type('password', 'password1'); await b.go('登录'); };
  const out1 = async () => { await b.home(); await b.tapAccount(); await b.go('退出登录'); await b.msg('忘记密码'); await b.home(); await b.page.evaluate(() => window.__P.close()); };
  Object.assign(S.saves[id], { data: { ...S.saves[id].data, played: 0 }, sent: '' }); // 前面那几段给它记了很多游玩时间，这里只比通关和研修
  await local(seed(777, { best: won(3) }));
  await login();
  await b.done('留的是这台设备上的进度');
  eq([S.saves[id].data.gold, (await b.state()).gold, (await b.state()).signedIn], [777, 777, true], '本机多：留本机的');
  await out1();

  // 有多有少：弹窗。关掉 = 不登录，两份都不动
  await local(seed(888, { best: won(1), study: { fire: 5 } }));
  await login();
  await b.msg('留哪份进度');
  A((await b.shows('通关 1 关 · 研修共 5 级')) && (await b.shows('通关 3 关 · 研修共 0 级')), '两份都写清各有多少');
  A(await b.page.evaluate(() => document.querySelector('#es-account .main').disabled), '没选之前按不动');
  await b.fits('choice');
  await b.go('先不登录');
  await b.idle();
  eq([(await b.state()).signedIn, (await b.state()).gold, S.saves[id].data.gold], [false, 888, 777], '关掉弹窗：不登录，两份都不动');

  // 选本机的
  await login();
  await b.msg('留哪份进度');
  await b.page.click('#es-account [data-pick=local]');
  await b.go('就留这份');
  await b.done('留的是这台设备上的进度');
  eq([(await b.state()).gold, S.saves[id].data.gold], [888, 888], '选本机的：账号里换成本机的');
  await out1();

  // 选账号里的
  await local(seed(999, { best: won(4) }));
  await login();
  await b.msg('留哪份进度');
  await b.page.click('#es-account [data-pick=cloud]');
  await b.go('就留这份');
  await b.done('已换成账号里的进度');
  await b.home();
  eq([(await b.state()).gold, S.saves[id].data.gold, await b.page.evaluate(() => JSON.parse(localStorage.getItem('es.save.local')).gold)], [888, 888, 999], '选账号里的：本机换掉，留一份');
  await out1();

  // 提醒里的按钮
  await b.page.evaluate(() => localStorage.removeItem('es.cloud.hint'));
  await b.back();
  await b.go('注册 / 登录');
  await b.msg('已有账号，去登录');
  await b.go('关闭');

  // 验证码登录、忘记密码两页能打开；关闭按钮
  await b.tapAccount();
  await b.go('验证码登录');
  await b.fits('code');
  await b.type('email', 'two@example.com');
  await b.type('code', '123456');
  await b.go('登录');
  await b.done('已登录|已换成');
  await b.home();
  await b.tapAccount();
  await b.go('退出登录');
  await b.msg('忘记密码');
  await b.go('忘记密码');
  await b.msg('重设密码');
  await b.fits('reset');
  await b.go('关闭');
  A(!(await b.state()).panel, '关闭按钮');
  await b.close();

  // 安卓包里：直接跳（真机上外壳会拦下来交给浏览器，游戏不动）
  const app = await device('app', { app: true, save: seed(5000) });
  await app.page.evaluate(() => window.__C.signIn('login', { email: 'two@example.com', password: 'password2' }));
  await app.home();
  await app.tapAccount();
  await app.page.click('#es-account [data-do=topup]');
  await app.page.waitForURL(/topup/, { timeout: 10000 });
  A(new RegExp(`^${API}/topup#${two.id}\\.k\\d+$`).test(app.page.url()) && app.ctx.pages().length === 1, `安卓包里直接跳：${app.page.url()}`);
  await app.close();
  R.requests = S.log.length;
} catch (e) {
  errs.push('CRASH: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
