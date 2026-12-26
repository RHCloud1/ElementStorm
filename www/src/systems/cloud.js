/**
 * 账号和云存档（ES-CLOUD-01）。不登录也能玩，只是存在本机。
 * 负责人 2026-12-27：「核心数据都应该在服务端 目前为了减轻服务器压力 可以适当降低同步频率 比如五分钟一次这样 然后如果退游戏也自动同步一次」
 *   同步   打开游戏第一次到主界面、玩的时候每 5 分钟、切回来、切到后台（退出）时各传一次；账号面板里可以「立即同步」。
 *          没变化也传：这样才知道别的设备玩没玩过、有没有新买的晶核（服务器在回复的 granted 里给）
 *   别的设备玩过   本机没有没传的 → 换成云端的；有 → 两份比一比留多的，一样多留本机的，分不出让玩家选。
 *          只在主界面停着时才换、才问；正在打一局或在别的页面就先放着，回主界面再说
 *   登录   账号是空的（刚注册）→ 把本机的传上去。账号里有进度 → 两份比一比，留多的；分不出来才让玩家选（负责人：「哪个存档数据多内容多 游玩时间长
 *          综合评估 留哪个 实在无法判断再让用户判断」），规则见 compareSaves。卸载重装、新手机走的也是这条：账号里的多，直接换上
 *          登录失效后重新登录同一个账号 → 按「同步」算；换了另一个账号 → 本机是上一个账号的，不参加比较
 *   退出登录   先传完再退，传不上去就不让退，免得丢进度；退完本机是新档
 *   断网 / 登录失效   照常玩、照常存本机，连上或重新登录后再传
 * 画质、音效这类跟着设备走的设置不上传，也不会被云端的盖掉。
 * @module M08
 * @feature ES-CLOUD-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 别的设备传过时不能直接盖掉，按 compareSaves 留多的；分不出哪份多时必须玩家自己选，登录时没选就不算登录；没拿到账号里的进度就不算登录；网络出错不影响游戏、不丢本机存档；一局打到一半不换存档、不弹窗；买的晶核一个单号只加一次；一个账号的进度不会传进另一个账号；CLOUD_URL 为空时什么都不做
 * @depends config/cloud.js, systems/save.js
 * @verify tools/test/check-cloud.mjs
 * @evidence pending
 * @completed pending
 */
import { CLOUD_URL } from '../config/cloud.js';
import { Save, SAVE_VERSION } from './save.js';

const KEY = 'es.cloud';
const LOCAL_BACKUP = 'es.save.local'; // 被换掉的本机进度留一份
const HINT = 'es.cloud.hint'; // 「没登录进度会丢」提醒过了。单独存，不跟着存档换
const DEVICE_KEYS = ['settings', 'sfx', 'perfHud'];
const EVERY = 300000;    // 玩的时候多久传一次
const PAY_EVERY = 30000; // 开过充值网页以后的一刻钟里勤一点，付完很快就能看到
const PAY_WATCH = 900000;
const GAP = 10000;       // 切回来、回主界面触发的，至少隔这么久
const TICK = 15000;
const TIMEOUT = 15000;
const KEEPALIVE_MAX = 60000; // 退出时用的 keepalive 请求体最多 64 KB

const readJson = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 空间不够：不影响玩 */ } };
const drop = (key) => { try { localStorage.removeItem(key); } catch (e) { /* 忽略 */ } };

// 内容指纹：只用来判断「和上次同步时比变了没有」
function sumOf(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

const total = (o) => Object.values(o || {}).reduce((a, v) => a + (+v || 0), 0);

// 一份存档有多少内容。前三样只增不减，用来比多少（金币、材料会花掉，不能拿来比）；at 只给玩家看
export function progressOf(data) {
  const runs = Array.isArray(data.runStats) ? data.runStats : [];
  return {
    cleared: Object.values(data.best || {}).filter((b) => b && b.cleared).length,
    study: total(data.study) + total(data.studyBreak),
    chars: (data.characters || []).length,
    played: Number.isFinite(data.played) ? data.played : null, // 旧存档没记
    at: Math.max(0, ...runs.map((x) => x.id || 0), (data.run && data.run.savedAt) || 0),
  };
}

// 比通关了几关、养成（研修 + 突破 + 招募的角色）、玩了多久：1 = a 样样不少于 b，-1 = b 样样不少于 a，0 = 全一样，null = 有多有少，分不出。
// 有一份没记玩了多久就不比这一样。不打分：说不清为什么留这份，也难测
export function compareSaves(a, b) {
  const x = progressOf(a), y = progressOf(b), d = [x.cleared - y.cleared, x.study + x.chars - y.study - y.chars];
  if (x.played !== null && y.played !== null) d.push(x.played - y.played);
  const more = d.some((v) => v > 0), less = d.some((v) => v < 0);
  return more && less ? null : more ? 1 : less ? -1 : 0;
}

function deviceName() {
  const m = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?[;)]/.exec(navigator.userAgent);
  return (m ? m[1] : /iPhone|iPad/.exec(navigator.userAgent)?.[0] || '网页').slice(0, 60);
}

