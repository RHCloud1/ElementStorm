// 技能大小表（负责人 12-24：绝大部分技能基础体积偏小，配上巨大化 + 范围后满级又太大；旋风又多又大，占满屏幕、看不见底下的怪和别的特效）。
// 每个技能量「1 级」「满级」（5 级 + 法术范围满 + 觉醒两档 + 巨大化），旋风另外量融合后的几种。主角站着（毒绕圈走），四周摆打不死的靶子。
// 同一刻画五遍（全部 / 只有技能 / 只有地面 / 技能 + 怪 / 地面 + 怪），逐像素比，得到：
//   r      技能半径（像素，画布 720 × 1280；火是长度，光是射程）；n 场上旋风个数
//   cover  技能画面盖住屏幕的比例（%，颜色差 > 24）；solid 盖得很实的比例（颜色差 > 90）。都给平均和最高
//   dps    对这一屏靶子（48 只，每只 3000 血，每帧回满）每秒总共打掉多少血：缩放大小以后看强度掉了多少
//   chase  同样的怪放开来追、主角绕圈走时每秒总伤害（更像真打：怪会围过来）
//   clean  怪站在技能画面里时，还是原来样子的像素占几成（%，颜色变化不超过 24；画在怪下面的特效不影响，盖在上面的会降低）
//   see    怪被技能盖住的地方，和背景的反差还剩几成（%）；seeAll 全部怪一起算
// 只看不断言；改动前后各跑一次来比。用法（check.yml，only=size-shots）：node size-shots.mjs [url] [outDir] → JSON + size-sheet.png（盖得最多的那一刻）
/**
 * @module M03
 * @feature ES-SIZE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读：不写存档、不改数值
 * @depends M03/weapon-base, M06/element-art
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const MAX = { lv: 5, area: 5, giant: true };
const CASES = [
  ...[['tornado', '风'], ['voidorb', '暗'], ['nova', '水'], ['orbit', '冰'], ['guard', '土'], ['trail', '毒'], ['flame', '火'], ['laser', '光'], ['chain', '电']]
    .flatMap(([id, n]) => [{ name: `${n} 1级`, id, lv: 1 }, { name: `${n} 满级`, id, ...MAX, awaken: true }]),
  { name: '风 5级', id: 'tornado', lv: 5 },
  { name: '火焰旋风 满级', id: 'tornado', ...MAX, fuse: 'fire+wind', multi: 3 },
  { name: '暴雪旋风 满级', id: 'tornado', ...MAX, fuse: 'ice+wind', multi: 3 },
  { name: '瘴气旋风 满级', id: 'tornado', ...MAX, fuse: 'poison+wind', multi: 3 },
  { name: '虚空龙卷 满级', id: 'tornado', ...MAX, fuse: 'void+wind', multi: 3 },
  { name: '暴风雨 满级', id: 'tornado', ...MAX, fuse: 'water+wind', multi: 3 },
  { name: '极寒奇点 满级', id: 'voidorb', ...MAX, fuse: 'ice+void' },
];
const PAGES = 3; // 三个页面同时跑（互不影响），整套约一分钟
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const rows = {};

// 页面里的工具：手动推进游戏时间、按类别显隐、读像素
const install = async () => {
  const game = window.__ES;
  const { routesOf } = await import('./src/config/mains.js');
  const { pairByKey } = await import('./src/config/fusions.js');
  const { DEPTH } = await import('./src/config/game.js');
  const MAT = { fire: 'flame', ice: 'orbit', poison: 'trail', void: 'voidorb', water: 'nova' }; // 融合用的材料技能
  game.loop.sleep();
  const DT = 1000 / 60, HP = 3000;
  const F = (window.__fx = { t: 1e6 });
  const gs = () => game.scene.getScene('Game');
  const tick = (sec) => { for (let i = Math.round(sec * 60); i > 0; i--) { F.t += DT; game.scene.update(F.t, DT); } };
  const W = game.renderer.width, H = game.renderer.height;
  const draw = () => {
    const r = game.renderer, gl = r.gl, buf = new Uint8Array(W * H * 4);
    r.preRender(); game.scene.render(r); r.postRender();
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return buf;
  };
  // 只留 keep 里的几类再画：ground 地面 / foe 怪 / hero 主角 / text 字和血条 / fx 其余（技能）
  const shot = (kind, keep) => {
    const back = [];
    for (const o of gs().children.list) if (o.visible && !keep.includes(kind(o))) { o.visible = false; back.push(o); }
    const b = draw();
    for (const o of back) o.visible = true;
    return b;
  };
  const diff = (a, b, i) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
  const thumb = (buf) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const im = new ImageData(W, H);
    for (let y = 0; y < H; y++) im.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
    c.getContext('2d').putImageData(im, 0, 0);
    const s = document.createElement('canvas'); s.width = 300; s.height = Math.round((300 * H) / W);
    s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
    return s.toDataURL('image/jpeg', 0.85);
  };
  F.run = (c) => {
    game.scene.stop('Hud');
    gs().scene.restart({ stage: 1, main: c.id, trial: true, seed: c.seed || 20261224 });
    F.t += 1000; game.scene.update(F.t, DT); game.scene.update((F.t += DT), DT);
    game.scene.stop('Hud');
    const g = gs(), p = g.player;
    let w = g.weapons.owned.get(c.id);
    g.spawner.update = () => {}; g.bosses.update = () => {};
    g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; g.xp.add = () => {};
    g.enemies.releaseAll();
    p.takeDamage = () => false;
    w.level = c.lv;
    if (c.awaken) for (const t of routesOf(c.id)[0].tiers) w.awakenWith(t);
    if (c.fuse) { // 走游戏里的融合流程（暴风雨会换成新技能）
      const q = pairByKey(c.fuse), mat = MAT[q.els.find((e) => MAT[e] && MAT[e] !== c.id)];
      g.weapons.add(mat); g.weapons.fuse(c.id, mat, q);
      w = g.weapons.owned.get(q.result || c.id);
    }
    if (c.giant) w.setAffix('giant');
    if (c.area) g.upgrades.passives.set('area', c.area);
    if (c.multi) g.upgrades.passives.set('multicast', c.multi);
    g.upgrades.recalcPlayer();
    let turn = 0;
    let pinned = true;
    g.inputCtl.getDirection = () => (c.id === 'trail' || !pinned ? { x: Math.cos((turn += 1.5 / 60)), y: Math.sin(turn) } : { x: 0, y: 0 });
    const foes = [], x0 = p.x, y0 = p.y;
    for (const [k, r] of [120, 200, 280, 360, 440, 520].entries()) for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (k % 2) * 0.39;
      const e = g.enemies.spawn('slime', x0 + Math.cos(a) * r, y0 + Math.sin(a) * r, 1);
      if (e) { e.speed = 0; e.hp = e.maxHp = HP; foes.push([e, e.x, e.y]); }
    }
    let lost = 0;
    g.events.on('update', () => { for (const [e, x, y] of foes) if (!e.dead) { if (pinned) { e.x = x; e.y = y; e.kbX = e.kbY = 0; } lost += Math.max(0, HP - e.hp); e.hp = HP; } });
    draw(); // 镜头范围（worldView）要画过一次才对，不然屏幕里的怪会被当成在屏幕外藏起来
    tick(2.4);
    lost = 0;
    const heroes = new Set(Object.values(p).filter((o) => o && o.setVisible));
    const foeSet = new Set([g.enemies.bars]);
    for (const [e] of foes) for (const o of [e, e.aura, e.ice, e.rim]) if (o) foeSet.add(o);
    const T = 8 * 0.42;
    const kind = (o) => (foeSet.has(o) ? 'foe' : heroes.has(o) ? 'hero' : o.type === 'Text' || o.type === 'BitmapText' || o.depth >= DEPTH.hpBar ? 'text' : o.depth < DEPTH.shadow ? 'ground' : 'fx');
    const S = [];
    let top = -1, pic = '', most = 0;
    for (let k = 0; k < 8; k++) {
      tick(0.42);
      const base = shot(kind, ['ground']), fx = shot(kind, ['ground', 'fx']);
      const foe = shot(kind, ['ground', 'foe']), both = shot(kind, ['ground', 'fx', 'foe']);
      let cover = 0, solid = 0, all = 0, m0 = 0, m1 = 0, a0 = 0, a1 = 0, c0 = 0, c1 = 0;
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
        const i = (y * W + x) * 4, d = diff(fx, base, i), f = diff(foe, base, i);
        all++;
        if (d > 24) cover++;
        if (d > 90) solid++;
        if (f > 24) { const v = Math.min(f, diff(both, fx, i)); a0 += f; a1 += v; if (d > 24) { m0 += f; m1 += v; c0++; if (diff(both, foe, i) <= 24) c1++; } }
      }
      let n = 0;
      if (c.id === 'tornado') for (const q of [w.pool, w.gale?.pool]) if (q) n += q.size;
      most = Math.max(most, n);
      S.push({ cover: (cover / all) * 100, solid: (solid / all) * 100, m0, m1, a0, a1, c0, c1 });
      if (cover > top) { top = cover; pic = thumb(draw()); }
    }
    const sum = (k) => S.reduce((s, x) => s + x[k], 0), avg = (k) => +(sum(k) / S.length).toFixed(1), max = (k) => +Math.max(...S.map((x) => x[k])).toFixed(1);
    const dps = Math.round(lost / T);
    pinned = false;
    for (const [e] of foes) e.speed = 80;
    tick(2.5); lost = 0; tick(5);
    const chase = Math.round(lost / 5);
    const s = w.stats || {}, area = w.area ?? p.stats.areaMul;
    const r = c.id === 'flame' ? w.length : c.id === 'laser' ? s.range * (w.reach ?? 1) : c.id === 'chain' ? w.def.range * (w.reach ?? 1) : c.id === 'orbit' ? s.orbit * area * w.mod('orbitMul', 1)
      : c.fuse === 'ice+void' ? w.mod('horizonR', 0) * w.mod('iceRing', 0.35) * (1 + (area - 1) / 2) : c.id === 'guard' ? w.radiusOf(s.waves - 1) : (s.radius || 0) * area * w.mod('radiusMul', 1) * (c.id === 'voidorb' ? w.def.horizon : 1);
    return { row: { r: Math.round(r), ...(most ? { n: most } : {}), cover: avg('cover'), coverMax: max('cover'), solid: avg('solid'), solidMax: max('solid'), dps, chase, dead: foes.filter(([e]) => e.dead).length || undefined,
      clean: sum('c0') ? Math.round((sum('c1') / sum('c0')) * 100) : null, see: sum('m0') ? Math.round((sum('m1') / sum('m0')) * 100) : null, seeAll: Math.round((sum('a1') / sum('a0')) * 100) }, pic };
  };
};

const pics = {};
const queue = [...CASES];
const worker = async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'tornado', trial: true }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.elementArt; }, null, { timeout: 30000, polling: 100 });
  await page.evaluate(install);
  for (let c = queue.shift(); c; c = queue.shift()) {
    try {
      const { row, pic } = await page.evaluate((x) => window.__fx.run(x), c);
      rows[c.name] = row; pics[c.name] = pic;
    } catch (e) { errs.push(`${c.name}: ${String(e.stack || e).slice(0, 400)}`); }
  }
  await page.close();
};
try {
  await Promise.all(Array.from({ length: PAGES }, worker));
  const sheet = await browser.newPage({ viewport: { width: 6 * 310 + 10, height: Math.ceil(CASES.length / 6) * 580 + 10 } });
  await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:18px sans-serif;display:grid;grid-template-columns:repeat(6,300px);gap:10px;padding:10px">${CASES.filter((c) => pics[c.name]).map((c) => {
    const r = rows[c.name];
    return `<div><div style="height:28px">${c.name}　盖 ${r.coverMax}% 看清 ${r.see ?? '-'}%</div><img src="${pics[c.name]}" width="300"></div>`;
  }).join('')}</body>`);
  await sheet.waitForTimeout(400);
  await sheet.screenshot({ path: `${out}/size-sheet.png` });
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, rows: Object.fromEntries(CASES.map((c) => [c.name, rows[c.name] || null])) }, null, 1));
