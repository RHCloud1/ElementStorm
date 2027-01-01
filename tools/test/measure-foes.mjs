// 三种新怪 × 九种元素的对照（ENEMY-FAMILIES.md「第一批验证」）：同样的总血量，跳露虫两翼 vs 密集三列；角锤犀、剪翼鳐、两种一起。
// 只带一种元素、站着不动、满级不融合。写数不判对错。用法（CI：check.yml only=measure-foes）：node measure-foes.mjs [url] [outDir]
import { writeFileSync } from 'node:fs';
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page } = S, ELS = ['thunder', 'fire', 'light', 'water', 'ice', 'earth', 'wind', 'poison', 'void'], R = {};
const IDS = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };
const SEEDS = 6, CAP = 25, LV = 3;
try {
  for (const el of ELS) {
    await S.start(['foes'], { stage: 1, main: IDS[el] });
    R[el] = await page.evaluate(({ el, SEEDS, CAP, LV, id }) => {
      const { T } = window, { g, p, Rng } = T; g.foes.on = false; if (T.enc) T.enc.update = () => {}; g.weapons.owned.get(id).level = LV; g.combat.elementBias = null; g.xp.add = () => {};
      let hurt = 0; p.takeDamage = (n) => { if (p.invuln > 0) return; hurt += n; p.invuln = 0.5; };
      const put = (type, x, y, hp, o) => { const e = g.enemies.spawn(type, p.x + x, p.y + y, 1); e.hp = e.maxHp = hp; return Object.assign(e, o || {}); };
      const scenes = {
        wings: () => [-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, i) => put('flea', s * (330 + (i % 2) * 80), -250 + i * 85, 110, { bSide: s, lane: (-210 + i * 85) * 0.6 }))),
        block: () => Array.from({ length: 12 }, (_, i) => put('slime', 340 + Math.floor(i / 3) * 42, -42 + (i % 3) * 42, 110)),
        rhino: () => [put('rhino', -330, -260, 900, { bT: 0.6 }), put('rhino', 340, 120, 900, { bT: 1.3 })],
        skate: () => [0, 1, 2].map((i) => put('skate', Math.cos(i * 2.1) * 340, Math.sin(i * 2.1) * 340, 420, { bT: 1 + i * 0.8 })),
        mix: () => [put('rhino', -330, -260, 900, { bT: 0.6 }), ...[0, 1].map((i) => put('skate', 300, -200 + i * 400, 420, { bT: 1.2 + i }))],
      };
      const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1], out = {};
      for (const [name, f] of Object.entries(scenes)) {
        const t = [], h = [], left = [], firstHit = [], jam = [], sky = [];
        for (let k = 0; k < SEEDS; k++) {
          Rng.seed(700 + k); g.enemies.releaseAll(); T.go(3); g.enemies.releaseAll(); hurt = 0; p.invuln = 0;
          const es = f(), ser = es.map((e) => e.serial), live = () => es.filter((e, i) => !e.dead && e.serial === ser[i]), j0 = g.behaviors.stats.jams || 0, total = es.reduce((n, e) => n + e.hp, 0); let n = 0, first = null, high = 0;
          while (n < CAP * 60) { T.go(1 / 60); n++; const L = live(); if (first === null && L.reduce((a, e) => a + e.hp, 0) < total) first = n / 60; if (!L.length) break; if (L.every((e) => e.high)) high++; }
          t.push(n / 60); h.push(hurt); left.push(live().length); firstHit.push(first ?? CAP); jam.push((g.behaviors.stats.jams || 0) - j0); sky.push(high / n);
        }
        out[name] = { time: +med(t).toFixed(1), hurt: Math.round(med(h)), left: med(left), first: +med(firstHit).toFixed(1), jam: med(jam), sky: +med(sky).toFixed(2) };
      }
      return out;
    }, { el, SEEDS, CAP, LV, id: IDS[el] });
    console.log(el, JSON.stringify(R[el]));
  }
  writeFileSync(`${S.out}/measure-foes.json`, JSON.stringify(R, null, 1));
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
