/**
 * 账号面板（ES-CLOUD-01）：登录 / 验证码登录 / 注册 / 忘记密码 / 已登录，还有第一次的「没登录进度会丢」提醒、分不出哪份进度多时让玩家选。
 * 要打字，所以是盖在画面上的网页表单，不是 Phaser 画的。
 * 登录成功、同步成功就自己收起来，结果由主界面说一声；没成才留着写原因（负责人 2026-12-26：登录后不用再弹「立即同步」，点了也要能自己关）。
 * 平时在正中间；手机上点了输入框就移到上面，键盘弹出来也挡不住，打完字再回中间（负责人 2026-12-26：整个太靠上，底下是空的）。规则都在 systems/cloud.js，这里只管填表和显示结果。
 * @module M12
 * @feature ES-CLOUD-01.ui
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 同时只开一个；返回键（main.js __esBack）关掉；不保存密码
 * @depends systems/cloud.js, systems/profile.js
 * @verify tools/test/check-cloud.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';
import { CORES } from '../config/economy.js';
import { Cloud, progressOf } from '../systems/cloud.js';
import { Save } from '../systems/save.js';
import { Profile, AVATARS, randomName, nameProblem, NAME_MAX } from '../systems/profile.js';
import { CHARACTERS, equippedChar } from '../config/characters.js';
import { HUD_ELEMENT_FRAME } from './SkillBar.js';

const CSS_TEXT = `
#es-account{position:fixed;inset:0;z-index:10;display:flex;justify-content:center;align-items:flex-start;padding:max(16px,env(safe-area-inset-top)) 16px 16px;box-sizing:border-box;background:rgba(5,8,20,.84);overflow:auto;touch-action:pan-y;font-family:${FONT}}
#es-account.typing{padding-top:max(5vh,env(safe-area-inset-top))}
#es-account form{margin:auto;width:100%;max-width:340px;box-sizing:border-box;padding:18px;border:1.5px solid #f0cd8a;border-radius:14px;background:#101830;color:#e8eefc}
#es-account.typing form{margin:0 auto}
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
#es-account .pick{display:block;width:100%;height:auto;margin:0 0 10px;padding:10px 14px;border:2px solid #3a4a78;text-align:left;font-weight:normal;font-size:14px;line-height:1.6;color:#a9b8d6;background:#0a1226}
#es-account .pick b{display:block;font-size:16px;color:#fff}
#es-account .pick.on{border-color:#f0cd8a;background:#1c2748;color:#e8eefc}
#es-account .pay{width:100%;margin:0 0 12px;border:1.5px solid #f0cd8a;color:#ffe7a8}
#es-account .pay small{margin-left:8px;font-size:12px;font-weight:normal;color:#a9b8d6}
#es-account [hidden]{display:none!important}
#es-account .face{flex:none;width:50px;height:50px;box-sizing:border-box;border:2px solid #3a4a78;border-radius:50%;background:#0a1226 url(assets/hud/elements.png) 0 0/300% 300%}
#es-account .faces{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:0 0 12px}
#es-account .faces .face{padding:0}
#es-account .faces .on{border-color:#f0cd8a;box-shadow:0 0 0 2px #f0cd8a}
#es-account .card{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:0 0 12px;padding:12px;border:1px solid #3a4a78;border-radius:12px;background:#0a1226}
#es-account .card div{flex:1;min-width:0;font-size:13px;line-height:1.7;color:#a9b8d6}
#es-account .card b{display:block;font-size:18px;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#es-account .card button{flex:none;height:44px;padding:0 12px;font-size:14px;color:#ffe7a8}
#es-account .card .uid{flex:1 0 100%;height:34px;margin:-2px 0 -6px;background:none;font-size:13px;font-weight:normal;color:#8fe6ff}
#es-account .who{font-size:16px;color:#fff;text-align:center;word-break:break-all}`;

const EMAIL = '<input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="邮箱" maxlength="254" required>';
const PASS = (label, auto) => `<input name="password" type="password" autocomplete="${auto}" placeholder="${label}" maxlength="128" required>`;
const CODE = '<div class="row"><input name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="6 位验证码" maxlength="6" required><button type="button" data-do="code">发送验证码</button></div>';
const FACE = (id) => { const f = HUD_ELEMENT_FRAME[id] ?? 7; return `background-position:${(f % 3) * 50}% ${Math.floor(f / 3) * 50}%`; };
const FACES = `<div class="faces">${AVATARS.map((id) => `<button type="button" class="face" data-face="${id}" aria-label="头像 ${id}" style="${FACE(id)}"></button>`).join('')}</div>`;
const NICK = `<div class="row"><input name="nick" autocomplete="off" placeholder="昵称（2～${NAME_MAX} 个字）" maxlength="40"><button type="button" data-do="dice">换一个</button></div>`;
const LINK = (to, label) => `<button type="button" data-go="${to}">${label}</button>`;
const NOTE = '<p>账号里和这台设备上都有进度时，留打得多的那份；分不出来会让你选。</p>';
const NEW = '<p>注册后，这台设备上的进度会存到账号里，以后边玩边自动存。</p>';

export const TOPUP_NOTE = `1 元 = ${CORES.perYuan} 晶核`;

const VIEWS = {
  login: { title: '登录', how: 'login', go: '登录', body: NOTE + EMAIL + PASS('密码', 'current-password'), links: LINK('login-code', '验证码登录') + LINK('reset', '忘记密码') + LINK('register', '注册账号') },
  'login-code': { title: '验证码登录', how: 'login-code', purpose: 'login', go: '登录', body: NOTE + EMAIL + CODE, links: LINK('login', '密码登录') + LINK('register', '注册账号') },
  register: { title: '注册账号', how: 'register', purpose: 'register', go: '注册并登录', body: NEW + `<div class="nick" hidden>${FACES}${NICK}</div>` + EMAIL + CODE + PASS('设置密码（至少 8 位）', 'new-password'), links: LINK('login', '已有账号，去登录') },
  reset: { title: '重设密码', how: 'reset', purpose: 'reset', go: '重设密码并登录', body: NOTE + EMAIL + CODE + PASS('新密码（至少 8 位）', 'new-password'), links: LINK('login', '返回登录') },
  hint: { title: '进度还没有备份', go: '注册 / 登录', body: '<p>没登录时，进度只存在这台手机上，卸载游戏或换手机就会丢。注册一个账号就能存到云端。</p>', close: '先玩再说' },
  choice: { title: '留哪份进度？', go: '就留这份', body: '<p>两份各有多少，选一份接着玩，另一份会被换掉。</p><button type="button" class="pick" data-pick="local"></button><button type="button" class="pick" data-pick="cloud"></button>', close: '先不登录' },
  profile: { title: '昵称和头像', go: '保存', body: FACES + NICK + '<p class="free"></p>', links: '<span></span>' },
  me: { title: '账号', go: '立即同步', body: `<div class="card" hidden><span class="face"></span><div><b></b><span class="hero"></span></div><button type="button" data-go="profile">改资料</button><button type="button" class="uid" data-do="uid"></button></div><p class="who"></p><p class="state"></p><button type="button" class="pay" data-do="topup">充值<small>${TOPUP_NOTE}</small></button><p>退出登录后，这台设备会变成新存档；再登录就能接着玩。</p>`, links: LINK('out', '退出登录') },
};

const hhmm = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

const long = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} 小时 ${Math.floor((sec % 3600) / 60)} 分` : `${Math.floor(sec / 60)} 分钟`);

// 一份进度的介绍。设备名是别的设备传上来的，只当文字放
function describe(button, title, data, extra = []) {
  const p = progressOf(data);
  const rows = [`通关 ${p.cleared} 关 · 研修共 ${p.study} 级 · 招募角色 ${p.chars} 个`, `${p.played === null ? '' : `玩了 ${long(p.played)} · `}金币 ${Math.round(data.gold || 0)}`, ...(p.at ? [`上次打：${hhmm(p.at)}`] : []), ...extra];
  button.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), ...rows.flatMap((x, i) => (i ? [document.createElement('br'), x] : [x])));
}

let root = null, view = '', busy = false, picked = '';
let face = 'light', nick = '';   // 正在挑的头像、正在填的昵称：出错、切换页面都留着
let email = '', codeUntil = 0; // 切换页面、关掉再开都记着填过的邮箱和倒计时

const $ = (q) => root.querySelector(q);

function say(text, bad = false) {
  if (!root) return;
  const m = $('.msg');
  m.textContent = text;
  m.className = bad ? 'msg bad' : 'msg';
}

// 打字时移到上面，平时在正中间；换位置时滑过去
let typingOff = 0;
function typing(on) {
  clearTimeout(typingOff);
  if (!root || root.classList.contains('typing') === on) return;
  const form = $('form'), y = form.getBoundingClientRect().top;
  root.classList.toggle('typing', on);
  if (form.animate) form.animate([{ transform: `translateY(${y - form.getBoundingClientRect().top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
}

function show(name) {
  view = name;
  clearTimeout(typingOff);
  root.classList.remove('typing');
  const v = VIEWS[name];
  root.innerHTML = `<form novalidate><h2>${v.title}</h2>${v.body}<div class="msg"></div><button class="main">${v.go}</button><div class="links">${v.links || ''}${LINK('close', name === 'choice' && Cloud.asking.synced ? '以后再选' : v.close || '关闭')}</div></form>`;
  if ($('[name=email]')) $('[name=email]').value = email;
  tick();
  if (name === 'choice') {
    const c = Cloud.asking.cloud;
    picked = '';
    if (Cloud.asking.synced) $('p').textContent = '另一台设备也玩过。两份各有多少，选一份接着玩，另一份会被换掉。';
    $('.main').disabled = true;
    describe($('[data-pick=local]'), '这台设备上的', Save.data);
    describe($('[data-pick=cloud]'), '账号里的', c.data, [`存上去：${hhmm(c.updated_at * 1000)}${c.device ? `，${c.device}` : ''}`]);
  }
  if (name === 'login' && Cloud.expired) say('登录已失效，请重新登录。这台设备上的进度还在', true);
  if ($('[name=nick]')) fillNick(name);
  AccountPanel.refresh();
}

function pickFace(id) {
  face = id;
  for (const b of root.querySelectorAll('[data-face]')) b.classList.toggle('on', b.dataset.face === id);
}

// 昵称那几样：注册页先问服务器支不支持，不支持就不出现；改资料页填现在的
async function fillNick(name) {
  const p = Profile.info;
  if (name === 'profile') {
    if (!p) { show('me'); return; }
    face = p.avatar;
    nick = p.name || nick || randomName();
    const spent = !!p.name && p.free < 1;
    $('h2').textContent = p.name ? '昵称和头像' : '起个名字吧';
    if (!p.name) $('[data-go=close]').textContent = '以后再说';
    $('.free').textContent = !p.name ? '别人看到的是昵称和 UID，看不到邮箱。以后还能免费改一次。' : spent ? '免费改名已经用过了，头像随时能换。' : `还能免费改名 ${p.free} 次，头像随时能换。`;
    for (const q of ['[name=nick]', '[data-do=dice]']) $(q).disabled = spent;
  } else if (!nick) nick = randomName();
  $('[name=nick]').value = nick;
  pickFace(face);
  if (name !== 'register') return;
  const form = $('form'), ok = await Profile.probe();
  if (root && $('form') === form) $('.nick').hidden = !ok;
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
    const again = Cloud.asking && Cloud.asking.synced, out = await wait('请稍等…', () => Cloud.choose(picked));
    if (again && out && out.ok) leave(out.kept === 'cloud' ? '' : Cloud.problem ? `进度还没存上去，会自动再试\n${Cloud.problem}` : '留的是这台设备上的进度'); else entered(out);
    return;
  }
  if (view === 'me') {
    const out = await wait('正在同步…', () => Cloud.now());
    if (out && out.error === 'choose') { if (root) show('choice'); else Cloud.dropChoice(); } else if (out && out.ok) leave(out.kept === 'cloud' ? '' : '进度已同步');
    return;
  }
  if (view === 'profile') {
    const first = !Profile.info?.name, spent = $('[name=nick]').disabled;
    const out = await wait('正在保存…', () => Profile.save({ name: spent ? undefined : nick, avatar: face }));
    if (root && view === 'profile' && spent) $('[data-do=dice]').disabled = true;
    if (out && out.ok) { nick = ''; if (first) leave(hello()); else if (root) show('me'); }
    return;
  }
  const v = VIEWS[view];
  if (badEmail()) return;
  const fields = { email: field('email') };
  if (view === 'register' && !$('.nick').hidden) {
    const bad = nameProblem(nick);
    if (bad) { say(bad, true); return; }
    Object.assign(fields, { name: nick.trim(), avatar: face });
  }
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
  if (out && out.error === 'choose') { if (root) show('choice'); else Cloud.dropChoice(); } else entered(out);
}

// 办成了：收起面板，让主界面说一声
function leave(text) {
  AccountPanel.close();
  if (text && AccountPanel.onNote) AccountPanel.onNote(text);
}

const hello = () => { const p = Profile.info; return p && p.name ? `你好，${p.name}\nUID ${p.uid}` : ''; };

// 登录成了：进度在登录时已经比过、存好了，不用玩家再点什么（换成账号里的那句由 systems/cloud.js 留话）
async function entered(out) {
  if (!out || !out.ok) return;
  const made = view === 'register';
  if (made && Profile.supported) { // 刚注册：取到公开编号再收起来
    const form = $('form');
    await wait('正在取资料…', async () => { await Profile.load(); return { ok: true }; });
    if (!root || $('form') !== form) return; // 等的时候玩家把面板关了
    if (hello() && !Cloud.problem) { nick = ''; leave(hello()); return; }
  }
  if (out.kept === 'cloud') leave('');
  else if (Cloud.problem) leave(`已登录，进度还没存上去，会自动再试\n${Cloud.problem}`);
  else leave(out.kept === 'local' ? '已登录，留的是这台设备上的进度' : '已登录，进度已存到账号里');
  if (Profile.supported !== false) AccountPanel.look(); // 老账号还没名字：请他起一个
}

// 充值网页要在手机浏览器里打开，游戏的 WebView 拉不起支付宝和微信：安卓包里直接跳，外壳（MainActivity）拦下来交给浏览器；
// 网页版开新标签页，要在点的那一下先开好，等拿到地址再开会被浏览器拦
let opening = false;
async function openTopup() {
  if (opening) return null;
  opening = true;
  const tab = location.hostname === 'appassets.local' ? null : window.open('', '_blank');
  let out = null;
  try { out = await Cloud.topupUrl(); } finally {
    opening = false;
    if (tab && !(out && out.ok)) tab.close();
  }
  if (!out.ok) return out;
  if (tab) { tab.opener = null; tab.location.replace(out.url); } else location.href = out.url;
  return out;
}

const OPENED = '正在用浏览器打开充值页面';

async function topup() {
  const out = await wait('正在打开…', openTopup);
  if (out && out.ok) leave(OPENED);
}

// 复制公开编号。老系统不给用剪贴板：说一声让玩家自己记
async function copyUid() {
  const id = Profile.info?.uid;
  if (!id) return;
  let ok = false;
  try { await navigator.clipboard.writeText(id); ok = true; } catch (e) {
    const t = Object.assign(document.createElement('textarea'), { value: id });
    root.append(t); t.select();
    try { ok = document.execCommand('copy'); } catch (e2) { /* 说没复制上 */ }
    t.remove();
  }
  say(ok ? 'UID 已复制' : `没复制上，UID 是 ${id}`, !ok);
}

