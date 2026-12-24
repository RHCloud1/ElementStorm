// 数值直观化（ES-NUM-02；负责人 12-24：看技能卡上写增加多少完全没有感觉，数值不要小数，也不能小到 1 和 2）：
//   1. 显示的数 = 内部 ×10 取整：6 → 60、6.3 → 63、0.04 → 1、12345 → 12万；没有小数
//   2. 九个起始技能每一次升级：卡上第一行都是「每次 / 每秒伤害 A → B ▲x%」，B 比 A 大；整张卡没有小数、没有写到一半被截断的伤害行
//   3. 卡上写的数 = 战斗里飘出来的数：升级前后各打一只没有抗性的史莱姆，飘字 = 卡上的 A 和 B（乘了元素之力、研修）
//   4. 「打死小怪 N 下」：真的打 N 下就死，N - 1 下死不了
//      中毒、灼烧一跳太小的先攒着，飘出来的数不小于 50，也不丢
//      所有给玩家看的说明文字（觉醒、融合、专精、词缀、遗物、角色、被动、天赋、研修特性）里没有小数
//   5. 元素之力、觉醒、新技能、生命水晶的写法；主角挨打飘红字；暂停页写现在打多少和生命
//   截图 num-cards-1/2/3.png、num-battle.png、num-pause.png
// 用法（CI：tools/test/ci.sh）：node check-num-cards.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-NUM-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/skill-numbers, core/num, M07/LevelUpScene.viewOf, M07/PauseScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const NINE = ['laser', 'voidorb', 'nova', 'flame', 'trail', 'chain', 'orbit', 'guard', 'tornado'];
const open = async (main, stage = 1) => {
  await page.evaluate(({ main, stage }) => { const sc = window.__ES.scene; window.__oldRun = sc.getScene('Game').run; for (const k of ['LevelUp', 'Pause', 'Hud']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); const from = sc.isActive('Menu') ? sc.getScene('Menu') : sc.getScene('Game'); from.scene.start('Game', { stage, main, trial: true, seed: 11 }); }, { main, stage });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run !== window.__oldRun && window.__ES.scene.getScene('Hud').sys.isActive(); }, null, { timeout: 25000, polling: 50 });
  await page.evaluate(() => { const g = (window.__G = window.__ES.scene.getScene('Game')); g.spawner.update = () => {}; g.bosses.update = () => {}; g.enemies.releaseAll(); g.player.takeDamageReal = g.player.takeDamage; });
};
// 打开升级界面，只放指定的卡
const cards = async (list) => {
  await page.evaluate((list) => {
    const g = window.__G, u = g.upgrades, cand = u.candidates();
    window.__pick = list.map(([kind, id]) => cand.find((c) => c.kind === kind && c.id === id)).filter(Boolean);
    u.choices = () => window.__pick; g.xp.pending = 1; g.openLevelUp();
  }, list);
  await page.waitForFunction((n) => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.layout && s.layout.length === n; }, await page.evaluate(() => window.__pick.length), { timeout: 30000 });
  await page.waitForTimeout(450);
  return page.evaluate(() => window.__ES.scene.getScene('LevelUp').layout.map((c) => ({ name: c.name, tag: c.tagText, desc: c.descText, hint: c.hintText })));
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });

  // 1) 换算
  R.num = await page.evaluate(async () => { const { num, numTotal } = await import('./src/core/num.js'); return [num(6), num(6.3), num(0.04), num(12345), num(114), numTotal(0), numTotal(4523.4)]; });
  A(R.num.join() === '60,63,1,12万,1140,0,45234', `换算 ${R.num}`);

  // 说明文字里没有小数（配置里含中文、又给玩家看的字段）
  R.texts = await page.evaluate(async () => {
    const m = await Promise.all(['mains', 'fusions', 'specs', 'affixes', 'relics', 'characters', 'upgrades', 'talents', 'study', 'calamity', 'encounters', 'weapons'].map((f) => import(`./src/config/${f}.js`).catch(() => ({}))));
    const bad = [], seen = new Set(); let n = 0;
    const KEYS = new Set(['desc', 'detail', 'brief', 'hint', 'tip', 'descCd', 'opens', 'effect', 'tag']);
    const walk = (o, path) => {
      if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o);
      for (const [k, v] of Object.entries(o)) {
        if (typeof v === 'string' && (KEYS.has(k) || Array.isArray(o)) && /[一-龥]/.test(v)) { n++; if (/\d\.\d/.test(v)) bad.push(`${path}.${k}: ${v}`); }
        else if (typeof v === 'function' && (k === 'desc' || k === 'levelDesc')) for (let i = 1; i <= 5; i++) { n++; const t = String(v(i)); if (/\d\.\d/.test(t)) bad.push(`${path}.${k}(${i}): ${t}`); }
        else if (typeof v === 'object') walk(v, `${path}.${k}`);
      }
    };
    m.forEach((x, i) => walk({ ...x }, `#${i}`));
    return { n, bad };
  });
  A(R.texts.n > 200 && R.texts.bad.length === 0, `说明文字没有小数 ${JSON.stringify(R.texts)}`);

  // 2) 每个技能每一档的写法
  await open('laser');
  R.lines = await page.evaluate(async (ids) => {
    const { upgradeNumbers } = await import('./src/systems/skill-numbers.js');
    const { WEAPONS } = await import('./src/config/weapons.js');
    const g = window.__G, res = {};
    for (const id of ids) res[id] = [2, 3, 4, 5].map((to) => { const n = upgradeNumbers(g, id, to); return { stats: n.stats, rest: n.rest, ability: n.ability, name: WEAPONS[id].name }; });
    return res;
  }, NINE);
  for (const id of NINE) R.lines[id].forEach((n, i) => {
    const m = /^(?:中间)?每(次|秒)伤害 (\d+) → (\d+) ▲(\d+)%$/.exec(n.stats[0] || '');
    const all = [...n.stats, ...n.rest, n.ability].join(' ');
    A(m && +m[3] > +m[2] && +m[2] >= 50, `${id} ${i + 1} → ${i + 2}：第一行是伤害前后（${JSON.stringify(n)}）`);
    A(!/\d\.\d/.test(all) && !/NaN|undefined|Infinity/.test(all), `${id} ${i + 1} → ${i + 2}：没有小数（${all}）`);
  });

  // 3) 卡上的数 = 飘出来的数；4) 打死小怪 N 下是真的
  R.hit = await page.evaluate(async () => {
    const { upgradeNumbers, foeHp } = await import('./src/systems/skill-numbers.js');
    const { Save } = await import('./src/systems/save.js');
    const g = window.__G, u = g.upgrades, w = g.weapons, C = g.combat, p = g.player, res = {};
    Save.data.study = { ...(Save.data.study || {}), water: 5 }; // 研修也要算进去（+10%）
    g.scene.pause();
    u.passives.set('power', 2); u.recalcPlayer(); p.stats.critChance = 0;
    w.add('nova'); const nova = w.owned.get('nova');
    const one = () => { // 用技能自己的命中函数打一下，读飘字
      for (const t of [...C.texts.active]) C.texts.release(t);
      const e = g.enemies.spawn('slime', p.x + 200, p.y, 100); e.speed = 0;
      nova.hit(e, nova.stats.damage * p.stats.damageMul, p.x, p.y, 0, { noTrait: true });
      const t = [...C.texts.active].filter((x) => x.owner === e.serial).map((x) => x.text);
      return t.join();
    };
    nova.level = 3; const card = upgradeNumbers(g, 'nova', 4).stats, a = one();
    nova.level = 4; const b = one();
    // 打死小怪几下：按卡上算的血量摆一只
    const m = /打死小怪 (\d+) 下 → (\d+) 下/.exec(card.join('|')) || [];
    const need = Math.ceil(foeHp(g) / (nova.stats.damage * nova.dmgNow) - 1e-9);
    const e = g.enemies.spawn('slime', p.x + 220, p.y, 1); e.speed = 0; e.maxHp = e.hp = foeHp(g);
    let k = 0; while (!e.dead && k < 200) { nova.hit(e, nova.stats.damage * p.stats.damageMul, p.x, p.y, 0, { noTrait: true }); k++; }
    g.scene.resume();
    return { card, a, b, need, k, said: m[2] ? +m[2] : null };
  });
  A(+R.hit.b > +R.hit.a && R.hit.card[0] === `每次伤害 ${R.hit.a} → ${R.hit.b} ▲${Math.round((R.hit.b / R.hit.a - 1) * 100)}%`, `卡上的数 = 飘出来的数 ${JSON.stringify(R.hit)}`);
  A(R.hit.k === R.hit.need && (R.hit.said === null || R.hit.said === R.hit.k), `打死小怪的下数是真的 ${JSON.stringify(R.hit)}`);

  // 黑洞每跳另加怪最大生命的 2%：卡上写的每秒 = 一跳飘出来的数 ÷ 间隔
  R.orb = await page.evaluate(async () => {
    const { nowNumber, foeHp } = await import('./src/systems/skill-numbers.js');
    const g = window.__G, w = g.weapons, C = g.combat, p = g.player; g.scene.pause();
    w.add('voidorb'); const o = w.owned.get('voidorb'); o.level = 3;
    const e = g.enemies.spawn('slime', p.x + 230, p.y, 100); e.speed = 0; e.hp = 1e6; e.maxHp = foeHp(g);
    const h0 = e.hp; o.hit(e, o.tickDamage({ dmg: o.stats.damage * p.stats.damageMul }, e) * (o.stats.near ?? o.dv('hurtNear')), p.x, p.y, 0, { small: true, noTrait: true });
    const r = { card: nowNumber(g, o).v, real: (h0 - e.hp) / o.dv('tick') }; C.enemies.release(e); g.scene.resume(); return r;
  });
  A(Math.abs(R.orb.card / R.orb.real - 1) < 0.01, `黑洞中间每秒伤害算上按生命加的那部分 ${JSON.stringify(R.orb)}`);

  // 持续伤害：一跳 0.4（显示 4）攒够 50 才飘，加起来不丢
  R.dot = await page.evaluate(() => {
    const g = window.__G, C = g.combat, p = g.player; g.scene.pause();
    const e = g.enemies.spawn('slime', p.x + 210, p.y, 100); e.speed = 0; const out = [];
    for (const t of [...C.texts.active]) C.texts.release(t);
    for (let i = 0; i < 40; i++) { C.showNumber(e.x, e.y, 0.4, '#a6d65a', true, false, e); for (const t of [...C.texts.active]) { if (t.owner === e.serial) out.push(+t.text); C.texts.release(t); } }
    g.scene.resume(); return { out, left: e.dotAcc };
  });
  A(R.dot.out.length >= 2 && R.dot.out.every((n) => n >= 50) && Math.abs(R.dot.out.reduce((a, b) => a + b, 0) + R.dot.left * 10 - 160) <= 2, `持续伤害攒够再飘 ${JSON.stringify(R.dot)}`);

  // 5) 真的卡面
  await page.evaluate(() => { const g = window.__G, w = g.weapons; w.owned.get('nova').level = 4; w.owned.get('laser').level = 2; g.upgrades.passives.set('power', 1); g.upgrades.recalcPlayer(); for (const x of w.owned.values()) x.update = () => {}; });
  R.c1 = await cards([['weapon', 'nova'], ['weapon', 'orbit'], ['passive', 'power']]);
  await page.screenshot({ path: `${out}/num-cards-1.png` });
  A(R.c1[0] && /每次伤害 \d+ → \d+ ▲4%/.test(R.c1[0].desc) && R.c1[0].desc.includes('水波 2 → 3'), `水满级卡 ${JSON.stringify(R.c1[0])}`);
  A(R.c1[1] && /^每秒伤害 \d+/.test(R.c1[1].hint || ''), `新技能写基础伤害 ${JSON.stringify(R.c1[1])}`);
  A(R.c1[2] && /^激光每秒伤害 \d+ → \d+ ▲9%/.test(R.c1[2].desc) && R.c1[2].desc.includes('所有伤害 +10% → +20%'), `元素之力拿起始技能举例 ${JSON.stringify(R.c1[2])}`);
  await open('laser');
  await page.evaluate(() => { const g = window.__G, w = g.weapons; g.setRules(1); w.owned.get('laser').level = 5; g.upgrades.passives.set('vitality', 1); w.add('chain'); w.owned.get('chain').level = 2; g.upgrades.recalcPlayer(); for (const x of w.owned.values()) x.update = () => {}; });
  R.c2 = await cards([['awaken', 'laser'], ['weapon', 'chain'], ['passive', 'vitality']]);
  await page.screenshot({ path: `${out}/num-cards-2.png` });
  const text2 = R.c2.map((c) => `${c.desc} ${c.hint}`).join(' ');
  A(R.c2.some((c) => /^最大生命 \+200 → \+400\n每秒回血 3 → 6$/.test(c.desc || '')) && !/\d\.\d/.test(text2), `生命水晶写整数 ${JSON.stringify(R.c2)}`);

  // 黑洞：伤害按离中心的远近算（ES-HOLE-01），卡上写的是中间的数，写明「中间」
  await open('laser');
  R.c3 = await cards([['weapon', 'voidorb'], ['weapon', 'chain'], ['passive', 'vitality']]);
  A(R.c3[0] && /^中间每秒伤害 \d+/.test(R.c3[0].hint || ''), `新技能写黑洞中间的伤害 ${JSON.stringify(R.c3[0])}`);
  await open('voidorb');
  await page.evaluate(() => { const g = window.__G, w = g.weapons; w.owned.get('voidorb').level = 4; g.upgrades.recalcPlayer(); for (const x of w.owned.values()) x.update = () => {}; });
  R.c4 = await cards([['weapon', 'voidorb'], ['passive', 'power'], ['passive', 'vitality']]);
  await page.screenshot({ path: `${out}/num-cards-3.png` });
  A(R.c4[0] && /中间每秒伤害 \d+ → \d+ ▲\d+%/.test(R.c4[0].desc) && R.c4[1] && /^虚空中间每秒伤害 \d+ → \d+ ▲\d+%/.test(R.c4[1].desc), `黑洞的升级卡写中间前后 ${JSON.stringify(R.c4)}`);
  await open('laser');
  await page.evaluate(() => { const g = window.__G, w = g.weapons; g.setRules(1); w.owned.get('laser').level = 5; g.upgrades.passives.set('vitality', 1); w.add('chain'); w.owned.get('chain').level = 2; g.upgrades.recalcPlayer(); for (const x of w.owned.values()) x.update = () => {}; });
  await cards([['awaken', 'laser'], ['weapon', 'chain'], ['passive', 'vitality']]); // 下面接着用这一组

  // 觉醒：方向详情里写前后；二觉、蓄能词缀直接写在卡上
  R.more = await page.evaluate(async () => {
    const s = window.__ES.scene.getScene('LevelUp'), g = window.__G, w = g.weapons;
    const c = window.__pick.find((x) => x.kind === 'awaken');
    const { nowNumber } = await import('./src/systems/skill-numbers.js');
    const r0 = c.routes[0];
    s.inspect({ kind: 'route', id: c.id, name: 'x', desc: r0.cfg.desc, color: c.color, icon: c.icon, route: r0, pick: c }, null);
    const route = s.sheet ? s.sheet.body : null;
    const text = (k, id) => s.mainLine(k, id)[0];
    const fire = w.owned.get('laser');
    return { route, dmg: r0.cfg.dmgMul, tier2: s.viewOf({ kind: 'awaken', id: 'laser', tier: 2, desc: 'd', awaken: { dmgMul: 2 } }).stats, charge: s.viewOf({ kind: 'affix', id: 'chain', affix: 'charge', desc: 'd', name: 'n' }).stats, now: nowNumber(g, fire).v, text: text({ dmg: 1.45, cd: 1.2 }, 'laser') };
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/num-route.png` });
  A(/^每秒伤害 \d+ → \d+ ▲\d+%/.test(R.more.route || ''), `觉醒方向详情写前后 ${JSON.stringify(R.more)}`);
  A(/▲100%$/.test(R.more.tier2[0] || '') && /▲45%$/.test(R.more.charge[0] || ''), `二觉 / 蓄能写前后 ${JSON.stringify(R.more)}`);

  // 觉醒（ES-MAIN-01）：确认页先写伤害前后；主角技能还写按钮也变强
  await open('laser');
  await page.evaluate(() => { const g = window.__G, w = g.weapons; w.owned.get('laser').level = 5; w.add('guard'); w.owned.get('guard').level = 5; g.upgrades.recalcPlayer(); for (const x of w.owned.values()) x.update = () => {}; });
  await cards([['weapon', 'chain'], ['passive', 'power'], ['passive', 'vitality']]);
  R.spec = [];
  for (const key of ['laser', 'laser.b', 'guard']) {
    R.spec.push(await page.evaluate((key) => { const s = window.__ES.scene.getScene('LevelUp'); s.openSpec(window.__G.upgrades.candidates().find((c) => c.kind === 'spec' && c.spec.key === key)); return { text: s.sheet.body.text, after: s.sheet.after, mul: s.specCard.spec.dmgMul }; }, key));
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${out}/num-spec-${key}.png` });
  }
  A(R.spec.every((x) => { const m = /伤害 (\d+) → (\d+) ▲(\d+)%/.exec(x.text); return m && Math.abs(+m[3] - (x.mul - 1) * 100) < 1.5; }), `觉醒确认页写伤害前后 ${JSON.stringify(R.spec)}`);
  A(R.spec[0].after.some((t) => /主动「扫光」/.test(t)) && !R.spec[2].after.some((t) => /主动「/.test(t)), `主角觉醒写按钮也变强 ${JSON.stringify(R.spec.map((x) => x.after))}`);

  // 战斗：挨打飘红字；真的打几下截图
  await open('flame', 2);
  await page.evaluate(() => {
    const g = window.__G, p = g.player, w = g.weapons;
    g.openLevelUp = () => {}; // 打死怪升级会弹窗，挡住后面的暂停页
    w.owned.get('flame').level = 4; w.add('nova'); w.owned.get('nova').level = 4; w.add('trail'); w.owned.get('trail').level = 3; g.upgrades.recalcPlayer();
    for (let i = 0; i < 26; i++) { const a = i * 0.61, r = 90 + (i % 5) * 42; g.enemies.spawn(i % 3 ? 'slime' : 'toad', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 2); }
    window.__hurt = []; const old = g.combat.showHurt.bind(g.combat); g.combat.showHurt = (x, y, t) => { window.__hurt.push(t); old(x, y, t); };
  });
  await page.waitForFunction(() => window.__hurt.length >= 1, null, { timeout: 12000, polling: 30 });
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${out}/num-battle.png` });
  R.hurt = await page.evaluate(() => { const g = window.__G; const p = g.player, h0 = p.hp; p.invuln = 0; p.shieldT = 0; p.takeDamage(8); return { list: window.__hurt.slice(-1), lost: h0 - p.hp, want: String(Math.round((h0 - p.hp) * 10)) }; });
  A(R.hurt.list[0] === R.hurt.want && /^\d+$/.test(R.hurt.want), `主角挨打飘的数 = 真扣的血 ${JSON.stringify(R.hurt)}`);

  // 首领血条上的数
  await page.evaluate(() => { const g = window.__G; g.player.takeDamage = () => {}; g.bosses.spawnBoss(); });
  await page.waitForFunction(() => { const h = window.__ES.scene.getScene('Hud'); return h.bossHpT.visible && h.bossHpT.text; }, null, { timeout: 8000, polling: 50 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/num-boss.png` });
  R.boss = await page.evaluate(async () => { const { num } = await import('./src/core/num.js'); const h = window.__ES.scene.getScene('Hud'), b = window.__G.bosses.boss; window.__G.scene.pause(); h.bossHpAt = 0; h.update(h.time.now, 16); const r = { text: h.bossHpT.text, want: `${num(b.hp)} / ${num(b.maxHp)}` }; window.__G.scene.resume(); return r; });
  A(R.boss.text === R.boss.want && /^\d+万? \/ \d+万?$/.test(R.boss.text), `首领血条写剩多少血 ${JSON.stringify(R.boss)}`);

  // 暂停页
  await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); (window.__G.pauseGame ? window.__G.pauseGame() : h.openPause ? h.openPause() : window.__G.scene.launch('Pause')); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Pause')?.sys.isActive(), null, { timeout: 8000, polling: 50 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/num-pause.png` });
  R.pause = await page.evaluate(() => { const s = window.__ES.scene.getScene('Pause'); return { body: s.bodyText && s.bodyText.text, texts: s.children.list.filter((o) => o.text && /生命 \d/.test(o.text)).map((o) => o.text) }; });
  A(/每(秒|次)伤害 \d+/.test(R.pause.body || '') && /打死一只小怪约 \d+ (秒|下)/.test(R.pause.body || ''), `暂停页写现在打多少 ${JSON.stringify(R.pause)}`);
  A(R.pause.texts.some((t) => /生命 \d+ \/ \d+/.test(t)), `暂停页写生命 ${JSON.stringify(R.pause.texts)}`);
} catch (e) { errs.push(String(e.stack || e)); }
console.log(JSON.stringify({ errors: errs, ...R }, null, 1));
await browser.close();
process.exit(errs.length ? 1 : 0);
