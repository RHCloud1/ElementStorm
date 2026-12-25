// 账号和云存档（ES-CLOUD-01）。服务器用页面请求拦截模拟，规则照真服务端（版本号、冲突、旧版本、登录失效）。界面全程真实点按和打字：
//   没填地址    没有入口，不发请求
//   注册        发验证码（倒计时）、填错提示、注册成功 → 本机进度传上去；画质 / 音效不上传
//   登录        账号有进度 → 换成账号的，没登录时玩的先收着；退出 → 还回来；换账号登录不串进度
//   定期上传    有变化才传；没变化不传
//   云端为准    别的设备传过 → 换成云端的并回主界面，打到一半也一样；旧快照不会再写进来
//   出错        断网、登录失效、云端来自新版本：照常玩，本机进度不丢，恢复后补传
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
const S = { users: {}, tokens: {}, saves: {}, log: [], down: false, n: 0 };
const addUser = (email, password) => { S.users[email] = { id: Object.keys(S.users).length + 1, email, password }; return S.users[email]; };
const grant = (u) => { const t = `t${++S.n}`; S.tokens[t] = u.id; return { ok: true, token: t, user: { id: u.id, email: u.email } }; };
const meta = (s, data = true) => (s ? { rev: s.rev, save_version: s.data.v, device: s.device, updated_at: 1, ...(data ? { data: s.data } : {}) } : { rev: 0 });
const put = (id, data, device = '别的设备') => { S.saves[id] = { rev: (S.saves[id]?.rev || 0) + 1, data: structuredClone(data), device }; };
function answer(method, path, body, token) {
  const bad = (status, error, message, extra = {}) => [status, { ok: false, error, message, ...extra }];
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
  if (path === '/v1/logout') { delete S.tokens[token]; return [200, { ok: true }]; }
  const old = S.saves[id];
  if (method === 'GET') return [200, { ok: true, save: meta(old) }];
  if (old && JSON.stringify(old.data) === JSON.stringify(body.data)) return [200, { ok: true, save: meta(old, false) }];
  if (old && body.data.v < old.data.v) return bad(409, 'older_game', '云端存档来自更新的版本，请先更新游戏');
  if (body.base_rev !== (old?.rev || 0)) return bad(409, 'conflict', '云端存档在别的设备上更新过', { save: meta(old) });
  put(id, body.data, body.device);
  return [200, { ok: true, save: meta(S.saves[id], false) }];
}
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT' };

