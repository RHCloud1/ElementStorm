// 首关升级节奏基线（Codex T-021，D16 docs/design-review-modes.md）：真实首关（刷怪、精英、中途 / 关底首领都照常），
// 自动绕圈（半径 120、速度 60%，和 balance-forms 一样）、升级 / 遗物都选第一项（融合 / 专精组选第一项，觉醒二选一选第一条路线），
// 逻辑循环由脚本按 1/30 秒推进（不依赖 CI 帧率）。每个起始元素 × 每个种子一局，记录：
//   每 30 秒的等级与击杀；Lv5 / 18 / 28 / 47 的到达时间（未达成记「未达成」，和 0 秒分开）；
//   最长连续弹卡（同一帧里积压的升级数 / 间隔 < 1 秒的连续升级串）；地上没捡的经验（球数、总经验 ÷ 当时升级所需，每 30 秒）；
//   首次融合 / 专精 / 觉醒时间；关底首领出现时间、存活时间；死亡时间；通关率。
// 存档是 CI 的空白档（没有天赋、研修、角色加成），起始角色为默认角色。
// 种子：Rng.seed(种子) 在 GameScene.create 之前设置，实时循环不推进逻辑（只由脚本推进），表现随机 Math.random 也固定；同一种子同一代码可复现。
// 用法（GitHub Actions balance.yml，groups=pace）：node balance-pace.mjs [url] [outDir] [seeds=5] [ids=flame,chain,laser] [stage=1]
//   → outDir/pace.json（全部样本）+ outDir/pace.md（中位数（最小～最大））
/**
 * @module M10
 * @feature ES-BAL-04
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏状态、不改数值；未达成和 0 秒分开记；死亡 / 超时样本保留
 * @depends M02/upgrades.choices apply, M05/bosses, M12/GameScene.update
 * @verify tools/test/balance-pace.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const SEEDS = +(process.argv[4] || 5);
const IDS = (process.argv[5] || 'flame,chain,laser').split(',').map((s) => s.trim()).filter(Boolean);
const STAGE = +(process.argv[6] || 1);
const MARKS = [5, 18, 28, 47];
const EXTRA = 180; // 关底时间之后最多再打多少秒（首领没打死记超时）
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });

const samples = [];
for (const id of IDS) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    // 开一局新的
    await page.evaluate(() => {
      const sm = window.__ES.scene;
      for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'Hud', 'Game']) { const sc = sm.getScene(k); if (sc && (sc.sys.isActive() || sc.sys.isPaused())) sm.stop(k); }
      if (!sm.getScene('Menu').sys.isActive()) sm.start('Menu');
    });
    await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    await page.waitForTimeout(100);
    // 可复现：Game 实例的 update 换成空函数（Phaser 在 create 时取 scene.update，实时循环就不推进逻辑），
    // create 前设种子（开局生成也固定）；脚本用原型上的 update 逐帧推进
    await page.evaluate(async ({ id, stage, seed }) => {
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
      sm.getScene('Menu').startStage(stage, true, id);
    }, { id, stage: STAGE, seed });
    await page.waitForFunction(() => { const g = window.__ES?.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 30000 });
    await page.evaluate(async ({ extra }) => {
      const gs = window.__ES.scene.getScene('Game');
      gs.scene.pause(); // 实时循环停掉，全部由脚本推进
      window.__ES.scene.getScene('Hud')?.scene.pause();
      gs.openLevelUp = () => {};
      gs.openRelic = () => {};
      gs.openActiveTip = () => { gs.activeTip = null; };
      gs.endRun = (victory) => { window.__pace.end = { victory, t: gs.run.time }; };
      gs.settle = () => {};
      window.__dir = { x: 0, y: 0 };
      gs.inputCtl.getDirection = () => window.__dir;
      // 经验拾取：按帧累计
      const xp = gs.xp;
      const add0 = xp.add.bind(xp);
      xp.add = (v) => { window.__pace.frameXp += v; window.__pace.frameNeed = Math.max(window.__pace.frameNeed, gs.run.xpNext); return add0(v); };
      const st = gs.stage;
      window.__pace = {
        ox: gs.player.x, oy: gs.player.y, limit: (st.duration || 300) + extra, duration: st.duration || 300,
        levels: [], kills: [], gems: [], ground: [], reach: {}, maxPending: 0, burst: 0, burstNow: 0, lastLevelAt: -9, frameXp: 0, frameNeed: 0, xpBurst: 0,
        firstFusion: null, firstSpec: null, firstAwaken: null, finalAt: null, bossKill: null, death: null, end: null, nextMark: 30, picks: 0,
      };
    }, { extra: EXTRA });

    // 分段推进（每段 30 秒游戏时间，避免单次 evaluate 太久）
    let done = false;
    while (!done) {
      done = await page.evaluate(({ marks }) => {
        const gs = window.__ES.scene.getScene('Game');
        const P = window.__pace;
        const p = gs.player, u = gs.upgrades, w = gs.weapons, run = gs.run;
        const dt = 1 / 30;
        const pick = (c) => (c.pairs ? c.pairs[0] : c.routes && c.routes.length > 1 ? { ...c, routes: undefined, route: c.routes[0].id, awaken: c.routes[0].cfg } : c);
        const stopAt = run.time + 30;
        while (run.time < stopAt) {
          // 绕圈
          const dx = p.x - P.ox, dy = p.y - P.oy;
          const d = Math.hypot(dx, dy) || 1;
          const radial = (120 - d) / 120;
          let mx = -dy / d + (dx / d) * radial, my = dx / d + (dy / d) * radial;
          if (d < 5) { mx = 1; my = 0; }
          const m = Math.hypot(mx, my) || 1;
          window.__dir = { x: (mx / m) * 0.6, y: (my / m) * 0.6 };
          P.frameXp = 0; P.frameNeed = 0;
          gs.snapT = 1e9; // 不写进行中快照
          window.__gameUpdate.call(gs, 0, dt * 1000);
          if (P.frameXp > 0 && P.frameNeed > 0) P.xpBurst = Math.max(P.xpBurst, P.frameXp / P.frameNeed);
          // 遗物：选第一件
          while (gs.relicPending > 0) {
            gs.relicPending--;
            const cards = gs.relics.offer(3);
            if (cards.length) gs.relics.add(cards[0].id); else gs.xp.pending++;
          }
          // 升级：同一帧积压的数量 = 连续弹出的卡
          const pend = gs.xp.pending;
          if (pend > 0) {
            P.maxPending = Math.max(P.maxPending, pend);
            for (let i = 0; i < pend; i++) {
              P.burstNow = run.time - P.lastLevelAt < 1 ? P.burstNow + 1 : 1;
              P.lastLevelAt = run.time;
              P.burst = Math.max(P.burst, P.burstNow);
            }
            let guard = 0;
            while (gs.xp.pending > 0 && guard++ < 20) {
              const ch = u.choices(3);
              if (!ch.length) { gs.xp.pending = 0; break; }
              if (u.apply(pick(ch[0])) !== false) { gs.xp.pending--; P.picks++; }
            }
            gs.xp.pending = 0;
            if (gs.potions && gs.player.hp < gs.player.stats.maxHp * 0.5) gs.potions.drink(); // 技能学完后升级存成技能点（ES-POTION-01）：半血以下就回血
          }
          for (const k of marks) if (P.reach[k] === undefined && run.level >= k) P.reach[k] = +run.time.toFixed(1);
          if (P.firstFusion === null && [...w.owned.values()].some((i) => i.fusion)) P.firstFusion = +run.time.toFixed(1);
          if (P.firstSpec === null && [...w.owned.values()].some((i) => i.spec)) P.firstSpec = +run.time.toFixed(1);
          const main = w.owned.get(w.starter);
          if (P.firstAwaken === null && main && main.awaken > 0) P.firstAwaken = +run.time.toFixed(1);
          if (P.finalAt === null && gs.bosses.boss && gs.bosses.bossFinal) P.finalAt = +run.time.toFixed(1);
          if (run.time >= P.nextMark) {
            P.levels.push(run.level); P.kills.push(run.kills);
            let n = 0, v = 0; gs.xp.pool.forEachActive((g) => { n++; v += g.value || 0; });
            P.gems.push(n); P.ground.push(+(v * p.stats.xpMul / run.xpNext).toFixed(1));
            P.nextMark += 30;
          }
          if (P.bossKill === null && run.sweep) P.bossKill = +run.time.toFixed(1); // 关底首领死 → 清场（ES-SWEEP-01），清完才算通关
          if (P.end) {
            if (P.end.victory) P.bossKill = P.bossKill ?? +run.time.toFixed(1); else P.death = +run.time.toFixed(1);
            return true;
          }
          if (run.time >= P.limit) return true;
        }
        return false;
      }, { marks: MARKS });
    }
    const r = await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game');
      const P = window.__pace;
      Math.random = window.__realRandom;
      return {
        levels: P.levels, kills: P.kills, gems: P.gems, ground: P.ground, reach: P.reach, maxPending: P.maxPending, burst: P.burst, xpBurst: +P.xpBurst.toFixed(2),
        firstFusion: P.firstFusion, firstSpec: P.firstSpec, firstAwaken: P.firstAwaken, finalAt: P.finalAt, bossKill: P.bossKill,
        bossSurvive: P.finalAt !== null && P.bossKill !== null ? +(P.bossKill - P.finalAt).toFixed(1) : null,
        death: P.death, cleared: !!(P.end && P.end.victory), timeout: !P.end, endTime: +gs.run.time.toFixed(1), endLevel: gs.run.level, endKills: gs.run.kills,
        picks: P.picks, build: [...gs.weapons.owned.values()].map((i) => i.fusion ? i.fusion.name : i.spec ? `${i.def.name}·${i.spec.name}` : `${i.def.name}${i.level}`).join(' '),
        bossHpLeft: gs.bosses.boss && !gs.bosses.boss.dead ? Math.round((gs.bosses.boss.hp / gs.bosses.boss.maxHp) * 100) : null,
      };
    });
    samples.push({ id, seed, ...r });
    console.log(JSON.stringify({ id, seed, cleared: r.cleared, death: r.death, endLevel: r.endLevel, reach: r.reach, maxPending: r.maxPending, burst: r.burst }));
  }
}

// 汇总：每个起始元素，中位数（最小～最大）；未达成单独计数
const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
const span = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? `${Math.min(...v)}～${Math.max(...v)}` : '—'; };
const fmt = (xs) => { const m = med(xs); const miss = xs.filter((x) => x === null || x === undefined).length; return (m === null ? '—' : `${m}（${span(xs)}）`) + (miss ? ` · 未达成 ${miss}/${xs.length}` : ''); };
let md = `# 首关升级节奏基线（T-021，${new Date().toISOString().slice(0, 16)}，第 ${STAGE} 关，每个起始元素 ${SEEDS} 局；中位数（最小～最大））\n\n`;
md += '> 自动绕圈、升级 / 遗物选第一项、逻辑按 1/30 秒推进；CI 空白存档（无天赋 / 研修）。只是基线，不能据此宣称平衡。\n\n';
md += '## 关键节点\n\n| 起始 | 通关 | 死亡(s) | Lv5(s) | Lv18(s) | Lv28(s) | Lv47(s) | 最长连续弹卡（同帧 / 1 秒内串） | 首次觉醒(s) | 首次融合(s) | 首次专精(s) | 关底首领出现(s) | 首领存活(s) | 结束等级 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n';
for (const id of IDS) {
  const L = samples.filter((s) => s.id === id);
  const n = L.length;
  const col = (f) => fmt(L.map((s) => s[f]));
  md += `| ${id} | ${L.filter((s) => s.cleared).length}/${n} | ${col('death')} | ${MARKS.map((k) => fmt(L.map((s) => s.reach[k]))).join(' | ')} | ${col('maxPending')} / ${col('burst')} | ${col('firstAwaken')} | ${col('firstFusion')} | ${col('firstSpec')} | ${col('finalAt')} | ${col('bossSurvive')} | ${col('endLevel')} |\n`;
}
md += '\n## 每 30 秒等级 / 击杀（中位数）\n\n';
const maxMarks = Math.max(0, ...samples.map((s) => s.levels.length));
md += `| 起始 | ${Array.from({ length: maxMarks }, (_, i) => `${(i + 1) * 30}s`).join(' | ')} |\n|---|${'---|'.repeat(maxMarks)}\n`;
for (const id of IDS) {
  const L = samples.filter((s) => s.id === id);
  md += `| ${id} | ${Array.from({ length: maxMarks }, (_, i) => `${med(L.map((s) => s.levels[i])) ?? '—'} / ${med(L.map((s) => s.kills[i])) ?? '—'}`).join(' | ')} |\n`;
}
md += '\n## 地上没捡的经验（中位数：球数 / 总经验 ÷ 当时升级所需；经验球满 400 个后新经验并进已有的球）\n\n';
md += `| 起始 | ${Array.from({ length: maxMarks }, (_, i) => `${(i + 1) * 30}s`).join(' | ')} |\n|---|${'---|'.repeat(maxMarks)}\n`;
for (const id of IDS) {
  const L = samples.filter((s) => s.id === id);
  md += `| ${id} | ${Array.from({ length: maxMarks }, (_, i) => `${med(L.map((s) => s.gems[i])) ?? '—'} / ${med(L.map((s) => s.ground[i])) ?? '—'}`).join(' | ')} |\n`;
}
md += '\n## 每局\n\n| 起始 | 种子 | 结果 | 结束(s) | 等级 | 击杀 | 首领剩血 | 构筑 |\n|---|---|---|---|---|---|---|---|\n';
for (const s of samples) md += `| ${s.id} | ${s.seed} | ${s.cleared ? '通关' : s.death !== null ? '死亡' : '超时'} | ${s.endTime} | ${s.endLevel} | ${s.endKills} | ${s.bossHpLeft ?? '—'} | ${s.build} |\n`;
fs.writeFileSync(`${out}/pace.json`, JSON.stringify({ seeds: SEEDS, stage: STAGE, samples, errors: errs }, null, 1));
fs.writeFileSync(`${out}/pace.md`, md);
console.log(md);
console.log(JSON.stringify({ samples: samples.length, errors: errs }));
await browser.close();
if (errs.length) process.exit(1);
