// T-053 战斗回放补齐九元素（Codex D19 §C，docs/design-review-d19.md；沿用 T-037 check-impact.mjs 的逐帧框架，只记录，不改音色 / 动画）：
//   九种单元素技能（火 烈焰喷射 / 水 潮汐环 / 冰 霜棱环 / 电 连锁闪电 / 风 旋风 / 土 岩盾 / 毒 毒沼路径 / 光 激光 / 暗 虚空），
//   每种一个用例：第 2 帧刷 3 只普通怪（史莱姆）+ 3 只金属怪（铆甲爬虫），第 5 帧先各打一下（不致死），第 9 帧同一帧全部打死。
//   三种设置各跑一遍：base（特效高、数字开）、low（特效低）、nonum（伤害数字关）。base 第 7 帧在击杀区放 3 发敌方子弹（弹幕遮挡样片）。
//   截图（实际游戏时间写进文件名）：命中前（第 8 帧）、命中（第 9 帧）、约 150 ms（+5 帧）、约 230 ms（+7 帧）、消退（+15 帧）；
//     low / nonum 只截命中和约 150 ms。文件 impact9-<元素>-<设置>-<阶段>-<ms>ms.png
//   记录：击杀帧、活跃尸体峰值、光效池（combat.flashes）峰值和被限量的光斑数、伤害数字池峰值、声音播放 / 限流次数、敌方子弹数。
//   断言：6 只都在第 9 帧死（同帧击杀）；三种设置的伤害 / 击杀一致；数字关时不出伤害数字；电击杀闪烁照旧（击杀走电焦尸体）。
// 用法（CI：tools/test/ci.sh）：node check-impact-elements.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），另写 impact9-summary.md
/**
 * @module M04
 * @feature ES-IMPACT-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；只读 / 记录，不改结算
 * @depends M04/combat.hit damage kill flash, M06/death-fx, M06/sound.trace, systems/behaviors.shoot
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
const ELS = { fire: 'flame', water: 'nova', ice: 'orbit', thunder: 'chain', wind: 'tornado', earth: 'guard', poison: 'trail', light: 'laser', void: 'voidorb' };
const MODES = ['base', 'low', 'nonum'];
const HIT = 9;
const SHOTS = { base: { before: HIT - 1, hit: HIT, t150: HIT + 5, t230: HIT + 7, fade: HIT + 15 }, low: { hit: HIT, t150: HIT + 5 }, nonum: { hit: HIT, t150: HIT + 5 } };
const END = HIT + 20;
const report = { seed: 20261216, cases: {}, shots: [] };

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  await page.evaluate(async ({ SEED, ELS, HIT }) => {
    const game = window.__ES;
    const { Sound } = await import('./src/systems/sound.js');
    const { Settings } = await import('./src/systems/settings.js');
    Sound.unlock();
    for (let i = 0; i < 20 && Sound.ctx && Sound.ctx.state !== 'running'; i++) { await Sound.ctx.resume(); await new Promise((r) => setTimeout(r, 50)); }
    game.loop.sleep();
    const DT = 1000 / 30;
    const I = (window.__imp9 = { t: 1e6, step: 0 });
    const gs = () => game.scene.getScene('Game');
    I.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    I.peak = () => {
      const g = gs(), P = I.P;
      P.corpses = Math.max(P.corpses, g.combat.deathFx.pool.active.length);
      P.flashes = Math.max(P.flashes, g.combat.flashes.active.length);
      P.numbers = Math.max(P.numbers, g.combat.texts.active.length); // 伤害数字池
      P.shots = Math.max(P.shots, g.behaviors.shots.filter((s) => s.life > 0).length);
    };
    I.tick = () => {
      I.t += DT;
      game.scene.update(I.t, DT);
      I.render();
      I.step++;
      const ms = Math.round(gs().run.time * 1000);
      for (const x of I.log) if (x.k === undefined) { x.k = I.step; x.ms = ms; }
      I.peak();
    };
    I.setup = (el, mode) => {
      Settings.setFx(mode === 'low' ? 'low' : 'high');
      if (Settings.numbers !== (mode !== 'nonum')) Settings.toggle('numbers');
      Sound.on = true;
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'laser', seed: SEED });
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
      const id = ELS[el];
      if (!g.weapons.owned.has(id)) g.weapons.add(id);
      const w = g.weapons.owned.get(id);
      w.update = () => {};
      I.w = w;
      I.log = [];
      I.step = 0;
      I.base = null;
      I.P = { corpses: 0, flashes: 0, numbers: 0, shots: 0 };
      I.thr0 = g.combat.flashesThrottled || 0;
      Sound.last = {};
      Sound.recent = {};
      Sound.clock = () => gs().run.time;
      Sound.trace = I.log;
      const sid = (e) => { if (I.base === null) I.base = e.serial; return e.serial - I.base; };
      I.sid = sid;
      g.bus.on('damage', (ev) => I.log.push({ ev: 'damage', s: sid(ev.e), amt: Math.round(ev.amount * 100) / 100, el: ev.element, direct: ev.direct }));
      g.bus.on('kill', (ev) => I.log.push({ ev: 'kill', s: sid(ev.e), type: ev.e.typeId, fx: ev.e.lastElement || null }));
      const still = (e, hp) => { e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = hp; return e; };
      let foes = [];
      I.plan = {
        2: () => { foes = [0, 1, 2].map((i) => still(g.enemies.spawn('slime', 110 + i * 45, 90, 1), 60)).concat([0, 1, 2].map((i) => still(g.enemies.spawn('riveter', 110 + i * 45, 160, 1), 120))); foes.forEach(sid); },
        5: () => { for (const e of foes) if (!e.dead) w.hit(e, 20, 0, 0, 0); },
        7: () => {
          if (mode !== 'base') return;
          // 弹幕遮挡样片：一只毒蟾在左边朝击杀区打 3 发，挪到击杀区附近慢慢飞过
          const toad = still(g.enemies.spawn('toad', -260, 125, 1), 1e6);
          const b = toad.def.behavior;
          for (let k = 0; k < 3; k++) g.behaviors.shoot(toad, b, 1, 0);
          let n = 0;
          for (const s of g.behaviors.shots) if (s.life > 0 && n < 3) { s.x = 100 + n * 50; s.y = 115 + n * 12; s.vx = 60; s.vy = 0; n++; }
        },
        [HIT]: () => { for (const e of foes) if (!e.dead) w.hit(e, 5000, 0, 0, 0); },
      };
      return { weapon: id, soundState: Sound.ctx ? Sound.ctx.state : 'none' };
    };
    I.runTo = (n, render) => {
      while (I.step < n) {
        const f = I.plan[I.step + 1];
        if (f) f();
        I.tick();
      }
      const r = { step: I.step, ms: Math.round(gs().run.time * 1000) };
      if (render) r.png = game.canvas.toDataURL('image/png');
      return r;
    };
    I.finish = () => {
      const g = gs();
      Sound.trace = null;
      Sound.clock = null;
      const snd = {};
      for (const x of I.log) if (x.name) { const c = (snd[x.name] = snd[x.name] || { play: 0, gap: 0, off: 0 }); c[x.r]++; }
      return { log: I.log.filter((x) => !x.name), sounds: snd, peak: I.P, flashThrottled: (g.combat.flashesThrottled || 0) - I.thr0 };
    };
  }, { SEED: report.seed, ELS, HIT });

  for (const el of Object.keys(ELS)) {
    for (const mode of MODES) {
      const setup = await page.evaluate(([e, m]) => window.__imp9.setup(e, m), [el, mode]);
      const shots = {};
      for (const [phase, st] of Object.entries(SHOTS[mode])) {
        const at = await page.evaluate((s) => window.__imp9.runTo(s, true), st);
        const file = `impact9-${el}-${mode}-${phase}-${at.ms}ms.png`;
        fs.writeFileSync(`${out}/${file}`, Buffer.from(at.png.split(',')[1], 'base64'));
        delete at.png;
        report.shots.push(file);
        shots[phase] = at;
      }
      await page.evaluate((s) => window.__imp9.runTo(s, false), END);
      const res = await page.evaluate(() => window.__imp9.finish());
      ((report.cases[el] = report.cases[el] || {})[mode] = { setup, shots, ...res });
    }
  }
  await page.evaluate(async () => { const { Settings } = await import('./src/systems/settings.js'); Settings.setFx('high'); if (!Settings.numbers) Settings.toggle('numbers'); });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

// ---------- 断言 + 汇总 ----------
const logic = (r) => JSON.stringify(r.log.filter((x) => x.ev === 'kill').map((x) => [x.s, x.k, x.type]));
const md = ['# T-053 九元素击杀回放（check-impact-elements.mjs 生成）', '', `种子 ${report.seed}，每帧 33.3 ms，手动逐帧推进；第 ${HIT} 帧同一帧打死 3 只史莱姆 + 3 只铆甲爬虫。`, '',
  '| 元素 | 技能 | 设置 | 击杀帧 | 尸体峰值 | 光效峰值 / 被限量 | 数字峰值 | 子弹峰值 | 声音（播放 / 限流） | 截图帧（实际 ms） |', '|---|---|---|---|---|---|---|---|---|---|'];
for (const el of Object.keys(ELS)) {
  const c = report.cases[el];
  if (!c || !c.base) { A(false, `${el}: 没有结果`); continue; }
  for (const mode of MODES) {
    const r = c[mode];
    if (!r) { A(false, `${el}/${mode}: 没有结果`); continue; }
    const kills = r.log.filter((x) => x.ev === 'kill');
    A(kills.length === 6 && kills.every((x) => x.k === HIT), `${el}/${mode}: 6 只同一帧（第 ${HIT} 帧）被打死（${kills.map((x) => x.k).join(',')}）`);
    if (mode !== 'base') A(logic(r) === logic(c.base), `${el}/${mode}: 击杀和 base 一致`);
    if (mode === 'nonum') A(r.peak.numbers === 0, `${el}/nonum: 不出伤害数字（峰值 ${r.peak.numbers}）`);
    const snd = Object.entries(r.sounds).map(([n, t]) => `${n} ${t.play}/${t.gap}`).join('，');
    md.push(`| ${el} | ${r.setup.weapon} | ${mode} | ${kills.length ? kills[0].k : '—'} | ${r.peak.corpses} | ${r.peak.flashes} / ${r.flashThrottled} | ${r.peak.numbers} | ${r.peak.shots} | ${snd} | ${Object.entries(r.shots).map(([p, s]) => `${p} ${s.step}帧 ${s.ms}`).join('；')} |`);
  }
  A(c.base.peak.shots >= 3, `${el}: 弹幕遮挡样片里有 3 发敌方子弹（${c.base.peak.shots}）`);
}
const th = report.cases.thunder && report.cases.thunder.base;
// 电击杀闪烁在尸体上（DeathFx thunder：白 / 蓝紫交替），不走光效池
if (th) { const k = th.log.filter((x) => x.ev === 'kill'); A(k.length === 6 && k.every((x) => x.fx === 'thunder') && th.peak.corpses > 0, `电：击杀走电焦尸体（保留电击杀闪烁）（${k.map((x) => x.fx).join(',')}，尸体峰值 ${th.peak.corpses}）`); }
fs.writeFileSync(`${out}/impact9-summary.md`, md.join('\n'));
report.shots.push('impact9-summary.md');
for (const el of Object.keys(report.cases)) for (const m of MODES) if (report.cases[el][m]) report.cases[el][m].log = report.cases[el][m].log.length;
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
