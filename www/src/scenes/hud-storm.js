// 风暴量表（T-115，试验）：经验槽下面一条细槽。左边领先的元素和点数，槽是充能，右边现在能不能出风眼；点一下看共鸣从哪来。
/**
 * @module M12
 * @feature ES-STORM-04
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 没打开试验 / 还没开始充能时不显示；只读 Storm 和 ResonanceSystem；说明自己关，不暂停
 * @depends M03/Storm, M03/ResonanceSystem.sources rank
 * @verify tools/test/check-storm.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT, GAME_WIDTH } from '../config/game.js';
import { STORM, STORMS } from '../config/storm.js';
import { elInfo } from '../systems/storm.js';

const fitText = (t, w) => t.setScale(Math.min(1, w / t.width));
const W = 236, H = 12, Y = 134;

// 每一点共鸣从哪来，一种元素一行，点数多的在前
export function sourceLines(res, main) {
  return res.rank(main).map(({ el, n }) => {
    const by = {};
    for (const s of res.sources[el] || []) by[s.why] = (by[s.why] || 0) + s.n;
    return { el, n, text: `${elInfo(el).name} ${n}：${Object.entries(by).map(([why, k]) => `${why} ${k}`).join('、')}` };
  });
}

export class StormGauge {
  constructor(hud) {
    this.hud = hud;
    const st = { fontFamily: FONT, fontStyle: 'bold' };
    this.g = hud.add.graphics();
    this.name = hud.add.text(-W / 2 - 10, 0, '', { ...st, fontSize: '21px' }).setOrigin(1, 0.5).setStroke('#0a0814', 4);
    this.side = hud.add.text(W / 2 + 10, 0, '', { ...st, fontSize: '19px', color: '#dfe6f7' }).setOrigin(0, 0.5).setStroke('#0a0814', 4);
    this.box = hud.add.container(GAME_WIDTH / 2, Y + (hud.topDy || 0), [this.g, this.name, this.side]).setVisible(false);
    this.tip = hud.add.text(GAME_WIDTH / 2, this.box.y + 26, '', { ...st, fontSize: '20px', color: '#eaf0ff', lineSpacing: 8, backgroundColor: '#0d1526ee', padding: { x: 18, y: 12 } }).setOrigin(0.5, 0).setDepth(5).setVisible(false);
    this.tipT = 0;
    this.sig = '';
    hud.bindTap(this.box, { w: W + 40, h: 52 }, () => this.toggle(), this.name);
  }

  toggle() {
    const s = this.hud.gs.storm;
    if (this.tip.visible) { this.tip.setVisible(false); return; }
    const lines = sourceLines(this.hud.gs.resonance, s.main).slice(0, 4).map((l) => l.text);
    this.tip.setText([...lines, this.rule(s)].join('\n')).setVisible(true);
    const w = this.tip.width, k = Math.min(1, 670 / w);
    this.tip.setScale(k);
    this.tipT = 6;
  }

  rule(s) {
    const l = s.target();
    if (!l) return '';
    if (l.n < STORM.tier) return `${elInfo(l.el).name}到 ${STORM.tier} 点才会刮风暴，祭坛和融合、觉醒都能加`;
    return STORMS[l.el] ? `充满后出现「${STORMS[l.el].name}」风眼：${STORMS[l.el].tip}` : `${elInfo(l.el).name}的风暴还没做，现在有电、冰、暗`;
  }

  update(dt) {
    const s = this.hud.gs && this.hud.gs.storm, on = !!s && s.on && s.state !== 'off';
    if (this.box.visible !== on) this.box.setVisible(on);
    if (this.hud.resText && this.hud.resText.visible === on) this.hud.resText.setVisible(!on); // 左边那行共鸣和量表挤在一起：有量表就收起来，点量表能看全
    if (!on) { if (this.tip.visible) this.tip.setVisible(false); return; }
    if (this.tip.visible && (this.tipT -= dt) <= 0) this.tip.setVisible(false);
    const a = s.act, o = s.eye, l = a || o ? null : s.target();
    const el = a ? a.el : o ? o.el : l && l.el, n = a ? a.tier : o ? o.tier : l ? l.n : 0;
    const k = a ? Math.max(0, a.left / a.dur) : s.charge / STORM.need;
    const side = a ? `${STORMS[el].name} ${Math.ceil(Math.max(0, a.left))}` : o ? `风眼 ${Math.ceil(o.life)}` : s.state === 'gap' ? `${Math.ceil(s.t)} 秒后再出` : n < STORM.tier ? `差 ${STORM.tier - n} 点` : STORMS[el] ? STORMS[el].name : '风暴还没做';
    const sig = `${el}|${n}|${Math.round(k * W)}|${side}|${s.state}`;
    if (sig === this.sig) return;
    this.sig = sig;
    const i = elInfo(el), g = this.g, full = k >= 1 || a;
    this.name.setText(`${i.name} ${n}`).setColor(i.css || '#ffffff');
    this.side.setText(side);
    fitText(this.side, 200);
    g.clear();
    g.fillStyle(0x0a1022, 0.85).fillRoundedRect(-W / 2, -H / 2, W, H, H / 2);
    if (k > 0.02) g.fillStyle(i.color, full ? 1 : 0.85).fillRoundedRect(-W / 2 + 2, -H / 2 + 2, Math.max(H - 4, (W - 4) * k), H - 4, (H - 4) / 2);
    g.lineStyle(2, full ? i.core : 0xc9a86a, full ? 1 : 0.7).strokeRoundedRect(-W / 2, -H / 2, W, H, H / 2);
  }
}
