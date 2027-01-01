// 圣器页（ES-REGALIA-01.ui）：九件白色圣器。主界面出战按钮上面的「圣器」和「技能」页右上角进来；点一件先并排看现在的和新的，再换上。
// 只有试验「圣器」打开时才有入口。图是 Codex 的九张普通圣器（T-162）；没加载出来就退回元素图标。
// openCompare(元素) / wear(元素) 给测试脚本直接调用。
import { GAME_WIDTH as W, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { MAIN_ACTIVES } from '../config/actives.js';
import { MAIN_WEAPONS, unlockText, equippedMain, mainDef } from '../config/mains.js';
import { CHARACTERS, equippedChar } from '../config/characters.js';
import { REGALIA, REGALIA_BONUS, REGALIA_IDS, regaliaArt } from '../config/regalia.js';
import { Regalia } from '../systems/regalia.js';
import { Save } from '../systems/save.js';
import { Sound } from '../systems/sound.js';
import { HUD_ELEMENT_FRAME } from './SkillBar.js';
import { panel } from './StormTitle.js';
import { wrapChars } from './CharacterSelectScene.js';
import { hubIcon } from './hub-icons.js';
import { GOLD, readable, fit, tapper, pageBackdrop, pageHeader, backButton, goldTitle, goldButton, stateTag, dialogFrame, closeText, closeOut } from './hub-kit.js';

const ROW_W = 660, ROW_H = 104, GAP = 8, TOP = 252;
const elOf = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el];
const secs = (n) => (n < 10 ? +n.toFixed(1) : Math.round(n));
const pct = (n) => `${Math.round(n * 100)}%`;

/**
 * 圣器页
 * @module M12
 * @feature ES-REGALIA-01.ui
 * @owner Claude（设计 Codex 大纲第 9 章，T-159）
 * @status REVIEW
 * @contract 换之前一定先看到现在的和新的两边；没解锁的写怎么解锁、不能换；返回键先关弹窗，再回进来的那一页
 * @depends systems/regalia.js, config/regalia.js, scenes/hub-kit.js
 * @verify tools/test/check-regalia.mjs
 * @evidence pending
 * @completed pending
 */
export class RegaliaScene extends Phaser.Scene {
  constructor() { super('Regalia'); }

  init(data) { this.from = (data && data.from) || 'Menu'; }

  // 进这一页才读图，不占开机时间；读过的不再读
  preload() {
    for (const el of REGALIA_IDS) if (!this.textures.exists(regaliaArt(el))) this.load.image(regaliaArt(el), `assets/regalia/${el}.png`);
  }

  create() {
    this.box = null;
    this.char = equippedChar(Save);
    this.main = equippedMain(Save);
    Regalia.sync();
    pageBackdrop(this);
    pageHeader(this);
    backButton(this, () => this.back());
    goldTitle(this, W / 2, 138, '圣 器', 46);
    this.say(this, W / 2, 206, `圣器决定主动按钮，可以和起始元素不同系；强度看起始技能的等级\n每个角色各记各的 · 现在是「${CHARACTERS[this.char].name}」`, 20, '#aebbd4').setOrigin(0.5).setAlign('center').setLineSpacing(6);
    const worn = Regalia.worn(this.char, this.main);
    this.rows = MAIN_WEAPONS.map((m, i) => this.row(m, TOP + i * (ROW_H + GAP) + ROW_H / 2, m.el === worn));
  }

