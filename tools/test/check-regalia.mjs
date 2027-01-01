// 元素圣器（ES-REGALIA-01 / 02，T-159、T-160、T-161）：
//   own    新账号只有一件；解锁起手元素补发，重复补不多发；旧档一次补齐；每个角色各记各的；没有的换不上，坏数据退回合法的一件
//   off    试验关着：不写存档、按钮跟着起手，冷却和伤害都和原来一样
//   table  九种起手 × 九件圣器：按钮换成圣器那一系，能放出来，强度看起手等级，同系冷却 -5%，不多学技能、不吸收元素
//   grow   起手升级、融合以后按钮跟着变强，后来再学同系元素不会再加一份；起手被融合用掉还留着
//   hit    +5% 只给对应元素的伤害，融合取一半，只算一次
//   keep   存档读回来还是开局那件，换装、关开关都不影响正在打的一局；旧快照按老规则；每日和训练场不带
//   page   主界面入口、圣器页、先看两边再换、返回键
// 用法（CI：tools/test/ci.sh）：node check-regalia.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 regalia-*.png
/**
 * @module M08
 * @feature ES-REGALIA-01.t
 * @owner Claude（设计 Codex 大纲第 9 章）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/regalia.js, config/regalia.js, scenes/RegaliaScene, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A, errs } = S, R = {};
const SKILL = { light: 'laser', void: 'voidorb', fire: 'flame', water: 'nova', thunder: 'chain', wind: 'tornado', ice: 'orbit', poison: 'trail', earth: 'guard' };
const back = () => page.evaluate(() => window.__esBack());
const scene = async (key) => { await page.waitForFunction((k) => window.__ES.scene.isActive(k), key, { timeout: 15000, polling: 50 }); await page.waitForTimeout(400); };
try {
  // ---- 收藏 ----
  R.own = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Regalia } = await import('./src/systems/regalia.js'), o = {};
    const clear = (n) => { for (let i = 1; i <= n; i++) Save.data.best[i] = { ...(Save.data.best[i] || {}), cleared: true, stars: 1 }; };
    Save.data.best = {}; delete Save.data.regalia; // 旧档没有这一栏
    o.first = Regalia.sync().join(); clear(1); o.one = Regalia.sync().join(); o.again = Regalia.sync().length; clear(4); o.rest = Regalia.sync().length; o.n = Regalia.data().own.length; o.uniq = new Set(Regalia.data().own).size;
    o.follow = Regalia.worn('wanderer', 'chain'); o.wear = Regalia.wear('wanderer', 'wind'); o.kept = Regalia.worn('wanderer', 'chain') + Regalia.worn('wanderer', 'flame'); o.other = Regalia.worn('someone', 'chain');
    Save.data.regalia.by.wanderer = 'nothing'; o.bad = Regalia.worn('wanderer', 'chain'); Save.data.regalia = { own: ['light'], by: { wanderer: 'ice' } }; o.miss = Regalia.worn('wanderer', 'laser'); o.none = Regalia.wear('wanderer', 'ice') || Regalia.wear('wanderer', 'zzz');
    Save.data.regalia = { own: 'x', by: null }; o.broken = Regalia.sync().length; Save.data.regalia = { own: [], by: {} }; Save.data.trials = []; return o;
  });
  { const o = R.own; A(o.first === 'light' && o.one === 'void,fire' && o.again === 0 && o.rest === 6 && o.n === 9 && o.uniq === 9 && o.follow === 'thunder' && o.wear && o.kept === 'windwind' && o.other === 'thunder' && o.bad === 'thunder' && o.miss === 'light' && !o.none && o.broken === 9, `收藏 ${JSON.stringify(o)}`); }

  // ---- 关着 ----
  await S.start([], { stage: 1, main: 'chain' });
  R.off = await page.evaluate(async () => { const { g } = window.T, { Save } = await import('./src/systems/save.js'); return { own: Save.data.regalia.own.length, run: g.run.regalia === undefined, skill: g.actives.main.skill, cd: g.actives.cdMax, mul: g.weapons.owned.get('chain').studyMul(), snap: window.T.snap().run.regalia === undefined }; });
  A(R.off.own === 0 && R.off.run && R.off.skill === 'chain' && R.off.cd === 24 && R.off.mul === 1 && R.off.snap, `关着 ${JSON.stringify(R.off)}`);

  // ---- 九种起手 × 九件圣器 ----
  R.table = {};
  for (const main of Object.keys(SKILL)) {
    await S.start(['regalia'], { stage: 1, main: SKILL[main] });
    R.table[main] = await page.evaluate(async ({ main, SKILL }) => {
      const { T } = window, { g } = T, { MAIN_ACTIVES } = await import('./src/config/actives.js'), { Regalia } = await import('./src/systems/regalia.js'), bad = [];
      if (g.run.regalia !== main) bad.push(`默认不是同系 ${g.run.regalia}`);
      const inst = g.weapons.mainInst, a = g.actives; T.still();
      for (const el of Object.keys(SKILL)) {
        g.run.regalia = Regalia.live = el; g.setRules(2); inst.level = 5; a.cd = 0; g.enemies.releaseAll();
        const def = MAIN_ACTIVES[SKILL[el]], mobs = Array.from({ length: 10 }, (_, i) => T.mob(Math.cos(i * 0.628) * (i < 2 ? 24 : 90), Math.sin(i * 0.628) * (i < 2 ? 24 : 90))), pushed = a.stats.pushed; // 两只贴身：火甲要碰到才炸
        if (a.main !== def) bad.push(`${el} 按钮不对`);
        if (Math.abs(a.cdMax - def.act.cd * (el === main ? 0.95 : 1)) > 1e-6) bad.push(`${el} 冷却 ${a.cdMax}`);
        const p5 = a.power(); inst.level = 1; if (Math.abs(p5 - 1) > 1e-6 || Math.abs(a.power() - 0.3) > 1e-6) bad.push(`${el} 强度 ${p5} ${a.power()}`); inst.level = 5;
        if (!a.trigger() || a.trigger()) bad.push(`${el} 放不出来或者能连放`);
        g.player.hp -= 5; T.go(6);
        if (el === 'wind' ? a.stats.pushed === pushed : !mobs.some((e) => e.hp < e.maxHp)) bad.push(`${el} 没碰到怪`);
      }
      if (g.weapons.owned.size !== 1 || g.weapons.consumed.size) bad.push('多了技能或吸收了元素');
      return bad;
    }, { main, SKILL });
    A(R.table[main].length === 0, `${main} 起手 ${R.table[main].join('；')}`);
  }

  // ---- 成长：光起手带风翼 ----
  await page.evaluate(async () => { const { Regalia } = await import('./src/systems/regalia.js'); Regalia.wear('wanderer', 'wind'); });
  await S.start(['regalia'], { stage: 1, main: 'laser', character: 'wanderer' });
  R.grow = await page.evaluate(() => {
    const { T } = window, { g } = T, a = g.actives, o = { on: g.run.regalia, name: a.main.name, cd: a.cdMax, lv1: a.power() };
    g.weapons.mainInst.level = 5; o.lv5 = a.power(); T.learn('wind', 5); o.learnt = a.power(); T.learn('fire', 5); o.fuse = T.fuse('light+fire') || T.fuse('fire+light'); o.fused = a.power(); o.cdAfter = a.cdMax; o.still = a.main.name; o.press = a.trigger(); return o;
  });
  { const o = R.grow; A(o.on === 'wind' && o.name === '破阵风暴' && o.cd === 5.5 && o.lv1 === 0.3 && o.lv5 === 1 && o.learnt === 1 && o.fuse && Math.abs(o.fused - 1.7) < 1e-6 && o.cdAfter === 5.5 && o.still === '破阵风暴' && o.press, `成长 ${JSON.stringify(o)}`); }
  // 光暗融合（主线优先项）：融合以后圣器照常
  await S.start(['regalia'], { stage: 1, main: 'laser', character: 'wanderer' });
  R.sun = await page.evaluate(() => { const { T } = window, { g } = T; g.weapons.mainInst.level = 5; T.learn('void', 5); const o = { fuse: T.fuse('light+void') || T.fuse('void+light') }; o.name = g.actives.main.name; o.power = g.actives.power(); for (let i = 0; i < 6; i++) T.mob(80, i * 20 - 50); o.press = g.actives.trigger(); T.go(3); o.pushed = g.actives.stats.pushed; return o; });
  A(R.sun.fuse && R.sun.name === '破阵风暴' && R.sun.power === 1.7 && R.sun.press && R.sun.pushed > 0, `光暗融合以后 ${JSON.stringify(R.sun)}`);

  // ---- 伤害：+5% 只给对应元素，只算一次 ----
  R.hit = await page.evaluate(async () => {
    const { T } = window, { g } = T, { Regalia } = await import('./src/systems/regalia.js'), o = {}; Regalia.live = 'light';
    o.same = Regalia.dmg(['light']); o.half = Regalia.dmg(['light', 'void']); o.none = Regalia.dmg(['fire']);
    const mul = (el) => { Regalia.live = el; const w = g.actives.source(); w._studyAt = undefined; return w.studyMul(); }; o.src = [mul('wind'), mul('light')]; Regalia.live = g.run.regalia; return o;
  });
  A(R.hit.same === 0.05 && R.hit.half === 0.025 && R.hit.none === 0 && R.hit.src.join() === '1.05,1', `元素伤害 ${JSON.stringify(R.hit)}`);

  // ---- 续局、关开关、旧快照、每日、训练场 ----
  const snap = await page.evaluate(async () => { const { Regalia } = await import('./src/systems/regalia.js'); window.T.g.actives.cd = 3; const s = window.T.snap(); Regalia.wear('wanderer', 'ice'); return s; });
  const look = () => page.evaluate(() => { const g = window.T.g; return [g.run.regalia || '-', g.actives.main ? g.actives.main.skill : '-', +g.actives.cd.toFixed(1)].join(); });
  await S.start([], { resume: snap }); R.resume = await look();
  const old = JSON.parse(JSON.stringify(snap)); delete old.run.regalia; old.run.trials = undefined;
  await S.start(['regalia'], { resume: old }); R.old = await look();
  await S.start(['regalia'], { stage: 1, main: 'laser', training: true }); R.train = await look();
  const day = await page.evaluate(async () => (await import('./src/systems/daily.js')).Daily.key());
  await S.start(['regalia'], { daily: day }); R.daily = await page.evaluate(() => { const g = window.T.g; return [!!g.daily, g.run.regalia || '-', g.actives.main.skill === g.mainWeapon].join(); });
  await S.start(['regalia'], { stage: 1, main: 'laser', character: 'wanderer' }); R.next = await look();
  A(/^wind,tornado,(3|2\.[5-9])$/.test(R.resume) && /^-,laser,(3|2\.[5-9])$/.test(R.old) && R.train === '-,-,0' && R.daily === 'true,-,true' && R.next === 'ice,orbit,0', `续局 ${[R.resume, R.old, R.train, R.daily, R.next].join(' | ')}`);

  // ---- 倒下复活、带着核心、换成云端的存档（T-161） ----
  await page.evaluate(async () => { const { Regalia } = await import('./src/systems/regalia.js'); Regalia.wear('wanderer', 'wind'); (await import('./src/systems/save.js')).Save.data.gold = 1e6; });
  await S.start(['regalia'], { stage: 1, main: 'laser', character: 'wanderer' });
  R.revive = await page.evaluate(() => { const { T } = window, { g, p } = T, a = g.actives; g.weapons.mainInst.level = 5; T.go(0.2); a.cd = 4; p.hp = 0; p.alive = false; g.run.over = true; g.revive(); const o = [g.run.regalia, a.main.skill, a.power(), p.alive].join(), c = a.cd <= 4; a.cd = 0; return [o, c, a.trigger()].join(); });
  A(R.revive === 'wind,tornado,1,true,true,true', `复活 ${R.revive}`);
  R.core = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Runes } = await import('./src/systems/runes.js'), { Regalia } = await import('./src/systems/regalia.js'), o = {}, before = JSON.stringify(Save.data.regalia);
    Save.data.lastMain = 'laser'; Save.data.trials = ['regalia']; Regalia.wear('wanderer', 'wind'); o.btn = Runes.button; o.hero = Runes.hero; Save.data.trials = []; o.off = Runes.button; Save.data.trials = ['regalia'];
    // 云端那份是没有圣器的旧档：换过来以后按它解锁的起手元素补发，不带走这边选的
    const mine = JSON.parse(JSON.stringify(Save.data)), cloud = JSON.parse(JSON.stringify(Save.data)); delete cloud.regalia; cloud.best = { 1: { cleared: true, stars: 1 } };
    Save.replace(cloud); o.cloud = [Regalia.sync().length, Regalia.data().own.length, Regalia.worn('wanderer', 'laser')].join(); o.twice = Regalia.sync().length;
    Save.replace(mine); o.mine = [Regalia.sync().length, Regalia.data().own.length, Regalia.worn('wanderer', 'laser')].join(); o.same = JSON.stringify(Save.data.regalia) === before; return o;
  });
  { const o = R.core; A(o.btn === 'wind' && o.hero === 'light' && o.off === 'light' && o.cloud === '3,3,light' && o.twice === 0 && o.mine === '0,9,wind', `核心和云档 ${JSON.stringify(o)}`); }
  await S.start(['regalia'], { stage: 1, main: 'laser', character: 'wanderer' });

  // ---- 战斗里的说明 ----
  await page.evaluate(() => { const { T } = window; for (let i = 0; i < 8; i++) T.mob(Math.cos(i * 0.785) * 130, Math.sin(i * 0.785) * 130); T.g.scene.resume(); });
  await S.shot('regalia-hud', 700);
  await page.evaluate(() => { window.__ES.scene.getScene('Hud').openPause(); }); await scene('Pause');
  await S.shot('regalia-pause', 400);

  // ---- 页面 ----
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'); Save.data.run = null; Save.data.regalia = { own: [], by: {} }; Save.data.lastMain = 'laser'; Save.data.trials = ['regalia'];
    window.__ES.registry.set('storm-entered', true); window.T.g.scene.stop('Hud'); window.__ES.scene.stop('Pause'); window.T.g.scene.start('Menu');
  });
  await scene('Menu');
  R.home = await page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'); return { el: s.regaliaBtn && s.regaliaBtn.el, note: s.toastT && s.toastT.text }; });
  await S.shot('regalia-home', 700);
  A(R.home.el === 'light' && /9 件/.test(R.home.note || ''), `主界面 ${JSON.stringify(R.home)}`);
  await page.evaluate(() => { document.querySelector('#es-account')?.remove(); window.__ES.scene.getScene('Menu').go('Regalia'); });
  await scene('Regalia'); await S.shot('regalia-page', 500);
  R.page = await page.evaluate(() => { const s = window.__ES.scene.getScene('Regalia'); const o = { n: s.rows.filter((r) => r.open).length, using: s.rows.filter((r) => r.using).map((r) => r.el).join() }; s.openCompare('wind'); o.go = !!s.box.go; return o; });
  await S.shot('regalia-compare', 500);
  await back(); R.page.shut = await page.evaluate(() => { const s = window.__ES.scene.getScene('Regalia'); return s.sys.isActive() && !s.box; });
  await page.evaluate(() => { window.__ES.scene.getScene('Regalia').wear('wind'); }); await page.waitForTimeout(500); await scene('Regalia');
  R.page.now = await page.evaluate(() => window.__ES.scene.getScene('Regalia').rows.filter((r) => r.using).map((r) => r.el).join());
  await back(); await scene('Menu'); R.page.home = await page.evaluate(() => window.__ES.scene.getScene('Menu').regaliaBtn.el);
  A(R.page.n === 9 && R.page.using === 'light' && R.page.go && R.page.shut && R.page.now === 'wind' && R.page.home === 'wind', `圣器页 ${JSON.stringify(R.page)}`);
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').go('WeaponSelect'); }); await scene('WeaponSelect'); await S.shot('regalia-skills', 400);
  // 只解锁了光的新账号
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.best = {}; Save.data.regalia = { own: [], by: {} }; window.__ES.scene.getScene('WeaponSelect').scene.start('Regalia', { from: 'WeaponSelect' }); });
  await scene('Regalia'); await S.shot('regalia-new', 400);
  R.fresh = await page.evaluate(() => window.__ES.scene.getScene('Regalia').rows.filter((r) => r.open).length); await back(); await scene('WeaponSelect');
  A(R.fresh === 1, `新账号 ${R.fresh}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
