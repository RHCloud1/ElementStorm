// 旋风：场上满了放不下的先欠着，空出位置就补。冷却越短不能放得越少，30 帧和 60 帧差不多，场上数量照旧封顶，融合后保留的普通旋风不受影响
// 用法（CI：tools/test/ci.sh）：node check-gale-owe.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-WIND-01.o
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码；旧规则（owe 0）必须量得出「冷却短反而少」，不然这个测试没在测东西
 * @depends weapons/tornado.js, config/weapons.js（tornado.owe）, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 60 秒放出几个、场上最多几个。form：null 满级 / 'long' 长风 / 'thunder+wind' 融合（数保留的那份）
const count = async (form, owe, cd, fps = 60) => {
  await S.start([], { stage: 1, main: form && form !== 'long' ? 'chain' : 'tornado', seed: 3 });
  return page.evaluate(([form, owe, cd, fps]) => {
    const { T } = window, { g, p, w, u } = T, m = w.mainInst; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {};
    m.level = 5; if (form === 'long') u.apply(u.candidates().find((c) => c.kind === 'spec' && c.id === 'tornado')); else if (form) { T.learn('wind'); T.fuse(form); g.step(0, 1000 / fps); } // 主角是别的元素时，融合后才另外保留一份普通旋风
    p.stats.critChance = 0; p.stats.cooldownMul = cd; p.invuln = 1e9; T.Rng.seed(77); const x = form && form !== 'long' ? [...w.owned.values()].map((i) => i.gale).find(Boolean) : m; if (!x || !x.pool) return { n: -1 };
    x.def = { ...x.def, owe }; let n = 0, top = 0; const f = x.spawn.bind(x); x.spawn = (...a) => { n++; return f(...a); };
    const mobs = []; for (let i = 0; i < 24; i++) { const a = i * 2.399, d = 80 + (i * 53) % 300; mobs.push(T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 3000 })); }
    for (let i = 0; i < 60 * fps; i++) { g.snapT = 1e9; p.stats.cooldownMul = cd; p.hp = p.stats.maxHp; for (const e of mobs) if (!e.dead) e.hp = e.maxHp; g.step(0, 1000 / fps); top = Math.max(top, x.pool.size); }
    return { n, top, long: m.mod('gustExtend', 0) };
  }, [form, owe, cd, fps]);
};
try {
  const a = await count(null, 2, 1), b = await count(null, 2, 0.7), old = await count(null, 0, 0.7), a0 = await count(null, 0, 1);
  R.lv5 = { 冷却不减: a.n, 冷却七折: b.n, 旧规则不减: a0.n, 旧规则七折: old.n, 场上最多: b.top };
  A(old.n < a0.n, '旧规则下冷却七折并没有放得更少：这个测试测不出东西'); A(b.n > a.n * 1.2, `冷却七折没多放：${a.n} → ${b.n}`);
  A(a.n === a0.n, `冷却不减时不该变：${a0.n} → ${a.n}`); A(b.top <= 4, `场上超过 4 个：${b.top}`);
  const c = await count('long', 2, 1), d = await count('long', 2, 0.84), e = await count('long', 2, 1, 30), o30 = await count('long', 0, 1, 30);
  R.long = { 六十帧: c.n, 冷却八四折: d.n, 三十帧: e.n, 旧规则三十帧: o30.n, 场上最多: d.top };
  A(c.long > 0, '长风没点上'); A(d.n >= c.n, `长风冷却短反而少：${c.n} → ${d.n}`); A(e.n >= c.n * 0.95, `30 帧放得少：${c.n} → ${e.n}`); A(o30.n < c.n * 0.9, '旧规则 30 帧并没有少：测不出东西'); A(d.top <= 4, `场上超过 4 个：${d.top}`);
  const g0 = await count('thunder+wind', 0, 0.7), g1 = await count('thunder+wind', 2, 0.7); R.fused = { 旧: g0.n, 新: g1.n }; A(g0.n > 0 && g0.n === g1.n, `融合后保留的旋风不该变：${g0.n} → ${g1.n}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