async function signOut() {
  const out = await wait('正在保存并退出…', () => Cloud.signOut());
  if (out && out.ok && root) show('login');
}

export const AccountPanel = {
  onNote: null, // main.js 填：在主界面说一句话

  get isOpen() { return !!root; },

  // 到了主界面：第一次来还没登录 → 提醒一次
  arrive() {
    if (root) return;
    if (Cloud.wantHint) { Cloud.hinted(); this.open('hint'); return; }
    if (Cloud.signedIn && Profile.supported !== false && (!this.looked || Profile.wantName)) this.look();
  },

  // 这次打开游戏第一次到主界面：取一次资料；老账号还没名字就请他起一个，能先关掉
  async look() {
    this.looked = true;
    await Profile.load();
    if (root || !Profile.wantName || !Cloud.atHome()) return;
    Profile.asked();
    this.open('profile');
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
    root.addEventListener('input', (e) => { if (e.target.name === 'email') email = e.target.value.trim(); if (e.target.name === 'nick') nick = e.target.value; });
    if (matchMedia('(pointer: coarse)').matches) { // 有屏幕键盘的才移
      root.addEventListener('focusin', (e) => { if (e.target.tagName === 'INPUT') typing(true); });
      // 等一下再回中间：点按钮会先让输入框失去焦点，马上移走就点空了
      root.addEventListener('focusout', () => { clearTimeout(typingOff); typingOff = setTimeout(() => { if (root && !(document.activeElement && document.activeElement.tagName === 'INPUT')) typing(false); }, 300); });
    }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.do === 'code') sendCode();
      else if (b.dataset.do === 'topup') topup();
      else if (b.dataset.do === 'dice') { nick = randomName(nick); $('[name=nick]').value = nick; say(''); }
      else if (b.dataset.do === 'uid') copyUid();
      else if (b.dataset.face) pickFace(b.dataset.face);
      else if (b.dataset.pick) {
        picked = b.dataset.pick;
        for (const x of root.querySelectorAll('.pick')) x.classList.toggle('on', x === b);
        $('.main').disabled = false;
      }
      else if (b.dataset.go === 'close') this.close();
      else if (b.dataset.go === 'out') signOut();
      else if (b.dataset.go) show(b.dataset.go);
    });
    document.body.appendChild(root);
    this.timer = setInterval(tick, 500);
    if (!email) email = Cloud.email;
    show(first || (Cloud.signedIn ? 'me' : 'login'));
    if (!first && Cloud.signedIn) Profile.load().then(() => this.refresh());
  },

  // 商城的充值按钮：没登录先登录。返回要说的话
  async topup() {
    if (!Cloud.signedIn) {
      this.open('login');
      if (!Cloud.expired) say('登录后才能充值');
      return '';
    }
    const out = await openTopup();
    if (out && !out.ok && !Cloud.signedIn) { this.open('login'); return ''; }
    return !out ? '' : out.ok ? OPENED : out.message || '打不开充值页面，请稍后再试';
  },

  close() {
    if (!root) return;
    if (view === 'choice' && !busy) Cloud.dropChoice();
    clearInterval(this.timer);
    clearTimeout(typingOff);
    root.remove();
    root = null;
    view = '';
  },

  // 登录状态或同步结果变了
  refresh() {
    if (!root || view !== 'me') return;
    if (!Cloud.signedIn) { show('login'); return; }
    $('.who').textContent = Cloud.email;
    const p = Profile.on ? Profile.info : null;
    $('.card').hidden = !p;
    if (p) {
      $('.card .face').style.cssText = FACE(p.avatar);
      $('.card b').textContent = p.name || '还没起名字';
      $('.card .hero').textContent = `角色：${CHARACTERS[equippedChar(Save)].name}`;
      $('.card .uid').textContent = `UID ${p.uid}　复制`;
    }
    $('.state').textContent = Cloud.problem ? `还没同步：${Cloud.problem}` : Cloud.syncedAt ? `上次同步：${hhmm(Cloud.syncedAt)}。玩的时候每 5 分钟存一次，退出时也存；卸载之前先点一下「立即同步」` : '还没同步';
  },
};
