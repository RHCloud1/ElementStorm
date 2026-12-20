// 升级界面：覆盖在暂停的游戏上，展示三张选项卡片（深色玻璃面板 + 元素色点缀）。
// 启动参数：{ choices, level, onPick(choice) }
//
// 卡片排版（设计指导 §4 / ES-UI-01）：标题行 → 正文（最多 DESC_MAX_LINES 行，超出的部分放进"详情"）→ 提示独占底行；
// 卡高按实际测量的文字高度算，点击区域跟着卡高走。布局数据放在 this.layout（测试脚本 check-cards 读取，世界坐标 = 最终位置）。
// 觉醒二选一（ES-FORM-01）：带 routes 的觉醒卡点了不直接生效，原地换成两张形态卡 + "返回"；
// 返回恢复原来三张卡（不重抽、不扣升级），点形态卡才确认（onPick 带上 route / awaken）。
// 底部工具栏（ES-DRAFT-02）：刷新 / 锁定 / 放逐 / 跳过。锁定、放逐是"模式"：点按钮后再点一张卡；再点按钮取消。
// 次数和规则在 UpgradeSystem（data.draft），这里只管界面。工具栏外观是功能占位（交给 Codex）。
import { GAME_WIDTH, GAME_HEIGHT, FONT, levelColor } from '../config/game.js';
import { drawLoadout } from './Loadout.js';
import { Sound } from '../systems/sound.js';
import { HEX, CSS } from '../config/palette.js';
import { ROUTE_NAMES } from '../config/mains.js';
import { DRAFT_TOOLS, PASSIVES } from '../config/upgrades.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { WEAPONS } from '../config/weapons.js';
import { SkillBar, PASSIVE_ICON } from './SkillBar.js';

// T-033：普通升级卡的「选前 → 选后」基础值（config/weapons.js 相邻两档，不乘研修 / 天赋 / 融合）。按这个顺序最多列 4 项
const STATS = [
  ['damage', '伤害'], ['dps', '每秒伤害'], ['seedDamage', '种子伤害'], ['linkDamage', '连线伤害'], ['raiseDamage', '隆起伤害'], ['zapDamage', '电击伤害'], ['ground', '地面伤害'],
  ['radius', '范围'], ['range', '射程'], ['count', '数量'], ['waves', '水波'], ['chains', '弹跳'], ['targets', '目标'], ['pierce', '穿透'], ['spikes', '地刺'], ['lines', '道数'],
  ['cooldown', '冷却', '秒'], ['interval', '间隔', '秒'], ['duration', '持续', '秒'], ['life', '持续', '秒'],
  ['slow', '减速', '%'], ['dr', '减伤', '%'], ['pull', '吸力'], ['push', '推力'], ['knockback', '击退'], ['width', '宽度'], ['length', '长度'],
];
const fmtStat = (v, unit) => (unit === '%' ? `${Math.round(v * 100)}%` : `${+(+v).toFixed(2)}${unit ? ' ' + unit : ''}`);
export function statDiff(id, level) {
  const def = WEAPONS[id];
  const a = def && def.levels[level - 2], b = def && def.levels[level - 1];
  if (!a || !b) return [];
  const out = [];
  for (const [k, label, unit] of STATS) {
    if (typeof a[k] !== 'number' || typeof b[k] !== 'number' || a[k] === b[k]) continue;
    out.push(unit === '秒' ? `${label} ${+a[k].toFixed(2)} → ${+b[k].toFixed(2)} 秒` : `${label} ${fmtStat(a[k], unit)} → ${fmtStat(b[k], unit)}`);
    if (out.length >= 4) break;
  }
  return out;
}

const CARD_W = 640;
const CARD_MIN_H = 150;
const CARD_GAP = 26;
const PAD_TOP = 20;
const PAD_BOTTOM = 18;
const TITLE_H = 46;
const TEXT_X = 160;              // 标题 / 正文 / 提示的左边（卡片内，从左边缘算）
const TEXT_W = CARD_W - TEXT_X - 26;
const DESC_MAX_LINES = 3;
const HINT_H = 34;
const AREA_TOP = 398;            // 卡片区域（标题 + 容量说明下面；T-020 前是 350）
const AREA_BOTTOM = GAME_HEIGHT - 40;
const TOOLS_H = 64;              // 工具栏高度
const TOOLS_Y = GAME_HEIGHT - 26 - TOOLS_H / 2;
const ACCEPT_DELAY = 300; // 打开后这段时间内不接受点击，防止松开摇杆时误选
const ADD = Phaser.BlendModes.ADD;