// ---- 一台设备 ----
// 两个页面一起软件渲染会把 CI 机器占满（第二个页面 30 秒都打不开）：只让正在用的那台画，其他的停掉主循环
const devices = [];
async function focus(d) {
  for (const x of devices) await x.page.evaluate((on) => { const l = window.__ES?.loop; if (l) { if (on) l.wake(); else l.sleep(); } }, x === d);
}
async function device(name, { cloud = true, save = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  if (cloud) await ctx.route('**/src/config/cloud.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export const CLOUD_URL = '${API}';` }));
  await ctx.route(`${API}/**`, async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (S.down) return r.abort('internetdisconnected');
    const body = q.postData() ? JSON.parse(q.postData()) : null;
    const [status, data] = answer(q.method(), path, body, (q.headers().authorization || '').slice(7));
    S.log.push({ name, m: q.method(), path, status, body });
    return r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(data) });
  });
  if (save) await ctx.addInitScript((s) => { if (!localStorage.getItem('es.save')) localStorage.setItem('es.save', JSON.stringify(s)); }, save);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e.stack || e}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${name} console: ${m.text()}`); });
  const d = { ctx, page, name };
  d.boot = async () => {
    await page.goto(url, { timeout: 60000 });
    await page.waitForFunction(() => window.__ES && window.__ES.scene.isActive('Menu'), null, { timeout: 30000, polling: 50 });
    await page.evaluate(async () => {
      const { Save } = await import('./src/systems/save.js');
      const { Cloud } = await import('./src/systems/cloud.js');
      const { AccountPanel } = await import('./src/scenes/account-panel.js');
      Object.assign(window, { __S: Save, __C: Cloud, __P: AccountPanel });
      await Cloud.queue; // 启动时的核对
      window.__ES.registry.set('storm-entered', true); // 跳过标题
      const m = window.__ES.scene.getScene('Menu');
      await new Promise((ok) => { m.events.once('create', ok); m.scene.restart(); }); // 重开排在下一帧，不等的话后面看到的还是旧界面
    });
    await d.home();
  };
  d.home = async () => { await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.view === 'home' && m.homeGroups && Object.values(m.homeGroups).every((g) => g.alpha === 1) && m.homeGroups.left.x === 0; }, null, { timeout: 30000, polling: 50 }); }; // 进场动画停了才点得准
  d.state = () => page.evaluate(() => ({
    gold: window.__S.data.gold, unlocked: window.__S.data.unlocked, fx: window.__S.data.settings.fx, sfx: window.__S.data.sfx, run: !!window.__S.data.run,
    disk: JSON.parse(localStorage.getItem('es.save') || '{}').gold, signedIn: window.__C.signedIn, expired: window.__C.expired, problem: window.__C.problem, rev: window.__C.st.rev || 0,
    scenes: window.__ES.scene.getScenes(false).filter((s) => s.sys.settings.status >= 5 && s.sys.settings.status < 8).map((s) => s.sys.settings.key),
    button: window.__ES.scene.getScene('Menu').accountBtn?.text?.text ?? null, panel: window.__P.isOpen,
  }));
  d.gold = (n) => page.evaluate((n) => { window.__S.data.gold = n; window.__S.flush(); }, n);
  d.upload = () => page.evaluate(() => window.__C.upload().then((r) => (r ? { ok: r.ok, error: r.error, replaced: r.replaced } : null)));
  d.check = () => page.evaluate(() => window.__C.check().then((r) => (r ? { ok: r.ok, error: r.error, replaced: r.replaced } : null)));
  d.tapAccount = async () => {
    const p = await page.evaluate(() => { const b = window.__ES.scene.getScene('Menu').accountBtn, t = b.getWorldTransformMatrix(), r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (t.tx * r.width) / 720, y: r.top + (t.ty * r.height) / 1280 }; });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
    await page.waitForTimeout(90);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForSelector('#es-account', { timeout: 5000 });
  };
  d.go = (label) => page.click(`#es-account button:text-is("${label}")`);
  d.type = async (name, value) => { await page.click(`#es-account [name=${name}]`); await page.fill(`#es-account [name=${name}]`, ''); await page.keyboard.type(value); };
  d.msg = async (re) => { try { await page.waitForFunction((s) => new RegExp(s).test(document.querySelector('#es-account')?.textContent || ''), re, { timeout: 8000, polling: 50 }); return true; } catch (e) { errs.push(`${name}：面板上没出现「${re}」，现在是「${await page.evaluate(() => document.querySelector('#es-account')?.textContent)}」`); return false; } };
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
  eq(await plain.upload(), null, '没填地址时不上传');
  A(!S.log.length, '没填地址时不该发请求');
  await plain.close();

  // 注册：本机进度传上去
  const a = await device('a', { save: seed(1111, { settings: { fx: 'low', shake: true, numbers: true }, sfx: false }) });
  A((await a.state()).button === '登录', '没登录时按钮写「登录」');
  await a.page.screenshot({ path: `${out}/cloud-home.png` });
  await a.tapAccount();
  await a.fits('login');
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
  await a.msg('上次同步');
  await a.fits('me');
  const id = S.users['wasd@example.com'].id;
  eq([S.saves[id].rev, S.saves[id].data.gold, S.saves[id].data.unlocked], [1, 1111, 3], '注册后本机进度传上去');
  A(!('settings' in S.saves[id].data) && !('sfx' in S.saves[id].data), '画质 / 音效不上传');
  A(!S.log.some((x) => x.path !== '/v1/register' && x.body && JSON.stringify(x.body).includes('password1')), '密码只在注册时发');
  A(!(await a.page.evaluate(() => JSON.stringify(localStorage))).includes('password1'), '密码不存本机');
  A(await a.page.evaluate(() => window.__esBack()), '返回键由面板处理');
  let st = await a.state();
  eq([st.panel, st.button, st.signedIn], [false, '账号', true], '返回键关掉面板，按钮变成「账号」');
  eq([st.scenes, await a.page.evaluate(() => !!window.__ES.scene.getScene('Menu').settingsLayer)], [['Menu'], false], '点面板不能点到后面的游戏');

  // 定期上传：有变化才传
  const n0 = puts('a');
  await a.upload();
  await a.gold(1500);
  eq(await a.upload(), { ok: true }, '有变化就传');
  await a.upload();
  eq([puts('a') - n0 <= 2, S.saves[id].data.gold], [true, 1500], '没变化不重复传');

  // 第二台设备登录：用账号的，自己的画质不变，没登录时玩的收好
  const b = await device('b', { save: seed(42, { unlocked: 1, best: {}, settings: { fx: 'mid', shake: true, numbers: true } }) });
  await b.tapAccount();
  await b.type('email', 'wasd@example.com');
  await b.type('password', 'password2');
  await b.go('登录');
  await b.msg('邮箱或密码不对');
  await b.type('password', 'password1');
  await b.go('登录');
  await b.msg('上次同步');
  await b.home();
  st = await b.state();
  eq([st.gold, st.disk, st.unlocked, st.fx], [1500, 1500, 3, 'mid'], '登录后换成账号里的进度，画质留本机的');
  eq(await b.page.evaluate(() => JSON.parse(localStorage.getItem('es.save.guest')).gold), 42, '没登录时玩的收在 es.save.guest');

  // b 玩了一会儿上传，a 正打到一半：a 换成云端的并回主界面，旧的一局不会再写进来
  await b.gold(2000);
  eq(await b.upload(), { ok: true }, 'b 上传');
  await focus(a);
  await a.page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true));
  await a.page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && g.run.time > 1; }, null, { timeout: 30000, polling: 100 });
  await a.page.evaluate(() => { window.__S.data.gold = 1600; window.__ES.scene.getScene('Hud').openPause(); });
  await a.page.waitForFunction(() => window.__ES.scene.isActive('Pause'), null, { timeout: 5000 });
  eq(await a.upload(), { ok: true, replaced: true }, 'a 上传撞上云端更新');
  await a.home();
  st = await a.state();
  eq([st.gold, st.disk, st.run, st.scenes, st.fx, st.sfx], [2000, 2000, false, ['Menu'], 'low', false], 'a 换成云端进度并回到主界面');
  const note = await a.page.evaluate(() => window.__ES.scene.getScene('Menu').toastT?.text || '');
  A(/别的设备/.test(note), `回主界面要说一声，得到「${note}」`);
  await a.page.screenshot({ path: `${out}/cloud-replaced.png` });
  await a.page.waitForTimeout(2500);
  st = await a.state();
  eq([st.disk, st.run], [2000, false], '过一会儿旧的一局也没写回来');
  eq(S.saves[id].data.gold, 2000, '云端没被旧进度盖掉');

  // 打过一局之后还能打 W A S D 和空格
  await a.tapAccount();
  await a.go('立即同步');
  await a.msg('上次同步');
  await a.page.evaluate(() => { window.__P.close(); window.__C.st.token = null; window.__C.keep(); });
  await a.tapAccount();
  await a.msg('登录已失效');
  await a.type('password', 'wasd WASD');
  eq(await a.page.inputValue('#es-account [name=password]'), 'wasd WASD', '打过一局后键盘能正常输入');
  eq(await a.page.inputValue('#es-account [name=email]'), 'wasd@example.com', '重新登录时邮箱已填好');

  // 登录失效期间接着玩，重新登录后补传
  await a.gold(2100);
  A((await a.state()).expired, '失效状态');
  eq(await a.upload(), null, '失效时不上传');
  await a.type('password', 'password1');
  await a.go('登录');
  await a.msg('上次同步');
  eq([S.saves[id].data.gold, (await a.state()).gold], [2100, 2100], '重新登录后补传，本机进度没丢');
  await a.page.evaluate(() => window.__P.close());

  // 服务器那边把登录作废（改过密码）
  delete S.tokens[await a.page.evaluate(() => window.__C.st.token)];
  await a.gold(2200);
  eq((await a.upload()).error, 'signed_out', '登录被作废');
  st = await a.state();
  eq([st.expired, st.gold, st.button], [true, 2200, '登录'], '登录作废后进度还在，按钮变回「登录」');
  await a.page.evaluate(() => window.__C.signIn('login', { email: 'wasd@example.com', password: 'password1' }));
  eq(S.saves[id].data.gold, 2200, '再登录后补传');

  // 断网：照常存本机，重开还在，连上后补传；断网时不让退出登录
  S.down = true;
  await a.gold(2300);
  eq((await a.upload()).error, 'offline', '断网');
  await a.tapAccount();
  await a.go('退出登录');
  await a.msg('进度还没传上去');
  await a.fits('offline');
  await a.boot();
  st = await a.state();
  eq([st.signedIn, st.gold], [true, 2300], '断网重开：还是登录状态，进度在');
  S.down = false;
  eq(await a.check(), { ok: true }, '连上后补传');
  eq(S.saves[id].data.gold, 2300, '补传内容');

  // 启动时先核对云端
  put(id, { ...S.saves[id].data, gold: 3000 });
  await a.boot();
  eq((await a.state()).gold, 3000, '启动时换成云端更新的进度');

  // 服务器用旧备份恢复过：本机更新，补传
  S.saves[id] = { rev: 1, data: seed(5), device: 'x' };
  eq(await a.check(), { ok: true }, '云端版本变低时补传');
  eq([S.saves[id].rev, S.saves[id].data.gold], [2, 3000], '云端补齐');

  // 云端来自更新的游戏版本：不换、不盖，提示更新
  put(id, { ...S.saves[id].data, v: 99, gold: 9999 });
  await a.gold(3100);
  eq((await a.check()).error, 'older_game', '核对到新版本的存档');
  eq((await a.upload()).error, 'older_game', '上传被拒');
  eq([(await a.state()).gold, S.saves[id].data.gold], [3100, 9999], '两边都没动');
  await a.tapAccount();
  await a.msg('请先更新游戏');
  await a.close();

  // b 退出：先传完，再把没登录时玩的还回来；换另一个空账号登录，不串进度
  await focus(b);
  S.saves[id] = { rev: S.saves[id].rev + 1, data: seed(4000), device: 'x' };
  await b.check();
  await b.home();
  await b.gold(4100);
  await b.page.evaluate(() => { if (!window.__P.isOpen) window.__P.open(); });
  await b.go('退出登录');
  await b.msg('忘记密码');
  await b.home();
  st = await b.state();
  eq([S.saves[id].data.gold, st.gold, st.unlocked, st.signedIn, st.button], [4100, 42, 1, false, '登录'], '退出：先传完，本机还原成没登录时的');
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

  // 验证码登录、忘记密码两页能打开；关闭按钮
  await b.tapAccount();
  await b.go('验证码登录');
  await b.fits('code');
  await b.type('email', 'two@example.com');
  await b.type('code', '123456');
  await b.go('登录');
  await b.msg('上次同步');
  await b.go('退出登录');
  await b.msg('忘记密码');
  await b.go('忘记密码');
  await b.msg('重设密码');
  await b.fits('reset');
  await b.go('关闭');
  A(!(await b.state()).panel, '关闭按钮');
  await b.close();
  R.requests = S.log.length;
} catch (e) {
  errs.push('CRASH: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
