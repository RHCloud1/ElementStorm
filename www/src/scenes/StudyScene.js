// 元素研修（Codex D16，config/study.js）：主菜单「研修」进入，花金币逐阶强化九种元素的基础伤害。界面是功能占位（交给 Codex）。
// T-015（D18 §5）：上方先列三种材料的库存和来源；每个元素一行：等级 / 当前加成 / 下一步（升级或突破，写清花费和效果）。
//   未开放的突破（还没验证特性的元素、还没做演出的最终突破）置灰并写原因，点了不扣任何东西。
// T-047（D19 §B）：行首用元素图标、材料用 Codex resources-01 图标。点一行只打开详情（不扣费）：前后值、花费 / 持有 / 缺口、
//   材料首次产出分钟（config/endless.js firstTierMinute）、不能做的原因；详情里按「确认」才扣，扣完锁 0.4 秒防连点，
//   按下和抬起要在同一个按钮上（长按 / 滑出不算）；返回先关详情。
// ES-FARM-01（负责人 12-24）：Lv6～15 每级改用这个元素自己的碎片（主线地图掉）；行里写还有多少碎片，详情里写去哪张图拿。
// 测试脚本：scene.rows（纯数据）、scene.buy(el)（直接做，不经详情）、scene.select(el) / scene.detail / scene.confirm() / scene.closeDetail()、scene.msg。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { STUDY, STUDY_ELEMENTS, STUDY_MAX, studyLevel, studyBreaks, studyElBonus, studyNext, studyTraitMul, studyTraitText, studyPreview, STUDY_TRAITS } from '../config/study.js';
import { MATERIALS, firstTierMinute } from '../config/endless.js';
import { mapsFor, bestStageFor } from '../config/farm.js';
import { shardTex } from '../systems/shard-art.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { WEAPONS } from '../config/weapons.js';
import { baseDamage, skillOf } from '../systems/skill-numbers.js';
import { num } from '../core/num.js';
import { HUD_ELEMENT_FRAME, RES_FRAME } from './SkillBar.js';
import { buyMats } from './buy-mats.js';
import { pageBackdrop, takeOpts, goldTitle, calm } from './hub-kit.js';

const TOP = 352;
const ROW_H = 98;
const MAT_KEYS = ['essence', 'crystal', 'heart'];
const MAT_COLOR = { essence: '#8fd7ff', crystal: '#d4b8ff', heart: '#ff9a7a' };
const MAT_USE = { essence: 'Lv5 突破', crystal: 'Lv10 突破', heart: '最终突破' };
const LOCK_MS = 400; // 确认后多久不能再点
const cssOf = (hex) => '#' + hex.toString(16).padStart(6, '0');
const costText = (c) => [c.gold ? `${c.gold} 金` : '', c.shard ? `碎片 ${c.shard}` : '', ...MAT_KEYS.filter((m) => c[m]).map((m) => `${MATERIALS[m].short} ${c[m]}`)].filter(Boolean).join(' + ');

export class StudyScene extends Phaser.Scene {
  constructor() {
    super('Study');
  }

  init(data) {
    this.from = takeOpts(this, data).from || 'Menu'; // 从哪一页进来的，返回回哪一页
  }

