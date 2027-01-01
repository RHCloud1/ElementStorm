// 账号的昵称、头像和公开 UID（ES-PROFILE-01，T-157 / T-158）。和服务端的约定在 docs/account-profile.md。
// 资料在服务端，不进存档：换存档、换设备都不会把名字变回去。本机只留上次成功的一份，断网时显示用。
/**
 * @module M08
 * @feature ES-PROFILE-01
 * @owner Claude（设计 Codex 大纲第 12 章）
 * @status REVIEW
 * @contract 服务器还没有这个接口（404）时整套界面不出现，别的照旧；游客和断网不影响玩；改名次数以服务端为准，没收到回复就用同一个编号重发，不会多扣；
 *           本机留的那份只给同一个账号用；名字的规矩两边一样，服务端说了算
 * @depends M08/Cloud.call, core/rng.js fxRand, docs/account-profile.md
 * @verify tools/test/check-profile.mjs
 * @evidence docs/account-profile.md
 * @completed pending
 */
import { Cloud } from './cloud.js';
import { fxRand } from '../core/rng.js';

const KEY = 'es.profile'; // { uid 账号, profile, pending 没收到回复的那次, asked 提醒过起名 }
const PATH = '/v1/profile';
export const AVATARS = ['light', 'void', 'fire', 'water', 'ice', 'thunder', 'wind', 'earth', 'poison'];
export const NAME_MIN = 2;
export const NAME_MAX = 12;

const FAKE = ['官方', '客服', '管理员', '系统消息', '元素风暴', 'admin', 'official', 'elementstorm'];
const FIRST = ['追风的', '听雨的', '踏雪的', '逐光的', '守夜的', '点火的', '引雷的', '寻路的', '沉睡的', '赶路的', '爱笑的', '迷路的'];
const LAST = ['旅人', '法师', '学徒', '星尘', '潮汐', '火种', '山雀', '雨滴', '流萤', '石头', '小雷云', '守塔人'];

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 空间不够：不影响玩 */ } };
const pickOf = (list) => list[Math.floor(fxRand() * list.length)];

export const cleanName = (s) => String(s || '').normalize('NFC').trim();

// 名字哪里不合规矩；空 = 可以
export function nameProblem(raw) {
  const s = cleanName(raw), n = [...s].length;
  if (n < NAME_MIN) return `昵称至少 ${NAME_MIN} 个字`;
  if (n > NAME_MAX) return `昵称最多 ${NAME_MAX} 个字`;
  if (!/^[\p{L}\p{N} _\-·.]+$/u.test(s)) return '昵称只能用文字、数字、空格和 _ - · .';
  if (/ {2}/.test(s)) return '昵称里不能连着两个空格';
  const bare = s.replace(/[ _\-·.]/g, '').toLowerCase();
  if (!bare) return '昵称里要有文字或数字';
  return bare === 'gm' || FAKE.some((w) => bare.includes(w)) ? '这个昵称容易被当成官方，换一个吧' : '';
}

export function randomName(not = '') {
  let s = '';
  for (let i = 0; i < 6 && (!s || s === not); i++) s = pickOf(FIRST) + pickOf(LAST);
  return s;
}

const good = (p) => !!p && typeof p.uid === 'string' && /^\d{6,12}$/.test(p.uid);

export const Profile = {
  supported: null, // 服务器有没有这个接口：null 还不知道
  onChange: null,

  // 现在这个账号的资料；没登录、还没拿到 = null
  get info() {
    const s = read();
    return Cloud.signedIn && s.uid === Cloud.st.uid && good(s.profile) ? s.profile : null;
  },

  get on() { return this.supported !== false && !!this.info; },

  mine() {
    const s = read();
    return s.uid === Cloud.st.uid ? s : { uid: Cloud.st.uid };
  },

  keep(uid, profile) {
    if (!good(profile) || uid !== Cloud.st.uid) return false; // 等回复的时候换了账号：这份不是他的
    this.supported = true;
    write({ ...this.mine(), profile: { uid: profile.uid, name: typeof profile.name === 'string' && profile.name ? profile.name : null, avatar: AVATARS.includes(profile.avatar) ? profile.avatar : 'light', free: Math.max(0, +profile.free_renames || 0) } });
    if (this.onChange) this.onChange();
    return true;
  },

  note(out) {
    if (out.error === 'http_404' || out.error === 'http_405') this.supported = false;
    else if (out.error === 'signed_out') this.supported = true;
    return out;
  },

  // 注册之前问一声服务器支不支持
  async probe() {
    if (this.supported === null && Cloud.enabled) this.note(await Cloud.call('GET', PATH, undefined, null));
    return this.supported === true;
  },

  async load() {
    if (!Cloud.signedIn || this.supported === false) return null;
    const uid = Cloud.st.uid;
    if (this.mine().pending) await this.send(); // 上次没收到回复：同一个编号再问一次
    const out = this.note(await Cloud.call('GET', PATH));
    if (out.ok) this.keep(uid, out.profile);
    return this.info;
  },

  // 改昵称 / 头像。没收到回复的留着，下次用同一个编号重发
  async save({ name, avatar }) {
    const now = this.info, want = {};
    if (name !== undefined && cleanName(name) !== (now && now.name)) want.name = cleanName(name);
    if (avatar !== undefined && avatar !== (now && now.avatar)) want.avatar = avatar;
    if (!Object.keys(want).length) return { ok: true };
    const bad = want.name !== undefined && nameProblem(want.name);
    if (bad) return { ok: false, error: 'bad_name', message: bad };
    const old = this.mine().pending, same = old && old.name === want.name && old.avatar === want.avatar;
    write({ ...this.mine(), pending: same ? old : { op: `${Date.now().toString(36)}${Math.floor(fxRand() * 1e9).toString(36)}`, ...want } });
    return this.send();
  },

  async send() {
    const uid = Cloud.st.uid, body = this.mine().pending, out = this.note(await Cloud.call('PUT', PATH, body));
    if (uid !== Cloud.st.uid) return { ok: false, error: 'switched', message: '账号换了，请重新改' };
    if (out.ok || /^(bad_name|rename_used)$/.test(out.error)) { const s = this.mine(); delete s.pending; write(s); } // 有了准话才丢掉编号
    if (out.ok) this.keep(uid, out.profile);
    return out;
  },

  // 老账号还没有名字：到主界面问一次，关掉就不再自己弹
  get wantName() { return this.on && !this.info.name && !this.mine().asked; },
  asked() { write({ ...this.mine(), asked: 1 }); },
};
