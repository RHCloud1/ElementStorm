// 同种子整局记录（T-108，ES-REC-01）：版本、种子、构筑、首杀、首末有效选择、弹窗（升级 / 遗物 / 事件 / 教学分开）、谁打的我、反应来源、逻辑帧和渲染帧、获奖。
// 第 1、4、6 关的基线都从这里出，后面改节奏、特效、风暴都拿同一批种子比。逐局 digest 相同 = 真的同一局。
// 用法（GitHub Actions balance.yml，groups=record，seconds 不用）：node record-run.mjs [url] [outDir] [seeds=5 或 11-20] [spec]
//   spec = 起始技能[.1+4+6 关] 后面加 @：@els=ice+earth 只学这些元素（@els=none 纯系） @trial=pace+storm 打开试验 @grow=2 研修级数 @limit=120 只打这么久 @immortal=1 打不死
//          @shots=60+390 这几秒截图 @solo=1 独立无尽 @char=角色 @norec=1 不记录 @base=1 风暴充能不算本系补偿 @pace=gap7+up1.4+down0.9 改开场节奏的数（config/game.js PACE） @fuse=1 融合出来以前不拿觉醒 @debut=0 首关领域不提前 @side=a|b|m 成品成长偏哪边 @deep=0 不拿觉醒的深化 @calm=0 真空射线照 v0.1.20 那样贴身的怪也吸（对照用）
//          @realm=tide @legend=hourglass|eternal @mode=auto|hand 领域什么时候开 @trait=long|echo 终阶 @chain=7 秘境连着选卡隔几秒（要 @trial=chain）
//   → record-<spec>.json（每局全部数据）、record-<spec>.md（汇总）、截图
/**
 * @module M10
 * @feature ES-REC-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 同版本 + 同参数可重放；死亡、到点的局保留；逻辑帧和渲染帧分开；机器人结果不代替真人
 * @depends tools/test/lib/run-bot.js
 * @verify tools/test/check-record.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
import { playRun, POPUPS } from './lib/run-bot.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const seeds = String(process.argv[4] || 5), [S0, S1] = seeds.includes('-') ? seeds.split('-').map(Number) : [1, +seeds];
const spec = process.argv[5] || 'flame';
const [what, ...tags] = spec.split('@'), T = Object.fromEntries(tags.map((t) => t.split('=')));
const [main, only] = what.split('.'), stages = (only || '1').split('+').map(Number);
const BY_EL = { fire: 'flame', wind: 'tornado', earth: 'guard', thunder: 'chain', light: 'laser', dark: 'voidorb', void: 'voidorb', ice: 'orbit', water: 'nova', acid: 'trail', poison: 'trail' };
const els = T.els ? (T.els === 'none' ? [] : T.els.split('+').map((e) => BY_EL[e] || e)) : undefined;
for (const id of els || []) if (!Object.values(BY_EL).includes(id)) { console.error(`不认识的元素 ${id}`); process.exit(1); } // 写错了就停：不然会悄悄变成「一种也不学」
fs.mkdirSync(out, { recursive: true });
const version = `${(fs.readFileSync(new URL('../../www/index.html', import.meta.url), 'utf8').match(/main\.js\?v=(\w+)/) || [])[1]} ${(process.env.GITHUB_SHA || 'local').slice(0, 7)}`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const jobs = [], runs = [];
for (const stage of stages) for (let seed = S0; seed <= S1; seed++) jobs.push({ stage, seed });
await Promise.all([0, 1, 2, 3].map(async () => {
  while (jobs.length) {
    const j = jobs.shift();
    const r = await playRun(browser, url, {
      ...j, main, els, trials: T.trial ? T.trial.split('+') : [], grow: +(T.grow || 0), character: T.char, limit: T.limit ? +T.limit : undefined, solo: !!T.solo, realm: T.realm, legend: T.legend, mode: T.mode, trait: T.trait, chain: T.chain ? { gap: +T.chain } : undefined, tune: T.tune ? Object.fromEntries(T.tune.split('+').map((x) => { const m = x.match(/^([a-z]+)([\d.]+)$/); return [m[1], +m[2]]; })) : undefined, thin: T.thin ? +T.thin : undefined, stormBase: !!T.base, side: T.side, fuse: !!T.fuse, calm: T.calm === '0' ? false : undefined, debut: T.debut === '0' ? false : undefined, deep: T.deep === '0' ? false : undefined, pace: T.pace ? Object.fromEntries(T.pace.split('+').map((x) => { const m = x.match(/^([a-z]+)([\d.]+)$/); return [m[1], +m[2]]; })) : undefined,
      record: !T.norec, render: !T.norender, mortal: !T.immortal, shots: T.shots && j.seed === S0 ? T.shots.split('+').map(Number) : [],
    }).catch((e) => ({ ...j, main, result: '出错', errors: [String(e.stack || e)] }));
    for (const [at, data] of r.shots || []) fs.writeFileSync(`${out}/record-${spec}-s${j.stage}-${at}.png`, Buffer.from(data.split(',')[1], 'base64'));
    delete r.shots;
    runs.push(r);
    console.log(JSON.stringify({ stage: r.stage, seed: r.seed, result: r.result, time: r.time, level: r.level, build: r.build, errors: r.errors }));
  }
}));
await browser.close();
runs.sort((a, b) => a.stage - b.stage || a.seed - b.seed);

const med = (xs) => { const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
const span = (xs, n) => { const v = xs.filter((x) => Number.isFinite(x)); return v.length ? `${med(v)}（${Math.min(...v)}～${Math.max(...v)}）${v.length < n ? ` 有 ${v.length}/${n} 局` : ''}` : `没有`; };
let md = `# 整局记录 ${spec}\n\n版本 ${version}，种子 ${S0}～${S1}，${tags.length ? tags.join(' ') : '正式规则'}；中位数（最小～最大）。机器人打的，只用来前后比。\n`;
for (const stage of stages) {
  const L = runs.filter((r) => r.stage === stage && r.first), n = L.length;
  if (!n) continue;
  const lv = (r, a, b) => r.pops.filter((x) => x.kind === 'level' && !x.more && x.t >= a && x.t < b).length;
  const real = (r, a, b) => r.pops.filter((x) => x.kind === 'level' && !['heal', 'skip'].includes(x.pick) && x.t >= a && x.t < b).length;
  const mins = Math.max(...L.map((r) => r.marks.length));
  md += `\n## 第 ${stage} 关\n\n| 项目 | 数 |\n|---|---|\n`;
  const row = (k, v) => { md += `| ${k} | ${v} |\n`; };
  row('结果', ['通关', '死亡', '到点'].map((k) => `${k} ${L.filter((r) => r.result === k).length}`).join('，'));
  for (const [k, name] of [['kill', '首杀（秒）'], ['choice', '第一次有效选择'], ['awaken', '第一次觉醒'], ['fusion', '第一次融合'], ['lastSkill', '最后一张技能卡'], ['lastChoice', '最后一次有效选择'], ['boss', '关底首领出场'], ['bossDead', '关底首领打死']]) row(name, span(L.map((r) => r.first[k]), n));
  row('结束等级 / 击杀', `${span(L.map((r) => r.level), n)} / ${span(L.map((r) => r.kills), n)}`);
  if (L.some((r) => r.pops.some((x) => x.pick === 'grow'))) row('成品成长 / 觉醒深化拿了几次', span(L.map((r) => r.pops.filter((x) => x.pick === 'grow').length), n));
  row('剩下没用的技能点', span(L.map((r) => r.stats.points), n));
  const la = L.filter((r) => r.stats.land);
  if (la.length) row('地块：放几处 / 点着 / 蔓延 / 烧到几次 / 导电 / 电到几只 / 结冰 / 喷炸 / 伤到主角 / 滑 / 吞弹', ['n', 'ignites', 'spreads', 'burnHits', 'shocks', 'shocked', 'freezes', 'blows', 'me', 'slips', 'eaten'].map((k) => span(la.map((r) => r.stats.land[k] || 0), n)).join(' / '));
  const st = L.filter((r) => r.stats.storm);
  if (st.length) {
    row('风暴：开始充能 / 第一次充满（秒）', `${span(st.map((r) => r.stats.storm.opened), n)} / ${span(st.map((r) => r.stats.storm.full[0]), n)}`);
    row('风暴：充满且最高元素够 4 点（九种都做了就能出）', span(st.map((r) => r.stats.storm.ready), n));
    row('风暴：第一场（秒） / 每局几场 / 一场没有的局', `${span(st.map((r) => r.stats.storm.starts[0] && r.stats.storm.starts[0].t), n)} / ${span(st.map((r) => r.stats.storm.starts.length), n)} / ${st.filter((r) => !r.stats.storm.starts.length).length}`);
    const by = {}, gains = {};
    for (const r of st) { for (const s of r.stats.storm.starts) by[s.el] = (by[s.el] || 0) + 1; for (const [k, v] of Object.entries(r.stats.storm.gains)) gains[k] = (gains[k] || 0) + v / st.length; }
    row('风暴：各种几场 / 没走进去几次 / 充能来源（每局平均）', `${JSON.stringify(by)} / ${st.reduce((a, r) => a + r.stats.storm.missed, 0)} / ${Object.entries(gains).map(([k, v]) => `${k} ${Math.round(v)}`).join('，')}`);
    row('风暴里敌方子弹最多几颗', span(st.map((r) => r.stats.storm.peakShots), n));
  }
  const wk = L.map((r) => r.stats.work).filter(Boolean), avg = (f) => Math.round(wk.reduce((a, w) => a + f(w), 0) / wk.length);
  if (wk.length) {
    const els = [...new Set(wk.flatMap((w) => Object.keys(w.byEl)))].map((el) => [el, avg((w) => w.byEl[el] || 0)]).sort((a, b) => b[1] - a[1]);
    row('研究经验（每局平均，按有效伤害）', els.map(([el, v]) => `${el} ${v}`).join('，'));
    row('每局平均：拦弹 / 截冲 / 风带状态', `${avg((w) => w.blocked)} / ${avg((w) => w.cuts)} / ${avg((w) => w.carried)}`);
  }
  row('怪最多几只', span(L.map((r) => r.stats.enemies), n));
  row('逻辑帧 P95 / 最长（毫秒）', `${span(L.map((r) => r.logicMs.p95), n)} / ${span(L.map((r) => r.logicMs.max), n)}`);
  row('渲染帧 P95（毫秒，软件渲染）', span(L.map((r) => r.renderMs && r.renderMs.p95), n));
  row('获得金币（含结算）', span(L.map((r) => r.reward.gold + r.reward.total), n));
  md += `\n| 第几分钟 | ${Array.from({ length: mins }, (_, i) => i + 1).join(' | ')} |\n|---|${'---|'.repeat(mins)}\n`;
  md += `| 升级弹窗 | ${Array.from({ length: mins }, (_, i) => med(L.filter((r) => r.time >= (i + 1) * 60 - 5).map((r) => lv(r, i * 60, i * 60 + 60))) ?? '—').join(' | ')} |\n`;
  md += `| 选了几次有用的 | ${Array.from({ length: mins }, (_, i) => med(L.filter((r) => r.time >= (i + 1) * 60 - 5).map((r) => real(r, i * 60, i * 60 + 60))) ?? '—').join(' | ')} |\n`;
  md += `| 别的弹窗（遗物 / 事件 / 教学） | ${Array.from({ length: mins }, (_, i) => med(L.filter((r) => r.time >= (i + 1) * 60 - 5).map((r) => r.pops.filter((x) => x.kind !== 'level' && x.t >= i * 60 && x.t < i * 60 + 60).length)) ?? '—').join(' | ')} |\n`;
  md += `| 等级 | ${Array.from({ length: mins }, (_, i) => med(L.map((r) => r.marks[i + 1] && r.marks[i + 1].lv)) ?? '—').join(' | ')} |\n`;
  const sum = (key) => { const m = {}; for (const r of L) for (const x of r[key] || []) { const k = x.who || x.name, v = (m[k] = m[k] || { hp: 0, n: 0 }); v.hp += x.hp ?? x.eff; v.n += x.n ?? x.kills; } return Object.entries(m).sort((a, b) => b[1].hp - a[1].hp); };
  const hurt = sum('hurt'), total = hurt.reduce((a, [, v]) => a + v.hp, 0) || 1;
  md += `\n谁打的我（占掉血）：${hurt.slice(0, 8).map(([k, v]) => `${k} ${Math.round((v.hp / total) * 100)}%`).join('，')}\n`;
  const re = {}; for (const r of L) for (const [k, v] of Object.entries(r.reactions)) re[k] = (re[k] || 0) + v.n;
  md += `\n反应（每局平均次数）：${Object.entries(re).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / n)}`).join('，') || '没有'}\n`;
  md += `\n| 种子 | 结果 | 秒 | 等级 | 弹窗（${Object.values(POPUPS).slice(0, 4).join(' / ')}） | 构筑 | 结算指纹 |\n|---|---|---|---|---|---|---|\n`;
  for (const r of L) md += `| ${r.seed} | ${r.result} | ${r.time} | ${r.level} | ${['level', 'relic', 'event', 'tip'].map((k) => r.pops.filter((x) => x.kind === k).length).join(' / ')} | ${r.build} | ${r.digest[r.digest.length - 1].split('|').slice(0, 7).join(' ')} |\n`;
}
fs.writeFileSync(`${out}/record-${spec}.json`, JSON.stringify({ version, spec, seeds: [S0, S1], runs }, null, 1));
fs.writeFileSync(`${out}/record-${spec}.md`, md);
console.log(md);
const errs = runs.flatMap((r) => (r.errors || []).map((e) => `第 ${r.stage} 关种子 ${r.seed}：${e}`));
if (errs.length) { console.log(errs.slice(0, 5).join('\n')); process.exit(1); }