  create() {
    const cx = GAME_WIDTH / 2;
    pageBackdrop(this);
    goldTitle(this, cx, 64, '元 素 研 修', 44);
    const back = this.add.text(20, 64, '‹ 返回', { fontFamily: FONT, fontSize: '26px', color: CSS.uiText, padding: { x: 16, y: 12 } })
      .setOrigin(0, 0.5).setDepth(60).setInteractive({ useHandCursor: true }); // 盖在详情遮罩上面：详情开着时返回 = 关详情
    this.press(back, () => { this.back(); });
    this.wallet = this.add.text(cx, 122, '', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0.5);
    // 材料库存 + 来源（T-015：研究院先显示三种材料与来源）
    const g = this.add.graphics();
    g.fillStyle(HEX.uiPanel, 0.95).fillRoundedRect(30, 150, GAME_WIDTH - 60, 160, 16);
    g.lineStyle(2, HEX.uiBorder, 1).strokeRoundedRect(30, 150, GAME_WIDTH - 60, 160, 16);
    this.matTexts = {};
    MAT_KEYS.forEach((m, i) => {
      const x = 30 + ((GAME_WIDTH - 60) / 3) * (i + 0.5);
      this.resIcon(m, x - 66, 202, 52);
      this.add.text(x - 34, 184, MATERIALS[m].name, { fontFamily: FONT, fontSize: '21px', color: MAT_COLOR[m] }).setOrigin(0, 0.5);
      this.matTexts[m] = this.add.text(x - 34, 220, '', { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: '#f2f5ff' }).setOrigin(0, 0.5);
      this.add.text(x, 254, MAT_USE[m], { fontFamily: FONT, fontSize: '17px', color: CSS.uiDim }).setOrigin(0.5);
    });
    const firstAt = MAT_KEYS.map((m) => `${MATERIALS[m].short} ${firstTierMinute(m)} 分钟起`).join('、');
    this.sourceText = this.add.text(cx, 284, `突破材料打无尽拿：${firstAt}　　碎片打主线地图拿`, { fontFamily: FONT, fontSize: '18px', color: '#c9d4ee' }).setOrigin(0.5);
    if (this.sourceText.width > GAME_WIDTH - 80) this.sourceText.setScale((GAME_WIDTH - 80) / this.sourceText.width);
    this.msgText = this.add.text(cx, 330, 'Lv1～5 每级伤害 +2%，Lv6～10 每级 +1%，要用这个元素的碎片；点一行看详情再确认', { fontFamily: FONT, fontSize: '18px', color: CSS.uiDim }).setOrigin(0.5);
    if (this.msgText.width > GAME_WIDTH - 60) this.msgText.setScale((GAME_WIDTH - 60) / this.msgText.width);
    this.msg = null;
    this.layer = [];
    this.detail = null;
    this.detailLayer = [];
    this.lockUntil = 0;
    this.matDialog = null;
    this.render();
  }

  // 返回：先关详情，再回进来的那一页（安卓返回键也走这里）
  back() {
    if (this.matDialog) this.matDialog.close();
    else if (this.detail) this.closeDetail(); else this.scene.start(this.from);
  }

  // 按下和抬起都在同一个对象上才算一次点击（滑出去 / 取消不算）
  press(obj, fn) {
    let armed = null;
    obj.on('pointerdown', (p) => { armed = p.downTime; });
    obj.on('pointerout', () => { armed = null; });
    obj.on('pointerup', (p) => { const ok = armed === p.downTime && !p.wasCanceled; armed = null; if (ok) fn(); });
  }

  /**
   * 碎片来源旁边的「去打 ›」：直接打开那张图的出征页（大纲第 12 章「一次十五分钟的回访」）
   * @module M08
   * @feature ES-STUDY-06
   * @owner Claude（规则 Codex 第 12 章）
   * @status REVIEW
   * @contract 只换页，不花东西、不开局；去打得开的图里掉这种碎片最多的那张，一张都没开就不出现
   * @depends config/farm.js bestStageFor, scenes/MenuScene.js
   * @verify tools/test/check-go-there.mjs
   * @evidence pending
   * @completed pending
   */
  goShard(stage, el, x, y) {
    const b = this.add.text(x, y, '去打 ›', { fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: '#1a1206', backgroundColor: '#ffd27a', padding: { x: 14, y: 8 } }).setOrigin(0.5).setDepth(53).setInteractive({ useHandCursor: true });
    this.press(b, () => { Sound.play('pick'); this.scene.start('Menu', { stage }); });
    this.detailLayer.push(b);
    this.detail.go = { stage, button: b };
  }

  resIcon(key, x, y, size) {
    if (!this.textures.exists('hud-resources')) return null;
    return this.add.image(x, y, 'hud-resources', RES_FRAME[key]).setDisplaySize(size, size);
  }

  // 做这个元素的下一步（升级 / 突破）；返回是否成功
  buy(el) {
    const r = Save.studyStep(el);
    Sound.play(r.ok ? 'coin' : 'pick');
    const name = (ELEMENTS[el] || MAIN_ELEMENTS[el]).name;
    this.msg = r.ok ? `${name}：${r.step.kind === 'break' ? r.step.label + '完成' : '升到 ' + r.step.label}` : `${name}：${r.reason}（没有扣除）`;
    this.render();
    return r.ok;
  }

