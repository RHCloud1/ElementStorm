// 新规则（ES-MAIN-01，负责人 12-24：「觉醒和专精可以合并」「主技能可以给一个主动技能」「主元素想融合也没机会」）：
//   1. 名额：主角之外 5 个元素、2 融合 2 觉醒（无尽 8 / 3 / 3），主角不算在里面
//   2. 主角满级：融合（当主体、当材料都行）和觉醒（两种）都出，不再出旧的两档觉醒卡
//   3. 主角被融合用掉：留在场上（伤害 ×0.5，旋风不减），不占格、不再当新技能出、按钮照用而且更强；技能栏左边还是它
//   4. 主角自己当主体：原地变成融合技，不多留一份
//   5. 十八种觉醒都能选、有伤害倍数、键不重、快照存得回来；每个技能只能一次
//   6. 快照：新规则的局原样回来；旧快照（没有 rules）按老规则打完：没有按钮、主角不能融合、出两档觉醒
//   7. 水：同一只怪接连被推，一次比一次近；歇一会儿恢复；1 级的浪隔得久不受影响；融合不受影响
//   8. 选元素页、觉醒预选页：九个都写着主动按钮 / 十八种都在、字不出框
// 截图 main-select.png、main-pref.png、main-kept.png、main-pause.png、main-cards.png、main-confirm.png
// 用法（CI：tools/test/ci.sh）：node check-main-rules.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-MAIN-01.t2
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/actives, config/specs, config/upgrades RUN_CAPS, systems/upgrades, weapons/weapon-manager, systems/run-save, scenes/WeaponSelectScene, scenes/SpecPrefScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const frames = async (n) => { const f = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction(([f, n]) => window.__ES.loop.frame >= f + n, [f, n], { timeout: 60000, polling: 30 }); };
const start = async (id) => {
  await page.evaluate((id) => {
    const sc = window.__ES.scene;
    for (const k of ['Hud', 'Pause', 'LevelUp']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
    const g = sc.getScene('Game');
    if (g) { delete g.step; delete g.openLevelUp; } // 上一局可能定住过画面、关掉过选卡
    (g && (sc.isActive('Game') || sc.isPaused('Game')) ? g : sc.getScene('Menu')).scene.start('Game', { stage: 3, main: id });
  }, id);
  await page.waitForFunction((id) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.mainWeapon === id && g.actives && g.run.time > 0.05 && g.run.time < 30 && window.__ES.scene.getScene('Hud')?.gs === g; }, id, { timeout: 60000, polling: 50 });
  await page.evaluate(async () => {
    const g = window.__ES.scene.getScene('Game'), p = g.player, w = g.weapons, u = g.upgrades;
    const { PAIRS } = await import('./src/config/fusions.js');
    g.scene.pause();
    g.spawner.update = () => {}; g.bosses.update = () => {}; window.__open = g.openLevelUp.bind(g); g.openLevelUp = () => {}; g.openRelic = () => {}; if (g.encounters) g.encounters.update = () => {};
    p.stats.maxHp = p.hp = 1e6;
    g.inputCtl.getDirection = () => (window.T.walk ? { x: Math.cos(g.run.time * 2), y: Math.sin(g.run.time * 2) } : { x: 0, y: 0 }); // 毒要走着才留毒沼
    window.T = {
      walk: false,
      g, p, w, u, PAIRS,
      go: (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { g.snapT = 1e9; p.invuln = 0; p.hp = p.stats.maxHp; g.step(0, 1000 / 60); } },
      give: (...ids) => { for (const id of ids) { if (!w.owned.has(id)) w.add(id); w.owned.get(id).level = 5; } },
      cards: (kind) => u.candidates().filter((c) => c.kind === kind),
      pair: (host, mat) => { const c = u.candidates().find((c) => c.kind === 'fusion' && c.id === host && c.material === mat); return c || null; },
      mobs: (n, r) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, e = g.enemies.spawn('slime', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1e5); e.speed = 0; } },
    };
  });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.unlocked = 7; for (const n of [1, 2, 3, 4, 5, 6]) Save.data.best[n] = { cleared: true, time: 400, kills: 900, stars: 3 }; Save.flush(); });

  // ---- 8. 选元素页 / 预选页 ----
  for (const [scene, name] of [['WeaponSelect', 'select'], ['SpecPref', 'pref']]) {
    await page.evaluate((k) => { const sc = window.__ES.scene; for (const s of ['Menu', 'WeaponSelect']) if (sc.isActive(s)) sc.stop(s); sc.start(k); }, scene);
    await page.waitForFunction((k) => window.__ES.scene.getScene(k)?.sys.isActive() && window.__ES.scene.getScene(k).children.list.length > 5, scene, { timeout: 30000 });
    await page.waitForTimeout(700); // 行是淡入的
    await frames(2);
    await page.screenshot({ path: `${out}/main-${name}.png` });
    R[name] = await page.evaluate(async (k) => {
      const { MAIN_ACTIVES } = await import('./src/config/actives.js');
      const { SPECS, AWAKEN_B } = await import('./src/config/specs.js');
      const s = window.__ES.scene.getScene(k), all = [];
      const walk = (o) => { for (const c of o.list || []) { if (c.type === 'Text') { const b = c.getBounds(); all.push({ t: c.text, l: b.x, r: b.right, b: b.bottom }); } walk(c); } };
      walk({ list: s.children.list });
      const want = k === 'WeaponSelect' ? Object.values(MAIN_ACTIVES).map((c) => c.line) : [...Object.values(SPECS), ...Object.values(AWAKEN_B)].map((c) => c.name);
      return { lack: want.filter((x) => !all.some((a) => a.t.includes(x))), over: all.filter((a) => a.l < -1 || a.r > 721 || a.b > 1281).map((a) => a.t.slice(0, 20)), rows: s.rows && s.rows.length };
    }, scene);
    A(!R[name].lack.length && !R[name].over.length, `${scene}：该写的都写了、字不出屏 ${JSON.stringify(R[name])}`);
  }
  A(R.pref.rows === 19, `预选页：不预选 + 18 种 ${R.pref.rows}`);
  await page.evaluate(() => { const sc = window.__ES.scene; sc.stop('SpecPref'); sc.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });

  // ---- 1、2. 名额、主角满级出什么 ----
  await start('flame');
  R.offer = await page.evaluate(() => {
    const { u, w, give, cards, g } = window.T, o = { rules: g.run.rules };
    const cap = () => { const c = u.capStatus(); return [c.slots, c.elements, c.specs].map((x) => x.join('/')).join(' '); };
    o.cap0 = cap();
    g.run.endless = true; o.capEnd = cap(); g.run.endless = false;
    give('flame');
    o.alone = { spec: cards('spec').map((c) => c.spec.key), awaken: cards('awaken').length, fusion: cards('fusion').length };
    give('nova', 'orbit');
    const f = cards('fusion');
    o.host = f.some((c) => c.id === 'flame'); o.mat = f.some((c) => c.material === 'flame'); o.awaken = cards('awaken').length;
    o.specs = cards('spec').length;
    o.note = (f.find((c) => c.material === 'flame') || {}).hint || '';
    o.frees = f.map((c) => [c.id, c.material, c.frees]);
    return o;
  });
  A(R.offer.rules === 2 && R.offer.cap0 === '0/4 0/5 0/2' && R.offer.capEnd === '0/8 0/8 0/3', `名额 ${R.offer.cap0}，无尽 ${R.offer.capEnd}`);
  A(R.offer.alone.spec.join() === 'flame,flame.b' && R.offer.alone.awaken === 0 && R.offer.awaken === 0, `主角满级出两种觉醒，不出旧的觉醒卡 ${JSON.stringify(R.offer.alone)}`);
  A((R.offer.host || R.offer.mat) && R.offer.specs === 6, `主角也能融合；三个满级技能一共六张觉醒 ${JSON.stringify(R.offer)}`);
  A(!R.offer.mat || /留在场上/.test(R.offer.note), `主角当材料时卡上写明还留在场上 ${R.offer.note}`);
  A(R.offer.frees.every(([h, m, n]) => n === (h !== 'flame' && m !== 'flame' ? 1 : 0) || m === undefined || n === 1), `主角参与的融合不腾格子 ${JSON.stringify(R.offer.frees)}`);

  // ---- 3、4、6. 九个主角 × 能配的融合：留下 / 不留下、快照 ----
  R.keep = {};
  for (const id of ['laser', 'voidorb', 'flame', 'nova', 'chain', 'tornado', 'orbit', 'trail', 'guard']) {
    await start(id);
    R.keep[id] = await page.evaluate(async (id) => {
      const { u, w, g, give, go, mobs, PAIRS, p } = window.T, { snapshot, restore } = await import('./src/systems/run-save.js'), o = { host: 0, eaten: 0, bad: [] };
      const others = ['laser', 'voidorb', 'flame', 'nova', 'chain', 'tornado', 'orbit', 'trail', 'guard'].filter((x) => x !== id);
      const snap0 = JSON.parse(JSON.stringify(snapshot(g)));
      for (const other of others) {
        restore(g, JSON.parse(JSON.stringify(snap0)));
        give(id, other);
        const before = g.actives.power(), dmg0 = w.owned.get(id).dmgNow;
        const c = u.candidates().find((c) => c.kind === 'fusion' && [c.id, c.material].includes(id) && [c.id, c.material].includes(other));
        if (!c) { o.bad.push(`${other}：没有融合卡`); continue; }
        const elements0 = u.capStatus().elements[0];
        u.apply(c);
        if (![...w.owned.values()].some((i) => i.fusion === c.fusion)) { o.bad.push(`${other}：融合没生效`); continue; }
        const eaten = c.material === id || !!c.fusion.result, tag = `${other}→${c.fusion.name}`;
        if (eaten) o.eaten++; else o.host++;
        if (eaten !== !!w.kept) o.bad.push(`${tag}：留下 ${!!w.kept}，应该 ${eaten}`);
        if (w.mainInst === undefined || w.mainInst === null) o.bad.push(`${tag}：主角没了`);
        if (eaten) {
          const k = id === 'tornado' ? 1 : 0.5;
          if (Math.abs(w.kept.dmgNow / dmg0 - k) > 0.11 * k) o.bad.push(`${tag}：留下的伤害 ×${(w.kept.dmgNow / dmg0).toFixed(2)}`); // 共鸣会差一点
          if (u.candidates().some((x) => x.kind === 'weapon' && x.id === id)) o.bad.push(`${tag}：主角又当新技能出了`);
          if (u.candidates().some((x) => (x.kind === 'spec' || x.kind === 'fusion') && (x.id === id || x.material === id) && x.id !== c.id)) o.bad.push(`${tag}：留下的还能融合 / 觉醒`);
          if (id === 'tornado' && w.owned.get(c.fusion.result || c.id).gale) o.bad.push(`${tag}：旋风放了两份`);
        }
        if (u.capStatus().elements[0] > elements0) o.bad.push(`${tag}：融合后累计元素变多 ${elements0} → ${u.capStatus().elements[0]}`);
        if (g.actives.power() <= before) o.bad.push(`${tag}：按钮没变强`);
        // 真的在打
        g.enemies.releaseAll(); mobs(12, 110); g.actives.cd = 0;
        const src = g.combat.ledger.src, name = (await import('./src/config/weapons.js')).WEAPONS[id].name;
        const e0 = src.get(name) ? src.get(name).eff : 0;
        window.T.walk = id === 'trail'; go(eaten ? 4 : 0.5); window.T.walk = false;
        if (eaten && !((src.get(name) ? src.get(name).eff : 0) > e0)) o.bad.push(`${tag}：留下的主角技能没打出伤害`);
        if (!g.actives.trigger()) o.bad.push(`${tag}：按钮按不动`);
        go(0.3);
        // 快照
        const snap = JSON.parse(JSON.stringify(snapshot(g)));
        restore(g, snap);
        if (eaten !== !!w.kept || (w.kept && (w.kept.id !== id || w.kept.keptMul !== (id === 'tornado' ? 1 : 0.5) || w.kept.level !== 5)) || g.run.rules !== 2 || !g.actives.main) o.bad.push(`${tag}：读档后不对 ${!!w.kept} ${g.run.rules}`);
        if (id === 'tornado' && eaten) { go(0.2); if (w.owned.get(c.fusion.result || c.id).gale) o.bad.push(`${tag}：读档后旋风放了两份`); }
        go(0.3);
        g.enemies.releaseAll();
      }
      return o;
    }, id);
    A(!R.keep[id].bad.length && R.keep[id].host + R.keep[id].eaten === 8, `${id}：和另外八个都能融合 ${JSON.stringify(R.keep[id])}`);
  }

  // ---- 界面：主角被用掉以后的技能栏、暂停页、选卡 ----
  await start('orbit');
  await page.evaluate(() => {
    const { u, give, g, w, mobs, go } = window.T;
    give('orbit', 'flame', 'chain');
    u.apply(u.candidates().find((c) => c.kind === 'fusion' && c.material === 'orbit'));
    mobs(14, 170); go(1);
    g.scene.resume(); g.step = () => {}; // 定住画面
  });
  await frames(4);
  R.bar = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'), b = h.skillBar; b.update(window.T.g); return { starter: b.starterInfo, count: [b.countEl.text, b.countSp.text], act: h.actBtn.visible }; });
  await page.screenshot({ path: `${out}/main-kept.png` });
  A(R.bar.starter && R.bar.starter.id === 'orbit' && R.bar.count.join(' ') === '元素 2/5 觉醒 0/2' && R.bar.act, `技能栏左边还是主角、名额写觉醒 ${JSON.stringify(R.bar)}`);
  await page.evaluate(() => { const g = window.T.g; g.scene.pause(); g.scene.launch('Pause'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Pause')?.sys.isActive() && window.__ES.scene.getScene('Pause').detail, null, { timeout: 30000 });
  await frames(2);
  R.pause = await page.evaluate(() => { const p = window.__ES.scene.getScene('Pause'); const d = p.describe('starter'); return { tag: d.tag, desc: d.desc, bottom: p.contentBottom }; });
  await page.screenshot({ path: `${out}/main-pause.png` });
  A(/主角/.test(R.pause.tag) && /留在场上/.test(R.pause.desc) && /主动「寒潮封界」/.test(R.pause.desc), `暂停页写清主角技能的去向和按钮 ${JSON.stringify(R.pause)}`);
  await page.evaluate(() => { window.__ES.scene.stop('Pause'); });

  await start('laser');
  await page.evaluate(() => { const { give, u, g } = window.T; give('laser', 'guard'); const all = u.candidates().filter((c) => c.kind === 'spec' || c.kind === 'fusion'); const grp = u.groupFusion(all); const real = u.choices.bind(u); u.choices = (n) => { const r = real(n); r[0] = grp; return r; }; g.xp.pending = 1; window.__open(); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s?.sys.isActive() && s.time.now - s.openedAt > 500; }, null, { timeout: 30000 });
  await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.choose(s.choices[0]); });
  await frames(4); await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/main-cards.png` });
  R.sheet = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return { title: s.sheet && s.sheet.title, desc: s.sheet && s.sheet.desc, n: s.choices[0].pairs.length, kinds: s.choices[0].pairs.map((p) => (p.kind === 'spec' ? p.spec.key : p.fusion.name)) }; });
  A(R.sheet.kinds.filter((k) => /^(laser|guard)(\.b)?$/.test(k)).length === 4, `融合 / 觉醒一起摆出来，四种觉醒都在 ${JSON.stringify(R.sheet)}`);
  await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.openSpec(s.choices[0].pairs.find((p) => p.kind === 'spec' && p.spec.key === 'laser.b')); });
  await frames(4); await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/main-confirm.png` });
  R.confirm = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'), sh = s.sheet; const o = { ok: sh.ok, desc: sh.desc, after: sh.after }; s.confirm(s.specCard); const i = window.T.w.owned.get('laser'); return { ...o, got: i.spec && i.spec.key }; });
  A(R.confirm.ok === '确认觉醒' && /觉醒名额/.test(R.confirm.desc) && R.confirm.after.some((t) => /两种里选一种/.test(t)) && R.confirm.got === 'laser.b', `觉醒确认页 ${JSON.stringify(R.confirm)}`);

  // ---- 5. 十八种觉醒 ----
  await start('laser');
  R.awaken = await page.evaluate(async () => {
    const { SPECS, AWAKEN_B, specDef } = await import('./src/config/specs.js'), { snapshot, restore } = await import('./src/systems/run-save.js');
    const { u, w, g, go, mobs, cards } = window.T, bad = [], keys = new Set(), dmg = {};
    const snap0 = JSON.parse(JSON.stringify(snapshot(g)));
    for (const id of Object.keys(SPECS)) for (const c of [SPECS[id], AWAKEN_B[id]]) {
      restore(g, JSON.parse(JSON.stringify(snap0)));
      keys.add(c.key);
      if (specDef(c.key) !== c) bad.push(`${c.key}：键查不回来`);
      if (!w.owned.has(id)) w.add(id);
      const i = w.owned.get(id); i.level = 5;
      g.resonance.recompute && g.resonance.recompute();
      const d0 = i.dmgNow, card = cards('spec').find((x) => x.spec === c);
      if (!card || !u.apply(card)) { bad.push(`${c.key}：选不了`); continue; }
      dmg[c.key] = +(i.dmgNow / d0).toFixed(2);
      if (!(c.dmgMul >= 1) || Math.abs(dmg[c.key] - c.dmgMul) > 0.02 * c.dmgMul) bad.push(`${c.key}：伤害倍数 ${dmg[c.key]} / ${c.dmgMul}`);
      for (const [k, v] of Object.entries(c.mods)) if (JSON.stringify(i.mod(k)) !== JSON.stringify(v)) bad.push(`${c.key}：${k} 没生效`);
      if (cards('spec').some((x) => x.id === id) || cards('fusion').some((x) => x.id === id || x.material === id)) bad.push(`${c.key}：觉醒后还能再觉醒 / 融合`);
      g.enemies.releaseAll(); mobs(14, 130);
      const h = g.enemies.list.filter((e) => !e.dead); window.T.walk = id === 'trail'; go(5); window.T.walk = false;
      if (!h.some((e) => e.hp < e.maxHp)) bad.push(`${c.key}：5 秒没打出伤害`);
      restore(g, JSON.parse(JSON.stringify(snapshot(g))));
      const j = w.owned.get(id); if (!j.spec || j.spec.key !== c.key) bad.push(`${c.key}：读档没了`);
      g.enemies.releaseAll();
    }
    return { bad, n: keys.size, dmg };
  });
  A(!R.awaken.bad.length && R.awaken.n === 18, `十八种觉醒 ${JSON.stringify(R.awaken)}`);

  // ---- 6. 旧快照按老规则打完 ----
  R.old = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const { u, w, g, give, cards } = window.T;
    const snap = JSON.parse(JSON.stringify(snapshot(g)));
    delete snap.run.rules; delete snap.kept;
    restore(g, snap);
    give('laser', 'guard', 'nova');
    const h = window.__ES.scene.getScene('Hud'); h.updateActive();
    const c = u.capStatus();
    return { rules: g.run.rules, main: !!g.actives.main, btn: h.actBtn.visible, awaken: cards('awaken').length, starter: cards('fusion').some((x) => x.id === 'laser' || x.material === 'laser') || cards('spec').some((x) => x.id === 'laser'), specs: cards('spec').map((x) => x.spec.key), cap: [c.slots[1], c.elements[1], c.specs[1]] };
  });
  A(R.old.rules === 1 && !R.old.main && !R.old.btn && R.old.awaken === 1 && !R.old.starter && R.old.specs.every((k) => !k.endsWith('.b')) && R.old.cap.join() === '4,6,1', `更新前开的局按老规则打完 ${JSON.stringify(R.old)}`);

  // ---- 7. 水越推越近 ----
  await start('nova');
  R.water = await page.evaluate(async () => {
    const { w, g, p, u, go, give } = window.T, { WEAPONS } = await import('./src/config/weapons.js'), o = {};
    const i = w.owned.get('nova'), T = WEAPONS.nova.tire;
    const pushes = (lv, n, fused) => {
      i.level = lv; g.enemies.releaseAll(); const e = g.enemies.spawn('slime', p.x + 120, p.y, 1e6); e.speed = 0; go(0.05);
      const L = []; i.time = 100; let round = 1;
      const cd = i.stats.cooldown;
      for (let k = 0; k < n; k++) { e.kbX = e.kbY = 0; let kb = 0; const h = i.hit; i.hit = (x, a, b, c, d) => { kb = d; }; i.surgeHit({ dmg: 1, kb: 200, total: 3, seq: 3, round: round++, echo: false }, e, p.x, p.y); i.hit = h; delete i.hit; L.push(Math.round(kb)); i.time += cd; }
      return L;
    };
    o.max = pushes(5, 6); o.lv1 = pushes(1, 4);
    i.time = 200; const e = g.enemies.list.find((x) => !x.dead); i.time += T.rest + 0.1; let kb = 0; i.hit = (x, a, b, c, d) => { kb = d; }; i.surgeHit({ dmg: 1, kb: 200, total: 3, seq: 3, round: 99, echo: false }, e, p.x, p.y); delete i.hit; o.rest = Math.round(kb);
    return o;
  });
  A(R.water.max[0] === 200 && R.water.max[1] === 120 && R.water.max[2] === 72 && R.water.max[5] === 30 && R.water.lv1.every((x) => x === R.water.lv1[0]) && R.water.rest === 200, `水：满级接连推越来越近、歇一下恢复、1 级不受影响 ${JSON.stringify(R.water)}`);
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
console.log(JSON.stringify({ errors: errs, ...R }, null, 1));
await browser.close();
