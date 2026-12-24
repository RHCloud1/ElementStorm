// 独立无尽存活基线（Codex D18 §3：新档目标 5～8 分钟；优先看首领和刷怪节奏、开局一分钟存活率）。
// 和 balance-pace 同一套机器人：自动绕圈（半径 120、速度 60%），升级 / 遗物选第一项，逻辑由脚本按 1/30 秒推进，CI 空白存档（无研修 / 天赋）。
// 每个起始元素 × 每个种子一局独立无尽，记录：死亡时间（无尽秒数）、到达的压力分段、每分钟等级 / 击杀 / 同屏敌人、
// 每个首领的出现时间 / 血量 / 存活秒数（没打死记「未击杀」）、精英数、待领材料。最多打 limit 秒（默认 900）。
// T-048（Codex D19 §C）：bots = circle（原机器人）/ dodge（同一套绕圈，只在已出现的危险预警里做短距离闪避：
//   首领砸地 / 毒池 / 天雷的预警圈内 → 全速往圈外跑；冰狼蓄力画出的冲刺路线上 → 往路线两侧让开），同种子成对跑。
//   额外记：致死一击的来源（碰撞 / 弹幕 / 砸地 / 其他技能）、死亡时同屏精英 / 远程 / 砸地预警数、295～315 秒受到的伤害（按来源）、
//   这一段同屏精英 / 远程 / 砸地预警的最大值、是否拿到首份材料（5:00 精华）。
// T-061（Codex D20）：variants = base（现状，远程上限 14）/ cap10（只在测试页里把 PRESSURE.rangedAlive 改成 10）/
//   stagger（5～10 分钟刷出的远程怪发射计时随机错开，不同时开火）；只改测试页里的配置，不改正式数值。
//   额外记：同屏远程达到上限的时间占比、每秒敌方子弹峰值、死前最后 10 秒各来源伤害、5 / 8 / 10 分钟存活。
// 用法（GitHub Actions balance.yml，groups=endless / endless-dodge / endless-ranged）：node balance-endless.mjs [url] [outDir] [seeds=5] [ids=flame,chain,laser] [limit=900] [bots=circle] [variants=base]
//   → outDir/endless.json + outDir/endless.md（中位数（最小～最大））
/**
 * @module M10
 * @feature ES-BAL-05
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏状态、不改数值；死亡 / 超时样本都保留；只是基线，不能据此宣称平衡
 * @depends M12/GameScene（独立无尽）, systems/endless-pressure.js
 * @verify tools/test/balance-endless.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const SEEDS = +(process.argv[4] || 5);
const IDS = (process.argv[5] || 'flame,chain,laser').split(',').map((s) => s.trim()).filter(Boolean);
const LIMIT = +(process.argv[6] || 900);
const BOTS = (process.argv[7] || 'circle').split(',').map((s) => s.trim()).filter(Boolean);
const VARIANTS = (process.argv[8] || 'base').split(',').map((s) => s.trim()).filter(Boolean);
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });

const samples = [];
for (const id of IDS) {
  for (let seed = 1; seed <= SEEDS; seed++) for (const bot of BOTS) for (const variant of VARIANTS) {
    await page.evaluate(() => {
      const sm = window.__ES.scene;
      for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const sc = sm.getScene(k); if (sc && (sc.sys.isActive() || sc.sys.isPaused())) sm.stop(k); }
      if (!sm.getScene('Menu').sys.isActive()) sm.start('Menu');
    });
    await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    await page.waitForTimeout(100);
    // 可复现：同 balance-pace（create 前设种子，实时循环不推进逻辑）
    await page.evaluate(async ({ id, seed }) => {
      const { Rng } = await import('./src/core/rng.js');
      const sm = window.__ES.scene;
      const G = sm.getScene('Game');
      const proto = Object.getPrototypeOf(G);
      window.__gameUpdate = proto.update;
      window.__realRandom = window.__realRandom || Math.random;
      G.update = function () {};
      G.create = function (data) {
        let a = seed * 0x9e3779b9;
        Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        Rng.seed(seed * 0x9e3779b9);
        return proto.create.call(this, data);
      };
      sm.getScene('Menu').scene.start('Game', { stage: 1, main: id, endless: 'solo' });
    }, { id, seed });
    await page.waitForFunction(() => { const g = window.__ES?.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.pressure && g.run.time < 1; }, null, { timeout: 30000 });
    await page.evaluate(async () => { const { PRESSURE } = await import('./src/config/endless.js'); window.__PRESSURE = PRESSURE; });
    await page.evaluate(({ limit, variant }) => {
      const gs = window.__ES.scene.getScene('Game');
      gs.scene.pause();
      window.__ES.scene.getScene('Hud')?.scene.pause();
      gs.openLevelUp = () => {};
      gs.openRelic = () => {};
      gs.openActiveTip = () => { gs.activeTip = null; };
      gs.endRun = (victory) => { window.__E.end = { victory, t: gs.run.time }; };
      gs.settle = () => {};
      window.__dir = { x: 0, y: 0 };
      gs.inputCtl.getDirection = () => window.__dir;
      const E = (window.__E = { ox: gs.player.x, oy: gs.player.y, limit, levels: [], kills: [], alive: [], bosses: [], elites: 0, eliteKills: 0, end: null, nextMark: 60 });
      const sb0 = gs.bosses.spawnBoss.bind(gs.bosses);
      gs.bosses.spawnBoss = (bid) => { sb0(bid); const b = gs.bosses.boss; if (b) E.bosses.push({ id: gs.bosses.bossId, at: +gs.run.time.toFixed(1), hp: Math.round(b.maxHp), serial: b.serial, killAt: null }); };
      const se0 = gs.bosses.spawnElite.bind(gs.bosses);
      gs.bosses.spawnElite = (ids) => { E.elites++; return se0(ids); };
      gs.combat.onKill((e) => {
        if (e.elite) E.eliteKills++;
        if (e.boss) { const r = E.bosses.find((x) => x.serial === e.serial && x.killAt === null); if (r) r.killAt = +gs.run.time.toFixed(1); }
      });
      // T-048：受伤记录（砸地单列）、295～315 秒窗口
      const ranged = new Set(gs.pressure.types.ranged || []);
      E.win = { contact: 0, shot: 0, slam: 0, skill: 0, other: 0 };
      E.peak = { elites: 0, ranged: 0, slams: 0 };
      E.inSlam = false;
      const us0 = gs.bosses.updateSlams.bind(gs.bosses);
      gs.bosses.updateSlams = (dt) => { E.inSlam = true; try { us0(dt); } finally { E.inSlam = false; } };
      const td0 = gs.player.takeDamage.bind(gs.player);
      E.crowd = () => {
        let el = 0, rg = 0;
        gs.enemies.pool.forEachActive((e) => { if (e.dead) return; if (e.elite) el++; if (ranged.has(e.typeId)) rg++; });
        return { elites: el, ranged: rg, slams: gs.bosses.slams.filter((x) => x.t >= 0).length, boss: !!gs.bosses.boss };
      };
      gs.player.takeDamage = (amount, kind = 'other') => {
        const hp0 = gs.player.hp;
        const ok = td0(amount, kind);
        if (!ok) return ok;
        const src = E.inSlam ? 'slam' : kind in E.win ? kind : 'other';
        const t = gs.run.time - (gs.run.endlessAt || 0);
        if (t >= 295 && t <= 315) E.win[src] += Math.min(amount, hp0);
        if (!gs.player.alive && !E.fatal) E.fatal = { src, t: +t.toFixed(1), ...E.crowd() };
        return ok;
      };
      // T-061：变体（只改这个测试页里的配置 / 新刷出的远程怪计时）
      E.variant = variant;
      E.cap = gs.pressure && variant === 'cap10' ? 10 : 14;
      if (window.__P0 === undefined) window.__P0 = window.__PRESSURE.rangedAlive;
      window.__PRESSURE.rangedAlive = variant === 'cap10' ? 10 : window.__P0;
      const sp0 = gs.enemies.spawn.bind(gs.enemies);
      gs.enemies.spawn = (...a) => {
        const e = sp0(...a);
        const tw = gs.run.time - (gs.run.endlessAt || 0);
        if (e && variant === 'stagger' && tw >= 300 && tw < 600 && ranged.has(e.typeId) && e.def.behavior) e.bT = Math.random() * e.def.behavior.every;
        return e;
      };
      E.hits = []; E.capT = 0; E.sampleT = 0; E.shots0 = gs.behaviors.stats.shots; E.shotSec = 0; E.shotPeak = 0;
      const td1 = gs.player.takeDamage;
      gs.player.takeDamage = (amount, kind = 'other') => {
        const hp0 = gs.player.hp;
        const ok = td1(amount, kind);
        if (ok) E.hits.push({ t: gs.run.time - (gs.run.endlessAt || 0), src: E.inSlam ? 'slam' : kind, v: Math.min(amount, hp0) });
        return ok;
      };
    }, { limit: LIMIT, variant });

    let done = false;
    while (!done) {
      done = await page.evaluate((bot) => {
        const gs = window.__ES.scene.getScene('Game');
        const E = window.__E;
        const p = gs.player, u = gs.upgrades, run = gs.run;
        const dt = 1 / 30;
        const pick = (c) => (c.pairs ? c.pairs[0] : c.routes && c.routes.length > 1 ? { ...c, routes: undefined, route: c.routes[0].id, awaken: c.routes[0].cfg } : c);
        const stopAt = run.time + 30;
        while (run.time < stopAt) {
          const dx = p.x - E.ox, dy = p.y - E.oy;
          const d = Math.hypot(dx, dy) || 1;
          const radial = (120 - d) / 120;
          let mx = -dy / d + (dx / d) * radial, my = dx / d + (dy / d) * radial;
          if (d < 5) { mx = 1; my = 0; }
          let m = Math.hypot(mx, my) || 1;
          let speed = 0.6;
          if (bot === 'dodge') {
            // 只看已经画出来的预警：砸地 / 毒池 / 天雷圈、冰狼蓄力的冲刺路线
            let ex = 0, ey = 0, danger = false;
            for (const s of gs.bosses.slams) {
              if (s.t < 0) continue;
              const vx = p.x - s.x, vy = p.y - s.y, dd = Math.hypot(vx, vy);
              if (dd >= s.slam.radius + 40) continue;
              danger = true;
              if (dd > 1) { ex += vx / dd; ey += vy / dd; } else ex += 1;
            }
            gs.enemies.pool.forEachActive((e) => {
              if (e.dead || e.bState !== 1 || !e.def.behavior || e.def.behavior.type !== 'charger') return;
              const vx = p.x - e.x, vy = p.y - e.y;
              const along = vx * e.bX + vy * e.bY;
              const side = vx * -e.bY + vy * e.bX;
              if (along < 0 || along > 460 || Math.abs(side) > 56) return;
              danger = true;
              const sg = side >= 0 ? 1 : -1;
              ex += -e.bY * sg; ey += e.bX * sg;
            });
            if (danger) { mx = ex; my = ey; m = Math.hypot(mx, my) || 1; speed = 1; E.dodges = (E.dodges || 0) + 1; }
          }
          window.__dir = { x: (mx / m) * speed, y: (my / m) * speed };
          gs.snapT = 1e9;
          window.__gameUpdate.call(gs, 0, dt * 1000);
          while (gs.relicPending > 0) {
            gs.relicPending--;
            const cards = gs.relics.offer(3);
            if (cards.length) gs.relics.add(cards[0].id); else gs.xp.pending++;
          }
          let guard = 0;
          while (gs.xp.pending > 0 && guard++ < 20) {
            const ch = u.choices(3);
            if (!ch.length) { gs.xp.pending = 0; break; }
            if (u.apply(pick(ch[0])) !== false) gs.xp.pending--;
          }
          gs.xp.pending = 0;
          if (gs.potions && gs.player.hp < gs.player.stats.maxHp * 0.5) gs.potions.drink(); // 技能学完后升级存成技能点（ES-POTION-01）：半血以下就回血
          const tw = run.time - (run.endlessAt || 0);
          if (tw >= 295 && tw <= 315) { const c = E.crowd(); for (const k of ['elites', 'ranged', 'slams']) E.peak[k] = Math.max(E.peak[k], c[k]); }
          // T-061：远程到上限的时间占比（5 分钟后才有远程，按 5 分钟后算）、每秒子弹峰值
          if (tw >= 300) { E.sampleT += dt; if (gs.pressure.rangedAlive >= E.cap) E.capT += dt; }
          E.shotSec += dt;
          if (E.shotSec >= 1) { const n = gs.behaviors.stats.shots - E.shots0; E.shotPeak = Math.max(E.shotPeak, n); E.shots0 = gs.behaviors.stats.shots; E.shotSec = 0; }
          if (run.time >= E.nextMark) {
            E.levels.push(run.level); E.kills.push(run.kills); E.alive.push(gs.enemies.count);
            E.nextMark += 60;
          }
          if (E.end || run.time >= E.limit) return true;
        }
        return false;
      }, bot);
    }
    const r = await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game');
      const E = window.__E;
      Math.random = window.__realRandom;
      return {
        death: E.end ? +E.end.t.toFixed(1) : null, endTime: +gs.run.time.toFixed(1), timeout: !E.end, phase: gs.pressure.phase,
        endLevel: gs.run.level, endKills: gs.run.kills, levels: E.levels, kills: E.kills, alive: E.alive,
        bosses: E.bosses.map((b) => ({ id: b.id, at: b.at, hp: b.hp, ttk: b.killAt !== null ? +(b.killAt - b.at).toFixed(1) : null })),
        elites: E.elites, eliteKills: E.eliteKills,
        mat: { ...(gs.run.endlessMat || {}) }, pendGold: gs.run.endlessPendGold || 0,
        fatal: E.fatal || null, win: E.win, peak: E.peak, dodges: E.dodges || 0,
        capShare: E.sampleT > 0 ? +(E.capT / E.sampleT).toFixed(3) : null, shotPeak: E.shotPeak,
        last10: (() => { const end = (E.end ? E.end.t : gs.run.time) - (gs.run.endlessAt || 0); const o = {}; for (const h of E.hits) if (h.t >= end - 10) o[h.src] = Math.round((o[h.src] || 0) + h.v); return o; })(),
        build: [...gs.weapons.owned.values()].map((i) => i.fusion ? i.fusion.name : i.spec ? `${i.def.name}·${i.spec.name}` : `${i.def.name}${i.level}`).join(' '),
      };
    });
    samples.push({ id, seed, bot, variant, ...r });
    console.log(JSON.stringify({ id, seed, bot, variant, death: r.death, phase: r.phase, endLevel: r.endLevel, fatal: r.fatal && r.fatal.src, bosses: r.bosses.map((b) => `${b.at}:${b.ttk ?? '×'}`).join(' ') }));
  }
}

const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
const span = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? `${Math.min(...v)}～${Math.max(...v)}` : '—'; };
const fmt = (xs) => { const m = med(xs); const miss = xs.filter((x) => x === null || x === undefined).length; return (m === null ? '—' : `${m}（${span(xs)}）`) + (miss ? ` · 无 ${miss}/${xs.length}` : ''); };
let md = `# 独立无尽存活基线（D18 §3，${new Date().toISOString().slice(0, 16)}，每个起始元素 ${SEEDS} 局，最多 ${LIMIT} 秒；中位数（最小～最大））\n\n`;
md += `> 自动绕圈、升级 / 遗物选第一项、逻辑按 1/30 秒推进；CI 空白存档（无天赋 / 研修）。机器人：${BOTS.join(' / ')}（circle = 原机器人不躲；dodge = 只在已出现的预警圈 / 冲刺路线里短距离闪避，同种子成对）。自动实验不能代替真人结论。D18 目标：新档 5～8 分钟。\n\n`;
md += '| 起始 | 机器人 | 死亡(s) | 活过 60 秒 | 活过 5 分钟 | 到达分段 | 结束等级 | 首个首领存活(s) | 第二个首领存活(s) | 精英 刷 / 杀 | 待领材料（精华 / 结晶 / 心） |\n|---|---|---|---|---|---|---|---|---|---|---|\n';
const GROUPS_ = IDS.flatMap((id) => BOTS.flatMap((bot) => VARIANTS.map((v) => ({ id, bot: VARIANTS.length > 1 ? `${bot}/${v}` : bot, L: samples.filter((s) => s.id === id && s.bot === bot && s.variant === v) }))));
for (const { id, bot, L } of GROUPS_) {
  const n = L.length;
  const life = (s) => (s.death ?? s.endTime);
  md += `| ${id} | ${bot} | ${fmt(L.map((s) => s.death))} | ${L.filter((s) => life(s) >= 60).length}/${n} | ${L.filter((s) => life(s) >= 300).length}/${n} | ${fmt(L.map((s) => s.phase))} | ${fmt(L.map((s) => s.endLevel))} | ${fmt(L.map((s) => s.bosses[0] && s.bosses[0].ttk))} | ${fmt(L.map((s) => s.bosses[1] && s.bosses[1].ttk))} | ${med(L.map((s) => s.elites))} / ${med(L.map((s) => s.eliteKills))} | ${med(L.map((s) => s.mat.essence || 0))} / ${med(L.map((s) => s.mat.crystal || 0))} / ${med(L.map((s) => s.mat.heart || 0))} |\n`;
}
// T-048：存活率 / 死因 / 295～315 秒
const pct = (a, n) => (n ? `${a}/${n}` : '—');
md += '\n## 存活率与死因（T-048）\n\n| 起始 | 机器人 | 1 / 3 / 5 / 8 分钟存活 | 首份材料到手 | 致死一击：碰撞 / 弹幕 / 砸地 / 其他技能 | 死亡时同屏（精英 / 远程 / 砸地预警，中位数） | 闪避帧（中位数） |\n|---|---|---|---|---|---|---|\n';
for (const { id, bot, L } of GROUPS_) {
  const n = L.length;
  const life = (s) => (s.death ?? s.endTime);
  const surv = [60, 180, 300, 480].map((t) => L.filter((s) => life(s) >= t).length).join(' / ');
  const F = L.filter((s) => s.fatal);
  const by = (k) => F.filter((s) => s.fatal.src === k).length;
  md += `| ${id} | ${bot} | ${surv}（共 ${n}） | ${pct(L.filter((s) => (s.mat.essence || 0) > 0).length, n)} | ${by('contact')} / ${by('shot')} / ${by('slam')} / ${by('skill') + by('other')} | ${med(F.map((s) => s.fatal.elites)) ?? '—'} / ${med(F.map((s) => s.fatal.ranged)) ?? '—'} / ${med(F.map((s) => s.fatal.slams)) ?? '—'} | ${med(L.map((s) => s.dodges))} |\n`;
}
md += '\n## 295～315 秒（第 3 个首领出场前后）受到的伤害（中位数）与同屏峰值\n\n| 起始 | 机器人 | 活到 295 秒 | 碰撞 | 弹幕 | 砸地 | 其他技能 | 同屏峰值：精英 / 远程 / 砸地预警 |\n|---|---|---|---|---|---|---|---|\n';
for (const { id, bot, L } of GROUPS_) {
  const W = L.filter((s) => (s.death ?? s.endTime) >= 295);
  const m = (k) => med(W.map((s) => Math.round(s.win[k]))) ?? '—';
  md += `| ${id} | ${bot} | ${W.length}/${L.length} | ${m('contact')} | ${m('shot')} | ${m('slam')} | ${med(W.map((s) => Math.round(s.win.skill + s.win.other))) ?? '—'} | ${med(W.map((s) => s.peak.elites)) ?? '—'} / ${med(W.map((s) => s.peak.ranged)) ?? '—'} / ${med(W.map((s) => s.peak.slams)) ?? '—'} |\n`;
}
if (VARIANTS.length > 1 || VARIANTS[0] !== 'base') {
  md += '\n## 远程压力归因（T-061）\n\n| 起始 | 机器人/变体 | 局数（超时） | 5 / 8 / 10 分钟存活 | 远程到上限时间占比（5 分钟后，中位） | 每秒敌方子弹峰值（中位 / 最大） | 死前 10 秒伤害（碰撞 / 弹幕 / 砸地 / 其他，中位） |\n|---|---|---|---|---|---|---|\n';
  for (const { id, bot, L } of GROUPS_) {
    const n = L.length, life = (s) => (s.death ?? s.endTime);
    const D = L.filter((s) => s.death !== null);
    const m = (k) => med(D.map((s) => s.last10[k] || 0)) ?? '—';
    md += `| ${id} | ${bot} | ${n}（${L.filter((s) => s.timeout).length}） | ${[300, 480, 600].map((t) => L.filter((s) => life(s) >= t).length).join(' / ')} | ${med(L.map((s) => s.capShare)) ?? '—'} | ${med(L.map((s) => s.shotPeak)) ?? '—'} / ${Math.max(0, ...L.map((s) => s.shotPeak || 0))} | ${m('contact')} / ${m('shot')} / ${m('slam')} / ${m('skill')} |\n`;
  }
  const early = samples.filter((s) => s.death !== null && s.death < 60);
  md += '\n### 60 秒内死亡的局（单查）\n\n' + (early.length ? '| 起始 | 种子 | 机器人/变体 | 死亡(s) | 致死 | 死时同屏（精英 / 远程 / 砸地 / 首领） | 最后 10 秒伤害 | 结束等级 | 构筑 |\n|---|---|---|---|---|---|---|---|---|\n' + early.map((s) => `| ${s.id} | ${s.seed} | ${s.bot}/${s.variant} | ${s.death} | ${s.fatal ? s.fatal.src : '—'} | ${s.fatal ? `${s.fatal.elites} / ${s.fatal.ranged} / ${s.fatal.slams} / ${s.fatal.boss ? '有' : '无'}` : '—'} | ${JSON.stringify(s.last10)} | ${s.endLevel} | ${s.build} |`).join('\n') + '\n' : '无\n');
}
md += '\n## 每分钟等级 / 击杀 / 同屏敌人（中位数）\n\n';
const marks = Math.max(0, ...samples.map((s) => s.levels.length));
md += `| 起始 | 机器人 | ${Array.from({ length: marks }, (_, i) => `${i + 1}:00`).join(' | ')} |\n|---|---|${'---|'.repeat(marks)}\n`;
for (const { id, bot, L } of GROUPS_) {
  md += `| ${id} | ${bot} | ${Array.from({ length: marks }, (_, i) => `${med(L.map((s) => s.levels[i])) ?? '—'} / ${med(L.map((s) => s.kills[i])) ?? '—'} / ${med(L.map((s) => s.alive[i])) ?? '—'}`).join(' | ')} |\n`;
}
md += '\n## 每局\n\n| 起始 | 种子 | 机器人 | 结果 | 致死 | 结束(s) | 等级 | 击杀 | 首领（出现秒 · 血量 · 存活秒，× = 没打死） | 构筑 |\n|---|---|---|---|---|---|---|---|---|---|\n';
for (const s of samples) md += `| ${s.id} | ${s.seed} | ${s.bot} | ${s.timeout ? '超时' : '死亡'} | ${s.fatal ? s.fatal.src : '—'} | ${s.endTime} | ${s.endLevel} | ${s.endKills} | ${s.bosses.map((b) => `${b.at} · ${b.hp} · ${b.ttk ?? '×'}`).join('；') || '—'} | ${s.build} |\n`;
fs.writeFileSync(`${out}/endless.json`, JSON.stringify({ seeds: SEEDS, limit: LIMIT, bots: BOTS, samples, errors: errs }, null, 1));
fs.writeFileSync(`${out}/endless.md`, md);
console.log(md);
console.log(JSON.stringify({ samples: samples.length, errors: errs }));
await browser.close();
if (errs.length) process.exit(1);