// 要上传的内容：去掉跟着设备走的设置
function payload() {
  const data = { ...Save.data };
  for (const k of DEVICE_KEYS) delete data[k];
  return data;
}

class CloudStore {
  constructor() {
    this.enabled = !!CLOUD_URL;
    // { token, uid, email, rev 云端第几版, sum 上次同步的内容, at 什么时候 }；登录失效后 token 没了，其余留着
    this.st = (this.enabled && readJson(KEY)) || {};
    this.problem = '';  // 最近一次同步的问题（给账号面板显示），空 = 正常
    this.asking = null; // 分不出留哪份，等玩家选：{ token, user, cloud, synced }。synced = 已经登录着、同步时碰上的；没有就是还不算登录
    this.queue = Promise.resolve();
    this.triedAt = 0;
    this.onChange = null;  // 登录状态 / 同步结果变了（刷新界面）
    this.onReplace = null; // (swap, 提示文字)：main.js 先收掉正在跑的页面，调 swap() 换存档，再回主界面
    this.onGranted = null; // (n)：充值到账给了 n 枚晶核
    this.onAsk = null;     // 同步时分不出留哪份：main.js 打开「留哪份进度」
    this.payUntil = 0;     // 开过充值网页：到这个时候之前勤一点查
    this.opened = false;   // 这次打开游戏以后到过主界面了
    this.later = false;    // 别的设备玩过，但那时不方便换：回主界面再说
    this.putOff = false;   // 玩家关掉了「留哪份进度」：这次打开游戏不再自己弹
    this.waiting = false;  // 自己触发的那次还在排队
    this.inRun = () => false; // main.js 填：正在打一局吗（打到一半不换存档）
    this.atHome = () => true; // main.js 填：停在主界面、没开着弹窗
  }

  get signedIn() { return !!this.st.token; }

  get expired() { return !this.st.token && !!this.st.uid; }

  get email() { return this.st.email || ''; }

  get syncedAt() { return this.st.at || 0; }

  get dirty() { return sumOf(JSON.stringify(payload())) !== this.st.sum; }

  // 第一次到主界面还没登录：提醒一次
  get wantHint() { return this.enabled && !this.st.uid && !readJson(HINT); }

  hinted() { write(HINT, 1); }

  keep() {
    write(KEY, this.st);
    if (this.onChange) this.onChange();
  }