const TIER_MIX = 0.16; // 卡片底色里等级色的比例

// 两个颜色按 t 混合
function mixHex(a, b, t) {
  const ch = (c, sh) => (c >> sh) & 255;
  const m = (sh) => Math.round(ch(a, sh) + (ch(b, sh) - ch(a, sh)) * t) << sh;
  return m(16) | m(8) | m(0);
}

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

/**
 * 升级卡排版 + 觉醒形态二选一面板。
 * @module M07
 * @feature ES-UI-01.a, ES-FORM-01.c
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 正文、提示、卡片边界互不相交（正文超过 3 行进"详情"）；返回恢复原三张卡、不重抽、不扣升级；
 *           只有点形态卡才调用 onPick（界面不自己应用倍率，最终写入在 M02 UpgradeSystem.applyAwaken）
 * @depends M02/awakenChoice（routes 字段）
 * @verify tools/test/check-cards.mjs、tools/test/check-forms.mjs（panel）
 * @evidence pending
 * @completed pending
 */
export class LevelUpScene extends Phaser.Scene {
  constructor() {
    super('LevelUp');
  }

  create(data) {
    const { choices, level, onPick } = data;
    this.choices = choices;
    this.onPick = onPick;
    this.draft = data.draft || null;
    this.mode = null; // 'lock' | 'banish' | null
    this.armedTool = null; // 底栏按下的按钮 { key, id }（同一根手指按下、抬起才算）
    const cx = GAME_WIDTH / 2;
    this.openedAt = this.time.now;
    this.picked = false;
    this.armed = null; // 必须在同一张卡片上按下再抬起
    this.bar = new SkillBar(this); // T-033：卡面图标和战斗栏同一套
    this.views = new WeakMap();    // 选项 → 卡面文字（不往选项对象上写字段）

    const backdrop = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.95).setOrigin(0, 0).setAlpha(0);
    this.tweens.add({ targets: backdrop, alpha: 1, duration: 160 });

