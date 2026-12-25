/**
 * 账号面板（ES-CLOUD-01）：登录 / 验证码登录 / 注册 / 忘记密码 / 已登录，还有第一次的「没登录进度会丢」提醒、两份进度选一份。
 * 要打字，所以是盖在画面上的网页表单，不是 Phaser 画的。
 * 靠上放，手机键盘弹出来也挡不住输入框。规则都在 systems/cloud.js，这里只管填表和显示结果。
 * @module M12
 * @feature ES-CLOUD-01.ui
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 同时只开一个；返回键（main.js __esBack）关掉；不保存密码
 * @depends systems/cloud.js
 * @verify tools/test/check-cloud.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';
import { Cloud, progressOf } from '../systems/cloud.js';
import { Save } from '../systems/save.js';

const CSS_TEXT = `
#es-account{position:fixed;inset:0;z-index:10;display:flex;justify-content:center;align-items:flex-start;padding:max(5vh,env(safe-area-inset-top)) 16px 16px;box-sizing:border-box;background:rgba(5,8,20,.84);overflow:auto;touch-action:pan-y;font-family:${FONT}}
#es-account form{width:100%;max-width:340px;box-sizing:border-box;padding:18px;border:1.5px solid #f0cd8a;border-radius:14px;background:#101830;color:#e8eefc}
#es-account h2{margin:0 0 14px;font-size:20px;text-align:center;color:#f0c060}
#es-account input{width:100%;box-sizing:border-box;height:44px;margin:0 0 10px;padding:0 12px;border:1px solid #3a4a78;border-radius:9px;background:#0a1226;color:#fff;font:16px ${FONT};outline:none;user-select:text;-webkit-user-select:text}
#es-account input:focus{border-color:#8fe6ff}
#es-account .row{display:flex;gap:8px}
#es-account button{height:44px;border:0;border-radius:9px;font:bold 16px ${FONT};cursor:pointer;background:#1c2748;color:#e8eefc}
#es-account button:disabled{opacity:.5}
#es-account .row button{flex:0 0 108px;font-size:14px}
#es-account .main{width:100%;background:linear-gradient(#ffe7a8,#f0b850);color:#412544}
#es-account .links{display:flex;justify-content:space-between;margin-top:6px}
#es-account .links button{padding:0 4px;background:none;color:#8fe6ff;font-size:14px;font-weight:normal}
#es-account p{margin:0 0 12px;font-size:13px;line-height:1.6;color:#a9b8d6}
#es-account .msg{min-height:20px;margin:0 0 8px;color:#9fe8a8}
#es-account .msg.bad{color:#ff9a8a}
#es-account .pick{display:block;width:100%;height:auto;margin:0 0 10px;padding:12px 14px;border:2px solid #3a4a78;text-align:left;font-weight:normal;font-size:14px;line-height:1.6;color:#a9b8d6;background:#0a1226}
#es-account .pick b{display:block;font-size:16px;color:#fff}
#es-account .pick.on{border-color:#f0cd8a;background:#1c2748;color:#e8eefc}
#es-account .who{font-size:16px;color:#fff;text-align:center;word-break:break-all}`;

const EMAIL = '<input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="邮箱" maxlength="254" required>';
const PASS = (label, auto) => `<input name="password" type="password" autocomplete="${auto}" placeholder="${label}" maxlength="128" required>`;
const CODE = '<div class="row"><input name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="6 位验证码" maxlength="6" required><button type="button" data-do="code">发送验证码</button></div>';
const LINK = (to, label) => `<button type="button" data-go="${to}">${label}</button>`;
const NOTE = '<p>登录后，这台设备的进度每天自动存到账号里一次。换手机或重装以后登录，就能接着玩。</p>';

const VIEWS = {
  login: { title: '登录', how: 'login', go: '登录', body: NOTE + EMAIL + PASS('密码', 'current-password'), links: LINK('login-code', '验证码登录') + LINK('reset', '忘记密码') + LINK('register', '注册账号') },
  'login-code': { title: '验证码登录', how: 'login-code', purpose: 'login', go: '登录', body: NOTE + EMAIL + CODE, links: LINK('login', '密码登录') + LINK('register', '注册账号') },
  register: { title: '注册账号', how: 'register', purpose: 'register', go: '注册并登录', body: NOTE + EMAIL + CODE + PASS('设置密码（至少 8 位）', 'new-password'), links: LINK('login', '已有账号，去登录') },
  reset: { title: '重设密码', how: 'reset', purpose: 'reset', go: '重设密码并登录', body: EMAIL + CODE + PASS('新密码（至少 8 位）', 'new-password'), links: LINK('login', '返回登录') },
  hint: { title: '进度还没有备份', go: '注册 / 登录', body: '<p>没登录时，进度只存在这台手机上，卸载游戏或换手机就会丢。注册一个账号就能存到云端。</p>', close: '先玩再说' },
  choice: { title: '用哪份进度？', go: '就用这份', body: '<p>账号里的进度和这台设备上的不一样，选一份接着玩。没选的那份会被换掉。</p><button type="button" class="pick" data-pick="local"></button><button type="button" class="pick" data-pick="cloud"></button>', links: LINK('out', '退出登录'), close: '以后再选' },
  me: { title: '账号', go: '立即同步', body: '<p class="who"></p><p class="state"></p>', links: LINK('out', '退出登录') },
};

const hhmm = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// 一份进度的介绍：标题 + 打到哪、金币、时间。设备名是别的设备传上来的，只当文字放
function describe(button, title, data, lines) {
  const p = progressOf(data);
  const rows = [p.stage ? `通关到第 ${p.stage} 关` : '第 1 关还没通关', `金币 ${p.gold}`, ...(p.at ? [`上次打：${hhmm(p.at)}`] : []), ...lines];
  button.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), ...rows.flatMap((x, i) => (i ? [document.createElement('br'), x] : [x])));
}

let root = null, view = '', busy = false, picked = '';
let email = '', codeUntil = 0; // 切换页面、关掉再开都记着填过的邮箱和倒计时

const $ = (q) => root.querySelector(q);

function say(text, bad = false) {
  if (!root) return;
  const m = $('.msg');
  m.textContent = text;
  m.className = bad ? 'msg bad' : 'msg';
}

function show(name) {
  view = name;
  const v = VIEWS[name];
  root.innerHTML = `<form novalidate><h2>${v.title}</h2>${v.body}<div class="msg"></div><button class="main">${v.go}</button><div class="links">${v.links || ''}${LINK('close', v.close || '关闭')}</div></form>`;
  if ($('[name=email]')) $('[name=email]').value = email;
  tick();
  if (name === 'choice') {
    picked = '';
    $('.main').disabled = true;
    const c = Cloud.choice;
    describe($('[data-pick=local]'), '这台设备上的', Save.data, []);
    describe($('[data-pick=cloud]'), '账号里的', c.data, [`存上去：${hhmm(c.updated_at * 1000)}${c.device ? `，${c.device}` : ''}`]);
  }
  if (name === 'login' && Cloud.expired) say('登录已失效，请重新登录。这台设备上的进度还在', true);
  AccountPanel.refresh();
}

function tick() {
  const b = root && $('[data-do=code]');
  if (!b) return;
  const left = Math.ceil((codeUntil - Date.now()) / 1000);
  b.disabled = left > 0;
  b.textContent = left > 0 ? `${left} 秒后重发` : '发送验证码';
}

const field = (name) => { const i = $(`[name=${name}]`); return i ? i.value.trim() : ''; };

function badEmail() {
  if (/^\S+@\S+\.\S+$/.test(field('email'))) return false;
  say('请填写正确的邮箱', true);
  return true;
}

// 等服务器的时候按钮按不动；等的时候面板可能被关掉
async function wait(text, job) {
  if (busy) return null;
  busy = true;
  const form = $('form');
  for (const b of form.querySelectorAll('button')) if (b.dataset.go !== 'close') b.disabled = true;
  say(text);
  let out;
  try { out = await job(); } finally { busy = false; }
  if (!root || $('form') !== form) return out;
  for (const b of form.querySelectorAll('button')) b.disabled = false;
  if (view === 'choice' && !picked) $('.main').disabled = true;
  tick();
  say(out.ok ? '' : out.message || '出错了，请稍后再试', !out.ok);
  return out;
}

async function sendCode() {
  if (badEmail()) return;
  const out = await wait('正在发送…', () => Cloud.sendCode(field('email'), VIEWS[view].purpose));
  if (!out || !out.ok) return;
  codeUntil = Date.now() + (out.cooldown || 60) * 1000;
  tick();
  say('验证码已发到邮箱，没收到就看看垃圾邮件');
}

async function submit() {
  if (view === 'hint') { show('register'); return; }
  if (view === 'choice') {
    if (!picked) return;
    const out = await wait('请稍等…', () => (picked === 'local' ? Cloud.keepLocal() : Cloud.keepCloud()));
    if (out && root) { if (out.ok || !Cloud.choice) show('me'); else if (out.error === 'choose') show('choice'); }
    return;
  }
  if (view === 'me') {
    const out = await wait('正在同步…', () => Cloud.now());
    if (out && root) { if (out.error === 'choose') show('choice'); else if (out.ok) AccountPanel.refresh(); }
    return;
  }
  const v = VIEWS[view];
  if (badEmail()) return;
  const fields = { email: field('email') };
  if ($('[name=code]')) {
    if (!/^\d{6}$/.test(field('code'))) { say('请填写 6 位验证码', true); return; }
    fields.code = field('code');
  }
  if ($('[name=password]')) {
    fields.password = $('[name=password]').value;
    if (!fields.password) { say('请填写密码', true); return; }
    if (v.purpose && fields.password.length < 8) { say('密码至少 8 位', true); return; }
  }
  const out = await wait('请稍等…', () => Cloud.signIn(v.how, fields));
  if (out && out.ok && root) show(Cloud.choice ? 'choice' : 'me');
}

async function signOut() {
  const out = await wait('正在保存并退出…', () => Cloud.signOut());
  if (out && root) { if (out.ok) show('login'); else if (out.error === 'choose') { show('choice'); say('先选好用哪份，再退出登录', true); } }
}

export const AccountPanel = {
  get isOpen() { return !!root; },

  // 到了主界面：有两份进度等着选 → 弹选择；第一次来还没登录 → 提醒一次
  arrive() {
    if (Cloud.wantChoice) { if (!root) this.open('choice'); else if (view === 'me' && !busy) show('choice'); }
    else if (!root && Cloud.wantHint) { Cloud.hinted(); this.open('hint'); }
  },

  open(first) {
    if (root) return;
    if (!document.getElementById('es-account-css')) {
      const css = document.createElement('style');
      css.id = 'es-account-css';
      css.textContent = CSS_TEXT;
      document.head.appendChild(css);
    }
    root = document.createElement('div');
    root.id = 'es-account';
    // Phaser 在 window 上收键盘和触摸：不拦住的话 W A S D 打不进输入框，点面板会点到后面的游戏按钮
    for (const type of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'touchcancel', 'wheel']) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    root.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    root.addEventListener('input', (e) => { if (e.target.name === 'email') email = e.target.value.trim(); });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.do === 'code') sendCode();
      else if (b.dataset.pick) {
        picked = b.dataset.pick;
        for (const x of root.querySelectorAll('.pick')) x.classList.toggle('on', x === b);
        $('.main').disabled = false;
      } else if (b.dataset.go === 'close') this.close();
      else if (b.dataset.go === 'out') signOut();
      else if (b.dataset.go) show(b.dataset.go);
    });
    document.body.appendChild(root);
    this.timer = setInterval(tick, 500);
    if (!email) email = Cloud.email;
    show(first || (Cloud.choice ? 'choice' : Cloud.signedIn ? 'me' : 'login'));
  },

  close() {
    if (!root) return;
    if (view === 'choice' && Cloud.choice) Cloud.chooseLater();
    clearInterval(this.timer);
    root.remove();
    root = null;
    view = '';
  },

  // 登录状态或同步结果变了
  refresh() {
    if (!root || view !== 'me') return;
    if (!Cloud.signedIn) { show('login'); return; }
    $('.who').textContent = Cloud.email;
    $('.state').textContent = Cloud.problem ? `还没同步：${Cloud.problem}` : Cloud.syncedAt ? `上次同步：${hhmm(Cloud.syncedAt)}。每天自动存一次；卸载或换手机之前，先点一下「立即同步」` : '还没同步';
  },
};
