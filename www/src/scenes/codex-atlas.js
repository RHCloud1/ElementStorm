// 图鉴详情的三个弹窗（ES-CODEX-02 试验，数据在 systems/atlas.js）：点怪物、点元素、点反应。CodexScene 用它们，弹窗挂在 s.bookBox 上。
// 测试脚本：s.atlasHits（按钮）、s.atlasInfo（这一页的纯数据）。
/**
 * @module M07
 * @feature ES-CODEX-02.v
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只画，不改存档；没发现的只画线索；「去训练场」走 Game 的 training + kit，不耗能量、不动进行中的一局
 * @depends M11/atlas, M07/CodexScene hub-kit, M12/training.wear
 * @verify tools/test/check-atlas.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { ENEMIES } from '../config/enemies.js';
import { artFor } from '../config/world-art.js';
import { Sound } from '../systems/sound.js';
import { Trials } from '../systems/trials.js';
import { Save } from '../systems/save.js';
import { Atlas, elInfo } from '../systems/atlas.js';
import { dialogFrame, closeOut, closeText, darkButton, goldButton, tapper, fit } from './hub-kit.js';
import { HUD_ELEMENT_FRAME, fusionIcon } from './SkillBar.js';
import { wrapChars } from './CharacterSelectScene.js';
import { lootOn } from '../systems/loot-plan.js';
import { whereBox } from './loot-view.js';

const DIM = '#aebbd4', LINE = '#dbe4f8';

function open(s, h, title, color, titleColor) {
  if (s.bookBox) s.bookBox.destroy();
  const f = dialogFrame(s, h, title, { color, titleColor });
  s.bookBox = f.layer;
  s.atlasHits = {};
  const L = f.cx - f.w / 2 + 34;
  f.say = (x, y, str, size, col, { ox = 0, bold = false, max = 0 } = {}) => { const t = s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color: col }).setOrigin(ox, 0.5); if (max) fit(t, max); f.layer.add(t); return t; };
  f.head = (y, str) => f.say(L, y, str, 21, DIM);
  f.icon = (x, y, el, size, a = 1) => { if (HUD_ELEMENT_FRAME[el] !== undefined) f.layer.add(s.add.image(x, y, 'hud-elements', HUD_ELEMENT_FRAME[el]).setDisplaySize(size, size).setAlpha(a)); };
  f.L = L;
  f.close = () => closeText(s, f.layer, f.cx, f.top + h - 50, () => { closeOut(s, f.layer); s.bookBox = null; });
  return f;
}

const train = (s, kit) => { Sound.play('pick'); s.scene.start('Game', { stage: Math.min(Save.data.lastStage || 1, Save.unlocked), main: kit.main, training: true, kit }); };

export function openEnemy(s, id) {
  const d = Atlas.enemy(id);
  if (!d) return;
  s.atlasInfo = d;
  const h = 560 + d.how.length * 38 + (d.fell ? 40 : 0), f = open(s, h, d.name, d.boss ? 0xffb35c : 0x7f8aa8), { cx, top, w, L } = f;
  const def = ENEMIES[id], art = artFor(s, def.art || def.texture, def.texture);
  if (s.textures.exists(art.key)) { const im = s.add.image(L + 62, top + 168, art.key), k = 116 / Math.max(im.width, im.height); f.layer.add(im.setScale(k)); }
  f.say(L + 146, top + 122, d.maps.length ? d.maps.join('、') : '不在固定的图里', 22, LINE, { max: w - 220 });
  const chips = (y, name, rows, col) => {
    f.say(L + 146, y, name, 23, col, { bold: true });
    if (!rows.length) { f.say(L + 196, y, '没有', 22, DIM); return; }
    rows.slice(0, 4).forEach((r, i) => { const x = L + 210 + i * 104; f.icon(x, y, r.el, 34); f.say(x + 22, y, r.text.replace(/^\S+ /, ''), 20, col); });
  };
  chips(top + 168, '怕', d.good, '#8ff0a8');
  chips(top + 214, '抗', d.bad, '#ffa593');
  let y = top + 276;
  f.head(y, '怎么对付');
  for (const line of d.how) f.say(L, (y += 38), `· ${line}`, 22, LINE, { max: w - 68 });
  f.head((y += 56), '上次倒在它手里');
  f.say(L, (y += 38), d.fell ? d.fell.text : '还没有过', 23, d.fell ? '#ffc9b8' : LINE, { max: w - 68, bold: !!d.fell });
  if (d.fell) f.say(L, (y += 38), d.fell.more, 20, DIM, { max: w - 68 });
  f.close();
}

export function openReaction(s, id) {
  const d = Atlas.reaction(id);
  s.atlasInfo = d;
  const f = open(s, 250 + d.lines.length * 46, d.name, 0x7f8aa8, d.found ? d.css : CSS.uiDim);
  d.lines.forEach((line, i) => f.say(f.cx, f.top + 122 + i * 46, line, 24, i === d.lines.length - 1 && d.found ? DIM : LINE, { ox: 0.5, max: f.w - 60 }));
  f.close();
}

// 合成过的融合（ES-CODEX-03）：说明 + 两种借法，成品一局、没融合的两项一局，自己比
export function openFusion(s, key) {
  const d = Atlas.fusion(key);
  if (!d) return;
  s.atlasInfo = d;
  const f = open(s, 640, d.name, 0xf0cd8a, CSS.gold), { cx, top, w } = f, [a, b] = d.els.map((el) => elInfo(el).name);
  f.layer.add(fusionIcon(s, key, d.els, 108).map((im) => im.setPosition(cx, top + 150)));
  f.say(cx, top + 232, `${a} + ${b}`, 24, LINE, { ox: 0.5, bold: true });
  const t = s.add.text(cx, top + 318, d.desc, { fontFamily: FONT, fontSize: '23px', color: LINE, align: 'center', lineSpacing: 8 }).setOrigin(0.5);
  f.layer.add(t.setText(wrapChars(t, d.desc, w - 80)));
  const go = goldButton(s, cx, top + 436, w - 160, 76, '带成品去训练场', { size: 28 });
  tapper(go.setInteractive({ useHandCursor: true }), () => train(s, { main: d.main, els: d.els, goals: [{ k: 'fusion', id: key }] }));
  const two = darkButton(s, cx, top + 522, w - 160, 62, `带没融合的${a}和${b}去比`, { size: 24 });
  tapper(two.setInteractive({ useHandCursor: true }), () => train(s, { main: d.main, els: d.els, goals: [] }));
  f.layer.add([go, two]);
  s.atlasHits.train = go;
  s.atlasHits.apart = two;
  s.atlasHits.desc = t;
  f.close();
}

export function openElement(s, el) {
  const d = Atlas.element(el), info = elInfo(el);
  s.atlasInfo = d;
  const f = open(s, 880, `${info.name}`, info.color, info.css), { cx, top, w, L } = f;
  f.head(top + 104, '和别的元素合成');
  d.recipes.forEach((r, i) => {
    const x = L + (i % 2) * 304, y = top + 152 + Math.floor(i / 2) * 52;
    f.icon(x + 18, y, r.with, 38, r.found ? 1 : 0.55);
    f.say(x + 46, y, `${elInfo(r.with).name} → ${r.name}`, 23, r.found ? LINE : '#7f8aa8', { max: 250, bold: r.found });
  });
  let y = top + 152 + Math.ceil(d.recipes.length / 2) * 52 + 8;
  f.head(y, '觉醒二选一');
  f.say(L + 130, y, d.wakes.map((c) => c.name).join('　或　'), 23, LINE, { max: w - 210 });
  f.head((y += 50), '能碰出的反应');
  const rs = d.reactions;
  f.say(L, y + 40, rs.length ? rs.map((r) => (r.found ? r.name : `？（${r.hint}）`)).join('、') : '没有直接的反应，靠伤害和配合', 22, LINE, { max: w - 68 });
  y += 92;
  f.head(y, '碰上这种敌情合适');
  f.say(L + 200, y, d.intel.length ? d.intel.join('、') : '不挑', 23, LINE);
  const h = top + 880;
  const go = goldButton(s, cx, h - 206, w - 160, 80, `带满级的${info.name}去训练场`, { size: 28 });
  tapper(go.setInteractive({ useHandCursor: true }), () => train(s, { main: d.skill, els: [el], goals: [] }));
  f.layer.add(go);
  s.atlasHits.train = go;
  const quiz = d.quiz && Trials.picked().includes('quiz'), farm = lootOn(); // 「去哪刷」（ES-LOOT-01 试验）：看完关掉还回到这一页
  if (farm) {
    const b = darkButton(s, quiz ? cx + 132 : cx, h - 116, quiz ? 248 : w - 160, 60, `去哪刷${info.name}核心`, { size: 24 });
    b.setSize(b.width, 80);
    tapper(b.setInteractive({ useHandCursor: true }), () => {
      Sound.play('pick');
      s.bookBox.destroy();
      const box = whereBox(s, el, {
        go: (n) => { s.registry.set('codex-at', { tab: s.tab, page: s.page }); s.registry.set('hub-note', `选好了第 ${n} 关，还没开战`); s.scene.start('Menu', { stage: n }); },
        onClose: () => { s.bookBox = null; s.whereBox = null; openElement(s, el); },
      });
      s.whereBox = box;
      s.bookBox = { destroy: () => box.layer.destroy(), get active() { return box.layer.active; } };
    });
    f.layer.add(b);
    s.atlasHits.where = b;
  }
  if (quiz) {
    const q = darkButton(s, farm ? cx - 132 : cx, h - 116, farm ? 248 : w - 160, 60, '做这一系的试炼题', { size: 24 });
    tapper(q.setInteractive({ useHandCursor: true }), () => { Sound.play('pick'); s.scene.start('Game', { quiz: d.quiz }); });
    f.layer.add(q);
    s.atlasHits.quiz = q;
  } else if (!farm) f.say(cx, h - 116, '怪不会伤到你，打多久都行', 20, DIM, { ox: 0.5 });
  f.close();
}

// 收藏的构筑借去训练场：成品直接做好，关掉的目标不带
export function borrow(s, b) {
  train(s, { main: b.main, els: b.els.slice(), goals: b.goals.filter((g) => !g.off).map((g) => ({ k: g.k, id: g.id })) });
}
