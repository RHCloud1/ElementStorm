// 暂停菜单（HUD 右上暂停按钮打开）。T-032 按 Codex docs/art/hud-v5 改版：
//   页签「本局技能」：起始 + 副技能格（主线四格 / 无尽两行八格，图标框和战斗栏同一套），点任一格在下方原位展开说明和本局贡献
//     （combat.ledger.summary() 里这个技能来源的有效伤害占比、击杀；没伤害写「尚未造成伤害」，不推算百分比）；被动一行，可点看说明，
//     放不下时翻页；容量说明（和选卡页同一份 capText）；主动技能教学重看。
//   页签「战斗设置」：音效、特效强度、震动、伤害数字（+ 测试版性能面板）。
//   底部固定：继续游戏 / 保存并退出（下次主菜单「继续」）/ 放弃本局（二次确认，按失败结算后回主菜单）。
//   所有按钮按下、松开在同一个按钮上才算（T-029 手势保护：移出、被系统取消都作废）。
/**
 * @module M07
 * @feature ES-PAUSE-02
 * @owner Claude（主要开发者，直接推 main；设计 Codex hud-v5）
 * @status REVIEW
 * @contract 只读本局状态；统计只用真实记账，不用示例值兜底；不改结算；暂停期间游戏逻辑（含冷却）不走
 * @depends SkillBar.fillSlot / drawStarter, upgrades.capStatus / capText, combat.ledger.summary, ledger.skillLabel, Settings, Sound
 * @verify tools/test/check-pause.mjs
 * @evidence pending
 * @completed pending
 */
import { REGALIA } from '../config/regalia.js';
import { GAME_WIDTH, GAME_HEIGHT, FONT, DEBUG_PANEL } from '../config/game.js';
import { Weekly } from '../systems/weekly.js';
import { Save } from '../systems/save.js';
import { Sound } from '../systems/sound.js';
import { Settings } from '../systems/settings.js';
import { HEX, CSS } from '../config/palette.js';
import { SkillBar } from './SkillBar.js';
import { skillLabel } from '../systems/ledger.js';
import { PASSIVES } from '../config/upgrades.js';
import { WARD, wardTier } from '../config/resonance.js';
import { RELICS } from '../config/relics.js';
import { SEALS } from '../config/seals.js';
import { GROW_MAX } from '../config/growth.js';
import { awakenDef } from '../config/mains.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { formatTime } from '../core/math.js';
import { nowNumber, howNumber, newAbility } from '../systems/skill-numbers.js';
import { num } from '../core/num.js';
import { Runes } from '../systems/runes.js';
import { Trials } from '../systems/trials.js';
import { RUNE, elOf, tierOf, lineText, valueOf } from '../config/runes.js';
import { touchPad } from './touch-pad.js';
import { wrapChars } from './CharacterSelectScene.js';
import { relicReport } from '../systems/relic-report.js';

const ADD = Phaser.BlendModes.ADD;
const X0 = 36;
const W = GAME_WIDTH - X0 * 2; // 648
const CONTENT_BOTTOM = 1030;   // 技能页内容不能低于这里（下面是固定按钮）
const GOLD = '#f2cf8f';
const elName = (k) => (ELEMENTS[k] || MAIN_ELEMENTS[k] || {}).name || '';

// 版式：主线一行四格；无尽（或旧档超过四个副技能）左边大的起始 + 两行四格
const LAYOUT = {
  stage: { h: 222, starter: { x: 120, y: 330, s: 104 }, slot: 88, slots: [[250, 330], [370, 330], [490, 330], [610, 330]], div: 392 },
  endless: { h: 316, starter: { x: 125, y: 380, s: 120 }, slot: 80, slots: [[258, 330], [368, 330], [478, 330], [588, 330], [258, 430], [368, 430], [478, 430], [588, 430]], div: 486 },
};

export class PauseScene extends Phaser.Scene {
  constructor() {
    super('Pause');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    const gs = (this.gs = this.scene.get('Game'));
    this.howLayer = null;
    this.tabObjs = { skills: [], settings: [] };
    this.dyn = [];          // 选中格变化时重画的对象
    this.selected = null;   // 测试读取：当前展开的键
    this.detail = null;     // 测试读取：展开内容（纯数据）
    this.passivePage = 0;
    this.confirmLayer = null; // 场景重开复用实例
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.95).setOrigin(0, 0).setInteractive();