  render() {
    for (const o of this.layer) o.destroy();
    this.layer = [];
    const mat = Save.data.materials || {};
    this.wallet.setText(`金币 ${Save.gold}　·　晶核 ${Save.cores}`);
    for (const m of MAT_KEYS) this.matTexts[m].setText(String(mat[m] || 0));
    if (this.msg) {
      this.msgText.setText(this.msg).setColor('#ffd27a').setScale(1);
      if (this.msgText.width > GAME_WIDTH - 60) this.msgText.setScale((GAME_WIDTH - 60) / this.msgText.width);
    }
    const cx = GAME_WIDTH / 2;
    this.rows = STUDY_ELEMENTS.map((el, i) => {
      const e = ELEMENTS[el] || MAIN_ELEMENTS[el];
      const lv = studyLevel(Save, el);
      const step = studyNext(Save, el);
      const bonus = studyElBonus(lv);
      const traitMul = studyTraitMul(Save, el);
      const y = TOP + i * ROW_H + ROW_H / 2;
      const bg = this.add.rectangle(cx, y, 660, ROW_H - 8, HEX.uiPanel, 0.95).setStrokeStyle(2, e.color, 0.6);
      const icon = this.add.image(cx - 296, y, 'hud-elements', HUD_ELEMENT_FRAME[el] ?? 0).setDisplaySize(56, 56);
      const name = this.add.text(cx - 260, y, e.name, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: cssOf(e.color) }).setOrigin(0, 0.5);
      const trait = STUDY_TRAITS[el] && traitMul > 1 ? `　特性 ${studyTraitText(el, lv)}` : ''; // 特性全名和条件在详情里
      const head = this.add.text(cx - 218, y - 16, `Lv ${lv}/${STUDY_MAX}　伤害 +${Math.round(bonus * 100)}%${trait}`, { fontFamily: FONT, fontSize: '23px', color: CSS.uiText }).setOrigin(0, 0.5);
      const subText = step.kind === 'max' ? '已全部完成' : step.enabled ? `下一步 ${step.label}：${step.effect}` : `${step.label}：${step.reason}`;
      const sub = this.add.text(cx - 218, y + 18, subText, { fontFamily: FONT, fontSize: '18px', color: step.enabled ? CSS.uiDim : '#ffb38a' }).setOrigin(0, 0.5);
      const maxSub = 300;
      if (sub.width > maxSub) sub.setScale(maxSub / sub.width);
      if (head.width > maxSub + 20) head.setScale((maxSub + 20) / head.width);
      const afford = step.enabled && (step.cost.gold || 0) <= Save.gold && MAT_KEYS.every((m) => (step.cost[m] || 0) <= (mat[m] || 0)) && (step.cost.shard || 0) <= Save.shards(el);
      const label = step.kind === 'max' ? '已满' : !step.enabled ? '未开放' : `${step.kind === 'break' ? '突破 · ' : ''}${costText(step.cost)}`;
      const own = lv >= STUDY.maxTier; // Lv5 起才用得上碎片，前面不写免得看花
      const btn = this.add.text(cx + 314, y - (own ? 14 : 0), label, {
        fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: afford ? CSS.gold : CSS.uiDim, backgroundColor: step.kind === 'break' && step.enabled ? '#2a1e3a' : '#1a1630', padding: { x: 12, y: 10 },
      }).setOrigin(1, 0.5);
      if (btn.width > 200) btn.setScale(200 / btn.width);
      const have = own ? [this.add.image(cx + 298, y + 27, shardTex(this, el)).setDisplaySize(28, 28), this.add.text(cx + 280, y + 27, `有碎片 ${Save.shards(el)}`, { fontFamily: FONT, fontSize: '18px', color: e.text || CSS.uiText }).setOrigin(1, 0.5)] : [];
      // 整行点开详情（不扣费）
      bg.setInteractive({ useHandCursor: true });
      this.press(bg, () => { if (!this.detail) this.select(el, true); });
      this.layer.push(bg, icon, name, head, sub, btn, ...have);
      return { el, level: lv, breaks: studyBreaks(Save, el), bonus, traitMul, next: { kind: step.kind, label: step.label, cost: step.cost, enabled: step.enabled, reason: step.reason || null }, afford, button: btn.text };
    });
  }

  // 详情：前后值、花费 / 持有 / 缺口、材料首次产出、原因；确认才扣
  select(el, fade = false) {
    this.closeDetail();
    const e = ELEMENTS[el] || MAIN_ELEMENTS[el];
    const lv = studyLevel(Save, el);
    const { step, lines } = studyPreview(Save, el);
    // 百分比看不出差多少 → 拿这个元素的起始技能举例（1 级、没有别的加成，ES-NUM-02）
    const sk = step.kind === 'tier' && lines[0] && lines[0].name === '伤害' ? skillOf(el) : null, b = sk && baseDamage(sk, 1);
    if (b) lines.push({ name: `1 级${WEAPONS[sk].name}${b.sec ? '每秒' : '每次'}`, before: num(b.v * (1 + studyElBonus(lv))), after: num(b.v * (1 + studyElBonus(step.level))) });
    const mat = Save.data.materials || {};
    const cost = [];
    if (step.cost.gold) cost.push({ key: 'gold', name: '金币', need: step.cost.gold, have: Save.gold });
    if (step.cost.shard) cost.push({ key: 'shard', name: `${e.name}碎片`, need: step.cost.shard, have: Save.shards(el) });
    for (const m of MAT_KEYS) if (step.cost[m]) cost.push({ key: m, name: MATERIALS[m].name, need: step.cost[m], have: mat[m] || 0 });
    for (const c of cost) c.gap = Math.max(0, c.need - c.have);
    const sources = cost.filter((c) => c.key !== 'gold').map((c) => (c.key === 'shard' ? { key: 'shard', maps: mapsFor(el) } : { key: c.key, minute: firstTierMinute(c.key) }));
    const afford = step.enabled && cost.every((c) => c.gap === 0);
    const reason = step.kind === 'max' ? '已经全部完成' : !step.enabled ? step.reason || '未开放' : !afford ? `还差 ${cost.filter((c) => c.gap > 0).map((c) => `${c.name} ${c.gap}`).join('、')}` : null;
    const d = this.detail = { el, level: lv, kind: step.kind, label: step.label, lines, cost, sources, enabled: step.enabled, afford, reason };

    const cx = GAME_WIDTH / 2;
    const L = this.detailLayer;
    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.62).setOrigin(0, 0).setDepth(50).setInteractive(); // 挡住底下的行
    L.push(shade);
    const top = 400, h = 620;
    const g = this.add.graphics().setDepth(51);
    g.fillStyle(HEX.uiPanel, 1).fillRoundedRect(40, top, GAME_WIDTH - 80, h, 20);
    g.lineStyle(3, e.color, 0.9).strokeRoundedRect(40, top, GAME_WIDTH - 80, h, 20);
    L.push(g);
    const T = (x, y, s, style, ox = 0) => { const t = this.add.text(x, y, s, { fontFamily: FONT, ...style }).setOrigin(ox, 0.5).setDepth(52); L.push(t); return t; };
    L.push(this.add.image(96, top + 56, 'hud-elements', HUD_ELEMENT_FRAME[el] ?? 0).setDisplaySize(72, 72).setDepth(52));
    T(144, top + 40, `${e.name}　Lv ${lv}/${STUDY_MAX}`, { fontSize: '32px', fontStyle: 'bold', color: cssOf(e.color) });
    const trait = STUDY_TRAITS[el];
    T(144, top + 78, `伤害 +${Math.round(studyElBonus(lv) * 100)}%${trait ? `　·　${trait.name} ${studyTraitText(el, lv)}` : ''}`, { fontSize: '21px', color: CSS.uiText });
    T(144, top + 107, '融合后的技能，伤害加成取两种元素的平均', { fontSize: '19px', color: CSS.uiDim }); // 大纲第 12 章「双元素显示实际继承」
    let y = top + 142;
    T(72, y, step.kind === 'max' ? '已全部完成' : `下一步：${step.kind === 'break' ? '' : '升到 '}${step.label}`, { fontSize: '25px', fontStyle: 'bold', color: CSS.uiAccent });
    y += 44;
    for (const ln of lines) {
      const s = ln.before !== '' ? `${ln.name}　${ln.before}　→　${ln.after}` : `${ln.name}：${ln.after}`;
      const t = T(88, y, s, { fontSize: '22px', color: '#f2f5ff' });
      if (t.width > GAME_WIDTH - 200) t.setScale((GAME_WIDTH - 200) / t.width);
      y += 36;
    }
    if (cost.length) {
      y += 10;
      T(72, y, '花费', { fontSize: '20px', color: CSS.uiDim });
      y += 38;
      for (const c of cost) {
        if (c.key === 'shard') L.push(this.add.image(100, y, shardTex(this, el)).setDisplaySize(42, 42).setDepth(52));
        else if (c.key !== 'gold') L.push(...[this.resIcon(c.key, 100, y, 40)].filter(Boolean).map((o) => o.setDepth(52)));
        else T(100, y, '金', { fontSize: '24px', fontStyle: 'bold', color: CSS.gold }, 0.5);
        T(132, y, `${c.name} ${c.need}　·　持有 ${c.have}${c.gap ? `　·　还差 ${c.gap}` : ''}`, { fontSize: '22px', color: c.gap ? '#ffb38a' : '#f2f5ff' });
        y += 46;
      }
    }
    for (const s of sources) {
      T(72, y, s.maps ? `${e.name}碎片：${s.maps.join('、')}，通关和打死精英、首领都给` : `${MATERIALS[s.key].name}：无尽挑战 ${s.minute} 分钟起按时长产出`, { fontSize: '19px', color: '#c9d4ee' });
      const stage = s.maps ? bestStageFor(el, Save.unlocked) : 0;
      if (stage) this.goShard(stage, el, GAME_WIDTH - 104, y); // 大纲第 12 章「从研修材料点进冰原」
      y += 32;
    }
    if (reason) T(72, Math.min(y + 8, top + h - 130), reason, { fontSize: '21px', color: '#ffb38a' });
    const by = top + h - 62;
    // 缺材料：这个按钮换成「补齐材料」，用晶核买（ES-MAT-01）；只缺金币不能买
    const gaps = Object.fromEntries(cost.filter((c) => c.key !== 'gold' && c.gap).map((c) => [c.key, c.gap]));
    const fill = step.enabled && Object.keys(gaps).length > 0, live = afford || fill;
    const ok = this.add.text(cx - 130, by, fill ? '补齐材料' : step.kind === 'break' ? '确认突破' : '确认升级', {
      fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: live ? '#1a1206' : '#6d6880', backgroundColor: live ? '#ffd27a' : '#2a2638', padding: { x: 26, y: 14 },
    }).setOrigin(0.5).setDepth(52);
    const close = this.add.text(cx + 130, by, '关闭', { fontFamily: FONT, fontSize: '26px', color: CSS.uiText, backgroundColor: '#1a1630', padding: { x: 36, y: 14 } }).setOrigin(0.5).setDepth(52);
    L.push(ok, close);
    d.button = ok.text;
    if (afford) { ok.setInteractive({ useHandCursor: true }); this.press(ok, () => this.confirm()); }
    if (fill) { ok.setInteractive({ useHandCursor: true }); this.press(ok, () => buyMats(this, el, gaps, () => { this.render(); this.select(el); })); }
    close.setInteractive({ useHandCursor: true });
    this.press(close, () => this.closeDetail());
    if (fade && !calm()) { for (const o of L) o.setAlpha(0.02); this.tweens.add({ targets: L.slice(), alpha: 1, duration: 150, ease: 'Quad.easeOut' }); }
    return d;
  }

  // 详情里的确认：能做才扣，扣完刷新详情到下一步，锁 LOCK_MS 防连点
  confirm() {
    const d = this.detail;
    if (!d || !d.afford || this.time.now < this.lockUntil) return false;
    this.lockUntil = this.time.now + LOCK_MS;
    const ok = this.buy(d.el);
    this.select(d.el);
    return ok;
  }

  // 充值到账（main.js）
  onCores() {
    this.render();
  }

  closeDetail() {
    for (const o of this.detailLayer) o.destroy();
    this.detailLayer = [];
    this.detail = null;
  }
}
