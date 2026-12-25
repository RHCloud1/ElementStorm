/**
 * 账号和云存档（ES-CLOUD-01）。不登录也能玩，只是存在本机。
 * 负责人 2026-12-25 晚：「不强制登陆 但是第一次可以弹窗提醒一下 不注册数据会丢失 然后登陆之后优先使用本地数据 数据可以按日同步先 然后卸载重装之后拉取云端数据」
 *   平时   以本机为准，云端的不会自己换进来，更不会打断正在打的一局
 *   上传   每天一次：当天第一次到主界面时传；没传上去，隔 10 分钟以上再到主界面时再试。账号面板里可以「立即同步」
 *   登录   账号是空的 → 把本机的传上去；本机是新档（第 1 关没通关过，卸载重装就是这样）→ 用账号里的；两边都有进度 → 让玩家选
 *   撞上   别的设备传过（服务器回 conflict）→ 也让玩家选，只在主界面弹；选了「以后再选」当天不再自动弹。没选之前什么都不会被盖掉
 *   退出   先传完再退，传不上去就不让退，免得丢进度；没登录时玩的那份（es.save.guest）还给玩家
 *   断网 / 登录失效   照常玩、照常存本机，连上或重新登录后再传
 * 画质、音效这类跟着设备走的设置不上传，也不会被云端的盖掉。
 * @module M08
 * @feature ES-CLOUD-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 本机为准，两份都有进度时必须玩家自己选；网络出错不影响游戏、不丢本机存档；一局打到一半不换存档；一个账号的进度不会传进另一个账号；CLOUD_URL 为空时什么都不做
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
const HINT = 'es.cloud.hint'; // 「没登录进度会丢」提醒过了。单独存，不跟着存档换
const DEVICE_KEYS = ['settings', 'sfx', 'perfHud'];
const RETRY = 600000;
const TIMEOUT = 15000;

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

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

// 一份存档打到哪了（选用哪份时给玩家看）：通关过的最高一关、金币、最后一局是什么时候
export function progressOf(data) {
  const best = data.best || {}, runs = data.runStats || [];
  const stage = Math.max(0, ...Object.keys(best).filter((n) => +n && best[n] && best[n].cleared).map(Number));
  return { stage, gold: Math.round(data.gold || 0), at: Math.max(0, ...runs.map((x) => x.id || 0), (data.run && data.run.savedAt) || 0) };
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
    // { token, uid, email, rev 从云端第几版接着玩的, sum 上次同步的内容, sent 发出去还没收到回复的几次内容, at, day 哪天传过, later 哪天点过「以后再选」 }；登录失效后 token 没了，其余留着
    this.st = (this.enabled && readJson(KEY)) || {};
    this.problem = '';  // 最近一次同步的问题（给账号面板显示），空 = 正常
    this.choice = null; // 账号里的另一份进度，等玩家选用哪份
    this.queue = Promise.resolve();
    this.triedAt = 0;
    this.onChange = null;  // 登录状态 / 同步结果变了（刷新界面）
    this.onChoice = null;  // 要玩家选用哪份进度了
    this.onReplace = null; // (swap, 提示文字)：main.js 先收掉正在跑的页面，调 swap() 换存档，再回主界面
    this.inRun = () => false; // main.js 填：正在打一局吗（打到一半不换存档）
  }

  get signedIn() { return !!this.st.token; }

  get expired() { return !this.st.token && !!this.st.uid; }

  get email() { return this.st.email || ''; }

  get syncedAt() { return this.st.at || 0; }

  get dirty() { return sumOf(JSON.stringify(payload())) !== this.st.sum; }

  // 第一次到主界面还没登录：提醒一次
  get wantHint() { return this.enabled && !this.st.uid && !readJson(HINT); }

  hinted() { write(HINT, 1); }

  // 有两份进度等着选，而且今天没点过「以后再选」
  get wantChoice() { return !!this.choice && this.st.later !== today(); }

  keep() {
    write(KEY, this.st);
    if (this.onChange) this.onChange();
  }

  async call(method, path, data) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT);
    try {
      const headers = {};
      const token = this.st.token;
      if (token) headers.Authorization = `Bearer ${token}`;
      const body = data === undefined ? undefined : JSON.stringify(data);
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(CLOUD_URL + path, { method, headers, body, signal: abort.signal });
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
    this.st.day = today();
    delete this.st.later;
    delete this.st.sent;
    this.problem = '';
    this.choice = null;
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
    write(this.st.rev ? LOCAL_BACKUP : GUEST, Save.data);
    this.replace(save.data, '已换成账号里的进度', () => this.synced(save.rev, sumOf(JSON.stringify(payload()))));
    return { ok: true, replaced: true };
  }

  // 云端有一份不是从本机传上去的
  meet(save) {
    if (save.save_version > SAVE_VERSION) return this.newer();
    // 其实是这台传的，只是没等到回复：接着传就行，不用问
    if ((this.st.sent || []).includes(sumOf(JSON.stringify(save.data)))) {
      this.st.rev = save.rev;
      return this.push();
    }
    if (!progressOf(Save.data).stage && !this.inRun()) return this.adopt(save);
    this.choice = save;
    const out = this.fail({ ok: false, error: 'choose', message: '账号里有另一份进度，还没选用哪份' });
    if (this.onChoice) this.onChoice();
    return out;
  }

  async push() {
    const data = payload(), sum = sumOf(JSON.stringify(data));
    const base = this.st.rev || 0;
    this.st.sent = [...(this.st.sent || []), sum].slice(-5);
    write(KEY, this.st);
    const out = await this.call('PUT', '/v1/save', { base_rev: base, data, device: deviceName() });
    if (out.ok) {
      this.synced(out.save.rev, sum);
      return out;
    }
    if (out.error === 'conflict') return this.meet(out.save);
    if (out.error === 'older_game') return this.newer();
    return this.fail(out);
  }

  // 先看云端那份，再决定传不传
  async sync() {
    const out = await this.call('GET', '/v1/save');
    if (!out.ok) return this.fail(out);
    const rev = this.st.rev || 0;
    if (out.save.rev > rev) return this.meet(out.save);
    // 云端版本反而更低 = 服务器用旧备份恢复过，本机这份更新，接着传上去补齐
    this.st.rev = out.save.rev;
    if (out.save.rev < rev || !out.save.rev || this.dirty) return this.push();
    this.synced(out.save.rev, this.st.sum);
    return out;
  }

  // 账号面板的「立即同步」
  now() {
    return this.run(() => (this.signedIn ? this.sync() : null));
  }

  // 每次到主界面调：今天还没传过就传。内容没变也看一眼云端，别的设备玩过的话趁早让玩家选，免得在旧进度上接着打
  daily() {
    const day = today();
    if (!this.signedIn || this.st.day === day || this.st.later === day || Date.now() - this.triedAt < RETRY) return null;
    this.triedAt = Date.now();
    return this.run(() => (!this.signedIn ? null : this.dirty ? this.push() : this.sync()));
  }

  // ---- 两份进度选一份 ----

  // 用本机的：从云端那一版接着传，盖过去（服务器留着最近几份旧的）
  keepLocal() {
    return this.run(() => {
      if (!this.choice) return { ok: true };
      this.st.rev = this.choice.rev;
      this.choice = null;
      delete this.st.later;
      return this.push();
    });
  }

  // 用账号里的：重新拿一次最新的，弹窗放着的时候别的设备可能又传过
  keepCloud() {
    return this.run(async () => {
      if (!this.choice) return { ok: true };
      const out = await this.call('GET', '/v1/save');
      if (!out.ok) return this.fail(out);
      if (!out.save.rev) { this.st.rev = 0; return this.push(); } // 服务器那份没了
      return out.save.save_version > SAVE_VERSION ? this.newer() : this.adopt(out.save);
    });
  }

  chooseLater() {
    this.st.later = today();
    this.keep();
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
      const stranger = !same && !!this.st.uid && !!this.st.rev; // 本机现在的进度是另一个账号的：不能算到这个账号头上
      if (stranger && this.inRun()) return { ok: false, error: 'busy', message: '请回到主界面再登录' };
      this.st = { ...(same ? this.st : {}), token: out.token, uid: out.user.id, email: out.user.email };
      delete this.st.later;
      this.choice = null;
      this.hinted();
      if (stranger) {
        write(LOCAL_BACKUP, Save.data);
        this.replace(null, '');
      }
      this.keep();
      await this.sync(); // 没同步上也算登录成功，之后到主界面会再试；原因写在 problem 里
      return { ok: true };
    });
  }

  signOut() {
    return this.run(async () => {
      const mine = !this.st.rev; // 还没和这个账号同步过：本机这份不是账号的，退出后留着
      if (!mine && this.dirty) {
        const out = await this.push();
        if (out.error === 'choose') return out;
        if (!out.ok && out.error !== 'older_game') return { ok: false, message: `进度还没传上去，先不能退出：${out.message}` };
      }
      await this.call('POST', '/v1/logout', {});
      this.st = {};
      this.problem = '';
      this.choice = null;
      drop(KEY);
      if (!mine) {
        write(LOCAL_BACKUP, Save.data);
        const guest = readJson(GUEST);
        drop(GUEST);
        this.replace(guest, '已退出登录');
      }
      if (this.onChange) this.onChange();
      return { ok: true };
    });
  }
}

export const Cloud = new CloudStore();