    // 页头：地图 · 时间，「战斗暂停」
    this.add.image(cx, 100, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.6, 1.3).setAlpha(0.12);
    const where = gs && gs.stage ? (gs.stage.training ? '训练场' : gs.stage.quiz ? `试炼 · ${gs.stage.quiz}` : gs.stage.realm ? `秘境 · ${gs.stage.title}` : gs.stage.solo ? '无尽挑战' : gs.stage.daily ? Weekly.label(gs.stage.daily) : gs.stage.title || gs.stage.name) : '';
    this.add.text(cx, 50, `${where}  ·  ${gs && gs.run ? formatTime(gs.run.time) : ''}${gs && gs.player ? `  ·  生命 ${num(gs.player.hp)} / ${num(gs.player.stats.maxHp)}` : ''}`, { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#c9d4ee' }).setOrigin(0.5);
    this.add.text(cx, 108, '战斗暂停', { fontFamily: FONT, fontSize: '58px', fontStyle: 'bold', color: GOLD })
      .setOrigin(0.5).setPadding(20).setShadow(0, 0, '#d9a15a', 16, false, true);

    // 页签
    this.tabLabels = {};
    this.tabLine = this.add.rectangle(0, 238, W / 2 - 8, 3, 0xf2cf8f, 1).setOrigin(0, 0.5);
    this.add.rectangle(X0, 238, W, 1, 0x35415b, 1).setOrigin(0, 0.5);
    [['skills', '本局技能', X0 + W / 4], ['settings', '战斗设置', X0 + (W * 3) / 4]].forEach(([k, text, x]) => {
      const t = this.add.text(x, 204, text, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: CSS.uiDim, padding: { x: 40, y: 14 } }).setOrigin(0.5);
      this.tap(touchPad(t, 20, 10), () => this.showTab(k));
      this.tabLabels[k] = t;
    });

    this.buildSkills();
    this.buildSettings();
    this.buildButtons();
    this.showTab('skills');
  }

  // 按下、松开在同一个对象上才成交；移出 / 系统取消（wasCanceled）作废（T-029）
  tap(obj, fn, face = null) {
    if (!obj.input) obj.setInteractive({ useHandCursor: true });
    let armed = null;
    const f = face || null;
    obj.on('pointerdown', (p) => { armed = { id: p.id, at: p.downTime }; if (f) f.setScale(0.97); });
    obj.on('pointerout', (p) => { if (armed && armed.id === p.id) { armed = null; if (f) f.setScale(1); } });
    obj.on('pointerup', (p) => {
      const ok = !!armed && armed.id === p.id && armed.at === p.downTime && !p.wasCanceled;
      armed = null;
      if (f) f.setScale(1);
      if (ok) fn();
    });
    obj.tapNow = fn; // 测试脚本直接触发
    return obj;
  }

  // 收进某个页签（切页签时整体显示 / 隐藏，热区一起关）
  own(tab, ...objs) {
    this.tabObjs[tab].push(...objs);
    return objs[0];
  }

  showTab(tab) {
    this.tab = tab;
    for (const [k, list] of Object.entries(this.tabObjs)) {
      const on = k === tab;
      for (const o of list) {
        if (!o.scene) continue;
        o.setVisible(on);
        if (o.input) o.input.enabled = on;
      }
    }
    for (const [k, t] of Object.entries(this.tabLabels)) t.setColor(k === tab ? GOLD : CSS.uiDim);
    this.tabLine.setX(tab === 'skills' ? X0 : X0 + W / 2 + 8);
  }

  panel(g, x, y, w, h, fill = 0x0c1325, line = 0x35415b, alpha = 0.96) {
    g.fillStyle(fill, alpha).fillRoundedRect(x, y, w, h, 18);
    g.lineStyle(2, line, 1).strokeRoundedRect(x, y, w, h, 18);
  }

