// T-037 固定战斗反馈回放（Codex 任务板；音色参考 docs/art/impact-01/README.md，本轮只记录现有音效，不改音色 / 倍率）。
//   固定种子、手动逐帧推进（game.loop.sleep + scene.update 33.3 ms），全走真实路径：武器 hit → combat.hit / damage / kill →
//   DeathFx、Sound.play、事件总线 damage / kill、掉落（经验 / 金币 / 精英宝箱）。六个用例：
//     normal 普通命中（史莱姆，一次不致死 + 一次致死）   metal 金属命中（铆甲爬虫）       crit 暴击（暴击率临时设 1）
//     dot    持续伤害（烈焰喷射点一下，灼烧跳到死）      elite 精英终结（BossDirector.spawnElite 真实生成）
//     group  同帧群杀（12 只同一帧被打死；隔 0.67 秒再来一批 12 只 = 敌人池 / 尸体池复用）
//   每个用例跑四遍：base（声音开、特效高）、mute（静音）、low（特效低）、base2（又重开几次之后的 base）。
//   记录（JSON + impact-timeline.md）：每条伤害 / 击杀的帧号、游戏时间 ms、敌人 serial（相对本用例第一只）、暴击、元素；
//     每次 Sound.play 的结果（play 实际播放 / gap 同名间隔内被限流 / off 静音），限流按游戏时间算（Sound.clock）；
//     尸体：贴图键、缩放（含朝向负号）和死前敌人对比。base 另截 触发前 / 命中 / 消退 1 / 消退 2 四帧：impact-<用例>-<阶段>-<ms>.png
//   断言：四遍的伤害、击杀、掉落、下一波刷怪（放开刷怪再走 3 秒）和逻辑随机状态完全一致；base 和 base2 的声音记录一致，
//     mute 的 play 调用次数和 base 一样（静音不改结算路径）；重开后事件总线监听数不变；尸体沿用新图键、缩放和朝向；
//     群杀同一帧击杀声只响一次；灼烧跳字不发 hit 声；精英掉宝箱。
// 用法（CI：tools/test/ci.sh）：node check-impact.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M04
 * @feature ES-IMPACT-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；只读 / 记录，不改结算
 * @depends M04/combat.hit damage kill, M06/death-fx, M06/sound.trace clock, M13/events
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const CASES = ['normal', 'metal', 'crit', 'dot', 'elite', 'group'];
const MODES = ['base', 'mute', 'low', 'base2'];
const report = { seed: 20261216, cases: {}, shots: [] };

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  await page.evaluate(async (SEED) => {
    const game = window.__ES;
    const { Sound } = await import('./src/systems/sound.js');
    const { Settings } = await import('./src/systems/settings.js');
    const { Rng } = await import('./src/core/rng.js');
    const { Spawner } = await import('./src/systems/spawner.js');
    Sound.unlock();
    for (let i = 0; i < 20 && Sound.ctx && Sound.ctx.state !== 'running'; i++) { await Sound.ctx.resume(); await new Promise((r) => setTimeout(r, 50)); }
    game.loop.sleep();
    const DT = 1000 / 30;
    const I = (window.__imp = { t: 1e6, step: 0, soundState: Sound.ctx ? Sound.ctx.state : 'none' });
    const gs = () => game.scene.getScene('Game');
    const r2 = (v) => Math.round(v * 100) / 100;

    // 每帧和真实循环一样「先逻辑后渲染」：镜头可视范围在渲染时更新，敌人的镜头外隐藏 / 降频要用它，只在截图帧渲染会误判
    I.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    I.tick = () => {
      I.t += DT;
      game.scene.update(I.t, DT);
      I.render();
      I.step++;
      const g = gs();
      const ms = Math.round(g.run.time * 1000);
      for (const x of I.log) if (x.k === undefined) { x.k = I.step; x.ms = ms; }
    };

    // 一个用例的开局：同种子重开、停掉干扰、挂记录
    I.setup = (name, mode) => {
      Settings.setFx(mode === 'low' ? 'low' : 'high');
      Sound.on = mode !== 'mute';
      const g0 = gs();
      game.scene.stop('Hud');
      g0.scene.restart({ stage: 1, main: 'laser', seed: SEED });
      I.t = 1e6;
      for (let i = 0; i < 2; i++) { I.t += DT; game.scene.update(I.t, DT); I.render(); }
      const g = gs();
      g.spawner.update = () => {};
      g.bosses.update = () => {};
      g.openLevelUp = () => {};
      g.openRelic = () => {};
      g.xp.update = () => {};
      g.coins.update = () => {};
      if (g.pickups) g.pickups.update = () => {};
      g.player.stats.maxHp = g.player.hp = 1e7;
      g.player.sprite.setPosition(0, 0);
      g.weapons.owned.forEach((w) => { w.update = () => {}; });
      // 监听数（重开后不应增加）：事件总线 + Game 场景自己的事件
      const busCounts = {};
      for (const [k, v] of Object.entries(g.bus.listeners)) busCounts[k] = v.length;
      const sceneCounts = {};
      for (const k of g.events.eventNames()) sceneCounts[String(k)] = g.events.listenerCount(k);
      I.log = [];
      I.step = 0;
      I.base = null;
      Sound.last = {};
      Sound.recent = {};
      Sound.clock = () => gs().run.time;
      Sound.trace = I.log;
      const sid = (e) => { if (I.base === null) I.base = e.serial; return e.serial - I.base; };
      I.sid = sid;
      g.bus.on('damage', (ev) => I.log.push({ ev: 'damage', s: sid(ev.e), amt: r2(ev.amount), eff: r2(ev.eff), crit: ev.crit, el: ev.element, direct: ev.direct }));
      g.bus.on('kill', (ev) => I.log.push({ ev: 'kill', s: sid(ev.e), type: ev.e.typeId, elite: !!ev.e.elite, vis: ev.e.visible, key: ev.e.texture.key, sx: r2(ev.e.scaleX * 1000) / 1000, sy: r2(ev.e.scaleY * 1000) / 1000 }));
      const dfx = g.combat.deathFx;
      const corpse = dfx.corpse.bind(dfx);
      dfx.corpse = (e, kind) => {
        const k = corpse(e, kind);
        I.log.push({ ev: 'corpse', s: sid(e), kind, key: k ? k.texture.key : null, sx: k ? +k.scaleX.toFixed(4) : null, sy: k ? +k.scaleY.toFixed(4) : null, ekey: e.texture.key, esx: +e.scaleX.toFixed(4), esy: +e.scaleY.toFixed(4) });
        return k;
      };
      I.calls0 = Rng.calls;
      I.plan = I.plans[name](g);
      return { busCounts, sceneCounts, soundState: Sound.ctx ? Sound.ctx.state : 'none' };
    };

    // 走到第 n 帧（按计划在对应帧开头执行动作）
    I.runTo = (n, render) => {
      while (I.step < n) {
        const acts = I.plan.at[I.step + 1];
        if (acts) for (const f of acts) f();
        I.tick();
      }
      const r = { step: I.step, ms: Math.round(gs().run.time * 1000) };
      // 截图：上一帧刚渲染完，同一个任务里直接读 canvas（帧循环停着时浏览器合成截图可能等不到新帧而超时）
      if (render) r.png = game.canvas.toDataURL('image/png');
      return r;
    };

    const still = (e, hp) => { e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = hp; return e; };
    const laser = (g) => g.weapons.owned.get('laser');
    // 每个用例：at[帧号] = 动作列表；shots = 触发前 / 命中 / 消退 1 / 消退 2 的帧号；end = 结束帧
    const plan = (at, hitStep, end) => ({ at, shots: { before: hitStep - 1, hit: hitStep, fade1: hitStep + 5, fade2: hitStep + 12 }, end });
    I.plans = {
      normal(g) {
        let e;
        return plan({
          2: [() => { e = still(g.enemies.spawn('slime', 130, 90, 1), 100); I.sid(e); }],
          5: [() => laser(g).hit(e, 40, 0, 0, 0)],
          9: [() => laser(g).hit(e, 70, 0, 0, 0)],
        }, 9, 30);
      },
      metal(g) {
        let e;
        return plan({
          2: [() => { e = still(g.enemies.spawn('riveter', 130, 90, 1), 200); I.sid(e); }],
          5: [() => laser(g).hit(e, 60, 0, 0, 0)],
          7: [() => laser(g).hit(e, 60, 0, 0, 0)],
          11: [() => laser(g).hit(e, 200, 0, 0, 0)],
        }, 11, 32);
      },
      crit(g) {
        let e;
        const ps = g.player.stats;
        let c0;
        return plan({
          // 朝左（负 scaleX）：从主角右边慢慢走过来，自己转成朝左，验证尸体保留朝向
          2: [() => { e = still(g.enemies.spawn('slime', 130, 90, 1), 200); e.speed = 20; I.sid(e); c0 = ps.critChance; ps.critChance = 1; }],
          5: [() => laser(g).hit(e, 30, 0, 0, 0)],
          9: [() => { laser(g).hit(e, 200, 0, 0, 0); ps.critChance = c0; }],
        }, 9, 30);
      },
      dot(g) {
        let e;
        return plan({
          // 命中 40 → 灼烧每层 dps = 40 × 0.25 = 10，持续 3 秒；剩 22 血约 2.2 秒烧死
          2: [() => { e = still(g.enemies.spawn('slime', 130, 90, 1), 62); I.sid(e); g.weapons.add('flame'); const f = g.weapons.owned.get('flame'); f.update = () => {}; }],
          5: [() => g.weapons.owned.get('flame').hit(e, 40, 0, 0, 0)],
        }, 5, 150);
      },
      elite(g) {
        let e;
        return plan({
          2: [() => {
            g.bosses.spawnElite();
            e = g.enemies.pool.active.find((x) => x.elite);
            e.setPosition(140, 90);
            still(e, 120);
            I.sid(e);
          }],
          5: [() => laser(g).hit(e, 50, 0, 0, 0)],
          9: [() => laser(g).hit(e, 100, 0, 0, 0)],
        }, 9, 40);
      },
      group(g) {
        const ring = () => {
          const list = [];
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const e = still(g.enemies.spawn(i % 3 === 2 ? 'bat' : 'slime', Math.cos(a) * 150, 250 + Math.sin(a) * 150, 1), 30);
            I.sid(e);
            list.push(e);
          }
          return list;
        };
        let a, b;
        return plan({
          2: [() => { a = ring(); }],
          5: [() => { for (const e of a) laser(g).hit(e, 50, 0, 0, 0); }],
          24: [() => { b = ring(); I.pools1 = { enemies: g.enemies.pool.active.length + g.enemies.pool.free.length, corpses: g.combat.deathFx.pool.active.length + g.combat.deathFx.pool.free.length }; }],
          27: [() => { for (const e of b) laser(g).hit(e, 50, 0, 0, 0); }],
        }, 5, 50);
      },
    };

    // 收尾：掉落、下一波刷怪（放开刷怪走 3 秒）、逻辑随机状态
    I.finish = () => {
      const g = gs();
      Sound.trace = null;
      const drops = {
        gems: g.xp.pool.active.map((o) => [Math.round(o.x), Math.round(o.y), o.value]),
        coins: g.coins.pool.active.map((o) => [Math.round(o.x), Math.round(o.y), o.value]),
        chests: g.pickups ? g.pickups.pool.active.map((o) => [o.kind, !!o.relic, Math.round(o.x), Math.round(o.y)]) : [],
      };
      const pools = {
        enemies: g.enemies.pool.active.length + g.enemies.pool.free.length,
        corpses: g.combat.deathFx.pool.active.length + g.combat.deathFx.pool.free.length,
        first: I.pools1 || null,
      };
      const logicCalls = Rng.calls - I.calls0;
      const last = g.enemies.serialSeq;
      g.spawner.update = Spawner.prototype.update.bind(g.spawner);
      for (let i = 0; i < 90; i++) I.tick();
      const wave = g.enemies.pool.active.filter((e) => e.serial > last).map((e) => [e.typeId, Math.round(e.x), Math.round(e.y)]);
      Sound.clock = null;
      return { log: I.log, drops, pools, logicCalls, wave, rngState: Rng.state(), endMs: Math.round(g.run.time * 1000) };
    };
  }, report.seed);

  for (const mode of MODES) {
    for (const name of CASES) {
      const setup = await page.evaluate(([n, m]) => window.__imp.setup(n, m), [name, mode]);
      const plan = await page.evaluate(() => ({ shots: window.__imp.plan.shots, end: window.__imp.plan.end }));
      const shots = {};
      if (mode === 'base') {
        for (const [phase, st] of Object.entries(plan.shots)) {
          const at = await page.evaluate((s) => window.__imp.runTo(s, true), st);
          const file = `impact-${name}-${phase}-${at.ms}ms.png`;
          fs.writeFileSync(`${out}/${file}`, Buffer.from(at.png.split(',')[1], 'base64'));
          delete at.png;
          report.shots.push(file);
          shots[phase] = at;
        }
      }
      await page.evaluate((s) => window.__imp.runTo(s, false), plan.end);
      const res = await page.evaluate(() => window.__imp.finish());
      ((report.cases[name] = report.cases[name] || {})[mode] = { setup, shots, ...res });
    }
  }
  await page.evaluate(async () => { const { Settings } = await import('./src/systems/settings.js'); const { Sound } = await import('./src/systems/sound.js'); Settings.setFx('high'); Sound.on = true; });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