    drawLoadout(this, this.scene.get('Game'), 16);
    this.fusionPage = null;
    this.routeCard = null;
    this.specCard = null;
    this.add.image(cx, 250, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.2, 1.2).setAlpha(0.18);
    this.add.text(cx, 250, data.title || '升 级', {
      fontFamily: FONT, fontSize: '50px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(28).setShadow(0, 0, CSS.uiAccent, 22, false, true);
    this.subtitle = this.add.text(cx, 318, data.subtitle || `第 ${level} 级 · 选择一项能力`, {
      fontFamily: FONT, fontSize: '26px', color: CSS.uiDim,
    }).setOrigin(0.5);
    this.subtitleText = this.subtitle.text;
    // T-020：容量说明（在场格 / 累计元素 / 专精 / 融合，起始单列；新元素学不了时说明原因）
    const gs = this.scene.get('Game');
    const cap = gs && gs.upgrades && gs.upgrades.capText ? gs.upgrades.capText() : null;
    this.capInfo = cap;
    if (cap) {
      this.capLabel = this.add.text(cx, 342, `${cap.line}\n${cap.why}`, {
        fontFamily: FONT, fontSize: '20px', color: cap.st.blocked ? '#ffd27a' : CSS.uiDim, align: 'center', lineSpacing: 4,
      }).setOrigin(0.5, 0);
      if (this.capLabel.width > GAME_WIDTH - 40) this.capLabel.setScale((GAME_WIDTH - 40) / this.capLabel.width);
    }
    // 屏蔽融合后的「点这里撤销」（ES-DRAFT-03）
    this.undo = null;
    this.subtitle.setInteractive({ useHandCursor: true }).on('pointerup', () => { if (this.undo && !this.picked) this.undoBan(); });

    this.showCards(choices, (c) => this.choose(c));
  }

  // 点了一张卡：觉醒二选一卡 → 打开形态面板；其他 → 直接确认
  choose(c) {
    if (this.mode) {
      this.useOn(c);
      return;
    }
    if (c.pairs) {
      this.openFusions(c, 0);
      return;
    }
    if (c.routes && c.routes.length > 1) {
      this.openRoutes(c);
      return;
    }
    this.confirm(c);
  }

  confirm(c) {
    if (this.picked) return;
    this.picked = true;
    Sound.play('pick');
    this.onPick(c);
  }

  // 形态二选一：两张形态卡（一觉效果 + 二觉预告）+ 返回
  openRoutes(c) {
    this.clearTool();
    this.routeCard = c;
    this.subtitle.setText(`${c.name.split(' · ')[0]} · 选择觉醒形态（选定后本局不再改）`);
    const cards = c.routes.map((r) => ({
      kind: 'route', id: c.id, tier: 1, level: 0, color: c.color, icon: c.icon,
      name: `${ROUTE_NAMES[r.dir]} · ${r.cfg.name}`,
      desc: r.cfg.desc,
      hint: r.next ? `二觉：${r.next.name}${r.star ? ' · 原路线' : ''}` : null,
      detail: r.next ? `${r.cfg.desc}\n\n二觉 · ${r.next.name}：${r.next.desc}` : null,
      pick: { ...c, routes: undefined, route: r.id, awaken: r.cfg },
    }));
    this.showCards(cards, (rc) => this.confirm(rc.pick), true);
  }

  // @module M07 @feature ES-DRAFT-01.c @owner Codex @status REVIEW @verify check-draft
  openFusions(group, page) {
    this.clearTool();
    this.fusionPage = page;
    this.openedAt = this.time.now;
    const pages = Math.ceil(group.pairs.length / 2);
    const specs = group.pairs.some(c => c.kind === 'spec');
    const fus = group.pairs.some(c => c.kind === 'fusion' || c.kind === 'triad');
    const tri = group.pairs.some(c => c.kind === 'triad'); // 三元素融合（ES-TRI-01）
    const head = !fus ? '选择专精 · 每个技能一次' : specs ? '融合 / 专精 · 选一项' : tri ? '选择融合 · 消耗满级副技' : '选择融合 · 消耗两项满级副技';
    this.subtitle.setText(head + ' · ' + (page + 1) + '/' + pages);
    this.showCards(group.pairs.slice(page * 2, page * 2 + 2), c => (c.kind === 'spec' ? this.openSpec(c) : this.confirm(c)), true);
    if (pages === 1) return;
    for (const step of [-1, 1]) {
      const t = this.add.text(GAME_WIDTH / 2 + step * 215, this.backButton.y, step < 0 ? '‹ 上一页' : '下一页 ›', {
        fontFamily: FONT, fontSize: '26px', color: CSS.uiAccent, padding: { x: 20, y: 14 },
      }).setOrigin(0.5, 0).setInteractive({ useHandCursor: true });
      t.on('pointerup', () => {
        if (!this.picked && !this.detailOpen) this.openFusions(group, (page + step + pages) % pages);
      });
      this.cardLayer.push(t);
    }
  }

  // 专精确认（ES-SPEC-01）：列出本局因此放弃的融合配方，再点一次才确认；返回不消耗
  openSpec(c) {
    this.clearTool();
    this.fusionPage = null;
    this.specCard = c;
    this.subtitle.setText('确认专精 · 返回不消耗升级');
    const names = c.forfeits || [];
    const list = names.length ? names.join('、') : '无';
    const card = {
      ...c, kind: 'spec',
      hint: names.length ? `再点一次确认 · 放弃 ${list}` : '再点一次确认 · 不放弃任何融合',
      detail: `${c.desc}\n\n专精后这个技能不再参与融合，元素反应照常。\n本局放弃的融合配方：${list}${c.capNote ? `\n\n${c.capNote}` : ''}`,
    };
    this.showCards([card], () => this.confirm(c), true);
  }

  // ---- 本局屏蔽融合（ES-DRAFT-03）----
  banPair(c) {
    const d = this.draft;
    if (!d || this.picked || !c.fusion) return;
    const prev = this.choices;
    const group = prev.find((x) => x.pairs && x.pairs.includes(c));
    const idx = prev.indexOf(group);
    const list = d.blockPair(c.fusion, prev);
    if (!list) return;
    Sound.play('pick');
    const els = c.fusion.els.map((el) => (ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el }).name).join(' + ');
    this.undo = { key: c.fusion.key, prev, els };
    this.choices = list;
    const g2 = list[idx];
    if (g2 && g2.pairs && g2.pairs.length) this.openFusions(g2, 0);
    else this.closeRoutes();
    this.subtitle.setText(`本局已屏蔽 ${els} · 点这里撤销`);
  }

  undoBan() {
    const u = this.undo;
    if (!u) return;
    this.draft.unblockPair(u.key);
    this.choices = u.prev;
    this.undo = null;
    Sound.play('pick');
    this.closeRoutes();
  }