  async call(method, path, data, token = this.st.token, keepalive = false) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT);
    try {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const body = data === undefined ? undefined : JSON.stringify(data);
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const send = (more) => fetch(CLOUD_URL + path, { method, headers, body, signal: abort.signal, ...more });
      let res;
      if (keepalive && new Blob([body]).size < KEEPALIVE_MAX) { // 应用被划掉也发得出去；老内核不支持就照平常发
        try { res = await send({ keepalive: true }); } catch (e) { if (abort.signal.aborted) throw e; }
      }
      if (!res) res = await send();
      const out = await res.json();
      if (res.status === 401 && token && this.st.token === token) {
        this.st.token = null;
        this.keep();
      }
      return out;
    } catch (e) {
      return { ok: false, error: 'offline', message: '连不上服务器，请检查网络后再试' };
    } finally {
      clearTimeout(timer);
    }
  }

  // 同一时间只跑一件：上传、核对、登录、退出排队来
  run(job) {
    const next = this.queue.then(job, job);
    this.queue = next.catch((e) => console.warn('[cloud]', e));
    return next;
  }

  // ---- 同步 ----

  synced(rev, sum) {
    this.st.rev = rev;
    this.st.sum = sum;
    this.st.at = Date.now();
    this.problem = '';
    this.later = false;
    this.keep();
  }

  fail(out) {
    this.problem = out.message || '同步失败，请稍后再试';
    if (this.onChange) this.onChange();
    return out;
  }

  // 换掉本机存档（null = 新档）。after 在换完之后、主界面画出来之前跑：主界面一打开就会改存档，那些改动要算「还没传」
  replace(data, text, after = () => {}) {
    const swap = () => { Save.replace(data, DEVICE_KEYS); after(); };
    if (this.onReplace) this.onReplace(swap, text); else swap();
  }

  // 和云端对一次。how：'' = 玩家点的；auto = 自己触发的；leave = 切到后台；out = 退出登录
  async exchange(how = '', tries = 0) {
    const data = payload(), sum = sumOf(JSON.stringify(data));
    this.triedAt = Date.now();
    const out = await this.call('PUT', '/v1/save', { base_rev: this.st.rev || 0, data, device: deviceName() }, this.st.token, how === 'leave');
    if (out.ok) {
      this.synced(out.save.rev, sum);
      this.take(out.granted, sum);
      return out;
    }
    if (out.error !== 'conflict' || tries > 1) return this.fail(out.error === 'older_game' ? { ...out, message: '云端进度来自更新的版本，请先更新游戏' } : out);
    // 别的设备传过，或者服务器用旧备份恢复过
    const cloud = out.save, who = this.dirty ? compareSaves(Save.data, cloud.data) : -1;
    if (who === 0 || who === 1) { // 留本机的：从云端那一版接着传
      this.st.rev = cloud.rev;
      return this.exchange(how, tries + 1);
    }
    if (how === 'out') return who === null ? { ok: false, message: '另一台设备上有不一样的进度，先点「立即同步」选一份' } : { ok: true }; // 云端的更多，本机这份反正要清掉
    if (how === 'leave' || (how === 'auto' && !this.atHome()) || this.inRun()) { this.later = true; return { ok: false, error: 'later', message: '另一台设备玩过，回到主界面再同步' }; }
    if (who === null) return this.ask(cloud, how);
    write(LOCAL_BACKUP, Save.data);
    this.replace(cloud.data, '已换成另一台设备上的进度', () => this.synced(cloud.rev, sumOf(JSON.stringify(payload()))));
    return { ok: true, kept: 'cloud' };
  }

  // 分不出留哪份：打开面板让玩家选。玩家点的由面板自己接着显示，自己触发的由 main.js 打开
  ask(cloud, how) {
    if (how === 'auto' && this.putOff) return this.fail({ ok: false, error: 'choose', message: '另一台设备上有不一样的进度，点「立即同步」选一份' });
    this.asking = { token: this.st.token, user: { id: this.st.uid, email: this.st.email }, cloud, synced: true };
    if (how === 'auto' && this.onAsk) this.onAsk();
    return { ok: false, error: 'choose', message: '' };
  }

  // 买的晶核：服务器说这份里还差哪几笔，照着加（记在存档的 topups 里，一个单号只加一次）
  take(granted, sum) {
    const same = sumOf(JSON.stringify(payload())) === sum;
    let n = 0;
    for (const [no, k] of Object.entries(granted || {})) n += Save.grantTopup(no, k);
    if (!n) return;
    if (same) { this.st.sum = sumOf(JSON.stringify(payload())); this.keep(); } // 云端那份也加了，两边还是一样的
    if (this.onGranted) this.onGranted(n);
  }

  // 账号面板的「立即同步」
  now() {
    this.putOff = false;
    return this.run(() => (this.signedIn ? this.exchange() : null));
  }

  // 自己触发的：定时、切回来、回主界面
  auto() {
    if (!this.signedIn || this.waiting || this.asking) return null;
    this.waiting = true;
    return this.run(async () => {
      this.waiting = false;
      return this.signedIn && !this.asking ? this.exchange('auto') : null;
    });
  }

  // 切到后台或退出：有没传的就传。没传到也不丢，本机还有，下次打开再传
  leave() {
    return this.run(() => (this.signedIn && this.dirty ? this.exchange('leave') : null));
  }

  get paying() { return Date.now() < this.payUntil; }

  // 每次到主界面调：这次打开游戏第一次来、有放着没处理的、刚充过值，才对一次
  arrive() {
    if (this.opened && !this.later && !(this.paying && Date.now() - this.triedAt >= GAP)) return null;
    this.opened = true;
    return this.auto();
  }

  // main.js 开机调一次
  start() {
    if (!this.enabled) return;
    // 挂在 window 上：正在打的那一局先记进存档（GameScene 挂在 document 上），再传
    window.addEventListener('visibilitychange', () => {
      if (document.hidden) this.leave();
      else if (this.opened && (this.later || Date.now() - this.triedAt >= GAP)) this.auto();
    });
    setInterval(() => { if (this.opened && !document.hidden && Date.now() - this.triedAt >= (this.paying ? PAY_EVERY : EVERY)) this.auto(); }, TICK);
  }

  // ---- 账号 ----

  sendCode(email, purpose) {
    return this.call('POST', '/v1/code', { email, purpose });
  }

  // how：login（邮箱 + 密码）、login-code（邮箱 + 验证码）、register / reset（邮箱 + 验证码 + 密码）
  signIn(how, fields) {
    return this.run(async () => {
      const out = await this.call('POST', `/v1/${how}`, { ...fields, device: deviceName() });
      if (!out.ok) return out;
      const { token, user } = out;
      const got = await this.call('GET', '/v1/save', undefined, token);
      if (!got.ok) return got; // 没拿到账号里的进度就不算登录：不然本机的会盖过去
      if (this.inRun()) return { ok: false, error: 'busy', message: '请回到主界面再登录' }; // 等回复的时候关掉面板去打了一局
      const cloud = got.save, before = this.st.uid;
      this.hinted();
      if (before === user.id) { // 登录失效后重新登录
        Object.assign(this.st, { token, email: user.email });
        this.problem = '';
        this.keep();
        const sent = await this.exchange(); // 没传上去也算登录成功，之后会再试；原因写在 problem 里
        return sent.error === 'choose' ? sent : { ok: true, kept: sent.kept };
      }
      if (cloud.rev && cloud.save_version > SAVE_VERSION) return { ok: false, error: 'older_game', message: '账号里的进度来自更新的版本，请先更新游戏再登录' };
      if (before) { // 登录失效后换了另一个账号：本机现在的进度是上一个账号的，不能算到这个账号头上
        write(LOCAL_BACKUP, Save.data);
        return this.enter(token, user, cloud, 'cloud');
      }
      const who = cloud.rev ? compareSaves(Save.data, cloud.data) : 1;
      if (who === null) {
        this.asking = { token, user, cloud };
        return { ok: false, error: 'choose', message: '' };
      }
      return this.enter(token, user, cloud, who > 0 ? 'local' : 'cloud');
    });
  }

  // 登录成立，留这一份：local 本机的（从云端那一版接着传）/ cloud 账号里的（账号是空的 = 新档）
  async enter(token, user, cloud, keep) {
    this.opened = true;
    this.putOff = false;
    this.st = { token, uid: user.id, email: user.email, rev: cloud.rev };
    this.problem = '';
    this.asking = null;
    if (keep === 'cloud' && cloud.rev) {
      write(LOCAL_BACKUP, Save.data);
      this.replace(cloud.data, '已换成账号里的进度', () => this.synced(cloud.rev, sumOf(JSON.stringify(payload()))));
      return { ok: true, kept: 'cloud' };
    }
    if (keep === 'cloud') this.replace(null, '');
    this.keep();
    const sent = await this.exchange(); // 没传上去也算登录成功，之后会再试；原因写在 problem 里
    return { ok: true, kept: sent.ok && cloud.rev && keep === 'local' ? 'local' : undefined };
  }

  // 玩家选了留哪份
  choose(keep) {
    return this.run(() => {
      const a = this.asking;
      if (!a) return { ok: false, message: '请重新登录' };
      if (this.inRun()) return { ok: false, message: '请回到主界面再登录' };
      return this.enter(a.token, a.user, a.cloud, keep);
    });
  }

  // 没选就关掉：登录时不算登录；同步时先各玩各的，两份都不动
  dropChoice() {
    const a = this.asking;
    if (!a) return;
    this.asking = null;
    if (a.synced) {
      this.putOff = true;
      this.fail({ message: '另一台设备上有不一样的进度，点「立即同步」选一份' });
      return;
    }
    this.run(() => this.call('POST', '/v1/logout', {}, a.token));
  }

  // 充值网页的地址，带一张一次性的登录票（10 分钟有效），打开不用再登录。每次现拿；没拿到就没有地址
  async topupUrl() {
    const out = await this.call('POST', '/v1/ticket', {});
    if (!out.ok) return out;
    this.payUntil = Date.now() + PAY_WATCH;
    return { ok: true, url: `${CLOUD_URL}/topup#${out.ticket}` };
  }

  signOut() {
    return this.run(async () => {
      if (this.dirty) {
        const out = await this.exchange('out');
        if (!out.ok && out.error !== 'older_game') return { ok: false, message: `进度还没传上去，先不能退出：${out.message}` };
      }
      await this.call('POST', '/v1/logout', {});
      write(LOCAL_BACKUP, Save.data);
      this.st = {};
      this.problem = '';
      drop(KEY);
      this.replace(null, '已退出登录');
      if (this.onChange) this.onChange();
      return { ok: true };
    });
  }
}

export const Cloud = new CloudStore();
