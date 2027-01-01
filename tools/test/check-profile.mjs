// 账号昵称、头像、公开 UID（ES-PROFILE-01，T-157 / T-158）。服务器用页面请求拦截模拟，规则照 docs/account-profile.md；真服务器还没有这些接口。
//   rules    名字的规矩：长短、中文、空白、看不见的符号、冒充官方；随机名都合规矩
//   old      服务器没有这个接口：注册页、账号页都和以前一样
//   sign     注册时起名、选头像，成功后说昵称和 UID；名字不合规矩留着填的内容；邮箱不发给资料接口
//   rename   首次免费改一次，扣在服务器；没收到回复用同一个编号重发，不多扣；用完只能换头像；断网留着填的
//   keep     换存档、重新打开、断网都还是服务器那份；换账号不串；同名不同 UID；两台设备同步
//   ask      老账号没有名字：到主界面问一次，关掉不再弹；游客不问
// 用法（CI：tools/test/ci.sh）：node check-profile.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 profile-*.png
/**
 * @module M08
 * @feature ES-PROFILE-01.t
 * @owner Claude（设计 Codex 大纲第 12 章）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/profile.js, systems/cloud.js, scenes/account-panel.js, docs/account-profile.md
 * @verify 本文件
 * @evidence docs/account-profile.md
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.', API = 'https://cloud.test';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], R = {}, A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };

// ---- 假服务器 ----
const S = { users: {}, tokens: {}, saves: {}, log: [], n: 0, has: true, down: false, lose: 0 };
const addUser = (email, name = null, avatar = 'light') => { const id = Object.keys(S.users).length + 1; return (S.users[email] = { id, email, password: 'password1', p: { uid: String(10000000 + id * 7919), name, avatar, free_renames: 1 } }); };
const grant = (u) => { const t = `t${++S.n}`; S.tokens[t] = u; return { ok: true, token: t, user: { id: u.id, email: u.email } }; };
const bad = (status, error, message) => [status, { ok: false, error, message }];
function answer(m, path, body, token) {
  const u = S.tokens[token];
  if (path === '/v1/code') return [200, { ok: true, cooldown: 60 }];
  if (path === '/v1/register') return [200, grant(addUser(body.email, body.name || null, body.avatar))];
  if (path === '/v1/login') return S.users[body.email] ? [200, grant(S.users[body.email])] : bad(400, 'bad_login', '邮箱或密码不对');
  if (path === '/v1/profile' && !S.has) return bad(404, 'http_404', '请求失败，请稍后再试');
  if (!u) return bad(401, 'signed_out', '登录已失效，请重新登录');
  if (path === '/v1/logout') return [200, { ok: true }];
  if (path === '/v1/profile') {
    if (m === 'PUT' && body.op !== u.op) {
      const change = body.name !== undefined && body.name !== u.p.name, paid = change && u.p.name !== null;
      if (change && /坏词/.test(body.name)) return bad(400, 'bad_name', '这个昵称不合适，换一个吧');
      if (paid && u.p.free_renames < 1) return bad(409, 'rename_used', '免费改名已经用过了');
      u.op = body.op;
      u.p = { ...u.p, name: body.name ?? u.p.name, avatar: body.avatar ?? u.p.avatar, free_renames: u.p.free_renames - (paid ? 1 : 0) };
    }
    return [200, { ok: true, profile: u.p }];
  }
  const old = S.saves[u.id];
  if (m === 'GET') return [200, { ok: true, save: old || { rev: 0 } }];
  S.saves[u.id] = { rev: (old?.rev || 0) + 1, save_version: body.data.v, device: body.device, updated_at: 1766600000, data: body.data };
  return [200, { ok: true, save: { rev: S.saves[u.id].rev }, granted: {} }];
}
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT' };
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await ctx.route('**/src/config/cloud.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export const CLOUD_URL = '${API}';` }));
  await ctx.route(`${API}/**`, async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (S.down) return r.abort('internetdisconnected');
    const body = q.postData() ? JSON.parse(q.postData()) : null, [status, data] = answer(q.method(), path, body, (q.headers().authorization || '').slice(7));
    S.log.push({ m: q.method(), path, body, status });
    if (S.lose && path === '/v1/profile' && q.method() === 'PUT') { S.lose--; return r.abort('connectionreset'); } // 服务器办了，回复丢了
    return r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(data) });
  });
  const page = await ctx.newPage(), d = { page, ctx };
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  d.boot = async () => {
    await page.goto(url, { timeout: 60000 });
    await page.waitForFunction(() => window.__ES && window.__ES.scene.isActive('Menu'), null, { timeout: 30000, polling: 50 });
    await page.evaluate(async () => {
      const a = await import('./src/systems/save.js'), b = await import('./src/systems/cloud.js'), c = await import('./src/scenes/account-panel.js'), e = await import('./src/systems/profile.js');
      Object.assign(window, { __S: a.Save, __C: b.Cloud, __P: c.AccountPanel, __F: e.Profile, __N: e });
      localStorage.setItem('es.cloud.hint', '1'); window.__ES.registry.set('storm-entered', true);
      const m = window.__ES.scene.getScene('Menu'); await new Promise((ok) => { m.events.once('create', ok); m.scene.restart(); });
    });
    await page.waitForTimeout(900);
  };
  d.open = (v) => page.evaluate((v) => window.__P.open(v), v);
  d.close = () => page.evaluate(() => window.__P.close());
  d.text = () => page.evaluate(() => (window.__P.isOpen ? document.querySelector('#es-account').innerText : ''));
  d.go = () => page.click('#es-account .main');
  d.shut = () => page.waitForFunction(() => !window.__P.isOpen, null, { timeout: 15000, polling: 50 });
  d.saw = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('#es-account')?.innerText || ''), re, { timeout: 15000, polling: 50 });
  d.info = () => page.evaluate(() => window.__F.info);
  d.fits = () => page.evaluate(() => { const r = document.querySelector('#es-account form').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.querySelector('#es-account').scrollWidth <= innerWidth; });
  d.shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: `${out}/profile-${n}.png` }); };
  d.note = () => page.evaluate(() => window.__ES.scene.getScene('Menu').toastT?.text || '');
  return d;
}
const puts = () => S.log.filter((x) => x.path === '/v1/profile' && x.m === 'PUT');
try {
  const d = await device();
  // ---- 没有接口的服务器 ----
  S.has = false; await d.boot();
  await d.open('register'); await d.page.waitForTimeout(500);
  R.old = { hidden: !/换一个/.test(await d.text()) };
  await d.page.fill('[name=email]', 'old@test.cn'); await d.page.fill('[name=code]', '123456'); await d.page.fill('[name=password]', 'password1'); await d.go(); await d.shut();
  await d.open(); await d.page.waitForTimeout(400); R.old.me = !/UID/.test(await d.text()) && /old@test\.cn/.test(await d.text()); R.old.sent = S.log.find((x) => x.path === '/v1/register').body.name === undefined; await d.close();
  A(R.old.hidden && R.old.me && R.old.sent, `没有接口 ${JSON.stringify(R.old)}`);

  // ---- 老账号补名 ----
  S.has = true; await d.boot(); await d.saw('起个名字吧'); R.ask = { fits: await d.fits(), later: /以后再说/.test(await d.text()) }; await d.shot('ask');
  await d.close(); await d.boot(); R.ask.once = !(await d.text()); await d.open(); await d.saw('还没起名字'); await d.shot('unnamed'); await d.close();
  A(R.ask.fits && R.ask.later && R.ask.once, `补名 ${JSON.stringify(R.ask)}`);

  // ---- 名字的规矩 ----
  R.rules = await d.page.evaluate(() => {
    const { nameProblem: p, randomName, cleanName } = window.__N;
    const ok = ['小明', ' 追风 ', 'Ab1', '一二三四五六七八九十百千', 'a b', '风·火_1'], no = ['', '一', '一二三四五六七八九十百千万', '  a  ', 'a\u200bb', 'a\u202eb', 'a\nb', '😀😀', '官方小号', 'G M', 'A.d.m.i.n', '元素 风暴', 'a  b', '· · ·'];
    return { ok: ok.filter((s) => p(s)), no: no.filter((s) => !p(s)), dice: Array.from({ length: 200 }, () => randomName()).filter((s) => p(s)), trim: cleanName('  e\u0301x ') };
  });
  A(!R.rules.ok.length && !R.rules.no.length && !R.rules.dice.length && R.rules.trim === '\u00e9x', `规矩 ${JSON.stringify(R.rules)}`);

  // ---- 注册时起名 ----
  await d.page.evaluate(() => window.__C.signOut()); await d.page.waitForTimeout(900);
  await d.open('register'); await d.saw('换一个'); R.sign = { dice: await d.page.inputValue('[name=nick]') };
  await d.page.click('[data-do=dice]'); R.sign.next = (await d.page.inputValue('[name=nick]')) !== R.sign.dice; R.sign.fits = await d.fits(); await d.shot('register');
  await d.page.fill('[name=email]', 'new@test.cn'); await d.page.fill('[name=code]', '123456'); await d.page.fill('[name=password]', 'password1'); await d.page.fill('[name=nick]', '官方客服'); await d.go(); await d.saw('当成官方');
  R.sign.kept = await d.page.inputValue('[name=nick]'); await d.shot('bad-name');
  await d.page.fill('[name=nick]', '追风的旅人'); await d.page.click('[data-face=wind]'); await d.go(); await d.shut(); await d.page.waitForTimeout(300); R.sign.note = await d.note(); R.sign.info = await d.info(); await d.shot('hello');
  R.sign.clean = !JSON.stringify(S.log.filter((x) => x.path === '/v1/profile')).includes('test.cn') && !JSON.stringify(R.sign.info).includes('@');
  A(R.sign.next && R.sign.fits && R.sign.kept === '官方客服' && /追风的旅人/.test(R.sign.note) && R.sign.note.includes(R.sign.info.uid) && R.sign.info.avatar === 'wind' && R.sign.info.free === 1 && R.sign.clean, `注册 ${JSON.stringify(R.sign)}`);

  // ---- 改名 ----
  const u = S.users['new@test.cn'];
  await d.open(); await d.saw('UID'); await d.shot('me'); R.rename = { fits: await d.fits() };
  await d.page.click('[data-do=uid]'); await d.saw('UID'); await d.page.click('[data-go=profile]'); await d.saw('还能免费改名 1 次'); await d.shot('edit');
  S.down = true; await d.page.fill('[name=nick]', '听雨的人'); await d.go(); await d.saw('连不上服务器'); R.rename.kept = await d.page.inputValue('[name=nick]'); R.rename.shown = (await d.info()).name; await d.shot('offline'); S.down = false;
  S.lose = 1; await d.go(); await d.saw('连不上服务器'); await d.go(); await d.saw('改资料'); const ops = puts().map((x) => x.body.op);
  R.rename.same = ops.length === 2 && ops[0] === ops[1]; R.rename.server = [u.p.name, u.p.free_renames].join(); R.rename.now = (await d.info()).name;
  await d.page.click('[data-go=profile]'); await d.saw('已经用过了'); R.rename.locked = await d.page.isDisabled('[name=nick]'); await d.page.click('[data-face=ice]'); await d.go(); await d.saw('改资料'); R.rename.avatar = [u.p.avatar, u.p.name, u.p.free_renames].join();
  R.rename.refuse = await d.page.evaluate(async () => (await window.__F.save({ name: '第三个名字' })).error); R.rename.after = (await d.info()).name; await d.close();
  A(R.rename.fits && R.rename.kept === '听雨的人' && R.rename.shown === '追风的旅人' && R.rename.same && R.rename.server === '听雨的人,0' && R.rename.now === '听雨的人' && R.rename.locked && R.rename.avatar === 'ice,听雨的人,0' && R.rename.refuse === 'rename_used' && R.rename.after === '听雨的人', `改名 ${JSON.stringify(R.rename)}`);

  // ---- 换存档、断网重开、另一台设备、换账号 ----
  await d.page.evaluate(() => window.__S.replace({ v: 1, gold: 5, profile: { name: '旧名字' } }, [])); R.keep = { swap: (await d.info()).name };
  S.down = true; await d.boot(); R.keep.offline = (await d.info()).name; await d.open(); await d.saw('听雨的人'); await d.close(); S.down = false;
  u.p = { ...u.p, name: '别处改的', avatar: 'fire' }; await d.boot(); await d.open(); await d.saw('别处改的'); R.keep.synced = (await d.info()).avatar; await d.close();
  addUser('twin@test.cn', '别处改的', 'void');
  await d.page.evaluate(() => window.__C.signOut()); await d.page.waitForTimeout(900); R.keep.guest = await d.info();
  await d.open('login'); await d.page.fill('[name=email]', 'twin@test.cn'); await d.page.fill('[name=password]', 'password1'); await d.go(); await d.shut();
  await d.page.waitForFunction(() => !!window.__F.info, null, { timeout: 15000, polling: 50 }); const twin = await d.info(); R.keep.twin = twin.name === '别处改的' && twin.uid !== u.p.uid && twin.avatar === 'void';
  A(R.keep.swap === '听雨的人' && R.keep.offline === '听雨的人' && R.keep.synced === 'fire' && R.keep.guest === null && R.keep.twin, `保留 ${JSON.stringify(R.keep)}`);
  await d.ctx.close();

  // ---- 游客 ----
  const g = await device(), before = S.log.length; await g.boot(); R.guest = { open: !!(await g.text()), asked: S.log.length - before }; A(!R.guest.open && R.guest.asked === 0, `游客 ${JSON.stringify(R.guest)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