  say(s, x, y, str, size, color, bold = false) {
    return this.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color }).setOrigin(0, 0.5);
  }

  // 菱形金框里放圣器；深色的几件垫一点本元素的光才看得清。没有图就放元素图标
  icon(x, y, el, size, open = true) {
    const g = this.add.graphics({ x, y }), r = size * 0.62;
    g.fillStyle(0x0a1226, 0.9).lineStyle(2.5, open ? GOLD : HEX.uiBorder, open ? 0.95 : 0.6);
    g.beginPath().moveTo(0, -r).lineTo(r, 0).lineTo(0, r).lineTo(-r, 0).closePath().fillPath().strokePath();
    const art = regaliaArt(el);
    if (this.textures.exists(art)) {
      const glow = this.add.image(x, y, 'glow').setTint(elOf(el).color).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(size * 1.15, size * 1.15).setAlpha(open ? 0.38 : 0.12);
      return [g, glow, this.add.image(x, y, art).setDisplaySize(size * 1.28, size * 1.28).setAlpha(open ? 1 : 0.5)];
    }
    return [g, this.add.image(x, y, 'hud-elements', HUD_ELEMENT_FRAME[el]).setDisplaySize(size * 0.72, size * 0.72).setAlpha(open ? 1 : 0.35)];
  }

  row(m, y, using) {
    const it = REGALIA[m.el], a = MAIN_ACTIVES[it.skill], E = elOf(m.el), open = Regalia.owned(m.el), left = -ROW_W / 2, room = ROW_W - 116 - 156;
    const c = this.add.container(W / 2, y), color = using ? GOLD : open ? E.color : HEX.uiBorder;
    const bg = panel(this, ROW_W, ROW_H, using ? 0x18254f : 0x0c1530, open ? 0.97 : 0.7, 18).setStrokeStyle(using ? 4 : 2, color, using ? 1 : 0.7);
    c.add([bg, ...this.icon(left + 56, 0, m.el, 76, open)]);
    if (!open) c.add(this.add.image(left + 88, 30, hubIcon(this, 'lock')).setDisplaySize(30, 30)); // 锁放角上，不挡造型
    c.add(fit(this.say(this, left + 112, -28, it.name, 29, open ? CSS.uiText : CSS.uiDim, true), room));
    c.add(fit(this.say(this, left + 112, 6, `${E.name} · 主动「${a.name}」· 冷却 ${secs(a.act.cd * Regalia.cd(m.el, this.main))} 秒`, 20, open ? readable(E.color) : CSS.uiDim, true), room));
    c.add(fit(this.say(this, left + 112, 35, open ? it.use : unlockText(m), 19, open ? '#aebbd4' : CSS.uiAccent, !open), room));
    if (open) c.add(stateTag(this, ROW_W / 2 - 78, 0, 120, using ? 'using' : 'own'));
    c.setSize(ROW_W, ROW_H).setAlpha(open ? 1 : 0.75);
    if (open) tapper(c.setInteractive({ useHandCursor: true }), () => { if (!this.box) this.openCompare(m.el); }, bg, color);
    return { el: m.el, open, using, box: c };
  }

  // 现在的和新的并排；点的就是现在这件 = 只看说明
  openCompare(el) {
    const cur = Regalia.worn(this.char, this.main), same = el === cur, H = same ? 620 : 700, own = (mainDef(this.main) || {}).el;
    Sound.play('pick');
    const { layer, cx, top, w } = dialogFrame(this, H, same ? '现在用的圣器' : '换这件圣器？');
    this.box = layer;
    const cw = same ? w - 60 : (w - 72) / 2, put = (k, x, tag, tagColor) => {
      const it = REGALIA[k], a = MAIN_ACTIVES[it.skill], E = elOf(k), ch = H - 270, cy = top + 96 + ch / 2, add = (o) => { layer.add(o); return o; };
      add(panel(this, cw, ch, 0x0c1530, 0.97, 18).setStrokeStyle(k === el && !same ? 3 : 2, k === el ? GOLD : HEX.uiBorder, 0.9).setPosition(x, cy));
      const y = cy - ch / 2, line = (dy, str, size, color, bold) => add(fit(this.say(this, x, y + dy, str, size, color, bold).setOrigin(0.5), cw - 24));
      line(28, tag, 20, tagColor, true);
      this.icon(x, y + 92, k, 76).forEach(add);
      line(162, it.name, 28, CSS.uiText, true);
      line(198, `主动「${a.name}」`, 23, readable(E.color), true);
      line(230, `冷却 ${secs(a.act.cd * Regalia.cd(k, this.main))} 秒${k === own ? '（同系 -' + pct(REGALIA_BONUS.cd) + '）' : ''}`, 21, '#dbe4f8');
      line(260, `${E.name}伤害 +${pct(REGALIA_BONUS.dmg)}`, 21, '#dbe4f8');
      const t = add(this.add.text(x, y + 284, '', { fontFamily: FONT, fontSize: '20px', color: '#aebbd4', lineSpacing: 5, align: 'center'}).setOrigin(0.5, 0));
      t.setText(wrapChars(t, a.desc, cw - 32));
      if (t.height > ch - 296) t.setScale((ch - 296) / t.height);
    };
    if (same) put(el, cx, '使用中', '#9fe8b8');
    else { put(cur, cx - cw / 2 - 6, '现在', '#aebbd4'); put(el, cx + cw / 2 + 6, '换成', CSS.gold); }
    if (!same) {
      const b = goldButton(this, cx, top + H - 124, 320, 78, '换 上', { size: 34 });
      tapper(b.setInteractive({ useHandCursor: true }), () => this.wear(el));
      layer.add(b);
      layer.go = b;
    }
    closeText(this, layer, cx, top + H - 46, () => this.shut());
  }

  wear(el) {
    if (!Regalia.wear(this.char, el)) return false;
    Save.flush();
    Sound.play('pick');
    this.scene.restart({ from: this.from });
    return true;
  }

  shut() {
    if (!this.box) return;
    closeOut(this, this.box);
    this.box = null;
  }

  // 安卓返回键也走这里
  back() {
    if (this.box) { this.shut(); return; }
    this.scene.start(this.from);
  }
}
