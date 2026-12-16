// T-052 掉落与拾取回放（Codex D19 §C，docs/design-review-d19.md）：全走正式 XP / 金币 / 宝箱逻辑（xp.drop、coins.drop、pickups.dropChest），
// 逐帧手动推进（game.loop.sleep + scene.update 33.3 ms），新页面 = 隔离存档。360 和 390 宽各跑一遍、截图叠加敌方子弹。三场：
//   route  沿路：主角固定向右走，路上普通（1）/ 中额（4）/ 高额（12）经验和金币；记录每次到账的帧、游戏时间、价值、剩余数量、材质（颜色 / 缩放）
//   magnet 磁铁：48 颗经验散在 300～650 外 + 5 枚金币 + 2 个宝箱，脚下放一个磁铁道具；经验全部吸过来到账，金币和宝箱不动
//   chests 宝箱：精英箱（遗物三选一）、首领箱（升级）、遗物满时的精英箱（转升级）、快过期的宝箱（不捡就消失）
// 断言：到账总额 = 放下的总额；磁铁后 48 颗都到账、金币 / 宝箱位置和数量不变；箱子各自转成对应奖励；过期的消失且不给奖励；两种宽度结算一致。
// 用法（CI：tools/test/ci.sh）：node check-drops.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），另写 drops-timeline.md
/**
 * @module M05
 * @feature ES-DROPS-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；只读 / 记录，不改掉落和拾取规则
 * @depends systems/xp, systems/coins, systems/pickups, systems/behaviors.shoot
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const SCENES = ['route', 'magnet', 'chests'];
const report = { widths: {} };

async function runWidth(w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } }); // 新页面 = 新的 localStorage 上下文里一份干净存档
  page.on('pageerror', (e) => errs.push(`[${w}] ` + String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`[${w}] console: ` + m.text()); });
  const R = {};
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  await page.evaluate(async () => {
    const game = window.__ES;
    const { Save } = await import('./src/systems/save.js');
    game.loop.sleep();
    const DT = 1000 / 30;
    const D = (window.__drops = { t: 1e6, step: 0, Save });
    const gs = () => game.scene.getScene('Game');
    D.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    D.setup = (name) => {
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'laser', seed: 20261216 });
      D.t = 1e6;
      for (let i = 0; i < 2; i++) { D.t += DT; game.scene.update(D.t, DT); D.render(); }
      const g = gs();
      g.spawner.update = () => {};
      g.bosses.update = () => {};
      g.openLevelUp = () => {};
      g.openRelic = () => {};
      g.player.stats.maxHp = g.player.hp = 1e7;
      g.player.sprite.setPosition(0, 0);
      g.weapons.owned.forEach((x) => { x.update = () => {}; });
      g.pickups.timer = 1e9; // 不刷随机道具
      D.dir = { x: 0, y: 0 };
      g.inputCtl.getDirection = () => D.dir;
      D.step = 0;
      D.log = [];
      D.placed = { xp: 0, gold: 0 };
      D.xp0 = g.run.xp + g.run.level * 1e6; // 只用来比较
      D.gems = new Map(); D.coins = new Map(); D.items = new Map();
      // 到账记录：经验（run.xp / 升级）、金币（钱包）、宝箱（遗物待选 / 升级待选）
      const xpAdd = g.xp.add.bind(g.xp);
      g.xp.add = (v) => { D.log.push({ ev: 'xp', v, k: null }); xpAdd(v); };
      const addGold = Save.addGold.bind(Save);
      D.unhook = () => { Save.addGold = addGold; };
      Save.addGold = (n) => { D.log.push({ ev: 'gold', v: n, k: null }); return addGold(n); };
      const apply = g.pickups.apply.bind(g.pickups);
      g.pickups.apply = (kind, def, it) => { D.log.push({ ev: 'item', kind, relic: !!(it && it.relic), full: g.relics.full, k: null }); return apply(kind, def, it); };
      D.plan = D.plans[name](g);
      return true;
    };
    D.tick = () => {
      const g = gs();
      D.t += DT;
      game.scene.update(D.t, DT);
      D.render();
      D.step++;
      const ms = Math.round(g.run.time * 1000);
      for (const x of D.log) if (x.k === null) {
        x.k = D.step; x.ms = ms;
        x.left = { gems: g.xp.pool.active.length, coins: g.coins.pool.active.length, chests: g.pickups.pool.active.filter((o) => o.kind === 'chest').length };
      }
    };
    D.runTo = (n, shot) => {
      while (D.step < n) { const f = D.plan.at[D.step + 1]; if (f) f(); D.tick(); }
      const g = gs();
      const r = { step: D.step, ms: Math.round(g.run.time * 1000) };
      if (shot) r.png = game.canvas.toDataURL('image/png');
      return r;
    };
    // 敌方子弹叠在路线上（只是画面，伤害对主角无所谓：血量 1e7）
    const bullets = (g, y) => {
      const toad = g.enemies.spawn('toad', -300, y, 1);
      toad.speed = 0; toad.hp = toad.maxHp = 1e9;
      for (let k = 0; k < 4; k++) g.behaviors.shoot(toad, toad.def.behavior, 1, 0);
      let n = 0;
      for (const s of g.behaviors.shots) if (s.life > 0 && n < 4) { s.x = 120 + n * 110; s.y = y + (n % 2) * 18; s.vx = 40; s.vy = 0; n++; }
    };
    const gem = (g, x, y, v) => { g.xp.drop(x, y, v); D.placed.xp += v; };
    const coin = (g, x, y) => { g.coins.drop(x, y, 1, 1); };
    D.plans = {
      route(g) {
        return {
          at: {
            2: () => {
              const vs = [1, 1, 4, 1, 12, 4, 1, 12, 1, 4];
              vs.forEach((v, i) => gem(g, 90 + i * 55, (i % 2) * 24 - 12, v));
              for (let i = 0; i < 5; i++) coin(g, 120 + i * 110, 30);
              bullets(g, -60);
              D.dir = { x: 1, y: 0 };
              D.material = g.xp.pool.active.map((o) => ({ v: o.value, key: o.texture.key, tint: o.tintTopLeft, sx: +o.scaleX.toFixed(2) }));
            },
          },
          shots: { start: 3, mid: 30, end: 75 }, end: 120,
        };
      },
      magnet(g) {
        return {
          at: {
            2: () => {
              for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = 300 + (i % 6) * 70; gem(g, Math.cos(a) * r, Math.sin(a) * r, i % 8 === 0 ? 12 : 1); }
              for (let i = 0; i < 5; i++) coin(g, -500 + i * 40, 420);
              g.pickups.dropChest(520, -380, true);
              g.pickups.dropChest(-520, -380, false);
              D.before = { coins: g.coins.pool.active.map((c) => [Math.round(c.bx), Math.round(c.by)]), chests: g.pickups.pool.active.filter((o) => o.kind === 'chest').map((o) => [Math.round(o.bx), Math.round(o.by)]) };
              bullets(g, 60);
            },
            4: () => { const { PICKUPS } = window.__PK; const it = g.pickups.place('magnet', PICKUPS.magnet, g.player.x, g.player.y, 10); D.magnetPlaced = !!it; },
          },
          shots: { before: 3, pulled: 12, done: 40 }, end: 60,
        };
      },
      chests(g) {
        return {
          at: {
            2: () => {
              g.pickups.dropChest(140, 0, true);   // 精英箱：遗物三选一
              g.pickups.dropChest(300, 0, false);  // 首领箱：一次升级
              const exp = g.pickups.place('chest', window.__PK.PICKUPS.chest, 0, 300, 0.4); if (exp) exp.relic = true; // 0.4 秒后过期
              bullets(g, 40);
              D.dir = { x: 1, y: 0 };
            },
            40: () => { for (const id of ['glass', 'perpetual', 'still', 'runner', 'crown', 'prism']) { if (g.relics.full) break; g.relics.add(id); } g.pickups.dropChest(g.player.x + 60, 0, true); },
          },
          shots: { start: 3, elite: 14, full: 46 }, end: 60,
        };
      },
    };
    D.finish = () => {
      const g = gs();
      D.unhook();
      return {
        log: D.log, placed: D.placed, xpMul: g.player.stats.xpMul, material: D.material || null, before: D.before || null, magnetPlaced: D.magnetPlaced,
        after: {
          gems: g.xp.pool.active.length,
          coins: g.coins.pool.active.map((c) => [Math.round(c.bx), Math.round(c.by)]),
          chests: g.pickups.pool.active.filter((o) => o.kind === 'chest').map((o) => [Math.round(o.bx), Math.round(o.by)]),
          relicPending: g.relicPending || 0, xpPending: g.xp.pending, relics: g.relics.owned.length,
        },
      };
    };
    window.__PK = await import('./src/config/pickups.js');
  });
  for (const name of SCENES) {
    await page.evaluate((n) => window.__drops.setup(n), name);
    const plan = await page.evaluate(() => ({ shots: window.__drops.plan.shots, end: window.__drops.plan.end }));
    const shots = {};
    for (const [phase, st] of Object.entries(plan.shots)) {
      const at = await page.evaluate((s) => window.__drops.runTo(s, true), st);
      const file = `drops-${w}-${name}-${phase}-${at.ms}ms.png`;
      fs.writeFileSync(`${out}/${file}`, Buffer.from(at.png.split(',')[1], 'base64'));
      delete at.png;
      shots[phase] = at;
    }
    await page.evaluate((s) => window.__drops.runTo(s, false), plan.end);
    R[name] = { shots, ...(await page.evaluate(() => window.__drops.finish())) };
  }
  await page.close();
  return R;
}

try {
  for (const [w, h] of [[360, 640], [390, 844]]) report.widths[w] = await runWidth(w, h);
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const md = ['# T-052 掉落与拾取回放（check-drops.mjs 生成）', '', '每帧 33.3 ms，手动逐帧推进；left = 到账那一帧之后场上剩余（经验 / 金币 / 宝箱）。', ''];
const sum = (log, ev) => log.filter((x) => x.ev === ev).reduce((a, x) => a + x.v, 0);
for (const [w, R] of Object.entries(report.widths)) {
  const r = R.route, m = R.magnet, c = R.chests;
  if (r) {
    A(Math.abs(sum(r.log, 'xp') - r.placed.xp * r.xpMul) < 1e-6, `[${w}] route：经验到账 ${sum(r.log, 'xp')} = 放下 ${r.placed.xp} × 经验倍率 ${r.xpMul}`);
    A(sum(r.log, 'gold') === 5 && r.after.coins.length === 0, `[${w}] route：5 枚金币到账（${sum(r.log, 'gold')}）`);
    const mat = r.material || [];
    const of = (v) => mat.find((x) => x.v === v);
    A(of(1) && of(4) && of(12) && of(12).sx > of(1).sx && of(12).tint !== of(1).tint, `[${w}] route：高额经验更大、金色（${JSON.stringify(mat.slice(0, 5))}）`);
  }
  if (m) {
    const gems = m.log.filter((x) => x.ev === 'xp');
    A(m.magnetPlaced && gems.length >= 48 && m.after.gems === 0, `[${w}] magnet：48 颗经验都吸过来到账（${gems.length} 次，剩 ${m.after.gems}）`);
    A(JSON.stringify(m.after.coins) === JSON.stringify(m.before.coins), `[${w}] magnet：金币不被磁铁吸（${JSON.stringify(m.after.coins)}）`);
    A(JSON.stringify(m.after.chests) === JSON.stringify(m.before.chests), `[${w}] magnet：宝箱不被磁铁吸`);
    A(sum(m.log, 'gold') === 0, `[${w}] magnet：没有金币到账`);
  }
  if (c) {
    const items = c.log.filter((x) => x.ev === 'item');
    A(items.some((x) => x.kind === 'chest' && x.relic && !x.full) && items.some((x) => x.kind === 'chest' && !x.relic), `[${w}] chests：精英箱和首领箱都捡到（${JSON.stringify(items)}）`);
    A(items.some((x) => x.kind === 'chest' && x.relic && x.full), `[${w}] chests：遗物满时的精英箱也捡到`);
    A(c.after.relicPending === 1 && c.after.xpPending >= 2, `[${w}] chests：遗物待选 1（精英箱）、升级待选 ≥ 2（首领箱 + 遗物满转升级）（${JSON.stringify(c.after)}）`);
    A(c.after.chests.length === 0 && items.filter((x) => x.kind === 'chest').length === 3, `[${w}] chests：过期的箱子消失、没给奖励（捡到 ${items.filter((x) => x.kind === 'chest').length} 个）`);
  }
  for (const [name, s] of Object.entries(R)) {
    md.push(`## ${w} 宽 · ${name}`, '', `截图：${Object.entries(s.shots).map(([p, x]) => `${p} 第 ${x.step} 帧 ${x.ms} ms`).join('，')}`, '', '| 帧 | ms | 到账 | 值 | 剩余（经验 / 金币 / 宝箱） |', '|---|---|---|---|---|');
    for (const x of s.log) md.push(`| ${x.k} | ${x.ms} | ${x.ev === 'item' ? `${x.kind}${x.relic ? '（精英）' : ''}${x.full ? ' 遗物满' : ''}` : x.ev} | ${x.v ?? ''} | ${x.left ? `${x.left.gems} / ${x.left.coins} / ${x.left.chests}` : ''} |`);
    md.push('');
  }
}
const W = Object.values(report.widths);
if (W.length === 2) for (const name of SCENES) {
  const a = W[0][name], b = W[1][name];
  const key = (s) => JSON.stringify(s.log.map((x) => [x.ev, x.v ?? x.kind, x.k]));
  A(a && b && key(a) === key(b), `${name}：360 和 390 宽结算一致`);
}
fs.writeFileSync(`${out}/drops-timeline.md`, md.join('\n'));
for (const R of Object.values(report.widths)) for (const s of Object.values(R)) s.log = s.log.length;
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