  // ---- 工具栏（ES-DRAFT-02）----
  drawTools() {
    const d = this.draft;
    this.toolButtons = {};
    const defs = [
      { key: 'refresh', label: () => `刷新 ${d.tools.refresh}` },
      { key: 'lock', label: () => `锁定 ${d.tools.lock}` },
      { key: 'banish', label: () => `放逐 ${d.tools.banish}` },
      { key: 'skip', label: () => ((d.run?.skipPaid || 0) < (DRAFT_TOOLS.skipPaidMax ?? Infinity) ? `跳过 +${DRAFT_TOOLS.skipGold}金` : '跳过') },
    ];
    const gap = 12;
    const w = (CARD_W - gap * (defs.length - 1)) / defs.length;
    defs.forEach((def, i) => {
      const x = GAME_WIDTH / 2 - CARD_W / 2 + w / 2 + i * (w + gap);
      // 锁定 / 放逐：当前这一屏没有能用的卡就置灰（Codex 12-21：无合格目标时禁用）
      const on = def.key === 'skip' || (d.tools[def.key] > 0 && (def.key === 'refresh' || this.choices.some((cc) => d.canUse(def.key, cc))));
      const active = this.mode === def.key;
      const c = this.add.container(x, TOOLS_Y);
      const bg = this.add.rectangle(0, 0, w, TOOLS_H, active ? HEX.uiPanel2 : HEX.uiPanel, 0.95)
        .setStrokeStyle(active ? 3 : 2, active ? HEX.uiAccent : HEX.uiBorder, 1);
      const t = this.add.text(0, 0, def.label(), {
        fontFamily: FONT, fontSize: '24px', fontStyle: active ? 'bold' : 'normal', color: active ? CSS.uiAccent : CSS.uiText,
      }).setOrigin(0.5);
      c.add([bg, t]).setSize(w, TOOLS_H).setAlpha(on ? 1 : 0.4);
      if (on) {
        // Codex 12-21 触控复现：从空白 / 卡面滑到按钮上抬手也会触发 → 同一根手指在同一个按钮上按下、抬起才算，滑出就作废
        c.setInteractive({ useHandCursor: true });
        c.on('pointerdown', (p) => { this.armedTool = { key: def.key, id: p.id }; });
        c.on('pointerout', () => { if (this.armedTool && this.armedTool.key === def.key) this.armedTool = null; });
        c.on('pointerup', (p) => {
          const a = this.armedTool;
          this.armedTool = null;
          if (a && a.key === def.key && a.id === p.id) this.tool(def.key);
        });
      }
      this.cardLayer.push(c);
      this.toolButtons[def.key] = { enabled: on, active, x, w, y: TOOLS_Y, h: TOOLS_H };
    });
  }

  setMode(mode) {
    this.mode = mode;
    const tip = { lock: '锁定：点一张卡，下次升级还会出现', banish: '放逐：点新技能 / 被动卡，本局不再出现' }; // 短句，别被裁掉（再点按钮取消）
    this.subtitle.setText(mode ? tip[mode] : this.subtitleText);
    this.showCards(this.choices, (c) => this.choose(c));
  }

  tool(key) {
    if (this.picked || this.detailOpen || !this.draft) return;
    if (this.time.now - this.openedAt < ACCEPT_DELAY) return;
    const d = this.draft;
    if (key === 'skip') {
      this.confirm({ kind: 'skip', id: 'skip', name: '跳过' });
      return;
    }
    if (key === 'refresh') {
      const list = d.refresh();
      if (!list) return;
      Sound.play('pick');
      this.choices = list;
      this.mode = null;
      this.subtitle.setText(this.subtitleText);
      this.showCards(list, (c) => this.choose(c));
      return;
    }
    if (!(d.tools[key] > 0)) return;
    this.setMode(this.mode === key ? null : key);
  }

  // 模式下点了不能用的卡：退出模式（不留在放逐模式里挡住正常升级）并说明原因
  leaveMode(msg) {
    this.mode = null;
    this.showCards(this.choices, (cc) => this.choose(cc));
    this.subtitle.setText(msg);
  }

  // 换页（融合 / 形态 / 专精 / 详情）：清掉工具模式和按下的按钮
  clearTool() {
    this.mode = null;
    this.armedTool = null;
  }

  // 锁定 / 放逐模式下点了一张卡
  useOn(c) {
    const d = this.draft;
    if (this.mode === 'lock') {
      if (!d.lock(c)) { this.leaveMode('这张卡不能锁定（只能锁技能 / 被动）'); return; }
      for (const o of this.choices) o.lockedCard = false;
      c.lockedCard = true;
    } else if (this.mode === 'banish') {
      const list = d.banish(c, this.choices);
      if (!list) { this.leaveMode(d.learnedUpgrade(c) ? '已学技能的升级不能放逐' : '这张卡不能放逐（只能放逐技能 / 被动）'); return; }
      this.choices = list;
    }
    Sound.play('pick');
    this.mode = null;
    this.subtitle.setText(this.subtitleText);
    this.showCards(this.choices, (cc) => this.choose(cc));
  }

