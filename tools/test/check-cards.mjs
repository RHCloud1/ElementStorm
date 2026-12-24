// ES-UI-01：升级卡排版回归（设计指导 §4）。遍历全部普通 / 觉醒（含二选一和形态卡）/ 融合 / 被动 / 药水卡，
// 每三张一组打开升级界面，读 LevelUpScene.layout（世界坐标）检查：卡片在屏幕内、互不重叠；标题 / 标签 / 正文 / 提示 / 详情都在卡内；
// 正文和底行（提示、详情）不相交；提示和详情不相交。截图：最长的一组 + 形态面板，分别在 360×640、405×720、360×800（窄长屏）。
// 用法（CI：tools/test/ci.sh）：node check-cards.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M10
 * @feature ES-UI-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 所有卡片文字边界互不相交、不越出卡片和屏幕；失败时输出截图
 * @depends M07/LevelUpScene.layout
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'); });
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').player, null, { timeout: 20000 });

// 生成全部卡片（和 UpgradeSystem 的选项结构一致），提示一律给最长的情况
const total = await page.evaluate(async () => {
  const { WEAPONS } = await import('./src/config/weapons.js');
  const { PAIRS } = await import('./src/config/fusions.js');
  const { PASSIVES, PASSIVE_MAX_LEVEL } = await import('./src/config/upgrades.js');
  const { MAIN_WEAPONS } = await import('./src/config/mains.js');
  const { ELEMENTS, MAIN_ELEMENTS } = await import('./src/config/elements.js');
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {};
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  const elc = (k) => ELEMENTS[k] || MAIN_ELEMENTS[k];
  const cards = [];
  const longHint = '本关增强 +30% · 可触发 融化 · 蒸发 · 超载 · 扩散';
  for (const [id, def] of Object.entries(WEAPONS)) {
    if (def.hidden) continue;
    const color = elc(def.element || def.mainElement).color;
    (def.pureLevels || def.levels).forEach((lv, i) => cards.push({ kind: 'weapon', id, level: i + 1, isNew: i === 0, name: def.name, desc: i === 0 ? def.desc : lv.desc, color, icon: def.icon, hint: i === 0 ? longHint : null }));
  }
  for (const [id, def] of Object.entries(PASSIVES)) {
    for (let l = 1; l <= PASSIVE_MAX_LEVEL; l++) cards.push({ kind: 'passive', id, level: l, isNew: l === 1, name: def.name, desc: def.levelDesc(l), color: def.color, icon: def.name[0] });
  }
  for (const p of PAIRS) {
    if (p.reserved) continue;
    const c = elc(p.els[1]).color;
    cards.push({ kind: 'fusion', id: p.host, level: 0, name: p.name, desc: p.desc, color: c, icon: elc(p.els[1]).name, hint: p.result ? '旋风 + 潮汐环 合成新技能' : '烈焰喷射 吸收 连锁闪电（消耗）' });
  }
  // 觉醒：每条路线每一档 + 正式流程生成的二选一卡
  const up = gs.upgrades;
  const w = gs.weapons;
  for (const m of MAIN_WEAPONS) {
    const routes = [m.awaken, ...(m.alt ? [m.alt.awaken] : [])];
    for (const tiers of routes) tiers.forEach((cfg, i) => cards.push({ kind: 'awaken', id: m.id, tier: i + 1, level: 0, name: `${WEAPONS[m.id].name} · ${cfg.name}`, desc: cfg.desc, color: elc(m.el).color, icon: elc(m.el).name, hint: `起始技能专属觉醒 ${i + 1}/2` }));
  }
  const choice = [];
  for (const m of MAIN_WEAPONS) {
    if (!m.alt || m.alt.offer === false) continue; // 框架路线（offer: false）正式流程不出二选一卡
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    w.starter = m.id;
    w.add(m.id);
    w.owned.get(m.id).level = 5;
    up.awakenChoice(choice);
  }
  window.__routeCards = choice;
  cards.push(...choice);
  cards.push({ kind: 'heal', id: 'heal', level: 0, name: '生命药水', desc: '回复 30% 生命', color: 0xff5577, icon: '药' });
  window.__cards = cards;
  return cards.length;
});

const open = async (expr) => {
  await page.evaluate(expr);
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.layout && s.layout.length > 0; }, null, { timeout: 20000 });
};
const readLayout = () => page.evaluate(() => {
  const s = window.__ES.scene.getScene('LevelUp');
  // T-081：觉醒方向在底部面板（sheet.rows），返回按钮在面板底部
  return { layout: s.layout, sheet: s.sheet ? { kind: s.sheet.kind, top: s.sheet.top, rows: s.sheet.rows } : null, back: s.hits.back ? { y: s.hits.back.y - s.hits.back.h / 2, h: s.hits.back.h } : null }; // hits 是最终位置（面板进场动画还在走）
});
const close = () => page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const s = gs.scene.get('LevelUp'); gs.scene.stop('LevelUp'); s.layout = null; });