// ---------- 整理 + 断言 ----------
const logic = (r) => JSON.stringify({ log: r.log.filter((x) => x.ev === 'damage' || x.ev === 'kill').map(({ ev, s, amt, eff, crit, el, k, type }) => [ev, s, amt, eff, crit, el, k, type]), drops: r.drops, wave: r.wave, rng: r.rngState, calls: r.logicCalls });
const sounds = (r) => r.log.filter((x) => x.name);
const tally = (r) => { const t = {}; for (const x of sounds(r)) { const c = (t[x.name] = t[x.name] || { play: 0, gap: 0, off: 0 }); c[x.r]++; } return t; };
const md = ['# T-037 战斗反馈回放（check-impact.mjs 生成）', '', `种子 ${report.seed}，每帧 33.3 ms，手动逐帧推进；限流按游戏时间。serial 是相对本用例第一只敌人的编号。`, ''];
report.summary = {};
for (const name of CASES) {
  const c = report.cases[name];
  if (!c || !c.base) { A(false, `${name}: 没有结果`); continue; }
  const base = c.base;
  for (const m of ['mute', 'low', 'base2']) {
    A(c[m] && logic(c[m]) === logic(base), `${name}: ${m} 的伤害 / 击杀 / 掉落 / 下一波 / 随机状态和 base 一致`);
  }
  A(c.base2 && JSON.stringify(sounds(c.base2).map((x) => [x.name, x.r, x.k])) === JSON.stringify(sounds(base).map((x) => [x.name, x.r, x.k])), `${name}: 重开后声音记录和第一次一致`);
  A(c.mute && sounds(c.mute).length === sounds(base).length && sounds(c.mute).every((x) => x.r === 'off'), `${name}: 静音时 Sound.play 调用次数不变、全部 off`);
  A(base.setup.soundState === 'running', `${name}: 音频已解锁（${base.setup.soundState}）`);
  for (const m of ['mute', 'low', 'base2']) {
    A(c[m] && JSON.stringify(c[m].setup.busCounts) === JSON.stringify(base.setup.busCounts) && JSON.stringify(c[m].setup.sceneCounts) === JSON.stringify(base.setup.sceneCounts), `${name}: ${m} 开局监听数和 base 一样（没有重复监听）`);
  }
  const kills = base.log.filter((x) => x.ev === 'kill');
  const corpses = base.log.filter((x) => x.ev === 'corpse');
  A(kills.length > 0, `${name}: 有击杀`);
  A(kills.every((x) => x.vis), `${name}: 被打死的怪死前在屏幕内可见（镜头每帧更新）`);
  for (const k of corpses) {
    A(k.key === k.ekey && k.key && k.key.startsWith('w-'), `${name}: 尸体用敌人当前的新图（${k.key} / ${k.ekey}）`);
    A(Math.abs(k.sx - k.esx) < 1e-3 && Math.abs(k.sy - k.esy) < 1e-3, `${name}: 尸体缩放和朝向延续（${k.sx},${k.sy} / ${k.esx},${k.esy}）`);
  }
  report.summary[name] = { sounds: tally(base), kills: kills.length, damage: base.log.filter((x) => x.ev === 'damage').length, crit: base.log.filter((x) => x.crit).length, drops: { gems: base.drops.gems.length, coins: base.drops.coins.length, chests: base.drops.chests.length }, wave: base.wave.length, pools: base.pools, shots: base.shots };
  md.push(`## ${name}`, '', `截图帧：${Object.entries(base.shots).map(([p, s]) => `${p} 第 ${s.step} 帧 ${s.ms} ms`).join('，')}`, '', '| 帧 | ms | 事件 | 详情 |', '|---|---|---|---|');
  for (const x of base.log) {
    let what, info;
    if (x.name) { what = `声音 ${x.name}`; info = x.r === 'play' ? `播放（音量 ×${x.v}）` : x.r === 'gap' ? '被限流' : '静音'; }
    else if (x.ev === 'damage') { what = '伤害'; info = `#${x.s} ${x.amt}（有效 ${x.eff}）${x.crit ? ' 暴击' : ''}${x.direct ? ' 直接' : ' 持续 / 连带'} ${x.el || ''}`; }
    else if (x.ev === 'kill') { what = '击杀'; info = `#${x.s} ${x.type}${x.elite ? ' 精英' : ''} 贴图 ${x.key}`; }
    else { what = '尸体'; info = `#${x.s} ${x.kind} ${x.key} 缩放 ${x.sx}, ${x.sy}`; }
    md.push(`| ${x.k} | ${x.ms} | ${what} | ${info} |`);
  }
  md.push('', `声音统计：${Object.entries(tally(base)).map(([n, t]) => `${n} 播放 ${t.play} / 限流 ${t.gap}`).join('；')}`, '');
}
// 用例特有的检查
const S = (n) => (report.cases[n] || {}).base;
if (S('crit')) {
  const crits = S('crit').log.filter((x) => x.ev === 'damage' && x.crit);
  A(crits.length === 2, 'crit: 两次直接命中都暴击');
  const c = S('crit').log.find((x) => x.ev === 'corpse');
  A(c && c.esx < 0 && c.sx < 0, `crit: 朝左的怪死后尸体仍朝左（${c && c.sx}）`);
}
if (S('dot')) {
  const log = S('dot').log;
  const ticks = log.filter((x) => x.ev === 'damage' && !x.direct);
  const tickSteps = new Set(ticks.map((x) => x.k));
  A(ticks.length >= 3, `dot: 灼烧跳了 ${ticks.length} 次`);
  A(!log.some((x) => x.name === 'hit' && tickSteps.has(x.k) && !log.some((y) => y.ev === 'damage' && y.direct && y.k === x.k)), 'dot: 灼烧跳字的帧没有 hit 声');
  A(log.some((x) => x.ev === 'kill'), 'dot: 灼烧烧死');
}
if (S('elite')) {
  A(S('elite').log.some((x) => x.ev === 'kill' && x.elite), 'elite: 击杀的是精英');
  A(S('elite').drops.chests.some((c) => c[0] === 'chest' && c[1]), 'elite: 掉了遗物宝箱');
}
if (S('group')) {
  const g = S('group');
  const kills = g.log.filter((x) => x.ev === 'kill');
  A(kills.length === 24, `group: 两批共 24 只被打死（${kills.length}）`);
  const firstStep = kills[0] && kills[0].k;
  A(kills.filter((x) => x.k === firstStep).length === 12, 'group: 第一批 12 只同一帧死');
  const killSounds = g.log.filter((x) => x.name === 'kill' && x.k === firstStep);
  A(killSounds.filter((x) => x.r === 'play').length === 1, `group: 同一帧击杀声只响一次（其余 ${killSounds.filter((x) => x.r === 'gap').length} 次被限流）`);
  A(g.pools.first && g.pools.enemies === g.pools.first.enemies && g.pools.enemies === 12, `group: 第二批复用敌人池（池里共 ${g.pools.enemies} 个）`);
}
fs.writeFileSync(`${out}/impact-timeline.md`, md.join('\n'));
report.shots.push('impact-timeline.md');
report.errors = errs;
// 完整逐条记录太长，JSON 里只留 base 的记录和汇总
for (const name of CASES) {
  const c = report.cases[name];
  if (!c) continue;
  for (const m of ['mute', 'low', 'base2']) if (c[m]) c[m] = { same: logic(c[m]) === logic(c.base), sounds: tally(c[m]), busCounts: c[m].setup.busCounts };
}
console.log(JSON.stringify(report, null, 1));
await browser.close();
