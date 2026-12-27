// 十局刷宝对照（T-139，ES-HUNT-01.ten）：同一份起始档、同一串种子，三组各打十场合格胜利 —— 试验全关 / 只开定向 / 定向加刻印。
//   中间插进去：打输一局、打到一半退出再续、换到同系的另一张图、换目标再换回来、普通切噩梦、没能量白打。
//   逐局写下目标、进度、多掉了什么、刻印从哪来、核心去了哪（loot-ten.md）。只查规则；十局说明不了真实概率，选哪张图也是脚本定的，不算玩家偏好。
// 用法（CI：tools/test/ci.sh）：node check-loot-ten.mjs [url] [outDir]
/**
 * @module M08
 * @feature ES-HUNT-01.ten
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏，不改掉率和数值；种子固定
 * @depends systems/hunt.js, systems/farm.js, systems/seals.js, systems/runes.js, systems/energy.js, tools/test/lib/sandbox.js
 * @verify tools/test/check-loot-ten.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A, out } = S, R = {};
// 每一步：stage 打哪关，aim 先换目标，how = win 赢 / lose 输 / resume 打到一半退出再续然后赢 / dry 没能量白打
const PLAN = [
  { stage: 2, aim: 'thunder' }, { stage: 2 }, { stage: 2, how: 'lose' }, { stage: 5, how: 'resume' }, { stage: 5 },
  { stage: 4, aim: 'ice' }, { stage: 2, aim: 'thunder' }, { stage: 2, how: 'dry' }, { stage: 9 }, { stage: 9 }, { stage: 9 }, { stage: 2 }, { stage: 5 },
];
await page.evaluate(async () => {
  const f = (n) => import(`./src/systems/${n}.js`), X = (window.X = { Save: (await f('save')).Save, Energy: (await f('energy')).Energy, Farm: (await f('farm')).Farm, Hunt: (await f('hunt')).Hunt, Seals: (await f('seals')).Seals, Runes: (await f('runes')).Runes, snap: (await f('run-save')).snapshot, HUNT: (await import('./src/config/farm.js')).HUNT });
  X.day = new Date(2026, 11, 27, 9).getTime(); X.Energy.clock = () => X.day;
  X.reset = () => { const d = X.Save.data; X.Save.setRun(null); for (let n = 1; n <= 10; n++) X.Save.record(n, { time: 400, kills: 1, cleared: true, stars: 3 }); d.unlocked = 10; d.runes = { list: [], on: [], next: 1, seen: 0 }; d.shards = {}; delete d.hunt; d.energy = null; for (let i = 0; i < 58; i++) X.Runes.add({ el: 'earth', q: 1, l: [['dmg', 0]] }); };
});
const group = async (trials) => {
  const rows = []; await page.evaluate(() => window.X.reset());
  let i = 0, wins = 0;
  for (const step of PLAN) {
    i++;
    const how = step.how || 'win';
    await page.evaluate(({ step, how }) => { const { X } = window; if (step.aim) X.Hunt.aim(step.aim); X.Energy.data().value = how === 'dry' ? 0 : 100; }, { step, how });
    await S.start(trials, { stage: step.stage, main: 'chain', seed: 13900 + i });
    await page.evaluate(() => { const { T } = window; T.go(1 / 60); });
    if (how === 'resume') { const snap = await page.evaluate(() => JSON.parse(JSON.stringify(window.X.snap(window.T.g)))); await page.evaluate(() => window.X.Hunt.aim('ice')); await S.start(trials, { resume: snap }); await page.evaluate(() => window.X.Hunt.aim('thunder')); }
    rows.push(await page.evaluate(({ i, how, on, seal }) => {
      const { X, T } = window, g = T.g, L = g.run.loot, d = X.Save.data, hard = g.stageN > 7, el = on ? (L.hunt ? L.hunt.el : X.Hunt.el) : null, before = on ? X.Hunt.wins(el, hard) : null, ids = () => [...X.Runes.data().list, ...X.Runes.data().wait].map((r) => r.id), had = ids(), odds = on ? X.Hunt.odds(el, hard) : null;
      g.run.victory = how !== 'lose'; const r = X.Farm.settle(g), again = X.Farm.settle(g), news = seal ? X.Seals.sync() : [], h = r.hunt || null;
      const where = (o) => (!o || !o.rune ? null : o.scrap ? '分解' : o.wait ? '待领取' : X.Runes.get(o.rune.id) ? '背包' : '不见了');
      return { i, how, stage: g.stageN, hard, why: L.why, mul: L.mul, el, before, odds, luck: L.hunt ? L.hunt.u : null, after: on ? X.Hunt.wins(el, hard) : null, base: r.rune ? [r.rune.el, r.rune.q, where(r)] : null, hunt: h ? { el: h.el, q: h.rune ? h.rune.q : 0, where: where(h), left: h.left } : null, news, by: news.map((e) => ([...d.runes.list, ...d.runes.wait].some((q) => q.el === e && q.q === 5) ? '橙色核心' : '第三枚定向')), added: ids().length - had.length, again: again === null, shards: Object.values(r.got || {}).reduce((a, b) => a + b, 0), wait: d.runes.wait.length, bag: d.runes.list.length, dup: new Set(ids()).size !== ids().length };
    }, { i, how, on: trials.includes('hunt'), seal: trials.includes('seal') }));
    if (how !== 'lose' && how !== 'dry') wins++;
  }
  A(wins >= 10, `十场合格胜利 ${wins}`);
  return rows;
};
try {
  R.off = await group([]); R.hunt = await group(['hunt']); R.seal = await group(['hunt', 'seal']);
  const ok = (r) => r.how !== 'lose' && r.how !== 'dry';
  for (const [name, rows] of Object.entries(R)) {
    A(rows.every((r) => r.again && !r.dup), `${name} 每局只结一次、没有重号`);
    A(rows.every((r) => r.added === (r.base && r.base[2] !== '分解' ? 1 : 0) + (r.hunt && r.hunt.q && r.hunt.where !== '分解' ? 1 : 0)), `${name} 多出来的核心和写的对得上`);
    A(rows.every((r) => (!r.base || r.base[2] !== '不见了') && (!r.hunt || r.hunt.where !== '不见了')), `${name} 核心都找得到`);
    A(rows.every((r) => r.bag <= 60) /* 这里一枚都没带 */ && rows.some((r) => r.wait > 0), `${name} 背包满了进待领取 ${rows.map((r) => `${r.bag}+${r.wait}`).join(' ')}`);
  }
  A(R.off.every((r) => !r.hunt && !r.news.length), '全关：没有定向、没有刻印');
  // 原来就有的碎片和核心，三组一样多
  const base = (rows) => rows.map((r) => [!!r.base, r.shards, r.why].join()).join(' ');
  A(base(R.off) === base(R.hunt) && base(R.hunt) === base(R.seal), `原来的照发 ${base(R.off)} | ${base(R.hunt)}`);
  A(JSON.stringify(R.hunt.map((r) => r.hunt)) === JSON.stringify(R.seal.map((r) => r.hunt)), '开刻印不影响定向掉什么');
  for (const name of ['hunt', 'seal']) {
    const n = {}; // 自己再数一遍：同一种元素、同一档难度分开数
    for (const r of R[name]) {
      const k = r.el + (r.hard ? '+' : ''), c = n[k] || 0; A(r.before === c, `${name} 第 ${r.i} 局开始时进度 ${r.before}，应是 ${c}`);
      if (!ok(r)) { A(r.after === c && !(r.hunt && r.hunt.q), `${name} 第 ${r.i} 局（${r.how}）不算数也不清零 ${JSON.stringify(r)}`); continue; }
      const hit = r.luck < (c >= 2 ? 1 : 0.25); n[k] = hit ? 0 : c + 1;
      if (hit && c >= 2) A(r.hunt.q >= (r.hard ? 3 : 2), `${name} 第 ${r.i} 局必得的那枚保底 ${JSON.stringify(r)}`);
      A(r.hunt && !!r.hunt.q === hit && r.after === n[k] && r.hunt.el === r.el, `${name} 第 ${r.i} 局该${hit ? '' : '不'}掉 ${JSON.stringify(r)}`);
    }
  }
  A(R.hunt.filter((r) => r.stage === 9).length === 3 && R.hunt.filter((r) => r.stage === 9).some((r) => r.hunt.q), '噩梦单独数，三场以内一定有');
  A(R.hunt[3].el === 'thunder' && R.hunt[3].hunt, `续局还是开局定的目标 ${JSON.stringify(R.hunt[3])}`);
  const cn = { thunder: '电', ice: '冰', wind: '风', water: '水', fire: '火', void: '暗', light: '光', poison: '毒', earth: '土' }, q = ['—', '白', '绿', '蓝', '紫', '橙'], how = { win: '赢', lose: '输', resume: '中途退出再续，赢', dry: '没能量，白打' };
  const table = (rows) => ['| 局 | 怎么打的 | 关 | 目标 | 进度 | 原来的核心 | 定向多掉 | 刻印 | 背包 + 待领取 |', '|---|---|---|---|---|---|---|---|---|', ...rows.map((r) => `| ${r.i} | ${how[r.how]} | ${r.stage}${r.hard ? '（噩梦）' : ''} | ${r.el ? cn[r.el] : '—'} | ${r.el ? `${r.before} → ${r.after}` : '—'} | ${r.base ? `${cn[r.base[0]]}·${q[r.base[1]]}，${r.base[2]}` : '—'} | ${r.hunt ? (r.hunt.q ? `${cn[r.hunt.el]}·${q[r.hunt.q]}，${r.hunt.where}` : `没有，最多再赢 ${r.hunt.left} 场`) : '—'} | ${r.news.length ? r.news.map((e, i) => `${cn[e]}（${r.by[i]}）`).join('、') : '—'} | ${r.bag} + ${r.wait} |`)].join('\n');
  fs.writeFileSync(`${out}/loot-ten.md`, ['# 十局刷宝对照（T-139）', '', '同一份起始档、同一串种子。脚本选图，不是玩家偏好；十局看不出概率。', '', '## 试验全关', table(R.off), '', '## 只开「定向刷核心」', table(R.hunt), '', '## 定向 + 刻印', table(R.seal), ''].join('\n'));
} catch (e) { S.errs.push('THROW ' + (e.stack || e)); }
await S.finish(R);