const W = 720, H = 1280, EPS = 2;
const inside = (a, b) => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS;
const hit = (a, b) => a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
const problems = [];
let worst = { h: 0, i: 0 };
let maxDescLines = 0;
let checked = 0;
const checkGroup = (L, label) => {
  L.layout.forEach((c, k) => {
    checked++;
    const tag = `${label} · ${c.name}`;
    if (!inside(c.card, { x: 0, y: 330, w: W, h: H - 330 })) problems.push(`${tag}：卡片越出屏幕 ${JSON.stringify(c.card)}`);
    for (const key of ['title', 'tag', 'desc', 'hint', 'chip']) if (c[key] && !inside(c[key], c.card)) problems.push(`${tag}：${key} 越出卡片`);
    if (c.tag && c.tag.x + c.tag.w > c.card.x + c.card.w - 10) problems.push(`${tag}：标签越出`);
    for (const key of ['hint', 'chip']) if (c[key] && (c.lines || [c.desc]).some((r) => hit(r, c[key]))) problems.push(`${tag}：正文和 ${key} 重叠`); // T-081：「详情 ›」和最后一行同排，按行查
    if (c.hint && c.chip && hit(c.hint, c.chip)) problems.push(`${tag}：提示和详情重叠`);
    if (hit(c.title, c.desc)) problems.push(`${tag}：标题和正文重叠`);
    maxDescLines = Math.max(maxDescLines, c.descText ? c.descText.split('\n').length : 0);
    if (k > 0 && hit(L.layout[k - 1].card, c.card)) problems.push(`${tag}：和上一张卡重叠`);
  });
  if (L.sheet) {
    const rows = L.sheet.rows;
    rows.forEach((r, k) => {
      if (!inside(r.box, { x: 0, y: L.sheet.top, w: W, h: H - L.sheet.top })) problems.push(`${label} · ${r.name}：方向越出面板`);
      if (k > 0 && hit(rows[k - 1].box, r.box)) problems.push(`${label} · ${r.name}：和上一项重叠`);
    });
    const last = rows[rows.length - 1];
    if (!L.back || L.back.y < last.box.y + last.box.h || L.back.y + L.back.h > H) problems.push(`${label}：返回按钮位置不对`);
  }
};

try {
  for (let i = 0; i < total; i += 3) {
    await open(`(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); gs.scene.launch('LevelUp', { choices: window.__cards.slice(${i}, ${i + 3}), level: 2, onPick: () => {} }); })()`);
    const L = await readLayout();
    checkGroup(L, `第 ${i / 3 + 1} 组`);
    const h = L.layout.reduce((a, c) => a + c.card.h, 0);
    if (h > worst.h) worst = { h, i };
    await close();
  }
  // 最长的一组：三种屏幕截图
  await open(`(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); gs.scene.launch('LevelUp', { choices: window.__cards.slice(${worst.i}, ${worst.i + 3}), level: 2, onPick: () => {} }); })()`);
  await page.waitForTimeout(900);
  for (const [w, h] of [[360, 640], [405, 720], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/cards-longest-${w}x${h}.png` });
  }
  await page.setViewportSize({ width: 405, height: 720 });
  await close();
  // 形态面板（每个有两条路线的元素）
  const nRoute = await page.evaluate(() => window.__routeCards.length);
  for (let r = 0; r < nRoute; r++) {
    await open(`(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); gs.scene.launch('LevelUp', { choices: [window.__routeCards[${r}]], level: 2, onPick: () => {} }); })()`);
    await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.choose(s.choices[0]); });
    const L = await readLayout();
    if (!L.sheet || L.sheet.kind !== 'routes' || L.sheet.rows.length !== 2 || !L.back) problems.push(`形态面板 ${r}：应有两个方向 + 返回`);
    else checkGroup({ layout: [], sheet: L.sheet, back: L.back }, `形态面板 ${r}`);
    if (r === 0) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${out}/cards-routes.png` });
    }
    await close();
  }
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

for (const p of problems) errs.push('ASSERT: ' + p);
if (maxDescLines > 3) errs.push(`ASSERT: 正文最多 3 行，实际 ${maxDescLines}`);
console.log(JSON.stringify({ cards: total, checked, worstGroup: worst, maxDescLines, problems: problems.length, errors: errs }, null, 1));
await browser.close();
