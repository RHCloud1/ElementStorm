import { FONT } from '../config/game.js';
import { PASSIVES } from '../config/upgrades.js';
import { RELICS } from '../config/relics.js';
import { awakenDef } from '../config/mains.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { ownedFrame } from '../config/skill-frame.js';

const colorOf = n => '#' + n.toString(16).padStart(6, '0');
const elName = id => (ELEMENTS[id] || MAIN_ELEMENTS[id])?.name || '';
function labelRaw(scene, x, y, text, size, color, max, bold = false) {
  const t = scene.add.text(x, y, text, { fontFamily: FONT, fontSize: size + 'px',
    fontStyle: bold ? 'bold' : 'normal', color }).setOrigin(0, 0.5);
  if (t.width > max) t.setScale(max / t.width);
  return t;
}

/** @module M07 @feature ES-LOADOUT-01 @owner Codex @status REVIEW
 * @contract 只读本局技能。起始技能单列，显示融合来源与觉醒名，暂停时列出被动。
 * @verify tools/test/check-draft.mjs
 */
export function drawLoadout(scene, gs, y, expanded = false, page = 0) {
  // T-024A：六项以上分页（无尽第七、八项）。换页时销毁这次画的对象再重画，不碰选卡
  const made = [];
  const track = (o) => { made.push(o); return o; };
  const label = (sc, x, yy, text, size, color, max, bold = false) => track(labelRaw(sc, x, yy, text, size, color, max, bold));
  const w = gs.weapons;
  const main = w.mainInst;
  const others = [...w.owned.values()].filter(i => i !== main);
  const passive = [...gs.upgrades.passives];
  const pages = Math.max(1, Math.ceil(others.length / 6));
  page = ((page % pages) + pages) % pages;
  const shownOthers = others.slice(page * 6, page * 6 + 6);
  const rows = Math.ceil(Math.min(6, others.length) / 3);
  const h = 78 + (rows || 1) * 60 + (expanded ? 128 : 0);
  const panel = track(scene.add.graphics());
  panel.fillStyle(0x0c1325, 0.98).fillRoundedRect(40, y, 640, h, 18);
  panel.lineStyle(2, 0x35415b).strokeRoundedRect(40, y, 640, h, 18);
  label(scene, 62, y + 36, '主技', 22, '#e4bb71', 60, true);
  const form = main?.awaken ? awakenDef(main.id, main.route, main.awaken - 1, !!main.legacyForm)?.name : main?.spec ? main.spec.name : main?.fusion ? main.fusion.name : '';
  const name = main ? main.def.name + '  Lv.' + main.level + (form ? ' · ' + form : '') : '未装备';
  label(scene, 130, y + 36, name, 26, '#fff0c7', 360, true);
  if (pages > 1) {
    const pg = label(scene, 506, y + 36, `第 ${page + 1}/${pages} 页 ›`, 21, '#ffd788', 155, true);
    pg.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      for (const o of made) o.destroy();
      drawLoadout(scene, gs, y, expanded, page + 1);
    });
    scene.loadoutPage = page; // 测试脚本读取
  } else label(scene, 506, y + 36, '升级中 ' + gs.upgrades.learningCount() + ' 项', 21, '#afbedb', 155);
  if (!others.length) label(scene, 62, y + 96, '尚未学习副技能 · 两个满级技能可融合', 23, '#a4b6d5', 580);
  shownOthers.forEach((inst, i) => {
    const x = 54 + (i % 3) * 206, cy = y + 96 + Math.floor(i / 3) * 60;
    const col = inst.palette.color;
    panel.fillStyle(col, 0.12).fillRoundedRect(x, cy - 24, 198, 48, 9);
    panel.lineStyle(3, ownedFrame(inst), 1).strokeRoundedRect(x, cy - 24, 198, 48, 9); // 等级色外框（T-099）
    const fusion = inst.fusion;
    const src = fusion ? fusion.els.map(elName).join('') : '';
    label(scene, x + 9, cy, fusion?.name || inst.def.name, 23, colorOf(inst.palette.core || col), 116, true);
    label(scene, x + 133, cy, fusion ? src : inst.spec ? (inst.spec.active ? '主动·' + inst.spec.short : '觉·' + inst.spec.name) : inst.level >= w.maxLevel(inst.id) ? '满级' : 'Lv.' + inst.level, 20, fusion || inst.spec ? '#ffd788' : '#d6e1ff', 60); // inst.spec：普通专精名（ES-SPEC-01）
  });
  if (!expanded) return;
  const top = y + h - 110;
  panel.fillStyle(0x33405e).fillRect(60, top - 10, 600, 1);
  label(scene, 62, top + 13, '被动能力  ' + passive.length, 21, '#a8bad8', 300);
  // 遗物（ES-RELIC-01，Claude 加）：被动标题右边一行名字
  const relics = gs.relics ? gs.relics.owned.map((id) => RELICS[id].name) : [];
  if (relics.length) label(scene, 300, top + 13, '遗物  ' + relics.join(' · '), 21, '#d4b8ff', 360);
  passive.forEach(([id, lv], i) => label(scene, 62 + (i % 4) * 151, top + 49 + Math.floor(i / 4) * 34,
    PASSIVES[id].name + ' ' + lv, 22, '#e4eafa', 146));
}
