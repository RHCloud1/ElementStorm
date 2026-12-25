/**
 * 账号和云存档（ES-CLOUD-01，负责人 2026-12-25：「app端定期上传 然后服务端数据为基准」）。不登录也能玩，只是存在本机。
 *   上传   存档变了就每分钟传一次；切到后台、回到主界面时也传。base_rev = 这份进度是从云端第几版接着玩的
 *   核对   启动、登录、切回前台时先看云端：云端比本机记的版本新（别的设备玩过）→ 换成云端的；一局打到一半也直接回主界面，
 *          因为这一局的结果已经留不下来了。换掉之前的本机进度留一份在 es.save.local
 *   登录   账号里有进度 → 用账号的（没登录时玩的先收在 es.save.guest，退出登录后还给玩家）；账号是空的 → 把本机的传上去
 *   退出   先传完再退，传不上去就不让退，免得丢进度
 *   断网 / 登录失效   照常玩、照常存本机，连上或重新登录后再传
 * 画质、音效这类跟着设备走的设置不上传，也不会被云端的盖掉。
 * @module M08
 * @feature ES-CLOUD-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 服务端为准；网络出错不影响游戏、不丢本机存档；一个账号的进度不会传进另一个账号；CLOUD_URL 为空时什么都不做
 * @depends config/cloud.js, systems/save.js
 * @verify tools/test/check-cloud.mjs
 * @evidence pending
 * @completed pending
 */
import { CLOUD_URL } from '../config/cloud.js';
import { Save, SAVE_VERSION } from './save.js';

const KEY = 'es.cloud';
const LOCAL_BACKUP = 'es.save.local';
const GUEST = 'es.save.guest';
const DEVICE_KEYS = ['settings', 'sfx', 'perfHud'];
const EVERY = 60000;
const TIMEOUT = 15000;
const KEEPALIVE_MAX = 60000; // 浏览器对「页面关了也发完」的请求限 64 KB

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
    this.st = (this.enabled && readJson(KEY)) || {}; // { token, uid, email, rev, sum, at }；登录失效后 token 没了，其余留着
    this.problem = '';  // 最近一次同步的问题（给账号面板显示），空 = 正常
    this.queue = Promise.resolve();
    this.checkedAt = 0;
    this.onChange = null;  // 登录状态 / 同步结果变了（刷新界面）
    this.onReplace = null; // (swap, 提示文字)：main.js 先收掉正在跑的页面，调 swap() 换存档，再回主界面
    this.pushedAt = 0;
  }

  get signedIn() { return !!this.st.token; }

  get expired() { return !this.st.token && !!this.st.uid; }

  get email() { return this.st.email || ''; }

  get syncedAt() { return this.st.at || 0; }

  get dirty() { return sumOf(JSON.stringify(payload())) !== this.st.sum; }

  keep() {
    write(KEY, this.st);
    if (this.onChange) this.onChange();
  }

  async call(method, path, data, { keepalive = false } = {}) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT);
    try {
      const headers = {};
      const token = this.st.token;
      if (token) headers.Authorization = `Bearer ${token}`;
      const body = data === undefined ? undefined : JSON.stringify(data);
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(CLOUD_URL + path, { method, headers, body, keepalive: keepalive && (!body || body.length * 3 < KEEPALIVE_MAX), signal: abort.signal });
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
    this.keep();
  }

  fail(out) {
    this.problem = out.message || '同步失败，请稍后再试';
    if (this.onChange) this.onChange();
    return out;
  }

  newer() {
    return this.fail({ ok: false, error: 'older_game', message: '云端进度来自更新的版本，请先更新游戏' });
  }

  // 换掉本机存档（null = 新档）。after 在换完之后、主界面画出来之前跑：主界面一打开就会改存档，那些改动要算「还没传」
  replace(data, text, after = () => {}) {
    const swap = () => { Save.replace(data, DEVICE_KEYS); after(); };
    if (this.onReplace) this.onReplace(swap, text); else swap();
  }

  // 换成云端的。这台设备还没和账号同步过 = 本机是没登录时玩的，收好等退出登录时还回去
  adopt(save) {
    if (save.save_version > SAVE_VERSION) return this.newer();
    const text = this.st.rev ? '账号在别的设备上玩过，已换成最新进度' : '已换成账号里的进度';
    write(this.st.rev ? LOCAL_BACKUP : GUEST, Save.data);
    this.replace(save.data, text, () => this.synced(save.rev, sumOf(JSON.stringify(payload()))));
    return { ok: true, replaced: true };
  }

  async push(opts) {
    const data = payload();
    this.pushedAt = Date.now();
    const out = await this.call('PUT', '/v1/save', { base_rev: this.st.rev || 0, data, device: deviceName() }, opts);
    if (out.ok) {
      this.synced(out.save.rev, sumOf(JSON.stringify(data)));
      return out;
    }
    if (out.error === 'conflict') return this.adopt(out.save);
    if (out.error === 'older_game') return this.newer();
    return this.fail(out);
  }

  async pull() {
    const out = await this.call('GET', '/v1/save');
    if (!out.ok) return this.fail(out);
    this.checkedAt = Date.now();
    const rev = this.st.rev || 0;
    if (out.save.rev > rev) return this.adopt(out.save);
    // 云端版本反而更低 = 服务器用旧备份恢复过，本机这份更新，接着传上去补齐
    this.st.rev = out.save.rev;
    if (out.save.rev < rev || !out.save.rev || this.dirty) return this.push();
    this.problem = '';
    this.st.at = Date.now();
    this.keep();
    return out;
  }

  // 有变化就传
  upload(opts) {
    return this.run(() => (this.signedIn && this.dirty ? this.push(opts) : null));
  }

  // 回到主界面：一局刚打完，不用等到下一分钟
  nudge() {
    if (this.signedIn && Date.now() - this.pushedAt > 10000) this.upload();
  }

  // 先看云端再决定用谁的
  check() {
    return this.run(() => (this.signedIn ? this.pull() : null));
  }

  start() {
    if (!this.enabled) return;
    this.check();
    setInterval(() => this.upload(), EVERY);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.upload({ keepalive: true });
      else if (Date.now() - this.checkedAt > EVERY) this.check();
    });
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
      const same = this.st.uid === out.user.id;
      const stranger = !!this.st.uid && !same; // 本机现在的进度是另一个账号的：不能算到这个账号头上
      this.st = { ...(same ? this.st : {}), token: out.token, uid: out.user.id, email: out.user.email };
      if (stranger) {
        write(LOCAL_BACKUP, Save.data);
        this.replace(null, '');
      }
      this.keep();
      await this.pull(); // 没同步上也算登录成功，之后每分钟会再试；原因写在 problem 里
      return { ok: true };
    });
  }

  signOut() {
    return this.run(async () => {
      if (this.dirty) {
        const out = await this.push();
        if (!out.ok && out.error !== 'older_game') return { ok: false, message: `进度还没传上去，先不能退出：${out.message}` };
      }
      await this.call('POST', '/v1/logout', {});
      write(LOCAL_BACKUP, Save.data);
      this.st = {};
      this.problem = '';
      drop(KEY);
      const guest = readJson(GUEST);
      drop(GUEST);
      this.replace(guest, '已退出登录');
      if (this.onChange) this.onChange();
      return { ok: true };
    });
  }
}

export const Cloud = new CloudStore();
