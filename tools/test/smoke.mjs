// 冒烟测试：无头浏览器打开游戏，自动走一遍主要流程，截图 + 收集报错。
// 用法（在装了 playwright 的机器上）：node smoke.mjs <url> <截图目录>
// 结果：截图 01~07.png，标准输出打印 JSON 报告（errors 为空即通过）。
import { chromium } from 'playwright';
import fs from 'node:fs';

const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || './shots';
fs.mkdirSync(out, { recursive: true });

const report = { errors: [], console: [], steps: [] };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, hasTouch: true });
page.on('pageerror', (e) => report.errors.push(String(e.stack || e)));
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') report.console.push(`${m.type()}: ${m.text()}`);
});

const sleep = (ms) => page.waitForTimeout(ms);
const shot = async (name) => page.screenshot({ path: `${out}/${name}.png` });
const state = () => page.evaluate(() => {
  const g = window.__ES;
  const gs = g.scene.getScene('Game');
  const active = g.scene.getScenes(true).map((s) => s.sys.settings.key);
  return {
    active,
    renderer: g.renderer.type === 2 ? 'WEBGL' : 'CANVAS',
    fps: Math.round(g.loop.actualFps),
    time: gs.run ? +gs.run.time.toFixed(1) : null,
    kills: gs.run?.kills, level: gs.run?.level, hp: gs.player ? Math.round(gs.player.hp) : null,
    enemies: gs.enemies?.count, gems: gs.xp?.pool.size,
    over: gs.run?.over, alive: gs.player?.alive, pending: gs.xp?.pending,
    reactions: gs.combat?.reactionCount || 0,
    knockups: gs.combat?.status.knockupCount || 0,
  };
});
const step = async (name) => { const s = await state(); report.steps.push({ name, ...s }); await shot(name); };

// 把游戏坐标转换成页面坐标后点击
async function tapGame(x, y) {
  const box = await page.locator('canvas').boundingBox();
  const px = box.x + (x / 720) * box.width;
  const py = box.y + (y / 1280) * box.height;
  await page.mouse.move(px, py);
  await page.mouse.down();
  await sleep(250); // 测试机只有几帧每秒，按太快会落在同一帧里
  await page.mouse.up();
}

// 快进：直接调用 GameScene.update 跑游戏逻辑（不渲染），测试机帧率太低时用来推进游戏时间
const simulate = (seconds) => page.evaluate((sec) => {
  const gs = window.__ES.scene.getScene('Game');
  const n = Math.round(sec / 0.033);
  const realOpen = gs.openLevelUp;
  gs.openLevelUp = () => {}; // 快进时升级直接自动选第一项，不弹界面
  for (let i = 0; i < n && !gs.run.over; i++) {
    gs.update(0, 33);
    while (gs.xp.pending > 0) { gs.upgrades.apply(gs.upgrades.choices(3)[0]); gs.xp.pending--; }
  }
  gs.openLevelUp = realOpen;
  // 快进期间粒子只发射不更新会堆积，清掉免得截图失真
  gs.combat.emitters.forEach((em) => em.killAll());
}, seconds);

const isActive = (key) => page.evaluate((k) => window.__ES.scene.getScene(k).sys.isActive(), key);

// 升级界面开着就点第一张卡片，最多重试 5 次
async function pickIfLevelUp() {
  for (let i = 0; i < 5 && (await isActive('LevelUp')); i++) {
    const card = await page.evaluate(() => {
      const s = window.__ES.scene.getScene('LevelUp');
      const c = s.children.list.find((o) => o.type === 'Container');
      return { x: c.x, y: c.y };
    });
    await sleep(500);
    await tapGame(card.x, card.y);
    await sleep(600);
  }
}