  // ---------------- 本局技能 ----------------
  buildSkills() {
    const gs = this.gs;
    if (!gs || !gs.weapons || !gs.upgrades) return;
    const w = gs.weapons;
    const st = gs.upgrades.capStatus();
    const main = w.mainInst; // 被融合用掉后留在场上的也算（ES-MAIN-01）
    const list = [...w.owned.entries()].filter(([, i]) => i !== main);
    const mode = st.endless || Math.max(list.length, st.slots[1]) > 4 ? 'endless' : 'stage';
    const L = (this.L = LAYOUT[mode]);
    this.mode = mode;
    const top = 262;
    const g = this.own('skills', this.add.graphics());
    this.panel(g, X0, top, W, L.h);
    const bar = (this.bar = new SkillBar(this));
    // 战斗栏已经生成过的融合框 / 角标换色纹理直接用（避免第一帧是原色）
    for (const [, inst] of list) {
      if (!inst.fusion) continue;
      const k = inst.fusion.key;
      if (this.textures.exists(`hud-frame-fusion@${k}`) && this.textures.exists(`hud-badge-fusion@${k}`)) bar.fusionTex[k] = { frame: `hud-frame-fusion@${k}`, badge: `hud-badge-fusion@${k}`, ready: true };
    }
    this.cells = []; // { key, x, y, s }
    if (main) {
      const box = this.own('skills', this.add.container(L.starter.x, L.starter.y));
      bar.drawStarter(box, main, L.starter.s);
      this.cell(box, 'starter', L.starter.x, L.starter.y, L.starter.s);
    }
    const emptyKind = st.blocked === 'elements' ? 'locked' : 'empty';
    L.slots.forEach(([x, y], i) => {
      const entry = list[i];
      if (!entry && i >= st.slots[1]) return;
      const box = this.own('skills', this.add.container(x, y));
      bar.fillSlot(box, entry ? entry[1] : null, L.slot, emptyKind);
      this.cell(box, entry ? entry[0] : `slot:${i}`, x, y, L.slot);
    });
    // 分隔线 + 四栏计数 + 原因（和选卡页同一份 capText）
    g.fillStyle(0x33405e, 1).fillRect(X0 + 20, L.div, W - 40, 1);
    const cols = [['在场', st.slots], ['累计元素', st.elements], ['融合', st.fusions], ['觉醒', st.specs]];
    cols.forEach(([k, v], i) => {
      const x = X0 + (W / 4) * (i + 0.5);
      const full = v[0] >= v[1];
      this.own('skills', this.add.text(x, L.div + 30, `${k} ${v[0]}/${v[1]}`, { fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: full ? '#fff0c7' : '#b7c4dd' }).setOrigin(0.5));
      if (i) g.fillStyle(0x33405e, 1).fillRect(X0 + (W / 4) * i, L.div + 18, 1, 24);
    });
    const cap = (this.capInfo = gs.upgrades.capText());
    const why = this.own('skills', this.add.text(GAME_WIDTH / 2, L.div + 62, gs.training ? '训练场不限数量，回去点右上角「技」随时换' : cap.why, { fontFamily: FONT, fontSize: '20px', color: cap.st.blocked ? '#ffd27a' : CSS.uiDim }).setOrigin(0.5));
    if (why.width > W - 40) why.setScale((W - 40) / why.width);
    this.capLabel = why; // 旧测试读取
    this.panelBottom = top + L.h;
    this.select(main || !list.length ? 'starter' : list[0][0]);
  }

  cell(box, key, x, y, s) {
    const hit = this.own('skills', this.add.zone(x, y, s + 16, s + 16));
    this.tap(hit, () => this.select(key));
    this.cells.push({ key, x, y, s, box });
  }