  closeRoutes() {
    this.fusionPage = null;
    this.routeCard = null;
    this.specCard = null;
    this.subtitle.setText(this.subtitleText);
    this.showCards(this.choices, (c) => this.choose(c));
  }

  // 中文按字换行（Phaser 自带的换行按空格切词，"每 2.4 秒…"会在空格处断开）；数字 / 英文 / 符号串保持在一起
  wrapLines(probe, text, width) {
    const ctx = probe.context;
    probe.style.syncFont(probe.canvas, ctx);
    const W = (s) => ctx.measureText(s).width;
    const lines = [];
    for (const para of String(text).split('\n')) {
      let cur = '';
      for (const t of para.match(/[A-Za-z0-9.+\-×%/~]+|\s+|[\s\S]/g) || []) {
        if (W(cur + t) <= width) {
          cur += t;
          continue;
        }
        if (cur.trim()) lines.push(cur.trimEnd());
        cur = /^\s+$/.test(t) ? '' : t;
        while (W(cur) > width) { // 单个串比一行还长：硬切
          let k = cur.length - 1;
          while (k > 1 && W(cur.slice(0, k)) > width) k--;
          lines.push(cur.slice(0, k));
          cur = cur.slice(k);
        }
      }
      lines.push(cur.trimEnd());
    }
    return lines;
  }

  // 量出一张卡的内容高度，返回 { h, descText, overflow }
  /**
   * T-033（Codex hud-v5 三选一）：卡面显示用的文字，不改选项本身（onPick 仍拿原对象）。
   *   普通升级：标签「Lv.3 → 4」，正文 = 基础值「选前 → 选后」（满级档另附原说明）；新技能：提示「占 1 个在场格」；
   *   被动：标签「新被动」/「Lv.1 → 2」，提示「不占技能格」；融合：提示加「腾出 1 格（在场 4/4 → 3/4）」；
   *   多配方分组入口不预设结果（图标仍是「融 / 专」字，正文列可选配方）。
   */
  viewOf(c) {
    if (this.views.has(c)) return this.views.get(c);
    const v = { desc: c.desc, tag: null, hint: c.hint || null };
    const gs = this.scene.get('Game');
    const st = gs && gs.upgrades && gs.upgrades.capStatus ? gs.upgrades.capStatus() : null;
    const join = (...xs) => xs.filter(Boolean).join(' · ');
    if (c.kind === 'weapon' && !c.isNew && !c.pairs) {
      const diff = statDiff(c.id, c.level);
      v.tag = `Lv.${c.level - 1} → ${c.level}`;
      if (diff.length) v.desc = this.packItems(diff) + (c.level >= 5 && c.desc ? `\n${c.desc}` : '');
    } else if (c.kind === 'weapon' && c.isNew) {
      v.hint = join(c.hint, '占 1 个在场格');
    } else if (c.kind === 'passive') {
      v.tag = c.isNew ? '新被动' : `Lv.${c.level - 1} → ${c.level}`;
      if (!c.isNew && PASSIVES[c.id]) v.desc = `${PASSIVES[c.id].levelDesc(c.level - 1)} → ${c.desc}`;
      v.hint = '不占技能格';
    } else if (c.kind === 'fusion' && c.fusion && !(c.pairs && c.pairs.length > 1)) {
      const els = c.fusion.els.map((k) => (ELEMENTS[k] || MAIN_ELEMENTS[k] || {}).name).join(' + ');
      const slot = st ? `腾出 1 格（在场 ${st.slots[0]}/${st.slots[1]} → ${st.slots[0] - 1}/${st.slots[1]}）` : '腾出 1 格';
      v.hint = join(els, slot);
      v.detail = c.hint;
    }
    this.views.set(c, v);
    return v;
  }