try {
  await page.goto(url, { waitUntil: 'load' });
  // 开局选择主武器界面 → 截图 → 选激光
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1));
  await page.waitForFunction(() => window.__ES?.scene.getScene('WeaponSelect')?.sys.isActive(), null, { timeout: 20000 });
  await sleep(1500);
  await shot('00-weapon-select');
  await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('laser'));
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
  await sleep(1500);
  await step('01-start');

  // 前期强度：只有开局配置，机器人走位（绕圈 + 躲怪）快进 300 秒，升级时自动选第一项，看能不能活、升到几级
  report.early = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const realDir = gs.inputCtl.getDirection;
    const realOpen = gs.openLevelUp;
    gs.openLevelUp = () => {}; // 快进时不弹真实的升级界面，下面直接自动选
    // 简单的走位机器人：绕圈（顺路捡经验）+ 躲开 220 像素内的敌人，模拟普通玩家
    gs.inputCtl.getDirection = () => {
      const p = gs.player;
      let x = Math.cos(gs.run.time * 0.5);
      let y = Math.sin(gs.run.time * 0.5);
      for (const e of gs.enemies.list) {
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < 220) {
          const w = 3 * (1 - d / 220) ** 2;
          x += (dx / d) * w;
          y += (dy / d) * w;
        }
      }
      const l = Math.hypot(x, y) || 1;
      return { x: x / l, y: y / l };
    };
    const picks = [];
    const marks = [];
    for (let i = 0; i < Math.round(300 / 0.033) && !gs.run.over; i++) {
      gs.update(0, 33);
      while (gs.xp.pending > 0) {
        const c = gs.upgrades.choices(3)[0];
        gs.upgrades.apply(c);
        gs.xp.pending--;
        picks.push(c.name);
      }
      if (i % 909 === 0) marks.push({ t: Math.round(gs.run.time), hp: Math.round(gs.player.hp), lv: gs.run.level, kills: gs.run.kills, enemies: gs.enemies.count });
    }
    gs.combat.emitters.forEach((em) => em.killAll());
    gs.inputCtl.getDirection = realDir;
    gs.openLevelUp = realOpen;
    return { end: { t: Math.round(gs.run.time), hp: Math.round(gs.player.hp), lv: gs.run.level, kills: gs.run.kills, over: gs.run.over }, marks, picks };
  });
  // 重开一局继续后面的流程
  await page.evaluate(() => window.__ES.scene.getScene('Game').restartRun());
  await page.waitForFunction(() => window.__ES.scene.getScene('Game').run?.time > 0.2, null, { timeout: 20000 });

  // 移动：按住 D 2 秒、W 1 秒
  await page.keyboard.down('d'); await sleep(2000); await page.keyboard.up('d');
  await page.keyboard.down('w'); await sleep(1000); await page.keyboard.up('w');
  await sleep(6000);
  await step('02-fighting');

  // 强制升级并点第一张卡片
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.xp.add(gs.run.xpNext - gs.run.xp); });
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp').sys.isActive(), null, { timeout: 5000 });
  await sleep(700);
  await step('03-levelup');
  await pickIfLevelUp();
  await step('04-after-pick');

  // 给齐所有技能并升满，看各技能、元素特性和反应
  const weaponIds = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons;
    for (const id of w.availableIds()) {
      w.add(id);
      while (w.levelOf(id) < w.maxLevel(id)) w.levelUp(id);
    }
    return w.availableIds();
  });
  report.weapons = weaponIds;
  await simulate(20);
  await sleep(1500);
  await step('04b-all-weapons');

  // 再强制升级一次，看元素核心/反应提示卡片
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.xp.add(gs.run.xpNext - gs.run.xp); });
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp').sys.isActive(), null, { timeout: 8000 });
  await sleep(2500); // 卡片入场动画在低帧率下要更久
  await step('04c-levelup-cards'); // 技能都满级 → 应出现融合卡片
  await pickIfLevelUp();

  // 融合：反复取当前可用的融合候选并应用，直到没有（材料技能会被消耗）
  report.fused = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const done = [];
    for (let k = 0; k < 6; k++) {
      const out = [];
      gs.upgrades.fusionChoices(out);
      if (out.length === 0) break;
      gs.upgrades.apply(out[0]);
      done.push(out[0].name);
    }
    const owned = [...gs.weapons.owned.values()].map((x) => `${x.id}:${x.fusion ? x.fusion.name : '-'}`);
    return { done, owned, consumed: [...gs.weapons.consumed] };
  });
  await simulate(12);
  await sleep(1500);
  await step('04d-fused');

  // 地图道具：四种效果各触发一次 + 刷两个在地图上截图
  report.pickups = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const pk = gs.pickups;
    const before = gs.player.hp;
    gs.player.hp = Math.max(1, gs.player.hp - 30);
    for (const [kind, def] of Object.entries(window.__ES.scene.getScene('Game').pickups.list.reduce((o, x) => (o[x.id] = x.def, o), {}))) pk.apply(kind, def);
    pk.spawn(); pk.spawn();
    return { shield: +(gs.player.shieldT || 0).toFixed(1), hpBefore: Math.round(before), hpAfter: Math.round(gs.player.hp), onMap: pk.pool.size };
  });
  await sleep(1500);
  await step('04e-pickups');
  await pickIfLevelUp(); // 磁铁吸来的经验可能触发升级

  await pickIfLevelUp();
  // 快进到 5 分钟，看刷怪密度
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.run.time = 300;
    gs.player.stats.maxHp = 99999; gs.player.hp = 99999; // 防止快进时直接死亡
  });
  await simulate(15);
  await sleep(1500);
  await step('05-busy');

  // 精英 + Boss：强制刷一个精英；时间拨到 Boss 前 2 秒 → 预告 → Boss 出现 → 截图 → 打死 Boss 看掉落
  report.boss = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.bosses.spawnElite();
    const elites = gs.enemies.list.filter((e) => e.elite).length;
    gs.run.time = gs.bosses.nextBossAt - 2;
    gs.update(0, 33);
    const warn = +gs.bosses.warnT.toFixed(1);
    return { elites, warn };
  });
  await simulate(3);
  await sleep(1500);
  await step('05b-boss');
  report.bossKill = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const b = gs.bosses.boss;
    if (!b) return { spawned: false };
    const name = gs.bosses.bossName;
    const chestsBefore = gs.pickups.pool.active.filter((it) => it.kind === 'chest').length;
    gs.combat.damage(b, b.hp + 1, {});
    return { spawned: true, name, dead: !gs.bosses.boss, chests: gs.pickups.pool.active.filter((it) => it.kind === 'chest').length - chestsBefore, gems: gs.xp.pool.size };
  });
  await pickIfLevelUp();

  // 死亡 → 结算（先处理掉可能弹出的升级界面）
  await pickIfLevelUp();
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.xp.pending = 0;
    gs.player.absorbHit = null; gs.player.shieldT = 0; // 岩盾 / 护盾会挡掉这一下
    gs.player.invuln = 0; gs.player.hp = 1; gs.player.takeDamage(999);
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 15000 }).catch(() => {});
  await sleep(800);
  await step('06-gameover');

  // 再来一局
  for (let i = 0; i < 3 && (await isActive('GameOver')); i++) {
    await sleep(500);
    await tapGame(360, 880);
    await sleep(800);
  }
  await sleep(2500);
  await step('07-restart');

  // 暗主武器：回主菜单 → 选第 1 关 → 选虚空，快进看效果
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.toMenu();
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 10000 });
  await sleep(800);
  await shot('07b-menu');
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true));
  await page.waitForFunction(() => window.__ES.scene.getScene('WeaponSelect').sys.isActive(), null, { timeout: 10000 });
  await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('voidorb'));
  await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive() && window.__ES.scene.getScene('Game').weapons?.has('voidorb'), null, { timeout: 20000 });
  report.dark = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons;
    while (w.levelOf('voidorb') < 5) w.levelUp('voidorb');
    gs.player.stats.maxHp = gs.player.hp = 99999;
    gs.run.time = 120;
    return w.owned.get('voidorb').level;
  });
  await simulate(12);
  await sleep(1500);
  await step('08-dark-weapon');
} catch (e) {
  report.errors.push('TEST: ' + String(e.stack || e));
  await shot('99-failure').catch(() => {});
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
