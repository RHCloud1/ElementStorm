// 站着不动能不能活（负责人 12-25：「挂机其实没关系 但是不能一个元素就挂机 最好是几个元素一起能挂机」）。
// 真实关卡的后段：这张图自己的怪、精英、首领、血量和刷怪速度都照正式的，主角站着一动不动、不按按钮、不喝血。
//   窗口 = 关底首领出场前 150 秒到出场后 30 秒（一共 180 秒，正好是技能成型以后）；三种敌情按种子轮着来。@from=90 = 从第 90 秒开始量（中段，怪还不多）。
//   主角按「最容易挂机」算：经验自动飞过来（磁环），每升一级照常回两成血；配好的技能满级，不再选卡。
// 形态（ids 写一个技能，例如 nova）：满级 / 觉醒甲 / 觉醒乙，各自「被动没有」和「被动全满」（八个被动都 5 级）。
// 几个技能一起（ids 写 nova+orbit+guard）：都满级，前两个觉醒甲；写 nova*orbit 是这两个融合。
// 结果：死了几局 / 中位第几秒死（180 秒里）、每分钟挨多少（contact 碰撞 / shot 子弹 / skill 首领技能）、每分钟杀几只、身边 90 以内平均几只。
// ids 后面可以加 @s=14 只打第 1、4 关（默认 1、4、5 关）；@full=1 只量被动全满；@mag=0 经验不自动飞过来；@btn=1 按钮好了就按；
//   临时换数（正式数值不动）：@W.nova.tire.mul=0.4（config/weapons.js）、@A.guard.mods.plateMul=0.95（觉醒甲）、@B.…（觉醒乙）、@S.refreezeGap=0.8（elements.js STATUS）。
// 死了不停，回满接着记，这样每一局都有同样长的数据。只看不断言。
// 用法（GitHub Actions balance.yml，groups=afk）：node balance-afk.mjs [url] [outDir] [seeds=6] [ids=nova] → afk-<id>.json
/**
 * @module M10
 * @feature ES-BAL-14
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏状态、不改正式数值；机器人结果不代替真人
 * @depends M01/specs, M05/spawner, M05/bosses, config/intel applyIntel
 * @verify tools/test/balance-afk.mjs
 * @evidence docs/design-main-element.md
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const [S0, S1] = (/^\d+-\d+$/.test(process.argv[4] || '') ? process.argv[4] : `1-${process.argv[4] || 6}`).split('-').map(Number);
const [WHAT, ...tw] = String(process.argv[5] || 'nova').split('@'), OPT = Object.fromEntries(tw.map((s) => s.split('=')));
const STAGES = String(OPT.s || '145').split('').map(Number), KINDS = ['swarm', 'armor', 'rush'];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], samples = [];

const SINGLE = !/[+*]/.test(WHAT);
const FORMS = [];
for (const full of OPT.full ? [1] : [0, 1]) for (const [key, spec] of SINGLE ? [['满级', 0], ['觉醒甲', 1], ['觉醒乙', 2]] : [['一起', 1]]) FORMS.push({ key: `${key}${full ? '·被动全满' : ''}`, spec, full });

const run = async (page, form, stage, seed) => {
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const sc = sm.getScene(k); if (sc && (sc.sys.isActive() || sc.sys.isPaused())) sm.stop(k); }
    if (!sm.getScene('Menu').sys.isActive()) sm.start('Menu');
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.waitForTimeout(60);
  await page.evaluate(async ({ what, kind, seed, stage }) => {
    const { Rng } = await import('./src/core/rng.js');
    const { applyIntel } = await import('./src/config/intel.js');
    const { stageAt } = await import('./src/config/stages.js');
    const sm = window.__ES.scene, G = sm.getScene('Game'), proto = Object.getPrototypeOf(G);
    window.__realRandom = window.__realRandom || Math.random;
    G.update = function () {};
    G.create = function (data) {
      let a = seed * 0x9e3779b9;
      Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      Rng.seed(seed * 0x9e3779b9);
      const r = proto.create.call(this, data);
      this.spawner.table = applyIntel(stageAt(stage), kind).spawn;
      this.spawner.seg = null;
      return r;
    };
    sm.getScene('Menu').scene.start('Game', { stage, main: what.split(/[+*]/)[0], trial: true });
  }, { what: WHAT, kind: KINDS[seed % 3], seed, stage });
  await page.waitForFunction(() => { const g = window.__ES?.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 60000 });
  return page.evaluate(async ({ what, form, opt }) => {
    const { SPECS, AWAKEN_B } = await import('./src/config/specs.js');
    const { PAIRS, pairByKey, elementOfSkill } = await import('./src/config/fusions.js');
    const { xpToNext } = await import('./src/config/game.js');
    const { WEAPONS } = await import('./src/config/weapons.js');
    const { PASSIVES } = await import('./src/config/upgrades.js');
    const gs = window.__ES.scene.getScene('Game'), p = gs.player, w = gs.weapons, run = gs.run;
    gs.scene.pause();
    window.__ES.scene.getScene('Hud')?.scene.pause();
    gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => { gs.activeTip = null; }; gs.openEncounter = () => {}; gs.endRun = () => {}; gs.settle = () => {};
    if (gs.encounters) gs.encounters.update = () => {};
    gs.combat.showNumber = () => {}; gs.combat.showReaction = () => {};
    gs.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    // 临时换数：路径 = W 技能表 / A 觉醒甲 / B 觉醒乙 / S 状态
    const ROOT = { W: WEAPONS, A: SPECS, B: AWAKEN_B, S: (await import('./src/config/elements.js')).STATUS };
    for (const [k, v] of Object.entries(opt)) {
      const path = k.split('.');
      if (path.length < 2) continue;
      let o = ROOT[path[0]];
      for (const q of path.slice(1, -1)) o = o[q];
      o[path[path.length - 1]] = +v;
    }
    // 配技能
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear(); w.consumed.clear();
    let left = 2;
    for (const part of what.split('+')) {
      const ids = part.split('*');
      for (const id of ids) { w.add(id); w.owned.get(id).level = 5; }
      if (ids.length === 2) {
        const els = ids.map((id) => elementOfSkill(WEAPONS[id])), pair = pairByKey([...els].sort().join('+')) || PAIRS.find((q) => els.every((e) => q.els.includes(e)));
        const host = ids.includes(pair.host) ? pair.host : ids[0];
        w.fuse(host, ids.find((id) => id !== host), pair);
      } else if (form.spec && left-- > 0) w.owned.get(part).specWith((form.spec === 2 ? AWAKEN_B : SPECS)[part]);
    }
    gs.actives.setMain(opt.btn ? what.split(/[+*]/)[0] : null);
    gs.upgrades.passives.clear();
    if (form.full) for (const k of Object.keys(PASSIVES)) gs.upgrades.passives.set(k, 5);
    gs.upgrades.recalcPlayer();
    p.hp = p.stats.maxHp; p.alive = true;
    if (opt.mag !== '0') gs.xp.auto = { start: 900, accel: 4000, max: 2400 };
    // 从关底首领前 150 秒开始；早就该打完的首领不补
    const last = gs.stage.bosses[gs.stage.bosses.length - 1].at, T0 = opt.from ? +opt.from : last - 150, end = Math.min(last, T0 + 150), B = gs.bosses;
    // 真人打到这时大约几级（balance-intel 整局实测：90 秒 29 级、150 秒 39、240 秒 53、330 秒 66）
    run.level = Math.round(T0 < 90 ? 14 + (T0 - 30) / 4 : 29 + (T0 - 90) * 0.155); run.xp = 0; run.xpNext = xpToNext(run.level);
    run.time = T0;
    while (B.schedule[B.bossIndex] && B.schedule[B.bossIndex].at < T0) B.bossIndex++;
    const M = { contact: 0, shot: 0, skill: 0, other: 0 }, deaths = [];
    let free = 0; // 首领不在场时死了几次
    const td = p.takeDamage.bind(p);
    p.takeDamage = (amount, kind = 'other') => {
      const h0 = p.hp, ok = td(amount, kind);
      if (ok) M[kind] = (M[kind] || 0) + h0 - p.hp;
      if (!p.alive || p.hp <= 0) { deaths.push(+(run.time - T0).toFixed(1)); if (!B.boss) free++; p.alive = true; p.hp = p.stats.maxHp; }
      return ok;
    };
    const dt = 1 / 30, k0 = run.kills, l0 = run.level;
    let near = 0, frames = 0, alive = 0, low = 1e9;
    while (run.time < end + 30) {
      if (opt.btn && gs.actives.main && gs.actives.ready) gs.actives.trigger();
      gs.snapT = 1e9; run.victory = false; run.over = false; run.sweep = false; gs.relicPending = 0;
      gs.step(0, dt * 1000);
      gs.cameras.main.preRender();
      gs.xp.pending = 0;
      frames++; alive += gs.enemies.count; low = Math.min(low, p.hp);
      gs.enemies.pool.forEachActive((e) => { if (!e.dead && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 8100) near++; });
    }
    Math.random = window.__realRandom;
    const pm = (v) => Math.round((v / (end + 30 - T0)) * 60), hurt = M.contact + M.shot + M.skill + M.other;
    return { dead: deaths.length ? deaths[0] : null, deaths: deaths.length, free, maxHp: Math.round(p.stats.maxHp), low: Math.round(low), hurt: pm(hurt), contact: pm(M.contact), shot: pm(M.shot), skill: pm(M.skill), other: pm(M.other), kills: pm(run.kills - k0), lv: run.level - l0, near: +(near / frames).toFixed(1), alive: Math.round(alive / frames) };
  }, { what: WHAT, form, opt: OPT });
};

const open = async () => {
  const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000 });
  return page;
};
try {
  const pages = await Promise.all([0, 1, 2, 3].map(open));
  const queue = [];
  for (let seed = S0; seed <= S1; seed++) for (const stage of STAGES) for (const f of FORMS) queue.push([f, stage, seed]);
  await Promise.all(pages.map(async (page) => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      const t0 = Date.now();
      try { samples.push({ form: j[0].key, stage: j[1], seed: j[2], ...(await run(page, ...j)), ms: Date.now() - t0 }); } catch (e) { errs.push(`${j[0].key} ${j[1]} ${j[2]}: ${String(e.stack || e).slice(0, 500)}`); page = await open(); }
    }
  }));
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
for (const f of FORMS) for (const s of STAGES) {
  const L = samples.filter((x) => x.form === f.key && x.stage === s);
  if (L.length) console.log(`${WHAT} 第${s}关 ${f.key} 死 ${L.filter((x) => x.dead !== null).length}/${L.length} 第几秒=${med(L.map((x) => x.dead ?? 999))} ` + ['deaths', 'hurt', 'contact', 'shot', 'skill', 'kills', 'lv', 'near', 'alive', 'maxHp', 'ms'].map((k) => `${k}=${med(L.map((x) => x[k]))}`).join(' '));
}
fs.writeFileSync(`${out}/afk-${WHAT.replace(/\*/g, 'x')}${tw.length ? '@' + tw.join('@') : ''}.json`, JSON.stringify({ id: WHAT, opt: OPT, seeds: `${S0}-${S1}`, samples, errors: errs }));
console.log(JSON.stringify({ samples: samples.length, errors: errs.slice(0, 5) }));
if (errs.length) process.exit(1);