  // 「选前 → 选后」按整项排行：一行放得下几项放几项，不把一项从中间折断
  packItems(items) {
    const probe = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '25px' }).setVisible(false);
    const lines = [];
    let cur = '';
    for (const it of items) {
      const t = cur ? cur + '　' + it : it;
      probe.setText(t);
      if (!cur || probe.width <= TEXT_W) cur = t;
      else { lines.push(cur); cur = it; }
    }
    if (cur) lines.push(cur);
    probe.destroy();
    return lines.join('\n');
  }

  measure(c) {
    const probe = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '25px', lineSpacing: 6 }).setVisible(false);
    const view = this.viewOf(c);
    let lines = this.wrapLines(probe, view.desc, TEXT_W);
    let overflow = false;
    if (lines.length > DESC_MAX_LINES) {
      overflow = true;
      lines = lines.slice(0, DESC_MAX_LINES);
      let last = lines[DESC_MAX_LINES - 1];
      while (last.length > 1 && probe.context.measureText(last + '…').width > TEXT_W) last = last.slice(0, -1);
      lines[DESC_MAX_LINES - 1] = last + '…';
    }
    probe.setText(lines.join('\n'));
    const descH = probe.height;
    probe.destroy();
    const hintRow = !!(view.hint || c.lockedCard || overflow || c.detail);
    const h = Math.max(CARD_MIN_H, PAD_TOP + TITLE_H + 6 + descH + (hintRow ? 8 + HINT_H : 0) + PAD_BOTTOM);
    return { h, descText: lines.join('\n'), overflow: overflow || !!c.detail, hintRow };
  }

  showCards(list, onChoose, withBack = false) {
    if (this.cardLayer) this.cardLayer.forEach((o) => o.destroy());
    this.cardLayer = [];
    this.openedAt = this.time.now;
    this.layout = [];
    this.armed = null;
    const cx = GAME_WIDTH / 2;
    const ms = list.map((c) => this.measure(c));
    const backH = withBack ? 70 : 0;
    const totalH = ms.reduce((a, m) => a + m.h, 0) + (list.length - 1) * CARD_GAP + backH;
    const tools = !!(this.draft && !withBack);
    const room = (tools ? TOOLS_Y - TOOLS_H / 2 - 16 : AREA_BOTTOM) - AREA_TOP;
    let y = AREA_TOP + Math.max(0, (room - totalH) / 2);
    list.forEach((c, i) => {
      const m = ms[i];
      const card = this.makeCard(c, m, cx, y + m.h / 2, i, () => onChoose(c));
      this.cardLayer.push(card);
      y += m.h + CARD_GAP;
    });
    if (withBack) {
      const by = y + 10;
      const back = this.add.text(cx, by, '‹ 返回', {
        fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.uiText,
        backgroundColor: cssOf(HEX.uiPanel), padding: { x: 36, y: 12 },
      }).setOrigin(0.5, 0).setInteractive({ useHandCursor: true });
      back.on('pointerup', () => {
        if (this.picked) return;
        this.closeRoutes();
      });
      this.cardLayer.push(back);
      this.backButton = back;
    } else this.backButton = null;
    this.toolButtons = null;
    if (tools) this.drawTools();
  }

  makeCard(c, m, cx, y, i, onChoose) {
    const left = -CARD_W / 2;
    const top = -m.h / 2;
    const color = c.color;
    const card = this.add.container(cx, y);

    // 卡片底色 = 这张卡升到的等级色（用户：整个卡片方块的底色，Lv1～5 白 绿 蓝 紫 橙，融合红色）；
    // 和暗色面板按比例混合，保证白字看得清
    const tier = c.kind === 'heal' || c.kind === 'upgrade' ? null : (c.kind === 'awaken' || c.kind === 'route' || c.kind === 'spec') ? 0xffd166 : c.kind === 'relic' ? 0xc792ff : levelColor(c.level || 1, c.kind === 'fusion');
    const fill = tier === null ? HEX.uiPanel : mixHex(HEX.uiPanel, tier, TIER_MIX);
    const border = tier ?? HEX.uiBorder;
    const bg = this.add.rectangle(0, 0, CARD_W, m.h, fill, 0.96).setStrokeStyle(3, border, 0.9);
    const stripe = this.add.rectangle(left + 3, 0, 6, m.h - 2, color, 1);
    const sheen = this.add.image(left + 90, 0, 'glow').setTint(color).setBlendMode(ADD).setScale(1.6).setAlpha(0.22);

    // 图标（T-033）：技能 / 单个融合用战斗栏同款图标框（目标等级角标），有图的被动用被动图标；
    // 其他（多配方分组、专精、觉醒、遗物…）仍是暗色圆底 + 元素色发光字
    const view = this.viewOf(c);
    const icon = this.cardIcon(c, left + 90);
    const iconRing = icon ? null : this.add.circle(left + 90, 0, 44, HEX.void, 1).setStrokeStyle(3, color, 1);
    const iconText = icon ? icon : this.add.text(left + 90, 0, c.icon, {
      fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: cssOf(color),
    }).setOrigin(0.5).setPadding(20).setShadow(0, 0, cssOf(color), 14, false, true);

    const titleY = top + PAD_TOP + TITLE_H / 2;
    const title = this.add.text(left + TEXT_X, titleY, c.name, {
      fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0, 0.5);

    const items = [bg, sheen, stripe, ...(iconRing ? [iconRing] : []), iconText, title];
    let tag = null;
    if (c.kind !== 'heal' && c.kind !== 'route' && c.kind !== 'upgrade') {
      const tagText = view.tag || (c.kind === 'relic' ? '遗物' : c.kind === 'event' ? '事件' : c.kind === 'fusion' ? '融合' : c.kind === 'triad' ? '三元素' : c.kind === 'affix' ? '词缀' : c.kind === 'spec' ? '专精' : c.kind === 'awaken' ? `觉醒 ${c.tier}` : c.isNew ? '新 · Lv 1' : `Lv ${c.level}`);
      tag = this.add.text(title.x + title.width + 16, titleY, tagText, {
        fontFamily: FONT, fontSize: '22px', fontStyle: 'bold',
        color: cssOf(tier),
        backgroundColor: CSS.void,
        padding: { x: 10, y: 3 },
      }).setOrigin(0, 0.5);
      items.push(tag);
    }

    const descY = top + PAD_TOP + TITLE_H + 6;
    const desc = this.add.text(left + TEXT_X, descY, m.descText, {
      fontFamily: FONT, fontSize: '25px', color: tier === null ? CSS.uiDim : '#dedcf2', // 彩色底上用浅色字
      lineSpacing: 6,
    }).setOrigin(0, 0);
    items.push(desc);

    // 融合候选卡右上角「本局屏蔽」（ES-DRAFT-03，独立触控区，不会选中这张卡）
    let ban = null;
    if (this.draft && c.kind === 'fusion' && c.fusion && !c.pairs) {
      ban = this.add.text(CARD_W / 2 - 14, top + PAD_TOP + TITLE_H / 2, '本局屏蔽', {
        fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffb3b3', backgroundColor: CSS.void, padding: { x: 10, y: 6 },
      }).setOrigin(1, 0.5);
      items.push(ban);
    }
    // 底行：左边提示（反应 / 本关增强 / 觉醒档数），右边"详情"
    const rowY = m.h / 2 - PAD_BOTTOM - HINT_H / 2;
    let hint = null;
    let chip = null;
    if (m.overflow) {
      chip = this.add.text(CARD_W / 2 - 18, rowY, '详情 ›', {
        fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: CSS.uiText,
        backgroundColor: CSS.void, padding: { x: 12, y: 4 },
      }).setOrigin(1, 0.5);
      items.push(chip);
    }
    const hintText = c.lockedCard ? '已锁定' + (view.hint ? ' · ' + view.hint : '') : view.hint;
    if (hintText) {
      hint = this.add.text(left + TEXT_X, rowY, hintText, {
        fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: CSS.uiAccent,
      }).setOrigin(0, 0.5).setShadow(0, 0, CSS.uiAccent, 8, false, true);
      const maxW = (chip ? CARD_W / 2 - 18 - chip.width - 14 : CARD_W / 2 - 18) - (left + TEXT_X);
      if (hint.width > maxW) hint.setScale(maxW / hint.width); // 只缩这一行，正文字号不动
      items.push(hint);
    }

    card.add(items);
    card.setSize(CARD_W, m.h).setInteractive({ useHandCursor: true });

    const highlight = (on) => {
      bg.setStrokeStyle(on ? 5 : 3, on ? 0xffffff : border, on ? 1 : 0.9);
      sheen.setAlpha(on ? 0.4 : 0.22);
    };
    // "详情"区域（卡片内的局部坐标）：点这里只打开详情，不选卡
    const inChip = (p) => {
      if (!chip) return false;
      const lx = p.x - card.x;
      const ly = p.y - card.y;
      return lx >= chip.x - chip.width - 10 && lx <= chip.x + 10 && Math.abs(ly - chip.y) <= chip.height / 2 + 10;
    };
    const inBan = (p) => {
      if (!ban) return false;
      const lx = p.x - card.x;
      const ly = p.y - card.y;
      return lx >= ban.x - ban.width - 8 && lx <= ban.x + 8 && Math.abs(ly - ban.y) <= ban.height / 2 + 8;
    };
    card.on('pointerover', () => highlight(true));
    card.on('pointerdown', () => {
      this.armed = card;
      highlight(true);
      card.setScale(0.98);
    });
    card.on('pointerout', () => {
      if (this.armed === card) this.armed = null;
      highlight(false);
      card.setScale(1);
    });
    card.on('pointerup', (p) => {
      card.setScale(1);
      if (this.armed !== card || this.picked || this.detailOpen) return;
      if (this.time.now - this.openedAt < ACCEPT_DELAY) return;
      if (inChip(p)) {
        this.openDetail(c);
        return;
      }
      if (inBan(p)) {
        this.banPair(c);
        return;
      }
      onChoose();
    });

    // 布局数据（世界坐标，按最终位置）：测试脚本检查文字有没有越界 / 重叠
    const abs = (o, ox, oy) => ({ x: cx + o.x - o.width * o.scaleX * ox, y: y + o.y - o.height * o.scaleY * oy, w: o.width * o.scaleX, h: o.height * o.scaleY });
    this.layout.push({
      name: c.name, kind: c.kind, tagText: tag ? tag.text : null, descText: m.descText, hintText: hint ? hint.text : null, icon: icon ? icon.iconKind : 'glyph',
      card: { x: cx - CARD_W / 2, y: y - m.h / 2, w: CARD_W, h: m.h },
      title: abs(title, 0, 0.5), tag: tag && abs(tag, 0, 0.5), desc: abs(desc, 0, 0), hint: hint && abs(hint, 0, 0.5), chip: chip && abs(chip, 1, 0.5),
    });

    // 入场动画
    card.setAlpha(0).setY(y + 40);
    this.tweens.add({ targets: card, alpha: 1, y, duration: 240, delay: 80 + i * 70, ease: 'Cubic.easeOut' });
    return card;
  }

  // 卡面图标（容器，局部坐标 (x, 0)）；没有合适的图返回 null
  cardIcon(c, x) {
    const S = 100;
    if ((c.kind === 'weapon' && WEAPONS[c.id]) || (c.kind === 'fusion' && c.fusion && !(c.pairs && c.pairs.length > 1) && WEAPONS[c.id])) {
      const box = this.add.container(x, 0);
      const fusion = c.kind === 'fusion' ? c.fusion : null;
      if (fusion) {
        const k = fusion.key;
        if (this.textures.exists(`hud-frame-fusion@${k}`) && this.textures.exists(`hud-badge-fusion@${k}`)) this.bar.fusionTex[k] = { frame: `hud-frame-fusion@${k}`, badge: `hud-badge-fusion@${k}`, ready: true };
      }
      this.bar.fillSlot(box, { id: c.id, def: WEAPONS[c.id], level: fusion ? 5 : c.level, spec: null, fusion }, S, 'empty');
      box.iconKind = fusion ? 'fusion' : 'skill';
      return box;
    }
    if (c.kind === 'passive' && PASSIVE_ICON[c.id] && this.textures.exists('hud-passive-' + PASSIVE_ICON[c.id])) {
      const box = this.add.container(x, 0);
      box.add(this.add.image(0, 0, 'hud-passive-' + PASSIVE_ICON[c.id]).setDisplaySize(S - 8, S - 8));
      box.iconKind = 'passive';
      return box;
    }
    return null;
  }

  // 详情：完整说明，点任意处关闭
  openDetail(c) {
    this.armedTool = null;
    this.detailOpen = true;
    const cx = GAME_WIDTH / 2;
    const layer = [];
    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.85).setOrigin(0, 0).setInteractive();
    const v = this.viewOf(c);
    const extra = v.desc !== c.desc ? `\n\n${c.desc}` : '';
    const hints = [v.hint, v.detail].filter(Boolean).join('\n');
    const body = this.add.text(cx, GAME_HEIGHT / 2, `${c.name}\n\n${c.detail || v.desc}${extra}${hints ? `\n\n${hints}` : ''}`, {
      fontFamily: FONT, fontSize: '28px', color: CSS.uiText, lineSpacing: 10, align: 'left',
      wordWrap: { width: CARD_W - 40, useAdvancedWrap: true },
      backgroundColor: cssOf(HEX.uiPanel), padding: { x: 28, y: 24 },
    }).setOrigin(0.5);
    const tip = this.add.text(cx, body.y + body.height / 2 + 34, '点任意处返回', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0.5);
    layer.push(shade, body, tip);
    shade.on('pointerup', () => {
      layer.forEach((o) => o.destroy());
      this.time.delayedCall(0, () => { this.detailOpen = false; });
    });
    this.detailLayer = layer;
  }
}