  // 展开一格：key = 'starter' | 技能键 | 'slot:i'（空格 / 锁格）| 'passive:id'
  select(key) {
    const gs = this.gs;
    for (const o of this.dyn) o.destroy();
    this.dyn = [];
    this.selected = key;
    const c = this.cells.find((x) => x.key === key);
    const keep = (o) => { this.dyn.push(o); this.own('skills', o); return o; };
    if (c) {
      const r = c.s / 2 + 7;
      const hl = keep(this.add.graphics());
      hl.lineStyle(3, 0xf2cf8f, 1).strokeRoundedRect(c.x - r, c.y - r, r * 2, r * 2, 14);
      hl.fillStyle(0xf2cf8f, 0.08).fillRoundedRect(c.x - r, c.y - r, r * 2, r * 2, 14);
    }
    const d = (this.detail = this.describe(key));
    this.howBtn = null;
    // 说明卡：标题 + 右上标签 + 正文（超长时缩字号，再不够截断）+ 贡献
    let y = this.panelBottom + 20;
    const cardTop = y;
    const g0 = keep(this.add.graphics()); // 底板（最后按实际高度画，但先建，排在文字下面）
    const title = keep(this.add.text(X0 + 30, y + 40, d.title, { fontFamily: FONT, fontSize: '31px', fontStyle: 'bold', color: '#fff4dc' }).setOrigin(0, 0.5));
    const tag = keep(this.add.text(X0 + W - 30, y + 40, d.tag, { fontFamily: FONT, fontSize: '21px', color: '#8fe6ff', padding: { x: 12, y: 6 } }).setOrigin(1, 0.5));
    if (title.width > W - 80 - tag.width) title.setScale((W - 80 - tag.width) / title.width);
    // 留给正文的高度：说明卡、被动卡、教学链接都要放在固定按钮上面
    const passiveH = gs.relics && gs.relics.owned.length ? 112 : 80;
    const reserve = 18 + 34 + (d.none ? 30 : 54) + (d.note ? 30 : 0) + 14 + 20 + passiveH + (gs.actives && gs.actives.cfg ? 60 : 0);
    const room = CONTENT_BOTTOM - (y + 70) - reserve;
    const body = keep(this.fitBody(X0 + 30, y + 70, d.desc, W - 60, room));
    this.bodyText = body; // 测试读取（truncated / 字号）
    const g = keep(this.add.graphics());
    y = body.y + body.height + 18;
    g.fillStyle(0x33405e, 1).fillRect(X0 + 30, y, W - 60, 1);
    y += 34;
    const inst = key === 'starter' ? gs.weapons.mainInst : gs.weapons.owned.get(key);
    if (d.how && inst) { // 伤害怎么来的（ES-NUM-03）：和这一行并排，不多占高度
      const b = keep(this.add.text(X0 + W / 2 + 84, y, '伤害怎么来的 ›', { fontFamily: FONT, fontSize: '22px', color: '#8fe6ff', padding: { x: 14, y: 14 } }).setOrigin(0.5));
      this.howBtn = this.tap(touchPad(b, 8, 16, 20), () => this.openHow(inst));
    }
    if (d.none) {
      keep(this.add.text(X0 + 30, y, d.none, { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim }).setOrigin(0, 0.5));
      y += 30;
    } else {
      keep(this.add.text(X0 + 30, y, '有效伤害占比', { fontFamily: FONT, fontSize: '24px', color: '#a8b8d6' }).setOrigin(0, 0.5));
      keep(this.add.text(X0 + 200, y, `${Math.round(d.share * 100)}%`, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#fff0c7' }).setOrigin(0, 0.5));
      keep(this.add.text(X0 + W - 30, y, `击杀  ${d.kills}`, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#fff0c7' }).setOrigin(1, 0.5));
      y += 32;
      g.fillStyle(0x060b18, 1).fillRoundedRect(X0 + 30, y, W - 60, 9, 4);
      const fw = Math.max(6, (W - 60) * Math.min(1, d.share));
      g.fillStyle(0x58b6ff, 1).fillRoundedRect(X0 + 30, y, fw, 9, 4);
      y += 22;
    }
    if (d.note) {
      keep(this.add.text(X0 + 30, y + 6, d.note, { fontFamily: FONT, fontSize: '20px', color: CSS.uiDim }).setOrigin(0, 0.5));
      y += 30;
    }
    const cardBottom = y + 14;
    this.panel(g0, X0, cardTop, W, cardBottom - cardTop);
    g0.lineStyle(1.5, 0x4f8fb0, 1).strokeRoundedRect(tag.x - tag.width, tag.y - tag.height / 2, tag.width, tag.height, 8);
    this.detailBottom = cardBottom;
    this.drawPassives(cardBottom + 20, keep);
  }

  // 正文：24 → 22 → 20 号字，还放不下就截断加「…」
  fitBody(x, y, text, width, room) {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '24px', color: '#dfe7fa', lineSpacing: 6, wordWrap: { width, useAdvancedWrap: true } });
    for (const size of [22, 20]) {
      if (t.height <= room) break;
      t.setFontSize(size);
    }
    if (t.height > room) {
      let lo = 0, hi = text.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        t.setText(text.slice(0, mid) + '…');
        if (t.height <= room) lo = mid; else hi = mid - 1;
      }
      t.setText(text.slice(0, lo) + '…');
      t.truncated = true;
    }
    return t;
  }

  // 被动一行（可点，看说明）；放不下时 ‹ › 翻页；遗物另起一行
  drawPassives(y, keep) {
    const gs = this.gs;
    const passives = [...gs.upgrades.passives];
    if (gs.ward && gs.ward.tier) passives.unshift(['ward', gs.ward.tier]); // 元素护体（ES-WARD-01）排在最前面，点开看说明
    if (Runes.live.length) passives.unshift(['rune', Runes.live.length]); // 元素核心（ES-RUNE-01）：这一局带的几枚
    const nameOf = (id) => ({ ward: '元素护体', rune: '元素核心' }[id] || PASSIVES[id].name);
    const relics = gs.relics ? gs.relics.owned.map((id) => RELICS[id].name) : [];
    const h = relics.length ? 112 : 80;
    const g = keep(this.add.graphics());
    this.panel(g, X0, y, W, h);
    const cy = y + 40;
    keep(this.add.text(X0 + 30, cy, '被动', { fontFamily: FONT, fontSize: '25px', color: '#a8b8d6' }).setOrigin(0, 0.5));
    if (!passives.length) keep(this.add.text(X0 + 110, cy, '暂无', { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim }).setOrigin(0, 0.5));
    // 按宽度分页
    const maxX = X0 + W - 70;
    const pages = [[]];
    let x = X0 + 110;
    for (const p of passives) {
      const wEst = (nameOf(p[0]).length * 25) + 70;
      if (x + wEst > maxX && pages[pages.length - 1].length) { pages.push([]); x = X0 + 110; }
      pages[pages.length - 1].push(p);
      x += wEst + 24;
    }
    this.passivePages = pages.length;
    this.passivePage = Math.min(this.passivePage, pages.length - 1);
    x = X0 + 110;
    for (const [id, lv] of pages[this.passivePage] || []) {
      const on = this.selected === `passive:${id}`;
      const t = keep(this.add.text(x, cy, nameOf(id), { fontFamily: FONT, fontSize: '25px', fontStyle: 'bold', color: on ? GOLD : '#e8eefc', padding: { y: 14 } }).setOrigin(0, 0.5));
      const lt = keep(this.add.text(t.x + t.width + 8, cy + 2, id === 'rune' ? `×${lv}` : `Lv.${lv}`, { fontFamily: FONT, fontSize: '20px', color: '#ffd788' }).setOrigin(0, 0.5));
      this.tap(touchPad(t, 10, 12), () => this.select(`passive:${id}`));
      x = lt.x + lt.width + 26;
    }
    if (pages.length > 1) {
      const nav = keep(this.add.text(X0 + W - 24, cy, `${this.passivePage + 1}/${pages.length} ›`, { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#ffd788', padding: { x: 12, y: 14 } }).setOrigin(1, 0.5));
      this.tap(touchPad(nav, 12, 14), () => { this.passivePage = (this.passivePage + 1) % pages.length; this.select(this.selected); });
    }
    if (relics.length) {
      const rt = keep(this.add.text(X0 + 30, y + 86, `遗物  ${relics.join(' · ')}  ›`, { fontFamily: FONT, fontSize: '21px', color: '#d4b8ff' }).setOrigin(0, 0.5));
      if (rt.width > W - 60) rt.setScale((W - 60) / rt.width);
      this.relicBtn = this.tap(touchPad(rt, 20, 12, 46), () => this.openRelics()); // 这一局真起了多大作用（ES-RELIC-03）
    }
    let bottom = y + h;
    const act = gs.actives && gs.actives.cfg;
    if (act) {
      const t = keep(this.add.text(GAME_WIDTH / 2, bottom + 36, `重看主动技能说明：${act.name}  ›`, { fontFamily: FONT, fontSize: '24px', color: GOLD, padding: { x: 20, y: 10 } }).setOrigin(0.5));
      this.tap(touchPad(t, 10, 14, 20), () => gs.openActiveTip(act, true));
      this.activeLink = t;
      bottom += 60;
    } else this.activeLink = null;
    this.contentBottom = bottom; // 测试读取：不能压到固定按钮
  }

  // 元素核心（ES-RUNE-01）：这一局带了哪几枚、各加什么；还没学会的元素写清楚
  runeInfo() {
    const els = this.gs.resonance.els;
    const one = (r) => {
      const dmg = r.l.find(([k]) => k === 'dmg'), cut = dmg && Math.round(Runes.dmgOf[r.el] * 100) < valueOf(r.el, dmg);
      return `${tierOf(r).name}${elOf(r.el).name}${els.includes(r.el) ? '' : '（还没学会）'}：${r.seal ? `刻印「${SEALS[r.el].name}」，` : ''}${r.l.map((x) => lineText(r.el, x, true)).join('，')}${cut ? `（伤害到顶，实际 +${Math.round(Runes.dmgOf[r.el] * 100)}%）` : ''}`;
    };
    return { title: '元素核心', tag: `带了 ${Runes.live.length} / ${RUNE.slots} 枚`, desc: Runes.live.map(one).join('\n'), none: '开战前在主界面换' };
  }

  // 展开内容（纯数据）：标题、标签、正文、贡献
  describe(key) {
    const gs = this.gs;
    const w = gs.weapons;
    if (key.startsWith('passive:')) {
      const id = key.slice(8);
      if (id === 'ward') {
        const n = gs.ward.tier, top = wardTier(WARD.max);
        return { title: '元素护体', tag: `${n} 层 · ${gs.ward.kinds} 种元素`, desc: `站着不动${WARD.still}秒后生效，一走动就没有。身上有${WARD.from}种以上不同的元素才有，融合用掉的也算。\n现在：${gs.ward.text()}。\n${n < top ? `再多一种元素再加一层，最多${top}层。` : '已经满层。'}`, none: '不用学，也不占升级' };
      }
      if (id === 'rune') return this.runeInfo();
      const lv = gs.upgrades.passives.get(id) || 0;
      const p = PASSIVES[id];
      return { title: p.name, tag: `被动 · Lv.${lv}`, desc: p.levelDesc(lv), none: '被动加成不单独统计伤害' };
    }
    if (key.startsWith('slot:')) {
      const cap = gs.upgrades.capText(), st = cap.st;
      const locked = st.blocked === 'elements', { live, used } = gs.upgrades.learned(), list = (L) => L.map(elName).join('、');
      const had = [live.length ? `手上：${list(live)}` : '', used.length ? `融合用掉：${list(used)}` : ''].filter(Boolean).join('；');
      return locked
        ? { title: '锁定的格子', tag: `累计元素 ${st.elements.join('/')}`, desc: `${cap.why}。主角技能另算。\n${had}。\n${cap.next}`, none: '空着不影响已经学会的技能' }
        : { title: '空格', tag: `在场 ${st.slots.join('/')}`, desc: `升级时可以学新的元素，这一局还能再学 ${st.elements[1] - st.elements[0]} 种。${used.length ? `\n${had}。` : ''}`, none: '空格' };
    }
    const inst = key === 'starter' ? w.mainInst : w.owned.get(key);
    if (!inst) return { title: '—', tag: '', desc: '', none: '尚未学习' };
    const def = inst.def;
    const el = def.element || def.mainElement;
    let title = def.name, tag, desc, note = null;
    if (key === 'starter') {
      const a = inst.awaken ? awakenDef(inst.id, inst.route, inst.awaken - 1, !!inst.legacyForm) : null;
      const s = inst.spec || a;
      if (inst.fusion) title = inst.fusion.name;
      tag = `主角 · ${inst.fusion ? '融合 ' + inst.fusion.els.map(elName).join(' + ') : elName(el)}${s ? ' · ' + s.name : ''} · Lv.${inst.level}`;
      desc = inst.fusion ? Trials.desc(gs.run, inst.fusion) : def.desc + (s ? `\n觉醒「${s.name}」：${s.desc}` : '');
      if (inst === w.kept) desc += `\n已经融合进别的技能，自己还留在场上${inst.keptMul < 1 ? '，伤害减半' : ''}`;
      const act = gs.actives && gs.actives.main;
      if (act) desc += `\n${gs.run.regalia ? `圣器「${REGALIA[gs.run.regalia].name}」：` : ''}主动「${act.name}」：${act.line}（冷却 ${gs.actives.cdMax < 10 ? +gs.actives.cdMax.toFixed(1) : Math.round(gs.actives.cdMax)} 秒）`;
    } else if (inst.fusion) {
      title = inst.fusion.name;
      tag = `融合 · ${inst.fusion.els.map(elName).join(' + ')}`;
      desc = Trials.desc(gs.run, inst.fusion);
    } else if (inst.spec && inst.spec.active) {
      title = inst.spec.name;
      tag = `主动专精 · ${elName(el)}`;
      desc = inst.spec.desc;
      note = `控制效果不计伤害，统计只算${def.name}本身`;
    } else if (inst.spec) {
      title = `${def.name} · ${inst.spec.name}`;
      tag = `觉醒 · ${inst.spec.name}`;
      desc = inst.spec.desc;
    } else {
      const max = inst.level >= 5;
      tag = `${elName(el)} · Lv.${inst.level}${max ? ' 满级' : ''}`;
      const T = def.pureLevels || def.levels, l5 = newAbility(T && T[4] && T[4].desc); // 只写新能力，数值下面有
      desc = def.desc + (max && l5 && l5 !== def.desc ? `\n满级：${l5}` : '');
    }
    if (inst.grown && inst.grown.length) { // 成品成长（ES-GROW-01）
      const g = inst.growths.map((x) => [x, inst.grown.filter((el) => el === x.el).length]).filter(([, n]) => n);
      desc += `\n成长 ${inst.grown.length}/${GROW_MAX}：${g.map(([x, n]) => `${x.name} ×${n}`).join('、')}`;
    }
    // 现在打多少（和战斗里飘的数字同一套，ES-NUM-02）
    const now = nowNumber(gs, inst);
    if (now) desc += `\n${now.text}　打死一只小怪约 ${now.kill}`;
    // 本局贡献：记账里这个技能来源（融合后用融合名，融合前的贡献留在原来源）
    const sum = gs.combat && gs.combat.ledger ? gs.combat.ledger.summary() : { rows: [] };
    const row = sum.rows.find((r) => r.name === skillLabel(inst));
    if (!row || !(row.eff > 0)) return { title, tag, desc, note, how: !!now, none: '尚未造成伤害', share: 0, kills: row ? row.kills || 0 : 0 };
    return { title, tag, desc, note, how: !!now, share: row.share, kills: row.kills || 0, eff: row.eff };
  }

  // ---------------- 战斗设置 ----------------
  buildSettings() {
    const rows = [
      { key: 'sfx', label: '音效', value: () => (Sound.on ? '开' : '关'), tap: () => { Sound.on = !Sound.on; } },
      { key: 'fx', label: '特效强度', value: () => Settings.fxName, tap: () => Settings.cycleFx() },
      { key: 'shake', label: '震动', value: () => (Settings.shake ? '开' : '关'), tap: () => Settings.toggle('shake') },
      { key: 'numbers', label: '伤害数字', value: () => (Settings.numbers ? '开' : '关'), tap: () => Settings.toggle('numbers') },
    ];
    if (DEBUG_PANEL) rows.push({ key: 'perf', label: '测试版', value: () => `性能面板 ${Save.data.perfHud ? '开' : '关'}`, tap: () => { Save.data.perfHud = !Save.data.perfHud; Save.markDirty(); } });
    this.settingsRow = {};
    rows.forEach((r, i) => {
      const y = 310 + i * 116;
      const c = this.own('settings', this.add.container(GAME_WIDTH / 2, y));
      const bg = this.add.rectangle(0, 0, W, 94, 0x16213a, 0.96).setStrokeStyle(2, 0x3b4a6a, 1);
      const lt = this.add.text(-W / 2 + 32, 0, r.label, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#f2f5ff' }).setOrigin(0, 0.5);
      const vt = this.add.text(W / 2 - 64, 0, r.value(), { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#7fe8c8' }).setOrigin(1, 0.5);
      const ar = this.add.text(W / 2 - 30, 0, '›', { fontFamily: FONT, fontSize: '30px', color: '#7fe8c8' }).setOrigin(0.5);
      c.add([bg, lt, vt, ar]).setSize(W, 94);
      const run = () => { r.tap(); vt.setText(r.value()); Sound.play('pick'); };
      this.tap(c, run, c);
      c.tapSetting = () => { r.tap(); vt.setText(r.value()); };
      c.valueText = vt;
      this.settingsRow[r.key] = c;
      if (r.key === 'perf') this.perfToggle = vt; // 旧测试读取 .text（含「性能面板」）
    });
  }

  // ---------------- 固定按钮 + 放弃确认 ----------------
  buildButtons() {
    const gs = this.gs;
    const cx = GAME_WIDTH / 2;
    const cont = this.add.container(cx, 1092);
    const g = this.add.graphics();
    g.fillStyle(0xd9a865, 1).fillRoundedRect(-W / 2, -46, W, 92, 18);
    g.fillStyle(0xf6d49a, 1).fillRoundedRect(-W / 2 + 4, -42, W - 8, 84, 15);
    g.lineStyle(2, 0xfff1cf, 1).strokeRoundedRect(-W / 2, -46, W, 92, 18);
    const t = this.add.text(0, 0, '▶  继续游戏', { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: '#3a2412' }).setOrigin(0.5);
    cont.add([g, t]).setSize(W, 92);
    this.tap(cont, () => this.resumeGame(), cont);
    this.continueBtn = cont;
    if (gs.training || gs.quiz) { // 训练场、试炼题不存进度，也没有结算
      this.leaveBtn = this.smallButton(cx, 1196, gs.quiz ? '退出试炼' : '退出训练场', '#f2f5ff', () => { this.scene.stop(); gs.saveAndQuit(); });
      return;
    }
    this.saveBtn = this.smallButton(X0 + (W / 2 - 8) / 2, 1196, '保存并退出', '#f2f5ff', () => { this.scene.stop(); gs.saveAndQuit(); });
    this.abandonBtn = this.smallButton(GAME_WIDTH - X0 - (W / 2 - 8) / 2, 1196, '放弃本局', '#ff9f9f', () => this.askAbandon());
  }

  smallButton(x, y, text, color, fn) {
    const c = this.add.container(x, y);
    const w = W / 2 - 8;
    const bg = this.add.rectangle(0, 0, w, 80, 0x16213a, 0.96).setStrokeStyle(2, 0x3b4a6a, 1);
    const t = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color }).setOrigin(0.5);
    c.add([bg, t]).setSize(w, 80);
    return this.tap(c, fn, c);
  }

  resumeGame() {
    this.scene.stop();
    this.gs.scene.resume();
  }

  // 伤害怎么来的（ES-NUM-03）：从技能本身开始，一步一步乘到现在这个数
  openHow(inst) {
    const h = howNumber(this.gs, inst);
    if (!h || this.howLayer) return;
    Sound.play('pick');
    this.howInfo = h;
    const cx = GAME_WIDTH / 2, rowH = 66, H = 360 + h.rows.length * rowH, top = (GAME_HEIGHT - H) / 2, L = 58, R = GAME_WIDTH - 58;
    const layer = (this.howLayer = this.add.container(0, 0).setDepth(100)), box = this.add.graphics();
    const T = (x, y, str, size, color, ox = 0, max = 0) => { const t = this.add.text(x, y, str, { fontFamily: FONT, fontSize: `${size}px`, color }).setOrigin(ox, 0.5); if (max && t.width > max) t.setScale(max / t.width); layer.add(t); return t; };
    layer.add([this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x02050c, 0.84).setOrigin(0, 0).setInteractive(), box]);
    this.panel(box, 34, top, GAME_WIDTH - 68, H, 0x101a30, 0x4f8fb0, 1);
    T(cx, top + 48, `${h.name} ${num(h.v)} 怎么来的`, 32, '#fff4dc', 0.5, GAME_WIDTH - 130).setFontStyle('bold');
    T(cx, top + 92, '从上往下一步步乘，右边是乘完以后的数', 21, '#a8b8d6', 0.5);
    h.rows.forEach((r, i) => {
      const y = top + 146 + i * rowH, last = i === h.rows.length - 1;
      if (i % 2 === 0) box.fillStyle(0xffffff, 0.04).fillRect(46, y - rowH / 2, GAME_WIDTH - 92, rowH);
      T(L, y, r.name, 24, '#dbe4f8');
      T(L + 196, y, r.how, 22, '#8fe6ff', 0, R - L - 196 - 110);
      T(R, y, num(r.v), 27, last ? GOLD : '#fff0c7', 1).setFontStyle('bold');
    });
    const s = this.gs.player.stats, y = top + 146 + h.rows.length * rowH - 6;
    T(cx, y, `会心另算：${Math.round(s.critChance * 100)}% 的机会打出 ${Math.round(s.critMul * 100)}% 的伤害`, 21, '#a8b8d6', 0.5, GAME_WIDTH - 130);
    T(cx, y + 36, '怪怕不怕这个元素、触发反应，打中时再算', 21, '#a8b8d6', 0.5, GAME_WIDTH - 130);
    const c = T(cx, top + H - 52, '关闭', 30, '#f2f5ff', 0.5).setPadding(40, 16, 40, 16);
    this.howClose = this.tap(c, () => this.closeHow());
  }

  // 遗物这一局真起了多大作用（ES-RELIC-03）：和「伤害怎么来的」用同一层，关法一样
  openRelics() {
    const list = (this.relicInfo = relicReport(this.gs));
    if (!list.length || this.howLayer) return;
    Sound.play('pick');
    const cx = GAME_WIDTH / 2, rowH = 176, H = 230 + list.length * rowH, top = (GAME_HEIGHT - H) / 2;
    const layer = (this.howLayer = this.add.container(0, 0).setDepth(100)), box = this.add.graphics();
    const T = (x, y, str, size, color, ox = 0) => { const t = this.add.text(x, y, str, { fontFamily: FONT, fontSize: `${size}px`, color }).setOrigin(ox, 0.5); layer.add(t); return t; };
    layer.add([this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x02050c, 0.84).setOrigin(0, 0).setInteractive(), box]);
    this.panel(box, 34, top, GAME_WIDTH - 68, H, 0x101a30, 0x8a6bc0, 1);
    T(cx, top + 50, '遗物这一局起了多大作用', 32, '#fff4dc', 0.5).setFontStyle('bold');
    list.forEach((r, i) => {
      const y = top + 100 + i * rowH;
      box.fillStyle(0xffffff, 0.04).fillRoundedRect(50, y, GAME_WIDTH - 100, rowH - 14, 12);
      box.fillStyle(r.color, 1).fillRoundedRect(50, y, 6, rowH - 14, 3);
      T(74, y + 30, r.name, 27, '#f2e9ff').setFontStyle('bold');
      const d = T(74, y + 78, '', 21, '#a8b8d6').setLineSpacing(4); d.setText(wrapChars(d, r.desc, GAME_WIDTH - 158)); if (d.height > 62) d.setScale(62 / d.height);
      const t = T(74, y + 134, r.did, 24, '#8fe6ff'); if (t.width > GAME_WIDTH - 158) t.setScale((GAME_WIDTH - 158) / t.width);
    });
    const c = T(cx, top + H - 56, '关闭', 30, '#f2f5ff', 0.5).setPadding(40, 16, 40, 16);
    this.howClose = this.tap(c, () => this.closeHow());
  }

  closeHow() {
    if (this.howLayer) this.howLayer.destroy();
    this.howLayer = null;
  }

  askAbandon() {
    if (this.confirmLayer) return;
    const cx = GAME_WIDTH / 2;
    const layer = (this.confirmLayer = this.add.container(0, 0).setDepth(100));
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x02050c, 0.78).setOrigin(0, 0).setInteractive();
    const box = this.add.graphics();
    this.panel(box, 70, 470, GAME_WIDTH - 140, 330, 0x101a30, 0x8a5a5a, 1);
    const t1 = this.add.text(cx, 535, '放弃本局？', { fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: '#ffb3b3' }).setOrigin(0.5);
    const t2 = this.add.text(cx, 615, '按失败结算后回主菜单，这一局不能再继续。\n想下次接着玩请选「保存并退出」。', { fontFamily: FONT, fontSize: '23px', color: '#dfe7fa', align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    layer.add([dim, box, t1, t2]);
    const btn = (x, label, color, fn) => {
      const c = this.add.container(x, 725);
      const bg = this.add.rectangle(0, 0, 230, 78, 0x16213a, 1).setStrokeStyle(2, 0x3b4a6a, 1);
      c.add([bg, this.add.text(0, 0, label, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color }).setOrigin(0.5)]).setSize(230, 78);
      layer.add(c);
      return this.tap(c, fn, c);
    };
    this.cancelAbandonBtn = btn(cx - 130, '取消', '#f2f5ff', () => this.closeAbandon());
    this.confirmAbandonBtn = btn(cx + 130, '确认放弃', '#ff9f9f', () => { this.closeAbandon(); this.scene.stop(); this.gs.toMenu(); });
  }

  closeAbandon() {
    if (!this.confirmLayer) return;
    this.confirmLayer.destroy();
    this.confirmLayer = null;
  }
}
